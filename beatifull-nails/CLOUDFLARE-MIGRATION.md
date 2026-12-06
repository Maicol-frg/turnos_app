# Migración de Beatifull Nails a Cloudflare Workers + D1

## Archivos añadidos
- `src/index.js`: API Worker con rutas compatibles con `js/api.js` y los endpoints usados por el panel.
- `wrangler.toml`: configuración del Worker y binding D1.

## Antes de desplegar
1. Crear D1 `beatifull-nails-db` y poner el ID real en `wrangler.toml`.
2. Configurar secretos `OWNER_PIN`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY`.
3. Aplicar migración `npx wrangler d1 migrations apply beatifull-nails-db --remote`.
4. Importar los datos privados con `npx wrangler d1 execute beatifull-nails-db --remote --file=migrations/data-import.sql` (el SQL privado no se sube a Git).
5. Desplegar con `npx wrangler deploy`.
6. Cambiar `js/config.js` por el dominio real `*.workers.dev` y publicar el frontend.
7. Configurar Stripe webhook a `/api/pagos/webhook` para `payment_intent.succeeded`.

## Importante
- No subir `.env`, `*.db`, `*.db-wal`, `*.db-shm` ni `migrations/data-import.sql`.
- El archivo `backend/src/data/beatifull-nails.db` del proyecto local es el respaldo original y no debe borrarse.
- Las notificaciones programadas usan Cron Triggers.
- Esta migración requiere pruebas reales de reservas, horarios, pagos y notificaciones antes de pasar a `main`.
