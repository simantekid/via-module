import { IrsStatus, ViaErrors, ViaTransaction, ViaTrxStatus } from '../types/via';

export const VIA_ERROR_MESSAGES: Record<number, string> = {
  1000: 'Invalid number',
  1001: 'Product close temporary',
  1002: 'Insufficient balance',
  1003: 'Transaction limit error',
  1004: 'Number blocked',
  1005: 'Invalid amount',
  2000: 'Missing api key',
  2001: 'Missing mandatory params',
  2003: 'Invalid api key', // gak ada di dokumen v2.8, tapi dibalas VIA (HTTP 401)
  2007: 'Invalid inquiry',
  2013: 'Inquiry is expired, please inquiry again',
  3000: 'Transaction not found',
  3003: 'Duplicate transaction error',
  5000: 'Internal biller error',
  5001: 'Biller system maintenance',
  5002: 'Transaction rejected, invalid customer number',
  5003: 'Invalid biller product',
  5004: 'Unknown error',
};

// Pasti ditolak VIA. Kode lain (3003, 5000, 5004, dll) dicek dulu ke /transaction/status.
const DEFINITE_REJECT_CODES = new Set([1000, 1001, 1002, 1003, 1004, 1005, 2000, 2001, 2003, 2007, 2013, 5001, 5002, 5003]);

export const VIA_CODE_SUCCESS = 200;
export const VIA_CODE_NOT_FOUND = 3000;
export const VIA_CODE_DUPLICATE = 3003;

export function isDefiniteReject(code: number): boolean {
  return DEFINITE_REJECT_CODES.has(code);
}

export function viaErrorText(code: number, message?: string): string {
  return `gagal: ${code} ${message || VIA_ERROR_MESSAGES[code] || 'unknown error'}`.trim();
}

const STATUS_MAP: Record<ViaTrxStatus, IrsStatus> = {
  PENDING: 'pending',
  SUCCESS: 'sukses',
  FAILED: 'gagal',
};

function errorsMessage(errors: ViaErrors | Record<string, never> | null | undefined): string | undefined {
  if (!errors || typeof errors !== 'object') return undefined;
  const e = errors as ViaErrors;
  if (!e.message) return undefined;
  return e.code ? `${e.code} ${e.message}` : e.message;
}

export function mapViaTransaction(trx: ViaTransaction): {
  vendorIdtrx: string | null;
  status: IrsStatus;
  sn: string | null;
  msg: string;
  price: number | null;
} {
  const raw = String(trx.status ?? '').toUpperCase() as ViaTrxStatus;
  const status = STATUS_MAP[raw] ?? 'pending';

  let msg: string;
  if (status === 'sukses') msg = 'sukses';
  else if (status === 'gagal') msg = `gagal: ${errorsMessage(trx.errors) || trx.remarks?.message || 'transaksi gagal'}`;
  else msg = 'sedang diproses';

  return {
    vendorIdtrx: trx.transaction_id || null,
    status,
    sn: trx.serial_number ? String(trx.serial_number) : null,
    msg,
    price: typeof trx.amount === 'number' ? trx.amount : trx.amount != null ? Number(trx.amount) || null : null,
  };
}
