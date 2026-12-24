---
name: project_3d_shop_plan
description: 3D walk-in shop / virtual Abhayapuri bazar - what the owner asked for (2026-12-25); media table, 3D readiness and stage 1 (one customer, hidden trial) built 2026-12-25
type: project
---

Owner, 2026-12-25, still at the talking stage:

- Add a 3D version with real products; the current shop experience must not change.
- Keep the 3D resources separate and manageable.
- Grow to about half a km around the shop: real buildings, trees, road, matching the real look.
- Other shops are shown but do not sell until onboarded (not planned now).
- Two customer modes: private (no identity, no communication) and public (login and photo
  mandatory; identity shows on tap when close).
- Social features may return for this, see project_own_social_removed.md.
- Build order (owner, 2026-12-25): 1) single customer, 2) many customers together with no
  communication, so no Social, 3) communication.

Confirmed by the owner ("yes, create the repo and start stage 1", then "continue with our 3d
shop"): separate `abhayapuri-3d` repo (`D:\AbeerSuite\abhayapuri-3d`) publishing versioned files, a
thin `/3d` page here using the existing cart, no database of its own, hidden trial first.

**Why:** the owner wants to settle the design before coding.

**How to apply:** confirm the proposed points before building. Base demo: "Network Service 3D
shop demo version 2" (owner's claude.ai artifact).

Confirmed 2026-12-25: product media gets its own table first, 3D shop after. The main photo
stays on the product row (`imageUrl`) so a catalogue reads one table. Readers and the old
`galleryJson` column move in later releases, once `pnpm media:check` stays clean. The owner
also said yes to creating the 3D repo and starting stage 1, then paused it for this work.
Still open: may a 3D copy cover the maker's printed MRP; the owner's scale photos.

Stage 1 built 2026-12-25, trial only on the owner's PC so far (address in `.env.local`). Repo:
`devloperakramul/abhayapuri-3d`, private, `origin` only. Next: the owner's look, a public place for the files (the R2 bucket we
have is private), a real phone, then the 3D models, then many customers together.
