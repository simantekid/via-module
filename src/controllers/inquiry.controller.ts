import { RequestHandler } from 'express';
import * as viaService from '../services/via.service';

export const inquiry: RequestHandler = async (req, res, next) => {
  try {
    const source = { ...(req.body as Record<string, unknown>), ...req.query } as Record<string, unknown>;
    const kode = String(source.kode ?? '').trim();
    const tujuan = String(source.tujuan ?? '').trim();

    if (!kode || !tujuan) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'kode and tujuan are required' });
      return;
    }
    if (!/^\d+$/.test(kode)) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'kode must be a numeric VIA product_id' });
      return;
    }

    const result = await viaService.inquiry({ product_id: Number(kode), customer_number: tujuan });
    console.log('[inquiry]', kode, tujuan, '->', JSON.stringify(result));
    res.json(result);
  } catch (err) {
    next(err);
  }
};
