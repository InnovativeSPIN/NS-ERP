import fs from 'fs';
import path from 'path';

// Only these may be stored or rendered. Anything a browser can execute (html, svg, js, xml) is excluded.
const ALLOWED = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx']);
const IMAGES = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

export const isAllowedUpload = (name) => ALLOWED.has(path.extname(String(name || '')).toLowerCase());

// The bytes must really be an image, whatever the browser claims
export const isRealImage = (file) => {
  if (!IMAGES.has(path.extname(file.name || '').toLowerCase())) return false;
  let head = file.data;
  if ((!head || !head.length) && file.tempFilePath) head = fs.readFileSync(file.tempFilePath);
  if (!head || head.length < 12) return false;
  const hex = head.subarray(0, 4).toString('hex');
  return hex.startsWith('ffd8ff') || hex === '89504e47' || hex === '47494638' ||
    (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP');
};

// Wraps a multer fileFilter so the stored extension is always on the allow list
export const safeFilter = (filter) => (req, file, cb) => {
  if (!isAllowedUpload(file.originalname)) {
    const err = new Error('This file type is not allowed');
    err.statusCode = 400;
    return cb(err, false);
  }
  return filter(req, file, cb);
};

// Same rule for express-fileupload requests
export const rejectUnsafeFiles = (req, res, next) => {
  const files = Object.values(req.files || {}).flat();
  if (files.some((f) => !isAllowedUpload(f.name))) {
    return res.status(400).json({ success: false, error: 'This file type is not allowed' });
  }
  next();
};

// express.static setHeaders: uploaded files can never run as a page on our origin
export const uploadHeaders = (uploadsDir) => (res, filePath) => {
  if (!path.resolve(filePath).startsWith(uploadsDir)) return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!isAllowedUpload(filePath)) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment');
  }
  if (path.extname(filePath).toLowerCase() !== '.pdf') {
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  }
};
