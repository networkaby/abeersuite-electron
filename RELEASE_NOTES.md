# v1.18.4

Every counter must install this update. It fixes prices and bill printing at the POS, and it removes the old unused Social network from the database — so please let the counters update first; the office site switches over after that.

## POS billing
- Items added from the **suggestions drawer** now ring up at their barcode price (and the customer-group price), the same as a scanned item. Before, they could start at the lowest price.
- Products that were never labelled now show the same price at the POS, on the shop and on the label.

## Bill printing
- **Reprinting a POS bill** on the thermal printer (from Sales Register, Day Book, an edited sale or "Already saved") now prints the proper POS slip, not the office Sale layout.
- A fresh POS sale now prints from the saved bill, so the first print and every reprint look the same.
- The payment line on a bill now says the method — **Cash, UPI, Card** — instead of the ledger name.

## Calls & tickets
- Making a new Help ticket or Deal from the **call popup** now asks for a short subject (1–2 words). Your call note goes into the ticket's notes only and stays private — it is no longer used as the title the customer sees on WhatsApp.

## Customers — website portal & shop app
- New **Chat with us**: customers can message the shop from the portal and the shop app. Their messages land in **CRM → Messages** beside WhatsApp with an **App** badge, and staff can reply through the app (free, as a phone notification) or on WhatsApp.
- **My Orders** on the portal is now called **My Online Orders**.
- **My Wallet** shows only while the loyalty programme is on.
- The shop app shows My Bills' Ledger / Outstanding, the balance and Pay by UPI again.

## Removed
- Our own **Social network** (walls, likes, comments, customer friend requests and the Social profile) is gone from the office, the portal and the shop app. It was not being used; posting to Facebook, Instagram, Google and WhatsApp (Campaigns) is not affected.
- Staff activity timeline no longer shows the two fake "1 Jan 1970" login/logout rows.

## Staff phone app
- Sharing a post to **WhatsApp** now sends every photo, not just the first (needs staff app 2.3.2 from Play).
