// The form parser gives some of its errors no type or code, so `UploadInterceptor`
// knows them by their text. Each is triggered here in the real parser: if an update
// changes a text, a test fails, and the list in refused-body.ts needs the new one.

import { once } from "node:events";
import { createServer, type IncomingMessage } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { PassThrough } from "node:stream";

import { FileInterceptor } from "@nestjs/platform-express";
import { expect, it } from "vitest";

import { UploadInterceptor } from "../src/common/refused-body";

import type { CallHandler, ExecutionContext } from "@nestjs/common";

type Options = Parameters<typeof FileInterceptor>[1];
/** Starts reading `req` with either interceptor, and gives the error. */
type Read = (req: object) => Promise<unknown>;

const START = '--b\r\nContent-Disposition: form-data; name="file"; filename="x.txt"\r\n\r\nx';

function reader(make: typeof FileInterceptor | typeof UploadInterceptor, options: Options): Read {
  const interceptor = new (make("file", options))();
  return async (req) => {
    const http = { getRequest: () => req, getResponse: () => ({}) };
    const context = { switchToHttp: () => http } as unknown as ExecutionContext;
    try {
      await interceptor.intercept(context, {} as CallHandler);
    } catch (err) {
      return err;
    }
    throw new Error("the parser found nothing wrong");
  };
}

/** Enough of a request for the parser. Its body is not complete. */
function request(boundary = "boundary=b") {
  const headers = {
    "content-type": `multipart/form-data; ${boundary}`,
    "transfer-encoding": "chunked",
  };
  return Object.assign(new PassThrough(), { headers, complete: false, is: () => true });
}

/** A client that breaks off. `when` gets the request, and starts reading it. */
async function brokenOff(when: (req: IncomingMessage) => Promise<unknown>): Promise<unknown> {
  let result: Promise<unknown> | undefined;
  const server = createServer((req) => {
    result = when(Object.assign(req, { is: () => true }));
    setTimeout(() => client.destroy(), 50);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const client = connect((server.address() as AddressInfo).port, "127.0.0.1");
  client.write(
    "POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 5000\r\n" +
      `Content-Type: multipart/form-data; boundary=b\r\n\r\n${START}`,
  );
  await once(client, "close");
  await once(server.close(), "close");
  return result;
}

it.each<[string, (read: Read) => Promise<unknown>]>([
  ["Malformed content type", (read) => read(request("boundary = b"))],
  ["Request aborted", (read) => brokenOff(read)],
  [
    "Request closed",
    async (read) => {
      const req = request();
      const result = read(req);
      req.destroy();
      return result;
    },
  ],
  [
    // Node's own text, if the parser starts while the connection is closing.
    "aborted",
    (read) =>
      brokenOff((req) => new Promise((resolve) => req.once("aborted", () => resolve(read(req))))),
  ],
])("refuses what the parser calls: %s", async (text, trigger) => {
  const plain = await trigger(reader(FileInterceptor, {}));
  expect(plain).toBeInstanceOf(Error);
  expect((plain as Error).message).toBe(text);
  expect(await trigger(reader(UploadInterceptor, {}))).toMatchObject({
    status: 400,
    response: { error: "invalid_body" },
  });
});

it("keeps a fault of ours, also while the body is not complete", async () => {
  const ours = new Error("the disk is full");
  const storage = {
    _handleFile: (_req: unknown, _file: unknown, done: (err: Error) => void) => done(ours),
    _removeFile: (_req: unknown, _file: unknown, done: (err: null) => void) => done(null),
  };
  const req = request();
  const result = reader(UploadInterceptor, { storage })(req);
  req.end(`${START}\r\n--b--\r\n`);
  expect(req.complete).toBe(false);
  expect(await result).toBe(ours);
});
