import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

type ParamsPorDefecto = Request['params'];
type QueryPorDefecto = Request['query'];

interface EsquemasValidacion<B, P, Q> {
  body?: ZodType<B>;
  params?: ZodType<P>;
  query?: ZodType<Q>;
}

/** Valida y **reemplaza** las partes del request por su versión parseada y tipada. */
export const validate =
  <B = unknown, P = ParamsPorDefecto, Q = QueryPorDefecto>(
    schemas: EsquemasValidacion<B, P, Q>,
  ): RequestHandler<P, unknown, B, Q> =>
  (req: Request<P, unknown, B, Q>, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.params) req.params = schemas.params.parse(req.params);
      if (schemas.query) req.query = schemas.query.parse(req.query);
      next();
    } catch (error) {
      next(error);
    }
  };
