import { RequestHandler } from 'express';
import axios from 'axios';
import { config } from '../config/env';
import { findOrderByIdtrx, toIrsResponse } from '../services/orderStore.service';
import { refreshOrder } from '../services/orderFlow.service';
import { invalidateCatalog } from '../services/productCatalog.service';
import { verifyProductCallbackSignature } from '../lib/signature';
import { IrsOrderResponse, OrderRecord, ViaProductStatusCallback, ViaTransactionCallback } from '../types/via';

const ACK = { code: 200, message: 'success' };

async function forwardToIrs(payload: IrsOrderResponse) {
  if (!config.irsCallbackUrl) return;
  console.log('[forward to IRS] kirim ke', config.irsCallbackUrl, JSON.stringify(payload));
  try {
    const { status, data } = await axios.post(config.irsCallbackUrl, payload, { timeout: 10000 });
    console.log('[forward to IRS]', payload.idtrx, '-> HTTP', status, 'response body:', JSON.stringify(data));
  } catch (err) {
    console.error('[forward to IRS] gagal', payload.idtrx, err instanceof Error ? err.message : err);
  }
}

// Callback transaksi VIA gak di-sign: status asli dicek ulang ke /transaction/status.
async function verifyAndForward(order: OrderRecord, payload: ViaTransactionCallback) {
  let verified: OrderRecord;
  try {
    verified = await refreshOrder(order);
  } catch (err) {
    console.error('[trx callback] verifikasi status ke VIA gagal, callback diabaikan', order.idtrx, err instanceof Error ? err.message : err);
    return;
  }

  console.log(`[trx callback] ${order.idtrx} callback=${payload.status} terverifikasi=${verified.status}`);
  if (verified.status === 'pending') return;

  await forwardToIrs(toIrsResponse(verified));
}

export const handleTransactionCallback: RequestHandler = (req, res) => {
  const payload = req.body as ViaTransactionCallback;
  console.log('[trx callback] from', req.ip, 'raw body:', JSON.stringify(req.body));

  const referenceId = typeof payload?.reference_id === 'string' ? payload.reference_id.trim() : '';
  if (!referenceId) {
    res.status(400).json({ code: 2001, message: 'reference_id is required' });
    return;
  }

  const order = findOrderByIdtrx(referenceId);
  res.status(200).json(ACK);

  if (!order) {
    console.warn('[trx callback] gak ada order lokal untuk reference_id', referenceId, payload.transaction_id);
    return;
  }
  if (order.status !== 'pending') {
    console.log(`[trx callback] ${referenceId} sudah final (${order.status}) -> diabaikan`);
    return;
  }

  void verifyAndForward(order, payload);
};

export const handleProductCallback: RequestHandler = (req, res) => {
  console.log(
    '[product callback] from', req.ip,
    'headers:', JSON.stringify({ 'x-client-key': req.header('X-Client-Key'), 'x-timestamp': req.header('X-Timestamp'), 'x-signature': req.header('X-Signature') }),
    'raw body:', req.rawBody?.toString('utf8') ?? JSON.stringify(req.body),
  );

  const check = verifyProductCallbackSignature({
    rawBody: req.rawBody,
    timestamp: req.header('X-Timestamp'),
    signature: req.header('X-Signature'),
    clientKey: req.header('X-Client-Key'),
  });

  if (!check.ok) {
    console.warn('[product callback] ditolak dari', req.ip, '-', check.reason);
    res.status(401).json({ code: 401, message: 'invalid signature' });
    return;
  }

  const payload = req.body as ViaProductStatusCallback;
  if (!payload?.data || payload.data.product_id === undefined) {
    res.status(400).json({ code: 2001, message: 'data.product_id is required' });
    return;
  }

  const { product_id, product_code, status, is_active, timestamp } = payload.data;
  console.log('[product callback]', product_id, product_code ?? '-', status, `is_active=${is_active}`, timestamp);

  invalidateCatalog();

  res.status(200).json(ACK);
};
