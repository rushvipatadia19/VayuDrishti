/**
 * Zero-dependency TypeScript test runner for VayuDrishti.
 * Compiles lib/__tests__/*.test.ts and scripts/verify-integration.ts into a
 * temporary directory under node_modules/.cache/vayu-tests, registers the @/
 * path alias hook, and runs:
 *   1. node --test on lib/__tests__/*.test.js
 *   2. scripts/verify-integration.js
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'node_modules', '.cache', 'vayu-tests');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const tsconfigPath = path.join(outDir, 'tsconfig.json');
fs.writeFileSync(
  tsconfigPath,
  JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'CommonJS',
        moduleResolution: 'Node',
        esModuleInterop: true,
        resolveJsonModule: true,
        skipLibCheck: true,
        strict: false,
        types: ['node'],
        baseUrl: root,
        paths: { '@/*': ['./*'] },
        outDir,
      },
      include: [
        '../../../lib/__tests__/*.test.ts',
        '../../../scripts/verify-integration.ts',
      ],
    },
    null,
    2
  )
);

const tscBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
const compile = spawnSync(tscBin, ['-p', tsconfigPath], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

const hookPath = path.join(outDir, 'alias-hook.cjs');
fs.writeFileSync(
  hookPath,
  `
const Module = require('module');
const path = require('path');
const distRoot = ${JSON.stringify(outDir)};
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (typeof request === 'string' && request.startsWith('@/')) {
    return orig.call(this, path.join(distRoot, request.slice(2)), parent, isMain, options);
  }
  return orig.call(this, request, parent, isMain, options);
};
`
);

const testDir = path.join(outDir, 'lib', '__tests__');
const testFiles = fs
  .readdirSync(testDir)
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => path.join(testDir, f));

console.log(`\nRunning ${testFiles.length} node:test suite(s)...`);
const unitRes = spawnSync(process.execPath, ['-r', hookPath, '--test', ...testFiles], {
  stdio: 'inherit',
  env: { ...process.env, NODE_PATH: path.join(root, 'node_modules') },
});
if (unitRes.status !== 0) {
  process.exit(unitRes.status ?? 1);
}

console.log('\nRunning scripts/verify-integration.ts...');
const intRes = spawnSync(
  process.execPath,
  ['-r', hookPath, path.join(outDir, 'scripts', 'verify-integration.js')],
  {
    stdio: 'inherit',
    env: { ...process.env, NODE_PATH: path.join(root, 'node_modules') },
  }
);
process.exit(intRes.status ?? 0);
