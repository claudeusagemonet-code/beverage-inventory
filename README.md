# Cellar

Inventory of wines and other drinks. No accounts: a cellar is shared with its link and password.
React + Vite on Vercel, Supabase (Postgres) behind it.

## Set up
1. Supabase SQL editor: run `supabase/schema.sql`, then `supabase/002_best_before_photos.sql`, once each.
2. Copy `.env.example` to `.env` and paste the publishable key (Project Settings > API Keys).
3. `npm install`, `npm test`, `npm run dev`.
4. Vercel: set the two `VITE_` variables and deploy.

## Label reading (optional)
Deploy `supabase/functions/ocr` with JWT verification off (it checks the cellar password itself) and set the
secret `GOOGLE_VISION_API_KEY` (Google Cloud Vision). Limited to 30 reads a day.

## On Android
Open the site in Chrome, menu > Add to Home screen.

## Limits
No password recovery, no offline use, no limit on password attempts.
