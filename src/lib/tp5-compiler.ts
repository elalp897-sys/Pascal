import type { RunOutput } from './compiler';

export interface Tp5ProjectFile {
  name: string;
  content: string;
}

export interface Tp5Diagnostic {
  file: string;
  line: number;
  column: number;
  code: number;
}

export interface Tp5RunOptions {
  source: string;
  input: string;
  files: Tp5ProjectFile[];
  assetsBase: string;
  onOutput: (output: RunOutput) => void;
  onPhase?: (phase: 'compiling' | 'running') => void;
  onDiagnostic?: (diagnostic: Tp5Diagnostic) => void;
}

export function executeTp5Program(options: Tp5RunOptions): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const worker = new Worker(
      new URL('../workers/tp5-compiler.worker.ts', import.meta.url),
      { type: 'module', name: 'pascal-tp5-wasm' },
    );

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      resolve();
    };
    const armTimeout = (milliseconds: number, message: string) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        options.onOutput({ type: 'stderr', text: message });
        options.onOutput({ type: 'exit', text: 'Работа WebAssembly-компилятора остановлена.' });
        finish();
      }, milliseconds);
    };

    armTimeout(120_000, 'Компиляция TP5-WASM превысила лимит 120 секунд.');
    worker.onmessage = (event: MessageEvent<Record<string, any>>) => {
      const message = event.data;
      if (message.type === 'phase') {
        options.onPhase?.(message.phase);
        if (message.phase === 'running') armTimeout(10_000, 'Выполнение программы превысило лимит 10 секунд.');
        return;
      }
      if (message.type === 'output') {
        options.onOutput({ type: message.fd === 2 ? 'stderr' : 'stdout', text: String(message.text ?? '') });
        return;
      }
      if (message.type === 'diagnostic') {
        const diagnostic = {
          file: String(message.file ?? 'MAIN.PAS'),
          line: Number(message.line ?? 1),
          column: Number(message.column ?? 1),
          code: Number(message.code ?? 0),
        };
        options.onDiagnostic?.(diagnostic);
        options.onOutput({ type: 'stderr', text: String(message.text ?? 'Ошибка компиляции TP5-WASM.') });
        finish();
        return;
      }
      if (message.type === 'error') {
        options.onOutput({ type: 'stderr', text: String(message.text ?? 'Ошибка TP5-WASM.') });
        finish();
        return;
      }
      if (message.type === 'done') {
        options.onOutput({ type: 'exit', text: `Код завершения: ${Number(message.code ?? 0)}` });
        finish();
      }
    };
    worker.onerror = (event) => {
      options.onOutput({ type: 'stderr', text: event.message || 'Ошибка Web Worker компилятора TP5-WASM.' });
      finish();
    };
    worker.postMessage({
      source: options.source,
      input: options.input,
      files: options.files,
      assetsBase: options.assetsBase,
    });
  });
}
