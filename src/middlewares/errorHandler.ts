import { ErrorRequestHandler } from 'express';
import axios from 'axios';
import { ViaUnexpectedResponseError } from '../services/via.service';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ViaUnexpectedResponseError) {
    console.error('[VIA error]', err.path, `HTTP ${err.httpStatus}`, typeof err.body === 'string' ? err.body.slice(0, 500) : JSON.stringify(err.body));
    res.status(502).json({ code: 'SYSTEM_ERROR', data: null, message: err.message });
    return;
  }

  if (axios.isAxiosError(err)) {
    console.error('[VIA error]', err.config?.method?.toUpperCase(), err.config?.url, '->', `${err.code ?? 'NO_RESPONSE'}: ${err.message}`);
    res.status(502).json({ code: 'SYSTEM_ERROR', data: null, message: 'VIA API unreachable' });
    return;
  }

  console.error('[request error]', req.method, req.originalUrl, 'from', req.ip, 'content-length:', req.headers['content-length'] ?? '-');
  console.error(err);
  const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  res.status(status).json({
    code: 'SYSTEM_ERROR',
    data: null,
    message: err instanceof Error ? err.message : 'Unknown error',
  });
};
