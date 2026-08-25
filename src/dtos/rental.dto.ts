import { z } from 'zod';
import { montoSchema } from './common.dto';

export const asignarSchema = z.object({
  eventoId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'eventoId debe ser un UUID valido'),
  marcadorasAsignadas: z
    .array(z.string().min(1).max(40))
    .min(1, 'Hay que asignar al menos una marcadora'),
  municionInicial: z.coerce.number().int().min(0, 'La municion no puede ser negativa'),
});

export const recargaSchema = z.object({
  cantMunicion: z.coerce.number().int().min(1, 'La recarga debe ser de al menos una unidad'),
  precioTotal: montoSchema,
});

export type AsignarInput = z.infer<typeof asignarSchema>;
export type RecargaInput = z.infer<typeof recargaSchema>;
