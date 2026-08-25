import { Router } from 'express';
import * as rentalController from '../controllers/rental.controller';
import { uuidParamSchema } from '../dtos/common.dto';
import { asignarSchema, recargaSchema } from '../dtos/rental.dto';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';

export const rentalRouter: Router = Router();

rentalRouter.use(authenticate, authorize('ADMIN', 'OPERADOR'));

rentalRouter.post('/assign', validate({ body: asignarSchema }), rentalController.asignar);
rentalRouter.post(
  '/:id/recharge',
  validate({ params: uuidParamSchema, body: recargaSchema }),
  rentalController.recargar,
);
