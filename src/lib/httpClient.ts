import axios from 'axios';
import { config } from '../config/env';

// Error VIA dibaca dari body.code, bukan HTTP status.
export const viaClient = axios.create({
  baseURL: config.via.baseUrl,
  timeout: config.via.timeoutMs,
  validateStatus: () => true,
  headers: {
    'x-api-key': config.via.apiKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});
