# BaiSeri v0.1.0

The December 5 product specification and design ZIP define later phases. This increment implements the Dutch home, four tabs, email accounts, photo-first publishing, local drafts, server-backed search and Mijn advertenties.

- GitHub: mtssuriname-ux/mts-baiseri, main.
- Vercel: mts-baiseri, prj_85oPjvVfxrdzY9Z87AxEpV3WKBZN.
- Neon: mts-baiseri-2, lively-leaf-37072639, main br-bold-rain-bbb9yhd8, neondb.
- Photo storage: private Vercel Blob, mts-baiseri-photos.
- Server-only variables: DATABASE_URL, NEON_AUTH_URL, BLOB_READ_WRITE_TOKEN.
- Source: src/ (React and styles), api/market.ts (server), server/auth.ts (managed auth proxy), migrations/001_listings.sql (listing table and indexes).
- Build: npm ci && npm run build. For integrated local development use the Vercel development runtime and an authorized auth origin.
- The December 5 design ZIP takes priority for UI details. One local draft is available per account per browser, with a separate guest draft. Only the owner can access the account's Mijn advertenties view. Listings themselves are discoverable to visitors.
- Editing, pausing, sold status, demand requests, matching, chat, offers, push and moderation are later increments.
- This version is intended for project testing. Check Vercel plan eligibility and complete trust and safety workflows before commercial launch.

Local TypeScript and production Vite build passed. The listing table and both indexes were applied to the new Neon project. Runtime verification follows deployment.
