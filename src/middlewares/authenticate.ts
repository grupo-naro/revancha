import type { RolUsuario } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';
import { verifyToken } from '../utils/jwt';

export interface UsuarioAutenticado {
  id: string;
  rol: RolUsuario;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UsuarioAutenticado;
      isBot?: boolean;
    }
  }
}

export const extraerToken = (header: string | undefined): string | null => {
  if (!header) return null;
  const [esquema, token] = header.split(' ');
  if (esquema !== 'Bearer' || !token) return null;
  return token;
};

export const authenticate: RequestHandler = (req, _res, next) => {
  const token = extraerToken(req.headers.authorization);
  if (!token) {
    next(AppError.unauthorized('Falta el token de autenticacion', 'MISSING_TOKEN'));
    return;
  }
  const payload = verifyToken(token);
  req.user = { id: payload.sub, rol: payload.rol };
  next();
};
