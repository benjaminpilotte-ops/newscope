# NewScope: find what's new, live in 3D

A standalone website with one big AI search bar. Visitors type what they're looking for (new games, fast-food items, store openings, tech, movies, music, sport…). AI searches the live web and shows what it finds as animated 3D cards. A live 3D model (gamepad, burger, shopping bag, phone…) changes with the category.

It is its own site and isn't connected to any other project.

## Files

```
newscope/
├── public/index.html                  the page (Three.js r128 from cdnjs)
├── netlify/functions/search-run.mjs   POST /api/search-run: AI web search, runs in the background
├── netlify/functions/search-result.mjs GET /api/search-result?id=…: the page polls this for the answer
├── netlify/functions/feed-cron.mjs     scheduled twice a day: starts the feed refresh
├── netlify/functions/feed-build.mjs    background: finds, fact-checks and publishes the "Right now" feed
├── netlify/functions/feed.mjs          GET /api/feed: the latest checked feed
├── netlify/lib/feed.mjs                the find → check → publish logic
├── netlify/lib/util.mjs               shared helpers (storage, rate limit)
├── netlify.toml                       Netlify settings + security headers
└── package.json
```

## Put it online (Netlify)

1. On Netlify: **Add new site → Import an existing project → GitHub → newscope**. You don't need to change any build settings.
2. **Site configuration → Environment variables**: add `ANTHROPIC_API_KEY` (from console.anthropic.com).
   Optional: `CLAUDE_MODEL` (default `claude-opus-5-5`).
3. Deploy. Your search site is live at the address Netlify gives you.

## How it behaves

- The AI uses the Claude web search tool (2–4 searches per request). A search takes about 20–60 s.
- Every link shown has to appear in the real search results it got back. Any item without such a link is dropped.
- If a model declines a search, it switches to another model automatically (server-side fallback).
- Limits: 12 searches per visitor per hour. The same search within 6 hours reuses the saved answer, which costs nothing.
- Accessibility: it respects the "reduce motion" setting and has a *Pause motion* button. It works with keyboard only and tells screen readers what's happening (live status). If WebGL isn't available, the page still works without the 3D.

## "Right now" feed (filled automatically)

The homepage shows the newest things in every category (gaming, fast food & restaurants, stores, tech, movies, music, sport). You don't have to add anything by hand.

1. **Find:** twice a day (05:00 and 17:00 UTC), the AI searches the web for the newest items in each category, up to 10 per category. It looks first at the **most famous names**, such as McDonald's, KFC, Starbucks, Fortnite, GTA, Minecraft, PlayStation, Amazon, IKEA, Nike, Apple, Samsung, Netflix and Marvel. Then it looks at what's **trending or most searched**, using places like Steam top sellers, Netflix top 10, the box office, Billboard and Spotify charts, and Google Trends. You can change the lists in `netlify/lib/feed.mjs` (`FEED_CATS`).
2. **Check:** a separate fact-check pass opens **every source page** and keeps an item only if:
   - the page really shows it,
   - the title and description match the page,
   - it is recent (within 45 days).
   It also corrects the wording to match the source. A "🔥 trending" reason is shown only if a page confirms it.
3. **Publish:** only checked items go live, with a "✓ Checked" badge. Rejected items and the reasons are saved in the `feed/report` entry of the site's Netlify Blobs storage. If a category fails, it keeps its previous items.

- Run it now: in Netlify, open **Logs & metrics → Functions → feed-cron → Run now**. It takes a few minutes.
- To change how often it runs, edit `schedule` in `netlify/functions/feed-cron.mjs` (cron format, UTC).
- Rough cost: about $3–6 of Anthropic usage per refresh (7 categories × up to 8 searches + fact-check of up to 10 pages), so about $6–12 per day at twice a day. Running it less often costs less.
