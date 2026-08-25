import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const registrarVenta = async (
  usuarioId: string,
  metodoPago: 'EFECTIVO' | 'DEBITO' | 'TRANSFERENCIA' | 'CREDITO',
  monto: string,
) =>
  prisma.ventaBuffet.create({
    data: { usuarioId, metodoPago, montoTotal: new Prisma.Decimal(monto) },
  });

describe('POST /api/v1/pos/cash-close', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('calcula la diferencia contra las ventas reales de la ventana', async () => {
    const cajero = await crearUsuario('CAJERO');
    await registrarVenta(cajero.id, 'EFECTIVO', '5000.00');
    await registrarVenta(cajero.id, 'EFECTIVO', '3000.50');
    await registrarVenta(cajero.id, 'DEBITO', '10000.00');
    await registrarVenta(cajero.id, 'TRANSFERENCIA', '2500.00');

    const res = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '7500.50', observaciones: 'Falta un billete de 500' });

    expect(res.status).toBe(201);
    expect(res.body.data.totalEfectivoEsperado).toBe('8000.50');
    expect(res.body.data.totalEfectivo).toBe('7500.50');
    expect(res.body.data.totalDigital).toBe('12500.00');
    expect(res.body.data.diferencia).toBe('-500.00');
  });

  it('no cuenta las ventas de otro cajero', async () => {
    const cajero = await crearUsuario('CAJERO', { email: 'c1@larevancha.com' });
    const otro = await crearUsuario('CAJERO', { email: 'c2@larevancha.com' });
    await registrarVenta(cajero.id, 'EFECTIVO', '1000.00');
    await registrarVenta(otro.id, 'EFECTIVO', '9999.00');

    const res = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '1000.00' });

    expect(res.body.data.totalEfectivoEsperado).toBe('1000.00');
    expect(res.body.data.diferencia).toBe('0.00');
  });

  it('el segundo cierre solo cubre las ventas posteriores al primero', async () => {
    const cajero = await crearUsuario('CAJERO');
    await registrarVenta(cajero.id, 'EFECTIVO', '4000.00');

    await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '4000.00' });

    await registrarVenta(cajero.id, 'EFECTIVO', '1500.00');

    const segundo = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '1500.00' });

    expect(segundo.body.data.totalEfectivoEsperado).toBe('1500.00');
    expect(segundo.body.data.diferencia).toBe('0.00');
  });

  it('un cierre inmediatamente despues de otro no vuelve a contar las mismas ventas', async () => {
    const cajero = await crearUsuario('CAJERO');
    await registrarVenta(cajero.id, 'EFECTIVO', '2000.00');

    const primero = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '2000.00' });

    expect(primero.status).toBe(201);

    const segundo = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '0.00' });

    expect(segundo.status).toBe(201);
    expect(segundo.body.data.totalEfectivoEsperado).toBe('0.00');
    expect(segundo.body.data.desde).toBe(primero.body.data.hasta);
  });

  it('rechaza al OPERADOR con 403', async () => {
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(operador))
      .send({ totalEfectivoContado: '0.00' });

    expect(res.status).toBe(403);
  });
});
