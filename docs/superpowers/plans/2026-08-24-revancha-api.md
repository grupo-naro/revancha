# API Central "La Revancha" — Plan de Implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir la API RESTful que centraliza auth, CRM de eventos, alquiler de pista y POS/caja del complejo "La Revancha", consumida por un panel Next.js y un bot de WhatsApp en n8n.

**Architecture:** Arquitectura por capas (route → middleware → controller → service → Prisma). Los controllers no consultan la base; los services no conocen `req`/`res`. La integridad bajo concurrencia se resuelve con transacciones interactivas de Prisma y escrituras condicionales, no con validaciones en JavaScript.

**Tech Stack:** Node.js 20+, Express 4.21, TypeScript estricto, PostgreSQL, Prisma 6, Zod 4, jsonwebtoken, bcryptjs, Helmet, CORS, Morgan, Vitest + Supertest.

**Spec:** `docs/superpowers/specs/2026-08-24-revancha-api-design.md`

## Global Constraints

- Node.js >= 20. Express **4.21** (no 5). Zod **4** (API nativa: `z.email()`, `z.uuid()`, `z.iso.datetime()`). Prisma **6**.
- TypeScript estricto: `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitReturns: true`. Ningún `any` implícito ni `as any` para silenciar el compilador.
- Todo monto es `Decimal @db.Decimal(10, 2)`. En los services se opera con `Prisma.Decimal`, **nunca** con `number`. Se serializa a **string** en el JSON de salida.
- Respuesta exitosa: `{ success: true, data }`. Respuesta de error: `{ success: false, error: string, details?: unknown }`.
- El `passwordHash` nunca aparece en una respuesta HTTP.
- Los controllers no importan `@prisma/client` para consultar; sólo los services y `config/prisma.ts`.
- Todo handler async se envuelve en `asyncHandler`.
- Base de la API: `/api/v1`.
- Mensajes de error de negocio en español; nombres de código (variables, funciones, archivos) en inglés o español según el módulo, siguiendo el nombre del dominio (`Evento`, `AlquilerPista`).
- Commits en español, formato `tipo: descripción` (`feat:`, `test:`, `chore:`, `fix:`).

## File Structure

| Archivo | Responsabilidad |
|---|---|
| `prisma/schema.prisma` | 9 modelos, 5 enums, índices |
| `prisma/seed.ts` | Usuario admin, productos de buffet de ejemplo |
| `src/config/env.ts` | Valida `process.env` con Zod, aborta si falta algo |
| `src/config/prisma.ts` | Singleton de PrismaClient |
| `src/constants/estadoEvento.ts` | Máquina de transiciones + estados que bloquean sector |
| `src/utils/AppError.ts` | Error de negocio con `statusCode` y `code` |
| `src/utils/asyncHandler.ts` | Envuelve handlers async |
| `src/utils/response.ts` | `ok()` — forma única de respuesta exitosa |
| `src/utils/money.ts` | Conversión `Prisma.Decimal` ↔ string |
| `src/utils/jwt.ts` | Firma y verificación de tokens |
| `src/utils/hash.ts` | bcrypt |
| `src/middlewares/errorHandler.ts` | Traduce Zod/Prisma/AppError a JSON |
| `src/middlewares/notFound.ts` | 404 en JSON para rutas inexistentes |
| `src/middlewares/validate.ts` | Valida body/params/query con Zod |
| `src/middlewares/authenticate.ts` | Verifica JWT, puebla `req.user` |
| `src/middlewares/authorize.ts` | RBAC por rol |
| `src/middlewares/botOrJwt.ts` | Acepta `x-api-key` del bot o JWT |
| `src/dtos/*.dto.ts` | Esquemas Zod por módulo; fuente de verdad de los inputs |
| `src/services/*.service.ts` | Lógica de negocio + Prisma |
| `src/controllers/*.controller.ts` | req/res → service |
| `src/routes/*.routes.ts` | Enrutadores por módulo + `index.ts` |
| `src/app.ts` | Setup de Express, exporta la app sin escuchar |
| `src/server.ts` | Bootstrap: listen + shutdown |
| `tests/helpers/db.ts` | Reset de la base entre suites |
| `tests/helpers/auth.ts` | Fabrica usuarios y tokens para los tests |
| `tests/*.test.ts` | Integración sobre los caminos críticos |

---

## Task 1: Fundaciones — dependencias, env, errores y app de Express

Deja una app que arranca, responde `/api/v1/health` y devuelve errores en el formato acordado. Todo lo demás se monta encima.

**Files:**
- Modify: `package.json`
- Create: `src/config/env.ts`, `src/config/prisma.ts`
- Create: `src/utils/AppError.ts`, `src/utils/asyncHandler.ts`, `src/utils/response.ts`
- Create: `src/middlewares/errorHandler.ts`, `src/middlewares/notFound.ts`
- Create: `src/app.ts`, `src/server.ts`
- Create: `vitest.config.ts`, `tests/helpers/env.ts`
- Test: `tests/health.test.ts`

**Interfaces:**
- Consumes: nada (primera tarea).
- Produces:
  - `env` — objeto congelado con `NODE_ENV`, `PORT: number`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_SALT_ROUNDS: number`, `CORS_ORIGINS: string[]`, `BOT_API_KEY`
  - `prisma: PrismaClient`
  - `AppError` con `statusCode: number`, `code: string`, `details?: unknown` y estáticos `badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`
  - `asyncHandler(fn: RequestHandler): RequestHandler`
  - `ok<T>(res: Response, data: T, status?: number): void`
  - `errorHandler: ErrorRequestHandler`, `notFound: RequestHandler`
  - `app: Express` (exportación nombrada desde `src/app.ts`)

- [ ] **Step 1: Alinear dependencias con la spec**

Reemplazar en `package.json` `"zod": "^3.24.1"` por `"zod": "^4.0.0"` y agregar a `devDependencies`:

```json
"supertest": "^7.0.0",
"@types/supertest": "^6.0.2",
"vitest": "^2.1.8"
```

Agregar a `scripts`:

```json
"test": "vitest run",
"test:watch": "vitest"
```

Luego instalar:

```bash
npm install
```

- [ ] **Step 2: Escribir el test que falla**

`vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/helpers/env.ts'],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
```

`tests/helpers/env.ts` (variables mínimas para que `config/env.ts` valide en tests):

```ts
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT ?? '4001';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/revancha_test?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'secreto_de_test_con_mas_de_32_caracteres_ok';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.BCRYPT_SALT_ROUNDS = process.env.BCRYPT_SALT_ROUNDS ?? '4';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:3000';
process.env.BOT_API_KEY = process.env.BOT_API_KEY ?? 'api_key_de_test';
```

`tests/health.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';

describe('infraestructura HTTP', () => {
  it('responde el healthcheck', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });

  it('devuelve 404 en JSON con la forma de error acordada', async () => {
    const res = await request(app).get('/api/v1/ruta-inexistente');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(typeof res.body.error).toBe('string');
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `npx vitest run tests/health.test.ts`
Expected: FAIL — no se puede resolver `../src/app`.

- [ ] **Step 4: Implementar la configuración de entorno**

`src/config/env.ts`:

```ts
import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
  BOT_API_KEY: z.string().min(8, 'BOT_API_KEY debe tener al menos 8 caracteres'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const detalle = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Configuracion de entorno invalida:\n${detalle}`);
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
export type Env = typeof env;
```

`src/config/prisma.ts`:

```ts
import { PrismaClient } from '@prisma/client';
import { env } from './env';

export const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['warn', 'error'],
});
```

- [ ] **Step 5: Implementar utilidades de error y respuesta**

`src/utils/AppError.ts`:

```ts
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, code: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, AppError);
  }

  static badRequest(message: string, code = 'BAD_REQUEST', details?: unknown): AppError {
    return new AppError(400, message, code, details);
  }

  static unauthorized(message = 'Credenciales invalidas', code = 'UNAUTHORIZED'): AppError {
    return new AppError(401, message, code);
  }

  static forbidden(message = 'No tenes permisos para esta operacion', code = 'FORBIDDEN'): AppError {
    return new AppError(403, message, code);
  }

  static notFound(message: string, code = 'NOT_FOUND'): AppError {
    return new AppError(404, message, code);
  }

  static conflict(message: string, code = 'CONFLICT', details?: unknown): AppError {
    return new AppError(409, message, code, details);
  }

  static unprocessable(message: string, code = 'UNPROCESSABLE', details?: unknown): AppError {
    return new AppError(422, message, code, details);
  }
}
```

`src/utils/asyncHandler.ts`:

```ts
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
```

`src/utils/response.ts`:

```ts
import type { Response } from 'express';

export const ok = <T>(res: Response, data: T, status = 200): void => {
  res.status(status).json({ success: true, data });
};
```

- [ ] **Step 6: Implementar los middlewares de error**

`src/middlewares/notFound.ts`:

```ts
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

export const notFound: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Ruta no encontrada: ${req.method} ${req.originalUrl}`, 'ROUTE_NOT_FOUND'));
};
```

`src/middlewares/errorHandler.ts`:

```ts
import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

interface CuerpoError {
  success: false;
  error: string;
  details?: unknown;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    const cuerpo: CuerpoError = { success: false, error: 'Datos de entrada invalidos', details };
    res.status(422).json(cuerpo);
    return;
  }

  if (err instanceof AppError) {
    const cuerpo: CuerpoError = { success: false, error: err.message };
    if (err.details !== undefined) cuerpo.details = err.details;
    res.status(err.statusCode).json(cuerpo);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        success: false,
        error: 'Ya existe un registro con esos datos unicos',
        details: err.meta,
      } satisfies CuerpoError);
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ success: false, error: 'Registro inexistente' } satisfies CuerpoError);
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        success: false,
        error: 'La operacion viola una relacion existente',
      } satisfies CuerpoError);
      return;
    }
  }

  console.error('[error-no-controlado]', err);

  res.status(500).json({
    success: false,
    error: 'Error interno del servidor',
    ...(env.NODE_ENV === 'development' && err instanceof Error ? { details: err.message } : {}),
  } satisfies CuerpoError);
};
```

- [ ] **Step 7: Implementar `app.ts` y `server.ts`**

`src/app.ts`:

```ts
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { ok } from './utils/response';

export const app: Express = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origen no permitido por CORS: ${origin}`));
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

if (env.NODE_ENV !== 'test') {
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

app.get('/api/v1/health', (_req, res) => {
  ok(res, { status: 'ok' });
});

app.use(notFound);
app.use(errorHandler);
```

`src/server.ts`:

```ts
import { app } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

const server = app.listen(env.PORT, () => {
  console.log(`API La Revancha escuchando en http://localhost:${env.PORT}/api/v1`);
});

const shutdown = async (signal: string): Promise<void> => {
  console.log(`\n${signal} recibido, cerrando...`);
  server.close(() => {
    void prisma.$disconnect().then(() => process.exit(0));
  });
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
```

> Nota para el implementador: las rutas de los módulos se montan **antes** de `notFound` en tareas posteriores. `notFound` y `errorHandler` siempre van últimos, en ese orden.

- [ ] **Step 8: Correr el test y verificar que pasa**

Run: `npx vitest run tests/health.test.ts`
Expected: PASS — los 2 tests en verde.

- [ ] **Step 9: Verificar el tipado estricto**

Run: `npm run typecheck`
Expected: sin errores.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json vitest.config.ts src tests
git commit -m "feat: fundaciones de la app (env, errores, express, healthcheck)"
```

---

## Task 2: Esquema de datos y seed

**Files:**
- Create: `prisma/schema.prisma`, `prisma/seed.ts`
- Create: `tests/helpers/db.ts`
- Test: `tests/schema.test.ts`

**Interfaces:**
- Consumes: `prisma` de `src/config/prisma.ts`, `env` de `src/config/env.ts`.
- Produces:
  - Enums `RolUsuario`, `Sector`, `EstadoEvento`, `MetodoPago`, `OrigenEvento` exportados por `@prisma/client`
  - Modelos `User`, `Cliente`, `Evento`, `AlquilerPista`, `RecargaPista`, `ProductoBuffet`, `VentaBuffet`, `DetalleVentaBuffet`, `CierreCaja`
  - `resetDb(): Promise<void>` en `tests/helpers/db.ts`

- [ ] **Step 1: Escribir el test que falla**

`tests/helpers/db.ts`:

```ts
import { prisma } from '../../src/config/prisma';

/** Borra las tablas respetando el orden de las FK. */
export const resetDb = async (): Promise<void> => {
  await prisma.detalleVentaBuffet.deleteMany();
  await prisma.ventaBuffet.deleteMany();
  await prisma.cierreCaja.deleteMany();
  await prisma.recargaPista.deleteMany();
  await prisma.alquilerPista.deleteMany();
  await prisma.evento.deleteMany();
  await prisma.cliente.deleteMany();
  await prisma.productoBuffet.deleteMany();
  await prisma.user.deleteMany();
};
```

`tests/schema.test.ts`:

```ts
import { Prisma } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { resetDb } from './helpers/db';

describe('esquema de datos', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('persiste un evento con montos decimales sin perder centavos', async () => {
    const cliente = await prisma.cliente.create({
      data: { nombre: 'Ana Gomez', telefono: '+5493511234567' },
    });

    const evento = await prisma.evento.create({
      data: {
        clienteId: cliente.id,
        sector: 'PAINTBALL_HIDROGEL',
        fechaInicio: new Date('2026-09-01T18:00:00.000Z'),
        fechaFin: new Date('2026-09-01T20:00:00.000Z'),
        cantPersonas: 12,
        montoTotal: new Prisma.Decimal('45000.55'),
        montoSenia: new Prisma.Decimal('15000.25'),
        estado: 'LEAD',
        origen: 'BOT',
      },
    });

    expect(evento.montoTotal.toFixed(2)).toBe('45000.55');
    expect(evento.montoSenia.toFixed(2)).toBe('15000.25');
    expect(evento.origen).toBe('BOT');
  });

  it('rechaza dos clientes con el mismo telefono', async () => {
    await prisma.cliente.create({ data: { nombre: 'Uno', telefono: '+5493510000001' } });

    await expect(
      prisma.cliente.create({ data: { nombre: 'Dos', telefono: '+5493510000001' } }),
    ).rejects.toThrowError();
  });

  it('rechaza dos alquileres para el mismo evento', async () => {
    const cliente = await prisma.cliente.create({
      data: { nombre: 'Beto', telefono: '+5493510000002' },
    });
    const evento = await prisma.evento.create({
      data: {
        clienteId: cliente.id,
        sector: 'PAINTBALL_HIDROGEL',
        fechaInicio: new Date('2026-09-02T18:00:00.000Z'),
        fechaFin: new Date('2026-09-02T20:00:00.000Z'),
        cantPersonas: 8,
        montoTotal: new Prisma.Decimal('20000.00'),
        montoSenia: new Prisma.Decimal('0.00'),
      },
    });

    await prisma.alquilerPista.create({
      data: { eventoId: evento.id, marcadorasAsignadas: ['M-01', 'M-02'], municionInicial: 500 },
    });

    await expect(
      prisma.alquilerPista.create({
        data: { eventoId: evento.id, marcadorasAsignadas: ['M-03'], municionInicial: 100 },
      }),
    ).rejects.toThrowError();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/schema.test.ts`
Expected: FAIL — `prisma.cliente` no existe (el cliente aún no se generó).

- [ ] **Step 3: Escribir el schema de Prisma**

`prisma/schema.prisma`:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum RolUsuario {
  ADMIN
  OPERADOR
  CAJERO
}

enum Sector {
  FUTBOL
  PAINTBALL_HIDROGEL
  ZONA_GAMER
  QUINCHO_PILETA
}

enum EstadoEvento {
  LEAD
  COTIZADO
  RESERVA_CONFIRMADA
  EN_CURSO
  FINALIZADO
  CANCELADO
}

enum MetodoPago {
  EFECTIVO
  TRANSFERENCIA
  DEBITO
  CREDITO
}

enum OrigenEvento {
  PANEL
  BOT
}

model User {
  id           String       @id @default(uuid()) @db.Uuid
  nombre       String       @db.VarChar(120)
  email        String       @unique @db.VarChar(180)
  passwordHash String
  rol          RolUsuario   @default(OPERADOR)
  activo       Boolean      @default(true)
  createdAt    DateTime     @default(now())
  updatedAt    DateTime     @updatedAt

  ventas       VentaBuffet[]
  cierres      CierreCaja[]

  @@index([rol])
  @@map("users")
}

model Cliente {
  id        String   @id @default(uuid()) @db.Uuid
  nombre    String   @db.VarChar(120)
  telefono  String   @unique @db.VarChar(30)
  email     String?  @db.VarChar(180)
  createdAt DateTime @default(now())

  eventos   Evento[]

  @@map("clientes")
}

model Evento {
  id           String        @id @default(uuid()) @db.Uuid
  clienteId    String        @db.Uuid
  sector       Sector
  fechaInicio  DateTime
  fechaFin     DateTime
  cantPersonas Int
  montoTotal   Decimal       @default(0) @db.Decimal(10, 2)
  montoSenia   Decimal       @default(0) @db.Decimal(10, 2)
  estado       EstadoEvento  @default(LEAD)
  origen       OrigenEvento  @default(PANEL)
  notas        String?       @db.Text
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  cliente      Cliente       @relation(fields: [clienteId], references: [id], onDelete: Restrict)
  alquiler     AlquilerPista?

  @@index([sector, fechaInicio, fechaFin])
  @@index([estado])
  @@index([clienteId])
  @@map("eventos")
}

model AlquilerPista {
  id                  String         @id @default(uuid()) @db.Uuid
  eventoId            String         @unique @db.Uuid
  marcadorasAsignadas String[]
  municionInicial     Int
  createdAt           DateTime       @default(now())

  evento              Evento         @relation(fields: [eventoId], references: [id], onDelete: Restrict)
  recargas            RecargaPista[]

  @@map("alquileres_pista")
}

model RecargaPista {
  id           String        @id @default(uuid()) @db.Uuid
  alquilerId   String        @db.Uuid
  cantMunicion Int
  precioTotal  Decimal       @db.Decimal(10, 2)
  createdAt    DateTime      @default(now())

  alquiler     AlquilerPista @relation(fields: [alquilerId], references: [id], onDelete: Restrict)

  @@index([alquilerId])
  @@map("recargas_pista")
}

model ProductoBuffet {
  id          String               @id @default(uuid()) @db.Uuid
  nombre      String               @db.VarChar(120)
  categoria   String               @db.VarChar(60)
  precio      Decimal              @db.Decimal(10, 2)
  stockActual Int                  @default(0)
  stockMinimo Int                  @default(0)
  activo      Boolean              @default(true)
  createdAt   DateTime             @default(now())

  detalles    DetalleVentaBuffet[]

  @@index([activo])
  @@index([categoria])
  @@map("productos_buffet")
}

model VentaBuffet {
  id         String               @id @default(uuid()) @db.Uuid
  usuarioId  String               @db.Uuid
  metodoPago MetodoPago
  montoTotal Decimal              @db.Decimal(10, 2)
  createdAt  DateTime             @default(now())

  usuario    User                 @relation(fields: [usuarioId], references: [id], onDelete: Restrict)
  detalles   DetalleVentaBuffet[]

  @@index([usuarioId, createdAt])
  @@index([createdAt])
  @@map("ventas_buffet")
}

model DetalleVentaBuffet {
  id             String         @id @default(uuid()) @db.Uuid
  ventaId        String         @db.Uuid
  productoId     String         @db.Uuid
  cantidad       Int
  precioUnitario Decimal        @db.Decimal(10, 2)

  venta          VentaBuffet    @relation(fields: [ventaId], references: [id], onDelete: Cascade)
  producto       ProductoBuffet @relation(fields: [productoId], references: [id], onDelete: Restrict)

  @@index([ventaId])
  @@index([productoId])
  @@map("detalles_venta_buffet")
}

model CierreCaja {
  id            String   @id @default(uuid()) @db.Uuid
  usuarioId     String   @db.Uuid
  desde         DateTime
  hasta         DateTime
  totalEfectivo Decimal  @db.Decimal(10, 2)
  totalDigital  Decimal  @db.Decimal(10, 2)
  diferencia    Decimal  @db.Decimal(10, 2)
  observaciones String?  @db.Text
  createdAt     DateTime @default(now())

  usuario       User     @relation(fields: [usuarioId], references: [id], onDelete: Restrict)

  @@index([usuarioId, createdAt])
  @@map("cierres_caja")
}
```

- [ ] **Step 4: Crear la base de test y correr la migración**

```bash
createdb revancha_test || true
npx prisma migrate dev --name init
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/revancha_test?schema=public" npx prisma migrate deploy
```

> Si `createdb` no está disponible, crear la base `revancha_test` con el cliente de PostgreSQL que se use (psql, pgAdmin o Docker). Las variables de conexión salen de `.env`.

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npx vitest run tests/schema.test.ts`
Expected: PASS — los 3 tests en verde.

- [ ] **Step 6: Escribir el seed**

`prisma/seed.ts`:

```ts
import { Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const main = async (): Promise<void> => {
  const passwordHash = await bcrypt.hash('Revancha2026!', 10);

  await prisma.user.upsert({
    where: { email: 'admin@larevancha.com' },
    update: {},
    create: {
      nombre: 'Administrador',
      email: 'admin@larevancha.com',
      passwordHash,
      rol: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { email: 'cajero@larevancha.com' },
    update: {},
    create: {
      nombre: 'Cajero Buffet',
      email: 'cajero@larevancha.com',
      passwordHash,
      rol: 'CAJERO',
    },
  });

  const productos = [
    { nombre: 'Coca Cola 500ml', categoria: 'Bebidas', precio: '1800.00', stockActual: 48, stockMinimo: 12 },
    { nombre: 'Agua sin gas 500ml', categoria: 'Bebidas', precio: '1200.00', stockActual: 60, stockMinimo: 15 },
    { nombre: 'Hamburguesa completa', categoria: 'Comidas', precio: '6500.00', stockActual: 25, stockMinimo: 5 },
    { nombre: 'Papas fritas', categoria: 'Comidas', precio: '3500.00', stockActual: 30, stockMinimo: 8 },
    { nombre: 'Alfajor', categoria: 'Kiosco', precio: '1500.00', stockActual: 40, stockMinimo: 10 },
  ];

  for (const producto of productos) {
    const existente = await prisma.productoBuffet.findFirst({ where: { nombre: producto.nombre } });
    if (existente) continue;
    await prisma.productoBuffet.create({
      data: { ...producto, precio: new Prisma.Decimal(producto.precio) },
    });
  }

  console.log('Seed completado.');
};

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
```

- [ ] **Step 7: Correr el seed y verificar que carga**

Run: `npm run seed`
Expected: imprime "Seed completado." sin errores. Correrlo dos veces seguidas no debe duplicar productos ni fallar.

- [ ] **Step 8: Commit**

```bash
git add prisma tests
git commit -m "feat: esquema de datos completo, migracion inicial y seed"
```

---

## Task 3: Autenticación — JWT, login y `/me`

**Files:**
- Create: `src/utils/hash.ts`, `src/utils/jwt.ts`
- Create: `src/dtos/auth.dto.ts`
- Create: `src/middlewares/validate.ts`, `src/middlewares/authenticate.ts`
- Create: `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`
- Create: `src/routes/auth.routes.ts`, `src/routes/index.ts`
- Modify: `src/app.ts` (montar el router antes de `notFound`)
- Create: `tests/helpers/auth.ts`
- Test: `tests/auth.test.ts`

**Interfaces:**
- Consumes: `env`, `prisma`, `AppError`, `asyncHandler`, `ok`, modelo `User`.
- Produces:
  - `hashPassword(plain: string): Promise<string>`, `verifyPassword(plain: string, hash: string): Promise<boolean>`
  - `signToken(payload: { sub: string; rol: RolUsuario }): string`, `verifyToken(token: string): TokenPayload`
  - `TokenPayload = { sub: string; rol: RolUsuario }`
  - `validate(schemas: { body?: ZodType; params?: ZodType; query?: ZodType }): RequestHandler`
  - `authenticate: RequestHandler` — puebla `req.user: { id: string; rol: RolUsuario }`
  - `authService.login(input: LoginInput): Promise<{ token: string; user: UsuarioPublico }>`
  - `authService.perfil(userId: string): Promise<UsuarioPublico>`
  - `UsuarioPublico = { id, nombre, email, rol, createdAt }` — **sin** `passwordHash`
  - `router` de `src/routes/index.ts` montado en `/api/v1`
  - Helpers de test: `crearUsuario(rol, overrides?)`, `tokenPara(user)`

- [ ] **Step 1: Escribir el test que falla**

`tests/helpers/auth.ts`:

```ts
import type { RolUsuario, User } from '@prisma/client';
import { prisma } from '../../src/config/prisma';
import { hashPassword } from '../../src/utils/hash';
import { signToken } from '../../src/utils/jwt';

export const PASSWORD_DE_PRUEBA = 'Password123!';

export const crearUsuario = async (
  rol: RolUsuario,
  overrides: Partial<Pick<User, 'email' | 'nombre'>> = {},
): Promise<User> =>
  prisma.user.create({
    data: {
      nombre: overrides.nombre ?? `Usuario ${rol}`,
      email: overrides.email ?? `${rol.toLowerCase()}-${Date.now()}@larevancha.com`,
      passwordHash: await hashPassword(PASSWORD_DE_PRUEBA),
      rol,
    },
  });

export const tokenPara = (user: User): string => signToken({ sub: user.id, rol: user.rol });

export const authHeader = (user: User): [string, string] => ['Authorization', `Bearer ${tokenPara(user)}`];
```

`tests/auth.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { resetDb } from './helpers/db';
import { PASSWORD_DE_PRUEBA, authHeader, crearUsuario } from './helpers/auth';

describe('POST /api/v1/auth/login', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('devuelve token y usuario sin passwordHash', async () => {
    const user = await crearUsuario('ADMIN', { email: 'admin@larevancha.com' });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD_DE_PRUEBA });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.user.rol).toBe('ADMIN');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('devuelve el mismo 401 para email inexistente y password incorrecta', async () => {
    const user = await crearUsuario('OPERADOR', { email: 'operador@larevancha.com' });

    const passwordMala = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'PasswordEquivocada1!' });
    const emailInexistente = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nadie@larevancha.com', password: PASSWORD_DE_PRUEBA });

    expect(passwordMala.status).toBe(401);
    expect(emailInexistente.status).toBe(401);
    expect(passwordMala.body.error).toBe(emailInexistente.body.error);
  });

  it('rechaza un body invalido con 422 y detalle por campo', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'no-es-un-email' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.details)).toBe(true);
  });
});

describe('GET /api/v1/auth/me', () => {
  beforeEach(resetDb);

  it('devuelve el perfil del usuario autenticado', async () => {
    const user = await crearUsuario('CAJERO');

    const res = await request(app).get('/api/v1/auth/me').set(...authHeader(user));

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(user.id);
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  it('rechaza sin token y con token invalido', async () => {
    const sinToken = await request(app).get('/api/v1/auth/me');
    const tokenRoto = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer token.invalido.aca');

    expect(sinToken.status).toBe(401);
    expect(tokenRoto.status).toBe(401);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/auth.test.ts`
Expected: FAIL — no se resuelve `../src/utils/hash`.

- [ ] **Step 3: Implementar hash y JWT**

`src/utils/hash.ts`:

```ts
import bcrypt from 'bcryptjs';
import { env } from '../config/env';

export const hashPassword = (plain: string): Promise<string> =>
  bcrypt.hash(plain, env.BCRYPT_SALT_ROUNDS);

export const verifyPassword = (plain: string, hash: string): Promise<boolean> =>
  bcrypt.compare(plain, hash);
```

`src/utils/jwt.ts`:

```ts
import type { RolUsuario } from '@prisma/client';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from './AppError';

export interface TokenPayload {
  sub: string;
  rol: RolUsuario;
}

export const signToken = (payload: TokenPayload): string =>
  jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as SignOptions);

export const verifyToken = (token: string): TokenPayload => {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || !('rol' in decoded)) {
      throw AppError.unauthorized('Token invalido', 'INVALID_TOKEN');
    }
    return { sub: decoded.sub, rol: decoded.rol as RolUsuario };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthorized('Token invalido o expirado', 'INVALID_TOKEN');
  }
};
```

- [ ] **Step 4: Implementar los middlewares `validate` y `authenticate`**

`src/middlewares/validate.ts`:

```ts
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

interface EsquemasValidacion {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/** Valida y **reemplaza** las partes del request por su versión parseada y tipada. */
export const validate =
  (schemas: EsquemasValidacion): RequestHandler =>
  (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.params) req.params = schemas.params.parse(req.params) as Request['params'];
      if (schemas.query) req.query = schemas.query.parse(req.query) as Request['query'];
      next();
    } catch (error) {
      next(error);
    }
  };
```

`src/middlewares/authenticate.ts`:

```ts
import type { RolUsuario } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';
import { verifyToken } from '../utils/jwt';

export interface UsuarioAutenticado {
  id: string;
  rol: RolUsuario;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UsuarioAutenticado;
      isBot?: boolean;
    }
  }
}

export const extraerToken = (header: string | undefined): string | null => {
  if (!header) return null;
  const [esquema, token] = header.split(' ');
  if (esquema !== 'Bearer' || !token) return null;
  return token;
};

export const authenticate: RequestHandler = (req, _res, next) => {
  const token = extraerToken(req.headers.authorization);
  if (!token) {
    next(AppError.unauthorized('Falta el token de autenticacion', 'MISSING_TOKEN'));
    return;
  }
  const payload = verifyToken(token);
  req.user = { id: payload.sub, rol: payload.rol };
  next();
};
```

- [ ] **Step 5: Implementar DTO, service, controller y rutas**

`src/dtos/auth.dto.ts`:

```ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.email('Email invalido'),
  password: z.string().min(8, 'La password debe tener al menos 8 caracteres'),
});

export type LoginInput = z.infer<typeof loginSchema>;
```

`src/services/auth.service.ts`:

```ts
import type { RolUsuario, User } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { LoginInput } from '../dtos/auth.dto';
import { AppError } from '../utils/AppError';
import { verifyPassword } from '../utils/hash';
import { signToken } from '../utils/jwt';

export interface UsuarioPublico {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  createdAt: Date;
}

const aPublico = (user: User): UsuarioPublico => ({
  id: user.id,
  nombre: user.nombre,
  email: user.email,
  rol: user.rol,
  createdAt: user.createdAt,
});

export const login = async (
  input: LoginInput,
): Promise<{ token: string; user: UsuarioPublico }> => {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  // Mismo error para usuario inexistente, inactivo y password incorrecta:
  // distinguirlos filtraria que emails estan registrados.
  if (!user || !user.activo || !(await verifyPassword(input.password, user.passwordHash))) {
    throw AppError.unauthorized('Email o password incorrectos', 'INVALID_CREDENTIALS');
  }

  return { token: signToken({ sub: user.id, rol: user.rol }), user: aPublico(user) };
};

export const perfil = async (userId: string): Promise<UsuarioPublico> => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.activo) {
    throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  }
  return aPublico(user);
};
```

`src/controllers/auth.controller.ts`:

```ts
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as authService from '../services/auth.service';

export const login = asyncHandler(async (req, res) => {
  const resultado = await authService.login(req.body);
  ok(res, resultado);
});

export const me = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  const usuario = await authService.perfil(req.user.id);
  ok(res, usuario);
});
```

`src/routes/auth.routes.ts`:

```ts
import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { loginSchema } from '../dtos/auth.dto';
import { authenticate } from '../middlewares/authenticate';
import { validate } from '../middlewares/validate';

export const authRouter: Router = Router();

authRouter.post('/login', validate({ body: loginSchema }), authController.login);
authRouter.get('/me', authenticate, authController.me);
```

`src/routes/index.ts`:

```ts
import { Router } from 'express';
import { authRouter } from './auth.routes';

export const apiRouter: Router = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok' } });
});

apiRouter.use('/auth', authRouter);
```

- [ ] **Step 6: Montar el router en `app.ts`**

En `src/app.ts`, reemplazar el handler suelto de `/api/v1/health` por el router, dejando `notFound` y `errorHandler` al final:

```ts
import { apiRouter } from './routes';

// ...configuración de middlewares...

app.use('/api/v1', apiRouter);

app.use(notFound);
app.use(errorHandler);
```

Eliminar el import de `ok` en `app.ts` si queda sin uso (`noUnusedLocals` lo marca como error).

- [ ] **Step 7: Correr los tests y verificar que pasan**

Run: `npx vitest run tests/auth.test.ts tests/health.test.ts`
Expected: PASS — todos en verde, incluido el healthcheck que ahora sirve el router.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat: autenticacion con JWT, login y perfil"
```

---

## Task 4: RBAC y acceso del bot

**Files:**
- Create: `src/middlewares/authorize.ts`, `src/middlewares/botOrJwt.ts`
- Test: `tests/rbac.test.ts`

**Interfaces:**
- Consumes: `authenticate`, `UsuarioAutenticado`, `AppError`, `env.BOT_API_KEY`, `extraerToken`, `verifyToken`.
- Produces:
  - `authorize(...roles: RolUsuario[]): RequestHandler` — 403 si el rol no está en la lista
  - `botOrJwt: RequestHandler` — acepta `x-api-key` válida (marca `req.isBot = true`) o JWT (puebla `req.user`); 401 si no hay ninguno

- [ ] **Step 1: Escribir el test que falla**

`tests/rbac.test.ts`:

```ts
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authenticate } from '../src/middlewares/authenticate';
import { authorize } from '../src/middlewares/authorize';
import { botOrJwt } from '../src/middlewares/botOrJwt';
import { errorHandler } from '../src/middlewares/errorHandler';
import { signToken } from '../src/utils/jwt';

const appDePrueba = (): express.Express => {
  const test = express();
  test.use(express.json());
  test.get('/solo-admin', authenticate, authorize('ADMIN'), (_req, res) => {
    res.json({ success: true, data: { ok: true } });
  });
  test.post('/bot-o-jwt', botOrJwt, (req, res) => {
    res.json({ success: true, data: { isBot: req.isBot === true } });
  });
  test.use(errorHandler);
  return test;
};

describe('authorize', () => {
  it('deja pasar al rol permitido y rechaza al resto con 403', async () => {
    const app = appDePrueba();
    const tokenAdmin = signToken({ sub: '11111111-1111-1111-1111-111111111111', rol: 'ADMIN' });
    const tokenCajero = signToken({ sub: '22222222-2222-2222-2222-222222222222', rol: 'CAJERO' });

    const admin = await request(app).get('/solo-admin').set('Authorization', `Bearer ${tokenAdmin}`);
    const cajero = await request(app).get('/solo-admin').set('Authorization', `Bearer ${tokenCajero}`);

    expect(admin.status).toBe(200);
    expect(cajero.status).toBe(403);
    expect(cajero.body.success).toBe(false);
  });
});

describe('botOrJwt', () => {
  it('acepta la api key del bot y marca el request como bot', async () => {
    const res = await request(appDePrueba())
      .post('/bot-o-jwt')
      .set('x-api-key', process.env.BOT_API_KEY as string)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.isBot).toBe(true);
  });

  it('acepta un JWT valido y no lo marca como bot', async () => {
    const token = signToken({ sub: '33333333-3333-3333-3333-333333333333', rol: 'OPERADOR' });

    const res = await request(appDePrueba())
      .post('/bot-o-jwt')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.isBot).toBe(false);
  });

  it('rechaza sin credenciales y con api key incorrecta', async () => {
    const sinNada = await request(appDePrueba()).post('/bot-o-jwt').send({});
    const keyMala = await request(appDePrueba())
      .post('/bot-o-jwt')
      .set('x-api-key', 'key-que-no-es')
      .send({});

    expect(sinNada.status).toBe(401);
    expect(keyMala.status).toBe(401);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/rbac.test.ts`
Expected: FAIL — no se resuelve `../src/middlewares/authorize`.

- [ ] **Step 3: Implementar `authorize`**

`src/middlewares/authorize.ts`:

```ts
import type { RolUsuario } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

export const authorize =
  (...roles: RolUsuario[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) {
      next(AppError.unauthorized('Falta autenticacion', 'MISSING_AUTH'));
      return;
    }
    if (!roles.includes(req.user.rol)) {
      next(AppError.forbidden(`El rol ${req.user.rol} no puede realizar esta operacion`));
      return;
    }
    next();
  };
```

- [ ] **Step 4: Implementar `botOrJwt`**

`src/middlewares/botOrJwt.ts`:

```ts
import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { extraerToken } from './authenticate';
import { verifyToken } from '../utils/jwt';

/** Comparación en tiempo constante: un `===` filtra la clave por timing. */
const apiKeyValida = (recibida: string): boolean => {
  const esperada = Buffer.from(env.BOT_API_KEY);
  const actual = Buffer.from(recibida);
  if (esperada.length !== actual.length) return false;
  return timingSafeEqual(esperada, actual);
};

export const botOrJwt: RequestHandler = (req, _res, next) => {
  const apiKey = req.headers['x-api-key'];

  if (typeof apiKey === 'string' && apiKey.length > 0) {
    if (!apiKeyValida(apiKey)) {
      next(AppError.unauthorized('API key invalida', 'INVALID_API_KEY'));
      return;
    }
    req.isBot = true;
    next();
    return;
  }

  const token = extraerToken(req.headers.authorization);
  if (!token) {
    next(AppError.unauthorized('Se requiere JWT o api key del bot', 'MISSING_CREDENTIALS'));
    return;
  }

  const payload = verifyToken(token);
  req.user = { id: payload.sub, rol: payload.rol };
  req.isBot = false;
  next();
};
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npx vitest run tests/rbac.test.ts`
Expected: PASS — los 4 tests en verde.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: RBAC por rol y autenticacion del bot por api key"
```

---

## Task 5: CRM & Eventos

El módulo más denso: disponibilidad por solapamiento, máquina de estados y creación desde dos orígenes distintos.

**Files:**
- Create: `src/constants/estadoEvento.ts`
- Create: `src/dtos/common.dto.ts`, `src/dtos/evento.dto.ts`
- Create: `src/services/evento.service.ts`, `src/controllers/evento.controller.ts`
- Create: `src/routes/evento.routes.ts`
- Modify: `src/routes/index.ts` (montar `/events`)
- Modify: `src/utils/money.ts` (crear)
- Test: `tests/eventos.test.ts`

**Interfaces:**
- Consumes: `prisma`, `AppError`, `asyncHandler`, `ok`, `validate`, `authenticate`, `authorize`, `botOrJwt`.
- Produces:
  - `TRANSICIONES: Record<EstadoEvento, EstadoEvento[]>`, `ESTADOS_QUE_BLOQUEAN: EstadoEvento[]`, `esTransicionValida(desde, hacia): boolean`
  - `toMoney(valor: Prisma.Decimal): string` en `src/utils/money.ts`
  - `eventoService.listar(filtros)`, `eventoService.crear(input, origen)`, `eventoService.disponibilidad(query)`, `eventoService.cambiarEstado(id, nuevoEstado)`
  - `EventoPublico` — evento con `montoTotal`/`montoSenia` como string y `cliente` embebido

- [ ] **Step 1: Escribir el test que falla**

`tests/eventos.test.ts`:

```ts
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const INICIO = '2026-09-10T18:00:00.000Z';
const FIN = '2026-09-10T20:00:00.000Z';

const crearEvento = async (estado: 'LEAD' | 'RESERVA_CONFIRMADA') => {
  const cliente = await prisma.cliente.create({
    data: { nombre: 'Cliente Test', telefono: `+54935100${Math.floor(Math.random() * 100000)}` },
  });
  return prisma.evento.create({
    data: {
      clienteId: cliente.id,
      sector: 'FUTBOL',
      fechaInicio: new Date(INICIO),
      fechaFin: new Date(FIN),
      cantPersonas: 10,
      montoTotal: new Prisma.Decimal('30000.00'),
      montoSenia: new Prisma.Decimal('10000.00'),
      estado,
    },
  });
};

describe('GET /api/v1/events/availability', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('es publico y marca ocupado cuando hay una reserva confirmada solapada', async () => {
    await crearEvento('RESERVA_CONFIRMADA');

    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'FUTBOL', fechaInicio: '2026-09-10T19:00:00.000Z', fechaFin: '2026-09-10T21:00:00.000Z' });

    expect(res.status).toBe(200);
    expect(res.body.data.disponible).toBe(false);
    expect(res.body.data.conflictos).toHaveLength(1);
  });

  it('no bloquea el sector por un LEAD solapado', async () => {
    await crearEvento('LEAD');

    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'FUTBOL', fechaInicio: INICIO, fechaFin: FIN });

    expect(res.body.data.disponible).toBe(true);
  });

  it('marca disponible otro sector en el mismo horario', async () => {
    await crearEvento('RESERVA_CONFIRMADA');

    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'ZONA_GAMER', fechaInicio: INICIO, fechaFin: FIN });

    expect(res.body.data.disponible).toBe(true);
  });

  it('rechaza un rango invertido con 422', async () => {
    const res = await request(app)
      .get('/api/v1/events/availability')
      .query({ sector: 'FUTBOL', fechaInicio: FIN, fechaFin: INICIO });

    expect(res.status).toBe(422);
  });
});

describe('POST /api/v1/events', () => {
  beforeEach(resetDb);

  it('el bot crea un lead con la api key y queda marcado como BOT', async () => {
    const res = await request(app)
      .post('/api/v1/events')
      .set('x-api-key', process.env.BOT_API_KEY as string)
      .send({
        cliente: { nombre: 'Juan Bot', telefono: '+5493511111111' },
        sector: 'PAINTBALL_HIDROGEL',
        fechaInicio: INICIO,
        fechaFin: FIN,
        cantPersonas: 8,
        estado: 'RESERVA_CONFIRMADA',
        montoTotal: '99999.00',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.origen).toBe('BOT');
    // El bot no confirma reservas ni fija montos, sin importar lo que mande.
    expect(res.body.data.estado).toBe('LEAD');
    expect(res.body.data.montoTotal).toBe('0.00');
  });

  it('reutiliza el cliente existente al repetir el telefono', async () => {
    const payload = {
      cliente: { nombre: 'Repetido', telefono: '+5493512222222' },
      sector: 'QUINCHO_PILETA',
      fechaInicio: INICIO,
      fechaFin: FIN,
      cantPersonas: 20,
    };

    await request(app).post('/api/v1/events').set('x-api-key', process.env.BOT_API_KEY as string).send(payload);
    await request(app).post('/api/v1/events').set('x-api-key', process.env.BOT_API_KEY as string).send(payload);

    expect(await prisma.cliente.count({ where: { telefono: payload.cliente.telefono } })).toBe(1);
    expect(await prisma.evento.count()).toBe(2);
  });

  it('rechaza crear una reserva confirmada sobre un sector ya ocupado', async () => {
    await crearEvento('RESERVA_CONFIRMADA');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/events')
      .set(...authHeader(operador))
      .send({
        cliente: { nombre: 'Tarde', telefono: '+5493513333333' },
        sector: 'FUTBOL',
        fechaInicio: INICIO,
        fechaFin: FIN,
        cantPersonas: 10,
        estado: 'RESERVA_CONFIRMADA',
      });

    expect(res.status).toBe(409);
  });

  it('rechaza al CAJERO con 403', async () => {
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/events')
      .set(...authHeader(cajero))
      .send({
        cliente: { nombre: 'X', telefono: '+5493514444444' },
        sector: 'FUTBOL',
        fechaInicio: INICIO,
        fechaFin: FIN,
        cantPersonas: 5,
      });

    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/v1/events/:id/status', () => {
  beforeEach(resetDb);

  it('acepta una transicion valida', async () => {
    const evento = await crearEvento('LEAD');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .patch(`/api/v1/events/${evento.id}/status`)
      .set(...authHeader(operador))
      .send({ estado: 'COTIZADO' });

    expect(res.status).toBe(200);
    expect(res.body.data.estado).toBe('COTIZADO');
  });

  it('rechaza una transicion invalida con 409', async () => {
    const evento = await crearEvento('LEAD');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .patch(`/api/v1/events/${evento.id}/status`)
      .set(...authHeader(operador))
      .send({ estado: 'FINALIZADO' });

    expect(res.status).toBe(409);
    expect(await prisma.evento.findUniqueOrThrow({ where: { id: evento.id } })).toMatchObject({
      estado: 'LEAD',
    });
  });

  it('rechaza confirmar si el sector se ocupo mientras tanto', async () => {
    const aConfirmar = await crearEvento('COTIZADO');
    await crearEvento('RESERVA_CONFIRMADA');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .patch(`/api/v1/events/${aConfirmar.id}/status`)
      .set(...authHeader(operador))
      .send({ estado: 'RESERVA_CONFIRMADA' });

    expect(res.status).toBe(409);
  });
});

describe('GET /api/v1/events', () => {
  beforeEach(resetDb);

  it('filtra por rango de fechas y estado', async () => {
    await crearEvento('LEAD');
    await crearEvento('RESERVA_CONFIRMADA');
    const admin = await crearUsuario('ADMIN');

    const res = await request(app)
      .get('/api/v1/events')
      .query({ startDate: '2026-09-01T00:00:00.000Z', endDate: '2026-09-30T00:00:00.000Z', estado: 'LEAD' })
      .set(...authHeader(admin));

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].estado).toBe('LEAD');
    expect(res.body.data.total).toBe(1);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/eventos.test.ts`
Expected: FAIL — 404 en todas las rutas de `/events`.

- [ ] **Step 3: Implementar constantes y utilidad de dinero**

`src/constants/estadoEvento.ts`:

```ts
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
```

`src/utils/money.ts`:

```ts
import { Prisma } from '@prisma/client';

/** Serializa a string: un monto que pasa por float pierde centavos. */
export const toMoney = (valor: Prisma.Decimal): string => valor.toFixed(2);

export const aDecimal = (valor: string | number): Prisma.Decimal => new Prisma.Decimal(valor);
```

- [ ] **Step 4: Implementar los DTOs**

`src/dtos/common.dto.ts`:

```ts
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
```

`src/dtos/evento.dto.ts`:

```ts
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
```

- [ ] **Step 5: Implementar el service de eventos**

`src/services/evento.service.ts`:

```ts
import { type Cliente, type Evento, type EstadoEvento, Prisma, type Sector } from '@prisma/client';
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
  origen: string;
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
```

- [ ] **Step 6: Implementar controller y rutas**

`src/controllers/evento.controller.ts`:

```ts
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as eventoService from '../services/evento.service';

export const disponibilidad = asyncHandler(async (req, res) => {
  ok(res, await eventoService.disponibilidad(req.query as never));
});

export const crear = asyncHandler(async (req, res) => {
  const origen = req.isBot === true ? 'BOT' : 'PANEL';
  ok(res, await eventoService.crear(req.body, origen), 201);
});

export const listar = asyncHandler(async (req, res) => {
  ok(res, await eventoService.listar(req.query as never));
});

export const cambiarEstado = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!id) throw AppError.badRequest('Falta el id del evento', 'MISSING_ID');
  ok(res, await eventoService.cambiarEstado(id, req.body));
});
```

`src/routes/evento.routes.ts`:

```ts
import { Router } from 'express';
import * as eventoController from '../controllers/evento.controller';
import { uuidParamSchema } from '../dtos/common.dto';
import {
  cambiarEstadoSchema,
  crearEventoSchema,
  disponibilidadQuerySchema,
  listarEventosQuerySchema,
} from '../dtos/evento.dto';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { botOrJwt } from '../middlewares/botOrJwt';
import { validate } from '../middlewares/validate';

export const eventoRouter: Router = Router();

// Publico: lo consulta el bot antes de ofrecer un horario.
eventoRouter.get(
  '/availability',
  validate({ query: disponibilidadQuerySchema }),
  eventoController.disponibilidad,
);

// Panel (JWT) o bot (api key). El origen decide que campos se respetan.
eventoRouter.post(
  '/',
  botOrJwt,
  (req, _res, next) => {
    if (req.isBot === true) {
      next();
      return;
    }
    authorize('ADMIN', 'OPERADOR')(req, _res, next);
  },
  validate({ body: crearEventoSchema }),
  eventoController.crear,
);

eventoRouter.get(
  '/',
  authenticate,
  authorize('ADMIN', 'OPERADOR'),
  validate({ query: listarEventosQuerySchema }),
  eventoController.listar,
);

eventoRouter.patch(
  '/:id/status',
  authenticate,
  authorize('ADMIN', 'OPERADOR'),
  validate({ params: uuidParamSchema, body: cambiarEstadoSchema }),
  eventoController.cambiarEstado,
);
```

En `src/routes/index.ts` agregar:

```ts
import { eventoRouter } from './evento.routes';

apiRouter.use('/events', eventoRouter);
```

- [ ] **Step 7: Correr los tests y verificar que pasan**

Run: `npx vitest run tests/eventos.test.ts`
Expected: PASS — los 11 tests en verde.

- [ ] **Step 8: Verificar el tipado**

Run: `npm run typecheck`
Expected: sin errores.

- [ ] **Step 9: Commit**

```bash
git add src tests
git commit -m "feat: modulo CRM de eventos con disponibilidad y maquina de estados"
```

---

## Task 6: Pista & Alquileres

**Files:**
- Create: `src/dtos/rental.dto.ts`
- Create: `src/services/rental.service.ts`, `src/controllers/rental.controller.ts`
- Create: `src/routes/rental.routes.ts`
- Modify: `src/routes/index.ts` (montar `/rentals`)
- Test: `tests/rentals.test.ts`

**Interfaces:**
- Consumes: `prisma`, `AppError`, `asyncHandler`, `ok`, `validate`, `authenticate`, `authorize`, `toMoney`, `aDecimal`, `uuidParamSchema`, `montoSchema`.
- Produces:
  - `rentalService.asignar(input: AsignarInput): Promise<AlquilerPublico>`
  - `rentalService.recargar(alquilerId: string, input: RecargaInput): Promise<AlquilerPublico>`
  - `AlquilerPublico = { id, eventoId, marcadorasAsignadas: string[], municionInicial: number, municionTotal: number, recargas: Array<{ id, cantMunicion, precioTotal: string, createdAt }>, createdAt }`

- [ ] **Step 1: Escribir el test que falla**

`tests/rentals.test.ts`:

```ts
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const crearEventoPaintball = async (sector: 'PAINTBALL_HIDROGEL' | 'FUTBOL' = 'PAINTBALL_HIDROGEL') => {
  const cliente = await prisma.cliente.create({
    data: { nombre: 'Pista Test', telefono: `+54935109${Math.floor(Math.random() * 100000)}` },
  });
  return prisma.evento.create({
    data: {
      clienteId: cliente.id,
      sector,
      fechaInicio: new Date('2026-10-01T18:00:00.000Z'),
      fechaFin: new Date('2026-10-01T20:00:00.000Z'),
      cantPersonas: 10,
      montoTotal: new Prisma.Decimal('50000.00'),
      montoSenia: new Prisma.Decimal('0.00'),
      estado: 'RESERVA_CONFIRMADA',
    },
  });
};

describe('POST /api/v1/rentals/assign', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('asigna marcadoras y municion inicial al evento', async () => {
    const evento = await crearEventoPaintball();
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send({ eventoId: evento.id, marcadorasAsignadas: ['M-01', 'M-02', 'M-03'], municionInicial: 900 });

    expect(res.status).toBe(201);
    expect(res.body.data.marcadorasAsignadas).toEqual(['M-01', 'M-02', 'M-03']);
    expect(res.body.data.municionTotal).toBe(900);
  });

  it('rechaza con 409 si el evento ya tiene un alquiler', async () => {
    const evento = await crearEventoPaintball();
    const operador = await crearUsuario('OPERADOR');
    const payload = { eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 300 };

    await request(app).post('/api/v1/rentals/assign').set(...authHeader(operador)).send(payload);
    const segunda = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send(payload);

    expect(segunda.status).toBe(409);
  });

  it('rechaza con 422 un evento que no es de paintball', async () => {
    const evento = await crearEventoPaintball('FUTBOL');
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send({ eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 300 });

    expect(res.status).toBe(422);
  });

  it('rechaza con 404 un evento inexistente', async () => {
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/rentals/assign')
      .set(...authHeader(operador))
      .send({
        eventoId: '99999999-9999-9999-9999-999999999999',
        marcadorasAsignadas: ['M-01'],
        municionInicial: 300,
      });

    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/rentals/:id/recharge', () => {
  beforeEach(resetDb);

  it('acumula recargas en el historial y suma la municion total', async () => {
    const evento = await crearEventoPaintball();
    const operador = await crearUsuario('OPERADOR');
    const alquiler = await prisma.alquilerPista.create({
      data: { eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 500 },
    });

    await request(app)
      .post(`/api/v1/rentals/${alquiler.id}/recharge`)
      .set(...authHeader(operador))
      .send({ cantMunicion: 200, precioTotal: '3500.50' });

    const res = await request(app)
      .post(`/api/v1/rentals/${alquiler.id}/recharge`)
      .set(...authHeader(operador))
      .send({ cantMunicion: 100, precioTotal: '1800.25' });

    expect(res.status).toBe(201);
    expect(res.body.data.recargas).toHaveLength(2);
    expect(res.body.data.municionTotal).toBe(800);
    expect(res.body.data.recargas[0].precioTotal).toBe('3500.50');
  });

  it('rechaza al CAJERO con 403', async () => {
    const evento = await crearEventoPaintball();
    const cajero = await crearUsuario('CAJERO');
    const alquiler = await prisma.alquilerPista.create({
      data: { eventoId: evento.id, marcadorasAsignadas: ['M-01'], municionInicial: 500 },
    });

    const res = await request(app)
      .post(`/api/v1/rentals/${alquiler.id}/recharge`)
      .set(...authHeader(cajero))
      .send({ cantMunicion: 100, precioTotal: '1800.00' });

    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/rentals.test.ts`
Expected: FAIL — 404 en las rutas de `/rentals`.

- [ ] **Step 3: Implementar el DTO**

`src/dtos/rental.dto.ts`:

```ts
import { z } from 'zod';
import { montoSchema } from './common.dto';

export const asignarSchema = z.object({
  eventoId: z.uuid('eventoId debe ser un UUID valido'),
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
```

- [ ] **Step 4: Implementar el service**

`src/services/rental.service.ts`:

```ts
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
```

- [ ] **Step 5: Implementar controller y rutas**

`src/controllers/rental.controller.ts`:

```ts
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as rentalService from '../services/rental.service';

export const asignar = asyncHandler(async (req, res) => {
  ok(res, await rentalService.asignar(req.body), 201);
});

export const recargar = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!id) throw AppError.badRequest('Falta el id del alquiler', 'MISSING_ID');
  ok(res, await rentalService.recargar(id, req.body), 201);
});
```

`src/routes/rental.routes.ts`:

```ts
import { Router } from 'express';
import * as rentalController from '../controllers/rental.controller';
import { uuidParamSchema } from '../dtos/common.dto';
import { asignarSchema, recargaSchema } from '../dtos/rental.dto';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';

export const rentalRouter: Router = Router();

rentalRouter.use(authenticate, authorize('ADMIN', 'OPERADOR'));

rentalRouter.post('/assign', validate({ body: asignarSchema }), rentalController.asignar);
rentalRouter.post(
  '/:id/recharge',
  validate({ params: uuidParamSchema, body: recargaSchema }),
  rentalController.recargar,
);
```

En `src/routes/index.ts` agregar:

```ts
import { rentalRouter } from './rental.routes';

apiRouter.use('/rentals', rentalRouter);
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

Run: `npx vitest run tests/rentals.test.ts`
Expected: PASS — los 6 tests en verde.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat: modulo de pista con asignacion de marcadoras y recargas"
```

---

## Task 7: POS Buffet — productos y venta atómica

El corazón del riesgo: la venta descuenta stock. Si esto no es atómico, el buffet vende lo que no tiene.

**Files:**
- Create: `src/dtos/pos.dto.ts`
- Create: `src/services/pos.service.ts`, `src/controllers/pos.controller.ts`
- Create: `src/routes/pos.routes.ts`
- Modify: `src/routes/index.ts` (montar `/pos`)
- Test: `tests/pos.test.ts`

**Interfaces:**
- Consumes: `prisma`, `AppError`, `asyncHandler`, `ok`, `validate`, `authenticate`, `authorize`, `toMoney`, `Prisma.Decimal`.
- Produces:
  - `posService.listarProductos(): Promise<ProductoPublico[]>`
  - `posService.registrarVenta(usuarioId: string, input: VentaInput): Promise<VentaPublica>`
  - `ProductoPublico = { id, nombre, categoria, precio: string, stockActual, stockMinimo, bajoStock: boolean }`
  - `VentaPublica = { id, metodoPago, montoTotal: string, createdAt, detalles: Array<{ productoId, nombre, cantidad, precioUnitario: string, subtotal: string }> }`

- [ ] **Step 1: Escribir el test que falla**

`tests/pos.test.ts`:

```ts
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const crearProducto = async (
  nombre: string,
  precio: string,
  stockActual: number,
  extras: { activo?: boolean; stockMinimo?: number } = {},
) =>
  prisma.productoBuffet.create({
    data: {
      nombre,
      categoria: 'Bebidas',
      precio: new Prisma.Decimal(precio),
      stockActual,
      stockMinimo: extras.stockMinimo ?? 5,
      activo: extras.activo ?? true,
    },
  });

describe('GET /api/v1/pos/products', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('devuelve solo productos activos con precio en string y flag de bajo stock', async () => {
    await crearProducto('Coca 500', '1800.50', 3, { stockMinimo: 10 });
    await crearProducto('Producto viejo', '1000.00', 20, { activo: false });
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app).get('/api/v1/pos/products').set(...authHeader(cajero));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].precio).toBe('1800.50');
    expect(res.body.data[0].bajoStock).toBe(true);
  });
});

describe('POST /api/v1/pos/sales', () => {
  beforeEach(resetDb);

  it('registra la venta, calcula el total con el precio del servidor y descuenta stock', async () => {
    const producto = await crearProducto('Coca 500', '1800.50', 10);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({
        metodoPago: 'EFECTIVO',
        items: [{ productoId: producto.id, cantidad: 3 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.montoTotal).toBe('5401.50');
    expect(res.body.data.detalles[0].precioUnitario).toBe('1800.50');

    const actualizado = await prisma.productoBuffet.findUniqueOrThrow({ where: { id: producto.id } });
    expect(actualizado.stockActual).toBe(7);
  });

  it('rechaza con 409 si no alcanza el stock y no descuenta nada', async () => {
    const producto = await crearProducto('Agua', '1200.00', 2);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({ metodoPago: 'DEBITO', items: [{ productoId: producto.id, cantidad: 5 }] });

    expect(res.status).toBe(409);
    const actualizado = await prisma.productoBuffet.findUniqueOrThrow({ where: { id: producto.id } });
    expect(actualizado.stockActual).toBe(2);
    expect(await prisma.ventaBuffet.count()).toBe(0);
  });

  it('es atomica: si el segundo item falla, el primero no se descuenta', async () => {
    const conStock = await crearProducto('Alfajor', '1500.00', 20);
    const sinStock = await crearProducto('Hamburguesa', '6500.00', 1);
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({
        metodoPago: 'EFECTIVO',
        items: [
          { productoId: conStock.id, cantidad: 2 },
          { productoId: sinStock.id, cantidad: 4 },
        ],
      });

    expect(res.status).toBe(409);
    expect((await prisma.productoBuffet.findUniqueOrThrow({ where: { id: conStock.id } })).stockActual).toBe(20);
    expect(await prisma.detalleVentaBuffet.count()).toBe(0);
    expect(await prisma.ventaBuffet.count()).toBe(0);
  });

  it('rechaza vender un producto inactivo', async () => {
    const producto = await crearProducto('Descontinuado', '900.00', 50, { activo: false });
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({ metodoPago: 'EFECTIVO', items: [{ productoId: producto.id, cantidad: 1 }] });

    expect(res.status).toBe(422);
  });

  it('rechaza una venta sin items con 422', async () => {
    const cajero = await crearUsuario('CAJERO');

    const res = await request(app)
      .post('/api/v1/pos/sales')
      .set(...authHeader(cajero))
      .send({ metodoPago: 'EFECTIVO', items: [] });

    expect(res.status).toBe(422);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/pos.test.ts`
Expected: FAIL — 404 en las rutas de `/pos`.

- [ ] **Step 3: Implementar el DTO**

`src/dtos/pos.dto.ts`:

```ts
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
```

> Nota: el body de la venta **no** acepta precios. El precio unitario lo pone el servidor; si viniera del cliente, cualquiera podría venderse una hamburguesa a $1.

- [ ] **Step 4: Implementar el service de POS**

`src/services/pos.service.ts`:

```ts
import { type MetodoPago, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { VentaInput } from '../dtos/pos.dto';
import { AppError } from '../utils/AppError';
import { toMoney } from '../utils/money';

export interface ProductoPublico {
  id: string;
  nombre: string;
  categoria: string;
  precio: string;
  stockActual: number;
  stockMinimo: number;
  bajoStock: boolean;
}

export interface VentaPublica {
  id: string;
  metodoPago: MetodoPago;
  montoTotal: string;
  createdAt: Date;
  detalles: Array<{
    productoId: string;
    nombre: string;
    cantidad: number;
    precioUnitario: string;
    subtotal: string;
  }>;
}

export const listarProductos = async (): Promise<ProductoPublico[]> => {
  const productos = await prisma.productoBuffet.findMany({
    where: { activo: true },
    orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
  });

  return productos.map((producto) => ({
    id: producto.id,
    nombre: producto.nombre,
    categoria: producto.categoria,
    precio: toMoney(producto.precio),
    stockActual: producto.stockActual,
    stockMinimo: producto.stockMinimo,
    bajoStock: producto.stockActual <= producto.stockMinimo,
  }));
};

export const registrarVenta = async (
  usuarioId: string,
  input: VentaInput,
): Promise<VentaPublica> => {
  // Un mismo producto repetido en dos items se consolida: si no, el segundo
  // updateMany podria pasar el chequeo con stock que el primero ya reservo.
  const consolidados = new Map<string, number>();
  for (const item of input.items) {
    consolidados.set(item.productoId, (consolidados.get(item.productoId) ?? 0) + item.cantidad);
  }

  const venta = await prisma.$transaction(async (tx) => {
    const productos = await tx.productoBuffet.findMany({
      where: { id: { in: [...consolidados.keys()] } },
    });

    if (productos.length !== consolidados.size) {
      throw AppError.notFound('Alguno de los productos no existe', 'PRODUCTO_NOT_FOUND');
    }

    const inactivo = productos.find((producto) => !producto.activo);
    if (inactivo) {
      throw AppError.unprocessable(
        `El producto "${inactivo.nombre}" no esta activo`,
        'PRODUCTO_INACTIVO',
      );
    }

    let montoTotal = new Prisma.Decimal(0);
    const detalles: Prisma.DetalleVentaBuffetCreateManyVentaInput[] = [];

    for (const producto of productos) {
      const cantidad = consolidados.get(producto.id) as number;

      // Escritura condicional: si otro cajero se adelanto, count === 0 y
      // la transaccion entera se revierte. El chequeo lo hace la base, no un if.
      const { count } = await tx.productoBuffet.updateMany({
        where: { id: producto.id, stockActual: { gte: cantidad } },
        data: { stockActual: { decrement: cantidad } },
      });

      if (count !== 1) {
        throw AppError.conflict(
          `Stock insuficiente de "${producto.nombre}" (disponible: ${producto.stockActual}, pedido: ${cantidad})`,
          'STOCK_INSUFICIENTE',
          { productoId: producto.id, disponible: producto.stockActual, solicitado: cantidad },
        );
      }

      montoTotal = montoTotal.plus(producto.precio.times(cantidad));
      detalles.push({ productoId: producto.id, cantidad, precioUnitario: producto.precio });
    }

    return tx.ventaBuffet.create({
      data: {
        usuarioId,
        metodoPago: input.metodoPago,
        montoTotal,
        detalles: { createMany: { data: detalles } },
      },
      include: { detalles: { include: { producto: true } } },
    });
  });

  return {
    id: venta.id,
    metodoPago: venta.metodoPago,
    montoTotal: toMoney(venta.montoTotal),
    createdAt: venta.createdAt,
    detalles: venta.detalles.map((detalle) => ({
      productoId: detalle.productoId,
      nombre: detalle.producto.nombre,
      cantidad: detalle.cantidad,
      precioUnitario: toMoney(detalle.precioUnitario),
      subtotal: toMoney(detalle.precioUnitario.times(detalle.cantidad)),
    })),
  };
};
```

- [ ] **Step 5: Implementar controller y rutas**

`src/controllers/pos.controller.ts`:

```ts
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';
import * as posService from '../services/pos.service';

export const listarProductos = asyncHandler(async (_req, res) => {
  ok(res, await posService.listarProductos());
});

export const registrarVenta = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  ok(res, await posService.registrarVenta(req.user.id, req.body), 201);
});
```

`src/routes/pos.routes.ts`:

```ts
import { Router } from 'express';
import * as posController from '../controllers/pos.controller';
import { ventaSchema } from '../dtos/pos.dto';
import { authenticate } from '../middlewares/authenticate';
import { validate } from '../middlewares/validate';

export const posRouter: Router = Router();

posRouter.use(authenticate);

posRouter.get('/products', posController.listarProductos);
posRouter.post('/sales', validate({ body: ventaSchema }), posController.registrarVenta);
```

En `src/routes/index.ts` agregar:

```ts
import { posRouter } from './pos.routes';

apiRouter.use('/pos', posRouter);
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

Run: `npx vitest run tests/pos.test.ts`
Expected: PASS — los 6 tests en verde.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat: POS con venta atomica y descuento condicional de stock"
```

---

## Task 8: Cierre de caja

**Files:**
- Create: `src/services/caja.service.ts`
- Modify: `src/controllers/pos.controller.ts`, `src/routes/pos.routes.ts`
- Test: `tests/caja.test.ts`

**Interfaces:**
- Consumes: `prisma`, `AppError`, `toMoney`, `cierreCajaSchema`, `authorize`.
- Produces:
  - `cajaService.cerrarCaja(usuarioId: string, input: CierreCajaInput): Promise<CierrePublico>`
  - `CierrePublico = { id, desde, hasta, totalEfectivoEsperado: string, totalEfectivo: string, totalDigital: string, diferencia: string, observaciones: string | null, createdAt }`

- [ ] **Step 1: Escribir el test que falla**

`tests/caja.test.ts`:

```ts
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { authHeader, crearUsuario } from './helpers/auth';
import { resetDb } from './helpers/db';

const registrarVenta = async (
  usuarioId: string,
  metodoPago: 'EFECTIVO' | 'DEBITO' | 'TRANSFERENCIA' | 'CREDITO',
  monto: string,
) =>
  prisma.ventaBuffet.create({
    data: { usuarioId, metodoPago, montoTotal: new Prisma.Decimal(monto) },
  });

describe('POST /api/v1/pos/cash-close', () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await prisma.$disconnect();
  });

  it('calcula la diferencia contra las ventas reales de la ventana', async () => {
    const cajero = await crearUsuario('CAJERO');
    await registrarVenta(cajero.id, 'EFECTIVO', '5000.00');
    await registrarVenta(cajero.id, 'EFECTIVO', '3000.50');
    await registrarVenta(cajero.id, 'DEBITO', '10000.00');
    await registrarVenta(cajero.id, 'TRANSFERENCIA', '2500.00');

    const res = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '7500.50', observaciones: 'Falta un billete de 500' });

    expect(res.status).toBe(201);
    expect(res.body.data.totalEfectivoEsperado).toBe('8000.50');
    expect(res.body.data.totalEfectivo).toBe('7500.50');
    expect(res.body.data.totalDigital).toBe('12500.00');
    expect(res.body.data.diferencia).toBe('-500.00');
  });

  it('no cuenta las ventas de otro cajero', async () => {
    const cajero = await crearUsuario('CAJERO', { email: 'c1@larevancha.com' });
    const otro = await crearUsuario('CAJERO', { email: 'c2@larevancha.com' });
    await registrarVenta(cajero.id, 'EFECTIVO', '1000.00');
    await registrarVenta(otro.id, 'EFECTIVO', '9999.00');

    const res = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '1000.00' });

    expect(res.body.data.totalEfectivoEsperado).toBe('1000.00');
    expect(res.body.data.diferencia).toBe('0.00');
  });

  it('el segundo cierre solo cubre las ventas posteriores al primero', async () => {
    const cajero = await crearUsuario('CAJERO');
    await registrarVenta(cajero.id, 'EFECTIVO', '4000.00');

    await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '4000.00' });

    await registrarVenta(cajero.id, 'EFECTIVO', '1500.00');

    const segundo = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(cajero))
      .send({ totalEfectivoContado: '1500.00' });

    expect(segundo.body.data.totalEfectivoEsperado).toBe('1500.00');
    expect(segundo.body.data.diferencia).toBe('0.00');
  });

  it('rechaza al OPERADOR con 403', async () => {
    const operador = await crearUsuario('OPERADOR');

    const res = await request(app)
      .post('/api/v1/pos/cash-close')
      .set(...authHeader(operador))
      .send({ totalEfectivoContado: '0.00' });

    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/caja.test.ts`
Expected: FAIL — 404 en `/pos/cash-close`.

- [ ] **Step 3: Implementar el service de caja**

Crear `src/services/caja.service.ts`:

```ts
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

const inicioDelDia = (fecha: Date): Date => {
  const copia = new Date(fecha);
  copia.setHours(0, 0, 0, 0);
  return copia;
};

export const cerrarCaja = async (
  usuarioId: string,
  input: CierreCajaInput,
): Promise<CierrePublico> => {
  const cierre = await prisma.$transaction(async (tx) => {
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
  });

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
```

- [ ] **Step 4: Exponer el endpoint**

Agregar a `src/controllers/pos.controller.ts`:

```ts
import * as cajaService from '../services/caja.service';

export const cerrarCaja = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  ok(res, await cajaService.cerrarCaja(req.user.id, req.body), 201);
});
```

Agregar a `src/routes/pos.routes.ts`:

```ts
import { authorize } from '../middlewares/authorize';
import { cierreCajaSchema, ventaSchema } from '../dtos/pos.dto';

posRouter.post(
  '/cash-close',
  authorize('ADMIN', 'CAJERO'),
  validate({ body: cierreCajaSchema }),
  posController.cerrarCaja,
);
```

- [ ] **Step 5: Correr los tests y verificar que pasan**

Run: `npx vitest run tests/caja.test.ts`
Expected: PASS — los 4 tests en verde.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: arqueo de caja calculado contra las ventas del turno"
```

---

## Task 9: Verificación final y documentación

**Files:**
- Create: `README.md`
- Modify: `.env.example` (si algún nombre de variable cambió durante la implementación)

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: proyecto verificado de punta a punta y documentado para levantarlo desde cero.

- [ ] **Step 1: Correr la suite completa**

Run: `npm test`
Expected: PASS — las 8 suites (`health`, `schema`, `auth`, `rbac`, `eventos`, `rentals`, `pos`, `caja`) en verde, sin tests saltados.

- [ ] **Step 2: Verificar el tipado estricto y el build**

Run: `npm run typecheck && npm run build`
Expected: sin errores; `dist/server.js` generado.

- [ ] **Step 3: Verificar el arranque real**

```bash
npm run dev
```

En otra terminal:

```bash
curl -s http://localhost:4000/api/v1/health
curl -s -X POST http://localhost:4000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@larevancha.com","password":"Revancha2026!"}'
```

Expected: el healthcheck devuelve `{"success":true,"data":{"status":"ok"}}` y el login devuelve un token. Detener con Ctrl+C y confirmar que el proceso cierra limpio.

- [ ] **Step 4: Escribir el README**

`README.md` debe contener, en este orden:

1. Qué es el proyecto y quién lo consume (panel Next.js y bot n8n).
2. Requisitos: Node 20+, PostgreSQL 14+.
3. Puesta en marcha:

```bash
cp .env.example .env    # completar DATABASE_URL, JWT_SECRET y BOT_API_KEY
npm install
npx prisma migrate dev
npm run seed
npm run dev
```

4. Tabla de scripts (`dev`, `build`, `start`, `test`, `seed`, `prisma:studio`).
5. Tabla de todos los endpoints con método, ruta, auth requerida y roles, copiada de la sección 8 de la spec.
6. Sección "Integración con n8n": el bot usa el header `x-api-key`; `GET /events/availability` es público; los eventos creados por el bot quedan siempre en `LEAD` con `origen: BOT`.
7. Credenciales del seed (`admin@larevancha.com` / `Revancha2026!`) con la advertencia de cambiarlas antes de producción.

- [ ] **Step 5: Commit**

```bash
git add README.md .env.example
git commit -m "docs: readme con puesta en marcha, endpoints e integracion n8n"
```

---

## Notas para el implementador

- **Orden de middlewares en `app.ts`**: las rutas van siempre antes de `notFound`, y `errorHandler` va último. Invertirlo hace que toda ruta válida devuelva 404.
- **`noUnusedLocals` está activo**: un import que quedó sin usar rompe el build, no es un warning.
- **Base de test**: los tests corren con `fileParallelism: false` porque comparten una sola base. No sacar esa opción sin darle una base por worker.
- **Nunca convertir un `Decimal` a `number`**: usar `.plus()`, `.minus()`, `.times()` y serializar con `toMoney()`.
- **Si un test pasa antes de escribir la implementación**, el test está mal: revisarlo antes de seguir.


