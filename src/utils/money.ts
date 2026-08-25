import { Prisma } from '@prisma/client';

/** Serializa a string: un monto que pasa por float pierde centavos. */
export const toMoney = (valor: Prisma.Decimal): string => valor.toFixed(2);

export const aDecimal = (valor: string | number): Prisma.Decimal => new Prisma.Decimal(valor);
