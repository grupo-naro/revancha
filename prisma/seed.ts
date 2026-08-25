import { Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const main = async (): Promise<void> => {
  const passwordHash = await bcrypt.hash('Revancha2026!', 10);

  await prisma.user.upsert({
    where: { email: 'admin@larevancha.com' },
    update: {},
    create: {
      nombre: 'Administrador',
      email: 'admin@larevancha.com',
      passwordHash,
      rol: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { email: 'cajero@larevancha.com' },
    update: {},
    create: {
      nombre: 'Cajero Buffet',
      email: 'cajero@larevancha.com',
      passwordHash,
      rol: 'CAJERO',
    },
  });

  const productos = [
    { nombre: 'Coca Cola 500ml', categoria: 'Bebidas', precio: '1800.00', stockActual: 48, stockMinimo: 12 },
    { nombre: 'Agua sin gas 500ml', categoria: 'Bebidas', precio: '1200.00', stockActual: 60, stockMinimo: 15 },
    { nombre: 'Hamburguesa completa', categoria: 'Comidas', precio: '6500.00', stockActual: 25, stockMinimo: 5 },
    { nombre: 'Papas fritas', categoria: 'Comidas', precio: '3500.00', stockActual: 30, stockMinimo: 8 },
    { nombre: 'Alfajor', categoria: 'Kiosco', precio: '1500.00', stockActual: 40, stockMinimo: 10 },
  ];

  for (const producto of productos) {
    const existente = await prisma.productoBuffet.findFirst({ where: { nombre: producto.nombre } });
    if (existente) continue;
    await prisma.productoBuffet.create({
      data: { ...producto, precio: new Prisma.Decimal(producto.precio) },
    });
  }

  console.log('Seed completado.');
};

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
