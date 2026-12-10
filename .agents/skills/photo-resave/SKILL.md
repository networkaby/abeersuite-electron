---
name: photo-resave
description: Redo AbeerSuite's old AI photo edits (saved as JPEG before 2026-12-10) as lossless WebP — from each edit's original, the same edit again (cut-out, crop, straighten, blanked MRP), compared with the old edit and swapped in only on a match. No new improvements, no stage, text or order change. Use when the owner says "re-save photos", "redo old edits lossless", "photo resave", "replace the JPEG edits", or runs /photo-resave.
---

> **Talk in SKUs.** Name products by SKU + name to people; the `id` is for API calls only.

# Photo resave

Until 2026-12-10 every AI photo edit was saved as JPEG quality 92; since then they are lossless WebP (agent note `docs/agent-notes/project_photo_edits_jpeg_before_lossless.md`). This skill replaces the old JPEG edits with the **same** edit redone lossless from the original. It is a quality swap, not a new treatment.

Key, run modes and `$PE` setup: product-prep `SKILL.md` Setup and `photos.md` "How". Tool: `.claude/skills/product-prep/photo-edit.mjs`.

## Start checks — all must pass, else stop and tell the owner

1. `grep -c "jpeg(" photo-edit.mjs` prints `0`, and `upright()` uses `.png().toBuffer()` (no hidden JPEG re-save).
2. The server accepts `edit=resave`: send one to a product with no edit record — the answer must be the 422 "resave only replaces an AI edit", **not** 400 "edit must be one of …". A 400 → the server change is not deployed yet: tell the owner a `d_office` deploy is needed, stop.

## What to treat

Only `prep.edits` entries (read the product: `GET /api/agent/products/<id>`) that are **both**:
- an old JPEG edit: `url` ends `.jpg` / `.jpeg`, or has no extension and `at` is before `2026-12-10`;
- still in the gallery (`photos` lists the url).

Skip `.webp` edits. Never touch a photo with no edit record.

## Which products

The ones the owner names (`sku=`, `q=`), else scan the list (`need=all`, every stage, page through) for products with such edits. **Show the count and the list first.** Default: a **trial of 5 products**, then report and wait for the owner's go. "Do all" → no trial.

## Per edit

1. Download the `original` (its direct link) and the current photo (`/photos/<n>`).
2. Rerun the chain named in `edit` ("cut out onto white, then cropped to the product" = cutout → crop), in order, **on the original** — never on the old edited photo. Every output is `.webp`:
   - **cutout** — `--solid` for a box, card or pack (as `photos.md`).
   - **crop** — auto first; a different frame from the old edit → pass a box that matches the old crop.
   - **straighten** — estimate the angle from the old edit (compare edges with the original).
   - **blank** — the same box as the old blank; follow the `photos.md` MRP rule.
   - **light** — never: there are no old JPEG `light` edits.
3. **Compare** the new result with the old edit, side by side. A match needs all of: the whole product present; the same framing and angle within a few %; any blank in the same place; text as sharp or sharper; no ragged edge, ghost background or hole. No match → do **not** send; put it on the report.
4. Send a match:
   ```bash
   curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -F "edit=resave" -F "file=@$PE/p<n>-resave.webp;type=image/webp" \
     "$PRODUCT_COPY_WRITE_URL/api/agent/products/<id>/photos/<n>"
   ```
   The server keeps the edit's name and original, puts the new link in place and marks the photo done (the next Part 5 leaves it alone). Read the product again before the next photo — links change.

## Never

- change the stage, text, specs or photo order;
- edit from the old edited photo;
- add improvements (no `light`, no new crop or cut-out the old edit did not have);
- run Part 4 / 6 on everything — the match check is the verification. Only list "run Part 4 on SKU …" for a result that came out clearly different but was still sent.

## Report

- products done and photos swapped (SKU, photo n);
- not matched (SKU, n, why) — still the old JPEG;
- skipped (no old edits / edit no longer in the gallery);
- Part 4 suggestions, if any;
- which ones are **Published** — their new photo is on the shop at once.
