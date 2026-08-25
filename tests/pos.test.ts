import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const crearProducto = async (
  nombre: string,
  precio: string,
  stockActual: number,
  extras: { activo?: boolean; stockMinimo?: number } = {},
) =>
  prisma.productoBuffet.create({
    data: {
      nombre,
      categoria: 'Bebidas',
      precio: new Prisma.Decimal(precio),
      stockActual,
      stockMinimo: extras.stockMinimo ?? 5,
      activo: extras.activo ?? true,
    },
  });

describe('GET /api/v1/pos/products', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('devuelve solo productos activos con precio en string y flag de bajo stock', async () => {
    await crearProducto('Coca 500', '1800.50', 3, { stockMinimo: 10 });
    await crearProducto('Producto viejo', '1000.00', 20, { activo: false });
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app).get('/api/v1/pos/products').set(...authHeader(cajero));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].precio).toBe('1800.50');
    expect(res.body.data[0].bajoStock).toBe(true);
  });
});

describe('POST /api/v1/pos/sales', () => {
  beforeEach(resetDb);

  it('registra la venta, calcula el total con el precio del servidor y descuenta stock', async () => {
    const producto = await crearProducto('Coca 500', '1800.50', 10);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({
        metodoPago: 'EFECTIVO',
        items: [{ productoId: producto.id, cantidad: 3 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.montoTotal).toBe('5401.50');
    expect(res.body.data.detalles[0].precioUnitario).toBe('1800.50');

    const actualizado = await prisma.productoBuffet.findUniqueOrThrow({ where: { id: producto.id } });
    expect(actualizado.stockActual).toBe(7);
  });

  it('rechaza con 409 si no alcanza el stock y no descuenta nada', async () => {
    const producto = await crearProducto('Agua', '1200.00', 2);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({ metodoPago: 'DEBITO', items: [{ productoId: producto.id, cantidad: 5 }] });

    expect(res.status).toBe(409);
    const actualizado = await prisma.productoBuffet.findUniqueOrThrow({ where: { id: producto.id } });
    expect(actualizado.stockActual).toBe(2);
    expect(await prisma.ventaBuffet.count()).toBe(0);
  });

  it('es atomica: si el segundo item falla, el primero no se descuenta', async () => {
    const conStock = await crearProducto('Alfajor', '1500.00', 20);
    const sinStock = await crearProducto('Hamburguesa', '6500.00', 1);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({
        metodoPago: 'EFECTIVO',
        items: [
          { productoId: conStock.id, cantidad: 2 },
          { productoId: sinStock.id, cantidad: 4 },
        ],
      });

    expect(res.status).toBe(409);
    expect((await prisma.productoBuffet.findUniqueOrThrow({ where: { id: conStock.id } })).stockActual).toBe(20);
    expect(await prisma.detalleVentaBuffet.count()).toBe(0);
    expect(await prisma.ventaBuffet.count()).toBe(0);
  });

  it('rechaza vender un producto inactivo', async () => {
    const producto = await crearProducto('Descontinuado', '900.00', 50, { activo: false });
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({ metodoPago: 'EFECTIVO', items: [{ productoId: producto.id, cantidad: 1 }] });

    expect(res.status).toBe(422);
  });

  it('rechaza una venta sin items con 422', async () => {
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({ metodoPago: 'EFECTIVO', items: [] });

    expect(res.status).toBe(422);
  });

  it('consolida un mismo producto repetido en dos items: 3 + 3 contra stock 5 no debe alcanzar', async () => {
    // Cada linea por separado (3 contra stock 5) pasaria el chequeo `gte`
    // individualmente. Sin consolidacion previa, dos updateMany separados
    // podrian pasar los dos y vender 6 unidades de un stock de 5.
    const producto = await crearProducto('Alfajor', '1500.00', 5);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({
        metodoPago: 'EFECTIVO',
        items: [
          { productoId: producto.id, cantidad: 3 },
          { productoId: producto.id, cantidad: 3 },
        ],
      });

    expect(res.status).toBe(409);
    const actualizado = await prisma.productoBuffet.findUniqueOrThrow({ where: { id: producto.id } });
    expect(actualizado.stockActual).toBe(5);
    expect(await prisma.ventaBuffet.count()).toBe(0);
    expect(await prisma.detalleVentaBuffet.count()).toBe(0);
  });

  it('consolida un mismo producto repetido en dos items: 2 + 3 contra stock 5 se registra como una linea', async () => {
    const producto = await crearProducto('Alfajor', '1500.00', 5);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({
        metodoPago: 'EFECTIVO',
        items: [
          { productoId: producto.id, cantidad: 2 },
          { productoId: producto.id, cantidad: 3 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.montoTotal).toBe('7500.00');
    expect(res.body.data.detalles).toHaveLength(1);
    expect(res.body.data.detalles[0].cantidad).toBe(5);

    const actualizado = await prisma.productoBuffet.findUniqueOrThrow({ where: { id: producto.id } });
    expect(actualizado.stockActual).toBe(0);

    const detalles = await prisma.detalleVentaBuffet.findMany({ where: { productoId: producto.id } });
    expect(detalles).toHaveLength(1);
    expect(detalles[0]?.cantidad).toBe(5);
  });
});
