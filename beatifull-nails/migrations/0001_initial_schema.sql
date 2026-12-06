-- Beatifull Nails: esquema inicial para Cloudflare D1.
-- Conserva las tablas y nombres usados por el backend Express/SQLite actual.
-- Esta migración crea estructura; los datos se importan por separado.

CREATE TABLE IF NOT EXISTS horario_semanal (
  dia_semana INTEGER PRIMARY KEY CHECK (dia_semana BETWEEN 0 AND 6),
  abierto INTEGER NOT NULL DEFAULT 1,
  hora_inicio TEXT NOT NULL,
  hora_fin TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cierres_fecha (
  fecha TEXT PRIMARY KEY,
  cerrado INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS configuracion_dia (
  fecha TEXT PRIMARY KEY,
  capacidad INTEGER,
  minutos_por_cliente INTEGER,
  usa_horarios_exactos INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS horarios_exactos (
  fecha TEXT NOT NULL,
  hora TEXT NOT NULL,
  PRIMARY KEY (fecha, hora)
);

CREATE TABLE IF NOT EXISTS horarios_exactos_semanal (
  dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora TEXT NOT NULL,
  PRIMARY KEY (dia_semana, hora)
);

CREATE TABLE IF NOT EXISTS turnos (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  hora TEXT,
  cliente_nombre TEXT NOT NULL,
  cliente_telefono TEXT NOT NULL,
  metodo_pago TEXT NOT NULL CHECK (metodo_pago IN ('linea', 'efectivo')),
  estado TEXT NOT NULL DEFAULT 'pendiente_pago'
    CHECK (estado IN ('pendiente_pago', 'pendiente_aprobacion', 'confirmado', 'rechazado', 'completado', 'cancelado')),
  total INTEGER NOT NULL,
  pago_id TEXT,
  notificacion_player_id TEXT,
  creado_en TEXT NOT NULL,
  aviso_enviado INTEGER NOT NULL DEFAULT 0,
  cancel_token TEXT
);

CREATE TABLE IF NOT EXISTS turno_servicios (
  turno_id TEXT NOT NULL,
  servicio_id TEXT NOT NULL,
  nombre TEXT NOT NULL,
  precio INTEGER NOT NULL,
  FOREIGN KEY (turno_id) REFERENCES turnos(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS servicios (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  precio INTEGER NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  activo INTEGER NOT NULL DEFAULT 1,
  orden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_turnos_fecha ON turnos(fecha);
CREATE INDEX IF NOT EXISTS idx_turnos_cancel_token ON turnos(cancel_token);
CREATE INDEX IF NOT EXISTS idx_turno_servicios_turno ON turno_servicios(turno_id);

-- Catálogo inicial igual al definido en backend/src/config/servicios.js.
-- Si luego se importan servicios guardados en SQLite, esos registros
-- reemplazarán estos valores mediante el archivo de importación.
INSERT OR IGNORE INTO servicios (id, nombre, precio, descripcion, activo, orden) VALUES
('pestañas', 'pestañas', 20000, '', 1, 0),
('estilo pelo natural', 'estilo pelo natural', 30000, '', 1, 1),
('gusanillos con kanekalon', 'gusanillos con kanekalon', 60000, '', 1, 2),
('trenzas normales', 'trenzas normales', 90000, '', 1, 3),
('pelucas', 'pelucas', 50000, '', 1, 4),
('semimanos', 'Semipermanente manos+uñas (mujer)', 65000, '', 1, 5),
('semipies', 'Semipermanente pies (mujer)', 55000, '', 1, 6),
('semihombre', 'Semipermanente mano (hombre)', 35000, '', 1, 7),
('semipies2', 'Semipermanente pies (hombre)', 25000, '', 1, 8),
('dipping', 'Dipping', 70000, '', 1, 9),
('gel', 'Gel', 65000, '', 1, 10),
('presson', 'Press On', 80000, '', 1, 11),
('acrilico', 'Acrílico', 85000, '', 1, 12),
('polygel', 'Polygel', 75000, '', 1, 13),
('forrado', 'Forrado de acrílico', 80000, '', 1, 14),
('acriesculpido', 'Acrílico esculpido', 100000, '', 1, 15),
('acriencapsulado', 'Acrílico esculpido + encapsulado', 120000, '', 1, 16),
('gelrubber', 'Gel rubber', 55000, '', 1, 17),
('buildergel', 'Builder gel', 60000, '', 1, 18),
('retoque', 'Retoque', -15000, '', 1, 19);
