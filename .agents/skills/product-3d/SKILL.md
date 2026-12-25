---
name: product-3d
description: Fill the 3D form of AbeerSuite shop products from the photos they already have — says which photo shows which side, marks the box corners, checks every side by eye, and keeps each answer in a file so the same work goes to the local copy and later to live without doing it twice. Never changes text, price, photos or stage, and never blocks a product. Use when the owner says "fill the 3D form", "do 3D for these products", "make products 3D ready", "fill the remaining products for the 3D shop", or runs /product-3d. Not product-prep (text, photos, stage).
---

> **Talk in SKUs.** Name products by SKU + name to people; the `id` is for API calls only.

# Product 3D

The 3D shop builds a product's box from its own photos. For that somebody must say which photo shows which side, and where the four corners of the box are in it. This skill does it, so staff do not have to (owner, 2026-12-25). Staff may still change anything on the 3D card, and **their answer always wins**.

Rules from the owner:

- **3D is optional.** It never holds a product back. A side with no photo stays "missing"; that is a correct answer.
- **No false product.** Only what a photo really shows. Not sure which side it is → leave the photo out and name it in the report.
- **No forced 3D.** Fewer than all four sides round the box → the shop shows a flat photo. Do not stretch answers to reach four.
- **Do the work once.** Every form is kept in `../abhayapuri-3d/product-forms/<SKU>.json`; photos are named by link, so the same file fits the local copy and live.

## Setup

Runs only on the owner's computer, from the `abeersuite-electron` folder, with the 3D repo beside it (`../abhayapuri-3d`). Not in the cloud.

- Key: product-prep `SKILL.md` Setup ("Key from …"). Read it into `PRODUCT_COPY_API_KEY` only; never print it or write it in another file.
- `PRODUCT_COPY_READ_URL=http://localhost:3000` (the local shop). `WORK` = a new temp folder.
- `T=.claude/skills/product-3d/three-d.mjs`

**Local is the default. Send to live only when the owner says "live" in this chat**, and only after the release that has the 3D tables: before it the live server answers 404 "Unknown part" (stop and say so).

## Which products

`node $T list --collection "Gaming"` — published, in stock, with photos, and no 3D form yet. The 3D shop's sections are in `src/shared/lib/constants/shop3d.ts` (`SHOP_3D_SECTIONS`); with no SKUs named, do those collections, 10 products at a time, and report after each 10. `--all-stock` adds the ones with no stock; leave `--collection` out for the whole shop, only when asked. A product that already has a form is not listed; do it again only when the owner names it.

## Each product

1. **`node $T photos <SKU...>`** (up to 10) and open every `sheet-<SKU>.jpg`. The yellow number is the photo number. A side already written beside it was said by staff or prep: keep it unless it is plainly wrong.
2. **Pack type**, from the photos and not from the name: `carton` = a box with six flat sides · `card` = blister or hanging card · `pouch` = bag, polybag · `loose` = no pack seen. A carton with a clear window is still a carton.
3. **Which side each photo shows.** One photo per side; two of the same → the sharper, straighter one. Leave out banners, collages, close-ups, in-hand and in-use photos.
   - Product: `front`, `back`, `left`, `right`, `top`, `bottom`. Photo 1 is nearly always `front`. Cable: `form: "cable"` with `plug_a`, `plug_b`, `coil`.
   - Pack: `box_front` = the biggest side with the main picture and name. `box_back` = the opposite big side (details, sticker, barcode).
   - **`box_left` / `box_right`** = at the left / right hand of someone facing the front. How to tell, strongest first: (a) the print runs on from the front round the edge; (b) a hang tab or open lid belongs to the **back**: tab on the viewer's left in the photo → it is the **left** side, on the right → the **right** side; (c) a photo showing front and side together. No proof → do not guess: leave both out, and the box is shown flat.
   - A photo of the box standing at an angle, with two sides in view, is no single side: use it only as proof for (c).
   - `scale` / `box_scale` only when a real ruler or tape lies beside it.
   - Shapes must agree. With the front W wide and H high and the box D deep: back = W × H, left and right = D × H, top and bottom = W × D. A photo whose shape does not fit is another side: a "back" wider and lower than the front is really the top.
4. **Corners**, for each pack side of a **carton**: read the four corners off the contact sheet, in its own pixels (`"sheet"`), or for a hard one `node $T look <SKU> <n>` shows the photo with a 0-100 ruler (`x,y,w,h` in percent zooms in) and give `"corners"` in percent. Clockwise, starting at the side's top-left **as the box stands with its front upright**:
   - front, back, left, right: the end near the box's top is up. The print nearly always reads that way too; on a flat box a side may be printed sideways, then follow the box, not the print. Cannot tell which end is up → leave that side out.
   - top: the edge touching the **front** is its lower edge. Bottom: the edge touching the front is its **upper** edge.

   A **card, pouch or loose** product stands there as one flat photo: its `box_front`, or `front` when loose. Mark that photo's corners too when the thing is four-sided and its background is not plain white (a table, a hand, a shadow); without corners the shop cuts it out of the background itself, which only works on a plain light one. Never mark corners on a shape that is not four-sided: it would be cut and stretched.

   Stay a hair inside the edge so no table shows; a rounded or crushed corner → where the two edges would meet. Leave out the hang tab.
5. **`sides`** — only what you know: `"same"` when another photo proves the opposite side is identical, `"plain"` when it is seen to be empty, `"na"` when the side does not exist. Never use them to fill a gap.
6. **Sizes** (`packMm`, `productMm`, whole mm: length, width, height) only when printed on the pack or read from a ruler. Never from the internet, the courier parcel or a guess. A printed product size must cover everything photo 1 shows: a router's body size without its aerials would make it tiny, so leave it out.

Write `$WORK/draft-<SKU>.json`:

```json
{
  "box": "carton", "form": "solid",
  "photos": {
    "1": "front",
    "4": { "side": "box_front", "sheet": [[1546, 50], [1817, 45], [1819, 425], [1547, 425]] },
    "5": { "side": "box_back", "corners": [[22.1, 17.3], [82.3, 17.9], [81.8, 91.1], [20.2, 90.7]] }
  },
  "sides": {}
}
```

7. **`node $T check <SKU...>`**, then **open every `flat-<SKU>.jpg`**. Each side must be: the right way up (step 4) and readable, not mirrored, its print straight, edge to edge with no table, hand or green showing, and nothing cut off. "LOOK AGAIN, shapes differ" → a corner or a side is wrong, or the box is crushed; look before going on. Not right → fix the draft and check again. Twice fixed and still wrong → leave that side out.
8. **`node $T keep <SKU...>`** — only what you looked at. It refuses a draft changed after its check.
9. **`node scripts/send-3d-forms.mjs local <SKU...>`** — must say "saved" for each. "photos changed since" → those photos were replaced; start again at step 1 for that product.

At the end open the local `/3d` page (names in `SHOP_3D_SECTIONS` only) and pick up one or two of the new products. The page's list is kept for 5 minutes, so a new one may take that long to come.

## Going to live

Owner says "live" and the release is out: `node scripts/send-3d-forms.mjs live <SKU...>`. Try one product first, then the rest. It sends the kept files; nothing is looked at again. A side staff already chose on live stays theirs.

## Never

- change text, price, photos, photo order, notes or stage; that is product-prep;
- fill a side, size or reason nobody can see;
- commit the kept files; the owner says when.

## Report

A short table: SKU + name, pack type, sides found, and **3D box / flat photo** (card, pouch and loose are always a flat photo). Then:

- photos left out because the side was not certain (SKU, photo number);
- what one more photo would bring, most useful first: usually the two box sides, then the top;
- mistakes seen on the way (a wrong product in a photo, an old price sticker, a different model on the box). Say them, do not fix them here.
