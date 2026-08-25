# Prompt — Bot de WhatsApp "La Revancha" (n8n + Evolution API)

Actuá como un especialista en automatización con n8n. Vas a construir el bot de WhatsApp del complejo deportivo y de eventos **La Revancha**: atiende consultas de clientes, informa disponibilidad de los sectores y deja registrados los interesados en el CRM.

El backend ya existe, está terminado y testeado. **El bot solo puede usar los dos endpoints listados en este documento** — no tiene acceso a ningún otro, y la API rechaza cualquier intento.

---

## 1. Arquitectura

- **n8n** orquesta el flujo.
- **Evolution API** es el puente con WhatsApp: recibe los mensajes entrantes por webhook y envía las respuestas.
- **Conversación por menús numéricos**: el cliente responde `1`, `2`, `3`. Sin LLM. Es determinista, no tiene costo por mensaje y se depura fácil.
- El estado de cada conversación se guarda por número de teléfono (Data Table de n8n, Redis o similar), con el paso actual y los datos que se fueron juntando. **Expirá las conversaciones inactivas a los 30 minutos** y volvé a empezar desde el menú principal.

---

## 2. Lo que el bot puede y no puede hacer

**Puede:**
- Consultar si un sector está libre en una fecha y horario.
- Registrar un interesado (lead) en el CRM con sus datos y el horario que pidió.

**No puede — y la API lo impide, no es solo una convención:**
- Confirmar una reserva. Todo lo que carga el bot entra como `LEAD`, aunque el body diga otra cosa.
- Fijar precios o señas. Los montos se fuerzan a cero del lado del servidor.
- Consultar, listar o modificar eventos existentes.
- Tocar el POS, el stock o la caja.

Esto es deliberado: el bot junta interesados, y una persona del equipo confirma y cotiza desde el panel. **El bot nunca debe prometerle a un cliente que su reserva está confirmada.** El mensaje correcto es que quedó registrado y que el equipo lo va a contactar.

---

## 3. La API

Base URL en una variable de entorno de n8n: `REVANCHA_API_URL` (ej. `https://api.larevancha.com/api/v1`).

### Autenticación

`GET /events/availability` es **público**: no lleva credenciales.

`POST /events` requiere el header `x-api-key` con el valor de `BOT_API_KEY`, que está en el `.env` del backend. **Guardalo como credencial de n8n, nunca hardcodeado en un nodo.**

### Formato

Respuesta exitosa: `{ "success": true, "data": {...} }`
Error: `{ "success": false, "error": "mensaje en español", "details": [...] }`

### Fechas — el detalle que más rompe

Las fechas se mandan en **ISO 8601 UTC terminadas en `Z`**: `"2026-09-10T18:00:00.000Z"`.

La API **rechaza** cualquier otro formato, incluidos los que llevan offset (`-03:00`). El complejo está en Córdoba (UTC−3), así que cuando el cliente dice "el sábado a las 18", eso es `21:00Z` del mismo día. Convertí explícitamente en un nodo Code y **verificá el cruce de día**: "sábado 23:00" hora local cae en el domingo `02:00Z`.

También: `fechaInicio` tiene que ser anterior a `fechaFin`, o la API responde 422.

### Los dos endpoints

**GET /events/availability**

Query: `sector`, `fechaInicio`, `fechaFin`.

```jsonc
// respuesta
{ "success": true, "data": { "disponible": true, "conflictos": [] } }
```

`conflictos` trae los eventos que se solapan. **No le muestres los conflictos al cliente** — son datos internos de otras reservas. Usalo solo para decidir el mensaje.

**POST /events** → 201

```jsonc
// headers: x-api-key
{
  "cliente": {
    "nombre": "Juan Perez",           // mínimo 2, máximo 120 caracteres
    "telefono": "+5493511234567",     // mínimo 6, máximo 30
    "email": "opcional@mail.com"      // opcional
  },
  "sector": "PAINTBALL_HIDROGEL",
  "fechaInicio": "2026-09-10T21:00:00.000Z",
  "fechaFin": "2026-09-10T23:00:00.000Z",
  "cantPersonas": 8,                  // entero, 1 a 500
  "notas": "Cumpleaños de 15. Consultó por combo con quincho."
}
```

El teléfono identifica al cliente: si ya existe uno con ese número, se reutiliza en vez de duplicarlo. Mandá el número del remitente de WhatsApp, normalizado a formato internacional (`+549...`).

Aprovechá `notas` para dejar el contexto que la persona del equipo va a necesitar: qué preguntó, si mencionó un presupuesto, qué le interesó.

### Sectores

| Valor de la API | Cómo nombrarlo al cliente |
|---|---|
| `FUTBOL` | Cancha de fútbol |
| `PAINTBALL_HIDROGEL` | Paintball con hidrogel |
| `ZONA_GAMER` | Zona gamer |
| `QUINCHO_PILETA` | Quincho con pileta |

---

## 4. El flujo conversacional

### Menú principal

```
¡Hola! Bienvenido a La Revancha 🏟️
¿Qué te gustaría hacer?

1️⃣ Consultar disponibilidad
2️⃣ Dejar mis datos para que me contacten
3️⃣ Ver qué actividades tenemos
4️⃣ Hablar con una persona del equipo
```

### Opción 1 — Consultar disponibilidad

1. Preguntá el sector (menú de 4 opciones).
2. Preguntá la fecha. Aceptá `DD/MM` y `DD/MM/AAAA`; si no hay año, asumí el próximo que no esté en el pasado.
3. Preguntá el horario de inicio y la duración (ofrecé 2, 3 o 4 horas como opciones).
4. Convertí a UTC y llamá a `GET /events/availability`.
5. Respondé:
   - **Libre**: confirmá que ese horario está disponible y ofrecé pasar a dejar los datos (encadena con la opción 2, sin volver a preguntar sector ni horario).
   - **Ocupado**: decilo sin dar detalles de la otra reserva, y ofrecé consultar otro horario o dejar los datos igual para que el equipo le proponga alternativas.

### Opción 2 — Dejar los datos

1. Si venís de la opción 1, ya tenés sector y horario. Si no, pedilos igual que arriba.
2. Pedí nombre y cantidad de personas.
3. El teléfono sale del remitente de WhatsApp, no lo preguntes.
4. **Mostrá un resumen y pedí confirmación** antes de enviar.
5. `POST /events` con `x-api-key`.
6. Confirmá con un mensaje que deje claro que **es una solicitud, no una reserva confirmada**: que el equipo lo va a contactar para cerrar el detalle y la seña.

### Opción 3 — Actividades

Texto estático con las cuatro actividades. Al final, ofrecé volver al menú.

### Opción 4 — Derivar a una persona

Avisá que un integrante del equipo va a responder y **detené el flujo automático para ese contacto** (marcá la conversación como "derivada"), para que el bot no siga interrumpiendo mientras habla un humano. Reactivalo pasado un tiempo o con una palabra clave.

---

## 5. Manejo de errores

| Situación | Qué hacer |
|---|---|
| **422** de la API | Es un dato mal formado del bot, no culpa del cliente. Logueá `details[]`, pedile de nuevo el dato puntual con un mensaje amable. Nunca le muestres el error técnico. |
| **401** en `POST /events` | La api-key está mal o falta. Alertá al equipo por un canal interno; al cliente decile que hubo un problema y que lo van a contactar. |
| **409** | Colisión concurrente. Reintentá una vez; si vuelve a fallar, derivá a una persona. |
| **5xx o timeout** | Reintentá con backoff (2 intentos). Si sigue fallando, respondé que hay un inconveniente técnico y que un integrante del equipo lo va a contactar. **Guardá el lead en un fallback** (una Data Table de n8n) para no perderlo. |
| Respuesta que no entendés | Reformulá el menú. A la tercera respuesta sin match, ofrecé derivar a una persona. |

**Nunca dejes a un cliente sin respuesta.** Cualquier rama del flujo que termine en error tiene que cerrar con un mensaje humano y una vía de contacto.

---

## 6. Criterios de aceptación

- Un cliente puede consultar disponibilidad y dejar sus datos sin intervención humana.
- Todas las fechas enviadas están en UTC con `Z`, y un horario nocturno que cruza de día se convierte correctamente.
- La api-key vive en una credencial de n8n, no en el JSON del workflow.
- Ningún mensaje al cliente dice que su reserva está confirmada.
- Ningún mensaje al cliente expone datos de otras reservas ni errores técnicos.
- Una conversación abandonada a mitad de camino expira y se reinicia limpia.
- Si la API está caída, el lead igual queda registrado en el fallback.
- El flujo está documentado con notas dentro del propio workflow de n8n.

## 7. Para probar

Levantá el backend localmente (`npm run dev`, ver su `README.md`) y apuntá `REVANCHA_API_URL` a `http://localhost:4000/api/v1`. La `BOT_API_KEY` está en el `.env` del backend.

Verificá contra la API real, antes de conectar WhatsApp, que:
- una consulta de disponibilidad sobre un horario libre devuelve `disponible: true`;
- un `POST /events` con la api-key crea el evento y vuelve con `"estado": "LEAD"` y `"origen": "BOT"`;
- el mismo `POST` **sin** el header `x-api-key` devuelve 401.
