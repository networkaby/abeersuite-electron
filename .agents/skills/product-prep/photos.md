# Product prep — Part 5 (photos) and the photo rules

Read this on the **Parts 1 + 5** path (the product already has a description), and for the photo step of Part 3. Part 1, the photo list, notes and the run call are in SKILL.md.

## Photo size — measure every photo first (owner, 2026-11-27)

Looking is not enough: a 250 px thumbnail looks fine shown small, and `cutout` stretches it to 1500 px, which hides the blur. Before judging or editing, download every photo (`/photos/<n>`) and run `node photo-edit.mjs size p1.jpg p2.jpg …` (true pixels of the stored file). The **short side** decides:

| Short side | Verdict | Do |
|---|---|---|
| **< 500 px** | TOO SMALL | Never on the shop. Another photo shows the same view → `remove` (`why: "quality"`, note "250×164, too small"). It is the **only** photo of a view (a must view too) → `suggestRemove` + a `staff` line "Photo n is 250×164 — too small, reshoot <view>". Never the main photo, never edited (the tool refuses, exit 3) |
| **500–799 px** | WEAK | Keep; a `note` "Photo n is 640×480 — a bigger photo would be better". Main photo only if nothing better |
| **≥ 800 px** | ok | — |

Size beats looks: a TOO SMALL photo is never kept because it "looks sharp", and a big photo that is blurry is still poor.

## Sealed in film — judge clarity, not the film (owner, 2026-11-30)

Staff cannot peel the protective film off every unit or box for a photo shoot. So:
- **Film alone is never a problem**: not a reason to remove, not a `staff` line, not a block, never "remove the film" / "reshoot without film".
- **Choosing between photos of one view**: one without film exists → keep / lead with it over the filmed one. A slightly cut-off edge is a smaller fault than film glare — never drop the only unfilmed photo as a "duplicate" of filmed ones.
- **Every photo is filmed** → main photo = the one with the least shine and the brand / model readable. Nothing to write about the film.
- **Not clear enough is still a problem, whatever the cause** (glare, haze, blur): the product cannot be made out, or the **box text cannot be read** (model, specs, the box back) → `staff`: "Photo n: <what> not readable (glare on the film) — reshoot at an angle that avoids the shine". Ask for a clearer shot, never for the film off.

## Sealed blister / card pack — never break the seal (owner, 2026-12-02)

Staff cannot break the seal of a blister / card pack (`box: "card"`) to shoot the product out of the pack. So:
- Never ask staff to open the pack or shoot without the pack, and never block on `mainClean: false` just because it is inside the sealed blister.
- Cut out the blister pack front onto white (`--solid`) for Photo 1 if needed, tag it `"front"` with `mainClean: true` (when no clean out-of-box photo exists from the maker's page), and send a non-blocking cyan tip (`tip: true` via `/notes`): `"Sealed blister pack - cannot open without breaking the seal; pack front used as main"`.

## Photo edits — cut-out and covered MRP (Parts 3 and 5; owner, 2026-11-19)

We improve **our own photos**; we never regenerate them. Free tool: `photo-edit.mjs` next to this file (ISNet model, ~6 s a photo). Never invent or redraw text, MRP, barcode or any product detail.

**Do the edits first, then send the part** — an edit changes the photo's link, so read the product again before you write `order` / `photoCheck`.

**Main photo (photo 1):** pick the **best** photo **of 500 px or more on its short side** of the product — straight-on, sharp, whole product, readable — then improve it: cut it to white if its background is not already clean white **and the cut passes "Cut only when confident" below** — not confident → `staff` line "Photo 1: cut out onto white by hand: <why>". No good candidate → a `staff` line "Reshoot the main photo: <why>".

**Every other photo — decide by its background:**

| Background | Example | Do |
|---|---|---|
| No meaning — plain wall, grey sheet, empty table — with lots of empty space round the product | a blister pack on a grey sheet, a cable coil on a table | **cutout** — only when confident (below) |
| No meaning but **complex** — desk clutter, cables, hands or other items touching the product, background the same colour as the product, crumpled / shiny edges | a ream on a busy desk | **never cut**; `staff`: "Photo n: cut out onto white by hand: <why>" |
| **Label / sticker / printed text / spec sheet / rating plate** | the green MRP label on a paper ream | **never cut out** (the cut eats letters at the edge); **`crop`** to the label with a thin border of the pack — tilted → `straighten` first |
| Meaningful, real — on a desk, in a hand, in use, in our shop | the combo in our shop with our banner | keep the background; `look` fixes only (brightness) — lots of empty space round the product → **`crop`**; tilted a few degrees → **`straighten`** |
| Designed / cinematic — keyboard flying in the sky, RGB glow on black, a maker's ad with headings | | leave it |
| Meaningful but poor — dark, blurry, messy, product cut off | | `staff`: reshoot, with the reason |
| See-through — product in a clear plastic bag or window pack | | **never cut** (the bag comes out ragged); leave it — a reshoot only when it is not clear ("Sealed in film" above), never "take it out of the bag" |

Our own stamp (banner, address, our price sticker) stays on every photo except the main one — never cut a photo just to remove it. If our shop sticker is on Photo 1 and no clean sticker-free photo is available, **do not block** (`mainClean: true`) — post a non-blocking cyan tip (`tip: true` via `/notes`): `"Shop sticker on main photo - replace with a clean photo when available"`.

**Camera stamp (owner, 2026-11-29):** a phone / camera watermark — "XIAOMI 12 PRO", "Shot on …", a date / time — is not our stamp, and Google Merchant refuses overlays. Remove it with **`crop`** (your own box). The stamp sits on the product itself → `staff`: "Photo n: reshoot without the camera stamp".

**Cut only when confident (owner, 2026-11-29)** — run `cutout` only when **all** hold: the product has clear edges; the background is plain and a different colour from the product; nothing touches or overlaps it; no printed text runs to its edge. Any one fails → do not run it; `staff` line "Photo n: cut out onto white by hand: <why>".

**Check every cut-out the same run (owner, 2026-11-29):** after sending a `cutout`, read the product again, download the new photo and compare it with the original. Any part of the product lost, a letter faded or missing, a ghost of the old background showing, a ragged edge → **restore the original at once** (`edit=restore`, below) and add the `staff` line "Photo n: cut out onto white by hand: <what the cut damaged>". A bad cut-out never stays on the product. Staff can also undo any AI edit themselves — the AI notes box lists "Photos edited by AI" with a **Restore original** button, and a restored original counts as treated (the next Part 5 does not cut it again).

**Covered MRP:** MRP **intentionally covered** on the pack (marker, scribble, half scratched off) → **blank** only that covered part, so the line reads as if nothing was printed. MRP printed and clearly visible → leave it. **Our own sticker (MRP + Offer Price) always stays.** No note or `staff` line needed after a blank.

**How:**

```bash
PE="$SCRATCH/photo-edit"   # once per session
mkdir -p "$PE" && cp .claude/skills/product-prep/photo-edit.mjs "$PE/" && (cd "$PE" && npm init -y >/dev/null && npm i @huggingface/transformers@3.7.2 sharp@0.34.3)

curl -sS -H "x-api-key: $PRODUCT_COPY_API_KEY" -o "$PE/p<n>.jpg" "$PRODUCT_COPY_READ_URL/api/agent/products/<id>/photos/<n>"
(cd "$PE" && node photo-edit.mjs cutout p<n>.jpg p<n>-edit.webp --solid)   # --solid for a box / card / pack; leave it off for a cable coil, ring, frame
(cd "$PE" && node photo-edit.mjs blank  p<n>.jpg p<n>-edit.webp 0.44,0.47,0.06,0.02)   # x,y,w,h as fractions of the photo
(cd "$PE" && node photo-edit.mjs crop   p<n>.jpg p<n>-edit.webp)                        # finds the product, crops to it + 6% margin, background kept
(cd "$PE" && node photo-edit.mjs crop   p<n>.jpg p<n>-edit.webp 0.20,0.15,0.60,0.70)    # the model missed it → your own box
(cd "$PE" && node photo-edit.mjs straighten p<n>.jpg p<n>-edit.webp -3)                 # degrees, + = clockwise, −15…15; empty corners cropped off
(cd "$PE" && node photo-edit.mjs light  p<n>.jpg p<n>-edit.webp auto)                  # dark / flat photo: reads the tones, corrects gently
(cd "$PE" && node photo-edit.mjs light  p<n>.jpg p<n>-edit.webp 1.15 1.10)             # or your own: brightness 0.7–1.4, contrast 0.7–1.5 (1 = as is)
```

**`crop` / `straighten` (owner, 2026-11-21)** — only for a photo that keeps its background (cut-out photos are already framed and shadowed by `cutout`). `crop` when the product fills well under half the photo; it prints "nothing worth cutting" when it already fills it — keep the original then. Check the crop kept the **whole** product (cable ends, stand, accessories) — the model can miss a thin part; redo with your own box. `straighten` only for a visible tilt (edges of a box / desk not level), never on a deliberately angled maker shot. Send with `edit=crop` / `edit=straighten`. One edit per photo per run — crop **after** straighten if both are needed (straighten → send → read again → crop).

**`light` (owner, 2026-12-10)** — brightness and contrast only, for **our own** photo that is clearly too dark, greyish / washed out, or flat (the product's whites look grey, the print is hard to read). Never on a maker's studio shot, never on a `cutout` photo (it is already on clean white), never to "improve" a photo that looks fine. Try `auto` first; it prints "nothing worth changing" when the tones are already fine — keep the original then. It also prints a WARNING when the edit burns more than 2% of the photo to pure white — redo with smaller numbers (e.g. `1.08 1.05`) or keep the original. Look at the result next to the original: white parts of the box or product must keep their edges and texture, the print must read better, colours must stay the same (a red logo still the same red). Worse in any of these → keep the original. Send with `edit=light`. Order with other edits: straighten → light → crop (each send → read again → next), never in the same run.

**Every edit is saved as lossless WebP (owner, 2026-12-10)** — name the output `-edit.webp` and send it as `type=image/webp`. Never convert an edit to JPEG.

For `blank`, cover the **whole MRP amount** — from just after "Rs." / "₹" to just before "(inclusive …" — marker, digits and any stub alike, in one generous box; keep the "Rs." and the brackets. Crop round that line first to place the box. **Look at every `-edit.webp` before sending it**: ragged edge, part of the product missing, a **hole cut through a white panel on the box** (redo with `--solid`), a label damaged, a grey block → do not send; keep the original. Then:

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -F "edit=cutout" -F "file=@$PE/p<n>-edit.webp;type=image/webp" \
  "$PRODUCT_COPY_WRITE_URL/api/agent/products/<id>/photos/<n>"
```

Answer `{ photo, url, original, edit }` — the edited photo takes photo n's place; the original stays in our storage. **The server records every edit** (an edit of an edit keeps the first original) and writes "Photo 2: cut out onto white (original: <link>)" into the notes itself on every Part 5 run — never write that line yourself. `prep.edits` lists them. A bad edit found later → `-F edit=restore -F restore=<original>` (no file) puts it back and drops the record. `edit=resave` is only for the photo-resave skill (an old JPEG edit redone lossless from its original — same edit, record kept, photo marked done); never use it in Part 3 / 5.


---

## Part 5 — Photos (with Part 1, in one call)

For a product that already has its text — made by staff before this loop existed, or written by an earlier Part 3 (owner, 2026-11-20). **Photos only: no search, no description, specs or names.** It always goes with Part 1 in one `run` call; `/part5` alone is refused until Part 1 has run.

**New photos only, unless "redo".** `prep.photoStatus` marks each photo `done` (an earlier Part 5 treated it) or `new` (added or changed since — an edit or a new upload has a new link). Treat only the `new` ones; a `done` photo just keeps its place in the order and the list. **The owner says "redo"** (photos treated before the edit tool existed, 2026-11-19) → treat every photo as new. `photosDoneAt: null` → nothing was treated yet: all are new.

1. Do Part 1's thinking (SKILL.md) first. It will stop (`major`) → send `/part1` alone, do **no** edits.
2. **Main photo** — pick the best photo of the product (it may be a `done` one) and make it photo 1; improve it when it is `new` (cut to white when its background is not clean white). No good candidate → `staff`: "Reshoot the main photo: <why>".
3. **Every `new` photo** — the background table above: cut out (only when confident, then check it), crop, leave, `look` fix, or `staff` line; crop away a camera stamp; blank a covered MRP. Do the edits now (they change the links), then **read the product again**.
4. **Remove / suggest remove** — duplicates and the old copy of a photo you replaced; wrong photos are Part 1's `remove`.
5. **Add / suggest from the saved search** (`prep.pages[].photos`, only when the product has one): the missing must photos (`photoList.findOnline`) and any better view — `add` when sure it is this exact model and colour, `suggest` when not. No saved search → nothing is added; a must photo still missing goes to staff by the server.
6. **`order`** — the whole gallery: clean product photo first, then sides / close-ups, box, feel photos.
7. **`photoCheck`** — the list after your changes (SKILL.md "The photo list"); `drop` a must with a reason when the product does not need it.
8. **`shipping`** (optional, owner 2026-11-23) — the box back prints a weight or size (`Weight: 56 gm`, `Size (cm): 20 x 6 x 1.5`) → send `{ "weight": "56 g", "dimensions": "20 x 6 x 1.5 cm", "source": "label" }` (or a kept page url). The server fills only empty fields and notes where it came from. Nothing printed → leave it out. Never a `staff` line for shipping — the shop readiness gate handles a missing one.
9. **`notes`** — one line per `new` photo you **left** as it is, with why: "Photo 4 (new): kept — in use on a desk". Edited photos need no line (the server writes them, with the original). Say nothing about `done` photos. `fixed` — the open Attention lines you fixed, copied exactly.

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json" \
  "$PRODUCT_COPY_WRITE_URL/api/agent/prep/<id>/run" -d @run.json
```

```json
{
  "part1": { "remove": [], "suggestRemove": [], "clear": { "specs": ["Colour"] }, "major": [], "notes": [], "enough": true, "photos": { "box": "card", "shape": "microSD card", "tags": [], "must": [], "nice": [], "mainClean": true } },
  "part5": {
    "photos": {
      "add": [], "suggest": [ { "url": "https://maker.example/back.jpg", "kind": "box_back" } ],
      "remove": [], "suggestRemove": [],
      "order": ["…/cutout-front.jpg", "…/1.jpg", "…/blanked-back.jpg"],
      "look": []
    },
    "photoCheck": { "box": "card", "shape": "microSD card", "tags": [ { "url": "…/cutout-front.jpg", "kind": "front" }, { "url": "…/blanked-back.jpg", "kind": "box_back" } ], "must": ["front", "box_front", "box_back"], "nice": [], "mainClean": true },
    "notes": ["Photo 1 (new): kept — maker photo already on white"],
    "staff": [], "fixed": []
  }
}
```

Part 1 in this call: `enough` and its photo list never stop it — Part 5 fixes the photos and the server checks the list after. Only `major` stops it (`{ result: "attention", stoppedAt: 1 }`).

Answer: `{ result: "part5" | "attention", photos: { removed, added, ordered, suggested }, staff, notes, part1 }`. Nothing for staff → **Draft** — then run **product-recheck** (Part 4). Anything left (a reshoot, a must photo still missing, a carried Attention line) → **Attention** with only what is open. The server remembers this gallery as treated: the next Part 5 sees only photos added after.

Text wrong (description, specs, name)? Not this part — say so; it is Part 3 (rewrite from the saved search) or staff.
