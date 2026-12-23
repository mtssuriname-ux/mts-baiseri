# SukuFeni

Een marktplaats voor Suriname. Zie [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) voor de implementatie.

## Android test build

With Node, JDK 21 and Android SDK Platform 36 installed:

```sh
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

On Windows use `gradlew.bat assembleDebug`. The APK is at
`android/app/build/outputs/apk/debug/app-debug.apk`.

The debug ID is `com.mtssuriname.baiseri.debug`. The APK bundles the web
assets and connects to the live Vercel API for accounts, photos and listings.
Web assets and debug keys are generated locally.

## Gebruikershandleiding

[Op weg met Feni](FENI.md) bevat de uitleg die SukuFeni in de app toont. Zie [AGENTS.md](AGENTS.md) voor het bijwerken van de handleiding.

## Contact verification

Apply migration 018 before deploying. Signed-in users can request an email code from Profile through Neon Auth. Check the email OTP sender and delivery with a consenting test account before relying on it. Only the database emailVerified flag qualifies for the 50-slot bonus.

WhatsApp is optional after account creation. It does not replace authentication. Configure a Twilio Verify service with an approved WhatsApp sender, restrict delivery to Suriname, and establish provider spending limits and fraud controls before enabling. In Vercel production settings add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID and PHONE_HASH_KEY (a stable random secret of at least 32 bytes). Never commit values. Redeploy and test receipt, wrong codes, expiration and duplicate linking with authorized devices. Keep the hash key stable to preserve phone uniqueness. Remove the service SID and redeploy to disable new WhatsApp links. Existing email sign-in remains available.

The marketplace limits requests per account and channel. The phone hash is unique for verified links. A verified contact proves access to the channel only. Moderators review flagged listing text in Profiel → Moderatie. The automated check covers new and edited listing text only.

## Account essentials

Run migration 019 before deployment. Password recovery uses Neon Auth email OTP. Keep session revocation on password reset enabled. The account deletion page is available at /?view=account. A fresh password check binds the deletion to the signed-in user. Moderator accounts require role transfer first. Account deletion removes shared conversations and associated ratings for both parties. The database operation is atomic. Uploaded listing photos enter a cleanup queue processed immediately and retried by the scheduled job. Check the queue after deletion tests. Privacy text and terms require owner and legal review before public launch.

Run the isolated deletion and public search privacy regression test from the repository root with an optional local installation of @electric-sql/pglite. Use node scripts/test-account-cleanup.mjs. The test applies migrations to an in-memory database and never connects to Neon.

## Marketplace trust · 0.9.0 beta

Migration 020 adds deal confirmation and bilateral reviews. A seller's status change alone never awards a confirmed sale. The seller requests confirmation in the selected conversation and the buyer confirms receipt. Cancellation leaves the listing sold until the seller reactivates it. Review comments are shared with the other participant. Role-specific stars are aggregated separately. User reports go to Moderatie and do not automatically suspend an account.

Duplicate detection compares the normalized title and digest of the processed photo for active listings by the same owner. It applies to newly uploaded photos. Existing photos have no digest until replaced. Limits are ten new listings in ten minutes, twenty messages per minute and four copies of the same plain message in a minute. Run scripts/test-account-cleanup.mjs for isolated trust and account cleanup tests.

### Alerts (0.9.1-beta.1)

Apply migration 021 before switching clients. Web push for conversations is opt-in per device. Android uses the signed-in WebView session and JobScheduler with a 15-minute interval. The OS can defer checks. A local test notification checks permission and display only. To test background delivery, enable conversations, leave the app normally and send a message from a second account. Keep the conversation unread. Tap the notification to open the conversation and check the badge clears. Sign out and verify that alerts stop.

### Firebase Cloud Messaging and Feni (0.9.2-beta.1)

For the signed Android release, put the Firebase Android app configuration for com.mtssuriname.baiseri in android/app/google-services.json locally before copying web assets and running assembleRelease. This file is ignored by Git. For a debug build use a separate configuration matching the .debug application ID or omit the file to use periodic checks.

The server expects FCM_SERVICE_ACCOUNT_JSON in Vercel Production only. Use a dedicated service account in mekemoni-c82ad with permission to send FCM messages. Never put this credential in the Android app, client variables, Git or logs. Redeploy after configuration. Web push uses the existing VAPID keys. Native registration uses the existing push_devices table with an fcm: endpoint. No migration after 021 is required.

Firebase sends only a refresh signal. Android checks the signed-in session, owner and unread items before showing a local notification. Android background checks remain active as a fallback. Stuur testmelding tests local display only. Verify remote delivery using a second account and check the message opens the right conversation, then confirm no duplicate appears after the scheduled check. Verify disabling notifications and switching accounts. Run node scripts/test-firebase.mjs on Node 24 to test signed token exchange and responses with simulated requests.

Feni introduces herself once per account per browser or installation. Go to Profiel and choose Maak kennis met Feni to replay.
### SukuFeni verification email

The Neon branch application name controls the name in shared-provider emails. To enable the branded OTP email, provision a Resend sending-only key for a verified sender domain and set production variables `RESEND_API_KEY` and `SUKUFENI_AUTH_EMAIL_FROM`. Deploy before configuring Neon Auth to send `send.otp` events to `https://www.sukufeni.com/api/auth-email`. Test email verification and password recovery before routing production OTPs through this handler. Disabling that event restores Neon delivery. The hook does not subscribe to magic-link or account-creation events.
