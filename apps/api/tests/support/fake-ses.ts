// A local stand-in for the SES email API. The app's real EmailService and AWS
// client talk to it over HTTP, so tests see exactly what would be sent.

import { createServer } from "node:http";

import type { AddressInfo } from "node:net";

export type SentEmail = { from: string; to: string; subject: string; text: string };

/** The code in an email, as the person sees it, or undefined if it has none. */
export const emailedCode = (text: string) => /^Your code is (\S+)\.$/m.exec(text)?.[1];

type Reply = "ok" | "reject" | "hang";

export type FakeSes = {
  /** Settings that point the app at this server. */
  env: Record<string, string>;
  /** Every email the app asked to send, whatever the reply was. */
  requests: SentEmail[];
  /** What to answer from now on. */
  reply: Reply;
  /** The code in the last email that has one. Security notices can arrive between. */
  lastCode(): string;
  close(): Promise<void>;
};

export async function startFakeSes(): Promise<FakeSes> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => {
      const message = JSON.parse(body);
      const to: string = message.Destination.ToAddresses[0];
      ses.requests.push({
        from: message.FromEmailAddress,
        to,
        subject: message.Content.Simple.Subject.Data,
        text: message.Content.Simple.Body.Text.Data,
      });
      if (ses.reply === "hang") return;
      res.setHeader("Content-Type", "application/json");
      if (ses.reply === "ok") return res.end(JSON.stringify({ MessageId: "1" }));
      // Like the real one, the error names the address.
      res.statusCode = 400;
      res.setHeader("X-Amzn-ErrorType", "MessageRejected");
      return res.end(JSON.stringify({ message: `Email address is not verified: ${to}` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const ses: FakeSes = {
    env: {
      SES_REGION: "us-east-1",
      SES_FROM_ADDRESS: "no-reply@familia.example",
      AWS_ACCESS_KEY_ID: "fake",
      AWS_SECRET_ACCESS_KEY: "fake-secret",
      AWS_ENDPOINT_URL_SESV2: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    },
    requests: [],
    reply: "ok",
    lastCode() {
      const code = ses.requests
        .map(({ text }) => emailedCode(text))
        .filter(Boolean)
        .at(-1);
      if (!code) throw new Error("no email has a code");
      return code;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
  return ses;
}
