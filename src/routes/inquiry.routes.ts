import { Router } from 'express';
import { inquiry } from '../controllers/inquiry.controller';

const router = Router();

router.get('/inquiry', inquiry);
router.post('/inquiry', inquiry);

export default router;
