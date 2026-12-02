import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Load actual pure portal modules in Node without a Next.js server. Use the
// application's target so Set/Map iteration behaves the same as the app build.
export function sourceModule(name, dependencies = {}) {
  const source = readFileSync(
    new URL(`../../src/features/live-portal/${name}.ts`, import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2017,
    },
  }).outputText;
  const compiledModule = { exports: {} };
  new Function("require", "module", "exports", compiled)(
    (id) => dependencies[id] || require(id),
    compiledModule,
    compiledModule.exports,
  );
  return compiledModule.exports;
}
