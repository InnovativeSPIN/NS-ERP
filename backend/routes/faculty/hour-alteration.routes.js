import express from 'express';
import { protect, authorize } from '../../middleware/auth.js';
import {
  getMyAlterationSlots,
  createHourAlteration,
  listHourAlterations,
  respondToAlteration,
} from '../../controllers/faculty/hourAlteration.controller.js';

const router = express.Router();
router.use(protect);
router.use(authorize('faculty', 'department-admin'));

router.get('/my-slots/:date', getMyAlterationSlots);
router.get('/', listHourAlterations);
router.post('/', createHourAlteration);
router.patch('/:id/substitute-response', respondToAlteration);

export default router;
