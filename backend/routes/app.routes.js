import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { lockNotice } from '../utils/devLock.js';

const router = express.Router();
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'app', 'version.json');

// The Android app asks this at launch. public/app/version.json is written by mobile/publish-apk.mjs:
// { versionCode, versionName, minSupportedCode, apkUrl, notes }
router.get('/version', (req, res) => {
  if (!fs.existsSync(file)) return res.status(404).json({ success: false, error: 'No app release published' });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, ...JSON.parse(fs.readFileSync(file, 'utf8')) });
});

// Banner on the sign-in pages (web and phone); null when there is nothing to say
router.get('/notice', (req, res) => res.set('Cache-Control', 'no-store').json({ success: true, message: lockNotice() }));

export default router;
