# API Central — La Revancha

API RESTful que centraliza la operación del complejo deportivo y de eventos **La Revancha**.

La consumen dos clientes:

- **Panel Next.js** — CRM de eventos, gestión de pista y POS/caja. Autentica con JWT.
- **Bot de WhatsApp** (n8n + Evolution API) — consulta disponibilidad y carga leads. Autentica con API key.

Cubre cuatro módulos: autenticación, CRM de eventos, alquiler de pista de paintball, y punto de venta del buffet con arqueo de caja.

## Requisitos

- Node.js 20 o superior
- PostgreSQL 14 o superior

## Puesta en marcha

```bash
cp .env.example .env
```

Completar en `.env`:

- `DATABASE_URL` — base de desarrollo
- `TEST_DATABASE_URL` — base de tests (separada: la suite borra todas las tablas entre suites)
- `JWT_SECRET` — mínimo 32 caracteres, generar con `openssl rand -base64 48`
- `BOT_API_KEY` — la clave que va a usar n8n

Crear las bases y arrancar:

```bash
psql -U postgres -c "CREATE DATABASE revancha;"
psql -U postgres -c "CREATE DATABASE revancha_test;"

npm install
npx prisma migrate dev
npm run seed
npm run dev
```

La API queda en `http://localhost:4000/api/v1`.

Para correr los tests hay que aplicar las migraciones también sobre la base de test:

```bash
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
npm test
```

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con recarga en vivo (tsx watch) |
| `npm run build` | Genera el cliente de Prisma y compila a `dist/` |
| `npm start` | Corre la build de producción (`dist/server.js`) |
| `npm test` | Suite completa de tests (Vitest + Supertest) |
| `npm run test:watch` | Tests en modo watch |
| `npm run typecheck` | `tsc --noEmit`, sin emitir archivos |
| `npm run seed` | Carga usuarios y productos de ejemplo (idempotente) |
| `npm run prisma:migrate` | `prisma migrate dev` |
| `npm run prisma:deploy` | `prisma migrate deploy` (producción) |
| `npm run prisma:studio` | Explorador visual de la base |
| `npm run prisma:generate` | Regenera el cliente tipado de Prisma |

## Endpoints

Base: `/api/v1`. Respuesta exitosa: `{ success: true, data }`. Error: `{ success: false, error, details? }`.

| Método | Ruta | Autenticación | Roles |
|---|---|---|---|
| GET | `/health` | Pública | — |
| POST | `/auth/login` | Pública | — |
| GET | `/auth/me` | JWT | Cualquiera |
| GET | `/events/availability` | **Pública** | — |
| POST | `/events` | JWT **o** `x-api-key` | ADMIN, OPERADOR (o el bot) |
| GET | `/events` | JWT | ADMIN, OPERADOR |
| PATCH | `/events/:id/status` | JWT | ADMIN, OPERADOR |
| POST | `/rentals/assign` | JWT | ADMIN, OPERADOR |
| POST | `/rentals/:id/recharge` | JWT | ADMIN, OPERADOR |
| GET | `/pos/products` | JWT | ADMIN, OPERADOR, CAJERO |
| POST | `/pos/sales` | JWT | ADMIN, OPERADOR, CAJERO |
| POST | `/pos/cash-close` | JWT | **ADMIN, CAJERO** |

`/pos/cash-close` es deliberadamente más restrictivo que el resto del POS: el arqueo lo hace quien maneja la caja, no un operador de eventos.

### Reglas de negocio que conviene conocer

- **Un sector es un recurso único.** Dos eventos no pueden ocupar el mismo sector en horarios que se solapen. Solo bloquean los estados `RESERVA_CONFIRMADA` y `EN_CURSO`: un `LEAD` o un `COTIZADO` son consultas, no reservas.
- **Estados del Kanban.** `LEAD → COTIZADO → RESERVA_CONFIRMADA → EN_CURSO → FINALIZADO`, con `CANCELADO` disponible hasta antes de `EN_CURSO`. Cualquier salto fuera de esa máquina devuelve 409. Al confirmar se vuelve a validar el solapamiento, porque entre la cotización y la confirmación pudo entrar otra reserva.
- **El precio de una venta lo pone el servidor.** El body del POS manda solo `productoId` y `cantidad`.
- **La venta es atómica.** Descuento de stock, cabecera y detalle ocurren en una sola transacción; si falta stock de un producto no se descuenta ninguno ni queda venta registrada.
- **El arqueo lo calcula el backend.** El cajero declara únicamente el efectivo contado; el sistema suma sus ventas del turno separando efectivo de digital y calcula la diferencia.

## Integración con el bot de n8n

- El bot autentica con el header `x-api-key`, usando el valor de `BOT_API_KEY`.
- `GET /events/availability` es **público**: no necesita ni JWT ni API key. Es el endpoint que el bot consulta antes de ofrecer un horario.
- Los eventos creados por el bot se fuerzan siempre a `estado: LEAD`, `origen: BOT` y montos en cero, **sin importar lo que mande el body**. El bot levanta consultas; confirmar una reserva y fijar precios es tarea del panel.

Ejemplo de consulta de disponibilidad:

```bash
curl "http://localhost:4000/api/v1/events/availability?sector=FUTBOL&fechaInicio=2026-09-10T18:00:00.000Z&fechaFin=2026-09-10T20:00:00.000Z"
```

```json
{ "success": true, "data": { "disponible": true, "conflictos": [] } }
```

Alta de un lead desde el bot:

```bash
curl -X POST http://localhost:4000/api/v1/events \
  -H "x-api-key: $BOT_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"cliente":{"nombre":"Juan","telefono":"+5493511234567"},"sector":"PAINTBALL_HIDROGEL","fechaInicio":"2026-09-10T18:00:00.000Z","fechaFin":"2026-09-10T20:00:00.000Z","cantPersonas":8}'
```

## Requisito de despliegue: zona horaria

**El proceso debe correr con `TZ=America/Argentina/Cordoba`** (o la zona horaria del complejo).

El primer arqueo del día de un cajero calcula su ventana desde la medianoche local. Un servidor corriendo en UTC —el default de la mayoría de los contenedores— produciría una ventana corrida varias horas respecto de lo que ve el cajero en el reloj de la pared, incluyendo o dejando afuera ventas que no corresponden.

```bash
TZ=America/Argentina/Cordoba npm start
```

En Docker, definir `ENV TZ=America/Argentina/Cordoba` en la imagen o `TZ` en el entorno del contenedor.

## Credenciales del seed

| Email | Password | Rol |
|---|---|---|
| `admin@larevancha.com` | `Revancha2026!` | ADMIN |
| `cajero@larevancha.com` | `Revancha2026!` | CAJERO |

> **Cambiar estas credenciales antes de subir a producción.** Son datos de ejemplo, públicos en este repositorio.

## Stack

TypeScript en modo estricto, Express 4, Prisma 6 sobre PostgreSQL, Zod 4 para validación de entradas, JWT + bcrypt para autenticación, Helmet y CORS por lista blanca, y Vitest + Supertest para los tests de integración.

La arquitectura es por capas: `route → middleware → controller → service → Prisma`. Los controllers no consultan la base y los services no conocen `req`/`res`.
