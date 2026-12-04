type ProjectFile = { name: string; content: string };

type Tp5Request = {
  source: string;
  input: string;
  files: ProjectFile[];
  assetsBase: string;
};

const scope = self as unknown as {
  postMessage: (message: unknown) => void;
  addEventListener: (type: 'message', listener: (event: MessageEvent<Tp5Request>) => void) => void;
};

const encoder = new TextEncoder();

scope.addEventListener('message', async (event) => {
  const request = event.data;
  const post = (message: Record<string, unknown>) => scope.postMessage(message);

  try {
    post({ type: 'phase', phase: 'compiling' });
    const asset = (name: string) => new URL(name, request.assetsBase).href;
    const [compilerModule, runtimeModule, screenModule, terminalModule] = await Promise.all([
      import(/* @vite-ignore */ asset('compiler.js')),
      import(/* @vite-ignore */ asset('runtime.js')),
      import(/* @vite-ignore */ asset('screen.js')),
      import(/* @vite-ignore */ asset('terminal.js')),
    ]);

    const compilerResponse = await fetch(asset('tp5c.wasm'));
    if (!compilerResponse.ok) throw new Error(`Не удалось загрузить TP5-WASM: HTTP ${compilerResponse.status}.`);
    const compilerBytes = await compilerResponse.arrayBuffer();
    const { instance: compilerInstance } = await WebAssembly.instantiate(compilerBytes, {});
    const compiler = new compilerModule.Compiler(compilerInstance);
    const projectFiles = new Map<string, Uint8Array>(
      (request.files ?? []).map((file) => [file.name, encoder.encode(file.content)]),
    );
    const compiled = compiler.compile('MAIN.PAS', encoder.encode(request.source), projectFiles);

    if (!compiled.module) {
      post({
        type: 'diagnostic',
        file: compiled.file || 'MAIN.PAS',
        line: compiled.line || 1,
        column: compiled.col || 1,
        code: compiled.code,
        text: `Ошибка Turbo Pascal №${compiled.code} · ${compiled.file || 'MAIN.PAS'}:${compiled.line || 1}:${compiled.col || 1}`,
      });
      return;
    }

    post({ type: 'phase', phase: 'running' });
    const inputLines = request.input.replace(/\r\n?/g, '\n').split('\n');
    let inputIndex = 0;
    const input = {
      readLine(max: number) {
        if (inputIndex >= inputLines.length || (request.input.length === 0 && inputIndex === 0)) return null;
        return encoder.encode(inputLines[inputIndex++]).slice(0, max);
      },
    };
    const screen = new screenModule.Screen();
    const decoder = new TextDecoder('utf-8');
    const host = new runtimeModule.Host({
      write: (fd: number, bytes: Uint8Array) => {
        const text = decoder.decode(bytes, { stream: true });
        screen.print(bytes);
        if (text) post({ type: 'output', fd, text });
      },
      input,
      files: new Map([...projectFiles].filter(([name]) => !/\\.(pas|inc)$/i.test(name))),
      clock: {
        nowMs: () => Date.now() - new Date().getTimezoneOffset() * 60_000,
        advance: (milliseconds: number) => {
          const until = performance.now() + Math.max(0, milliseconds);
          while (performance.now() < until) { /* Keep blocking work inside the disposable worker. */ }
        },
      },
      keys: { available: () => 0, next: () => null },
      screen,
    });

    const { instance: programInstance } = await WebAssembly.instantiate(compiled.module, { host: host.imports });
    host.attach(programInstance);
    const result = host.runMain(programInstance);
    const remaining = decoder.decode();
    if (remaining) post({ type: 'output', fd: 1, text: remaining });
    const projectSource = [request.source, ...(request.files ?? []).map((file) => file.content)].join('\n');
    if (/\\buses\\b[\\s\\S]{0,100}\\bcrt\\b/i.test(projectSource)) {
      const cells = screen.cells;
      const lines = Array.from({ length: terminalModule.ROWS }, (_, row) => {
        let line = '';
        for (let column = 0; column < terminalModule.COLS; column += 1) {
          line += terminalModule.CP437[cells[(row * terminalModule.COLS + column) * 2]] ?? ' ';
        }
        return line.replace(/\\s+$/, '');
      });
      const terminalText = lines.join('\n').trimEnd();
      if (terminalText) post({ type: 'output', fd: 1, text: `\\n${terminalText}\\n` });
    }
    post({ type: 'done', code: result.code, halted: result.halted });
  } catch (error) {
    post({ type: 'error', text: error instanceof Error ? error.message : String(error) });
  }
});
