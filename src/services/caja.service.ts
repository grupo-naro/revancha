import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { CierreCajaInput } from '../dtos/pos.dto';
import { aDecimal, toMoney } from '../utils/money';

export interface CierrePublico {
  id: string;
  desde: Date;
  hasta: Date;
  totalEfectivoEsperado: string;
  totalEfectivo: string;
  totalDigital: string;
  diferencia: string;
  observaciones: string | null;
  createdAt: Date;
}

// Calcula la medianoche en la zona horaria del proceso (no UTC). El
// deployment debe correr con TZ configurado a la zona del local
// (America/Argentina/Cordoba) para que el primer cierre del dia cubra la
// ventana que el cajero espera segun el reloj de pared. No se resuelve con
// una libreria de zonas horarias ni con aritmetica manual de offset: eso es
// scope creep para esta tarea y una fuente comun de bugs sutiles.
const inicioDelDia = (fecha: Date): Date => {
  const copia = new Date(fecha);
  copia.setHours(0, 0, 0, 0);
  return copia;
};

export const cerrarCaja = async (
  usuarioId: string,
  input: CierreCajaInput,
): Promise<CierrePublico> => {
  const cierre = await prisma.$transaction(
    async (tx) => {
      const hasta = new Date();

      // La ventana arranca donde termino el ultimo cierre de este cajero.
      // Si nunca cerro, se toma el inicio del dia.
      const ultimoCierre = await tx.cierreCaja.findFirst({
        where: { usuarioId },
        orderBy: { createdAt: 'desc' },
        select: { hasta: true },
      });
      const desde = ultimoCierre?.hasta ?? inicioDelDia(hasta);

      const totalesPorMetodo = await tx.ventaBuffet.groupBy({
        by: ['metodoPago'],
        where: { usuarioId, createdAt: { gt: desde, lte: hasta } },
        _sum: { montoTotal: true },
      });

      let efectivoEsperado = new Prisma.Decimal(0);
      let digital = new Prisma.Decimal(0);

      for (const fila of totalesPorMetodo) {
        const suma = fila._sum.montoTotal ?? new Prisma.Decimal(0);
        if (fila.metodoPago === 'EFECTIVO') {
          efectivoEsperado = efectivoEsperado.plus(suma);
        } else {
          digital = digital.plus(suma);
        }
      }

      const contado = aDecimal(input.totalEfectivoContado);
      const diferencia = contado.minus(efectivoEsperado);

      const registro = await tx.cierreCaja.create({
        data: {
          usuarioId,
          desde,
          hasta,
          totalEfectivo: contado,
          totalDigital: digital,
          diferencia,
          observaciones: input.observaciones ?? null,
        },
      });

      return { registro, efectivoEsperado };
    },
    // Serializable: el read-then-write (buscar ultimo cierre, sumar ventas,
    // crear el nuevo cierre) debe quedar aislado de otra ejecucion
    // concurrente del mismo flujo para el mismo cajero (doble click, retry
    // del panel), o dos cierres podrian sumar las mismas ventas dos veces.
    // Mismo patron que evento.service.ts para su check-then-act.
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return {
    id: cierre.registro.id,
    desde: cierre.registro.desde,
    hasta: cierre.registro.hasta,
    totalEfectivoEsperado: toMoney(cierre.efectivoEsperado),
    totalEfectivo: toMoney(cierre.registro.totalEfectivo),
    totalDigital: toMoney(cierre.registro.totalDigital),
    diferencia: toMoney(cierre.registro.diferencia),
    observaciones: cierre.registro.observaciones,
    createdAt: cierre.registro.createdAt,
  };
};
