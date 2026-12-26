// Cuts a Node.js process, its threads and its child processes off from every other
// computer, and writes down each address that they ask for.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SCRIPT = (log: string) => `
  const { appendFileSync } = require("node:fs");
  const net = require("node:net");
  const LOCAL = ["localhost", "127.0.0.1", "::1"];
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const [options] = Array.isArray(args[0]) ? args[0] : args;
    const host = typeof options === "object" ? (options.host ?? "localhost") : args[1];
    if (options?.path || LOCAL.includes(host)) return connect.apply(this, args);
    appendFileSync(${JSON.stringify(log)}, host + "\\n");
    // As when a firewall drops the packets: no answer, ever.
    this.connecting = true;
    return this;
  };
`;

export function noNetwork(folder: string): { nodeOptions: string; asked(): string[] } {
  const log = join(folder, "asked.txt");
  const script = join(folder, "no-network.cjs");
  writeFileSync(script, SCRIPT(log));
  return {
    nodeOptions: `--require ${script}`,
    asked: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []),
  };
}
