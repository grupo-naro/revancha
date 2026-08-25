import { prisma } from '../../src/config/prisma';

/** Borra las tablas respetando el orden de las FK. */
export const resetDb = async (): Promise<void> => {
  await prisma.detalleVentaBuffet.deleteMany();
  await prisma.ventaBuffet.deleteMany();
  await prisma.cierreCaja.deleteMany();
  await prisma.recargaPista.deleteMany();
  await prisma.alquilerPista.deleteMany();
  await prisma.evento.deleteMany();
  await prisma.cliente.deleteMany();
  await prisma.productoBuffet.deleteMany();
  await prisma.user.deleteMany();
};
