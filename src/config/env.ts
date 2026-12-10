import dotenv from 'dotenv';

dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] || fallback;
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function list(name: string, fallback: string): string[] {
  return (process.env[name] ?? fallback)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function num(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && process.env[name] !== '' ? value : fallback;
}

export const config = {
  port: num('PORT', 3004),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  via: {
    baseUrl: required('VIA_BASE_URL', 'https://stg-be.viatelecom.id'),
    apiKey: required('VIA_API_KEY'),
    timeoutMs: num('VIA_TIMEOUT_MS', 60000),
    callbackSecret: process.env.VIA_CALLBACK_SECRET ?? '',
    clientKey: process.env.VIA_CLIENT_KEY ?? '',
    callbackMaxSkewSec: num('VIA_CALLBACK_MAX_SKEW_SEC', 300),
    inquiryCategories: list('VIA_INQUIRY_CATEGORIES', 'E-Wallet,EBBM'),
    gameCategories: list('VIA_GAME_CATEGORIES', 'Direct Topup,Game'),
    productCacheTtlSec: num('VIA_PRODUCT_CACHE_TTL_SEC', 600),
    notFoundGraceSec: num('VIA_NOT_FOUND_GRACE_SEC', 300),
  },
  gameTujuanSeparator: process.env.GAME_TUJUAN_SEPARATOR || '|',
  irsCallbackUrl: process.env.IRS_CALLBACK_URL ?? '',
  // Dashboard monitoring pusat. Kosong = monitoring mati.
  monitor: {
    url: process.env.MONITOR_URL ?? '',
    key: process.env.MONITOR_KEY ?? '',
  },
};
