// The thread in which tesseract.js reads. When its memory cannot grow, the library goes
// on without it, and answers with only a part of the text, or with none, as if that
// were all. A medical document must not lose lines like that, so the whole process ends,
// and reader.ts counts it as a crash.

// Node has it, but its types do not.
declare const WebAssembly: { Memory: { prototype: { grow(pages: number): number } } };

const { grow } = WebAssembly.Memory.prototype;
let refused = 0;

WebAssembly.Memory.prototype.grow = function (pages: number): number {
  try {
    const before = grow.call(this, pages);
    refused = 0;
    return before;
  } catch (err) {
    // Twice it asks again for less.
    if (++refused === 3) process.kill(process.pid, "SIGKILL");
    throw err;
  }
};

// @ts-expect-error -- has no types
await import("tesseract.js/src/worker-script/node/index.js");
