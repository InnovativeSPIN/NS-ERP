# NS-ERP mobile (native Flutter, Android)

Student portal first; other portals follow in later releases.

## Run / build
    flutter run --dart-define=API_BASE=http://10.0.2.2:3030/api/v1      # emulator -> host backend
    node publish-apk.mjs --api-base https://YOUR-DOMAIN/api/v1 --notes "What changed"

## Ship an update (OTA)
1. Bump `version:` in pubspec.yaml (the +number must increase).
2. Run `publish-apk.mjs` (writes backend/public/downloads/*.apk and backend/public/app/version.json).
3. Deploy the backend. Installed apps offer the update on next launch. `--min N` forces it for versionCode < N.

## One-time setup you must do
- Back up `android/ns-erp-release.jks` and `android/key.properties` (both gitignored). Losing them means users must uninstall to update.
- Push: create a Firebase project, add an Android app `in.nscet.ns_erp`, put `google-services.json` in `android/app/`,
  and set `FIREBASE_SERVICE_ACCOUNT_PATH` in backend/.env to the service-account JSON (never commit it).
- Backend needs a public HTTPS address for phones off the campus network.
