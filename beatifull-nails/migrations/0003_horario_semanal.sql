-- Beatifull Nails: migración 0003
-- Siembra el horario semanal por defecto en caso de que la migración 0002
-- no lo haya hecho (por ejemplo, si se aplicó antes de agregar los INSERTs).
INSERT OR IGNORE INTO horario_semanal (dia_semana, abierto, hora_inicio, hora_fin) VALUES
(0, 1, '08:00', '14:00'), -- Domingo
(1, 1, '08:00', '17:30'), -- Lunes
(2, 1, '08:00', '17:30'), -- Martes
(3, 1, '08:00', '17:30'), -- Miércoles
(4, 1, '08:00', '17:30'), -- Jueves
(5, 1, '08:00', '17:30'), -- Viernes
(6, 1, '08:00', '17:30'); -- Sábado
