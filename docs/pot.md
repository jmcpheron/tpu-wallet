# The pleated pot

A second model on the same core as the wallet: a small planter, about the size for a succulent, whose wall is a circular accordion of triangles. The idea is to try the wallet's fold on a shape that bends in many places at once. Press on the rim and the pleats close.

**It has not been printed yet.** Everything below is what the geometry is designed to do and what the tests check about the solid. How it feels in the hand, and how far it really presses, is for the first print to say.

![The configurator, showing the pot as it prints](images/pot-app.jpg)

## Rings and triangles

The pot is a stack of rings. Each ring is a regular polygon lying flat, and each is turned half a side from the ring below. Joining one ring to the next therefore takes two triangles a side: one standing on the lower ring with its point on the upper, and one hanging from the upper ring with its point on the lower. That is the whole wall: `2 × sides × levels` flat triangles, and no curved surface anywhere.

Rings alternate narrow and wide. The first level leans outward from the base, the second comes back in, and so on up. A section through the axis shows the zigzag:

![A section through the axis](images/pot-profile.png)

## Printing it without support

The pot prints standing on its base, so a panel that leans is printed partly over air. The rule is the wallet's: nothing leans more than 45° from upright.

- **Steepest overhang** is worked out from the rings: the angle whose tangent is how far a panel runs sideways over how far it rises. The steepest panels are the ones with a corner on a wide ring. Deeper pleats, more levels or less height all make it steeper. The configurator warns past 45° and refuses past 50°.
- **Plates stand on the face that looks upward.** A panel that leans outward shows its inside face to the sky; one that leans inward, its outside face. Each plate goes on that face, and its sides slope at 45° to it. A step on the other face would be a ledge under an overhang, which is the one thing that cannot be printed. This is why the plates alternate, inside on one level and outside on the next.
- **The rim thickens by leaning in at 45°** rather than stepping.
- The floor and the drain hole are on the bed.

## Thick panels, thin creases

The wall is a skin of one thickness, **Crease thickness**, with a plate added to the middle of each triangle to bring it up to **Panel thickness**. The plates stop short of the fold lines by half the **Crease width**, so the skin is bare exactly where the wall has to bend.

Bending stiffness goes with thickness cubed. At the defaults a panel is 1.0 mm and a crease 0.5 mm, so a crease bends eight times as easily, and the pot should fold along its fold lines instead of buckling wherever it likes. The Plain skin preset leaves the plates out, for comparison.

Because the plates on either side of a ring are on opposite faces, they never meet as a pleat closes. It is skin against skin all the way down.

## Why it has to be rubber

A paper model of this shape does not press down at all. If every fold line keeps its length and every ring keeps its size, the height of each level is fixed: the shape is rigid. For the pleats to close, the wide rings have to grow or the narrow ones shrink.

The **Press** slider in the preview draws that: every level shorter by the same share, each ring resized in turn so the fold lines running up the wall keep their length. The stretch it reports, about a tenth at the defaults, is how much the rings have to change to get there. Paper cannot stretch a tenth. TPU can, many times over, which is what makes the shape possible in this material and no other on the printer.

![The pot in section, pressed 60% of the way](images/pot-pressed.jpg)

The pressed view is a sketch, not a simulation. It says nothing about force, about where the stretch really goes, or about whether the pot stays down or springs back. It stops where the steepest panels reach 75° from upright. The file you download is always the pot as printed.

## How the code builds it

`src/core/pot/` holds the model: `params.ts` is the schema, `layout.ts` the rings and the validation, `pot.ts` the solid.

- **The skin** is built panel by panel. Each triangle of the outer surface is given the crease thickness inward along its own normal, as a slab, so every panel is exactly that thick. Where a fold is a valley seen from outside, the two slabs part on the inside; a fan of points round the fold line fills the wedge, and a cap fills each corner where fans meet. The union is then trimmed to the outer surface, because where a pleat is sharper than a right angle the end of one slab comes out through the face of the next.
- **Both ends are cut, not drawn.** The wall is made one level too long at each end, as a mirror image of the level inside it, and cut back to the bed and to the top.
- **Plates** are convex hulls: a triangle set back from the fold lines, and a smaller one a plate height above it.
- **The floor** is the bottom slice of the first level, which is the convex hull of its two rings.

An offset surface made of rings, which would be simpler, cannot be exact: six triangles in four different planes meet at every corner. `layout.ts` keeps such a surface only for dimensions, the opening and the volume.

`tests/pot.test.ts` builds real solids for every preset and for a seeded sweep of random parameter sets, and checks that each is one watertight piece of the right size and that, layer by layer, nothing reaches out past what the layer below can carry at the allowed lean. It also checks that the middle of every panel is a panel thick with the extra on the upward face, that the fold lines are bare skin, and that the pressed sketch keeps the fold lines their length.

```sh
npm run generate -- --model pot --preset all --out out
npm run inspect -- out/inspect model=pot sides=6
```

## What to find out from a print

- Whether a single-line crease in 95A TPU is watertight and survives being folded.
- How far it presses in practice, and whether it springs back.
- Whether the outward-leaning panels droop at 42°.
- Whether the plates are worth having: print the default and Plain skin and compare.
