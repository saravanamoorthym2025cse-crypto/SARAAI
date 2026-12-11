import { Router } from 'express';
import {
  createMemory,
  deleteMemory,
  getMemories,
  updateMemory,
} from '../controllers/memoryController.ts';
import { requireAuth } from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth);
router.get('/', getMemories);
router.post('/', createMemory);
router.put('/:id', updateMemory);
router.delete('/:id', deleteMemory);

export default router;
