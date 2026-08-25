import { z } from 'zod';

export const uuidParamSchema = z.object({ id: z.uuid('El id debe ser un UUID valido') });

export const paginacionSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const montoSchema = z
  .union([z.string(), z.number()])
  .refine((valor) => !Number.isNaN(Number(valor)) && Number(valor) >= 0, {
    message: 'El monto debe ser un numero mayor o igual a cero',
  })
  .transform((valor) => String(valor));
