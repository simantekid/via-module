import { db } from '../lib/db';
import { BillpaymentResponse, IrsStatus, OrderRecord } from '../types/via';

const startPendingStmt = db.prepare(`
  INSERT INTO orders (idtrx, vendor_idtrx, kode, tujuan, status, sn, msg, price)
  VALUES (@idtrx, NULL, @kode, @tujuan, 'pending', NULL, 'sedang diproses', NULL)
  ON CONFLICT(idtrx) DO UPDATE SET
    vendor_idtrx = NULL,
    kode = excluded.kode,
    tujuan = excluded.tujuan,
    status = 'pending',
    sn = NULL,
    msg = excluded.msg,
    price = NULL,
    created_at = datetime('now'),
    updated_at = datetime('now')
`);

// Status final gak boleh ketimpa 'pending' (callback bisa nyampe duluan).
const updateStmt = db.prepare(`
  UPDATE orders SET
    vendor_idtrx = COALESCE(@vendor_idtrx, vendor_idtrx),
    sn = CASE WHEN @status = 'pending' AND status <> 'pending' THEN sn ELSE COALESCE(@sn, sn) END,
    msg = CASE WHEN @status = 'pending' AND status <> 'pending' THEN msg ELSE @msg END,
    status = CASE WHEN @status = 'pending' AND status <> 'pending' THEN status ELSE @status END,
    price = COALESCE(@price, price),
    updated_at = datetime('now')
  WHERE idtrx = @idtrx
`);

const findByIdtrxStmt = db.prepare('SELECT * FROM orders WHERE idtrx = ?');

export function startPendingOrder(record: { idtrx: string; kode: string; tujuan: string }) {
  startPendingStmt.run(record);
}

export function updateOrder(record: {
  idtrx: string;
  vendorIdtrx: string | null;
  status: IrsStatus;
  sn: string | null;
  msg: string;
  price: number | null;
}): OrderRecord {
  updateStmt.run({
    idtrx: record.idtrx,
    vendor_idtrx: record.vendorIdtrx,
    status: record.status,
    sn: record.sn,
    msg: record.msg,
    price: record.price,
  });
  return findOrderByIdtrx(record.idtrx)!;
}

export function findOrderByIdtrx(idtrx: string): OrderRecord | undefined {
  return findByIdtrxStmt.get(idtrx) as OrderRecord | undefined;
}

export function orderAgeSec(order: OrderRecord): number {
  const created = Date.parse(order.created_at.replace(' ', 'T') + 'Z');
  return Number.isFinite(created) ? (Date.now() - created) / 1000 : Infinity;
}

const saveInquiryStmt = db.prepare(`
  INSERT INTO inquiries (idtrx, kode, tujuan, inquiry_code, customer_name)
  VALUES (@idtrx, @kode, @tujuan, @inquiry_code, @customer_name)
  ON CONFLICT(idtrx) DO UPDATE SET
    kode = excluded.kode,
    tujuan = excluded.tujuan,
    inquiry_code = excluded.inquiry_code,
    customer_name = excluded.customer_name,
    created_at = datetime('now')
`);
const findInquiryStmt = db.prepare('SELECT customer_name FROM inquiries WHERE idtrx = ? AND kode = ? AND tujuan = ?');

export function saveInquiry(record: { idtrx: string; kode: string; tujuan: string; inquiryCode: string | null; customerName: string | null }) {
  saveInquiryStmt.run({
    idtrx: record.idtrx,
    kode: record.kode,
    tujuan: record.tujuan,
    inquiry_code: record.inquiryCode,
    customer_name: record.customerName,
  });
}

export function hasInquiry(idtrx: string, kode: string, tujuan: string): boolean {
  return Boolean(findInquiryStmt.get(idtrx, kode, tujuan));
}

function inquiryCustomerName(order: OrderRecord): string | null {
  const row = findInquiryStmt.get(order.idtrx, order.kode, order.tujuan) as { customer_name: string | null } | undefined;
  return row?.customer_name || null;
}

export function customerNameOf(additionalData: unknown): string {
  const extra = (additionalData ?? {}) as Record<string, unknown>;
  const nama = extra.customer_name ?? extra.name;
  return nama == null ? '' : String(nama).trim();
}

// rc ala rajabiller: 00 sukses, 68 pending, gagal = kode error VIA (99 kalau gak ada).
function billpaymentRc(order: OrderRecord): string {
  if (order.status === 'sukses') return '00';
  if (order.status === 'pending') return '68';
  return order.msg?.match(/\b(\d{4})\b/)?.[1] ?? '99';
}

export function toBillpaymentResponse(order: OrderRecord, productName?: string, balance: number | null = null): BillpaymentResponse {
  const name = productName || order.kode;
  const nama = inquiryCustomerName(order);
  const namaPart = nama ? `,NAMA:${nama}` : '';
  let msg = order.msg;
  if (order.status === 'sukses') {
    msg = `BAYAR ${name} SUKSES IDPEL:${order.tujuan}${namaPart},SN:${order.sn ?? '-'},HARGA:${order.price ?? 0}`;
  } else if (order.status === 'pending') {
    msg = 'SEDANG DIPROSES';
  }
  return {
    success: order.status === 'sukses',
    rc: billpaymentRc(order),
    kode: order.kode,
    tujuan: order.tujuan,
    reffid: order.vendor_idtrx ?? order.idtrx,
    harga: order.price ?? 0,
    idtrx: order.idtrx,
    sn: order.sn,
    status: order.status === 'sukses' ? 1 : 0,
    msg,
    nama,
    balance,
  };
}
