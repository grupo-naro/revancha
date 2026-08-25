import { z } from 'zod';
import { montoSchema, paginacionSchema } from './common.dto';

const SECTORES = ['FUTBOL', 'PAINTBALL_HIDROGEL', 'ZONA_GAMER', 'QUINCHO_PILETA'] as const;
const ESTADOS = [
  'LEAD',
  'COTIZADO',
  'RESERVA_CONFIRMADA',
  'EN_CURSO',
  'FINALIZADO',
  'CANCELADO',
] as const;

const rangoOrdenado = <T extends { fechaInicio: string; fechaFin: string }>(datos: T): boolean =>
  new Date(datos.fechaInicio) < new Date(datos.fechaFin);

export const disponibilidadQuerySchema = z
  .object({
    sector: z.enum(SECTORES),
    fechaInicio: z.iso.datetime('fechaInicio debe ser una fecha ISO 8601'),
    fechaFin: z.iso.datetime('fechaFin debe ser una fecha ISO 8601'),
  })
  .refine(rangoOrdenado, {
    message: 'fechaInicio debe ser anterior a fechaFin',
    path: ['fechaFin'],
  });

export const crearEventoSchema = z
  .object({
    cliente: z.object({
      nombre: z.string().min(2, 'El nombre es obligatorio').max(120),
      telefono: z.string().min(6, 'El telefono es obligatorio').max(30),
      email: z.email('Email invalido').optional(),
    }),
    sector: z.enum(SECTORES),
    fechaInicio: z.iso.datetime('fechaInicio debe ser una fecha ISO 8601'),
    fechaFin: z.iso.datetime('fechaFin debe ser una fecha ISO 8601'),
    cantPersonas: z.coerce.number().int().min(1, 'Debe haber al menos una persona').max(500),
    montoTotal: montoSchema.default('0'),
    montoSenia: montoSchema.default('0'),
    estado: z.enum(['LEAD', 'COTIZADO', 'RESERVA_CONFIRMADA']).default('LEAD'),
    notas: z.string().max(2000).optional(),
  })
  .refine(rangoOrdenado, {
    message: 'fechaInicio debe ser anterior a fechaFin',
    path: ['fechaFin'],
  });

export const listarEventosQuerySchema = paginacionSchema.extend({
  startDate: z.iso.datetime().optional(),
  endDate: z.iso.datetime().optional(),
  estado: z.enum(ESTADOS).optional(),
  sector: z.enum(SECTORES).optional(),
});

export const cambiarEstadoSchema = z.object({ estado: z.enum(ESTADOS) });

export type DisponibilidadQuery = z.infer<typeof disponibilidadQuerySchema>;
export type CrearEventoInput = z.infer<typeof crearEventoSchema>;
export type ListarEventosQuery = z.infer<typeof listarEventosQuerySchema>;
export type CambiarEstadoInput = z.infer<typeof cambiarEstadoSchema>;
