import { config } from '../config/env';
import * as viaService from './via.service';
import { ViaProduct } from '../types/via';

// /products gak bisa filter per product_id -> ditarik semua & di-cache buat cek kategori.
const PAGE_LIMIT = 100;
const MAX_PAGES = 500;

let cache: Map<number, ViaProduct> | null = null;
let loadedAt = 0;
let inflight: Promise<Map<number, ViaProduct>> | null = null;

async function loadAll(): Promise<Map<number, ViaProduct>> {
  const map = new Map<number, ViaProduct>();
  let page = 1;
  let totalPages = 1;

  do {
    const res = await viaService.getProducts({ page, limit: PAGE_LIMIT });
    if (res.code !== 200 || !res.data) {
      throw new Error(`VIA /products page ${page} gagal: ${res.code} ${res.message}`);
    }
    for (const p of res.data.rows ?? []) map.set(Number(p.product_id), p);
    totalPages = res.data.pagination?.total_pages ?? 1;
    page += 1;
  } while (page <= totalPages && page <= MAX_PAGES);

  console.log(`[catalog] ${map.size} produk dimuat (${totalPages} halaman)`);
  return map;
}

async function getCatalog(): Promise<Map<number, ViaProduct>> {
  const fresh = cache && Date.now() - loadedAt < config.via.productCacheTtlSec * 1000;
  if (fresh) return cache!;

  if (!inflight) {
    inflight = loadAll()
      .then((map) => {
        cache = map;
        loadedAt = Date.now();
        return map;
      })
      .finally(() => {
        inflight = null;
      });
  }

  try {
    return await inflight;
  } catch (err) {
    if (cache) {
      console.warn('[catalog] refresh gagal, pakai cache lama:', err instanceof Error ? err.message : err);
      return cache;
    }
    throw err;
  }
}

export function invalidateCatalog() {
  loadedAt = 0;
}

export async function findProduct(productId: number): Promise<ViaProduct | undefined> {
  try {
    return (await getCatalog()).get(productId);
  } catch (err) {
    console.error('[catalog] gagal muat katalog VIA:', err instanceof Error ? err.message : err);
    return undefined;
  }
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const inquirySet = new Set(config.via.inquiryCategories.map(normalize));
const gameSet = new Set(config.via.gameCategories.map(normalize));

export type ProductKind = 'inquiry' | 'game' | 'regular';

export function classifyProduct(product: ViaProduct | undefined): ProductKind {
  if (!product?.category) return 'regular';
  const cat = normalize(product.category);
  if (inquirySet.has(cat)) return 'inquiry';
  if (gameSet.has(cat)) return 'game';
  return 'regular';
}
