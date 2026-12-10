-- Beatifull Nails: migración 0002
-- 1) Guarda la descripción libre que escribe la clienta al reservar.
-- 2) Siembra el horario semanal por defecto (Lun–Sáb 08:00–17:30, Dom 08:00–14:00)
--    para que los clientes vean los días abiertos y puedan tomar hora.

ALTER TABLE turnos ADD COLUMN cliente_descripcion TEXT NOT NULL DEFAULT '';

INSERT OR IGNORE INTO horario_semanal (dia_semana, abierto, hora_inicio, hora_fin) VALUES
(0, 1, '08:00', '14:00'), -- Domingo
(1, 1, '08:00', '17:30'), -- Lunes
(2, 1, '08:00', '17:30'), -- Martes
(3, 1, '08:00', '17:30'), -- Miércoles
(4, 1, '08:00', '17:30'), -- Jueves
(5, 1, '08:00', '17:30'), -- Viernes
(6, 1, '08:00', '17:30'); -- Sábado


