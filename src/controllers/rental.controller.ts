import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as rentalService from '../services/rental.service';

export const asignar = asyncHandler(async (req, res) => {
  ok(res, await rentalService.asignar(req.body), 201);
});

export const recargar = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!id) throw AppError.badRequest('Falta el id del alquiler', 'MISSING_ID');
  ok(res, await rentalService.recargar(id, req.body), 201);
});
