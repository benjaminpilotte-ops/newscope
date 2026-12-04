# NewScope: find what's new, live in 3D

A standalone website with one big AI search bar. Visitors type what they're looking for (new games, fast-food items, store openings, tech, movies, music, sport…). AI searches the live web and shows what it finds as animated 3D cards. A live 3D model (gamepad, burger, shopping bag, phone…) changes with the category.

It is its own site and isn't connected to any other project.

## Files

```
newscope/
├── public/index.html                  the page (Three.js r128 from cdnjs)
├── netlify/functions/search-run.mjs   POST /api/search-run: AI web search, runs in the background
├── netlify/functions/search-result.mjs GET /api/search-result?id=…: the page polls this for the answer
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
