# TPU Wallet

Design a bifold wallet in the browser and download a file your slicer can print in one piece: folded, with no supports and no assembly. It is made for TPU and similar flexible filament.

**Try it: [jmcpheron.github.io/tpu-wallet](https://jmcpheron.github.io/tpu-wallet/)**

![The configurator, showing the wallet as it prints](docs/images/app-as-printed.jpg)

The wallet is a classic half-fold: card slots on each side, and a full-length compartment for bills behind them. Everything about it is a parameter, from the folded size and the number of slots down to the wall thicknesses and the radius on the corners.

| Opened up, with cards in the slots | Cut away at 27 mm, looking down |
| --- | --- |
| ![The wallet opened, with staggered cards](docs/images/app-opened.jpg) | ![A horizontal slice through the print](docs/images/app-cutaway.jpg) |

## An ID window

Each half has its own number of slots. The front slot on either side can open at the top and fan out with the rest, cover its card with a thumb hole to push it up, or open sideways toward the fold. An outside slot on either half holds a transit card you can tap without opening the wallet.

The front slot on one side can be cut away to show an ID. The positions are set up for a California driver's licence or ID card, and each one can be adjusted to fit another card.

| Full | Photo + name |
| --- | --- |
| ![A window showing nearly the whole card](docs/images/id-full.jpg) | ![Two windows: the photo, and the name beside it](docs/images/id-photo-name.jpg) |
| **Mask** | **Cowl** |
| ![The photo behind a mask with eye holes](docs/images/id-mask.jpg) | ![The same, with a head and two ears standing in the hair window](docs/images/id-cowl.jpg) |

- **Full** shows nearly the whole card. The frame laps over its sides and bottom to keep it in.
- **Photo + name** shows the picture and the name lines and covers the address under them. **Photo** shows the picture alone.
- **Mask** and **Cowl** cover the photo too, except for two eye holes and the lower face. Set the eye line and eye spacing to match your own photo.

The card in the preview is a made-up sample, drawn so you can see what each window shows and hides. [docs/design.md](docs/design.md#the-id-window) explains how a window in a wall that prints standing up stays printable.

## A firmer shell, and a brace for the printer

![A slice through the print: a 2 mm shell thinned round the fold, and a web across the open end](docs/images/layer-brace.png)

- **Outer shell** can go up to 2.4 mm without the wallet getting harder to fold. **Fold thickness** caps the walls round the fold, 1.2 mm by default, and they taper back to full thickness a little way along each half. The Sturdy preset is a 1.6 mm shell set up this way.
- **Tear-off brace** prints a thin web across the open edges, the line at the right of the picture. It ties the two halves into a closed triangle so they cannot sway as the print gets tall, and you snip it off afterwards.

## A second model: the pleated pot

![The pot configurator: a faceted planter made of triangles](docs/images/pot-app.jpg)

The same core also makes a small planter whose wall is a circular accordion of triangles, to try the wallet's fold on a shape that bends in many places at once. It is on its own page of the configurator, under **Pot**.

- Every panel is a flat triangle leaning no more than 45°, so it prints standing on its base with no supports.
- Panels are thick and the fold lines between them thin. Stiffness goes with thickness cubed, so at the defaults a crease bends eight times as easily as a panel.
- A **Press** slider squashes the preview and reports how much the rings would have to stretch to get there, which is why this shape works in TPU and not in paper.
- A pot with enough flare can do better than squash. Every other level turns inside out and lies down beside the one below, like a collapsible cup, and the whole thing folds to the height of one level. The **Fold flat** preset is set up for it, and the geometry panel says whether any other design has the room.

The default pot has been printed in TPU: it comes out well and squashes, but does not fold flat. The Fold flat preset is the answer to that and has **not** been printed yet. [docs/pot.md](docs/pot.md) explains the geometry.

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
- The ID windows slice without supports too. The slicer marks the flat top of each window as one layer of overhanging wall, and nothing else.
- A thicker shell with the fold kept thin, and the tear-off brace, slice cleanly as well. With the brace the slicer's jumps across the open mouth drop from about 0.8 a layer to 0.06.
- The ID window positions were measured from the sample image the California DMV published for the licence design issued from October 2025, not from a card in hand.

The default wallet has been printed once. It worked; the walls felt thinner than expected, and the two halves started to sway as the print got tall. The Sturdy preset, **Fold thickness** and the **Tear-off brace** are the answer to that, and along with the ID windows they have **not** been printed yet. The default dimensions come from an existing printed TPU wallet of the same layout (105 × 80 mm folded) and from general print-in-place practice, but the gaps in particular will want tuning for your printer and filament. If you print one, the results are worth an issue.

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
npm run generate -- width=110 slotsLeft=3 slotsRight=1 frontRight=1 cardGap=1.2
npm run generate -- --model pot --preset all  # every pot
```

Parameter names and ranges are in [`src/core/params.ts`](src/core/params.ts), and in [`src/core/pot/params.ts`](src/core/pot/params.ts) for the pot.

## Printing

Print it in the orientation it loads in, standing on its bottom edge, in roughly 95A TPU with 0.2 mm layers. No supports, no brim. Since every wall is two or three lines thick, infill settings do nothing. If the halves sway toward the top of the print, turn on the tear-off brace. [docs/printing.md](docs/printing.md) has the details and a table of what to adjust when something comes out too tight or too loose.

## How the project is laid out

```
src/core/      The models. Pure TypeScript, no browser APIs.
  schema.ts      What a parameter schema is, for any model
  params.ts      The wallet's schema: the single source for the UI, URLs, CLI and file metadata
  layout.ts      Parameters -> dimensions, plus validation
  idwindow.ts    The ID window: outlines of what is cut from the front wall
  bifold.ts      Dimensions -> solid
  contents.ts    Where cards and cash sit, for the preview and the fit tests
  pot/           The pleated pot: its own params, layout and builder
  export/        STL and 3MF writers
src/worker/    Runs the CAD kernel off the main thread
src/app/       The configurator: controls, 3D preview, downloads. One page per model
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

- Other layouts built on the same core: a card sleeve, a trifold, a coin pocket.
- More folding shapes after the pot: a twisting version, a squeeze-open coin purse, a bag.
- ID window positions for other states and countries, and for the vertical licences issued to under-21s.
- A catch that holds the wallet shut: a tab over the top, or teeth that engage as it closes.
- Embossed text or a pattern on the outside.
- Presets for other card and banknote sizes, and nozzle-aware wall thicknesses.

## License

MIT. Wallets you make with it are yours to do what you like with.
