import type { AlquilerPista, RecargaPista } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { AsignarInput, RecargaInput } from '../dtos/rental.dto';
import { AppError } from '../utils/AppError';
import { aDecimal, toMoney } from '../utils/money';

type AlquilerConRecargas = AlquilerPista & { recargas: RecargaPista[] };

export interface AlquilerPublico {
  id: string;
  eventoId: string;
  marcadorasAsignadas: string[];
  municionInicial: number;
  municionTotal: number;
  recargas: Array<{ id: string; cantMunicion: number; precioTotal: string; createdAt: Date }>;
  createdAt: Date;
}

const aPublico = (alquiler: AlquilerConRecargas): AlquilerPublico => ({
  id: alquiler.id,
  eventoId: alquiler.eventoId,
  marcadorasAsignadas: alquiler.marcadorasAsignadas,
  municionInicial: alquiler.municionInicial,
  municionTotal: alquiler.recargas.reduce(
    (total, recarga) => total + recarga.cantMunicion,
    alquiler.municionInicial,
  ),
  recargas: alquiler.recargas.map((recarga) => ({
    id: recarga.id,
    cantMunicion: recarga.cantMunicion,
    precioTotal: toMoney(recarga.precioTotal),
    createdAt: recarga.createdAt,
  })),
  createdAt: alquiler.createdAt,
});

export const asignar = async (input: AsignarInput): Promise<AlquilerPublico> => {
  const evento = await prisma.evento.findUnique({
    where: { id: input.eventoId },
    include: { alquiler: true },
  });

  if (!evento) throw AppError.notFound('Evento inexistente', 'EVENTO_NOT_FOUND');

  if (evento.sector !== 'PAINTBALL_HIDROGEL') {
    throw AppError.unprocessable(
      'Solo los eventos de PAINTBALL_HIDROGEL admiten alquiler de marcadoras',
      'SECTOR_SIN_PISTA',
    );
  }

  if (evento.alquiler) {
    throw AppError.conflict('El evento ya tiene marcadoras asignadas', 'ALQUILER_DUPLICADO', {
      alquilerId: evento.alquiler.id,
    });
  }

  const alquiler = await prisma.alquilerPista.create({
    data: {
      eventoId: input.eventoId,
      marcadorasAsignadas: input.marcadorasAsignadas,
      municionInicial: input.municionInicial,
    },
    include: { recargas: { orderBy: { createdAt: 'asc' } } },
  });

  return aPublico(alquiler);
};

export const recargar = async (
  alquilerId: string,
  input: RecargaInput,
): Promise<AlquilerPublico> => {
  const alquiler = await prisma.$transaction(async (tx) => {
    const existente = await tx.alquilerPista.findUnique({ where: { id: alquilerId } });
    if (!existente) throw AppError.notFound('Alquiler inexistente', 'ALQUILER_NOT_FOUND');

    await tx.recargaPista.create({
      data: {
        alquilerId,
        cantMunicion: input.cantMunicion,
        precioTotal: aDecimal(input.precioTotal),
      },
    });

    return tx.alquilerPista.findUniqueOrThrow({
      where: { id: alquilerId },
      include: { recargas: { orderBy: { createdAt: 'asc' } } },
    });
  });

  return aPublico(alquiler);
};
