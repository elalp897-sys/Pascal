# Third-party notices

This package redistributes third-party software. Their licenses are reproduced or
referenced here; the package's own code is licensed under LGPL-2.1-or-later (see
`LICENSE`).

## pas2js compiler — `assets/pas2js.wasm`

- **Project**: pas2js, the Pascal to JavaScript transpiler, part of Free Pascal
  (<https://www.freepascal.org/>, source at
  <https://gitlab.com/freepascal.org/fpc/pas2js>).
- **License**: GNU Lesser General Public License v2.1 (LGPL-2.1).
- **Binary**: the pas2js command-line compiler built for the `wasm32-wasi` target.
- **Version**: `Pas2JS Compiler version 3.3.1 [2026/02/22] for Wasip1 wasm32`
  (as reported by the binary).
- **Source of the binary**: the deployment of the official Free Pascal browser
  compiler demo, <https://live.freepascal.org/wasm/pas2js.wasm>.
- **SHA-256**:
  `ade2bc6334f971ce835ce8e2a1861c808de230e285767115021df38391841377`

Note that this binary is **not** from a tagged pas2js release: the official
release archives (currently 3.2.0) are per-platform native builds and contain no
WebAssembly at all. It was taken from the official demo deployment above, which
tracks pas2js trunk and is therefore newer than the latest release. Prefer
building the compiler yourself from the pas2js sources (FPC plus `demo/webcompiler`
in that tree, targeting wasm32-wasi) if you need a reproducible, version-pinned
binary.

### Corresponding source

LGPL-2.1 requires that the corresponding source be available. It is the pas2js
source tree linked above. To rebuild this binary, build the Free Pascal compiler
with a `wasm32-wasi` target and compile pas2js with it.

## Pascal RTL — `assets/rtl/`

- **Project**: the pas2js runtime library, from the same source tree.
- **License**: LGPL-2.1, with the Free Pascal static-linking exception that
  applies to the runtime library.
- **Source of these files**: <https://live.freepascal.org/files/> (the unit
  manifest and sources the official browser compiler demo ships).

## `@bjorn3/browser_wasi_shim` — `src/vendor/browser_wasi_shim/`

- **Project**: <https://github.com/bjorn3/browser_wasi_shim>
- **License**: MIT OR Apache-2.0 (dual licensed; either may be chosen).
- **Version**: 0.4.2, vendored here so the package works from a CDN with no
  additional resolver or dependency graph.
