import { Router } from 'express';
import { handleProductCallback, handleTransactionCallback } from '../controllers/callback.controller';

const router = Router();

router.post('/callback/transaction', handleTransactionCallback);
router.post('/callback/product', handleProductCallback);

export default router;
