import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/config/prisma';
import { hashPassword } from '../src/utils/hash';
import { resetDb } from './helpers/db';
import { PASSWORD_DE_PRUEBA, authHeader, crearUsuario } from './helpers/auth';

describe('POST /api/v1/auth/login', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('devuelve token y usuario sin passwordHash', async () => {
    const user = await crearUsuario('ADMIN', { email: 'admin@larevancha.com' });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD_DE_PRUEBA });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.user.rol).toBe('ADMIN');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('devuelve el mismo 401 para email inexistente, usuario inactivo y password incorrecta', async () => {
    const user = await crearUsuario('OPERADOR', { email: 'operador@larevancha.com' });
    const usuarioInactivo = await prisma.user.create({
      data: {
        nombre: 'Usuario Inactivo',
        email: 'inactivo@larevancha.com',
        passwordHash: await hashPassword(PASSWORD_DE_PRUEBA),
        rol: 'OPERADOR',
        activo: false,
      },
    });

    const passwordMala = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'PasswordEquivocada1!' });
    const emailInexistente = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nadie@larevancha.com', password: PASSWORD_DE_PRUEBA });
    const cuentaInactiva = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: usuarioInactivo.email, password: PASSWORD_DE_PRUEBA });

    expect(passwordMala.status).toBe(401);
    expect(emailInexistente.status).toBe(401);
    expect(cuentaInactiva.status).toBe(401);
    expect(passwordMala.body.error).toBe(emailInexistente.body.error);
    expect(passwordMala.body.error).toBe(cuentaInactiva.body.error);
  });

  it('rechaza un body invalido con 422 y detalle por campo', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'no-es-un-email' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.details)).toBe(true);
  });
});

describe('GET /api/v1/auth/me', () => {
  beforeEach(resetDb);

  it('devuelve el perfil del usuario autenticado', async () => {
    const user = await crearUsuario('CAJERO');

    const res = await request(app).get('/api/v1/auth/me').set(...authHeader(user));

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(user.id);
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  it('rechaza sin token y con token invalido', async () => {
    const sinToken = await request(app).get('/api/v1/auth/me');
    const tokenRoto = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer token.invalido.aca');

    expect(sinToken.status).toBe(401);
    expect(tokenRoto.status).toBe(401);
  });

  it('rechaza un token firmado con nuestro secreto pero con un rol invalido', async () => {
    const tokenConRolInvalido = jwt.sign({ sub: 'cualquier-id', rol: 'SUPERADMIN' }, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN,
    } as jwt.SignOptions);

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tokenConRolInvalido}`);

    expect(res.status).toBe(401);
  });
});
