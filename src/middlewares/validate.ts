import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

interface EsquemasValidacion {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/** Valida y **reemplaza** las partes del request por su versión parseada y tipada. */
export const validate =
  (schemas: EsquemasValidacion): RequestHandler =>
  (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.params) req.params = schemas.params.parse(req.params) as Request['params'];
      if (schemas.query) req.query = schemas.query.parse(req.query) as Request['query'];
      next();
    } catch (error) {
      next(error);
    }
  };
