import { Router } from 'express';
import { handleProductCallback, handleTransactionCallback } from '../controllers/callback.controller';
import { monitorRequest } from '../lib/monitor';

const router = Router();

router.post('/callback/transaction', monitorRequest('vendor_callback'), handleTransactionCallback);
router.post('/callback/product', handleProductCallback);

export default router;
