import { RequestHandler } from 'express';
import { config } from '../config/env';
import * as viaService from '../services/via.service';
import { findProduct } from '../services/productCatalog.service';
import { findOrderByIdtrx, hasInquiry, saveInquiry, toBillpaymentResponse } from '../services/orderStore.service';
import { placeOrder, refreshOrder } from '../services/orderFlow.service';
import { viaErrorText, VIA_CODE_SUCCESS } from '../lib/statusMapper';
import { BillpaymentResponse, OrderRecord } from '../types/via';

// Kontrak sama dengan rajabiller-module: jenis 5 = inquiry, jenis 6 = bayar.
const JENIS_INQUIRY = '5';
const JENIS_BAYAR = '6';

function str(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

async function respond(order: OrderRecord): Promise<BillpaymentResponse> {
  const [product, balance] = await Promise.all([findProduct(Number(order.kode)), viaService.getBalanceAmount()]);
  return toBillpaymentResponse(order, product?.product_name, balance);
}

async function refreshOrFallback(order: OrderRecord, dev?: number): Promise<OrderRecord> {
  try {
    return await refreshOrder(order, { dev });
  } catch (err) {
    console.error('[billpayment] cek status ke VIA gagal', order.idtrx, err instanceof Error ? err.message : err);
    return order;
  }
}

async function inquiry(produk: string, idpel: string, idtrx: string): Promise<BillpaymentResponse> {
  const product = await findProduct(Number(produk));
  const harga = product ? product.promo_price ?? product.sales_price : 0;
  const res = await viaService.inquiry({ product_id: Number(produk), customer_number: idpel });
  const balance = await viaService.getBalanceAmount();

  if (res.code !== VIA_CODE_SUCCESS || !res.data) {
    return {
      success: false, rc: String(res.code), kode: produk, tujuan: idpel, reffid: '', harga,
      idtrx, sn: null, status: 0, msg: viaErrorText(res.code, res.message), balance,
    };
  }

  const extra = (res.data.additional_data ?? {}) as Record<string, unknown>;
  const nama = str(extra.customer_name ?? extra.name);
  const inquiryCode = res.data.inquiry_code ?? null;
  if (idtrx) saveInquiry({ idtrx, kode: produk, tujuan: idpel, inquiryCode, customerName: nama || null });

  return {
    success: true, rc: '00', kode: produk, tujuan: idpel, reffid: inquiryCode ?? '', harga,
    idtrx, sn: null, status: 1,
    msg: `CEK ${res.data.product_name || product?.product_name || produk} SUKSES IDPEL:${idpel},NAMA:${nama},HARGA:${harga}`,
    balance,
  };
}

export const billpayment: RequestHandler = async (req, res, next) => {
  try {
    const source = { ...(req.body as Record<string, unknown>), ...req.query } as Record<string, unknown>;
    const jenis = str(source.jenis);
    const produk = str(source.produk);
    const idpel = str(source.idpel);
    const idtrx = str(source.idtrx);
    const amount = str(source.amount) ? Number(source.amount) : undefined;

    if (jenis !== JENIS_INQUIRY && jenis !== JENIS_BAYAR) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: `jenis must be ${JENIS_INQUIRY} (inquiry) or ${JENIS_BAYAR} (bayar)` });
      return;
    }
    if (!produk || !idpel) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'produk and idpel are required' });
      return;
    }
    if (!/^\d+$/.test(produk)) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'produk must be a numeric VIA product_id' });
      return;
    }
    if (amount !== undefined && !Number.isFinite(amount)) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'amount must be a number' });
      return;
    }

    if (jenis === JENIS_INQUIRY) {
      res.json(await inquiry(produk, idpel, idtrx));
      return;
    }

    if (!idtrx) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'idtrx is required for jenis 6' });
      return;
    }

    const existing = findOrderByIdtrx(idtrx);
    if (existing && (existing.kode !== produk || existing.tujuan !== idpel)) {
      res.status(409).json({ code: 'REFERENCE_CONFLICT', data: null, message: 'idtrx is already used by another payment' });
      return;
    }
    // Idempotency: pending/sukses gak di-request ulang, gagal boleh retry.
    if (existing && existing.status !== 'gagal') {
      console.log(`[billpayment] resend idtrx=${idtrx} status di db=${existing.status}`);
      const current = existing.status === 'pending' ? await refreshOrFallback(existing) : existing;
      res.json(await respond(current));
      return;
    }

    const order = await placeOrder(
      { idtrx, kode: produk, tujuan: idpel, amount },
      { forceInquiry: hasInquiry(idtrx, produk, idpel) },
    );
    res.json(await respond(order));
  } catch (err) {
    next(err);
  }
};

export const billpaymentStatus: RequestHandler = async (req, res, next) => {
  try {
    const idtrx = str(req.query.idtrx);
    if (!idtrx) {
      res.status(400).json({ code: 'BAD_REQUEST', data: null, message: 'idtrx is required' });
      return;
    }

    const order = findOrderByIdtrx(idtrx);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', data: null, message: 'payment not found' });
      return;
    }

    // dev=1|2|3 (staging): paksa SUCCESS/FAILED/PENDING
    const dev = config.nodeEnv !== 'production' && req.query.dev ? Number(req.query.dev) : undefined;
    const current = order.status === 'pending' ? await refreshOrFallback(order, dev) : order;
    res.json(await respond(current));
  } catch (err) {
    next(err);
  }
};
