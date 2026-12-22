/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Expo를 실행하지 않고 실제 TypeScript 모듈의 지정한 의존성만 대체한다.
function loadTs(file, mocks = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const resolve = id => Object.hasOwn(mocks, id) ? mocks[id] : require(id);
  new Function('exports', 'require', 'module', outputText)(mod.exports, resolve, mod);
  return mod.exports;
}

module.exports = { loadTs };
