import type { RolUsuario } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

export const authorize =
  (...roles: RolUsuario[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) {
      next(AppError.unauthorized('Falta autenticacion', 'MISSING_AUTH'));
      return;
    }
    if (!roles.includes(req.user.rol)) {
      next(AppError.forbidden(`El rol ${req.user.rol} no puede realizar esta operacion`));
      return;
    }
    next();
  };
