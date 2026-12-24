# SukuFeni — projecthandoff

## Stand per 23 december 2026, Surinaamse tijd

SukuFeni is de Nederlandstalige, mobile-first marktplaats voor Suriname van Millennial Tech Solutions. Bezoekers kunnen producten, diensten en verkopers bekijken. Met een account kun je adverteren, reageren, bieden en zoekvragen plaatsen.

- Repository: https://github.com/mtssuriname-ux/mts-sukufeni. Oudere documentatie noemt `mts-baiseri`. Productiebranch: `main`.
- Productie: https://www.sukufeni.com/. Vercel-project `mts-sukufeni`, ID `prj_85oPjvVfxrdzY9Z87AxEpV3WKBZN`.
- Laatste geverifieerde applicatiecommit `07834ec14914d82d09a522c3b934de558399da76` (PR #80), web 0.10.34. Productiedeployment `dpl_CmksNaXFMP6S3cQU4ZR4ozy5hnUS` was READY met dezelfde commit. Release-API en publieke productzoekopdracht gaven HTTP 200. Bij de GitHub-check waren er geen open PR’s vóór deze documentatiewijziging.
- Android: `SukuFeni-v0.10.34-beta.1.apk` staat in de Library, versiecode 62. App-ID `com.mtssuriname.baiseri`, bestaande handtekening geverifieerd. De APK bundelt de webinterface op de bestaande native shell. Het startschermlabel is nog BaiSeri. Fysieke installatie en de tweec-accounttest zijn nog open.
- Werkmap `sukufeni-audit` was een scratch-kopie zonder eigen Git-metadata. Er stond ook een afzonderlijke, niet-schone werkmap `sukufeni-kerst`. Gebruik GitHub main als referentie en behoud bestaande lokale wijzigingen.

## Architectuur en bronbestanden

React, TypeScript, Vite, npm, Vercel Node-functies, Neon Auth en PostgreSQL, Vercel Blob voor privéfoto’s, Resend voor accountmail, Capacitor voor Android, Web Push en Firebase Cloud Messaging. Webbuild: `npm ci && npm run build`, uitvoer `dist`. Volg `AGENTS.md` en actualiseer `FENI.md` bij zichtbare wijzigingen. `src/appRelease.ts` bevat releasenotities.

| Onderdeel | Bron |
|---|---|
| Navigatie, aanmelding en profielmenu | `src/main.tsx`, `src/ProfileQuickMenu.tsx`, `src/ProfileSettings.tsx`, `server/auth.ts` |
| Zoeken, adverteren, delen | `server/discovery.ts`, `api/market.ts`, `src/Seller.tsx`, `api/share.ts` |
| Beheerders, accountblokkade en registratiemeldingen | `server/admin-dashboard.ts`, `src/AccountDashboards.tsx`, `server/admin-registrations.ts`, `server/push.ts` |
| Bevestigingsmail en verificatie | `api/auth-email.ts`, `server/verification.ts` |
| Koers en omrekening | `server/exchange-rate.ts`, `src/Pricing.tsx`, `public.market_cme_cash_rate` |
| Uitnodigingsactie | `server/referrals.ts`, `src/ReferralCampaign.tsx`, migraties 042 en 044 |
| Capaciteit | Migratie 043, `public.seller_slots`, `public.seller_capacity` |

Productiedatabase: Neon-project `lively-leaf-37072639`, branch `br-bold-rain-bbb9yhd8`, database `neondb`. Kernrecords staan in `neon_auth.user`, `public.listings`, `public.search_requests`, `public.listing_conversations`, `public.listing_messages`, profiel- en beheertabellen. Inspecteer eigenaarschapscontroles, RLS, constraints en triggers in `migrations/` voordat je schema of toegangsregels wijzigt. 043 en 044 zijn op productie bevestigd. Het koersrecord is één singleton en bewaart USD, EUR en het CME-brontijdstip. Prijsaantallen en statussen komen uit de database. Voor configuratie zie `vercel.json` en servercode. Serverconfiguratienamen omvatten `DATABASE_URL`, `NEON_AUTH_URL`, `BLOB_READ_WRITE_TOKEN`, `RESEND_API_KEY`, `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY`, `CRON_SECRET` en `FCM_SERVICE_ACCOUNT_JSON`. Bewaar configuratiewaarden en ondertekeningsgeheimen privé.

## Implementatie en verificatie

| Onderdeel | Stand |
|---|---|
| Profielmenu | Live in 0.10.34. Profiel bekijken, Profiel bewerken, Uitloggen. Bij 375 px getest met fictieve sessie, toetsenbordbediening en retry na een uitlogfout. |
| Advertentieplaatsen | Live. 50 actieve plaatsen totaal voor producten en diensten, plus 25 voor e-mailbevestiging, 5 voor profielfoto of logo en 10 voor cover. Alle acht combinaties getest. Boven de nieuwe limiet blijven bestaande advertenties staan. Registranten kunnen publiceren vóór e-mailbevestiging. Voor het delen van de eigen winkel moet het adres bevestigd zijn. Tweedehands producten zijn toegestaan. |
| Bevestigingsmail | SukuFeni-mail via Resend, afzender `auth@mail.sukufeni.com`. Productieherstelmail bezorgd en door de eigenaar bevestigd. Een volledige nieuwe registratie is nog niet live doorlopen in deze overdracht. |
| Registratiemeldingen | Feni en beheerdashboard tonen naam en totaal. Een webpush-abonnement van het beheeraccount was in productie aanwezig. Ontvangst van een registratiepush op het toestel nog niet bevestigd. Dit specifieke meldingstype is nog niet geïmplementeerd als native Android-push. |
| Uitnodigingsactie | Live geopend. Nieuwe, via de link geregistreerde accounts tellen mee na tijdige e-mailbevestiging. Drie gelieerde accounts uitgesloten. Sluit 31 januari 2027 om 23.59 uur Surinaamse tijd. Top 3 krijgt SRD 750/500/250. Bij gelijke stand wint wie het aantal eerst bereikte. Afronding getest met fictieve deelnemers, uitsluitingen en gelijke stand. Beheer kan de uitslag vastleggen en per prijs een betalingskenmerk opslaan. Er is geen echte proefuitbetaling gedaan. De oude kerstloting is geschrapt. |
| Beheerblokkade | Kan actief aanbod optioneel pauzeren bij blokkeren. Deblokkeren heractiveert geen advertenties. Getest met fictieve records en op telefoonbreedte. |
| Wisselkoers | Uitsluitend CME Cash Rate → We Sell voor USD en EUR. Vercel ontving HTTP 403 op automatische bronverzoeken. Handmatig bijwerken via Beheerdashboard is live, met controle van brontijdstip en bescherming tegen verouderde invoer. De ChatGPT-taak Werk CME-koers bij staat dagelijks om 08.00 uur Surinaamse tijd gepland. In deze chat is een uitvoering geslaagd: Neon én publieke API toonden 23 december 21.17 uur, USD SRD 37,55 en EUR SRD 40,30. De eerste geplande uitvoering moet nog worden bevestigd. |
| Beveiliging | Blob SDK bijgewerkt, productie-dependenciescan zonder bekende bevindingen op het moment van testen. Webheaders toegevoegd, Neon Auth-time-out ingesteld. Publieke foto's en deelafbeelding geladen, anonieme toegang tot privé- en beheer-API’s geweigerd. |

## Hervatten

1. Controleer GitHub main, open PR’s, lokale wijzigingen en productie opnieuw. Test gericht wat het nieuwe verzoek raakt. Rapporteer apart wat gebouwd, getest en publiek bevestigd is.
2. Eerstvolgende verificatie: Android-installatie met bestaande app, daarna twee geautoriseerde gebruikers op één toestel met aanmelding, chat, push en accountwissel. Test het toestelverkeer en de werkelijke ontvangst. Een browsermock is daarvan geen bewijs.
3. Controleer de eerstvolgende geplande CME-run. Gebruik uitsluitend een aantoonbaar nieuwere, geldige CME-publicatie, schrijf alleen het koersrecord en verifieer de publieke API. Bij een onleesbare bron blijft de vorige koers staan. Laat de geplande taak intact tenzij de eigenaar iets anders vraagt.
4. Behoud de Nederlandstalige, compacte mobiele bediening en bestaande productiegegevens. Werk via een gerichte PR, test en verifieer live na codewijzigingen. Voor Android: behoud app-ID en handtekening, verhoog versiecode, controleer pakket en handtekening. Laat grote roadmapfuncties (zoals echte checkout of POS) voor een expliciet verzoek.

## Archief van eerdere snapshots

De gegevens hieronder zijn historisch.

## Current application snapshot

SukuFeni is MTS's Dutch-language marketplace for Suriname. Users can publish local listings, browse by category and district, save buyer requests, offer matching items, and message or make offers. Prices use SRD.

- Repository [mtssuriname-ux/mts-baiseri](https://github.com/mtssuriname-ux/mts-baiseri), production branch `main`.
- Production [baiseri.mtswebapps.com](https://baiseri.mtswebapps.com/), with the existing `https://mts-baiseri.vercel.app` alias.
- Last verified application release `0.9.17-beta.1`, public version `0.9.17`, Android versionCode `32`. Application commit `33871bd701c0f63d7d87c267067c002532bb7702` from PR #38. Vercel deployment `dpl_2etwqZ7gYjhZVGA34deXgChSSJ2e` was READY on the same commit on 18 December 2026 (Paramaribo). Recheck for newer commits and deployments.
- Vercel project `prj_85oPjvVfxrdzY9Z87AxEpV3WKBZN`. Neon project `lively-leaf-37072639`, main branch `br-bold-rain-bbb9yhd8`, database `neondb`. Private listing photos are in Vercel Blob.
- React and TypeScript with Vite and npm, Vercel Node.js functions, Neon PostgreSQL and Neon Auth, and Capacitor for Android. Web Push and Firebase Cloud Messaging are implemented.
- Server variable names include `DATABASE_URL`, `NEON_AUTH_URL`, `BLOB_READ_WRITE_TOKEN`, `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY`, `CRON_SECRET` and `FCM_SERVICE_ACCOUNT_JSON`. Android signing uses `BAISERI_ANDROID_KEYSTORE` and `BAISERI_ANDROID_STORE_PASSWORD`. Look up scope and availability in the environment. Never disclose the values.

## Where to work

| Area | Main files |
|---|---|
| App navigation, account and listing flows | `src/main.tsx`, `src/Seller.tsx`, `src/ListingPhoto.tsx`, `src/useScreenGesture.ts` |
| Search and listing matching | `server/discovery.ts`, `server/photo-market.ts`, `api/market.ts`, `migrations/026_market_search_terms.sql` |
| Photo scan | `src/PhotoScan.tsx`, `src/photoRecognition.ts`, `src/photo-market.ts` |
| Identity, account and admin | `server/auth.ts`, `server/profile.ts`, `server/usernames.ts`, `server/admin-dashboard.ts`, `src/AccountDashboards.tsx` |
| Sharing, notifications and offline | `api/share.ts`, `middleware.ts`, `src/listingLink.ts`, `server/alerts.ts`, `server/push.ts`, `public/push-worker.js` |
| Help and release notes | `AGENTS.md`, `FENI.md`, `src/Guide.tsx`, `src/appRelease.ts` |

PostgreSQL is the source of truth. Core records include `public.listings`, `public.search_requests`, `public.search_match_notifications`, conversations and messages, profiles, public usernames, seller capacity and admin roles. Auctions and checkout are outside current scope. Use numbered migrations and inspect actual schema before changing it. Migration 024 (admin), 025 (public usernames) and 026 (search aliases) were applied and their key database objects were confirmed. Migration 026 also changes the existing listing-to-buyer-request matching function.

## Current behavior and verification

- Search combines lexical tokens with curated aliases in PostgreSQL. This applies to **Zoeken**, photo comparisons and matching buyer requests. Live checks found **320GB SATA HDD** for **hard disk drive** and **320 GB harddisk**. Checks also verified exclusion for **500 GB** and **SSD**. Category/district filters remain part of search and matching. Vector embeddings and a separate search index are outside this release.
- **Zoeken → Foto scannen** is the current entry point. Returning from the scan preserves the search term. MobileNet recognises supported products on-device. Users can correct the suggested term. Price indications use at least three comparable active asking prices in SRD and exclude examples. Publishing a qualifying offer carries the photo into **Passende advertenties**. Recognition and targeted matching were tested with fixtures. Real phone-camera testing remains open.
- Listing carousel turns with finger travel. Both swipe directions were checked with simulated gestures. Physical Android swipe behavior still needs confirmation.
- The account stores the official name privately. Public listings, chats and notifications use a username. Existing accounts get a generated pseudonym until they choose one. Owner/admin access remains server-authorized. The verified MTS owner account has **Profiel → Beheerdashboard**, with account lifecycle controls, extra listing capacity, metrics and per-user listings.
- Existing share URLs include page metadata and a branded photo for an active listing. Guest access and social metadata were checked. Actual WhatsApp rendering on a device remains unverified.
- Build and public homepage, release endpoint, guest session, listing search and photo comparison passed. No production data was created during this handoff. Full signed-in and push regressions were outside this smoke test.

## Continue from here

Verify GitHub `main`, relevant PRs, working tree and Vercel production before editing. The previous scratch source was an archive-based working copy. Connect to the actual repository in a new chat, and preserve any unrelated local work. Use the deployed web app and the real database objects for targeted smoke tests. Keep production records and the verified admin account intact. Use fixtures or rollback-scoped database verification for writes where practical.

Keep the Dutch, mobile-first UI compact and readable. Preserve the four main tabs and existing flows. Follow the repo's `AGENTS.md` and update the Dutch Feni guide for user-facing changes. Use `npm ci` and `npm run build`. Keep the public release label numeric. Recent work used feature branches and pull requests, then verified the production deployment.

Android bundles its web interface. For an Android release retain `com.mtssuriname.baiseri` and the existing signing certificate, increment versionCode, sync Capacitor assets, and verify the signed APK. The 0.9.17 APK reused the existing native shell with refreshed web assets and a verified signing identity. A physical install was not tested. The APK is in the owner's ChatGPT Library. The next verification priorities are an in-place Android update, actual camera scan, both swipe directions on a phone, and a signed-in marketplace flow with authorized test accounts. Further development should follow the next user request.

---

## Historical release notes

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

Local TypeScript and production Vite build passed. The listing table and both indexes were applied to the new Neon project. The deployed application commit 615ee40a3028c32c053145a9dfa8adcedb89e145 passed the Vercel build (dpl_7CUakkehR4Wyobvx3VQPPDVZJbiQ). Test URL: https://mts-baiseri.vercel.app.

Production HTTP checks passed for listing browse (200 with an empty inventory), guest session (200), anonymous publishing and account listing access (401), and invalid login (401). The home DOM rendered its four tabs. A WOT extension warning prevented interactive verification in the connected browser. Signed-in publishing, image round-trip, account isolation with two accounts, and small-screen and 200% text behavior remain to be verified. No sample listings were inserted.

## v0.2.0-beta.1 · Seller management

Apply `migrations/002_listing_status.sql` before deploying this build. Existing listings default to active. From Profiel → Mijn advertenties, the owner can edit listing details, pause, mark sold, reactivate, and remove with confirmation. Removal hides the listing and its photo from the app while retaining the database record and stored photo. Editing retains the current photo. Non-active listings stay out of public search. Android bundles its interface, so older APKs need an updated build to display these controls.

Phase 2 still includes photo replacement, optional listing details, and private saved listings and sellers.

## v0.2.0 · Listings

Apply `migrations/003_listing_details_and_saves.sql` before deploying. Existing listings begin with empty extra details. Edits can replace the photo and add up to 1,000 characters about the item. The initial photo-first publish form stays short. A replacement is committed only while the seller still owns the listing and the original photo has not changed.

Search can filter by category and district. Buyers can save or unsave an active listing or its seller from listing details. Profiel → Opgeslagen shows the signed-in account's saves. Saved sellers are keyed by seller account internally and display active listings even if the original listing later becomes unavailable. Saved relationships are only accessible through the authenticated server API.

The Android project bundles the web interface, so changes to the web deployment require a rebuilt APK to appear in Android. Keep the same signing key to upgrade an existing installation in place.

## v0.3.0-beta.1 · Zoekvragen

Apply `migrations/004_search_requests.sql` before deployment. An explicit click on **Laat het me weten** after an empty text search creates a 30-day request with the submitted category and district. Sign-in keeps the search in place and the buyer confirms the save after signing in. Broadening the search keeps the original saved scope. Duplicate open requests return the same row without extending its expiry.

**Profiel → Mijn zoekvragen** displays active, expired, fulfilled and cancelled requests. The owner can close a request, mark it found, or reactivate an expired request for another 30 days. This increment has no matching, notification delivery, or seller opportunity feed.

## v0.3.0-beta.2 · Eén zoekvraag en passende advertenties

Apply `migrations/005_search_matches.sql` transactionally before deploying. Open requests are unique by owner and normalized query across district and category. Existing duplicates are linked to the retained request and hidden from the buyer view, with preference for an active request and then the most specific scope. Re-saving preserves the retained filters and expiry.

A listing matches when all search tokens appear in its searchable text and the request's category and district allow it. Listing publication, relevant changes and request creation or renewal persist matching notifications, with one row per request and listing. **Meldingen → Voor jou** shows current matches, marks a notice read when opened and links to the listing. The feed is account-private. Phone push, seller opportunities and fuzzy matching are outside this increment.

## v0.4.0-beta.1 · Verkoopkansen en webapp-icoon

Apply migration 006 before deploying. The feed shows active buyer requests without buyer identifiers. Sellers can filter by category, skip and restore requests, or open the photo-first seller flow with the request title and filters prefilled. Buyer notifications still depend on publishing a qualifying listing. The manifest and favicon use the BaiSeri green and gold tags. Installed web apps may retain their old icon until the browser refreshes app metadata or the app is reinstalled. Phone push is pending.

## v0.4.0-beta.2 · Profiel en pushmeldingen

Apply migration 007 and configure PUSH_PUBLIC_KEY, PUSH_PRIVATE_KEY and CRON_SECRET as production variables before deploying. Keep the VAPID key pair stable across releases. Profile display name and district are private marketplace settings. The account email remains managed by Neon Auth.

Phone delivery uses Web Push through the web app, with explicit consent and device-specific preferences. The UI offers buyer matches, seller opportunities by category, and a test notification. The service worker only handles push and click navigation. Immediate sends drain a bounded queue after marketplace actions. The daily Vercel cron retries queued work and prunes old records. The native Android package does not ship native push in this release.

### Discovery · v0.8.0-beta.1

Apply migration 010 before enabling the account-only test catalogue. Discovery ranks popular listings by favorites from the last 30 days and uses saved listing categories for recommendations. Fixtures live in `public.discovery_test_listings`. The API filters them by the signed-in account, and the public listing, chat, push and seller workflows continue to use the marketplace tables.

Use `node scripts/discovery-fixtures.mjs seed <account-uuid>` with the environment-specific `DATABASE_URL` after verifying the account. **Ontdek → Testadvertenties bekijken** appears for an account with test rows. The `clear` operation removes only this seed batch for the specified account. The seed uses 16 generated sample photos shared across the 1,000 listings.

The Android release uses `com.mtssuriname.baiseri`, version code 5, and the web package version as its Android version name. This starts a new install line because the earlier beta signing key is unavailable. Subsequent releases must keep the same app ID and certificate and increase the version code.

Build the web assets, sync Capacitor, then run `./gradlew :app:assembleRelease -PbaiseriSignedRelease` in `android`. Supply the release PKCS#12 file and password as `BAISERI_ANDROID_KEYSTORE` and `BAISERI_ANDROID_STORE_PASSWORD`. Gradle checks the public SHA-256 signing fingerprint before using the keystore. Keep the keystore and passphrase in the owner's encrypted recovery backup and provision them as protected CI secrets when automating builds.

## Link previews

The homepage includes BaiSeri social metadata. Existing `/?listing=<id>` links include the title, price, description and a photo with the BaiSeri logo for active listings. The preview image endpoint checks listing visibility before reading the photo from private storage. The server change also applies to links shared by installed Android builds. This release uses the existing database schema and environment variables.

## v0.9.10-beta.1 · Wat is nieuw en marktplaatscijfers

De belknop bovenaan opent de nieuwste release-informatie. De app controleert bij het openen en daarna elke minuut op een hoger versienummer. De in-appmelding verschijnt op Home zolang die versie nog niet is gelezen. De webapp kan rechtstreeks vernieuwen. Bij een nieuwe release verhoog je de numerieke versie in package.json en package-lock.json en werk je de Nederlandse wijzigingen bij in src/appRelease.ts. Vermeld alleen wat gebruikers kunnen zien of doen.

De gele balk toont het aantal geregistreerde accounts en het aantal actieve advertenties zonder voorbeelden. De bestaande database en publiek toegankelijke API leveren alleen de totalen. De Android-app gebruikt dezelfde API zodra de nieuwe interface in een ondertekende APK is gebundeld.

## v0.9.12-beta.1 · Beheer en profiel

Pas migratie 024 toe vóór de webdeploy. Die geeft het bestaande geverifieerde MTS-account de afzonderlijke BaiSeri-beheerrol. Het dashboard en de database controleren de rol. Blokkeren trekt sessies in, verwijderen volgt de bestaande opschoonprocedure, en extra advertentieplaatsen gebruiken de bestaande capaciteit. Beheeracties staan in market_admin_actions.

Profiel toont recente advertenties, persoonlijke cijfers en nieuwe activiteit. De uitleg bij Verkoopkansen staat in de Seri-gids. De telling bij Profiel hergebruikt de bestaande meldingtelling.

## v0.9.13-beta.1 · Openbare gebruikersnamen

Pas migratie 025 toe vóór de webdeploy. De officiële accountnaam blijft in Neon Auth. De openbare weergave gebruikt market_public_names voor advertenties, gesprekken, meldingen en optionele naamsvermelding bij zoekvragen. Bestaande accounts hebben een automatisch pseudoniem totdat ze onder Profiel bewerken een gebruikersnaam kiezen. De naam in een oud opgeslagen advertentieoverzicht wordt verwijderd wanneer dat overzicht wordt gelezen.

## v0.9.14-beta.1 · Foto scannen

De fotoscan downloadt MobileNet pas bij gebruik en verwerkt het beeld op het apparaat. De server ontvangt alleen de gekozen zoekwoorden en categorie. De prijsindicatie gebruikt de middelste van minimaal drie vergelijkbare actuele vraagprijzen zonder voorbeeldadvertenties. Geselecteerde aanbiedingen gebruiken de bestaande publicatie- en matchmeldingen. De uitgekozen actieve zoekvraag wordt opnieuw gecontroleerd bij het plaatsen. Er is geen nieuwe databasemigratie of providersleutel nodig.
