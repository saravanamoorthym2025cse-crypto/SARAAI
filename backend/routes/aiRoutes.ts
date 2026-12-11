import { Router } from 'express';
import {
  chat,
  confirmAction,
  deleteConversation,
  getConversation,
  getConversations,
  listVoices,
  providers,
  voice,
} from '../controllers/aiController.ts';
import { requireAuth } from '../middleware/auth.ts';
import { aiRateLimiter } from '../middleware/rateLimiter.ts';

const router = Router();

router.use(requireAuth);
router.get('/providers', providers);
router.post('/chat', aiRateLimiter, chat);
router.post('/voice', aiRateLimiter, voice);
router.post('/confirm-action', confirmAction);
router.get('/voices', listVoices);
router.get('/conversations', getConversations);
router.get('/conversations/:id', getConversation);
router.delete('/conversations/:id', deleteConversation);

export default router;
