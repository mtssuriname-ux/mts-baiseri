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
