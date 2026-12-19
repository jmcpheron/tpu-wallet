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

### A thinner fold

Neither wall has to be as thick round the fold as it is along the halves. **Fold thickness** is a cap on both: wherever the shell or the liner is thicker than that, it is thinned round the fold. At the defaults the cap equals the shell (1.2 mm) and nothing changes. Raise **Outer shell** to 2 mm and the wallet gets a firmer back while the part that bends stays at 1.2:

![Cross-section 40 mm up, with a 2 mm shell and a brace](images/layer-brace.png)

- The face that moves is always the one toward the bill gap. The outside of the shell and the inside of the liner stay where they were, so the wallet's size and the radius of the fold do not change, nothing shows from outside, and bills get a little more room exactly where they bend.
- The walls stay thin for 8 mm along each half before thickening (**Thin stretch**), because the bending is not confined to the arc: the free stretch of shell beside it bows too.
- They taper back to full thickness over 4 mm for every millimetre of difference, rather than stepping, so there is no corner for a crease to start from.

The thickness changes along the wall, never up it, so none of this is an overhang. The floor of the bill gap is made deep enough to reach the walls where they are thinned.

## The brace

On the printer the two halves are joined only at the fold. Each is a tall flap of rubber, free at the open edge, and the taller the print gets the more a passing nozzle or a jerk of the bed can move it. The **Tear-off brace** is the picture above's line across the open end: a web, 0.8 mm thick, that ties the two open edges together and turns the V into a closed triangle.

- It joins the wallet in two places only: a short tab out of the end of each shell. Everywhere else it stands at least 1.5 mm clear of the open edges it passes.
- It joins the shell because the shell is the tallest wall. The brace runs from the bed to where the shell's top corner starts to round over.
- It is a plain vertical wall standing on the bed. Nothing about it is printed over air.
- It is in the print pose only. The opened-up preview and the dimensions leave it out.

Closing the loop also changes how the layer is drawn. With the mouth open, the slicer finishes one half and jumps to the other; in Bambu Studio 2.9 at the default sizes that is about 0.8 jumps a layer straight across the widest part of the opening. With the brace the outer wall is one unbroken loop round the whole print, and that falls to 0.06 a layer.

To remove it, snip the web down the middle, fold each flap outward and trim it off flush with the shell.

## Slots that differ

The two halves need not match. Each has its own number of slots, and each front slot opens one of three ways.

**Uneven counts.** The fold is shared, so its radius is still set as above, from the deeper of the two stacks. The other half's slots fill in from the liner inward, and its inside face simply sits further back: closed, there is a little more air on that side. The shell, liner and bill gap are identical on both halves, and so is everything about the fold.

**Push-up.** The front wall rises to cover the card but for `pushReveal`, and has a thumb hole through it to push the card up and out. The hole is round at the bottom and comes to a 45° point at the top, so, like the ID window, nothing over it is printed over air.

**Side.** The slot opens toward the fold. Its front wall starts `sideReveal` past the card's end, which leaves that much of the card showing to slide it out by, and the gap has a floor, a seam at the open edge, and a roof, but no seam at the fold end. The roof is the one part drawn in (r, z) rather than (u, z): a wedge that rises at 45° off the back of the front wall. That way it needs nothing behind it to bridge to, which matters because the wall behind a side slot is usually the shorter.

Only the front slot can be anything but a top-loading one. A covered slot hides more of the card behind it than a fanned one, so the layout warns when that card would show less than 5 mm.

**Outside.** A wall and a gap on the outside of the shell, covered like a push-up slot. It runs from the slot start to the open edge like the slots inside, so its fold end sits a few millimetres into the stretch of shell that bows when the wallet opens; raise **Floor gap at fold** if that stiffens the fold too much for your filament. It adds to the thickness of its own half only, and the brace still touches nothing but the shell.

## The ID window

The front slot on one half can be turned into an ID holder. Its wall is taller than the other slot walls, so only a few millimetres of the card stand above it, and windows are cut through it.

A window here is a hole in a wall that prints standing up, so its top edge is printed over air. That is the one thing the rest of the design avoids, and the windows keep it to something a printer can do. The top of every opening is one of three things:

- **Open.** The full window has no top rail by default. It runs out through the top of the wall, and its two top corners lean in over the card at 45°. The card is held the way every other card is: by the gap it sits in, and by the frame lapping over its sides and bottom.
- **A 45° slope.** Each layer reaches one layer height past the one below. The corners of the photo window, the brow of each eye hole, and the peak over the nose in the mask are all slopes.
- **A short flat.** Whatever is left between two slopes is bridged, and it is never wider than the **Longest bridge** setting, 12 mm by default.

A window too wide and too short to be closed that way is split into panes by thin bars. That is why the name window has a bar through it: the name lines are about 28 mm wide and only 5 mm tall. Raising **Longest bridge** removes the bars, and at 49 mm or more gives the full window a top rail, if your printer can be trusted with spans that long in TPU.

The mask is the same rule used for effect. Its lower window rises to a point under the nose because a point is what prints, and the head and ears of the cowl are plain upward-pointing shapes standing in the hair window.

The thumb notch shares this wall. Where the full notch would cut through the rail above a window, it is made shallower or left out.

Positions are given in millimetres from the left and bottom edges of the card. The defaults are for the California licence and ID design issued from October 2025:

| | From left | From bottom | Size |
| --- | --- | --- | --- |
| Photo | 5.5 | 10.6 | 25.6 × 33.9 |
| Name lines | 32.3 | 30.4 | 28 × 5.3 |
| Eyes, in the DMV's sample | centred 0.5 right of the photo's middle | 29.2 | 7.2 apart |

The address starts about 0.3 mm under the name lines, so the bottom edge of the name window is the measurement that matters most for privacy. The card rests on the slot floor, which fixes its height, and it has 1.4 mm of play side to side.

`idwindow.ts` works all of this out in card coordinates and hands `bifold.ts` two lists of outlines in the half's `(u, z)` frame: what to cut from the wall, and what to put back (the cowl). With a window the two halves are no longer mirror images, so the builder makes the front wall of each half separately and shares everything else.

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

The sheets for one half are unioned in the straight frame, the vertical edges are rounded off, and only then is the half tilted into the print pose. The other half is its mirror image. Two extruded arcs complete the fold. A wall that is thinner round the fold is still one plain sheet at the thin size, from fold to open edge, with a second piece laid against it past the taper; that way the faces the arcs join are written, not computed.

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
- Layer by layer, nothing is farther from support than half the widest bridge allowed, measured through the plastic of that layer. This is the check that sees a window: the first one measures the narrow way across a thin wall and would pass a bridge of any length.
- With walls thicker than the fold: both are thin round the fold and whole again past the taper, the bill path is still clear, and the floor still reaches both walls where they are thin.
- With the brace: each layer gains exactly one hole (the V has become a loop) up to the height the brace stops at, and half a millimetre out from the open edge there is plastic at the tab and nowhere else.
- For each ID window: the frame overlaps the card's sides and bottom, the parts meant to show are open, and the parts meant to be hidden (the address, the name, the face between the eyes) are covered.
- With slots that differ: each half's inside face is where its own stack puts it; a push hole is open with wall above and below; a card in a side slot slides out to the fold without touching plastic, where a top slot's card is stopped by its seam, and cannot be lifted out through the roof; an outside slot adds to its own half's thickness only.

For a quick look at what a change did, `npm run inspect` writes cross-sections like the ones on this page.

## Adding to it

**A parameter.** Add it to `BifoldParams` and `PARAM_DEFS` in `params.ts`, then use it in `layout.ts`. The form, URL state, CLI and 3MF metadata all read the schema.

**A new wallet layout.** The reusable pieces are the sheet-in-`(u, z)` approach, the placement function and the fit tests.

**A new model.** It gets its own params, layout and builder in a folder of `src/core/`, a page of its own in the app, and a branch in the worker. The schema, controls, store, viewer and exporters are shared. The pleated pot in `src/core/pot/` is the example; [pot.md](pot.md) describes it.
