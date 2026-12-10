# Printing the wallet

## Before you start

The default sizes have been sliced and checked but not yet test-printed (see the README's status section). Treat a first print as a calibration piece. The Slim preset is the quickest way to find out how the gaps behave on your machine.

## Orientation

Print it exactly as the file loads: standing on its bottom edge, the open top of the pockets facing up. Do not lay it flat and do not let the slicer auto-orient it. Auto-arrange is fine.

It needs about 105 × 32 mm of bed and 80 mm of height at the default size.

## Settings

| Setting | Value | Why |
| --- | --- | --- |
| Material | TPU, about 95A | Softer grades work but string more and are harder to feed. |
| Nozzle | 0.4 mm | The default walls are 0.8 and 1.2 mm: two and three lines. |
| Layer height | 0.2 mm | |
| Wall generator | Arachne, if your slicer has it | It fits the thin walls exactly instead of leaving gaps or stubs. |
| Supports | Off | Nothing needs them. |
| Brim | Off | The footprint is wide and TPU sticks well. |
| Infill | Anything | Every wall is solid perimeters. The only filled areas are the floors. |
| Speed | 20 to 30 mm/s for walls | Thin, tall, flexible walls move if pushed. |
| Retraction | As tuned for your TPU | Stringing across the card gaps is the main thing to avoid. |
| Seam | Aligned or rear | Keeps the seam in one line instead of scattered over the outside. |

Dry the filament first. Wet TPU strings and blobs, and in a 1 mm gap that means slots that grip too hard or weld shut in spots.

## ID windows

Nothing changes: still no supports. The top of each window is a slope or a short flat bridge in a wall two lines thick, at most 12 mm wide by default. If those flats sag or string on your machine, lower **Longest bridge**, which trades flat span for bigger 45° corners and more bars. Extra part cooling helps TPU bridge.

The eye holes of the mask are about 4 mm wide, close to the smallest thing a 0.4 mm nozzle draws cleanly in TPU. Expect to pick a wisp or two out of them.

Measure your own card before printing a mask or a photo window. Faces are not all in the same place in the picture, and a millimetre matters.

## After printing

The slots will feel tight at first. Slide a card in and out of each a few times to break any wisps, then leave cards in overnight; TPU relaxes a little around them.

## Tuning

| What you see | Change |
| --- | --- |
| Cards will not go in, or slot walls are fused in places | Raise **Slot gap** by 0.1 to 0.2 mm. Check for stringing before blaming the gap. |
| Cards fall out | Lower **Slot gap**, or lower **Card reveal** so more of the card is covered. |
| Cards are hard to grab | Raise **Card reveal**, or deepen the **Thumb notch**. |
| The two halves are fused together | Raise **Print angle** or **Closed gap**. |
| Wallet springs open instead of resting closed | Lower **Print angle**. |
| Wallet is stiff to open, or the outside wrinkles badly at the fold | Raise **Floor gap at fold** so more of the shell is free to bow. |
| Bills are hard to get in | Raise **Bill gap** or **Liner drop**. |
| Walls feel flimsy | Go up one line width on **Outer shell** (1.6 mm), or use a harder TPU. |
| Mask eye holes miss your eyes | Measure from the bottom edge of the card to your eyes and set **Eye line**; set **Eye spacing** and **Eyes left or right** the same way. |
| A sliver of the address shows under the name | Raise **Name bottom edge** (under fine tuning) by a few tenths. |
| The ID slides out too easily | Lower **ID reveal**, widen the **Frame width**, or lower **Slot gap**. |
| Too thick in the pocket | Start from the Slim preset: one slot per side and a 0.8 mm shell. |
| Thin walls print as one line or with gaps | Make wall thicknesses exact multiples of your line width, or switch to Arachne. |

## Other materials

Anything flexible enough to fold repeatedly should work: TPE, softer TPUs, flexible PETG blends at a push. Rigid filament will not: the fold is a living hinge that bends through nearly 180°.
