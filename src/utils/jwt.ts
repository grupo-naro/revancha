import type { RolUsuario } from '@prisma/client';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from './AppError';

export interface TokenPayload {
  sub: string;
  rol: RolUsuario;
}

export const signToken = (payload: TokenPayload): string =>
  jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as SignOptions);

export const verifyToken = (token: string): TokenPayload => {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || !('rol' in decoded)) {
      throw AppError.unauthorized('Token invalido', 'INVALID_TOKEN');
    }
    return { sub: decoded.sub, rol: decoded.rol as RolUsuario };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthorized('Token invalido o expirado', 'INVALID_TOKEN');
  }
};
