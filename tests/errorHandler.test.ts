import { Prisma } from '@prisma/client';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../src/middlewares/errorHandler';

const appDePrueba = (errorALanzar: unknown): express.Express => {
  const test = express();
  test.use(express.json());
  test.get('/explota', (_req, _res) => {
    throw errorALanzar;
  });
  test.use(errorHandler);
  return test;
};

describe('errorHandler - Prisma P2034 (conflicto de escritura serializable)', () => {
  it('responde 409 con un mensaje reintentable en vez de 500', async () => {
    const error = new Prisma.PrismaClientKnownRequestError(
      'Transaction failed due to a write conflict or a deadlock. Please retry your transaction',
      { code: 'P2034', clientVersion: '6.3.1' },
    );

    const res = await request(appDePrueba(error)).get('/explota');

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(typeof res.body.error).toBe('string');
    expect(res.body.error.length).toBeGreaterThan(0);
  });
});
