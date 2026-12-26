// Lets `node --require` run the API from its source, as the CommonJS that the build
// makes. tsx would leave out the types that Nest injects by.

const { readFileSync } = require("node:fs");

const ts = require("typescript");

require.extensions[".ts"] = (module, fileName) => {
  const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
    },
  });
  module._compile(outputText, fileName);
};
