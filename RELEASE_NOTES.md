# v1.20.0

Every counter must take this update — it brings database changes (ledger tags, service SAC codes, cost methods). A counter's sync pauses until it is updated, so please restart when asked.

## Costing and stock value

- Cost methods are now only **FIFO** and **Last Inward**. Weighted, Simple and Monthly Average are retired; FIFO is the company default.
- A product sold to zero or below now takes its last purchase rate as cost, instead of no cost.
- A sales return no longer enters cost at the selling rate.
- Shipping per unit on Update Prices comes from the same purchases as the cost.
- Purchase shipping now reaches **Freight Charges*** and therefore Costing.

## Accounts and vouchers

- System ledgers end in `*` (Purchase A/c*, Freight Charges*, Round Off* …) and can also be found by a Tag. If one is missing, the save is refused with a clear message instead of posting to a wrong ledger.
- Shipping on office vouchers has its own GST % box — e.g. 500 at 18% carries 590, and the GST goes to the tax ledgers.
- "+ Add Account" charge rows now carry GST (rate, amount, total), following the bill's inclusive switch.
- Duplicate keeps service rows, "+ Add Account" rows and shipping; a Day Book copy in inclusive mode no longer drops item GST.
- Update Prices → Save no longer fails on a very large margin.

## GST reports

- GST Summary, HSN Summary and Liability now count POS and online sales, returns, services, charges and shipping GST — they match the tax ledgers.
- Services get a **SAC code** (Settings → Services) for the HSN Summary.

## Online shop and Google

- New in-store stock feed for Google Free local listings, using the Store code from App Settings.
- Better Google listing: product brand and return policy, clearer page titles and descriptions, sign-in/cart/wishlist and empty pages kept out of search.
- Tracking Codes take site verification tags (Google, Bing, Meta, Pinterest) and Microsoft Clarity; the privacy policy names these tools.

## Product photos

- AI photo edits are now saved lossless (WebP), with a new light (brightness/contrast) edit.
