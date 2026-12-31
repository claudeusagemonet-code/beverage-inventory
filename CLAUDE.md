# Cellar: project decisions
- Web app for Android phones; React 18 + Vite (JavaScript), Supabase, Vercel.
- No accounts for now: link + password per cellar, checked only in SQL functions (`supabase/schema.sql`).
- Tables are in schema `app` (not exposed). Do not grant direct table access to anon.
- Consumed bottles stay at quantity 0, hidden by default. Prices in EUR/USD, rate 1.12 adjustable.
- OCR: OCR.space (free key) through the `ocr` edge function. No offline use.
- Logic lives in `src/lib.js`; run `npm test` after changing it.
