# Clementina 🍊

A simple, tasteful recipe manager for everyday cooking — named after a grandmother's kitchen.

- **Live inventory** of your kitchen, with real quantities (`1 jar`, `500 g`, `10 pieces`) and how long things have been sitting.
- **Week planner**: three healthy, high-protein dinner ideas per day, built from what you have and using up the oldest items first.
- **Recipes for two**, healthy and high in protein, with adjustable total time (20–75 min) and estimated nutrition.
- **Ask for something different** any time from the "Cook with" panel, outside the schedule.
- **Shopping list** (weekly or monthly) from what ran out plus what your picked recipes still need.
- **Cook it → the pantry updates itself**, so stock stays current.
- **Bilingual** 🇪🇸 / 🇬🇧 — switch anytime; ingredients and steps come in your language.
- **Installs on your phone and iPad** as an app (PWA) and works offline for the inventory.

Everything syncs between your phone, your iPad, and your partner's device.

---

## How it's built (no build step, deliberately simple)

| Part | What it is |
|------|------------|
| Front-end | Plain HTML/CSS/JavaScript in this repo — no compiler, no `npm` needed |
| `api/generate.js` | A Vercel serverless function that holds your **Anthropic API key** and generates recipes/plans. The key never reaches the browser. |
| Supabase | Free hosted database + login. Stores your household's pantry, recipes, plan and settings, and syncs them live. |
| Anthropic | The recipe/planning AI. Defaults to the cheapest model (**Haiku**) to keep costs to pennies. |

---

## One-time setup (about 20 minutes, all free except a few cents of AI use)

You'll create three free accounts. Do them in order.

### 1. Supabase (database + login)
1. Go to <https://supabase.com> → sign up → **New project**. Pick any name and a region near you. Wait ~2 min for it to finish.
2. Left sidebar → **SQL Editor** → **New query**. Open [`supabase/schema.sql`](supabase/schema.sql) from this repo, copy **all** of it, paste, and click **Run**. You should see "Success".
3. Left sidebar → **Project Settings** → **API**. Copy two values:
   - **Project URL** (like `https://abcd1234.supabase.co`)
   - **anon public** key (a long `eyJ...` string)
4. Open [`config.js`](config.js) in this repo and paste them in:
   ```js
   export const SUPABASE_URL = "https://abcd1234.supabase.co";
   export const SUPABASE_ANON_KEY = "eyJ...";
   ```
   Commit that change (email magic-link login is on by default in Supabase, nothing else to toggle).

### 2. Anthropic (the AI)
1. Go to <https://console.anthropic.com> → sign up.
2. **Billing** → add a small amount of credit (even $5 lasts a long time for home use).
3. **API keys** → **Create key** → copy it (starts with `sk-ant-`). Keep it secret — it goes only into Vercel, never into this repo.

### 3. Vercel (hosting)
1. Go to <https://vercel.com> → sign up **with GitHub** → **Add New → Project** → import **`lopengil/Clementina`**.
2. Framework preset: **Other** (it's a static site, no build command needed). Click **Deploy** once — it'll go live at a `clementina-xxxx.vercel.app` URL.
3. Project → **Settings → Environment Variables** → add these four, then **Redeploy**:
   | Name | Value |
   |------|-------|
   | `ANTHROPIC_API_KEY` | your `sk-ant-...` key |
   | `ANTHROPIC_MODEL` | `claude-haiku-4-5` |
   | `SUPABASE_URL` | same Project URL as above |
   | `SUPABASE_ANON_KEY` | same anon key as above |

### 4. Tell Supabase your live address (so login links work)
In Supabase → **Authentication → URL Configuration**: set **Site URL** to your Vercel URL (e.g. `https://clementina-xxxx.vercel.app`) and add the same URL under **Redirect URLs**. Save.

Done. Open the Vercel URL, enter your email, click the link it sends you, then **Create my kitchen**.

---

## Install it on your phone / iPad
- **iPhone/iPad (Safari):** open the Vercel URL → Share → **Add to Home Screen**.
- **Android (Chrome):** open the URL → menu → **Install app**.

It then opens full-screen like a native app — handy propped up in the kitchen.

## Cooking together with your partner
On your device, open the account menu at the top and copy the **invite code**. Your partner signs in with their own email on their device, chooses **Join with a code**, and pastes it. You now share one kitchen.

## Costs
- Supabase, Vercel: free tiers, plenty for a household.
- Anthropic: pay-as-you-go. A recipe or a photo scan is a fraction of a cent on Haiku; a full week plan is a cent or two. Add a little credit and it lasts months.

## Running it locally (optional, needs nothing but a browser)
Because there's no build step, you can open `index.html` through any static server. The AI and sync only work on the deployed Vercel site (that's where the key and functions live); locally the app runs in offline inventory mode.

---
🤖 Generated with [Claude Code](https://claude.com/claude-code)
