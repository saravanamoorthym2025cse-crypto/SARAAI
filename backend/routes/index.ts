import { Router } from 'express';
import { getDbFallbackReason, isMongoConnected } from '../config/db.ts';
import { isSmtpConfigured } from '../services/emailService.ts';
import aiRoutes from './aiRoutes.ts';
import authRoutes from './authRoutes.ts';
import memoryRoutes from './memoryRoutes.ts';
import profileRoutes from './profileRoutes.ts';
import reminderRoutes from './reminderRoutes.ts';
import taskRoutes from './taskRoutes.ts';

const router = Router();

router.get('/health', (_req, res) => {
  const fallbackReason = getDbFallbackReason();
  res.json({
    ok: true,
    database: isMongoConnected() ? 'mongodb' : 'local-store',
    ...(fallbackReason ? { databaseNote: fallbackReason } : {}),
    emailConfigured: isSmtpConfigured(),
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/tasks', taskRoutes);
router.use('/reminders', reminderRoutes);
router.use('/ai', aiRoutes);
router.use('/memory', memoryRoutes);
router.use('/profile', profileRoutes);

export default router;
