---
name: project_3d_town_own_project
description: IDEA, NOT DECIDED (2026-12-28) - the 3D town as its own website and deployment, other shops join it (simple WhatsApp shop or full shop), one shared login asked only at checkout
type: project
---

**Status: only talked about on 2026-12-28. The owner said "keep in note so we can decide later". Build nothing from this without the owner's yes.**

## What the owner wants

- The 3D town as a separate project with its own deployment, where shops are onboarded; Network Service is one of them.
- The town may have its own login, shared with the shops.
- Login or sign-up asked **at checkout**, not at the shop door: "so visitor have free access to all shop like real life".
- A small shop can have some fixed products and phone / WhatsApp ordering instead of a real e-commerce system: "it encourage more shopkeeper to onboard".

## How it is today

- The 3D code is already its own repo with its own files online, but has no website; it opens only inside the shop website (`/3d`).
- `Shop3DOptions` takes one product list, one cart and one sign-in. Our shop is fixed at the centre of the town and its name is written in several files (`decor.ts`, `hoarding.ts`, `rooms.ts`, `street.ts`, `town/lines.ts`, `town/map.ts`, `town/notices.ts`).
- AbeerSuite data has no "which shop" mark (no organisation / tenant id in the schema), so a full second shop needs its own copy and database, or another system.

## Suggested by Claude, not yet agreed

- **Two kinds of shop.** Simple: 20-30 fixed products, "Available" or "Ask the shop", Call and Order on WhatsApp (the customer's own WhatsApp opens with the list written; no WhatsApp API, no charge to us), paid directly to the shopkeeper, no login. Full: live products, cart, bill and payment from its own system. A simple shop can become a full one later.
- **Login.** Before login the cart stays on the device, one per shop, and must survive sign-in. The town gives the shop a short-lived signed pass, never a password. Only the shop being bought from gets name and phone. Match an old customer only by a phone number checked by OTP. Public mode still needs login and photo; private walking is free.
- **Money.** One cart per shop, paid directly to that shop. No single town cart at first: it means collecting other shops' money, with GST and legal work.
- **Simple shop care.** "Price confirmed by the shop" with the last-updated date; a small phone page for the shopkeeper (change price, hide a product, mark closed); say clearly that the order is with that shop; count visits and WhatsApp presses.
- **Order of work.** 1. Our shop becomes "shop number 1" in the 3D code, no change for customers. 2. The town gets its own address; the old `/3d` link keeps working. 3. One simple shop as a trial. 4. Town login. 5. A form for new shops.

## To decide

- Yes or no to the separate project, and when.
- The town's own web address.
- Which friendly shop is the first trial (a shop only with its owner's agreement).

See [project_3d_shop_plan](project_3d_shop_plan.md) for the town itself.
