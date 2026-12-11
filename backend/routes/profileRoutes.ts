import { Router } from 'express';
import {
  changePassword,
  getNotifications,
  getProfile,
  markAllNotificationsRead,
  markNotificationRead,
  updateProfile,
} from '../controllers/profileController.ts';
import { requireAuth } from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth);
router.get('/', getProfile);
router.put('/', updateProfile);
router.put('/password', changePassword);
router.get('/notifications', getNotifications);
router.put('/notifications/read-all', markAllNotificationsRead);
router.put('/notifications/:id/read', markNotificationRead);

export default router;
