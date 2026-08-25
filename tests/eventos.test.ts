import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const INICIO = '2026-09-10T18:00:00.000Z';
const FIN = '2026-09-10T20:00:00.000Z';

const crearEvento = async (estado: 'LEAD' | 'RESERVA_CONFIRMADA') => {
  const cliente = await prisma.cliente.create({
    data: { nombre: 'Cliente Test', telefono: `+54935100${Math.floor(Math.random() * 100000)}` },
  });
  return prisma.evento.create({
    data: {
      clienteId: cliente.id,
      sector: 'FUTBOL',
      fechaInicio: new Date(INICIO),
      fechaFin: new Date(FIN),
      cantPersonas: 10,
      montoTotal: new Prisma.Decimal('30000.00'),
      montoSenia: new Prisma.Decimal('10000.00'),
      estado,
    },
  });
};

describe('GET /api/v1/events/availability', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('es publico y marca ocupado cuando hay una reserva confirmada solapada', async () => {
    await crearEvento('RESERVA_CONFIRMADA');

    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'FUTBOL', fechaInicio: '2026-09-10T19:00:00.000Z', fechaFin: '2026-09-10T21:00:00.000Z' });

    expect(res.status).toBe(200);
    expect(res.body.data.disponible).toBe(false);
    expect(res.body.data.conflictos).toHaveLength(1);
  });

  it('no bloquea el sector por un LEAD solapado', async () => {
    await crearEvento('LEAD');

    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'FUTBOL', fechaInicio: INICIO, fechaFin: FIN });

    expect(res.body.data.disponible).toBe(true);
  });

  it('marca disponible otro sector en el mismo horario', async () => {
    await crearEvento('RESERVA_CONFIRMADA');

    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'ZONA_GAMER', fechaInicio: INICIO, fechaFin: FIN });

    expect(res.body.data.disponible).toBe(true);
  });

  it('rechaza un rango invertido con 422', async () => {
    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'FUTBOL', fechaInicio: FIN, fechaFin: INICIO });

    expect(res.status).toBe(422);
  });
});

describe('POST /api/v1/events', () => {
  beforeEach(resetDb);

  it('el bot crea un lead con la api key y queda marcado como BOT', async () => {
    const res = await request(app)
      .post('/api/v1/events')
      .set('x-api-key', process.env.BOT_API_KEY as string)
      .send({
        cliente: { nombre: 'Juan Bot', telefono: '+5493511111111' },
        sector: 'PAINTBALL_HIDROGEL',
        fechaInicio: INICIO,
        fechaFin: FIN,
        cantPersonas: 8,
        estado: 'RESERVA_CONFIRMADA',
        montoTotal: '99999.00',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.origen).toBe('BOT');
    // El bot no confirma reservas ni fija montos, sin importar lo que mande.
    expect(res.body.data.estado).toBe('LEAD');
    expect(res.body.data.montoTotal).toBe('0.00');
  });

  it('reutiliza el cliente existente al repetir el telefono', async () => {
    const payload = {
      cliente: { nombre: 'Repetido', telefono: '+5493512222222' },
      sector: 'QUINCHO_PILETA',
      fechaInicio: INICIO,
      fechaFin: FIN,
      cantPersonas: 20,
    };

    await request(app).post('/api/v1/events').set('x-api-key', process.env.BOT_API_KEY as string).send(payload);
    await request(app).post('/api/v1/events').set('x-api-key', process.env.BOT_API_KEY as string).send(payload);

    expect(await prisma.cliente.count({ where: { telefono: payload.cliente.telefono } })).toBe(1);
    expect(await prisma.evento.count()).toBe(2);
  });

  it('rechaza crear una reserva confirmada sobre un sector ya ocupado', async () => {
    await crearEvento('RESERVA_CONFIRMADA');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/events')
      .set(...authHeader(operador))
      .send({
        cliente: { nombre: 'Tarde', telefono: '+5493513333333' },
        sector: 'FUTBOL',
        fechaInicio: INICIO,
        fechaFin: FIN,
        cantPersonas: 10,
        estado: 'RESERVA_CONFIRMADA',
      });

    expect(res.status).toBe(409);
  });

  it('rechaza al CAJERO con 403', async () => {
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/events')
      .set(...authHeader(cajero))
      .send({
        cliente: { nombre: 'X', telefono: '+5493514444444' },
        sector: 'FUTBOL',
        fechaInicio: INICIO,
        fechaFin: FIN,
        cantPersonas: 5,
      });

    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/v1/events/:id/status', () => {
  beforeEach(resetDb);

  it('acepta una transicion valida', async () => {
    const evento = await crearEvento('LEAD');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .patch(`/api/v1/events/${evento.id}/status`)
      .set(...authHeader(operador))
      .send({ estado: 'COTIZADO' });

    expect(res.status).toBe(200);
    expect(res.body.data.estado).toBe('COTIZADO');
  });

  it('rechaza una transicion invalida con 409', async () => {
    const evento = await crearEvento('LEAD');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .patch(`/api/v1/events/${evento.id}/status`)
      .set(...authHeader(operador))
      .send({ estado: 'FINALIZADO' });

    expect(res.status).toBe(409);
    expect(await prisma.evento.findUniqueOrThrow({ where: { id: evento.id } })).toMatchObject({
      estado: 'LEAD',
    });
  });

  it('rechaza confirmar si el sector se ocupo mientras tanto', async () => {
    const aConfirmar = await crearEvento('COTIZADO');
    await crearEvento('RESERVA_CONFIRMADA');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .patch(`/api/v1/events/${aConfirmar.id}/status`)
      .set(...authHeader(operador))
      .send({ estado: 'RESERVA_CONFIRMADA' });

    expect(res.status).toBe(409);
  });
});

describe('GET /api/v1/events', () => {
  beforeEach(resetDb);

  it('filtra por rango de fechas y estado', async () => {
    await crearEvento('LEAD');
    await crearEvento('RESERVA_CONFIRMADA');
    const admin = await crearUsuario('ADMIN');

    const res = await request(app)
      .get('/api/v1/events')
      .query({ startDate: '2026-09-01T00:00:00.000Z', endDate: '2026-09-30T00:00:00.000Z', estado: 'LEAD' })
      .set(...authHeader(admin));

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].estado).toBe('LEAD');
    expect(res.body.data.total).toBe(1);
  });
});
