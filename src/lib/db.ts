import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync(path.join(process.cwd(), 'orders.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    idtrx TEXT PRIMARY KEY,
    vendor_idtrx TEXT,
    kode TEXT NOT NULL,
    tujuan TEXT NOT NULL,
    status TEXT NOT NULL,
    sn TEXT,
    msg TEXT,
    price REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS inquiries (
    idtrx TEXT PRIMARY KEY,
    kode TEXT NOT NULL,
    tujuan TEXT NOT NULL,
    inquiry_code TEXT,
    customer_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

