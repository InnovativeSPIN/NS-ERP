import { safeFilter } from '../utils/uploadSafety.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

// Configure file filter
const fileFilter = (req, file, cb) => {
  // Only allow CSV files
  if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
    cb(null, true);
  } else {
    cb(new Error('Only CSV files are allowed'), false);
  }
};

// Create multer instance
const upload = multer({
  storage,
  fileFilter: safeFilter(fileFilter),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB limit for safety
    files: 1, // Only one file
    fieldNameSize: 100,
    fieldSize: 10 * 1024 * 1024, // 10MB for form fields
    fields: 10 // Max number of form fields
  }
});

export default upload;
