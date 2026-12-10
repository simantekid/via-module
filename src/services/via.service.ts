import { AxiosRequestConfig } from 'axios';
import { viaClient } from '../lib/httpClient';
import { currentIdtrx, track } from '../lib/monitor';
import {
  ViaCategory,
  ViaHistoryParams,
  ViaInquiryRequest,
  ViaInquiryResult,
  ViaOperator,
  ViaPaged,
  ViaProduct,
  ViaResponse,
  ViaTransaction,
  ViaTransactionRequest,
  ViaWallet,
} from '../types/via';

export class ViaUnexpectedResponseError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly body: unknown,
    public readonly path: string,
  ) {
    super(`VIA ${path} unexpected response (HTTP ${httpStatus})`);
  }
}

// Katalog produk kegedean buat di-log; cuma di-log kalau error.
const QUIET_PATHS = new Set(['/api/v2/products']);

async function call<T>(cfg: AxiosRequestConfig & { url: string }): Promise<ViaResponse<T>> {
  const method = cfg.method?.toUpperCase() ?? 'GET';
  const quiet = QUIET_PATHS.has(cfg.url);
  if (!quiet) console.log(`[VIA ->] ${method} ${cfg.url}`, JSON.stringify(cfg.params ?? cfg.data ?? {}));

  const started = Date.now();
  const tracked = cfg.url.startsWith('/api/v2/transaction/');
  const sent = (cfg.params ?? cfg.data ?? {}) as Record<string, unknown>;
  const idtrx = currentIdtrx() ?? (sent.reference_id ? String(sent.reference_id) : null);

  let res;
  try {
    res = await viaClient.request<ViaResponse<T>>(cfg);
  } catch (err) {
    if (tracked) {
      track({
        idtrx, type: 'vendor', summary: `${method} ${cfg.url} -> ERROR ${err instanceof Error ? err.message : err}`,
        duration_ms: Date.now() - started, payload: { request: sent },
      });
    }
    throw err;
  }
  const body = res.data;
  if (tracked) {
    const data = body && typeof body === 'object' ? (body.data as Record<string, unknown> | null | undefined) : undefined;
    const trxStatus = String(data?.status ?? '').toUpperCase();
    track({
      idtrx,
      type: 'vendor',
      summary: `${method} ${cfg.url} -> code=${typeof body === 'object' ? body?.code : '-'} ${trxStatus || (typeof body === 'object' ? body?.message ?? '' : 'non-JSON')}`.trim(),
      trx_status: trxStatus === 'SUCCESS' ? 'sukses' : trxStatus === 'FAILED' ? 'gagal' : trxStatus === 'PENDING' ? 'pending' : undefined,
      http_status: res.status,
      duration_ms: Date.now() - started,
      payload: { request: sent, response: body },
    });
  }
  if (!quiet || body?.code !== 200) {
    console.log(`[VIA <-] ${method} ${cfg.url} HTTP ${res.status}`, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  }

  if (!body || typeof body !== 'object' || typeof body.code !== 'number') {
    throw new ViaUnexpectedResponseError(res.status, body, cfg.url);
  }
  return body;
}

export function getBalance() {
  return call<ViaWallet>({ method: 'GET', url: '/api/v2/wallets' });
}

// Best effort: saldo cuma pelengkap response, jangan bikin transaksi gagal.
export async function getBalanceAmount(): Promise<number | null> {
  try {
    const res = await getBalance();
    return res.code === 200 && res.data ? Number(res.data.amount) : null;
  } catch (err) {
    console.error('[balance] gagal ambil saldo VIA:', err instanceof Error ? err.message : err);
    return null;
  }
}

export function getCategories() {
  return call<ViaCategory[]>({ method: 'GET', url: '/api/v2/categories' });
}

export function getOperators(params: { page?: number; limit?: number }) {
  return call<ViaPaged<ViaOperator>>({ method: 'GET', url: '/api/v2/operators', params });
}

export function getProducts(params: {
  operator?: string;
  category?: string;
  sort_by?: string;
  page?: number;
  limit?: number;
}) {
  return call<ViaPaged<ViaProduct>>({ method: 'GET', url: '/api/v2/products', params });
}

export function requestTransaction(payload: ViaTransactionRequest) {
  return call<ViaTransaction>({ method: 'POST', url: '/api/v2/transaction/request', data: payload });
}

export function inquiry(payload: ViaInquiryRequest) {
  return call<ViaInquiryResult>({ method: 'POST', url: '/api/v2/transaction/inquiry', data: payload });
}

export function getTransactionStatus(referenceId: string, dev?: number) {
  return call<ViaTransaction>({
    method: 'GET',
    url: '/api/v2/transaction/status',
    params: { reference_id: referenceId, dev },
  });
}

export function getTransactionHistory(params: ViaHistoryParams) {
  return call<ViaPaged<ViaTransaction>>({ method: 'GET', url: '/api/v2/transaction/history', params });
}
