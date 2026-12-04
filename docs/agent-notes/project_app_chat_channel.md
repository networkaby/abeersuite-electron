---
name: project-app-chat-channel
description: In-app customer chat is Message channel APP keyed by phone; app replies never fall back to WhatsApp
metadata:
  type: project
---

Built 2026-12-04: "Chat with us" in `/portal/chat` and `/m-shop-app/chat`. The customer's messages are `Message` rows with `channel = "APP"`, filed under the Person's primary phone (match key), so they join the same CRM → Messages chat as WhatsApp. There is no table and no migration. Logic is in `src/modules/message/lib/appChat.ts`.

Owner choices, taken as the recommended defaults when the plan was approved:
- the customer sees only APP rows, not their WhatsApp history;
- a customer with no phone on file must add one first (keying by phone keeps the inbox's claim / conversation / unread logic unchanged);
- a staff reply on App is a free push only, with **no WhatsApp fallback**, because saving WhatsApp cost is the point;
- no WhatsApp auto-menu for app messages.

**Why:** the owner wants to save WhatsApp API cost while keeping one staff inbox.

Two places reply to a customer: the CRM → Messages composer (App / WhatsApp switch) and the floating `MessageAlertPopup`. The popup replies on the channel of the customer's newest message (`lastInChannel` from `/api/messages/alerts`) and shows no 24 h lock for APP. It sent app chats on WhatsApp until 2026-12-04, which failed with Meta #131070 on the owner's test. The counter runs its own bundled copy, so a counter release is needed before counters can answer app chats.

**How to apply:** a new chat channel adds a `channel` value, not a table. Every place that reads ticket-log `author.channel` must use `isChatLogChannel()` (ticketChatRuns.ts), never `=== "WHATSAPP"`. Do not add a WhatsApp fallback to app replies unless the owner asks for one.
