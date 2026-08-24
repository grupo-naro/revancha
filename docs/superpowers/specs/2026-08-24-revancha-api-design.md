# API Central "La Revancha" — Diseño

Fecha: 2026-08-24
Estado: aprobado

## 1. Propósito

API RESTful que centraliza la operación del complejo deportivo y de eventos
"La Revancha". Dos consumidores:

- **Panel Next.js** — CRM de eventos, gestión de pista y POS/caja. Autentica con JWT.
- **Bot de WhatsApp** (n8n + Evolution API) — consulta disponibilidad y carga leads.
  Autentica con API key.

Criterio de éxito: ningún camino de la API puede producir stock negativo, doble
reserva de un sector, ni pérdida de centavos en montos.

## 2. Stack

| Capa | Elección |
|---|---|
| Runtime | Node.js >= 20 |
| Framework | Express 4.21 |
| Lenguaje | TypeScript en modo estricto |
| Base de datos | PostgreSQL |
| ORM | Prisma 6 |
| Validación | Zod 4 (API nativa: `z.email()`, `z.iso.datetime()`) |
| Auth | JWT (`jsonwebtoken`) + bcrypt |
| Seguridad | Helmet, CORS por lista blanca, Morgan |
| Tests | Vitest + Supertest sobre Postgres de test |

Se descarta Express 5: el ecosistema de middlewares y tipos sigue siendo más
predecible en 4.x. Se elige Zod 4 por rendimiento de parseo.

## 3. Arquitectura

Arquitectura por capas. El flujo de un request es siempre el mismo:

```
route → middleware(auth) → middleware(rbac) → middleware(validate: Zod)
      → controller (req/res) → service (negocio + Prisma) → errorHandler
```

Reglas de frontera:

- **Controllers** no contienen lógica de negocio ni consultas Prisma. Traducen
  request a llamada de servicio y respuesta a JSON.
- **Services** no conocen `req`/`res`. Reciben datos ya validados y tipados;
  lanzan `AppError` ante violaciones de negocio.
- **DTOs** son la única fuente de verdad de la forma de los inputs. Los tipos de
  entrada de los servicios se derivan con `z.infer`.
- Ningún archivo de servicio debería superar las ~250 líneas; si crece, se parte
  por caso de uso.

Estructura:

```
src/
├── config/         env.ts (validación Zod de process.env), prisma.ts (singleton)
├── constants/      roles.ts, estadoEvento.ts (máquina de transiciones), sectores.ts
├── controllers/    auth, evento, rental, pos
├── dtos/           auth.dto, evento.dto, rental.dto, pos.dto, common.dto
├── middlewares/    authenticate, authorize (RBAC), botOrJwt, validate, errorHandler, notFound
├── routes/         index.ts + auth, events, rentals, pos
├── services/       auth, evento, rental, pos, caja
├── utils/          AppError, jwt, hash, asyncHandler, decimal, response
├── app.ts          setup de Express, exporta la app
└── server.ts       bootstrap (listen, shutdown)
```

`app.ts` exporta la app sin escuchar, para que Supertest la monte sin puerto.

## 4. Modelo de datos

Los 9 modelos del pedido original, con estas decisiones:

### 4.1 Dinero

Todo monto es `Decimal @db.Decimal(10, 2)`. En los servicios se opera con
`Prisma.Decimal`, nunca con `number`. Se serializa a **string** en el JSON de
salida: un monto que pasa por float pierde centavos.

### 4.2 Enums

- `RolUsuario`: ADMIN, OPERADOR, CAJERO
- `Sector`: FUTBOL, PAINTBALL_HIDROGEL, ZONA_GAMER, QUINCHO_PILETA
- `EstadoEvento`: LEAD, COTIZADO, RESERVA_CONFIRMADA, EN_CURSO, FINALIZADO, CANCELADO
- `MetodoPago`: EFECTIVO, TRANSFERENCIA, DEBITO, CREDITO
- `OrigenEvento`: PANEL, BOT

### 4.3 Agregados sobre el pedido original

- `Evento.origen: OrigenEvento` — distingue lo que entró por WhatsApp.
- `AlquilerPista` tiene relación **1:1** con `Evento` (`eventoId @unique`).
- `CierreCaja` suma `desde: DateTime` y `hasta: DateTime`, para que el arqueo
  registre qué ventana cubrió.
- FKs con historial de dinero usan `onDelete: Restrict`.

### 4.4 Índices

| Modelo | Índice | Motivo |
|---|---|---|
| Evento | `(sector, fechaInicio, fechaFin)` | consulta de disponibilidad |
| Evento | `(estado)` | tablero Kanban |
| Evento | `(clienteId)` | ficha de cliente |
| VentaBuffet | `(usuarioId, createdAt)` | arqueo por turno |
| DetalleVentaBuffet | `(ventaId)`, `(productoId)` | detalle e informes |
| RecargaPista | `(alquilerId)` | historial de recargas |
| ProductoBuffet | `(activo)` | listado del POS |
| CierreCaja | `(usuarioId, createdAt)` | último cierre del cajero |

## 5. Integridad bajo concurrencia

Decisión: **transacción interactiva + escritura condicional**. Sin locks
explícitos ni SQL crudo.

### 5.1 Stock

El descuento es un `updateMany` condicional dentro de la transacción:

```
where: { id: productoId, stockActual: { gte: cantidad } }
data:  { stockActual: { decrement: cantidad } }
```

Si `count !== 1`, otro cajero se adelantó: se lanza `AppError` 409 y la
transacción entera se revierte. No queda venta ni descuento parcial.

### 5.2 Disponibilidad de sector

Un sector es un recurso único: no admite eventos simultáneos.

Está **ocupado** si existe un evento con `fechaInicio < fin AND fechaFin > inicio`
y estado en `RESERVA_CONFIRMADA | EN_CURSO`. Un `LEAD` o `COTIZADO` **no**
bloquea: son consultas, no reservas.

El chequeo corre dentro de `$transaction` con `isolationLevel: Serializable` en
las dos operaciones que comprometen el sector: creación de evento ya confirmado y
transición a `RESERVA_CONFIRMADA`.

Alternativa evaluada y pospuesta: constraint `EXCLUDE` con `btree_gist`. Hace la
violación físicamente imposible, pero exige SQL crudo fuera del modelo Prisma. Se
sumará solo si aparece doble-booking real en producción.

## 6. Máquina de estados del evento

Definida como mapa explícito en `constants/estadoEvento.ts`:

| Desde | Hacia |
|---|---|
| LEAD | COTIZADO, CANCELADO |
| COTIZADO | RESERVA_CONFIRMADA, CANCELADO |
| RESERVA_CONFIRMADA | EN_CURSO, CANCELADO |
| EN_CURSO | FINALIZADO |
| FINALIZADO | (terminal) |
| CANCELADO | (terminal) |

Cualquier salto fuera del mapa devuelve 409. La transición a
`RESERVA_CONFIRMADA` re-valida solapamiento: entre la cotización y la
confirmación pudo entrar otra reserva.

## 7. Autenticación y autorización

- **JWT**: payload `{ sub, rol }`, firmado con `JWT_SECRET` (mínimo 32
  caracteres, validado al arrancar), expiración `JWT_EXPIRES_IN`.
- **Passwords**: bcrypt con `BCRYPT_SALT_ROUNDS` rondas. El `passwordHash` nunca
  sale en una respuesta.
- **Bot**: header `x-api-key` contra `BOT_API_KEY`, comparado en tiempo constante.

`POST /events` acepta JWT **o** api-key. Lo que entra por api-key se fuerza a
`estado: LEAD` y `origen: BOT`: el bot no confirma reservas ni fija montos.

RBAC:

| Recurso | ADMIN | OPERADOR | CAJERO |
|---|---|---|---|
| Eventos: leer, crear, cambiar estado | sí | sí | no |
| Pista: asignar y recargar | sí | sí | no |
| POS: productos y ventas | sí | sí | sí |
| Cierre de caja | sí | no | sí |

`GET /events/availability` es público.

## 8. Endpoints

Base: `/api/v1`. Respuesta exitosa: `{ success: true, data }`.

### Auth — `/auth`

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| POST | `/login` | — | Valida credenciales, devuelve JWT + usuario |
| GET | `/me` | JWT | Perfil del usuario autenticado |

`/login` devuelve el mismo 401 genérico ante email inexistente y password
incorrecta, para no filtrar qué emails existen.

### CRM & Eventos — `/events`

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/` | JWT (ADMIN, OPERADOR) | Lista con filtros `startDate`, `endDate`, `estado`, `sector`, paginación |
| POST | `/` | JWT (ADMIN, OPERADOR) o api-key | Crea lead/reserva; upsert de Cliente por teléfono |
| GET | `/availability` | público | `{ disponible, conflictos[] }` para sector + rango |
| PATCH | `/:id/status` | JWT (ADMIN, OPERADOR) | Transición validada contra la máquina de estados |

### Pista & Alquileres — `/rentals`

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| POST | `/assign` | JWT (ADMIN, OPERADOR) | Asigna marcadoras + munición inicial a un evento |
| POST | `/:id/recharge` | JWT (ADMIN, OPERADOR) | Agrega recarga de munición al historial del alquiler |

`/assign` rechaza con 409 si el evento ya tiene alquiler, y con 422 si el evento
no es del sector `PAINTBALL_HIDROGEL`.

### POS Buffet & Caja — `/pos`

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/products` | JWT | Productos activos con stock; flag de bajo stock |
| POST | `/sales` | JWT | Venta atómica: valida stock, descuenta, calcula total |
| POST | `/cash-close` | JWT (ADMIN, CAJERO) | Arqueo del turno |

**Venta**: el precio unitario se toma **del servidor**, no del cliente; el body
solo manda `productoId` y `cantidad`. El total se calcula con `Prisma.Decimal`.
Todo ocurre en una transacción.

**Arqueo**: el cajero declara únicamente el efectivo contado. El backend suma las
ventas de su ventana (desde su último cierre hasta ahora) separando `EFECTIVO` de
los métodos digitales, y calcula `diferencia = contado - esperado`. Así el arqueo
detecta faltantes en vez de repetir lo que el cajero afirma.

## 9. Manejo de errores

`AppError` lleva `statusCode` y `code` semántico. El `errorHandler` es el último
middleware y traduce:

| Origen | HTTP | Detalle |
|---|---|---|
| `ZodError` | 422 | `details[]` con `path` y `message` por campo |
| `AppError` | el suyo | mensaje de negocio |
| Prisma `P2002` | 409 | violación de unicidad |
| Prisma `P2025` | 404 | registro inexistente |
| Prisma `P2003` | 409 | violación de FK |
| Cualquier otro | 500 | mensaje genérico; el stack se loguea, nunca se responde |

Forma de error: `{ success: false, error: string, details?: unknown }`.

Los handlers async se envuelven en `asyncHandler` para que los rechazos lleguen
al middleware de error en vez de colgar el request.

## 10. Configuración

`config/env.ts` valida `process.env` con Zod al arrancar y aborta el proceso si
algo falta o es inválido. Falla temprano y ruidosamente, nunca a mitad de un
request.

CORS por lista blanca desde `CORS_ORIGINS` (separada por comas): localhost del
panel y dominio de Vercel. Origen no listado se rechaza.

## 11. Testing

Vitest + Supertest contra Postgres de test, con la base reseteada entre suites.
Cobertura enfocada en lo que puede romper plata o reservas:

1. Venta con stock insuficiente: responde 409 y **no** deja venta ni descuento.
2. Atomicidad del descuento: la venta multi-ítem que falla en el segundo ítem no
   descuenta el primero.
3. Disponibilidad: evento confirmado solapado marca ocupado; un LEAD solapado no.
4. Transición inválida (`LEAD → FINALIZADO`) responde 409.
5. RBAC: CAJERO contra `/events` responde 403; OPERADOR contra `/cash-close`, 403.
6. Arqueo: la diferencia se calcula contra las ventas reales de la ventana.

El CRUD simple queda sin test: lo cubre el tipado estricto y la validación Zod.

## 12. Fuera de alcance

- Pagos online (Mercado Pago u otros).
- Refresh tokens y revocación de sesión.
- Reprogramación de eventos y política de señas/reembolsos.
- Reportes agregados e informes de facturación.
- Notificaciones salientes por WhatsApp (las orquesta n8n).
