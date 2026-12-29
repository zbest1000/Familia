// The newest sign-in code. The API on the leased machine writes codes to its own output (DEV_PRINT_OTP=1,
// which production refuses to start with), and the rig reads them there with the lease's own access.
import { on, sleep } from "./lib.mjs";

/** On the Ubuntu machine, or on the phone. */
const LOG = "$(ls /data/local/tmp/rig/log/api.log $HOME/rig/log/api.log 2>/dev/null | head -1)";

/** Take this before asking for a code: an older one no longer works. */
export const mark = async (server) => Number(await on(server, `stat -c %s ${LOG}`));

export async function codeAfter(server, from, { purpose = "signin", seconds = 20 } = {}) {
  for (let i = 0; i < seconds; i += 1) {
    const text = await on(server, `tail -c +${from + 1} ${LOG} | grep -F '[dev-otp]' || true`);
    const code = [...text.matchAll(/purpose=(\w+) code=([0-9A-Z]+)/g)]
      .filter((m) => m[1] === purpose)
      .at(-1)?.[2];
    if (code) return code;
    if (/no account for this email/.test(text))
      throw new Error("The API knows no account with this email");
    await sleep(1000);
  }
  throw new Error(
    "The API wrote no sign-in code. Ask for one first (Send code). If you did, the app did not reach the API",
  );
}
