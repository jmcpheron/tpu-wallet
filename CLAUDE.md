# TPU Wallet

Parametric print-in-place wallets for flexible filament, with a browser configurator. `README.md` covers the project; `docs/design.md` explains the geometry and is the thing to read before touching `src/core/bifold.ts`.

## Commands

- `npm run dev` starts the configurator at localhost:5173
- `npm test` runs the suite (vitest, node; loads the real CAD kernel, takes a few seconds)
- `npm run typecheck`, `npm run build`
- `npm run generate -- --preset all --out out` writes 3MF and STL files without the browser
- `npm run inspect -- out/inspect [key=value ...]` writes cross-section PNGs at a range of heights; the quickest way to see what a geometry change did

## Layout

- `src/core/` is the model: pure TypeScript, no DOM, runs in a worker and in node. `params.ts` is the schema, `layout.ts` turns parameters into dimensions and validation issues, `idwindow.ts` does the same for the ID window, `bifold.ts` builds the solid.
- `src/worker/` runs the kernel off the main thread. `src/app/` is the UI, vanilla TypeScript plus three.js.

## Things to keep true

- All lengths are millimetres. The model is built in the pose it prints in: z up, standing on its bottom edge.
- The wallet must print without supports. Anything printed over air has to be a bridge across a gap between two walls. `tests/geometry.test.ts` enforces this and that a real card fits every slot; extend those tests rather than weakening them. A hole in a wall (an ID window) is the hard case: its top must be open, a 45° slope, or a flat no wider than `idBridge`.
- The tear-off brace exists only in the print pose. `layout.brace` is set to null for the opened-up preview, and nothing but the ends of the two shells may touch it.
- Kernel objects (`Manifold`, `CrossSection`) hold WASM memory and must be deleted. In `bifold.ts` everything goes through the arena (`t(...)`).
- Adding a parameter: add it to `BifoldParams` and `PARAM_DEFS` in `params.ts`, use it in `layout.ts`. The UI, URL state, CLI and 3MF metadata pick it up from the schema.
