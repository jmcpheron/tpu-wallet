# How the wallet is designed

This explains the shape the generator produces and why, and then how the code builds it. Read it before changing `src/core/bifold.ts`.

## The print pose

The wallet prints standing on its bottom edge, folded nearly shut. Looking down on the print bed, it is a narrow V:

![Cross-section 8 mm up](images/layer-08mm.png)

That one picture is most of the design. From the outside in, each half is a stack of thin vertical walls with gaps between them:

| Layer | Default | What it is |
| --- | --- | --- |
| Outer shell | 1.2 mm | The outside of the wallet. Runs the full height and round the fold. |
| Bill gap | 1.6 mm | Where cash goes. |
| Liner | 0.8 mm | Separates cash from cards. Also runs round the fold, 4 mm lower than the shell. |
| Card gap 1 | 1.0 mm | The back card slot. |
| Slot wall 1 | 0.8 mm | |
| Card gap 2 | 1.0 mm | The front card slot. |
| Slot wall 2 | 0.8 mm | The inside face of the wallet. |

Printing in this pose is what makes the wallet possible as a single flexible part:

- Every wall is vertical, so nothing overhangs.
- A compartment is just a gap. It is open at the top because the printer never closed it.
- The part is printed in the shape it spends its life in. It rests closed, and opening it flexes the fold rather than a crease.

## Closing the gaps

A gap is only filled where it has to be shut: a floor along the bottom and a seam at each side. Further up, the same slice shows the slots open, with the thumb notch through the front wall:

![Cross-section 40 mm up](images/layer-40mm.png)

Slots are staggered so the cards fan out: the back slot's floor is 12 mm higher than the front's. Rather than fill the space under a raised slot with a solid block, it is left hollow with a roof. That roof is printed over air, but only across the 1 mm width of the card gap, which any printer bridges without noticing. The same goes for the one other overhang in the model, where the bill compartment's seam follows the rounded top corner. Both are covered by a test (see below).

## The fold

The shell and the liner go round the fold as two concentric arcs. The shell's arc has the larger radius, so the shell is longer than the liner, by about 8 mm at the default sizes.

That difference is what makes a folded print awkward to open: laid flat, the liner is straight and the shell has 8 mm too much length. So near the fold the two are deliberately not joined. The floor of the bill compartment stops 12 mm short of the fold on each half:

![Cross-section at the first layers](images/layer-0.8mm.png)

Across that stretch the shell is free, and when the wallet opens it bows outward. The floor thins toward the fold over its last few millimetres so the point where the shell peels away is a soft transition instead of a hard corner.

The radius of the fold is not a free parameter. It is set so that when the wallet is fully closed, the two inside faces sit `closeGap` apart: the liner's inner radius is the thickness of the card slot stack plus half that gap. The wallet is printed a few degrees more open than that (`printAngle`), which keeps the halves from fusing on the bed and costs nothing, because closing it the rest of the way is a tiny change in the hinge's curvature.

## Edges

- The top corners at the open edge are rounded. No overhang is involved, since material only goes away as the print climbs.
- The bottom corners get a 45° chamfer instead of a radius. A radius there would start nearly horizontal and print badly; a chamfer is self-supporting.
- The long vertical edges at the open end are rounded in plan, which is free on a vertical print.

## How the code builds it

### Coordinates

Each half is modelled in its own straight frame:

- `u` runs along the half, from the fold (`u = 0`, where the straight wall meets the hinge arc) to the open edge (`u = L`).
- `r` runs through the thickness, measured from the fold axis. Small `r` is the inside face, large `r` is the outside.
- `z` is up.

`layout.ts` turns parameters into numbers in this frame: the `r` range of every wall and gap, slot heights, where the floor starts. It also produces the validation messages. It is plain arithmetic with no kernel dependency, so the UI can run it on every keystroke.

### Sheets

`bifold.ts` then builds each layer as a sheet: an outline drawn in the `(u, z)` plane, given a thickness in `r`.

- A wall's outline is its silhouette: a rectangle with the corner treatments, minus the thumb notch for slot walls.
- A gap's filler is that same silhouette minus the cavity. For a card slot the cavity is the card's rectangle, open at the top. For the bill compartment it is the liner's outline shrunk by the seam width, which is what makes the seam follow the rounded corner at constant thickness.

The sheets for one half are unioned in the straight frame, the vertical edges are rounded off, and only then is the half tilted into the print pose. The other half is its mirror image. Two extruded arcs complete the fold.

### Exactness

Solids that share a face only merge cleanly if the face really is shared. Two things take care of that:

- Fillers extend 0.05 mm into the walls on either side, so those unions always have real overlap.
- Where surfaces must meet flush, they are made from the same numbers. Layer boundaries are computed once in `layout.ts`. The tilt into the print pose is done by a function, `placer`, that both the halves and the hinge arcs use, so the arc ends and the wall ends are identical to the last bit.

### Checking it

`tests/geometry.test.ts` builds real solids and checks what matters about them, for every preset and for a seeded sweep of random parameter sets:

- One watertight piece, of the size asked for.
- A card-sized box placed in each slot intersects no plastic, and one pushed half a millimetre down does: the card fits and has a floor under it.
- Probe points along the path of a folded bill are all in open air.
- Layer by layer, anything not supported by the layer below (allowing a 45° lean) is narrower than the gap it sits in. That is the "prints without support" claim, stated as a test.

For a quick look at what a change did, `npm run inspect` writes cross-sections like the ones on this page.

## Adding to it

**A parameter.** Add it to `BifoldParams` and `PARAM_DEFS` in `params.ts`, then use it in `layout.ts`. The form, URL state, CLI and 3MF metadata all read the schema.

**A new wallet layout.** The reusable pieces are the sheet-in-`(u, z)` approach, the placement function and the fit tests. A second model would get its own params, layout and builder alongside the bifold's, and the app would grow a model picker.
