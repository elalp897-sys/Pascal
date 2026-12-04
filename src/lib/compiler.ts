import { COMPILE_TIMEOUT_MS, COMPILER_INIT_TIMEOUT_MS, MAX_SOURCE_BYTES, PROGRAM_RUN_TIMEOUT_MS } from './compiler-config';

export interface CompilerDiagnostic {
  file?: string;
  line?: number;
  column?: number;
  severity?: string;
  message?: string;
}

export interface CompileResponse {
  js: string | null;
  diagnostics: string;
  parsedDiagnostics?: CompilerDiagnostic[];
  exitCode?: number;
  version?: string;
}

export interface CompilerProvider {
  readonly name: string;
  compile(source: string): Promise<CompileResponse>;
  dispose(): void;
}

/**
 * Browser provider backed by the Free Pascal team's pas2js compiler compiled
 * to WebAssembly. This is a real Pascal compiler front-end, not an interpreter.
 * It transpiles supported Pascal to JavaScript; it is not the native FPC/WASI
 * code generator and its browser RTL has no standard Read/ReadLn stdin.
 */
export class Pas2JsWasmProvider implements CompilerProvider {
  readonly name = 'Free Pascal pas2js 3.3.1 · WebAssembly';
  private worker: Worker | null = null;
  private requestId = 0;
  private pending = new Map<number, { resolve: (value: CompileResponse) => void; reject: (error: Error) => void; timeout: number }>();
  private readyPromise: Promise<void> | null = null;

  private ensureWorker(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(new URL('../workers/compiler.worker.ts', import.meta.url), { type: 'module', name: 'pascal-compiler' });
        const initTimeout = window.setTimeout(() => {
          this.worker?.terminate();
          this.worker = null;
          this.readyPromise = null;
          reject(new Error('Компилятор не ответил при инициализации. Обновите страницу и попробуйте снова.'));
        }, COMPILER_INIT_TIMEOUT_MS);
        const failInitialization = (error: Error) => {
          window.clearTimeout(initTimeout);
          this.worker?.terminate();
          this.worker = null;
          this.readyPromise = null;
          reject(error);
        };
        this.worker.onmessage = (event: MessageEvent) => {
          const message = event.data as any;
          if (message.type === 'ready') {
            window.clearTimeout(initTimeout);
            resolve();
            return;
          }
          if (message.type === 'fatal') {
            failInitialization(new Error(message.error || 'Не удалось загрузить WASM-компилятор.'));
            return;
          }
          const request = this.pending.get(message.id);
          if (!request) return;
          window.clearTimeout(request.timeout);
          this.pending.delete(message.id);
          if (message.type === 'result') request.resolve(message.result as CompileResponse);
          else request.reject(new Error(message.error || 'Ошибка компиляции.'));
        };
        this.worker.onerror = () => failInitialization(new Error('Сбой Web Worker компилятора.'));
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Не удалось создать Web Worker.'));
      }
    });
    return this.readyPromise;
  }

  async compile(source: string): Promise<CompileResponse> {
    if (new TextEncoder().encode(source).byteLength > MAX_SOURCE_BYTES) throw new Error('Размер исходного кода превышает 1 МиБ.');
    await this.ensureWorker();
    const id = ++this.requestId;
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        this.pending.delete(id);
        this.dispose();
        reject(new Error('Компиляция превысила лимит времени. Перезапустите компилятор и попробуйте упростить программу.'));
      }, COMPILE_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timeout });
      this.worker?.postMessage({ type: 'compile', id, source });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    for (const [id, request] of this.pending) {
      window.clearTimeout(request.timeout);
      request.reject(new Error('Работа компилятора остановлена.'));
      this.pending.delete(id);
    }
  }
}

export interface RunOutput {
  type: 'stdout' | 'stderr' | 'exit';
  text: string;
}

/**
 * Run generated JS in a Blob Web Worker created by an opaque-origin sandboxed
 * iframe. The worker keeps synchronous Pascal loops off the UI thread and can
 * be terminated by the parent timeout. The iframe CSP is inherited by its
 * Blob worker and blocks ordinary network connections.
 */
export function executeCompiledProgram(
  js: string,
  onOutput: (output: RunOutput) => void,
  limitMs = PROGRAM_RUN_TIMEOUT_MS,
): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('title', 'Изолированное выполнение Pascal');
    frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-10000px;top:-10000px;border:0;';

    // Keep compiler output as its own array item. Interpolating generated source
    // into a template literal could let backticks or ${...} in a Pascal string
    // break the worker bootstrap before the program is isolated.
    const workerSource = [
      "try { self.window = self; } catch { /* Worker has no real Window object. */ }",
      "const __pascalSend = (type, text) => self.postMessage({ type, text: String(text) });",
      "const __pascalStringify = (values) => values.map((value) => { if (typeof value === 'string') return value; try { return JSON.stringify(value); } catch { return String(value); } }).join(' ');",
      "console.log = (...args) => __pascalSend('stdout', __pascalStringify(args));",
      "console.info = (...args) => __pascalSend('stdout', __pascalStringify(args));",
      "console.warn = (...args) => __pascalSend('stderr', __pascalStringify(args));",
      "console.error = (...args) => __pascalSend('stderr', __pascalStringify(args));",
      "self.onerror = (message, source, line, column) => { __pascalSend('stderr', String(message) + ' (' + line + ':' + column + ')'); __pascalSend('exit', 'Программа завершилась с ошибкой.'); return true; };",
      'try {',
      js,
      "if (typeof rtl !== 'undefined') {",
      'rtl.showUncaughtExceptions = true;',
      "rtl.onUncaughtException = (error) => { __pascalSend('stderr', (error && (error.fMessage || error.message)) || String(error)); return true; };",
      "const exitCode = rtl.run();",
      "__pascalSend('exit', 'Код завершения: ' + (exitCode ?? rtl.exitcode ?? 0));",
      '} else {',
      "__pascalSend('stderr', 'Не найден runtime pas2js (rtl).');",
      "__pascalSend('exit', 'Программа не запущена.');",
      '}',
      "} catch (error) {",
      "__pascalSend('stderr', error && error.message ? error.message : String(error));",
      "__pascalSend('exit', 'Программа завершилась с ошибкой.');",
      '}',
    ].join('\n');

    const safeJson = (value: string) => JSON.stringify(value).replace(/</g, '\\u003c');
    const bootstrap = `
      const token = ${safeJson(token)};
      const send = (type, text) => parent.postMessage({ __pascalAcademy: token, type, text: String(text) }, '*');
      let worker = null;
      let workerUrl = null;
      const releaseWorkerUrl = () => {
        if (workerUrl) {
          URL.revokeObjectURL(workerUrl);
          workerUrl = null;
        }
      };
      try {
        const blob = new Blob([${safeJson(workerSource)}], { type: 'text/javascript' });
        workerUrl = URL.createObjectURL(blob);
        worker = new Worker(workerUrl);
        // Keep the Blob URL alive until the browser has actually loaded the worker script.
        // Revoking immediately after new Worker() races its asynchronous fetch.

        worker.onmessage = (event) => {
          const data = event.data || {};
          releaseWorkerUrl();
          send(data.type || 'stderr', data.text || '');
          if (data.type === 'exit') worker.terminate();
        };
        worker.onerror = (event) => {
          releaseWorkerUrl();
          send('stderr', event.message || 'Ошибка Web Worker выполнения.');
          send('exit', 'Программа завершилась с ошибкой.');
          worker.terminate();
        };
        addEventListener('message', (event) => {
          if (event.data && event.data.__pascalAcademy === token && event.data.type === 'stop') {
            worker.terminate();
            releaseWorkerUrl();
            send('exit', 'Выполнение остановлено.');
          }
        });
      } catch (error) {
        releaseWorkerUrl();
        send('stderr', error && error.message ? error.message : String(error));
        send('exit', 'Не удалось создать worker выполнения.');
      }
    `;
    const safeBootstrap = bootstrap.replace(/<\/script/gi, '<\\/script');
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; connect-src 'none'; style-src 'unsafe-inline'; img-src data:;"></head><body><script>${safeBootstrap}<\/script></body></html>`;

    let finished = false;
    let cleaned = false;
    let timerId = 0;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.clearTimeout(timerId);
      if (!finished) {
        try { frame.contentWindow?.postMessage({ __pascalAcademy: token, type: 'stop' }, '*'); } catch { /* Frame may already be gone. */ }
        onOutput({ type: 'stderr', text: `Время выполнения превышено (${(Math.max(250, limitMs) / 1000).toFixed(1)} сек.). Worker остановлен.` });
      }
      window.removeEventListener('message', listener);
      frame.remove();
      resolve();
    };
    const listener = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.data?.__pascalAcademy !== token || cleaned) return;
      if (event.data.type === 'exit') finished = true;
      onOutput({ type: event.data.type, text: String(event.data.text ?? '') });
      if (finished) cleanup();
    };
    window.addEventListener('message', listener);
    document.body.appendChild(frame);
    timerId = window.setTimeout(cleanup, Math.max(250, limitMs));
  });
}
