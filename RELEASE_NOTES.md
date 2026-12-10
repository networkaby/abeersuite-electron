# v1.19.1

A small fix for pricing. No database change, and no need to update every counter at once.

## Pricing

- **Update / Print Labels → Save prices** no longer fails when a margin is very large. Margin % is now capped at 9999.99 on the screen, in the price calculation and when saving. If a row is refused, the message names the product and its SKU.
