import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authenticate } from '../src/middlewares/authenticate';
import { authorize } from '../src/middlewares/authorize';
import { botOrJwt } from '../src/middlewares/botOrJwt';
import { errorHandler } from '../src/middlewares/errorHandler';
import { signToken } from '../src/utils/jwt';

const appDePrueba = (): express.Express => {
  const test = express();
  test.use(express.json());
  test.get('/solo-admin', authenticate, authorize('ADMIN'), (_req, res) => {
    res.json({ success: true, data: { ok: true } });
  });
  test.post('/bot-o-jwt', botOrJwt, (req, res) => {
    res.json({ success: true, data: { isBot: req.isBot === true } });
  });
  test.use(errorHandler);
  return test;
};

describe('authorize', () => {
  it('deja pasar al rol permitido y rechaza al resto con 403', async () => {
    const app = appDePrueba();
    const tokenAdmin = signToken({ sub: '11111111-1111-1111-1111-111111111111', rol: 'ADMIN' });
    const tokenCajero = signToken({ sub: '22222222-2222-2222-2222-222222222222', rol: 'CAJERO' });

    const admin = await request(app).get('/solo-admin').set('Authorization', `Bearer ${tokenAdmin}`);
    const cajero = await request(app).get('/solo-admin').set('Authorization', `Bearer ${tokenCajero}`);

    expect(admin.status).toBe(200);
    expect(cajero.status).toBe(403);
    expect(cajero.body.success).toBe(false);
  });
});

describe('botOrJwt', () => {
  it('acepta la api key del bot y marca el request como bot', async () => {
    const res = await request(appDePrueba())
      .post('/bot-o-jwt')
      .set('x-api-key', process.env.BOT_API_KEY as string)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.isBot).toBe(true);
  });

  it('acepta un JWT valido y no lo marca como bot', async () => {
    const token = signToken({ sub: '33333333-3333-3333-3333-333333333333', rol: 'OPERADOR' });

    const res = await request(appDePrueba())
      .post('/bot-o-jwt')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.isBot).toBe(false);
  });

  it('rechaza sin credenciales y con api key incorrecta', async () => {
    const sinNada = await request(appDePrueba()).post('/bot-o-jwt').send({});
    const keyMala = await request(appDePrueba())
      .post('/bot-o-jwt')
      .set('x-api-key', 'key-que-no-es')
      .send({});

    expect(sinNada.status).toBe(401);
    expect(keyMala.status).toBe(401);
  });
});
