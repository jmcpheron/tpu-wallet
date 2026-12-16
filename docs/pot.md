# The pleated pot

A second model on the same core as the wallet: a small planter, about the size for a succulent, whose wall is a circular accordion of triangles. The idea is to try the wallet's fold on a shape that bends in many places at once. Press on the rim and the pleats close.

**The default pot has been printed once, in TPU.** It came out well, and it squashes when pressed, but it does not fold flat. [Folding flat](#folding-flat) below is the answer to that: a different proportion of the same wall, which has not been printed yet. Everything else here is what the geometry is designed to do and what the tests check about the solid.

![The configurator, showing the pot as it prints](images/pot-app.jpg)

## Rings and triangles

The pot is a stack of rings. Each ring is a regular polygon lying flat, and each is turned half a side from the ring below. Joining one ring to the next therefore takes two triangles a side: one standing on the lower ring with its point on the upper, and one hanging from the upper ring with its point on the lower. That is the whole wall: `2 × sides × levels` flat triangles, and no curved surface anywhere.

Rings alternate narrow and wide. The first level leans outward from the base, the second comes back in, and so on up, or the other way about if **First fold** is set to In. A section through the axis shows the zigzag:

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

The printed default bears this out. It gives under a hand and comes back, and it never gets near flat: a tenth is a lot to ask of every ring at once, and even if they gave it, the pleats of a straight-sided pot would all be trying to lie in the same place.

## Folding flat

There is one other shape the same triangles fit with nothing stretched at all. Turn a level upside down, so that its upper ring is below its lower one, and every length in it is unchanged. So turn every other level over. The rings now lie at just two heights, the even ones on the table and the odd ones one level up, and the wall zigzags between them. The whole pot is one level tall. This is how a collapsible camping cup folds.

![The Fold flat preset as it prints](images/pot-flat-profile.png)

![The same pot folded](images/pot-flat-folded-profile.png)

Whether the wall can actually lie like that depends on one thing: **the pot has to flare.** Folded, each ring sits beside the ring two below it, and what separates them is two levels' worth of flare. In a straight-sided pot that is nothing, and the levels would have to pass through each other. The layout works out the room between one folded level and the next, half way up, and compares it with what the two have on the faces they turn toward each other: skin and plate against skin and plate where they join at a wide ring, and only any outside plates where they join at a narrow one. **Folds flat** in the geometry panel gives both numbers. At the default pot it is 0.7 mm of room for 2.4 mm of wall.

The **Fold flat** preset is the pot rearranged to pass:

- **20° of flare**, with levels 7 mm tall, for 2.5 mm of room.
- **First fold: In**, which makes the wall a staircase. The even levels are risers, nearly upright; the odd levels are treads, leaning out at 44°. It is the odd levels that turn over, and a level that already leans is most of the way to flat, so it has the least to get through.
- Twelve sides, so the rings are close to round, and thinner panels: 0.8 mm on a 0.45 mm skin.

It is 45 mm tall as printed and about 7 mm folded.

![The Fold flat preset in the configurator](images/pot-flat.jpg)

![And folded](images/pot-flat-folded.jpg)

Getting from one shape to the other is not free. Half way over, a level is flat, and its fold lines are too long to lie between its two rings: the rings have to give about 6% to let it through, and then they get it back. That is a snap, like turning a contact lens inside out, and it is what should hold the pot folded. Six per cent of one level at a time is a good deal less than eleven of all of them together.

With a pot that folds, the **Press** slider shows the fold instead of the squash: the levels go over one at a time from the top, and the two rings of the one that is turning give way by what its fold lines need. As before it is a picture. The triangles are moved, not bent, so where a real crease would roll round in a curve the drawing runs one wall a little way into the next.

What it leaves out is everything that decides whether this works in the hand:

- 95A TPU is far stiffer than the silicone of a camping cup. It may take a firm push for each level, and it may not stay down.
- A folded crease is bent nearly double. The check gives it room half way up the level, not at the fold itself, so the folded pot will stand a little taller than the number.
- The treads carry plates. If they will not turn, lower **Panel thickness** toward the crease thickness: thinner panels buckle through where thick ones have to snap.

## How the code builds it

`src/core/pot/` holds the model: `params.ts` is the schema, `layout.ts` the rings and the validation, `pot.ts` the solid.

- **The skin** is built panel by panel. Each triangle of the outer surface is given the crease thickness inward along its own normal, as a slab, so every panel is exactly that thick. Where a fold is a valley seen from outside, the two slabs part on the inside; a fan of points round the fold line fills the wedge, and a cap fills each corner where fans meet. The union is then trimmed to the outer surface, because where a pleat is sharper than a right angle the end of one slab comes out through the face of the next.
- **Both ends are cut, not drawn.** The wall is made one level too long at each end, as a mirror image of the level inside it, and cut back to the bed and to the top.
- **Plates** are convex hulls: a triangle set back from the fold lines, and a smaller one a plate height above it.
- **The floor** is the bottom slice of the first level, which is the convex hull of its two rings.
- **The folded preview** (`foldPot`) is the same wall built on the rings where folding puts them. A triangle read in the same order after its level has turned over has a normal that points the other way, so its thickness and its plate go with it, and the level comes out inside out, as it should. Nothing is cut back to the outer surface here, because folded there is no single outer surface to cut to.

An offset surface made of rings, which would be simpler, cannot be exact: six triangles in four different planes meet at every corner. `layout.ts` keeps such a surface only for dimensions, the opening and the volume.

`tests/pot.test.ts` builds real solids for every preset and for a seeded sweep of random parameter sets, and checks that each is one watertight piece of the right size and that, layer by layer, nothing reaches out past what the layer below can carry at the allowed lean. It also checks that the middle of every panel is a panel thick with the extra on the upward face, that the fold lines are bare skin, and that the pressed sketch keeps the fold lines their length. For folding it checks that the default is refused and the Fold flat preset accepted, that the folded rings are the printed rings at two heights with every length the same, and that the folded solid is one piece which keeps nearly all its volume, where a pot folded without room loses a fifth of it to walls lying in each other.

```sh
npm run generate -- --model pot --preset all --out out
npm run inspect -- out/inspect model=pot sides=6
```

`inspect` writes `profile.png`, the upright section, and `folded.png`, the same section folded (`fold=0.5` for half way).

## What prints have said

- The default pot, in TPU: prints cleanly and squashes under a hand, but does not fold flat.

## What to find out next

- Whether the Fold flat preset folds: how hard each level is to turn, whether it stays down, and how tall it really is folded.
- Whether its treads, at 44°, print as cleanly as the default's panels did at 42°.
- Whether a single-line crease in 95A TPU is watertight, and how many folds it survives.
- Whether the plates are worth having: print the default and Plain skin and compare.
