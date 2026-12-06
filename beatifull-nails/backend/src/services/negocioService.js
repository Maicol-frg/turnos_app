const crypto = require('crypto');
const db = require('../db');
const cola = require('./colaService');

const ACTIVOS = ['pendiente_pago', 'pendiente_aprobacion', 'confirmado', 'completado'];
const CANCELADOS = ['cancelado', 'rechazado'];
const marcas = (arr) => arr.map(() => '?').join(',');
const digitos = (t) => String(t || '').replace(/[^0-9]/g, '');
const pad = (n) => String(n).padStart(2, '0');

function hoyLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------- Servicios ----------
function aServicio(f) { return { id: f.id, nombre: f.nombre, precio: f.precio, descripcion: f.descripcion, activo: !!f.activo }; }

function listarServicios(incluirInactivos) {
  const filas = db.prepare(
    `SELECT id, nombre, precio, descripcion, activo FROM servicios ${incluirInactivos ? '' : 'WHERE activo = 1'} ORDER BY orden, rowid`
  ).all();
  return filas.map(aServicio);
}

function buscarServicioActivo(id) {
  const f = db.prepare('SELECT id, nombre, precio, descripcion, activo FROM servicios WHERE id = ? AND activo = 1').get(id);
  return f ? aServicio(f) : null;
}

function idDesdeNombre(nombre) {
  const base = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'servicio';
  let id = base, n = 2;
  while (db.prepare('SELECT 1 FROM servicios WHERE id = ?').get(id)) id = `${base}-${n++}`;
  return id;
}

// Crea o actualiza. Para actualizar, solo hace falta mandar el id y los campos que cambian.
function guardarServicio({ id, nombre, precio, descripcion, activo }) {
  const existente = id ? db.prepare('SELECT * FROM servicios WHERE id = ?').get(id) : null;
  if (id && !existente) return { ok: false, error: 'no_encontrado', message: 'No se encontró el servicio.' };

  const nombreFinal = nombre !== undefined ? String(nombre).trim() : existente && existente.nombre;
  const precioFinal = precio !== undefined ? Number(precio) : existente && existente.precio;
  if (!nombreFinal) return { ok: false, error: 'nombre_requerido', message: 'El servicio necesita un nombre.' };
  if (!Number.isInteger(precioFinal)) return { ok: false, error: 'precio_invalido', message: 'El precio debe ser un número entero.' };

  const descripcionFinal = descripcion !== undefined ? String(descripcion).trim() : (existente ? existente.descripcion : '');
  const activoFinal = activo !== undefined ? (activo ? 1 : 0) : (existente ? existente.activo : 1);

  if (existente) {
    db.prepare('UPDATE servicios SET nombre=?, precio=?, descripcion=?, activo=? WHERE id=?')
      .run(nombreFinal, precioFinal, descripcionFinal, activoFinal, id);
    return { ok: true, servicio: aServicio({ id, nombre: nombreFinal, precio: precioFinal, descripcion: descripcionFinal, activo: activoFinal }) };
  }
  const nuevoId = idDesdeNombre(nombreFinal);
  const orden = db.prepare('SELECT COALESCE(MAX(orden), 0) + 1 AS o FROM servicios').get().o;
  db.prepare('INSERT INTO servicios (id, nombre, precio, descripcion, activo, orden) VALUES (?,?,?,?,?,?)')
    .run(nuevoId, nombreFinal, precioFinal, descripcionFinal, activoFinal, orden);
  return { ok: true, servicio: aServicio({ id: nuevoId, nombre: nombreFinal, precio: precioFinal, descripcion: descripcionFinal, activo: activoFinal }) };
}

function eliminarServicio(id) {
  return db.prepare('DELETE FROM servicios WHERE id = ?').run(id).changes > 0;
}

// ---------- Política de cancelación ----------
function obtenerPolitica() {
  const get = (k) => (db.prepare('SELECT valor FROM ajustes WHERE clave = ?').get(k) || {}).valor;
  const horas = parseInt(get('cancelacion_horas'), 10);
  const horasMinimas = Number.isFinite(horas) ? horas : 2;
  const texto = get('cancelacion_texto') || '';
  const base = horasMinimas > 0
    ? `Puedes cancelar tu turno hasta ${horasMinimas} hora${horasMinimas === 1 ? '' : 's'} antes de la hora reservada.`
    : 'Puedes cancelar tu turno en cualquier momento antes de que sea atendido.';
  return { horasMinimas, texto, descripcion: texto ? `${base} ${texto}` : base };
}

function guardarPolitica({ horasMinimas, texto }) {
  const h = parseInt(horasMinimas, 10);
  if (!Number.isFinite(h) || h < 0 || h > 168) return { ok: false, error: 'horas_invalidas', message: 'Las horas deben estar entre 0 y 168.' };
  const up = db.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor');
  up.run('cancelacion_horas', String(h));
  up.run('cancelacion_texto', String(texto || '').trim().slice(0, 300));
  return { ok: true, politica: obtenerPolitica() };
}

// ---------- Cancelación por enlace ----------
function nuevoTokenCancelacion() { return crypto.randomBytes(12).toString('hex'); }

function limiteDeCancelacion(turno, horas) {
  const base = cola.obtenerHorarioBase(turno.fecha);
  const hora = turno.hora || (base && base.horaInicio) || '08:00';
  return new Date(new Date(`${turno.fecha}T${hora}:00`).getTime() - horas * 3600000);
}

function infoCancelacion(token) {
  const t = token ? db.prepare(
    `SELECT id, fecha, hora, cliente_nombre AS clienteNombre, estado, total, metodo_pago AS metodoPago FROM turnos WHERE cancel_token = ?`
  ).get(token) : null;
  if (!t) return { ok: false, error: 'no_encontrado', message: 'Este enlace no es válido o el turno ya no existe.' };

  const politica = obtenerPolitica();
  let puedeCancelar = true, motivo = '';
  if (CANCELADOS.includes(t.estado)) { puedeCancelar = false; motivo = 'Este turno ya está cancelado.'; }
  else if (t.estado === 'completado') { puedeCancelar = false; motivo = 'Este turno ya fue atendido.'; }
  else if (new Date() > limiteDeCancelacion(t, politica.horasMinimas)) {
    puedeCancelar = false;
    motivo = `Ya pasó el plazo para cancelar (${politica.horasMinimas} h antes). Escríbenos por WhatsApp si necesitas ayuda.`;
  }
  const servicios = db.prepare('SELECT nombre, precio FROM turno_servicios WHERE turno_id = ?').all(t.id);
  const { id, ...publico } = t;
  return { ok: true, turno: { ...publico, servicios }, politica, puedeCancelar, motivo };
}

function cancelarPorToken(token) {
  const info = infoCancelacion(token);
  if (!info.ok) return info;
  if (!info.puedeCancelar) return { ok: false, error: 'no_permitido', message: info.motivo };
  db.prepare(`UPDATE turnos SET estado = 'cancelado' WHERE cancel_token = ?`).run(token);
  return { ok: true, message: 'Tu turno fue cancelado. ¡Gracias por avisar!' };
}

// ---------- Estadísticas del mes ----------
function estadisticas() {
  const d = new Date();
  const mes = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const filas = db.prepare('SELECT estado, COUNT(*) AS n, COALESCE(SUM(total), 0) AS suma FROM turnos WHERE fecha LIKE ? GROUP BY estado').all(mes + '-%');
  const n = (e) => (filas.find((f) => f.estado === e) || { n: 0 }).n;

  const top = db.prepare(
    `SELECT ts.nombre AS nombre, COUNT(*) AS cantidad FROM turno_servicios ts JOIN turnos t ON t.id = ts.turno_id
     WHERE t.fecha LIKE ? AND t.estado IN (${marcas(ACTIVOS)}) GROUP BY ts.servicio_id, ts.nombre ORDER BY cantidad DESC, ts.nombre LIMIT 5`
  ).all(mes + '-%', ...ACTIVOS);

  const porTel = new Map();
  db.prepare(`SELECT cliente_telefono AS tel FROM turnos WHERE estado IN (${marcas(ACTIVOS)})`).all(...ACTIVOS)
    .forEach((r) => porTel.set(digitos(r.tel), (porTel.get(digitos(r.tel)) || 0) + 1));

  const completadas = filas.find((f) => f.estado === 'completado');
  return {
    mes,
    totalReservas: ACTIVOS.reduce((s, e) => s + n(e), 0),
    cancelaciones: n('cancelado') + n('rechazado'),
    servicioEstrella: top.length ? top[0].nombre : null,
    clientasRecurrentes: [...porTel.values()].filter((v) => v > 1).length,
    topServicios: top,
    ingresosMes: completadas ? completadas.suma : 0,
    porEstado: {
      pendiente: n('pendiente_pago') + n('pendiente_aprobacion'),
      confirmada: n('confirmado'),
      completada: n('completado'),
      cancelada: n('cancelado') + n('rechazado')
    }
  };
}

// ---------- Clientas ----------
function listarClientes() {
  const hoy = hoyLocal();
  const filas = db.prepare('SELECT fecha, cliente_nombre AS nombre, cliente_telefono AS telefono, estado, total FROM turnos ORDER BY fecha, hora').all();
  const mapa = new Map();
  filas.forEach((t) => {
    const k = digitos(t.telefono) || t.nombre.toLowerCase();
    const c = mapa.get(k) || { nombre: t.nombre, telefono: t.telefono, citas: 0, proximas: 0, canceladas: 0, completadas: 0, gastado: 0, ultima: t.fecha };
    c.nombre = t.nombre; c.telefono = t.telefono;
    if (CANCELADOS.includes(t.estado)) c.canceladas++;
    else {
      c.citas++;
      if (t.estado === 'completado') { c.completadas++; c.gastado += t.total; }
      else if (t.fecha >= hoy) c.proximas++;
    }
    if (t.fecha > c.ultima) c.ultima = t.fecha;
    mapa.set(k, c);
  });
  const lista = [...mapa.values()];
  const norm = (c) => c.nombre.trim().toLowerCase();
  lista.forEach((c) => {
    c.incompleta = digitos(c.telefono).length < 10;
    c.duplicada = lista.some((o) => o !== c && (norm(o) === norm(c) || (digitos(o.telefono) && digitos(o.telefono) === digitos(c.telefono))));
  });
  return lista.sort((a, b) => (a.ultima < b.ultima ? 1 : -1));
}

function detalleCliente(telefono) {
  const tel = digitos(telefono);
  if (!tel) return null;
  const turnos = db.prepare(
    'SELECT id, fecha, hora, cliente_nombre AS nombre, cliente_telefono AS telefono, estado, total FROM turnos ORDER BY fecha DESC, hora DESC'
  ).all().filter((t) => digitos(t.telefono) === tel);
  if (!turnos.length) return null;

  const servicios = db.prepare('SELECT nombre, precio FROM turno_servicios WHERE turno_id = ?');
  const historial = turnos.map((t) => ({ id: t.id, fecha: t.fecha, hora: t.hora, estado: t.estado, total: t.total, servicios: servicios.all(t.id) }));
  const vivos = historial.filter((t) => !CANCELADOS.includes(t.estado));
  return {
    nombre: turnos[0].nombre,
    telefono: turnos[0].telefono,
    citas: vivos.length,
    completadas: historial.filter((t) => t.estado === 'completado').length,
    canceladas: historial.length - vivos.length,
    gastado: historial.filter((t) => t.estado === 'completado').reduce((s, t) => s + t.total, 0),
    historial
  };
}

module.exports = {
  ACTIVOS, listarServicios, buscarServicioActivo, guardarServicio, eliminarServicio,
  obtenerPolitica, guardarPolitica, nuevoTokenCancelacion, infoCancelacion, cancelarPorToken,
  estadisticas, listarClientes, detalleCliente
};
