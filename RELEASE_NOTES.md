# v1.20.3

A small fix release. Install it when convenient — nothing changes in billing or sync.

## Vouchers

- Opening a receipt that went into a payment gateway ledger (for example a counter UPI receipt into PhonePe) from the Day Book now shows that ledger in the "Received in" box, instead of leaving it blank. Any ledger a voucher already uses stays in the list when you edit it.

## Staff email forwarding

- Saving a forwarding address that is not yet verified no longer shows Cloudflare's error. AbeerSuite now sends the verify mail and tells you to click the link in it, then press Save again. Pressing Save a second time within a day keeps the same verify mail valid.
