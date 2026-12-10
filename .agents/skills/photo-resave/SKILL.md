---
name: photo-resave
description: Redo AbeerSuite's old AI photo edits (saved as JPEG before 2026-12-10) as lossless WebP — from each edit's original, the same edit again (cut-out, crop, straighten, blanked MRP), compared with the old edit and swapped in only on a match, then a light check. Published, Ready and Draft only; no stage, text or order change. Use when the owner says "re-save photos", "redo old edits lossless", "photo resave", "replace the JPEG edits", or runs /photo-resave.
---

> **Talk in SKUs.** Name products by SKU + name to people; the `id` is for API calls only.

# Photo resave

Until 2026-12-10 every AI photo edit was saved as JPEG quality 92; since then they are lossless WebP (agent note `docs/agent-notes/project_photo_edits_jpeg_before_lossless.md`). This skill replaces the old JPEG edits with the **same** edit redone lossless from the original. It is a quality swap, not a new treatment.

Key, run modes and `$PE` setup: product-prep `SKILL.md` Setup and `photos.md` "How". Tool: `.claude/skills/product-prep/photo-edit.mjs`.

## Start checks — all must pass, else stop and tell the owner

1. `grep -c "jpeg(" photo-edit.mjs` prints `0`, and `upright()` uses `.png().toBuffer()` (no hidden JPEG re-save).
2. The server accepts `edit=resave`: send one to a product with no edit record — the answer must be the 422 "resave only replaces an AI edit", **not** 400 "edit must be one of …". A 400 → the server change is not deployed yet: tell the owner a `d_office` deploy is needed, stop.

## What to treat

Read the prep view: **`GET /api/agent/prep/<id>`** (not `/api/agent/products/<id>` — that has no `prep`). `prep.edits` comes back as **text lines**, e.g. `Photo 2: cut out onto white (original: https://…jpg)`. Parse each with `/^Photo (\d+): (.*) \(original: (\S+)\)$/` → photo n, the edit chain, the original. The current photo link is `prep.photoStatus[n-1].url`. There is no date: **old** = that current url ends `.jpg` / `.jpeg`; `.webp` = already lossless, skip.

- **Every** old AI edit is re-saved — no "is it worth it?" judgement (owner, 2026-12-10).
- A photo with **no** AI edit line (our own photo, a copied maker photo) is **never** touched.

## Which products

Only stages **Published → Ready → Draft**, in that order. Skip **Start, Attention, Touch-up** (staff / Part 5 are working on them; Part 5 never redoes old edits, so a later re-save run picks them up) and **Unpublished**. The owner can name products (`sku=`, `q=`); a named one in a skipped stage is still skipped — say so.

List each stage (`/api/agent/products?stage=<stage>&need=all`, page through), read each product's prep view, and **show the count and the list first**. Default: a **trial of 5 products**, then report and wait for the owner's go. "Do all" → no trial.

Test products (old JPEG cut-outs, 2026-12-10): SKU 716179 photos 2–5, SKU 666936 photo 2 — both Published.

## Per edit

1. Download the `original` (its direct link) and the current photo (`/photos/<n>`).
2. Rerun the chain named in the line ("cut out onto white, then cropped to the product" = cutout → crop), in order, **on the original** — never on the old edited photo. Every output is `.webp`:
   - **cutout** — **every box, card or pack needs `--solid`**, no exceptions. Without it the model fades or punches through the printed label (SKU 716179 photo 4, box back, 2026-12-10 trial — the match check caught it, the `--solid` redo matched). Leave it off only for a product with a real see-through gap (cable coil, ring, frame).
   - **crop** — auto first; a different frame from the old edit → pass a box that matches the old crop.
   - **straighten** — estimate the angle from the old edit (compare edges with the original).
   - **blank** — the same box as the old blank; follow the `photos.md` MRP rule.
3. **Compare** the redo with the old edit, side by side. A match needs all of: the whole product present; the same framing and angle within a few %; any blank in the same place; text as sharp or sharper; no ragged edge, ghost background or hole. No match → do **not** send; put it on the report.
4. **Light check** (the one allowed exception to one edit per run): `node photo-edit.mjs light p<n>-resave.webp p<n>-light.webp auto`. It printed "nothing worth changing" (usual for maker / studio shots) → send the plain redo only. It changed something → keep the light only if the whites keep their edges, the colours are the same and the text reads as well or better; otherwise send the plain redo only.
5. Send the redo:
   ```bash
   curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -F "edit=resave" -F "file=@$PE/p<n>-resave.webp;type=image/webp" \
     "$PRODUCT_COPY_WRITE_URL/api/agent/products/<id>/photos/<n>"
   ```
   The server keeps the edit's name and original, puts the new link in place and marks the photo done. Kept the light → read the prep view again, then send `p<n>-light.webp` the same way with `edit=light`; the record becomes "<old edit>, then brightness and contrast adjusted" and the photo stays done. Read the prep view again before the next photo — links change. **Read back from the write URL (office), never the counter app (:786)**: the counter's copy lags for minutes after a write (2026-12-10 trial: two photos still showed the old `.jpg` and their edit line was missing there, while office was already right). Reading the list to scan may stay on :786.

## Never

- change the stage, text, specs or photo order;
- edit from the old edited photo;
- add improvements beyond the light check (no new crop or cut-out the old edit did not have);
- run Part 4 / 6 on everything — the match check is the verification. Only list "run Part 4 on SKU …" for a result that came out clearly different but was still sent.

## Report

- products done and photos swapped (SKU, photo n);
- not matched (SKU, n, why) — still the old JPEG;
- skipped (no old edits / edit no longer in the gallery);
- **old edits still waiting in skipped stages** (Start, Attention, Touch-up, Unpublished): the count per stage;
- which photos also got the light;
- Part 4 suggestions, if any;
- which ones are **Published** — their new photo is on the shop at once.
