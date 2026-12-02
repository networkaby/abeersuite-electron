# v1.18.3

Every counter must install this update. It adds a small database change to products (for the new Touchup stage), so a counter's sync pauses until it is updated. Please let the counters update first; the office site switches over after that.

## Products
- Added a new **Touchup** stage (between Waiting and Draft) for products that need photo cleanup before review. You can move products to Touchup from the products list, bulk bar, or product page.
- Photo background cutout now saves as a transparent PNG by default.
- Removed the extra heading at the top of the Products page.

## Inventory & Accounting
- Added a neat **A4 print layout** for the Stock Summary report, with a Print button and automatic Portrait/Landscape sizing.
- Editing a posted POS bill now keeps its stock-out ledger entry properly.

## Google Reviews & Social Posts
- Fixed **Refresh from Google** on Google Reviews so it automatically recovers if a listing's account reference went stale, and matches reviews cleanly without duplicates.
- Fixed Instagram carousel posts failing with "Media ID is not available" by waiting for Instagram to finish building the carousel before publishing.
- Draft social posts now stay under **Drafts** (even with a planned time) and appear dashed on the calendar; deleting a post or removing its photos also cleans up the stored files.
- Grouped the **Incoming API** settings page into clear sections, gave Claude its own **Social posts** key, removed the unused rules boxes, and stopped browser autofill from filling your saved password into secret boxes.

## Tickets & WhatsApp
- Simplified **New Ticket** to a single-step dialog with a required short subject, and improved auto-reply ticket labels.
