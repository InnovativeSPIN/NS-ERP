# NS-ERP

College ERP for NSCET: students, faculty, HODs, Principal, Vice Principal, Executive Admin and Super Admin.
React (Vite) frontend on port 8086, Express backend on port 3030, MySQL database.

## Put it on the college server

Follow [DEPLOY-UBUNTU.txt](DEPLOY-UBUNTU.txt).

## Run it on a new PC

You need **Node 20+** and **MySQL 8+** (running locally).

```powershell
git clone https://github.com/InnovativeSPIN/NS-ERP.git
cd NS-ERP
node setup.mjs
```

`setup.mjs` installs both apps, creates `backend/.env` with fresh secrets and loads the database.
If it stops with a MySQL login error, edit `MYSQL_USER` / `MYSQL_PASSWORD` in `backend/.env`, then run
`node database/restore.mjs`.

Start the app in two terminals:

```powershell
npm --prefix backend start
npm --prefix frontend run dev
```

Open http://localhost:8086.

## Sign in

Starting passwords are in `ACCOUNT-PASSWORDS.txt`. It and `database/nscet_erp.sql` (the full data in
readable form) hold private data, so this repository must stay private.
Everyone should change theirs after the first sign-in.

## Database

`database/dumps/nscet_erp.sql.gz` is the college database (schema and data); `database/schema.sql` is the
structure alone. `node database/restore.mjs` loads the data into the database named in `backend/.env`.

## Mobile app

`mobile/` is the native Flutter app (see `mobile/ROADMAP.md`). Build and publish an update with
`node publish-apk.mjs --api-base http://<server>/api/v1` from that folder. The release signing key
(`android/ns-erp-release.jks`, `android/key.properties`) is not in git: copy it over by hand.

## Password-reset emails

Set `SMTP_EMAIL`, `SMTP_PASSWORD` (a Google App Password) and `FROM_EMAIL` in `backend/.env`.
`.env` is never committed.
