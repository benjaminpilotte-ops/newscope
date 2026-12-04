# NewScope

What's new right now in gaming, fast food, stores, tech, movies, music, sport, cars and Canada, shown in live 3D, with Simon's G35.

**Free to run:** no AI and no paid service.

- `scripts/build-news.mjs` reads public news feeds (RSS) from well-known sites, keeps the newest stories, makes a reader copy of the top ones and writes the daily page into `public/data/`.
- `.github/workflows/site.yml` runs it every 3 hours on GitHub Actions and publishes `public/` on GitHub Pages.
- Search, options, the daily page and the reader all run in the visitor's browser from those files.

Add or change a news site: edit `FEEDS` in `scripts/build-news.mjs`.
Run an update now: GitHub → Actions → "Build and publish" → Run workflow.
