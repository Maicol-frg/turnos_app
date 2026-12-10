# Beatifull Nails — sistema de turnos

Sistema web para gestionar turnos, horarios, servicios, cobro (en línea o
efectivo) y administración del salón..

La estructura y responsabilidades del proyecto están documentadas en
`docs/ARCHITECTURE.md`..

## Cómo probarlo en tu computador

1. Entra a `backend/`, sigue su propio README (`npm install`, copiar
   `.env.example` a `.env`, `npm start`). Queda corriendo en
   `http://localhost:4000`.
2. Abre `index.html` en el navegador (o sírvelo con `npx serve .`).
3. Si el backend corre en otra URL, cambia `API_BASE` en `js/config.js`.

## Funciones del panel y del backend

- **Servicios editables**: la dueña crea, edita, activa/desactiva y elimina servicios desde el panel (se guardan en la base de datos; `config/servicios.js` solo siembra el catálogo la primera vez).
- **Resumen real**: reservas, cancelaciones, servicio estrella, clientas recurrentes, ingresos e informe por estado del mes (`GET /api/estadisticas`).
- **Clientas**: lista con filtros y ficha con historial completo (`/api/clientes`). Los turnos ahora se conservan 1 año (antes 7 días) para que haya historial.
- **Cancelación por la clienta**: al reservar recibe un enlace `cancelar.html?t=...` (también aparece en su tarjeta "Tu turno"); la dueña puede copiarlo desde cada cita. La política (horas mínimas + mensaje) se configura en Ajustes.
- **Aprobar/rechazar** pagos en efectivo desde el panel.
