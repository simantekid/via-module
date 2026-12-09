import { Router } from 'express';
import billpaymentRoutes from './billpayment.routes';
import balanceRoutes from './balance.routes';
import catalogRoutes from './catalog.routes';
import callbackRoutes from './callback.routes';

const router = Router();

router.get('/', (_req, res) => {
  res.json({ code: 'OK', message: 'VIA module API is running' });
});

router.use(billpaymentRoutes);
router.use(balanceRoutes);
router.use(catalogRoutes);
router.use(callbackRoutes);

export default router;
