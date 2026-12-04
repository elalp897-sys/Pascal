import { MAX_SOURCE_BYTES } from '../lib/compiler-config';
import { createCompiler, parseDiagnostics } from '@live-codes/pascal-wasm';

let compilerPromise: ReturnType<typeof createCompiler> | null = null;
let compilerVersion = 'unknown';

async function getCompiler() {
  if (!compilerPromise) {
    const compilerBase = new URL(`${import.meta.env.BASE_URL}pascal-compiler/`, self.location.origin).href;
    compilerPromise = createCompiler({ baseUrl: compilerBase });
    // The pinned pascal-wasm 0.1.0 package contains pas2js 3.3.1.
    // Do not block worker readiness on a second compiler invocation just to
    // print the version; asset loading is the actual readiness condition.
    compilerVersion = '3.3.1';
  }
  return compilerPromise;
}

const workerScope = self as unknown as { onmessage: ((event: MessageEvent) => void) | null; postMessage: (message: unknown) => void };

workerScope.onmessage = async (event: MessageEvent) => {
  const message = event.data as { type?: string; id?: number; source?: string };
  if (message.type !== 'compile' || typeof message.id !== 'number' || typeof message.source !== 'string') return;
  try {
    if (new TextEncoder().encode(message.source).byteLength > MAX_SOURCE_BYTES) throw new Error('Размер исходного кода превышает 1 МиБ.');
    const compiler = await getCompiler();
    const result = await compiler.compile(message.source, { sourceMap: true });
    const parsedDiagnostics = parseDiagnostics(result.diagnostics) as unknown as Array<Record<string, unknown>>;
    workerScope.postMessage({
      type: 'result',
      id: message.id,
      result: {
        js: result.js,
        diagnostics: result.diagnostics,
        parsedDiagnostics,
        exitCode: result.exitCode,
        version: compilerVersion,
      },
    });
  } catch (error) {
    workerScope.postMessage({ type: 'error', id: message.id, error: error instanceof Error ? error.message : String(error) });
  }
};

getCompiler().then(() => workerScope.postMessage({ type: 'ready', version: compilerVersion })).catch((error) => {
  workerScope.postMessage({ type: 'fatal', error: error instanceof Error ? error.message : String(error) });
});
