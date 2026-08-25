import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

interface CuerpoError {
  success: false;
  error: string;
  details?: unknown;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    const cuerpo: CuerpoError = { success: false, error: 'Datos de entrada invalidos', details };
    res.status(422).json(cuerpo);
    return;
  }

  if (err instanceof AppError) {
    const cuerpo: CuerpoError = { success: false, error: err.message };
    if (err.details !== undefined) cuerpo.details = err.details;
    res.status(err.statusCode).json(cuerpo);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        success: false,
        error: 'Ya existe un registro con esos datos unicos',
        details: err.meta,
      } satisfies CuerpoError);
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ success: false, error: 'Registro inexistente' } satisfies CuerpoError);
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        success: false,
        error: 'La operacion viola una relacion existente',
      } satisfies CuerpoError);
      return;
    }
    if (err.code === 'P2034') {
      res.status(409).json({
        success: false,
        error: 'La operacion choco con otra operacion concurrente, reintentala',
      } satisfies CuerpoError);
      return;
    }
  }

  console.error('[error-no-controlado]', err);

  res.status(500).json({
    success: false,
    error: 'Error interno del servidor',
    ...(env.NODE_ENV === 'development' && err instanceof Error ? { details: err.message } : {}),
  } satisfies CuerpoError);
};
