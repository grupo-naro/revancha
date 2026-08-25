import { Router } from 'express';
import { ok } from '../utils/response';
import { authRouter } from './auth.routes';

export const apiRouter: Router = Router();

apiRouter.get('/health', (_req, res) => {
  ok(res, { status: 'ok' });
});

apiRouter.use('/auth', authRouter);
