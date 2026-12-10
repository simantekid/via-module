import os from 'os';
import { randomUUID } from 'crypto';
import { AsyncLocalStorage } from 'async_hooks';
import axios from 'axios';
import { RequestHandler } from 'express';
import { config } from '../config/env';
import { db } from './db';

// Kirim event transaksi ke dashboard monitoring pusat (trx-monitor).
// Event ditulis dulu ke outbox SQLite, lalu dikirim batch di belakang: transaksi gak pernah nunggu monitoring.

export type MonitorEventType = 'irs' | 'vendor' | 'vendor_callback' | 'irs_forward';
export type TrxStatus = 'pending' | 'sukses' | 'gagal';

export interface MonitorEvent {
  id: string;
  ts: string;
  idtrx: string | null;
  type: MonitorEventType;
  summary: string;
  trx_status?: TrxStatus;
  http_status?: number;
  duration_ms?: number;
  payload?: unknown;
}

const MODULE_NAME = 'via';
const FLUSH_INTERVAL_MS = 10_000;
const HEARTBEAT_MS = 5 * 60_000;
const BATCH_SIZE = 200;
const MAX_OUTBOX = 50_000;
const MAX_STRING = 2_000;

const enabled = Boolean(config.monitor.url && config.monitor.key);

db.exec(`
  CREATE TABLE IF NOT EXISTS monitor_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
const insertStmt = db.prepare('INSERT INTO monitor_outbox (event_json) VALUES (?)');
const selectStmt = db.prepare('SELECT id, event_json FROM monitor_outbox ORDER BY id LIMIT ?');
const deleteUpToStmt = db.prepare('DELETE FROM monitor_outbox WHERE id <= ?');
const countStmt = db.prepare('SELECT COUNT(*) AS n FROM monitor_outbox');
const trimStmt = db.prepare(
  'DELETE FROM monitor_outbox WHERE id IN (SELECT id FROM monitor_outbox ORDER BY id LIMIT ?)',
);
const pendingStmt = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'");

// ---------- masking ----------

const DROP_KEYS = new Set(['x-api-key', 'apikey', 'api_key', 'authorization', 'secret', 'signature', 'x-signature', 'pin', 'password']);
const PARTIAL_KEYS = new Set([
  'idpel', 'tujuan', 'customer_number', 'customernumber', 'gameuserid', 'gameusername',
  'sn', 'serial_number', 'serialnumber', 'customer_name', 'name', 'nama', 'voucher_code',
]);

export function maskMiddle(value: string): string {
  const s = String(value);
  if (s.length <= 4) return '****';
  if (s.length <= 8) return `${s[0]}***${s.slice(-1)}`;
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

// msg billpayment: "CEK DANA SUKSES IDPEL:0852...,NAMA:J*** W***,..." / "...,SN:XXXX,..."
function maskMessage(s: string): string {
  return s.replace(/\b(IDPEL|NAMA|SN):([^,@]+)/g, (_m, k: string, v: string) => `${k}:${maskMiddle(v.trim())}`);
}

export function mask(value: unknown, key = ''): unknown {
  const k = key.toLowerCase();
  if (value == null) return value;
  if (Array.isArray(value)) return value.map((v) => mask(v));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [ck, cv] of Object.entries(value as Record<string, unknown>)) {
      if (DROP_KEYS.has(ck.toLowerCase())) continue;
      out[ck] = mask(cv, ck);
    }
    return out;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    if (PARTIAL_KEYS.has(k) && String(value) !== '') return maskMiddle(String(value));
    if (typeof value === 'string') {
      const masked = k === 'msg' || k === 'message' ? maskMessage(value) : value;
      return masked.length > MAX_STRING ? `${masked.slice(0, MAX_STRING)}…(${masked.length})` : masked;
    }
  }
  return value;
}

// ---------- context (idtrx yang lagi diproses) ----------

const context = new AsyncLocalStorage<{ idtrx: string | null }>();

export function currentIdtrx(): string | null {
  return context.getStore()?.idtrx ?? null;
}

// ---------- track ----------

export function track(event: Omit<MonitorEvent, 'id' | 'ts' | 'idtrx'> & { idtrx?: string | null }): void {
  if (!enabled) return;
  try {
    const full: MonitorEvent = {
      id: randomUUID(),
      ts: new Date().toISOString(),
      ...event,
      summary: maskMessage(event.summary),
      idtrx: event.idtrx ?? currentIdtrx(),
      payload: event.payload === undefined ? undefined : mask(event.payload),
    };
    insertStmt.run(JSON.stringify(full));
  } catch (err) {
    console.error('[monitor] gagal simpan event:', err instanceof Error ? err.message : err);
  }
}

function statusFromBillpayment(body: unknown): TrxStatus | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const b = body as Record<string, unknown>;
  if (b.rc === undefined) return undefined;
  if (b.status === 1 || b.rc === '00') return 'sukses';
  if (b.rc === '68') return 'pending';
  return 'gagal';
}

// Catat satu request masuk (IRS -> module / VIA -> module) beserta response-nya, dan set context idtrx.
export function monitorRequest(type: 'irs' | 'vendor_callback'): RequestHandler {
  return (req, res, next) => {
    if (!enabled) return next();

    const source = { ...(req.body && typeof req.body === 'object' ? req.body : {}), ...req.query } as Record<string, unknown>;
    const idtrxRaw = source.idtrx ?? source.reference_id;
    const idtrx = idtrxRaw ? String(idtrxRaw).trim() : null;
    const started = Date.now();
    let responseBody: unknown;

    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      responseBody = body;
      return originalJson(body);
    };

    res.on('finish', () => {
      const jenis = source.jenis ? `jenis=${source.jenis} ` : '';
      const path = req.path === '/' ? req.baseUrl : `${req.baseUrl}${req.path}`;
      const rb = (responseBody ?? {}) as Record<string, unknown>;
      const resultText = rb.rc !== undefined ? `rc=${rb.rc} ${rb.msg ?? ''}` : String(rb.message ?? rb.code ?? '');
      const isTrx = type === 'irs' && (source.jenis === '6' || source.jenis === 6 || path.endsWith('/status'));
      const callbackStatus = String(source.status ?? '').toUpperCase();

      track({
        idtrx,
        type,
        summary:
          type === 'irs'
            ? `${req.method} ${path} ${jenis}produk=${source.produk ?? '-'} -> ${resultText}`.trim()
            : `callback VIA status=${callbackStatus || '-'} trx=${source.transaction_id ?? '-'}`,
        trx_status:
          type === 'irs'
            ? isTrx ? statusFromBillpayment(responseBody) : undefined
            : callbackStatus === 'SUCCESS' ? 'sukses' : callbackStatus === 'FAILED' ? 'gagal' : undefined,
        http_status: res.statusCode,
        duration_ms: Date.now() - started,
        payload: { request: source, response: responseBody },
      });
    });

    context.run({ idtrx }, next);
  };
}

// ---------- pengirim batch ----------

let lastSentAt = 0;
let failures = 0;
let sending = false;

async function flush(): Promise<void> {
  if (sending) return;
  sending = true;
  try {
    const rows = selectStmt.all(BATCH_SIZE) as { id: number; event_json: string }[];
    const heartbeatDue = Date.now() - lastSentAt >= HEARTBEAT_MS;
    if (rows.length === 0 && !heartbeatDue) return;

    const body = {
      module: MODULE_NAME,
      module_version: process.env.npm_package_version ?? 'unknown',
      hostname: os.hostname(),
      pending_orders: (pendingStmt.get() as { n: number }).n,
      // Sisa antrian setelah batch ini terkirim.
      outbox_size: (countStmt.get() as { n: number }).n - rows.length,
      events: rows.map((r) => JSON.parse(r.event_json) as MonitorEvent),
    };

    await axios.post(config.monitor.url, body, {
      timeout: 10_000,
      headers: { Authorization: `Bearer ${config.monitor.key}`, 'Content-Type': 'application/json' },
    });

    if (rows.length) deleteUpToStmt.run(rows[rows.length - 1].id);
    lastSentAt = Date.now();
    if (failures) console.log(`[monitor] koneksi pulih setelah ${failures} kali gagal`);
    failures = 0;
  } catch (err) {
    failures += 1;
    // Log jarang-jarang biar gak banjir kalau pusat lagi down.
    if (failures === 1 || failures % 30 === 0) {
      const status = axios.isAxiosError(err) ? err.response?.status ?? err.code : undefined;
      console.warn(`[monitor] kirim gagal (${failures}x)`, status ?? '', err instanceof Error ? err.message : err);
    }
    const n = (countStmt.get() as { n: number }).n;
    if (n > MAX_OUTBOX) trimStmt.run(n - MAX_OUTBOX);
  } finally {
    sending = false;
  }
}

export function startMonitor(): void {
  if (!enabled) {
    console.log('[monitor] nonaktif (MONITOR_URL / MONITOR_KEY kosong)');
    return;
  }
  console.log('[monitor] aktif ->', config.monitor.url);
  setInterval(() => void flush(), FLUSH_INTERVAL_MS).unref();
  void flush();
}
