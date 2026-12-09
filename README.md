# via-module-express

Middleware IRS ↔ VIA API Merchant v2.8. Kontrak ke IRS sama dengan `lapakgaming-module-express` / `MBA-module`.

```bash
cp .env.example .env   # isi VIA_API_KEY dll
npm install
npm run dev            # port 3004
```

## Endpoint untuk IRS

Kontrak sama dengan `rajabiller-module`:

```
GET|POST /api/billpayment?jenis=5&produk=<product_id>&idpel=<nomor>&idtrx=<id IRS>   # inquiry
GET|POST /api/billpayment?jenis=6&produk=<product_id>&idpel=<nomor>&idtrx=<id IRS>   # bayar
GET      /api/billpayment/status?idtrx=<id IRS>                                         # cek status (+ dev=1/2/3 khusus staging)
```

- `produk` = `product_id` VIA (angka), `idtrx` dikirim ke VIA sebagai `reference_id`.
- Produk inquiry (e-wallet/EBBM): `jenis=5` lalu `jenis=6` dengan `idtrx` yang sama. Saat bayar modul inquiry ulang otomatis.
- Produk langsung bayar (pulsa/data/game): cukup `jenis=6`.
- Game: `idpel` = `gameuserid|gamezoneid|gameusername` (zone & username opsional), mis. `595547938|8396`.

Response:

```json
{ "success": true, "rc": "00", "kode": "364", "tujuan": "085213677200", "reffid": "VIA...", "harga": 20500,
  "idtrx": "trx001", "sn": "SN...", "status": 1, "msg": "BAYAR DANA 20.000 SUKSES IDPEL:085213677200,SN:...,HARGA:20500",
  "balance": 79500 }
```

`rc`: `00` sukses, `68` pending, selain itu kode error VIA (`99` kalau gak ada). `status`: 1 sukses, 0 pending/gagal.
`reffid`: `inquiry_code` (jenis 5) atau `transaction_id` VIA (jenis 6).
`balance`: saldo deposit VIA saat response dibuat (`/api/v2/wallets`), `null` kalau gagal diambil.

Endpoint lain (pass-through VIA): `/api/balance`, `/api/categories`, `/api/operators`, `/api/products`, `/api/history`.

## Callback dari VIA (set URL-nya di profile dashboard VIA)

- Transaksi: `POST /api/callback/transaction`. VIA gak kirim signature, jadi isinya cuma jadi pemicu;
  status asli diambil dari `/transaction/status`, baru disimpan & di-forward ke `IRS_CALLBACK_URL` (format billpayment).
- Status produk: `POST /api/callback/product`, diverifikasi HMAC (`VIA_CALLBACK_SECRET`, `VIA_CLIENT_KEY`).
