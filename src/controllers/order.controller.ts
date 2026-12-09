import { RequestHandler } from 'express';
import { config } from '../config/env';
import { findOrderByIdtrx, toIrsResponse } from '../services/orderStore.service';
import { placeOrder, refreshOrder } from '../services/orderFlow.service';
import { IrsOrderRequest, OrderRecord } from '../types/via';

async function refreshOrFallback(order: OrderRecord, dev?: number): Promise<OrderRecord> {
  try {
    return await refreshOrder(order, { dev });
  } catch (err) {
    console.error('[order] cek status ke VIA gagal', order.idtrx, err instanceof Error ? err.message : err);
    return order;
  }
}

export const createOrder: RequestHandler = async (req, res, next) => {
  try {
    const source = { ...(req.body as Record<string, unknown>), ...req.query } as Record<string, unknown>;
    const amountRaw = source.amount;
    const payload: IrsOrderRequest = {
      idtrx: String(source.idtrx ?? '').trim(),
      tujuan: String(source.tujuan ?? '').trim(),
      kode: String(source.kode ?? '').trim(),
      amount: amountRaw !== undefined && amountRaw !== '' ? Number(amountRaw) : undefined,
    };

    if (!payload.idtrx || !payload.tujuan || !payload.kode) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'idtrx, tujuan, and kode are required' });
      return;
    }
    if (!/^\d+$/.test(payload.kode)) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'kode must be a numeric VIA product_id' });
      return;
    }
    if (payload.amount !== undefined && !Number.isFinite(payload.amount)) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'amount must be a number' });
      return;
    }

    // Idempotency: pending/sukses gak di-request ulang, gagal boleh retry.
    const existing = findOrderByIdtrx(payload.idtrx);
    if (existing && existing.status !== 'gagal') {
      console.log(`[order] resend idtrx=${existing.idtrx} status di db=${existing.status}`);
      const current = existing.status === 'pending' ? await refreshOrFallback(existing) : existing;
      res.json(toIrsResponse(current));
      return;
    }

    const order = await placeOrder(payload);
    res.json(toIrsResponse(order));
  } catch (err) {
    next(err);
  }
};

export const getOrderStatus: RequestHandler = async (req, res, next) => {
  try {
    const idtrx = req.query.idtrx as string | undefined;
    if (!idtrx) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'idtrx is required' });
      return;
    }

    const order = findOrderByIdtrx(idtrx);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', data: null, message: 'idtrx not found' });
      return;
    }

    if (order.status !== 'pending') {
      res.json(toIrsResponse(order));
      return;
    }

    // dev=1|2|3 (staging): paksa SUCCESS/FAILED/PENDING
    const dev = config.nodeEnv !== 'production' && req.query.dev ? Number(req.query.dev) : undefined;
    res.json(toIrsResponse(await refreshOrFallback(order, dev)));
  } catch (err) {
    next(err);
  }
};
