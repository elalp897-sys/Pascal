# Third-party licenses

Project dependencies are pinned to exact versions in `package.json`. They are installed at development/build time and bundled into the static site. The deployed application does not call a paid API or require an external service for its core functionality.

| Dependency | Pinned version | License | Purpose |
|---|---:|---|---|
| React | 18.3.1 | MIT | UI rendering |
| React DOM | 18.3.1 | MIT | Browser rendering |
| Vite | 5.4.14 | MIT | Development server and static build |
| TypeScript | 5.7.3 | Apache-2.0 | Type checking and compilation |
| Tailwind CSS | 3.4.17 | MIT | Utility CSS build pipeline |
| Framer Motion | 11.18.2 | MIT | Interface transitions |
| Lucide React | 0.468.0 | ISC | Open-source icons |
| @live-codes/pascal-wasm | 0.1.0 | LGPL-2.1-or-later | Free Pascal pas2js compiler compiled to WebAssembly |
| Vitest | 2.1.8 | MIT | Unit and integration tests |
| Playwright | 1.50.0 | Apache-2.0 | End-to-end browser tests |
| jsdom | 25.0.1 | MIT | DOM environment for tests |
| fake-indexeddb | 6.0.0 | MIT | IndexedDB test implementation |
| @vitejs/plugin-react | 4.3.4 | MIT | React integration for Vite |
| @types/react | 18.3.18 | MIT | React type declarations |
| @types/react-dom | 18.3.5 | MIT | React DOM type declarations |
| @types/node | 22.10.5 | MIT | Node.js type declarations |
| PostCSS | 8.5.1 | MIT | CSS processing |
| Autoprefixer | 10.4.20 | MIT | CSS vendor prefixes |

## Pascal compiler notice

`@live-codes/pascal-wasm` distributes the Free Pascal team's `pas2js` compiler and runtime in WebAssembly form. The package is licensed under LGPL-2.1-or-later and identifies the bundled WASI shim as MIT OR Apache-2.0. The compiler source is available from the upstream project. The pas2js compiler is a Pascal-to-JavaScript transpiler, not the native Free Pascal machine-code compiler and not an FPC/WASI code generator. Its browser RTL does not provide standard stdin `Read`/`ReadLn` in this package version.

Upstream references:

- Package and licensing details: https://github.com/live-codes/pascal-wasm
- pas2js source mirror: https://github.com/fpc/pas2js
- Free Pascal project and license FAQ: https://www.freepascal.org/faq.html
- Free Pascal licensing details: https://www.freepascal.org/_new/docs/faq/general/

The exact license texts and any additional notices distributed with installed packages remain in their corresponding npm package archives under `node_modules/`. Do not remove those notices when redistributing a built package.
