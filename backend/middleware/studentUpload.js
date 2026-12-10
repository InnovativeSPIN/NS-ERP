import { safeFilter } from '../utils/uploadSafety.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Create uploads/students directory if it doesn't exist
const studentsUploadDir = path.join(process.cwd(), 'public', 'uploads', 'students');
if (!fs.existsSync(studentsUploadDir)) {
    fs.mkdirSync(studentsUploadDir, { recursive: true });
}

// Configure storage
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        let subFolder = req.uploadSubFolder || '';
        
        // Auto-detect subfolder from path if not explicitly provided
        if (!subFolder) {
            const url = req.originalUrl || '';
            if (url.includes('/sports')) subFolder = 'portfolio/sports';
            else if (url.includes('/events')) subFolder = 'portfolio/events';
            else if (url.includes('/certifications')) subFolder = 'portfolio/certificates';
            else if (url.includes('/projects')) subFolder = 'portfolio/projects';
        }
        
        const finalDest = subFolder ? path.join(studentsUploadDir, subFolder) : studentsUploadDir;
        
        // Ensure directory exists
        if (!fs.existsSync(finalDest)) {
            fs.mkdirSync(finalDest, { recursive: true });
        }
        
        // Store subFolder in req for use in controllers to prepend to filename
        req.uploadSubFolder = subFolder;
        cb(null, finalDest);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

// Configure file filter - allow images and documents
const fileFilter = (req, file, cb) => {
    const allowedMimes = [
        'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];

    if (allowedMimes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('Only images, PDF, and Word documents are allowed'), false);
    }
};

// Create multer instance
const studentUpload = multer({
    storage,
    fileFilter: safeFilter((req, file, cb) => {
        if (process.env.NODE_ENV === 'development') {
        }
        fileFilter(req, file, cb);
    }),
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit
    }
});

// bulk upload reads the CSV from memory
export const csvUpload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, cb) => cb(path.extname(file.originalname).toLowerCase() === '.csv' ? null : new Error('Only CSV files are allowed'), true),
    limits: { fileSize: 5 * 1024 * 1024 }
});

export default studentUpload;
