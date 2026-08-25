import { z } from 'zod';
import { montoSchema } from './common.dto';

export const ventaSchema = z.object({
  metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO']),
  items: z
    .array(
      z.object({
        productoId: z.uuid('productoId debe ser un UUID valido'),
        cantidad: z.coerce.number().int().min(1, 'La cantidad debe ser al menos 1'),
      }),
    )
    .min(1, 'La venta debe tener al menos un item'),
});

export const cierreCajaSchema = z.object({
  totalEfectivoContado: montoSchema,
  observaciones: z.string().max(2000).optional(),
});

export type VentaInput = z.infer<typeof ventaSchema>;
export type CierreCajaInput = z.infer<typeof cierreCajaSchema>;
