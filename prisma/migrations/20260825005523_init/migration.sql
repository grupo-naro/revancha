-- CreateEnum
CREATE TYPE "RolUsuario" AS ENUM ('ADMIN', 'OPERADOR', 'CAJERO');

-- CreateEnum
CREATE TYPE "Sector" AS ENUM ('FUTBOL', 'PAINTBALL_HIDROGEL', 'ZONA_GAMER', 'QUINCHO_PILETA');

-- CreateEnum
CREATE TYPE "EstadoEvento" AS ENUM ('LEAD', 'COTIZADO', 'RESERVA_CONFIRMADA', 'EN_CURSO', 'FINALIZADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "MetodoPago" AS ENUM ('EFECTIVO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO');

-- CreateEnum
CREATE TYPE "OrigenEvento" AS ENUM ('PANEL', 'BOT');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "email" VARCHAR(180) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "rol" "RolUsuario" NOT NULL DEFAULT 'OPERADOR',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "telefono" VARCHAR(30) NOT NULL,
    "email" VARCHAR(180),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eventos" (
    "id" UUID NOT NULL,
    "clienteId" UUID NOT NULL,
    "sector" "Sector" NOT NULL,
    "fechaInicio" TIMESTAMP(3) NOT NULL,
    "fechaFin" TIMESTAMP(3) NOT NULL,
    "cantPersonas" INTEGER NOT NULL,
    "montoTotal" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "montoSenia" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "estado" "EstadoEvento" NOT NULL DEFAULT 'LEAD',
    "origen" "OrigenEvento" NOT NULL DEFAULT 'PANEL',
    "notas" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alquileres_pista" (
    "id" UUID NOT NULL,
    "eventoId" UUID NOT NULL,
    "marcadorasAsignadas" TEXT[],
    "municionInicial" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alquileres_pista_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recargas_pista" (
    "id" UUID NOT NULL,
    "alquilerId" UUID NOT NULL,
    "cantMunicion" INTEGER NOT NULL,
    "precioTotal" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recargas_pista_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos_buffet" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "categoria" VARCHAR(60) NOT NULL,
    "precio" DECIMAL(10,2) NOT NULL,
    "stockActual" INTEGER NOT NULL DEFAULT 0,
    "stockMinimo" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "productos_buffet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ventas_buffet" (
    "id" UUID NOT NULL,
    "usuarioId" UUID NOT NULL,
    "metodoPago" "MetodoPago" NOT NULL,
    "montoTotal" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ventas_buffet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_venta_buffet" (
    "id" UUID NOT NULL,
    "ventaId" UUID NOT NULL,
    "productoId" UUID NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precioUnitario" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "detalles_venta_buffet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cierres_caja" (
    "id" UUID NOT NULL,
    "usuarioId" UUID NOT NULL,
    "desde" TIMESTAMP(3) NOT NULL,
    "hasta" TIMESTAMP(3) NOT NULL,
    "totalEfectivo" DECIMAL(10,2) NOT NULL,
    "totalDigital" DECIMAL(10,2) NOT NULL,
    "diferencia" DECIMAL(10,2) NOT NULL,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cierres_caja_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_rol_idx" ON "users"("rol");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_telefono_key" ON "clientes"("telefono");

-- CreateIndex
CREATE INDEX "eventos_sector_fechaInicio_fechaFin_idx" ON "eventos"("sector", "fechaInicio", "fechaFin");

-- CreateIndex
CREATE INDEX "eventos_estado_idx" ON "eventos"("estado");

-- CreateIndex
CREATE INDEX "eventos_clienteId_idx" ON "eventos"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "alquileres_pista_eventoId_key" ON "alquileres_pista"("eventoId");

-- CreateIndex
CREATE INDEX "recargas_pista_alquilerId_idx" ON "recargas_pista"("alquilerId");

-- CreateIndex
CREATE INDEX "productos_buffet_activo_idx" ON "productos_buffet"("activo");

-- CreateIndex
CREATE INDEX "productos_buffet_categoria_idx" ON "productos_buffet"("categoria");

-- CreateIndex
CREATE INDEX "ventas_buffet_usuarioId_createdAt_idx" ON "ventas_buffet"("usuarioId", "createdAt");

-- CreateIndex
CREATE INDEX "ventas_buffet_createdAt_idx" ON "ventas_buffet"("createdAt");

-- CreateIndex
CREATE INDEX "detalles_venta_buffet_ventaId_idx" ON "detalles_venta_buffet"("ventaId");

-- CreateIndex
CREATE INDEX "detalles_venta_buffet_productoId_idx" ON "detalles_venta_buffet"("productoId");

-- CreateIndex
CREATE INDEX "cierres_caja_usuarioId_createdAt_idx" ON "cierres_caja"("usuarioId", "createdAt");

-- AddForeignKey
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alquileres_pista" ADD CONSTRAINT "alquileres_pista_eventoId_fkey" FOREIGN KEY ("eventoId") REFERENCES "eventos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recargas_pista" ADD CONSTRAINT "recargas_pista_alquilerId_fkey" FOREIGN KEY ("alquilerId") REFERENCES "alquileres_pista"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas_buffet" ADD CONSTRAINT "ventas_buffet_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_venta_buffet" ADD CONSTRAINT "detalles_venta_buffet_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "ventas_buffet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_venta_buffet" ADD CONSTRAINT "detalles_venta_buffet_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "productos_buffet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cierres_caja" ADD CONSTRAINT "cierres_caja_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
