import { RequestHandler } from 'express';
import * as viaService from '../services/via.service';

function optNum(v: unknown): number | undefined {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function optStr(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

export const getCategories: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await viaService.getCategories());
  } catch (err) {
    next(err);
  }
};

export const getOperators: RequestHandler = async (req, res, next) => {
  try {
    res.json(await viaService.getOperators({ page: optNum(req.query.page), limit: optNum(req.query.limit) }));
  } catch (err) {
    next(err);
  }
};

// Default limit VIA = 1.
export const getProducts: RequestHandler = async (req, res, next) => {
  try {
    res.json(
      await viaService.getProducts({
        operator: optStr(req.query.operator),
        category: optStr(req.query.category),
        sort_by: optStr(req.query.sort_by),
        page: optNum(req.query.page),
        limit: optNum(req.query.limit) ?? 100,
      }),
    );
  } catch (err) {
    next(err);
  }
};

export const getHistory: RequestHandler = async (req, res, next) => {
  try {
    res.json(
      await viaService.getTransactionHistory({
        page: optNum(req.query.page),
        limit: optNum(req.query.limit),
        transaction_id: optStr(req.query.transaction_id),
        customer_number: optStr(req.query.customer_number),
        status: optStr(req.query.status),
      }),
    );
  } catch (err) {
    next(err);
  }
};
