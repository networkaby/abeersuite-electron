---
name: photo-edits-jpeg-before-lossless
description: AI photo edits made before 2026-12-10 were saved as JPEG q92; later ones are lossless WebP. The re-save is the photo-resave skill (built 2026-12-10, server edit=resave needs a d_office deploy).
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

**Built as the `photo-resave` skill (owner, 2026-12-10)** — `.claude/skills/photo-resave/SKILL.md`, not a Part 5 mode:
- reruns each `.jpg` edit from its `original` as lossless WebP, compares with the old edit, sends only a match with `edit=resave`, reports the rest
- no full Part 4 / 6: the match check is the verification
- the stage is untouched; `resave` keeps the edit's name and original, and marks the photo done so the next Part 5 skips it
- Published products show the new photo on the shop at once
- every old (.jpg) AI edit is re-saved, no "worth it?" judgement; after the match check the redo gets `light auto`, kept only when it changed something and whites / colours / text are fine (sent as a second `edit=light` upload; the photo stays done)
- photos with no AI edit, copied maker photos included, are never touched
- only Published → Ready → Draft; Start, Attention, Touch-up and Unpublished are skipped and counted in the report
- the edit list is `GET /api/agent/prep/<id>` as text lines "Photo n: … (original: …)"; old = current url `.jpg`
- the server's `resave` goes live only with a `d_office` deploy; the skill's start check stops until then

The benefit is modest: customers get Cloudinary's `f_auto`/`q_auto` copy, so the gain is in cleaner edges and text and a better master for later edits.

**Why:** so old JPEG edits and new lossless ones are not mixed up or redone twice.

**How to apply:**
- Before any re-save batch, list the products whose `prep.edits` still have `.jpg` urls. Treat only those.
- Never re-edit a `.webp` one.
- Never use the old edited photo as the starting point. Always start from `original`.
