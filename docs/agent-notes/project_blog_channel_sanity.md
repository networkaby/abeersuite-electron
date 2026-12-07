---
name: project_blog_channel_sanity
description: The company blog (Sanity, networkservice repo) is a Campaigns channel since 2026-12-07; publishing tested OK, live Studio registered 2026-12-07
type: project
---

2026-12-07: owner asked to "add our blog to social media" and then "add one more channel". Built: `BLOG` channel in Campaigns (post → Sanity article, first line = title), "From a blog post" (share an article on the other channels), and post links may point at the company site. Code: `src/modules/campaigns/lib/blog.ts`, `blogPosts.ts`.

The blog itself lives in the sibling repo `D:\AbeerSuite\networkservice` (Next.js + Sanity Studio at /studio); AbeerSuite only calls Sanity's HTTP API.

**Why:** one place to write, then out on every channel, the blog included.

**How to apply:** keys set on App Settings 2026-12-07 (project `1p22fqzk`, Editor token "AbeerSuite Campaigns"). Tested that day on post 33: Post to Blog and Post again both work (same address, no duplicate), cover + bullets + link render on the site; a send takes 11–17 s. The www.networkservice.in Studio host was registered on the Sanity project the same day (only the bare domain was before, so the live Studio said "not registered"). Post 33 deleted; both test articles (and the June "test" one) deleted in Studio 2026-12-08 — the blog was empty after. The site wraps /studio in its own header and footer, so Publish / Delete (bottom right) sit below the fold. Remove from blog button added the same day (switches Blog off for the post; deleting a post does not remove its article). Article ids are `abeersuite-post-<postId>`; a "test" article on the live blog (made by hand, June 2026) shows up as a Google sitelink — the owner was told to delete it.
