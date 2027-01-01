// On the leased machine: makes the made-up test account with the same three requests that the website's
// sign-up pages send (as signUp in apps/web/e2e/people.ts). Nothing is written to the database directly.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const RIG = import.meta.dirname;
const [email, firstName, lastName] = process.argv.slice(2);
if (!email?.endsWith("@example.com")) throw new Error("only made-up accounts at example.com");
const { LEGAL } = createRequire(`${RIG}/api/dist/main.js`)("@familia/copy");
/** Where start.sh or start-android.sh lets the API listen. */
const API = process.env.RIG_API ?? "http://127.0.0.1:3000";
const LOG = `${RIG}/log/api.log`;
let cookie = "";

async function post(path, body) {
  const res = await fetch(`${API}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "familia",
      Origin: "http://localhost:3001",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} answered ${res.status}: ${text.slice(0, 300)}`);
  const set = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .filter((c) => !c.endsWith("="));
  if (set.length > 0) cookie = set.join("; ");
  return text ? JSON.parse(text) : null;
}

const before = readFileSync(LOG).length;
const { challengeId } = await post("auth/signup/start", { email });
let code;
for (let i = 0; i < 40 && !code; i += 1) {
  code = /\[dev-otp\] purpose=signup code=([0-9A-Z]+)/.exec(
    readFileSync(LOG).subarray(before).toString(),
  )?.[1];
  if (!code) await new Promise((r) => setTimeout(r, 250));
}
if (!code) throw new Error("no sign-up code in the API's output");
await post("web/auth/signup/confirm", { challengeId, code });
await post("web/auth/signup/complete", {
  email,
  firstName,
  lastName,
  dateOfBirth: "1985-05-01",
  country: "US",
  timezone: "America/New_York",
  accept: { terms: LEGAL.terms.version, health_data: LEGAL.health_data.version },
});
console.log("account ready");
