import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const crearEventoPaintball = async (sector: 'PAINTBALL_HIDROGEL' | 'FUTBOL' = 'PAINTBALL_HIDROGEL') => {
  const cliente = await prisma.cliente.create({
    data: { nombre: 'Pista Test', telefono: `+54935109${Math.floor(Math.random() * 100000)}` },
  });
  return prisma.evento.create({
    data: {
      clienteId: cliente.id,
      sector,
      fechaInicio: new Date('2026-10-01T18:00:00.000Z'),
      fechaFin: new Date('2026-10-01T20:00:00.000Z'),
      cantPersonas: 10,
      montoTotal: new Prisma.Decimal('50000.00'),
      montoSenia: new Prisma.Decimal('0.00'),
      estado: 'RESERVA_CONFIRMADA',
    },
  });
};

describe('POST /api/v1/rentals/assign', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('asigna marcadoras y municion inicial al evento', async () => {
    const evento = await crearEventoPaintball();
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send({ eventoId: evento.id, marcadorasAsignadas: ['M-01', 'M-02', 'M-03'], municionInicial: 900 });

    expect(res.status).toBe(201);
    expect(res.body.data.marcadorasAsignadas).toEqual(['M-01', 'M-02', 'M-03']);
    expect(res.body.data.municionTotal).toBe(900);
  });

  it('rechaza con 409 si el evento ya tiene un alquiler', async () => {
    const evento = await crearEventoPaintball();
    const operador = await crearUsuario('OPERADOR');
    const payload = { eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 300 };

    await request(app).post('/api/v1/rentals/assign').set(...authHeader(operador)).send(payload);
    const segunda = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send(payload);

    expect(segunda.status).toBe(409);
  });

  it('rechaza con 422 un evento que no es de paintball', async () => {
    const evento = await crearEventoPaintball('FUTBOL');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send({ eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 300 });

    expect(res.status).toBe(422);
  });

  it('rechaza con 404 un evento inexistente', async () => {
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send({
        eventoId: '99999999-9999-4999-8999-999999999999',
        marcadorasAsignadas: ['M-01'],
        municionInicial: 300,
      });

    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/rentals/:id/recharge', () => {
  beforeEach(resetDb);

  it('acumula recargas en el historial y suma la municion total', async () => {
    const evento = await crearEventoPaintball();
    const operador = await crearUsuario('OPERADOR');
    const alquiler = await prisma.alquilerPista.create({
      data: { eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 500 },
    });

    await request(app)
      .post(`/api/v1/rentals/${alquiler.id}/recharge`)
      .set(...authHeader(operador))
      .send({ cantMunicion: 200, precioTotal: '3500.50' });

    const res = await request(app)
      .post(`/api/v1/rentals/${alquiler.id}/recharge`)
      .set(...authHeader(operador))
      .send({ cantMunicion: 100, precioTotal: '1800.25' });

    expect(res.status).toBe(201);
    expect(res.body.data.recargas).toHaveLength(2);
    expect(res.body.data.municionTotal).toBe(800);
    expect(res.body.data.recargas[0].precioTotal).toBe('3500.50');
  });

  it('rechaza al CAJERO con 403', async () => {
    const evento = await crearEventoPaintball();
    const cajero = await crearUsuario('CAJERO');
    const alquiler = await prisma.alquilerPista.create({
      data: { eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 500 },
    });

    const res = await request(app)
      .post(`/api/v1/rentals/${alquiler.id}/recharge`)
      .set(...authHeader(cajero))
      .send({ cantMunicion: 100, precioTotal: '1800.00' });

    expect(res.status).toBe(403);
  });
});
