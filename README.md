# Beverage inventory

React + Vite front end, Supabase back end (Frankfurt project `beverage-inventory`).

1. Run `supabase/schema.sql` in the Supabase SQL editor (once).
2. Copy `.env.example` to `.env` and paste the publishable key (Supabase > Project Settings > API Keys).
3. `npm install` then `npm run dev`.
4. In Supabase > Authentication > URL Configuration, set the Site URL and add the same address as a redirect URL.

Deploy: import the GitHub repo in Vercel and add the two `VITE_` variables.
