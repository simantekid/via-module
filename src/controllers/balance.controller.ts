import { RequestHandler } from 'express';
import * as viaService from '../services/via.service';

export const getBalance: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await viaService.getBalance());
  } catch (err) {
    next(err);
  }
};
