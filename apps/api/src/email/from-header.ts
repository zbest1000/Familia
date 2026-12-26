/**
 * Puts the app's name beside the sender's address. `setting` may already have a
 * name, as in "Name <a@example.com>", which is replaced: the name has one source.
 */
export function fromHeader(setting: string, name: string): string {
  const address = /<([^<>]+)>\s*$/.exec(setting)?.[1] ?? setting;
  const ascii = /^[\x20-\x7e]*$/.test(name);
  const shown = ascii
    ? `"${name.replace(/["\\]/g, "\\$&")}"`
    : `=?UTF-8?B?${Buffer.from(name).toString("base64")}?=`;
  return `${shown} <${address.trim()}>`;
}
