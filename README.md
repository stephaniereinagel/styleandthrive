# Style & Thrive

Stephanie's clothing capsule app — Soft Autumn · pear · homestead mom of 5.

Inspired by the weekly-menu pattern of [Nourish & Flourish](https://nourishandflourish.netlify.app), adapted for outfits. Dusty rose / rust UI (not forest green) so it feels distinct.

**Season calendar:** each season starts on the **first Monday** of March, June, September, and December.

**Daily picks (live):** the 21-outfit **3-week rotating menu** in `data/menus.json` is the plan. Week 1 starts on the season's first Monday, then weeks 2, 3, 1, 2, 3… At **4am America/Chicago** a Netlify function reads local weather (Open-Meteo) and saves the planned outfit for the day, then generates an AI try-on photo. Most days the planned outfit is used exactly as written.

**Unseasonable days.** The plan only changes when the forecast high is **15°F or more above or below the normal high for that date** (approximate 1991–2020 NOAA normals for NW Arkansas, interpolated by day: Jan 45°, Feb 50°, Mar 59°, Apr 68°, May 76°, Jun 84°, Jul 89°, Aug 89°, Sep 81°, Oct 70°, Nov 57°, Dec 47°). Change `UNSEASONABLE_DELTA_F` or `NORMAL_HIGH_F` in `netlify/lib/rotation.mjs` to tune it. On an unseasonable day:

1. If the planned pieces still suit the day's warmth band, the plan stays and the note says so.
2. If only the extras don't suit it, the plan is lightly adjusted: drop the jacket/cardigan when it's too warm, swap shoes that don't fit the weather, or add a coat when it's cold.
3. If the core outfit (the dress, or the top and bottom) can't handle the weather, the weather-driven picker swaps in a different outfit from the capsule (tops / bottoms / toppers / dresses wait **2 days** and skip the **same weekday next week**; outerwear and shoes may repeat).

The "why" line on each pick says which week's menu it came from and whether it was kept, adjusted, or swapped. **Pick again** still asks the weather-driven picker for something different. The calendar is shown alongside but no longer changes a planned outfit.

## Quick start

From this folder:

```bash
npm install
python3 -m http.server 8766
```

Then open [http://localhost:8766/](http://localhost:8766/)

Local static server does **not** run Netlify functions. Deploy to Netlify (or `netlify dev`) for weather, calendar, Pick now, and try-on photos.

**Live:** [style-and-thrive.netlify.app](https://style-and-thrive.netlify.app/)

## What's here

| Path | Purpose |
|---|---|
| `data/catalogue.json` | Full piece catalogue with ratings, seasons, themes |
| `data/menus.json` | Three weekly outfit menus + day themes (the default daily plan) |
| `catalogue.md` | Human-readable catalogue + gap analysis |
| `seasons/*-capsule.jpg` | Consolidated season boards |
| `images/source/` | Full-size JPEGs converted from HEIC |
| `images/thumbs/` | Thumbnails for the app |
| `app/` | Mirror of the mobile-style web app |
| `netlify/functions/` | `daily-select`, `today`, `week`, `settings`, `image`, `deals-log` |
| `data/deal-hunter.json` | Deal hunt settings: sizes, palette, wishlist, brands, thresholds |
| `scripts/deal-hunt.mjs` | Daily deal hunt (GitHub Actions → Slack) |
| `netlify/lib/` | Picker, weather, iCal, try-on, Blobs store |
| `.github/workflows/daily-outfit.yml` | Backup cron via GitHub Actions (often runs late; the function still picks if today has no outfit yet) |

## Settings (in the app)

1. Paste Google Calendar **secret iCal** URL
2. Confirm location (default Gravette, AR)
3. Upload 1–2 full-body **reference photos** for try-on
4. Optional household PIN (gates calendar events + photos)
5. Tap **Pick now** to test

## Netlify env vars

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY` | `gpt-image-2` try-on photos (falls back to 1.5 / 1) |
| `DAILY_JOB_SECRET` | Shared secret for scheduled `daily-select` + GitHub Action |

GitHub Action secrets (backup cron): `STYLE_THRIVE_URL`, `DAILY_JOB_SECRET`.

Reference photos and daily try-ons live in **Netlify Blobs** — never commit them to git. Try-on uses **gpt-image-2** (with hanger photos of the day's pieces). Because Netlify's edge times out around 30s, photo generation runs on **GitHub Actions** (`tryon-worker.yml`, every 5 minutes) via `tryon-pack` / `tryon-save`.

## Alison's deal hunt (Slack)

Once a day around midday CT, a GitHub Action (`.github/workflows/deal-hunt.yml` → `scripts/deal-hunt.mjs`) looks for **70%+ off, natural-fiber, good-quality** pieces in Stephanie's size and colors that fill a capsule gap or replace a weak (≤2★) piece. Alison posts at most 3 to the family Slack channel. On days when nothing qualifies, it posts nothing.

How it decides:

1. **Brand sale feeds.** It reads the public product feed of each Shopify brand in `data/deal-hunter.json` (Tradlands, Faherty, Nisolo, Christy Dawn…). Prices, discounts, and in-stock sizes are exact.
2. **Web search.** An OpenAI web search covers bigger retailers (J.Crew, Madewell, Boden, Eileen Fisher, Nordstrom Rack, new-with-tags resale…). Each link is re-opened to confirm it's live and the price is on the page.
3. **Hard rules in code.** At least 70% off (50% for shoes), original price at least $60, at least 90% natural fiber (for shoes, the upper; when a listing doesn't state it, an AI lookup reads the product page), her size in stock, no black/grey/silver colorways, women's only, and not already sent in the last 45 days unless the price dropped 15% or more.
4. **Alison judges.** She looks at the photos against the closet brief (palette, body-today fit rules, wishlist, weak pieces, loved pieces) and only scores 8/10 or higher get posted, each with its job, the size to buy, and what it pairs with.

Change sizes, the wishlist, brands, or thresholds in `data/deal-hunter.json`. To add a family member later, add another entry to `people` (with `usesCatalogue: false` until they have a catalogue) and a `slackUserId` so the post tags them.

Test without posting: `node scripts/deal-hunt.mjs --dry-run` (add `--no-web` or `--only=Faherty`). Without `OPENAI_API_KEY` it lists the rule-passing finds and skips Alison's judging. On GitHub: **Actions → Alison's deal hunt → Run workflow** with `dry_run: true`.

**Alison is her own Slack app** (not Lydia). One-time setup: at [api.slack.com/apps](https://api.slack.com/apps), choose **Create New App → From an app manifest**, paste `slack-manifest.yml` from this folder, then **Install to Workspace**. Copy the **Bot User OAuth Token** (`xoxb-…`), and in Slack run `/invite @Alison` in Team Reinagel Chat. Optionally upload a profile photo under **Basic Information → Display Information**.

GitHub Action secrets: `OPENAI_API_KEY`, `STYLE_THRIVE_URL`, `DAILY_JOB_SECRET` (same as try-on), plus `ALISON_SLACK_BOT_TOKEN` (Alison's `xoxb-` token). The channel (Team Reinagel Chat, `C0C8VFQ0ADC`) lives in each person's `slackChannel` in `data/deal-hunter.json`. That file is blocked from the public site in `netlify.toml` because it holds measurements. Sent deals are remembered in Netlify Blobs via `/.netlify/functions/deals-log`.

## Rating scale

- **0** — Get rid of it
- **1** — Wear only if necessary
- **2** — Meh filler
- **3** — Solid usable
- **4** — Strong staple
- **5** — Best overall / hero

## Profile inputs

- Color analysis: **Soft Autumn**
- Body type: **Pear**
- Lifestyle: NW Arkansas homestead, farm stand, five kids, church, weekday solo parenting

## Consult Alison

**Alison** is a digital twin of Alison Lumbatis for this project. Say her name in chat, or work in `wardrobe/` files.

- Playbook: [`wardrobe/alison/`](alison/README.md)
- Agent rule: `.cursor/rules/agent-style-confidence.mdc`

## Everyday-style experts (Aug 2026)

Asked for a fashion expert for *everyday people*: flattering, practical, minimal effort.

- **Best fit: Alison Lumbatis** — style-confidence teacher (not runway). Started helping moms out of the yoga-pants rut; now known for *outfit formulas*, the 333 mix-and-match method (3 tops / 3 bottoms / 3 shoes), and a small staple closet. Book + *Outfit Formulas* app. Closest match to Style & Thrive’s “weekly menu” idea. [alisonlumbatis.com](https://alisonlumbatis.com/)
- **Also useful: Allison Bornstein** — *Wear It Well* and the three-word method. More “personal style compass” than daily formulas; strong on postpartum/maternity when the body and life are in flux.
- **Also useful: Anuschka Rees** — *The Curated Closet*. Builds a wardrobe around *your* life, not trends. Less focused on “flattering rules.”
