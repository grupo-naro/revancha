# Prompt — Panel de gestión "La Revancha" (Next.js)

Actuá como un Senior Frontend Engineer especialista en Next.js, TypeScript y React. Vas a construir el panel de gestión interno del complejo deportivo y de eventos **La Revancha**.

El backend ya existe, está terminado y testeado. **No lo modifiques ni asumas endpoints que no estén en este documento**: si algo que necesitás no está acá, no existe todavía — decilo en vez de inventarlo.

---

## 1. Stack

- **Next.js 15 con App Router** y TypeScript en modo estricto.
- **Tailwind CSS** + **shadcn/ui** para componentes (tabla, diálogo, formulario, toast, date-picker).
- **TanStack Query** para todo el acceso a datos: cache, reintentos e invalidación después de cada mutación.
- **react-hook-form** + **zod** para formularios, replicando en el cliente las mismas validaciones que aplica la API (están todas especificadas abajo).
- Sin librería de estado global: la sesión va en un contexto propio, el resto es estado de servidor y lo maneja TanStack Query.

---

## 2. La API

Base URL en una variable de entorno: `NEXT_PUBLIC_API_URL` (en desarrollo, `http://localhost:4000/api/v1`).

### Formato de respuestas

Toda respuesta exitosa:

```json
{ "success": true, "data": { } }
```

Todo error:

```json
{ "success": false, "error": "mensaje en español", "details": [] }
```

`details` aparece solo en errores de validación (422) y es un array de `{ "path": "campo.anidado", "message": "..." }`. Usalo para marcar los campos exactos del formulario que fallaron.

### Autenticación

`POST /auth/login` devuelve un JWT. Mandalo en cada request como `Authorization: Bearer <token>`.

El token expira a las 8 horas. Ante un **401** en cualquier request, limpiá la sesión y redirigí al login. No hay refresh token: la sesión se renueva volviendo a loguearse.

### Convenciones que importan

- **Los montos viajan como string**, no como número: `"45000.55"`. Es a propósito — un `montoTotal` que pasa por un `float` de JavaScript pierde centavos. **Nunca los parsees a `number` para hacer cuentas**; si tenés que sumar en el cliente, usá `decimal.js` o hacé las cuentas en centavos con enteros. Para mostrarlos, formatealos como moneda argentina.
- **Las fechas viajan en ISO 8601 UTC con `Z`**: `"2026-09-10T18:00:00.000Z"`. La API rechaza otros formatos (incluidos los que llevan offset tipo `-03:00`). Convertí desde y hacia la hora local de Córdoba en la capa de presentación; nunca mandes la hora local cruda.
- Un **409** significa conflicto de negocio (sector ocupado, stock insuficiente, transición inválida, o colisión concurrente) — mostrale al usuario el `error` que viene del servidor, que ya está redactado en español y es informativo. Un 409 por colisión concurrente **se puede reintentar**.

---

## 3. Endpoints disponibles

| Método | Ruta | Roles |
|---|---|---|
| POST | `/auth/login` | público |
| GET | `/auth/me` | cualquiera autenticado |
| GET | `/events/availability` | público |
| POST | `/events` | ADMIN, OPERADOR |
| GET | `/events` | ADMIN, OPERADOR |
| PATCH | `/events/:id/status` | ADMIN, OPERADOR |
| POST | `/rentals/assign` | ADMIN, OPERADOR |
| POST | `/rentals/:id/recharge` | ADMIN, OPERADOR |
| GET | `/pos/products` | ADMIN, OPERADOR, CAJERO |
| POST | `/pos/sales` | ADMIN, OPERADOR, CAJERO |
| POST | `/pos/cash-close` | ADMIN, CAJERO |

### Enums

```ts
type Rol       = 'ADMIN' | 'OPERADOR' | 'CAJERO';
type Sector    = 'FUTBOL' | 'PAINTBALL_HIDROGEL' | 'ZONA_GAMER' | 'QUINCHO_PILETA';
type Estado    = 'LEAD' | 'COTIZADO' | 'RESERVA_CONFIRMADA' | 'EN_CURSO' | 'FINALIZADO' | 'CANCELADO';
type MetodoPago = 'EFECTIVO' | 'TRANSFERENCIA' | 'DEBITO' | 'CREDITO';
type Origen    = 'PANEL' | 'BOT';
```

### Contratos

**POST /auth/login**
```jsonc
// body
{ "email": "admin@larevancha.com", "password": "min 8 caracteres" }
// data
{ "token": "jwt", "user": { "id", "nombre", "email", "rol", "createdAt" } }
```

**GET /auth/me** → `data` es el mismo objeto `user`.

**GET /events/availability?sector=&fechaInicio=&fechaFin=**
```jsonc
// data
{ "disponible": true, "conflictos": [ { "id", "fechaInicio", "fechaFin" } ] }
```

**POST /events** → 201
```jsonc
{
  "cliente": { "nombre": "min 2, max 120", "telefono": "min 6, max 30", "email": "opcional" },
  "sector": "FUTBOL",
  "fechaInicio": "2026-09-10T18:00:00.000Z",
  "fechaFin": "2026-09-10T20:00:00.000Z",
  "cantPersonas": 10,            // entero, 1 a 500
  "montoTotal": "30000.00",      // string, default "0"
  "montoSenia": "10000.00",      // string, default "0"
  "estado": "LEAD",              // solo LEAD | COTIZADO | RESERVA_CONFIRMADA
  "notas": "opcional, max 2000"
}
```
`fechaInicio` debe ser anterior a `fechaFin`. El cliente se busca por teléfono: si ya existe, se reutiliza y se le actualiza el nombre.

**GET /events?page=&limit=&startDate=&endDate=&estado=&sector=**
```jsonc
// data
{ "items": [ /* eventos */ ], "total": 42, "page": 1, "limit": 20 }
```
`limit` máximo 100. Un evento trae `{ id, sector, fechaInicio, fechaFin, cantPersonas, montoTotal, montoSenia, estado, origen, notas, createdAt, cliente: { id, nombre, telefono, email } }`.

**PATCH /events/:id/status** → body `{ "estado": "COTIZADO" }`

**POST /rentals/assign** → 201
```jsonc
{ "eventoId": "uuid", "marcadorasAsignadas": ["M-01", "M-02"], "municionInicial": 900 }
```

**POST /rentals/:id/recharge** → 201, donde `:id` es el id **del alquiler**, no del evento
```jsonc
{ "cantMunicion": 200, "precioTotal": "3500.50" }
```
Respuesta de ambos: `{ id, eventoId, marcadorasAsignadas, municionInicial, municionTotal, recargas: [...], createdAt }`.

**GET /pos/products** → `data` es un array de `{ id, nombre, categoria, precio, stockActual, stockMinimo, bajoStock }`.

**POST /pos/sales** → 201
```jsonc
{ "metodoPago": "EFECTIVO", "items": [ { "productoId": "uuid", "cantidad": 3 } ] }
```
**No mandes precios.** El servidor los toma de la base; cualquier precio en el body se ignora. Respuesta: `{ id, metodoPago, montoTotal, createdAt, detalles: [ { productoId, nombre, cantidad, precioUnitario, subtotal } ] }`.

**POST /pos/cash-close** → 201
```jsonc
{ "totalEfectivoContado": "7500.50", "observaciones": "opcional, max 2000" }
```
Respuesta: `{ id, desde, hasta, totalEfectivoEsperado, totalEfectivo, totalDigital, diferencia, observaciones, createdAt }`.

---

## 4. Reglas de negocio que el panel debe respetar

**Máquina de estados del evento.** Solo estas transiciones son válidas; cualquier otra devuelve 409. Deshabilitá en la UI las que no correspondan en vez de dejar que el usuario las intente:

```
LEAD               → COTIZADO | CANCELADO
COTIZADO           → RESERVA_CONFIRMADA | CANCELADO
RESERVA_CONFIRMADA → EN_CURSO | CANCELADO
EN_CURSO           → FINALIZADO
FINALIZADO         → (final)
CANCELADO          → (final)
```

**Ocupación de sectores.** Un sector es un recurso único: no admite dos eventos solapados. Pero **solo bloquean** los estados `RESERVA_CONFIRMADA` y `EN_CURSO` — un `LEAD` o un `COTIZADO` son consultas, no reservas, y no impiden que otro cliente reserve ese horario. Mostralo así en el calendario: las reservas confirmadas ocupan, los leads se ven distinto y no bloquean.

**Confirmar puede fallar.** Al pasar un evento a `RESERVA_CONFIRMADA`, la API vuelve a chequear solapamiento, porque entre la cotización y la confirmación pudo entrar otra reserva. Manejá el 409 con un mensaje claro y refrescá el tablero.

**El arqueo lo calcula el backend.** El cajero solo declara el efectivo que contó físicamente. El backend suma sus ventas del turno y devuelve `totalEfectivoEsperado` y `diferencia`. Mostrá las dos cifras enfrentadas y destacá la diferencia (negativa = falta plata). **No calcules el esperado en el cliente.**

**Roles.** Ocultá o deshabilitá lo que el rol no puede hacer, pero no confíes en eso como seguridad — la API igual rechaza. Un CAJERO no ve el módulo de eventos ni el de pista; un OPERADOR no puede cerrar caja.

---

## 5. Pantallas

1. **Login** — email y password, guarda el token, redirige según rol (CAJERO va directo al POS).
2. **Tablero Kanban de eventos** — columnas por estado, tarjetas arrastrables o con menú de acciones que solo ofrezca las transiciones válidas. Filtros por rango de fechas y sector.
3. **Calendario / disponibilidad** — vista semanal por sector; formulario para consultar un horario puntual antes de reservar.
4. **Alta y ficha de evento** — datos del cliente, sector, rango horario, cantidad de personas, montos y notas. Antes de guardar con estado `RESERVA_CONFIRMADA`, consultá `/events/availability` y avisá si está ocupado.
5. **Pista de paintball** — asignar marcadoras y munición inicial a un evento de `PAINTBALL_HIDROGEL`, y registrar recargas con su historial y munición acumulada.
6. **POS** — grilla de productos activos con stock, carrito, selección de método de pago y confirmación de venta. Marcá visualmente los productos con `bajoStock`. Tras vender, invalidá la query de productos para que el stock se actualice.
7. **Cierre de caja** — input del efectivo contado, observaciones opcionales, y pantalla de resultado mostrando esperado, contado, digital y diferencia.

---

## 6. Criterios de aceptación

- Un 401 en cualquier request cierra la sesión y lleva al login.
- Un 422 marca los campos exactos del formulario usando `details[].path`.
- Un 409 muestra el mensaje del servidor sin traducirlo ni reinterpretarlo.
- Ningún monto pasa por `parseFloat` ni por aritmética de punto flotante.
- Ninguna fecha se envía sin convertir a UTC con `Z`.
- El Kanban nunca ofrece una transición que la API vaya a rechazar.
- Después de cada mutación se invalidan las queries afectadas, sin recargar la página entera.
- Tipado estricto, sin `any`.

## 7. Para empezar

El repositorio del backend tiene un `README.md` con la puesta en marcha y las credenciales del seed (`admin@larevancha.com` / `Revancha2026!`, y un usuario CAJERO). Levantalo con `npm run dev` y trabajá contra `http://localhost:4000/api/v1`.

Si algo de este documento se contradice con lo que responde la API real, gana la API: reportalo en vez de forzar el cliente.
