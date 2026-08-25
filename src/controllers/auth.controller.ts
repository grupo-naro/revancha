import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as authService from '../services/auth.service';

export const login = asyncHandler(async (req, res) => {
  const resultado = await authService.login(req.body);
  ok(res, resultado);
});

export const me = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  const usuario = await authService.perfil(req.user.id);
  ok(res, usuario);
});
