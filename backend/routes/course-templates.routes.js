// The college's blank course files (Theory, Theory cum Lab, Project). Staff download them;
// the super admin replaces them when the college revises a format.
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { blankCourseFile } from '../utils/blankCourseFile.js';

// Not under public/: these are only handed out through the checks below
const FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'private_uploads', 'course-templates');
const KINDS = {
  theory: { label: 'Theory', fileName: 'Theory Course File', blank: 'theory' },
  theory_lab: { label: 'Theory cum Lab', fileName: 'Theory cum Lab Course File', blank: 'theorylab' },
  lab: { label: 'Lab', fileName: 'Lab Course File', blank: 'lab' },
  project: { label: 'Project', fileName: 'Project Course File', blank: 'project' },
};
const EXTENSIONS = ['.docx', '.doc', '.pdf'];

const fileOf = (key) => EXTENSIONS.map((ext) => path.join(FOLDER, key + ext)).find((file) => fs.existsSync(file));
const list = () => Object.entries(KINDS).map(([key, { label }]) => {
  const file = fileOf(key);
  // with no uploaded file, a blank one built from the course plan template is handed out
  return { key, label, available: true, uploaded: Boolean(file), updatedAt: file ? fs.statSync(file).mtime : null };
});
const kindOf = (req) => {
  if (!Object.hasOwn(KINDS, req.params.key)) throw new ErrorResponse('Unknown template', 404);
  return req.params.key;
};

const router = express.Router();
router.use(protect);
router.use(authorize('faculty', 'department-admin', 'superadmin', 'executiveadmin', 'academicadmin'));

router.get('/', (req, res) => res.json({ success: true, data: list() }));

router.get('/:key', asyncHandler(async (req, res) => {
  const key = kindOf(req);
  const file = fileOf(key);
  if (!file) {
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${KINDS[key].fileName}.docx"`,
    });
    return res.send(await blankCourseFile(KINDS[key].blank));
  }
  res.download(file, KINDS[key].fileName + path.extname(file));
}));

router.put('/:key', authorize('superadmin'), asyncHandler(async (req, res) => {
  const key = kindOf(req);
  const upload = req.files?.file;
  const extension = path.extname(upload?.name || '').toLowerCase();
  if (!upload || !EXTENSIONS.includes(extension)) throw new ErrorResponse('Choose a Word or PDF file', 400);
  if (upload.size > 10 * 1024 * 1024) throw new ErrorResponse('The file must be smaller than 10 MB', 400);
  fs.mkdirSync(FOLDER, { recursive: true });
  await upload.mv(path.join(FOLDER, `${key}.new`));
  for (const old of EXTENSIONS) fs.rmSync(path.join(FOLDER, key + old), { force: true });
  fs.renameSync(path.join(FOLDER, `${key}.new`), path.join(FOLDER, key + extension));
  res.json({ success: true, data: list() });
}));

export default router;
