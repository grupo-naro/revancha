import type { RolUsuario } from '@prisma/client';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from './AppError';

export interface TokenPayload {
  sub: string;
  rol: RolUsuario;
}

// Lista explicita de los valores validos de RolUsuario, para que verifyToken
// pueda validar el payload decodificado en vez de confiar en un cast.
const ROLES_USUARIO = ['ADMIN', 'OPERADOR', 'CAJERO'] as const satisfies readonly RolUsuario[];

const tokenPayloadSchema = z.object({
  sub: z.string(),
  rol: z.enum(ROLES_USUARIO),
});

export const signToken = (payload: TokenPayload): string =>
  jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as SignOptions);

export const verifyToken = (token: string): TokenPayload => {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    return tokenPayloadSchema.parse(decoded);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthorized('Token invalido o expirado', 'INVALID_TOKEN');
  }
};
