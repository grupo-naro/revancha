import type { EstadoEvento } from '@prisma/client';

/** Transiciones permitidas del Kanban. Todo lo que no esté acá se rechaza con 409. */
export const TRANSICIONES: Record<EstadoEvento, EstadoEvento[]> = {
  LEAD: ['COTIZADO', 'CANCELADO'],
  COTIZADO: ['RESERVA_CONFIRMADA', 'CANCELADO'],
  RESERVA_CONFIRMADA: ['EN_CURSO', 'CANCELADO'],
  EN_CURSO: ['FINALIZADO'],
  FINALIZADO: [],
  CANCELADO: [],
};

/** Un LEAD o COTIZADO es una consulta, no una reserva: no ocupa el sector. */
export const ESTADOS_QUE_BLOQUEAN: EstadoEvento[] = ['RESERVA_CONFIRMADA', 'EN_CURSO'];

export const esTransicionValida = (desde: EstadoEvento, hacia: EstadoEvento): boolean =>
  TRANSICIONES[desde].includes(hacia);
