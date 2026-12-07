---
name: project_blog_channel_sanity
description: The company blog (Sanity, networkservice repo) is a Campaigns channel since 2026-12-07; publishing never tried, waits on the owner's Sanity token
type: project
---

2026-12-07: owner asked to "add our blog to social media" and then "add one more channel". Built: `BLOG` channel in Campaigns (post → Sanity article, first line = title), "From a blog post" (share an article on the other channels), and post links may point at the company site. Code: `src/modules/campaigns/lib/blog.ts`, `blogPosts.ts`.

The blog itself lives in the sibling repo `D:\AbeerSuite\networkservice` (Next.js + Sanity Studio at /studio); AbeerSuite only calls Sanity's HTTP API.

**Why:** one place to write, then out on every channel, the blog included.

**How to apply:** publishing has never run for real — it needs `SANITY_PROJECT_ID` + an Editor `SANITY_API_WRITE_TOKEN` on Settings → App Settings → Blog (Sanity). After the owner sets them, test Post to Blog once on a throwaway post and delete the article in Studio. Article ids are `abeersuite-post-<postId>`; a "test" article on the live blog (made by hand, June 2026) shows up as a Google sitelink — the owner was told to delete it.
