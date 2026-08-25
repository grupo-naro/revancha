import { type Cliente, type Evento, type EstadoEvento, type OrigenEvento, Prisma, type Sector } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ESTADOS_QUE_BLOQUEAN, esTransicionValida } from '../constants/estadoEvento';
import type {
  CambiarEstadoInput,
  CrearEventoInput,
  DisponibilidadQuery,
  ListarEventosQuery,
} from '../dtos/evento.dto';
import { AppError } from '../utils/AppError';
import { aDecimal, toMoney } from '../utils/money';

type EventoConCliente = Evento & { cliente?: Cliente | null };

export interface EventoPublico {
  id: string;
  sector: Sector;
  fechaInicio: Date;
  fechaFin: Date;
  cantPersonas: number;
  montoTotal: string;
  montoSenia: string;
  estado: EstadoEvento;
  origen: OrigenEvento;
  notas: string | null;
  createdAt: Date;
  cliente?: { id: string; nombre: string; telefono: string; email: string | null };
}

const aPublico = (evento: EventoConCliente): EventoPublico => ({
  id: evento.id,
  sector: evento.sector,
  fechaInicio: evento.fechaInicio,
  fechaFin: evento.fechaFin,
  cantPersonas: evento.cantPersonas,
  montoTotal: toMoney(evento.montoTotal),
  montoSenia: toMoney(evento.montoSenia),
  estado: evento.estado,
  origen: evento.origen,
  notas: evento.notas,
  createdAt: evento.createdAt,
  ...(evento.cliente
    ? {
        cliente: {
          id: evento.cliente.id,
          nombre: evento.cliente.nombre,
          telefono: evento.cliente.telefono,
          email: evento.cliente.email,
        },
      }
    : {}),
});

/**
 * Dos rangos se solapan si `inicioA < finB AND finA > inicioB`.
 * Se excluye `ignorarEventoId` para que un evento no se considere en conflicto consigo mismo.
 */
const whereSolapado = (
  sector: Sector,
  inicio: Date,
  fin: Date,
  ignorarEventoId?: string,
): Prisma.EventoWhereInput => ({
  sector,
  estado: { in: ESTADOS_QUE_BLOQUEAN },
  fechaInicio: { lt: fin },
  fechaFin: { gt: inicio },
  ...(ignorarEventoId ? { id: { not: ignorarEventoId } } : {}),
});

export const disponibilidad = async (
  query: DisponibilidadQuery,
): Promise<{ disponible: boolean; conflictos: Array<{ id: string; fechaInicio: Date; fechaFin: Date }> }> => {
  const conflictos = await prisma.evento.findMany({
    where: whereSolapado(query.sector, new Date(query.fechaInicio), new Date(query.fechaFin)),
    select: { id: true, fechaInicio: true, fechaFin: true },
    orderBy: { fechaInicio: 'asc' },
  });

  return { disponible: conflictos.length === 0, conflictos };
};

export const crear = async (
  input: CrearEventoInput,
  origen: 'PANEL' | 'BOT',
): Promise<EventoPublico> => {
  // El bot solo carga leads: no confirma reservas ni fija montos.
  const estado: EstadoEvento = origen === 'BOT' ? 'LEAD' : input.estado;
  const montoTotal = origen === 'BOT' ? aDecimal('0') : aDecimal(input.montoTotal);
  const montoSenia = origen === 'BOT' ? aDecimal('0') : aDecimal(input.montoSenia);

  const inicio = new Date(input.fechaInicio);
  const fin = new Date(input.fechaFin);

  const evento = await prisma.$transaction(
    async (tx) => {
      if (ESTADOS_QUE_BLOQUEAN.includes(estado)) {
        const ocupado = await tx.evento.findFirst({
          where: whereSolapado(input.sector, inicio, fin),
          select: { id: true },
        });
        if (ocupado) {
          throw AppError.conflict(
            `El sector ${input.sector} ya esta reservado en ese horario`,
            'SECTOR_OCUPADO',
            { eventoEnConflicto: ocupado.id },
          );
        }
      }

      const cliente = await tx.cliente.upsert({
        where: { telefono: input.cliente.telefono },
        update: { nombre: input.cliente.nombre, ...(input.cliente.email ? { email: input.cliente.email } : {}) },
        create: {
          nombre: input.cliente.nombre,
          telefono: input.cliente.telefono,
          email: input.cliente.email ?? null,
        },
      });

      return tx.evento.create({
        data: {
          clienteId: cliente.id,
          sector: input.sector,
          fechaInicio: inicio,
          fechaFin: fin,
          cantPersonas: input.cantPersonas,
          montoTotal,
          montoSenia,
          estado,
          origen,
          notas: input.notas ?? null,
        },
        include: { cliente: true },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return aPublico(evento);
};

export const listar = async (
  query: ListarEventosQuery,
): Promise<{ items: EventoPublico[]; total: number; page: number; limit: number }> => {
  const where: Prisma.EventoWhereInput = {
    ...(query.estado ? { estado: query.estado } : {}),
    ...(query.sector ? { sector: query.sector } : {}),
    ...(query.startDate ? { fechaFin: { gte: new Date(query.startDate) } } : {}),
    ...(query.endDate ? { fechaInicio: { lte: new Date(query.endDate) } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.evento.findMany({
      where,
      include: { cliente: true },
      orderBy: { fechaInicio: 'asc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.evento.count({ where }),
  ]);

  return { items: items.map(aPublico), total, page: query.page, limit: query.limit };
};

export const cambiarEstado = async (
  id: string,
  input: CambiarEstadoInput,
): Promise<EventoPublico> => {
  const actualizado = await prisma.$transaction(
    async (tx) => {
      const evento = await tx.evento.findUnique({ where: { id } });
      if (!evento) throw AppError.notFound('Evento inexistente', 'EVENTO_NOT_FOUND');

      if (!esTransicionValida(evento.estado, input.estado)) {
        throw AppError.conflict(
          `No se puede pasar de ${evento.estado} a ${input.estado}`,
          'TRANSICION_INVALIDA',
        );
      }

      // Entre la cotizacion y la confirmacion pudo entrar otra reserva.
      if (ESTADOS_QUE_BLOQUEAN.includes(input.estado)) {
        const ocupado = await tx.evento.findFirst({
          where: whereSolapado(evento.sector, evento.fechaInicio, evento.fechaFin, evento.id),
          select: { id: true },
        });
        if (ocupado) {
          throw AppError.conflict(
            `El sector ${evento.sector} se ocupo en ese horario`,
            'SECTOR_OCUPADO',
            { eventoEnConflicto: ocupado.id },
          );
        }
      }

      return tx.evento.update({
        where: { id },
        data: { estado: input.estado },
        include: { cliente: true },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return aPublico(actualizado);
};
