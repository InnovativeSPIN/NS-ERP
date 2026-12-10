import express from 'express';
import { protect } from '../middleware/auth.js';
import { downloadTemplate, uploadBulk } from '../controllers/bulk.controller.js';

const router = express.Router();

// Who may use each record type is checked per type in the controller
router.use(protect);
router.get('/:entity/template', downloadTemplate);
router.post('/:entity', uploadBulk);

export default router;
