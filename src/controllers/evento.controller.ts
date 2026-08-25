import type { Request } from 'express';
import type { DisponibilidadQuery, ListarEventosQuery } from '../dtos/evento.dto';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as eventoService from '../services/evento.service';

/**
 * `asyncHandler` tiene una firma fija y no genérica (no la modificamos: está en la
 * lista de "ya construido, no tocar"), así que el callback que le pasamos siempre
 * recibe el `Request` por defecto de Express, con `query: ParsedQs`. `validate` ya
 * reemplazó `req.query` en runtime por el objeto que devolvió el schema de Zod
 * (con la forma exacta del DTO), pero TypeScript no puede ver ese reemplazo a
 * través de la firma fija de `asyncHandler` — y `ParsedQs` nunca es asignable a un
 * DTO con propiedades literales obligatorias (le faltan en su tipo). Este es el
 * único cast del módulo: confinado a esta función, y seguro porque `validate` ya
 * garantizó la forma en runtime antes de que el controller se ejecute.
 */
const queryValidada = <T>(req: Request): T => req.query as unknown as T;

export const disponibilidad = asyncHandler(async (req, res) => {
  ok(res, await eventoService.disponibilidad(queryValidada<DisponibilidadQuery>(req)));
});

export const crear = asyncHandler(async (req, res) => {
  const origen = req.isBot === true ? 'BOT' : 'PANEL';
  ok(res, await eventoService.crear(req.body, origen), 201);
});

export const listar = asyncHandler(async (req, res) => {
  ok(res, await eventoService.listar(queryValidada<ListarEventosQuery>(req)));
});

export const cambiarEstado = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!id) throw AppError.badRequest('Falta el id del evento', 'MISSING_ID');
  ok(res, await eventoService.cambiarEstado(id, req.body));
});
