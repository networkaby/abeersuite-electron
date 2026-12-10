---
name: photo-edits-jpeg-before-lossless
description: AI photo edits made before 2026-12-10 were saved as JPEG q92; later ones are lossless WebP. A re-save from the originals is planned, not done.
type: project
---

Until 2026-12-10, every AI photo edit from `photo-edit.mjs` (cutout, blank, crop, straighten) was saved as **JPEG quality 92**, and the steps in between were re-saved as JPEG too. From 2026-12-10 (the change that added `light`), all edits are saved as **lossless WebP**.

**How to tell them apart:** each entry in `prep.edits` (R2 prep state) has `url`, `original`, `edit`, `at`.
- The `url` extension is the clearest sign: `.jpg` = old JPEG edit, `.webp` = lossless.
- `at` before the commit that switched to lossless is the backup check.
- A restored photo has no record, so leave it alone.

**The record does not keep the edit settings** (the blank box, a hand crop box, the straighten angle, `--solid`). When redoing:
- cutout and automatic crop can be run again exactly
- for a hand crop or straighten, match the angle or box against the old edited photo
- an MRP blank needs its box placed again by eye on the original
- a chained edit ("cut out, then cropped") reruns every step from the original

**Planned, not done (owner, 2026-12-10):** add a "re-save" mode to product-prep Part 5. It should:
- re-run each `.jpg` edit from its `original`, saved as lossless WebP
- compare the result with the old edited photo, and send it only if it matches
- report anything it could not match

The benefit is modest: customers get Cloudinary's `f_auto`/`q_auto` copy, so the gain is in cleaner edges and text and a better master for later edits.

**Why:** so old JPEG edits and new lossless ones are not mixed up or redone twice.

**How to apply:**
- Before any re-save batch, list the products whose `prep.edits` still have `.jpg` urls. Treat only those.
- Never re-edit a `.webp` one.
- Never use the old edited photo as the starting point. Always start from `original`.
