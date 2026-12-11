export type IrsStatus = 'pending' | 'sukses' | 'gagal';

// Sama persis dengan PdamInquiryResponse di rajabiller-module.
export interface BillpaymentResponse {
  success: boolean;
  rc: string;
  kode: string;
  tujuan: string;
  reffid: string;
  harga: number;
  idtrx: string;
  sn: string | null;
  status: number;
  msg: string;
  // Nama pelanggan hasil inquiry (produk inquiry). null = gak ada.
  nama: string | null;
  // Saldo deposit VIA setelah request (/api/v2/wallets). null = gagal ambil.
  balance: number | null;
}

export interface IrsOrderRequest {
  idtrx: string;
  tujuan: string;
  kode: string;
  amount?: number;
}

export interface OrderRecord {
  idtrx: string;
  vendor_idtrx: string | null;
  kode: string;
  tujuan: string;
  status: IrsStatus;
  sn: string | null;
  msg: string;
  price: number | null;
  created_at: string;
  updated_at: string;
}

export interface ViaResponse<T> {
  code: number;
  message: string;
  data?: T | null;
  errors?: ViaErrors | Record<string, never> | null;
}

export interface ViaErrors {
  code?: number;
  message?: string;
}

export interface ViaPagination {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface ViaPaged<T> {
  pagination: ViaPagination;
  rows: T[];
}

export interface ViaWallet {
  user_id: number;
  name: string;
  description: string;
  amount: number;
}

export interface ViaCategory {
  code: string;
  name: string;
  image: string;
  icon: string;
}

export interface ViaOperator {
  name: string;
  category: string;
  code: string;
  description: string;
  image: string;
  status: boolean;
  created_at: string;
  updated_at: string;
  inputs: { name: string; type: string; title: string }[];
}

export interface ViaProduct {
  product_id: number;
  vendor: string;
  product_name: string;
  product_code: string;
  group_name: string;
  group_code: string;
  category: string;
  image: string;
  currency: string;
  sales_price: number;
  promo_price: number | null;
}

export type ViaTrxStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export interface ViaGameInputs {
  gameuserid: string;
  gamezoneid?: string;
  gameusername?: string;
}

export interface ViaTransactionRequest {
  product_id: number;
  reference_id: string;
  customer_number?: string;
  amount?: number;
  additional_params?: { inputs?: ViaGameInputs } | Record<string, unknown>;
}

export interface ViaTransaction {
  product_id?: number;
  product_code?: string;
  product_name?: string;
  transaction_id: string;
  reference_id: string;
  amount: number;
  serial_number?: string;
  status: ViaTrxStatus;
  transaction_date?: string;
  customer_number?: string;
  callback_url?: string;
  additional_params?: unknown;
  additional_data?: unknown;
  errors?: ViaErrors | Record<string, never> | null;
  remarks?: { code: number; message: string } | null;
}

export interface ViaInquiryRequest {
  product_id: number;
  customer_number: string;
}

export interface ViaInquiryResult {
  product_id: number;
  product_code?: string;
  product_name: string;
  customer_number?: string;
  inquiry_code?: string;
  additional_data?: Record<string, unknown>;
}

export interface ViaHistoryParams {
  page?: number;
  limit?: number;
  transaction_id?: string;
  customer_number?: string;
  status?: string;
}

export interface ViaTransactionCallback {
  transaction_id: string;
  reference_id: string;
  customer_number: string;
  amount: number;
  status: ViaTrxStatus;
  product_id?: number;
  additional_data?: unknown;
  serial_number: string;
  callback_url: string;
  errors?: ViaErrors | null;
}

export interface ViaProductStatusCallback {
  data: {
    product_id: number | string;
    product_code?: string;
    status: string;
    is_active: boolean;
    timestamp: string;
  };
}
