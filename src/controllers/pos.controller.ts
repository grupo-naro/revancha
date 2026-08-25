import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as posService from '../services/pos.service';
import * as cajaService from '../services/caja.service';

export const listarProductos = asyncHandler(async (_req, res) => {
  ok(res, await posService.listarProductos());
});

export const registrarVenta = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  ok(res, await posService.registrarVenta(req.user.id, req.body), 201);
});

export const cerrarCaja = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  ok(res, await cajaService.cerrarCaja(req.user.id, req.body), 201);
});
