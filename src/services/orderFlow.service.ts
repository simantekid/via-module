import axios from 'axios';
import { config } from '../config/env';
import * as viaService from './via.service';
import { findProduct, classifyProduct, ProductKind } from './productCatalog.service';
import { customerNameOf, findOrderByIdtrx, orderAgeSec, saveInquiry, startPendingOrder, updateOrder } from './orderStore.service';
import {
  isDefiniteReject,
  mapViaTransaction,
  viaErrorText,
  VIA_CODE_DUPLICATE,
  VIA_CODE_NOT_FOUND,
  VIA_CODE_SUCCESS,
} from '../lib/statusMapper';
import { hasGameSeparator, parseGameTujuan } from '../lib/tujuan';
import { IrsOrderRequest, OrderRecord, ViaTransactionRequest } from '../types/via';

const NOT_SENT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH']);

// Timeout / error setelah terkirim = ambigu, jangan dianggap gagal.
function isNotSentError(err: unknown): boolean {
  return axios.isAxiosError(err) && !err.response && !!err.code && NOT_SENT_CODES.has(err.code);
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function markFailed(idtrx: string, msg: string): OrderRecord {
  return updateOrder({ idtrx, vendorIdtrx: null, status: 'gagal', sn: null, msg, price: null });
}

// 3000 not found: langsung gagal kalau VIA udah nolak di /request, selain itu tunggu grace period.
export async function refreshOrder(
  order: OrderRecord,
  opts: { notFoundIsFailed?: boolean; dev?: number } = {},
): Promise<OrderRecord> {
  const res = await viaService.getTransactionStatus(order.idtrx, opts.dev);

  if (res.code === VIA_CODE_SUCCESS && res.data) {
    return updateOrder({ idtrx: order.idtrx, ...mapViaTransaction(res.data) });
  }

  if (res.code === VIA_CODE_NOT_FOUND) {
    const age = orderAgeSec(order);
    if (opts.notFoundIsFailed || age > config.via.notFoundGraceSec) {
      console.log(`[refresh] ${order.idtrx} not found di VIA (umur ${Math.round(age)}s) -> gagal`);
      return markFailed(order.idtrx, viaErrorText(res.code, res.message));
    }
    console.log(`[refresh] ${order.idtrx} not found di VIA, masih dalam grace (${Math.round(age)}s) -> tetap pending`);
    return order;
  }

  console.warn(`[refresh] ${order.idtrx} cek status VIA balas ${res.code} ${res.message} -> status db gak diubah`);
  return order;
}

async function resolveKind(productId: number, tujuan: string): Promise<ProductKind> {
  if (hasGameSeparator(tujuan)) return 'game';
  const product = await findProduct(productId);
  if (!product) console.warn(`[order] product_id ${productId} gak ketemu di katalog -> diproses sebagai produk reguler`);
  return classifyProduct(product);
}

// forceInquiry: idtrx ini sudah di-inquiry lewat jenis=5 -> pasti produk inquiry.
export async function placeOrder(payload: IrsOrderRequest, opts: { forceInquiry?: boolean } = {}): Promise<OrderRecord> {
  startPendingOrder({ idtrx: payload.idtrx, kode: payload.kode, tujuan: payload.tujuan });

  const productId = Number(payload.kode);
  const kind: ProductKind = opts.forceInquiry ? 'inquiry' : await resolveKind(productId, payload.tujuan);
  console.log(`[order] baru idtrx=${payload.idtrx} kode=${payload.kode} tujuan=${payload.tujuan} jenis=${kind}`);

  const viaPayload: ViaTransactionRequest = { product_id: productId, reference_id: payload.idtrx };
  if (payload.amount !== undefined) viaPayload.amount = payload.amount;

  if (kind === 'game') {
    const inputs = parseGameTujuan(payload.tujuan);
    if (!inputs) return markFailed(payload.idtrx, 'gagal: format tujuan game salah (gameuserid|gamezoneid|gameusername)');
    viaPayload.additional_params = { inputs };
  } else {
    viaPayload.customer_number = payload.tujuan;
  }

  // E-wallet/EBBM wajib inquiry dulu (2007/2013).
  if (kind === 'inquiry') {
    try {
      const inq = await viaService.inquiry({ product_id: productId, customer_number: payload.tujuan });
      if (inq.code !== VIA_CODE_SUCCESS) {
        return markFailed(payload.idtrx, `inquiry ${viaErrorText(inq.code, inq.message)}`);
      }
      console.log(`[order] inquiry ok idtrx=${payload.idtrx}`, JSON.stringify(inq.data));
      saveInquiry({
        idtrx: payload.idtrx, kode: payload.kode, tujuan: payload.tujuan,
        inquiryCode: inq.data?.inquiry_code ?? null,
        customerName: customerNameOf(inq.data?.additional_data) || null,
      });
    } catch (err) {
      console.error(`[order] inquiry error idtrx=${payload.idtrx}:`, errMsg(err));
      return markFailed(payload.idtrx, `gagal: inquiry ke VIA error (${errMsg(err)})`);
    }
  }

  console.log('[order] payload ke VIA /transaction/request', JSON.stringify(viaPayload));

  let res;
  try {
    res = await viaService.requestTransaction(viaPayload);
  } catch (err) {
    if (isNotSentError(err)) {
      console.error(`[order] VIA unreachable idtrx=${payload.idtrx}:`, errMsg(err));
      return markFailed(payload.idtrx, 'gagal: VIA unreachable, request not sent');
    }
    console.error(`[order] response VIA ambigu idtrx=${payload.idtrx} -> tetap pending:`, errMsg(err));
    return findOrderByIdtrx(payload.idtrx)!;
  }

  console.log(`[order] response VIA idtrx=${payload.idtrx}`, JSON.stringify(res));

  if (res.code === VIA_CODE_SUCCESS && res.data) {
    return updateOrder({ idtrx: payload.idtrx, ...mapViaTransaction(res.data) });
  }

  if (isDefiniteReject(res.code)) {
    return markFailed(payload.idtrx, viaErrorText(res.code, res.message));
  }

  // 3003/5000/5004: belum pasti, cek status.
  const current = findOrderByIdtrx(payload.idtrx)!;
  try {
    return await refreshOrder(current, { notFoundIsFailed: res.code !== VIA_CODE_DUPLICATE });
  } catch (err) {
    console.error(`[order] cek status setelah ${res.code} gagal idtrx=${payload.idtrx} -> tetap pending:`, errMsg(err));
    return current;
  }
}
