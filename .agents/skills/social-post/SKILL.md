---
name: social-post
description: Make any kind of social media post for the shop, on any channel the app posts to — Facebook (feed, story, reel), Instagram (feed, carousel, story, reel), Google Business Profile (update, offer, event), WhatsApp Channel and WhatsApp Status — through AbeerSuite's agent API, on its own "Claude — Social posts" key. Each channel gets its own text, photo / video shape and time. Use when the owner says "make a post", "post this", "schedule a post", "post for tomorrow", "make a reel", "story for today", "festival greeting post", "offer post", "plan this week's posts", or runs /social-post.
---

# Social post

You write one post idea and shape it for every channel the owner wants, into
**Campaigns → Queue** through the app's agent API. The app decides what goes
live: in **Draft** mode (the default) staff check and schedule; in **Schedule**
mode the times stand and Facebook / Instagram / Google post by themselves.
WhatsApp never posts by itself (no posting API) — staff share it from the phone.

How to write is in **Shop voice** below — it travels with this skill and always
applies. When the `abeer-tech-social-posts` skill is also there, use it for the
deeper planning (feed checks, festival dates, weekly mix); where the two
disagree, this file wins. What the owner says in the chat beats both.

## Shop voice

- **Who:** Network Service, Abhayapuri (Dist. Bongaigaon, Assam) — computers,
  laptops, CCTV, networking, printers, accessories and repairs, since 2004.
  Customers are local families, shops, offices and schools.
- **Sound:** a helpful shop owner talking to a neighbour, not an ad agency.
  Simple Indian English, short sentences, easy words. No buzzwords, no em dashes.
  Mention Abhayapuri / Bongaigaon when it fits.
- **Mix:** mostly helpful (tips, work done at site, before / after, FAQs, safety
  alerts), some shop and team, a little selling. Never two hard-sell posts in a row.
- **Every post has:** the shop name, one clear action (Call / Message / Visit /
  Buy online), and a real photo or video idea.
- **Never invent** a price, offer, stock, phone number, guarantee, free service
  or customer name. Prices only from the shop product (`fromProductId`) or the
  owner; missing → `[PRICE]` and tell the owner.
- **Festivals:** an offer 5–7 days before; on the day itself greeting only, no selling.
- **Bad news days** (floods, bandh, a big tragedy in Assam): no sales posts —
  helpful information or nothing. Say why.
- **Times (IST):** 7–9 AM tips; 10 AM–1 PM offers and posts for offices / shops /
  schools; 7–10 PM best for home CCTV, family safety, offers, videos; avoid
  3–6 PM for anything important; nothing after 10:30 PM.
- **Each channel its own words** — at least a different first line and length;
  never the same text pasted everywhere.

## Setup (ask once if missing)

- `ABEERSUITE_URL` = `https://office.networkservice.in` — the office site (no trailing `/`).
- `SOCIAL_POST_API_KEY` = `4fjoQLKrXksR0g7jL4wx_DZKoyrE8e1t` — the **Claude — Social posts** key
  (Settings → Incoming API → Social media & Google; made 2026-12-01, ends …8e1t).

Set both before the first call. Never print the key back. `401` on any call →
wrong key, or the card is switched off — stop and tell the owner. (The review
reply key no longer posts since 2026-11-30.)

## What you can post

| Channel value | What it is | Words | Photo / video | Shape | Goes out |
|---|---|---|---|---|---|
| `FACEBOOK` | Page feed post | up to 5000 | 1–10 photos, or 1 MP4 | square 1:1 | by itself |
| `FACEBOOK_STORY` | Page story, 24 h | **none** | 1–10 photos / MP4s, each its own story | upright 9:16 | by itself |
| `FACEBOOK_REEL` | Page reel | up to 2200 | exactly **1 MP4**, 3–90 s | upright 9:16 | by itself |
| `INSTAGRAM` | Feed post; 2–10 items = **carousel** | up to 2200 | **must** have JPG photos / MP4s | portrait 4:5 | by itself |
| `INSTAGRAM_STORY` | Story, 24 h | **none** | 1–10 JPG / MP4, each its own story | upright 9:16 | by itself |
| `INSTAGRAM_REEL` | Reel (also on the grid) | up to 2200 | exactly **1 MP4**, 3–90 s | upright 9:16 | by itself |
| `GOOGLE_BUSINESS` | Business Profile post | up to 1500 | 1 JPG / PNG photo, under 5 MB | wide 4:3 | `UPDATE` by itself; `OFFER` / `EVENT` staff share |
| `WA_CHANNEL` | WhatsApp Channel post | up to 4096 | up to 10 (album) | square 1:1 | staff share |
| `WA_STATUS` | WhatsApp Status | up to 700 | up to 10, each its own status; none = text status | upright 9:16 | staff share |
| `BLOG` | Article on networkservice.in/blog | up to 10000; **first line = title (≤ 120)**, first paragraph under it = summary | photos only, first = cover, the rest go in the article | wide 1.9:1 | by itself (once the Sanity token is set) |

Step 1's answer repeats this per channel (`textMax`, `photosMax`, `ratio`,
`media`, `hashtagsBest`, `howItGoes`, `postsByItself`) — if it disagrees with
this table, **the answer wins** (the app changed).

Not posted by the app at all (YouTube, LinkedIn, X, Pinterest, Threads,
Telegram…): say so — write the text for the owner to post by hand if asked.

## 1. Read the queue

```bash
curl -sS -H "x-api-key: $SOCIAL_POST_API_KEY" "$ABEERSUITE_URL/api/agent/posts"
```

Answer: `{ mode, note, channels: [...], googleNote, googleTypes, googleButtons, posts: [...] }`.

- Look at `posts` before picking a time: no two posts within 2 hours on the same channel, and not the same idea twice in a week.
- Tell the owner the `mode` before you start.

## 2. Pick the kind of post

The owner may name it, or you choose from what they gave you. Recipes:

| Kind | Channels (default) | Text | Photo / video |
|---|---|---|---|
| **Product / new arrival** | FB, IG, Google, WA Channel | what it does for the customer, price only if the owner gives it, `link` = the product page | `fromProductId` (the shop photo), then Fit |
| **Offer / sale** | all; Google as `OFFER` | what, how much off, till when; one clear call to action | a real product / shop photo |
| **Festival greeting** | all, stories too | short and warm, shop name at the end, **no selling** | a greeting picture the owner gives (never a fake "work" photo) |
| **Work done at site** (CCTV, network, repair) | FB, IG carousel, Google, WA Status | place (area only, never the customer's name / address unless the owner says), what was done | **real** photos only, 2–10 → carousel |
| **Tip / how-to** | FB, IG carousel, WA Channel | 3–5 short points | photo per point if available |
| **Review thank-you** | FB, IG, WA Status | thank the customer by first name only, quote a line | shop / product photo |
| **Shop news** (timing, holiday, new service) | all; Google `UPDATE` | the fact, the date, the call to action | shop photo, or a text status on WA |
| **Video** | FB_REEL, IG_REEL, stories | short caption, hook in the first line | the owner's MP4, upright |
| **Share a blog article** | FB, IG, Google, WA Channel — **never BLOG** | the article's point in your words, `link` = its url from `blogArticles` | `fromBlogSlug` (its cover), then Fit |
| **New article** (owner asks for a blog post) | BLOG, plus short teasers on FB / WA Channel in `variants` | `variants.BLOG.caption`: title line, then the article in paragraphs; a line with only a url becomes a link, "- " lines a list | real photos, first = cover |

A **week plan**: read the queue, then make one post per idea (step 3) with
spread-out times; list them for the owner at the end.

## 3. Make the post

Times are ISO with the India offset, e.g. `2026-12-02T11:00:00+05:30`. Each
channel's text must fit its limit. A channel left out of `variants` follows the
main text and time.

```bash
curl -sS -X POST -H "x-api-key: $SOCIAL_POST_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/posts" -d '{
    "caption": "main text",
    "channels": ["FACEBOOK","INSTAGRAM","INSTAGRAM_STORY","GOOGLE_BUSINESS","WA_CHANNEL","WA_STATUS"],
    "scheduledAt": "2026-12-02T11:00:00+05:30",
    "link": "/shop",
    "hashtags": "#Abhayapuri #CCTV",
    "googleType": "UPDATE", "googleButton": "LEARN_MORE",
    "variants": {
      "GOOGLE_BUSINESS": { "caption": "short, 1-2 lines, call to action" },
      "WA_STATUS": { "caption": "very short", "scheduledAt": "2026-12-02T08:00:00+05:30" },
      "INSTAGRAM": { "hashtags": "#Abhayapuri #CCTV #Assam", "alt": "Two dome cameras on a shop ceiling" }
    }
  }'
```

- **Stories** (`FACEBOOK_STORY`, `INSTAGRAM_STORY`) show no words — never give them a caption; they need a photo or video.
- **Reels** need one upright MP4 (step 4). `variants.INSTAGRAM_REEL.coverMs` = the moment (ms) for its cover picture.
- **Carousel** = Instagram / Facebook feed with 2–10 photos: after `fit`, add each more photo with `channel` = `INSTAGRAM` (or `FACEBOOK`) and `extra` (step 4) — a photo added with `extra` alone is only stored, no channel uses it. Facebook takes several photos **or** one video, not both.
- **Google**: `googleType` `UPDATE` | `OFFER` | `EVENT`; `googleButton` `SHOP` | `ORDER` | `CALL` | `LEARN_MORE` | `BOOK` | `null`. No phone number in the Google text (Google may refuse it — use `CALL`).
- **WhatsApp Status without photo**: a text status; `variants.WA_STATUS.background` one of `#0b8a5f #1f6feb #7c3aed #d9480f #c2255c #343a40`.
- `hashtags` show on Instagram feed / reel and Facebook feed / reel only. Best counts: IG 3–8, IG reel 3–5, FB 1–3, FB reel 2–4. A channel's own set: `variants.<CHANNEL>.hashtags` (`""` = none there).
- `alt` (FB / IG feed): a plain description of the photo for blind users.
- `link` is a shop page path (`/shop`, `/<product-path>`), never another site.
- `fromProductId` copies that shop product's photo in.
- A channel may have only its own words: leave `caption` empty and give each ticked channel `variants.<CHANNEL>.caption`.
- `"status": "DRAFT"` keeps it a draft even in Schedule mode.
- Answer: `{ mode, photoNote, post }`. Keep `post.id`. A `400` names the field to fix.

## 4. Add photos / videos

A link (https) or a file, JPG / PNG / WebP / MP4, under 16 MB. `fit: true` cuts
the main photo to each ticked channel's shape.

```bash
# main photo, cut for every channel
curl -sS -X POST -H "x-api-key: $SOCIAL_POST_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/posts/<id>/photos" -d '{"url":"https://…/photo.jpg","fit":true}'

# more photos for one channel's carousel / album (in order, after the main photo's fit)
curl -sS -X POST -H "x-api-key: $SOCIAL_POST_API_KEY" \
  -F file=@photo2.jpg -F channel=INSTAGRAM -F extra=true "$ABEERSUITE_URL/api/agent/posts/<id>/photos"

# a reel or story video for one channel only
curl -sS -X POST -H "x-api-key: $SOCIAL_POST_API_KEY" \
  -F file=@reel.mp4 -F channel=INSTAGRAM_REEL "$ABEERSUITE_URL/api/agent/posts/<id>/photos"
```

- `channel` gives that file to one channel only (its first one replaces the main photo there; more add on).
- Instagram (any kind) needs a photo or MP4 — never time Instagram without one. Google takes no video.
- Only real photos for real work — never an AI image shown as our work, never a customer's face or house number without the owner's yes.

### Frame a photo for one channel

Look at the photo (`post.photoLinks[key].url`) and say where the important part
is, as fractions across (`x`) and down (`y`), 0–1. The server cuts it in that
channel's shape around that point.

```bash
curl -sS -X POST -H "x-api-key: $SOCIAL_POST_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/posts/<id>/photos/fit" \
  -d '{"channel":"GOOGLE_BUSINESS","focus":{"x":0.42,"y":0.55},"zoom":1.2}'
```

- `zoom` 1 = the biggest frame that fits (default), up to 5.
- Or the exact frame: `"crop":{"x":0.1,"y":0.2,"w":0.6,"h":0.45}`. `key` picks which photo (default the main one).
- `{"fit":"all"}` = the automatic cut for every channel.
- Keep text, faces and the product inside the frame.

## 5. Change or remove

`PATCH /api/agent/posts/<id>` (the whole post, as in step 3) and
`DELETE /api/agent/posts/<id>` — only your own posts (`mine: true`), and only
before any channel has them (`409` after: staff change it then).

## 6. Report

For each post: id, kind, time, channels, the first line each channel says,
photos / video added and fitted, and whether it is **Draft** (staff schedule it
on Campaigns → Queue) or **Scheduled** (goes out by itself). Name the channels
staff must share by hand (WhatsApp, a Google Offer / Event).
