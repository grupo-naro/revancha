import { Router } from 'express';
import * as posController from '../controllers/pos.controller';
import { ventaSchema } from '../dtos/pos.dto';
import { authenticate } from '../middlewares/authenticate';
import { validate } from '../middlewares/validate';

export const posRouter: Router = Router();

posRouter.use(authenticate);

posRouter.get('/products', posController.listarProductos);
posRouter.post('/sales', validate({ body: ventaSchema }), posController.registrarVenta);
