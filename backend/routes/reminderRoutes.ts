import { Router } from 'express';
import {
  createReminder,
  deleteReminder,
  getReminders,
  updateReminder,
} from '../controllers/reminderController.ts';
import { requireAuth } from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth);
router.get('/', getReminders);
router.post('/', createReminder);
router.put('/:id', updateReminder);
router.delete('/:id', deleteReminder);

export default router;
