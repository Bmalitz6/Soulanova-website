import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const testDirectory = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(testDirectory, '../..');
const requireFromApp = createRequire(resolve(appRoot, 'package.json'));
const ts = requireFromApp('typescript');

function loadTypeScript(fileName) {
  const filename = resolve(appRoot, fileName);
  const source = requireFromApp('node:fs').readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: filename,
  });
  const module = { exports: {} };
  const nodeRequire = createRequire(filename);
  const localRequire = request => {
    try { return nodeRequire(request); }
    catch (error) {
      if (!request.startsWith('.') || !error || error.code !== 'MODULE_NOT_FOUND') throw error;
      const candidate = resolve(dirname(filename), `${request}.ts`);
      if (!requireFromApp('node:fs').existsSync(candidate)) throw error;
      return loadTypeScript(candidate);
    }
  };
  new Function('require', 'module', 'exports', outputText)(localRequire, module, module.exports);
  return module.exports;
}

export const playback = loadTypeScript('chairYogaPlaybackCore.ts');
export const access = loadTypeScript('chairYogaAccess.ts');
export const {
  CHAIR_YOGA_PROGRAMS, CHAIR_YOGA_CATALOG, CHAIR_YOGA_NARRATION,
  chairYogaLoopCount, chairYogaMovement, chairYogaTransitionTarget,
  selectChairYogaNarration,
} = playback;
export const { resolveChairYogaPreviewAccess, chairYogaMediaUri } = access;

export function programsForPreview(isDevelopment, previewEnabled) {
  const oldDev = globalThis.__DEV__;
  const oldFlag = process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MOBILE_PREVIEW;
  try {
    globalThis.__DEV__ = isDevelopment;
    process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MOBILE_PREVIEW = previewEnabled ? 'true' : 'false';
    return loadTypeScript('programLineup.ts').APPROVED_PROGRAMS;
  } finally {
    if (oldDev === undefined) delete globalThis.__DEV__;
    else globalThis.__DEV__ = oldDev;
    if (oldFlag === undefined) delete process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MOBILE_PREVIEW;
    else process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MOBILE_PREVIEW = oldFlag;
  }
}
