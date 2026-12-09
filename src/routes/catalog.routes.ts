import { Router } from 'express';
import { getCategories, getHistory, getOperators, getProducts } from '../controllers/catalog.controller';

const router = Router();

router.get('/categories', getCategories);
router.get('/operators', getOperators);
router.get('/products', getProducts);
router.get('/history', getHistory);

export default router;
