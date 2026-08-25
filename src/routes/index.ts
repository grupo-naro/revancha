import { Router } from 'express';
import { ok } from '../utils/response';
import { authRouter } from './auth.routes';
import { eventoRouter } from './evento.routes';
import { posRouter } from './pos.routes';
import { rentalRouter } from './rental.routes';

export const apiRouter: Router = Router();

apiRouter.get('/health', (_req, res) => {
  ok(res, { status: 'ok' });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/events', eventoRouter);
apiRouter.use('/rentals', rentalRouter);
apiRouter.use('/pos', posRouter);
