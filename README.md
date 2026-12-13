# BaiSeri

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

[Op weg met Seri](SERI.md) bevat de uitleg die BaiSeri in de app toont. Zie [AGENTS.md](AGENTS.md) voor het bijwerken van de handleiding.

## Contact verification

Apply migration 018 before deploying. Signed-in users can request an email code from Profile through Neon Auth. Check the email OTP sender and delivery with a consenting test account before relying on it. Only the database emailVerified flag qualifies for the 50-slot bonus.

WhatsApp is optional after account creation. It does not replace authentication. Configure a Twilio Verify service with an approved WhatsApp sender, restrict delivery to Suriname, and establish provider spending limits and fraud controls before enabling. In Vercel production settings add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID and PHONE_HASH_KEY (a stable random secret of at least 32 bytes). Never commit values. Redeploy and test receipt, wrong codes, expiration and duplicate linking with authorized devices. Keep the hash key stable to preserve phone uniqueness. Remove the service SID and redeploy to disable new WhatsApp links. Existing email sign-in remains available.

The marketplace limits requests per account and channel. The phone hash is unique for verified links. A verified contact proves access to the channel only. Moderators review flagged listing text in Profiel → Moderatie. The automated check covers new and edited listing text only.
