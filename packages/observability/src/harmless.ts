// What may leave through tracing and metrics. The service that receives them is
// outside of our database and its access rules, so nothing about a person may reach
// it: no name, email address, token, health word or ID.
//
// The instrumentations put all of that into spans by themselves: the address of each
// request, whole queue jobs, the text of errors. So everything is dropped except what
// is listed here, and a listed value must also look as expected. Before adding one,
// make sure that it can only come from our code, never from what a person sent.

import type { Attributes, AttributeValue, SpanContext } from "@opentelemetry/api";
import type { IAttributesProcessor } from "@opentelemetry/sdk-metrics";
import type { NodeSDKConfiguration } from "@opentelemetry/sdk-node";

export type SpanExporter = NonNullable<NodeSDKConfiguration["traceExporter"]>;
type Span = Parameters<SpanExporter["export"]>[0][number];

const METHOD = /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|_OTHER)$/;
const STATUS = /^[1-5]\d\d$/;
const VERSION = /^\d{1,3}(\.\d{1,3}){0,2}$/;
const NAME_IN_CODE = /^[A-Za-z_]\w{0,60}$/;
/** The pattern of a route, such as "/family/invites/by-token/:token". No digits, so no ID. */
const ROUTE = /^\/$|^(\/(:?[A-Za-z_-]{1,40}|\{?\*[A-Za-z_]{0,40}\}?))+$/;
/** A class of error, a code of the operating system's or Prisma's, or an HTTP status. */
const ERROR_TYPE = /^([A-Z][A-Za-z]{0,60}(Error|Exception)|E[A-Z]{2,20}|P\d{4}|[1-5]\d\d)$/;

const HARMLESS: Record<string, RegExp> = {
  // HTTP, under the old names and the new ones
  "http.method": METHOD,
  "http.request.method": METHOD,
  "http.route": ROUTE,
  "http.status_code": STATUS,
  "http.response.status_code": STATUS,
  "http.scheme": /^https?$/,
  "url.scheme": /^https?$/,
  "http.flavor": VERSION,
  "network.protocol.version": VERSION,
  "error.type": ERROR_TYPE,
  // Which part of our code
  "express.type": /^(middleware|request_handler|router)$/,
  "nestjs.type": /^(app_creation|request_context|handler)$/,
  "nestjs.controller": NAME_IN_CODE,
  "nestjs.callback": NAME_IN_CODE,
  // Redis and Amazon: which one, and what was asked of it
  "db.system": NAME_IN_CODE,
  "db.system.name": NAME_IN_CODE,
  "rpc.system": /^aws-api$/,
  "rpc.service": NAME_IN_CODE,
  "rpc.method": NAME_IN_CODE,
  // Metrics of Node itself
  "v8js.gc.type": NAME_IN_CODE,
  "v8js.heap.space.name": NAME_IN_CODE,
  "nodejs.eventloop.state": NAME_IN_CODE,
};

export function harmlessAttributes(attributes: Attributes): Attributes {
  return Object.fromEntries(
    Object.entries(attributes).filter(
      ([name, value]) => Object.hasOwn(HARMLESS, name) && looksRight(value, HARMLESS[name]),
    ),
  );
}

function looksRight(value: AttributeValue | undefined, expected: RegExp | undefined): boolean {
  if (typeof value !== "string" && typeof value !== "number") return false;
  return expected?.test(String(value)) ?? false;
}

export const onlyHarmlessAttributes: IAttributesProcessor = { process: harmlessAttributes };

/** Names that come from our code or a library's, by the instrumentation that gives them. */
const SPAN_NAMES: Record<string, RegExp> = {
  express: /^(middleware|router|request handler) - (\/|(\/:?[A-Za-z_-]{1,40})+|\w{1,60})$/,
  router: /^(middleware|request handler) - (\/|(\/:?[A-Za-z_-]{1,40})+|\w{1,60})$/,
  "nestjs-core": /^(Create Nest App|\w{1,60}(\.\w{1,60})?)$/,
  // A command, or a script of BullMQ's such as "addStandardJob:5.34.0"
  ioredis: /^[A-Za-z]{1,40}([:-]v?\d{1,4}(\.\d{1,4}){0,2})?$/,
  "aws-sdk": /^\w{1,40}\.\w{1,60}$/,
  net: /^(connect|(tcp|tls|ipc)\.connect)$/,
  dns: /^dns\.\w{1,40}$/,
};

function harmlessName({ name, instrumentationScope }: Span, attributes: Attributes): string {
  const scope = instrumentationScope.name.replace("@opentelemetry/instrumentation-", "");
  if (scope === "http" || scope === "undici") {
    const method = attributes["http.request.method"] ?? attributes["http.method"] ?? "HTTP";
    return [method, attributes["http.route"]].filter(Boolean).join(" ");
  }
  const expected = Object.hasOwn(SPAN_NAMES, scope) ? SPAN_NAMES[scope] : undefined;
  return expected?.test(name) ? name : "other";
}

/** Without the trace state, which a visitor can fill in as they like. */
const harmlessContext = ({ traceId, spanId, traceFlags }: SpanContext): SpanContext => ({
  traceId,
  spanId,
  traceFlags,
});

function harmlessSpan(span: Span): Span {
  // Of an error, its class stays. Its message and stack can quote what someone entered.
  const thrown = span.events.find((event) => event.name === "exception");
  const errorType = thrown?.attributes?.["exception.type"];
  const attributes = harmlessAttributes({
    ...(errorType === undefined ? {} : { "error.type": errorType }),
    ...span.attributes,
  });
  return {
    // Each field by name, so that one that is added later stays out.
    name: harmlessName(span, attributes),
    kind: span.kind,
    spanContext: () => harmlessContext(span.spanContext()),
    ...(span.parentSpanContext && { parentSpanContext: harmlessContext(span.parentSpanContext) }),
    startTime: span.startTime,
    endTime: span.endTime,
    duration: span.duration,
    ended: span.ended,
    status: { code: span.status.code },
    attributes,
    links: [],
    events: [],
    resource: span.resource,
    instrumentationScope: span.instrumentationScope,
    droppedAttributesCount: 0,
    droppedEventsCount: 0,
    droppedLinksCount: 0,
  };
}

/** Passes spans on to `exporter` with only what is harmless. */
export function exportOnlyHarmless(exporter: SpanExporter): SpanExporter {
  return {
    export: (spans, done) => exporter.export(spans.map(harmlessSpan), done),
    shutdown: () => exporter.shutdown(),
    forceFlush: () => exporter.forceFlush?.() ?? Promise.resolve(),
  };
}
