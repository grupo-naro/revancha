import { Router } from 'express';
import * as posController from '../controllers/pos.controller';
import { cierreCajaSchema, ventaSchema } from '../dtos/pos.dto';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';

export const posRouter: Router = Router();

posRouter.use(authenticate);

// Los tres roles existentes pueden operar la caja del buffet. Se declara
// explicito (en vez de dejar que `authenticate` sola alcance porque hoy
// coincide con "todos los roles") para que un rol agregado a futuro no
// herede acceso a la caja en silencio. El cierre de caja (Task 8) usa un
// gate mas angosto (ADMIN/CAJERO, sin OPERADOR) a nivel de esa ruta puntual.
posRouter.get('/products', authorize('ADMIN', 'OPERADOR', 'CAJERO'), posController.listarProductos);
posRouter.post(
  '/sales',
  authorize('ADMIN', 'OPERADOR', 'CAJERO'),
  validate({ body: ventaSchema }),
  posController.registrarVenta,
);
posRouter.post(
  '/cash-close',
  authorize('ADMIN', 'CAJERO'),
  validate({ body: cierreCajaSchema }),
  posController.cerrarCaja,
);
