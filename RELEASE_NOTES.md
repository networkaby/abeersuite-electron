# v1.20.4

Every counter should install this one. It carries a small database change for repair statuses, so each counter must update before the office site is deployed — a counter left on an older version pauses its sync until it updates.

## Repairs

- Which repair status shows **Create Shipping Slip**, **Generate Bill**, the two WhatsApp buttons, and counts as "At Service Centre" is now ticked on each status itself (Settings → Workflow → Statuses → Edit). Today's setup is carried over, so nothing changes until you change it.

## Accounts

- Ledgers now open on last month, or on the oldest unreconciled period for a bank. Reconciled days are marked, and a **Reconcile** button takes you straight to bank reconciliation.
- Bank reconciliation has its **Ledger** button back to the Bank Book, and the ledger headers stay solid while you scroll.

## Online shop

- New product photos get readable file names (brand, name, SKU) with alt text and caption, from every upload path.
- The company website's contact form now reaches the shop; legal name and address match the GST certificate, and the address wording matches networkservice.in.

## Database switch (owner)

- **Lock** only locks the main database and compares it with the standby, table by table. If they differ, press **Copy into standby now**, then **Check match**. Nothing copies by itself.
- Counters wait while the main database is locked instead of dropping their pending changes.
- A switch no longer fails when an old read-only connection is still open — it closes it and tries once more.
