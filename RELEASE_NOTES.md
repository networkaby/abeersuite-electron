# v1.17.20

Every counter must install this update. It brings a small database change for Bills of Materials, so a counter's sync pauses until it is updated. Please let the counters update first; the office site switches over after that.

## Manufacturing (BOMs)
- A BOM can now make more than one product. Add extra outputs next to the main one, and the manufacturing journal makes all of them together.
- BOMs open in a dialog form, so they are quicker to create and edit.
- The amount on a manufacturing journal can now be edited.

## Repair tickets
- Every repair ticket now gets its proper series number, including tickets made from a help-desk request, a reopened ticket, an online-order return, and follow-up child tickets.
- The ticket number now shows on the ticket page, the repairs list, the customer portal, the shop app and the confirmation messages. Older tickets without a number still show their #id.
- New year format for voucher series: compact financial year (2627).
- Ticket creation no longer silently skips a number when numbering fails.

## Product photos
- AI photo edits make safer cut-outs. If staff do not like an edited photo, a new "Restore original" button brings the original back.
