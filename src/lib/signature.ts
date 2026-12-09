import crypto from 'crypto';
import { config } from '../config/env';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export type SignatureCheck = { ok: true } | { ok: false; reason: string };

// HMAC_SHA256(secret, timestamp + "." + raw_body). Encoding gak disebut dokumen -> terima hex/base64.
export function verifyProductCallbackSignature(params: {
  rawBody: Buffer | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
  clientKey: string | undefined;
}): SignatureCheck {
  const secret = config.via.callbackSecret;
  if (!secret) return { ok: false, reason: 'VIA_CALLBACK_SECRET belum di-set' };
  if (!params.rawBody) return { ok: false, reason: 'raw body kosong' };
  if (!params.timestamp || !params.signature) return { ok: false, reason: 'X-Timestamp / X-Signature kosong' };

  if (config.via.clientKey && params.clientKey !== config.via.clientKey) {
    return { ok: false, reason: 'X-Client-Key gak cocok' };
  }

  const ts = Number(params.timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: 'X-Timestamp bukan UNIX timestamp' };
  const skew = Math.abs(Date.now() / 1000 - ts);
  if (skew > config.via.callbackMaxSkewSec) return { ok: false, reason: `X-Timestamp kelewat jauh (${Math.round(skew)}s)` };

  const hmac = () => crypto.createHmac('sha256', secret).update(`${params.timestamp}.`).update(params.rawBody!);
  const given = params.signature.trim();
  if (safeEqual(given.toLowerCase(), hmac().digest('hex')) || safeEqual(given, hmac().digest('base64'))) {
    return { ok: true };
  }
  return { ok: false, reason: 'signature gak cocok' };
}
