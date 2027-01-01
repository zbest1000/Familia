// ./rig code: prints the newest sign-in code, for signing in by hand.
import { codeAfter } from "./codes.mjs";
import { embody, option, serverState } from "./lib.mjs";

const server = await (await embody()).leases.get(serverState().leaseId);
console.log(await codeAfter(server, 0, { purpose: option("purpose", "signin"), seconds: 1 }));
