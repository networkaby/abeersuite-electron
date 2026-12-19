# v1.21.0

Every counter should install this one. It corrects totals on Orders, Estimates and coupon bills, and adds a whole-bill Discount box and coupons on WhatsApp. There is no database change.

## Billing (POS)

- New **Discount** box, last in the bill summary after R-off: type one amount (with GST) for the whole bill. It is shared into the product prices and never takes an item below its lowest price. If you type too much, it comes down to the most the bill can take.
- An Order or Estimate now saves the same total you see on the screen, with coupons and shipping included.
- Converting an Order or Estimate to a Sale now brings its shipping and services along.
- On Orders and Estimates, the customer's level discount also stops at the item's lowest price, same as on a Sale.
- A bill with a coupon for only some items now shows the same total it saves.

## Coupons

- **Send** a coupon to a customer on WhatsApp from the Coupons page or from a POS offer. It goes as a picture card with the offer, code, minimum bill and last date. Staff need the new "Send coupon on WhatsApp" permission.
- When a customer writes "discount", "offer", "coupon", "promo" or "deal" on WhatsApp, they get the coupons they can use, once in 24 hours.
- An automatic coupon is used only when it gives the customer more than their level discount. Press ✕ on it to skip it for that bill.
- A coupon's minimum bill is now checked on the total with GST, at the counter and on the online shop.
- A coupon for a product group now covers its sub-groups too, and rules with only a group or only a brand are saved properly.
- A coupon works till the end of its last day. For older coupons, open and save them once.
- Protected products are never given free.

## Online shop

- Checkout on the website and app lists the customer's coupons with an **Apply** button, and says why one does not fit the cart.
- The home page and the shop page show more product rows, by collection. Short category pages are filled with related products.
- Shop timing is the same everywhere, with Friday closed.

## Product photos

- Adjust image has a fine **Straighten** slider and fits on one screen, with Save always in view.
- Clean up and Edit photo now keep the rotation you set.

## Purchase costing

- The allocate popup joins a product billed on two lines, shows totals, and scrolls properly to the last product.
