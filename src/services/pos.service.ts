import { type MetodoPago, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { VentaInput } from '../dtos/pos.dto';
import { AppError } from '../utils/AppError';
import { toMoney } from '../utils/money';

export interface ProductoPublico {
  id: string;
  nombre: string;
  categoria: string;
  precio: string;
  stockActual: number;
  stockMinimo: number;
  bajoStock: boolean;
}

export interface VentaPublica {
  id: string;
  metodoPago: MetodoPago;
  montoTotal: string;
  createdAt: Date;
  detalles: Array<{
    productoId: string;
    nombre: string;
    cantidad: number;
    precioUnitario: string;
    subtotal: string;
  }>;
}

export const listarProductos = async (): Promise<ProductoPublico[]> => {
  const productos = await prisma.productoBuffet.findMany({
    where: { activo: true },
    orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
  });

  return productos.map((producto) => ({
    id: producto.id,
    nombre: producto.nombre,
    categoria: producto.categoria,
    precio: toMoney(producto.precio),
    stockActual: producto.stockActual,
    stockMinimo: producto.stockMinimo,
    bajoStock: producto.stockActual <= producto.stockMinimo,
  }));
};

export const registrarVenta = async (
  usuarioId: string,
  input: VentaInput,
): Promise<VentaPublica> => {
  // Un mismo producto repetido en dos items se consolida: si no, el segundo
  // updateMany podria pasar el chequeo con stock que el primero ya reservo.
  const consolidados = new Map<string, number>();
  for (const item of input.items) {
    consolidados.set(item.productoId, (consolidados.get(item.productoId) ?? 0) + item.cantidad);
  }

  const venta = await prisma.$transaction(async (tx) => {
    const productos = await tx.productoBuffet.findMany({
      where: { id: { in: [...consolidados.keys()] } },
    });

    if (productos.length !== consolidados.size) {
      throw AppError.notFound('Alguno de los productos no existe', 'PRODUCTO_NOT_FOUND');
    }

    const inactivo = productos.find((producto) => !producto.activo);
    if (inactivo) {
      throw AppError.unprocessable(
        `El producto "${inactivo.nombre}" no esta activo`,
        'PRODUCTO_INACTIVO',
      );
    }

    let montoTotal = new Prisma.Decimal(0);
    const detalles: Prisma.DetalleVentaBuffetCreateManyVentaInput[] = [];

    for (const producto of productos) {
      const cantidad = consolidados.get(producto.id) as number;

      // Escritura condicional: si otro cajero se adelanto, count === 0 y
      // la transaccion entera se revierte. El chequeo lo hace la base, no un if.
      const { count } = await tx.productoBuffet.updateMany({
        where: { id: producto.id, stockActual: { gte: cantidad } },
        data: { stockActual: { decrement: cantidad } },
      });

      if (count !== 1) {
        throw AppError.conflict(
          `Stock insuficiente de "${producto.nombre}" (disponible: ${producto.stockActual}, pedido: ${cantidad})`,
          'STOCK_INSUFICIENTE',
          { productoId: producto.id, disponible: producto.stockActual, solicitado: cantidad },
        );
      }

      montoTotal = montoTotal.plus(producto.precio.times(cantidad));
      detalles.push({ productoId: producto.id, cantidad, precioUnitario: producto.precio });
    }

    return tx.ventaBuffet.create({
      data: {
        usuarioId,
        metodoPago: input.metodoPago,
        montoTotal,
        detalles: { createMany: { data: detalles } },
      },
      include: { detalles: { include: { producto: true } } },
    });
  });

  return {
    id: venta.id,
    metodoPago: venta.metodoPago,
    montoTotal: toMoney(venta.montoTotal),
    createdAt: venta.createdAt,
    detalles: venta.detalles.map((detalle) => ({
      productoId: detalle.productoId,
      nombre: detalle.producto.nombre,
      cantidad: detalle.cantidad,
      precioUnitario: toMoney(detalle.precioUnitario),
      subtotal: toMoney(detalle.precioUnitario.times(detalle.cantidad)),
    })),
  };
};
