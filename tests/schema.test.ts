import { Prisma } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { resetDb } from './helpers/db';

describe('esquema de datos', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('persiste un evento con montos decimales sin perder centavos', async () => {
    const cliente = await prisma.cliente.create({
      data: { nombre: 'Ana Gomez', telefono: '+5493511234567' },
    });

    const evento = await prisma.evento.create({
      data: {
        clienteId: cliente.id,
        sector: 'PAINTBALL_HIDROGEL',
        fechaInicio: new Date('2026-09-01T18:00:00.000Z'),
        fechaFin: new Date('2026-09-01T20:00:00.000Z'),
        cantPersonas: 12,
        montoTotal: new Prisma.Decimal('45000.55'),
        montoSenia: new Prisma.Decimal('15000.25'),
        estado: 'LEAD',
        origen: 'BOT',
      },
    });

    expect(evento.montoTotal.toFixed(2)).toBe('45000.55');
    expect(evento.montoSenia.toFixed(2)).toBe('15000.25');
    expect(evento.origen).toBe('BOT');
  });

  it('rechaza dos clientes con el mismo telefono', async () => {
    await prisma.cliente.create({ data: { nombre: 'Uno', telefono: '+5493510000001' } });

    await expect(
      prisma.cliente.create({ data: { nombre: 'Dos', telefono: '+5493510000001' } }),
    ).rejects.toThrowError();
  });

  it('rechaza dos alquileres para el mismo evento', async () => {
    const cliente = await prisma.cliente.create({
      data: { nombre: 'Beto', telefono: '+5493510000002' },
    });
    const evento = await prisma.evento.create({
      data: {
        clienteId: cliente.id,
        sector: 'PAINTBALL_HIDROGEL',
        fechaInicio: new Date('2026-09-02T18:00:00.000Z'),
        fechaFin: new Date('2026-09-02T20:00:00.000Z'),
        cantPersonas: 8,
        montoTotal: new Prisma.Decimal('20000.00'),
        montoSenia: new Prisma.Decimal('0.00'),
      },
    });

    await prisma.alquilerPista.create({
      data: { eventoId: evento.id, marcadorasAsignadas: ['M-01', 'M-02'], municionInicial: 500 },
    });

    await expect(
      prisma.alquilerPista.create({
        data: { eventoId: evento.id, marcadorasAsignadas: ['M-03'], municionInicial: 100 },
      }),
    ).rejects.toThrowError();
  });
});
