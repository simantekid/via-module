# via-module-express

Middleware IRS ↔ VIA API Merchant v2.8. Kontrak ke IRS sama dengan `lapakgaming-module-express` / `MBA-module`.

```bash
cp .env.example .env   # isi VIA_API_KEY dll
npm install
npm run dev            # port 3004
```

## Endpoint untuk IRS

| Method | Path | Param | Keterangan |
|---|---|---|---|
| GET/POST | `/api/order` | `idtrx`, `kode`, `tujuan`, `amount` (opsional) | `kode` = `product_id` VIA (angka), `idtrx` dikirim sebagai `reference_id` |
| GET | `/api/order_status` | `idtrx` (+ `dev=1/2/3` khusus staging) | pending dicek ulang ke VIA, final dijawab dari db |
| GET/POST | `/api/inquiry` | `kode`, `tujuan` | inquiry e-wallet / EBBM, response VIA diteruskan apa adanya |
| GET | `/api/balance` | | saldo deposit |
| GET | `/api/categories` `/api/operators` `/api/products` `/api/history` | sesuai dokumen VIA | pass-through (`/api/products` default `limit=100`) |

Response order:

```json
{ "idtrx": "TRX1", "tujuan": "0812...", "kode": "30971", "vendor_idtrx": "VIA...", "status": "pending|sukses|gagal", "sn": null, "msg": "sedang diproses", "price": 5000 }
```

### Format `tujuan`

- Pulsa / data / e-wallet / EBBM: nomor pelanggan, mis. `081234567890`
- Game: `gameuserid|gamezoneid|gameusername` (zone & username opsional), mis. `595547938|8396`.
  Kalau tanpa separator, produk game dikenali dari kategori (`VIA_GAME_CATEGORIES`).

E-wallet / EBBM (kategori di `VIA_INQUIRY_CATEGORIES`) otomatis di-inquiry dulu sebelum transaksi.

## Callback dari VIA (set URL-nya di profile dashboard VIA)

- Transaksi: `POST /api/callback/transaction`. VIA gak kirim signature, jadi isinya cuma jadi pemicu;
  status asli diambil dari `/transaction/status`, baru disimpan & di-forward ke `IRS_CALLBACK_URL`.
- Status produk: `POST /api/callback/product`, diverifikasi HMAC (`VIA_CALLBACK_SECRET`, `VIA_CLIENT_KEY`).
