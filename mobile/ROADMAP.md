# Mobile app and the web app

The app is fully native: every login (student, faculty, HOD, principal, academic admin, exam cell, super admin) has its own screens, talking to the same backend and database as the website. The website is never shown inside the app (decided 2026-12-10).

A new or changed web feature therefore needs a screen here. Reuse `lib/core/resource.dart` (lists and record actions) and `lib/core/form_page.dart` (add/edit forms).

Left out on purpose: faculty "Share Study Materials" (the website's version saves nothing on the server), the old leave-reassignment reply, and web pages no menu or route leads to. Excel downloads are CSV here; report downloads are PDF or CSV.

**Ship an update:** raise `version:` in `pubspec.yaml`, then `node publish-apk.mjs --api-base <server>/api/v1 --notes "..."`. Installed apps offer the new version themselves.

## Before release
- Push: `android/app/google-services.json` + `FIREBASE_SERVICE_ACCOUNT_PATH` in `backend/.env`.
- Public HTTPS address for the backend, then publish with `--api-base https://.../api/v1`.
- Back up `android/ns-erp-release.jks` and `android/key.properties`: they are not in git, and without them installed apps cannot be updated.
