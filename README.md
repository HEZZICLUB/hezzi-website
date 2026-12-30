# HEZZI CLUB Website & Member Dashboard

Static HTML/CSS/JS web platform for **hezziclub.com**, deployed on Vercel with **Clerk Core 3** authentication.

## Branch Workflow

| Branch | Purpose | URL |
|---|---|---|
| `development` | Active day-to-day changes & experiments | https://hezzi-website-git-development-hezzi1.vercel.app |
| `preview` | Review & QA edits before going live | https://hezzi-website-git-preview-hezzi1.vercel.app |
| `main` | Production site | https://hezziclub.com |

**Flow:** `development` → `preview` → `main`.

## Structure

- `index.html` — Single-page layout (Clerk Sign-In / Sign-Up gate + 6 dashboard tabs)
- `styles.css` — Vanilla CSS design system (`#FFD000` logo yellow, black, white, gray, forest green)
- `auth.js` — Clerk Core 3 (`@clerk/clerk-js@6` + `@clerk/ui@1`) initialization & appearance config
- `data.js` — Structured content (2026 Wellness Story Feature, roadmap, events, archives, FAQs)
- `app.js` — Hash-based tab routing, modals, filters, waitlist, and contact form logic
- `HEZZI_LOGO_2023.png` — Official club wordmark
- `assets/` — Editorial photography optimized for fast loading

## Authentication (Clerk)

- Frontend files only use the **public** Clerk Publishable Key (`pk_test_...` / `pk_live_...`).
- Never commit or inline `CLERK_SECRET_KEY` in client files.
- When moving to production on `hezziclub.com`, replace the `PUBLISHABLE_KEY` in `auth.js` and the `<script>` tag attributes in `index.html` with your live `pk_live_...` key and configure Google OAuth credentials in the Clerk Dashboard.
