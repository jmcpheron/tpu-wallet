# TPU Wallet

Design a bifold wallet in the browser and download a file your slicer can print in one piece: folded, with no supports and no assembly. It is made for TPU and similar flexible filament.

**Try it: [jmcpheron.github.io/tpu-wallet](https://jmcpheron.github.io/tpu-wallet/)**

![The configurator, showing the wallet as it prints](docs/images/app-as-printed.jpg)

The wallet is a classic half-fold: card slots on each side, and a full-length compartment for bills behind them. Everything about it is a parameter, from the folded size and the number of slots down to the wall thicknesses and the radius on the corners.

| Opened up, with cards in the slots | Cut away at 27 mm, looking down |
| --- | --- |
| ![The wallet opened, with staggered cards](docs/images/app-opened.jpg) | ![A horizontal slice through the print](docs/images/app-cutaway.jpg) |

## The idea

A flexible wallet does not need to be printed flat and folded, or printed in parts and glued. It can be printed standing on its bottom edge, already folded, so that every wall is vertical and every compartment is simply a gap between two walls that happens to open at the top.

- **It prints as a narrow V.** The two halves are a few degrees apart on the bed, so they cannot fuse, and the part comes off the printer already wanting to stay closed.
- **Slots are gaps.** A card slot is a 1 mm gap between two thin walls, closed at the bottom and both sides. Nothing bridges anything wider than the gap itself, so there is no support to remove.
- **The outer shell is longer than the liner.** They are concentric round the fold, and joined along the bottom everywhere except near the fold. When the wallet opens flat the extra shell has somewhere to go: it bows outward.

[docs/design.md](docs/design.md) goes through the geometry in detail.

## Status

This is a new project. What has been checked so far:

- The generator is covered by tests that build real solids and prove, for the presets and for a sweep of random parameter sets, that the result is one watertight piece, that a real card fits every slot and rests on a floor, that a folded bill has a clear path, and that nothing needs support.
- The default wallet slices cleanly in Bambu Studio 2.9 as walls only: 400 layers at 0.2 mm, no sparse infill, no supports, and bridges only at the two places the design intends.

What has **not** been done yet is a print of the generated file. The default dimensions come from an existing printed TPU wallet of the same layout (105 × 80 mm folded) and from general print-in-place practice, but the gaps in particular will want tuning for your printer and filament. If you print one, the results are worth an issue.

## Using it

### In the browser

Use the [hosted version](https://jmcpheron.github.io/tpu-wallet/), or run it locally:

```sh
npm install
npm run dev
```

Open the address it prints. Change anything on the left and the model rebuilds as you drag. The address bar always holds a link to the current design. **Download 3MF** gives you the file to slice; STL is there if your slicer prefers it.

The preview has two poses. *As printed* is exactly what is in the file. *Opened up* spreads the halves so you can see the slots; it changes the picture only, never the download.

### From the command line

```sh
npm run generate                              # the default wallet, 3MF and STL, into out/
npm run generate -- --preset all              # every preset
npm run generate -- width=110 pocketsPerSide=3 cardGap=1.2
```

Parameter names and ranges are in [`src/core/params.ts`](src/core/params.ts).

## Printing

Print it in the orientation it loads in, standing on its bottom edge, in roughly 95A TPU with 0.2 mm layers. No supports, no brim. Since every wall is two or three lines thick, infill settings do nothing. [docs/printing.md](docs/printing.md) has the details and a table of what to adjust when something comes out too tight or too loose.

## How the project is laid out

```
src/core/      The model. Pure TypeScript, no browser APIs.
  params.ts      Parameter schema: the single source for the UI, URLs, CLI and file metadata
  layout.ts      Parameters -> dimensions, plus validation
  bifold.ts      Dimensions -> solid
  contents.ts    Where cards and cash sit, for the preview and the fit tests
  export/        STL and 3MF writers
src/worker/    Runs the CAD kernel off the main thread
src/app/       The configurator: controls, 3D preview, downloads
scripts/       generate.ts (CLI) and inspect.ts (cross-section images for development)
tests/         Vitest suite; builds real geometry
docs/          Design notes and the printing guide
```

Geometry is built with [Manifold](https://github.com/elalish/manifold), compiled to WebAssembly, and drawn with [three.js](https://threejs.org). There is no server: the whole thing is a static site.

```sh
npm test            # the test suite
npm run typecheck
npm run build       # static site into dist/
```

## Putting it online

The build uses relative paths, so `dist/` works from any URL.

**GitHub Pages.** This is how the hosted version is published. The included workflow tests, builds and deploys on every push to `main`. For a fork, set Settings → Pages → Source to "GitHub Actions" once.

**Vercel, Netlify, Cloudflare Pages.** Import the repository; the defaults for a Vite project (`npm run build`, output `dist`) are right.

## Where this could go

- Other layouts built on the same core: a card sleeve, a trifold, a coin pocket, an ID window.
- Asymmetric halves, with a different slot arrangement on each side.
- Embossed text or a pattern on the outside.
- Presets for other card and banknote sizes, and nozzle-aware wall thicknesses.

## License

MIT. Wallets you make with it are yours to do what you like with.
