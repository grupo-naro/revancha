import { Router } from 'express';
import * as eventoController from '../controllers/evento.controller';
import { uuidParamSchema } from '../dtos/common.dto';
import {
  cambiarEstadoSchema,
  crearEventoSchema,
  disponibilidadQuerySchema,
  listarEventosQuerySchema,
} from '../dtos/evento.dto';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { botOrJwt } from '../middlewares/botOrJwt';
import { validate } from '../middlewares/validate';

export const eventoRouter: Router = Router();

// Publico: lo consulta el bot antes de ofrecer un horario.
eventoRouter.get(
  '/availability',
  validate({ query: disponibilidadQuerySchema }),
  eventoController.disponibilidad,
);

// Panel (JWT) o bot (api key). El origen decide que campos se respetan.
eventoRouter.post(
  '/',
  botOrJwt,
  (req, _res, next) => {
    if (req.isBot === true) {
      next();
      return;
    }
    authorize('ADMIN', 'OPERADOR')(req, _res, next);
  },
  validate({ body: crearEventoSchema }),
  eventoController.crear,
);

// Registrado en llamadas separadas (en vez de un solo array de handlers): el DTO de
// listado tiene page/limit numericos (z.coerce.number()), y ese tipo no es asignable
// a ParsedQs. Express exige que todo el array de handlers de una misma llamada a
// `.get()` comparta una unica instanciacion de ReqQuery, así que mezclar `validate`
// (tipado con el DTO) y el controller (tipado por defecto via asyncHandler) en un
// mismo array no compila. Registrar el mismo path+metodo varias veces es un patron
// valido de Express: cada capa corre en orden y llama a `next()` igual que si
// estuvieran en un solo array, pero cada llamada se tipa de forma independiente.
eventoRouter.get('/', authenticate, authorize('ADMIN', 'OPERADOR'));
eventoRouter.get('/', validate({ query: listarEventosQuerySchema }));
eventoRouter.get('/', eventoController.listar);

eventoRouter.patch(
  '/:id/status',
  authenticate,
  authorize('ADMIN', 'OPERADOR'),
  validate({ params: uuidParamSchema, body: cambiarEstadoSchema }),
  eventoController.cambiarEstado,
);
