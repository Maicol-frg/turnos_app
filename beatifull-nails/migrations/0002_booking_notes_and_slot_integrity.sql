-- Keep client notes available to the owner and make an exact slot exclusive.
ALTER TABLE turnos ADD COLUMN cliente_descripcion TEXT NOT NULL DEFAULT '';

-- A usable weekly default exists even on a new D1 database. The owner can
-- replace these opening hours and exact slots from administration.
INSERT OR IGNORE INTO horario_semanal (dia_semana, abierto, hora_inicio, hora_fin) VALUES
  (0, 0, '08:00', '17:30'),
  (1, 1, '08:00', '17:30'),
  (2, 1, '08:00', '17:30'),
  (3, 1, '08:00', '17:30'),
  (4, 1, '08:00', '17:30'),
  (5, 1, '08:00', '17:30'),
  (6, 1, '08:00', '17:30');

-- A partial unique index lets cancelled or rejected bookings free the slot,
-- while preventing two active bookings from claiming the same date and hour.
CREATE UNIQUE INDEX IF NOT EXISTS idx_turnos_active_exact_slot
  ON turnos(fecha, hora)
  WHERE hora IS NOT NULL
    AND estado IN ('pendiente_pago', 'pendiente_aprobacion', 'confirmado', 'completado');

-- Capacity-mode bookings have no exact hour, so a trigger closes the race
-- between checking availability and inserting the last available booking.
CREATE TRIGGER IF NOT EXISTS prevent_turnos_over_capacity
BEFORE INSERT ON turnos
WHEN NEW.hora IS NULL
 AND (SELECT COUNT(*) FROM turnos
      WHERE fecha = NEW.fecha
        AND hora IS NULL
        AND estado IN ('pendiente_pago', 'pendiente_aprobacion', 'confirmado', 'completado'))
     >= COALESCE((SELECT capacidad FROM configuracion_dia WHERE fecha = NEW.fecha), 18)
BEGIN
  SELECT RAISE(ABORT, 'sin_cupo');
END;
