import { Router } from 'express';
import { billpayment, billpaymentStatus } from '../controllers/billpayment.controller';

const router = Router();

router.get('/billpayment/status', billpaymentStatus);
router.get('/billpayment', billpayment);
router.post('/billpayment', billpayment);

export default router;
