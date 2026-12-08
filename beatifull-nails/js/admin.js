/*
 * BEATIFULL NAILS â€” Panel de administraciÃ³n (admin.html)
 *
 * Pantalla privada para la dueÃ±a con las secciones: Hoy, Agenda, Clientes,
 * Servicios, Resumen y Ajustes. NavegaciÃ³n inferior tipo Camila Nails, pero
 * con la identidad visual completa de Beatifull Nails (vino tinto, dorado
 * champagne, Fraunces + Manrope).
 *
 * Consume la API REST propia (Node + Express + SQLite) definida en backend/.
 * Todas las peticiones administrativas llevan el token de sesiÃ³n (JWT).
 *
 * Endpoints consumidos:
 *   POST  /api/owner/login        â€” valida PIN, devuelve token
 *   GET   /api/owner/verificar    â€” verifica sesiÃ³n activa
 *   GET   /api/horarios/dias?c=10 â€” prÃ³ximos dÃ­as (Agenda / Hoy)
 *   GET   /api/horarios/semanal   â€” horario semanal (Ajustes)
 *   PUT   /api/horarios/semanal   â€” guardar horario semanal (Ajustes)
 *   GET   /api/horarios/:fecha    â€” disponibilidad de un dÃ­a
 *   PUT   /api/horarios/:fecha/configuracion â€” capacidad / horarios exactos
 *   PUT/DELETE /api/horarios/:fecha/cierre â€” abrir/cerrar dÃ­a puntual
 *   GET   /api/turnos/:fecha      â€” turnos de un dÃ­a (con token: telÃ©fono y servicios privados)
 *   PATCH /api/turnos/:id/atendido â€” marcar/desmarcar atendida
 *   PATCH /api/turnos/:id/hora     â€” cambiar hora de cita
 *   DELETE /api/turnos/:id        â€” eliminar cita
 *   GET   /api/servicios          â€” listar catÃ¡logo
 *   POST  /servicios/save         â€” crear/actualizar servicio (pendiente en backend)
 *   POST  /servicios/delete       â€” desactivar servicio (pendiente en backend)
 *   GET   /estadisticas           â€” mÃ©tricas del mes (pendiente en backend)
 */

(function () {
  // ---------- ConfiguraciÃ³n (reusa valores de js/config.js si estÃ¡n expuestos) ----------
  // API_BASE viene de js/config.js (local â†’ localhost:4000, producciÃ³n â†’ Railway).
  const TOKEN_KEY = 'beatifullnails_owner_token';

  const MESES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
    'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];
  const DIAS_SEMANA = [
    'Domingo', 'Lunes', 'Martes', 'MiÃ©rcoles', 'Jueves', 'Viernes', 'SÃ¡bado'
  ];
  const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'MiÃ©', 'Jue', 'Vie', 'SÃ¡b'];

  // ---------- Estado ----------
  let token = null;
  let currentSection = 'hoy';
  let fechaSeleccionada = new Date();

  let turnosHoy = [];
  let servicios = [];
  let agendaDias = [];
  let clientesLista = [];
  let estadisticas = {};
  let horarioSemanal = [];

  // ---------- Utilidades ----------
  function fmtDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function fmt12h(hhmm) {
    if (!hhmm) return '';
    const [hStr, mStr] = hhmm.split(':');
    let h = parseInt(hStr, 10);
    const m = (mStr || '00').padStart(2, '0');
    const ampm = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (h === 0) h = 12;
    return `${h}:${m}${ampm}`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  function formatCOP(n) {
    const num = Number(n) || 0;
    return (num < 0 ? '-$' : '$') + Math.abs(num).toLocaleString('es-CO');
  }

  function showToast(msg, ms = 2200) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), ms);
  }

  function prettyDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return `${DIAS_SEMANA[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
  }

  // ---------- Capa de API ----------
  async function apiRequest(path, opciones = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;

    const res = await fetch(API_BASE + path, {
      ...opciones,
      headers,
      cache: 'no-store'
    });

    let data;
    try { data = await res.json(); } catch (e) { data = {}; }

    if (!res.ok) {
      if (data.error === 'no_autorizado') {
        const err = new Error(data.message || 'SesiÃ³n expirada.');
        err.noAutorizado = true;
        throw err;
      }
      throw new Error((data && data.message) || 'No se pudo conectar con el servidor.');
    }
    return data;
  }

  // ---------- AutenticaciÃ³n ----------
  async function login(pin) {
    const data = await apiRequest('/owner/login', {
      method: 'POST',
      body: JSON.stringify({ pin })
    });
    token = data.token;
    try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) {}
    return data;
  }

  function guardarToken(tok) {
    token = tok;
    try { sessionStorage.setItem(TOKEN_KEY, tok); } catch (e) {}
  }

  function borrarToken() {
    token = null;
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

  async function verificarSesion() {
    try {
      await apiRequest('/owner/verificar');
      return true;
    } catch (e) {
      borrarToken();
      return false;
    }
  }

  function cerrarSesion() {
    borrarToken();
    mostrarPanel(false);
    $('pinInput').value = '';
    setPinError('');
    showToast('SesiÃ³n cerrada.');
  }

  // ---------- Fetch de datos ----------
  async function cargarTurnosDia(fecha) {
    const clave = fmtDateKey(fecha);
    const data = await apiRequest(`/turnos/${clave}`);
    turnosHoy = Array.isArray(data) ? data : (data.turnos || []);
    return turnosHoy;
  }

  async function cargarAgenda() {
    const data = await apiRequest('/horarios/dias?cantidad=10');
    agendaDias = Array.isArray(data) ? data : [];
    return agendaDias;
  }

  async function cargarServicios() {
    const data = await apiRequest('/servicios?todos=1');
    servicios = Array.isArray(data) ? data : [];
    return servicios;
  }

  async function cargarEstadisticas() {
    try {
      const data = await apiRequest('/estadisticas');
      estadisticas = data || {};
      return estadisticas;
    } catch (e) {
      // Endpoint puede no existir aÃºn en el backend
      estadisticas = {};
      return estadisticas;
    }
  }

  async function cargarHorarioSemanal() {
    const data = await apiRequest('/horarios/semanal');
    horarioSemanal = Array.isArray(data) ? data : [];
    return horarioSemanal;
  }

  // ---------- Acciones sobre turnos ----------
  async function toggleAtendido(id) {
    return apiRequest(`/turnos/${id}/atendido`, { method: 'PATCH' });
  }

  async function cambiarHoraTurno(id, hora) {
    return apiRequest(`/turnos/${id}/hora`, {
      method: 'PATCH',
      body: JSON.stringify({ hora })
    });
  }

  async function eliminarCita(id) {
    return apiRequest(`/turnos/${id}`, { method: 'DELETE' });
  }

  async function toggleCerrarDia(fecha, cerrado) {
    const clave = fmtDateKey(fecha);
    return apiRequest(`/horarios/${clave}/cierre`, {
      method: cerrado ? 'PUT' : 'DELETE',
      body: cerrado ? JSON.stringify({ cerrado: true }) : undefined
    });
  }

  async function guardarConfiguracionDia(fecha, config) {
    const clave = fmtDateKey(fecha);
    return apiRequest(`/horarios/${clave}/configuracion`, {
      method: 'PUT',
      body: JSON.stringify(config)
    });
  }

  async function guardarHorarioSemanal(dias) {
    return apiRequest('/horarios/semanal', {
      method: 'PUT',
      body: JSON.stringify({ dias })
    });
  }

  // ---------- CRUD Servicios ----------
  async function saveServicio(servicio) {
    return apiRequest('/servicios/save', {
      method: 'POST',
      body: JSON.stringify(servicio)
    });
  }

  async function deleteServicio(id) {
    return apiRequest('/servicios/delete', {
      method: 'POST',
      body: JSON.stringify({ id })
    });
  }

  // ---------- Interfaz ----------
  const $ = (id) => document.getElementById(id);
  const ic = (n) => `<svg class="icon"><use href="#i-${n}"/></svg>`;
  const esc = (v) => escapeHtml(String(v == null ? '' : v)).replace(/"/g, '&quot;');
  const TITLES = { hoy: 'Hoy', agenda: 'Agenda', clientes: 'Clientas', servicios: 'Servicios', resumen: 'Resumen', ajustes: 'Ajustes' };
  const ESTADO = {
    pendiente_aprobacion: ['warn', 'Por aprobar'], pendiente_pago: ['info', 'Pago pendiente'],
    confirmado: ['gold', 'Confirmada'], completado: ['ok', 'Atendida'],
    rechazado: ['danger', 'Rechazada'], cancelado: ['danger', 'Cancelada']
  };
  const esCancelado = (t) => t.estado === 'rechazado' || t.estado === 'cancelado';
  let diaHoy = { abierto: true, libres: null, capacidad: null };
  let agendaSel = null, turnosAgenda = [], filtroClientes = 'todas';

  function mostrarPanel(on) {
    $('loginScreen').style.display = on ? 'none' : 'grid';
    $('adminPanel').style.display = on ? 'block' : 'none';
  }
  function setPinError(msg) { const e = $('pinError'); e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; }
  const vacio = (icono, t, p) => `<div class="empty-state">${ic(icono)}<h2>${t}</h2><p>${p}</p></div>`;

  // ---------- Modales ----------
  function closeModal() { $('modalRoot').innerHTML = ''; }
  function openModal({ title, html, icon, danger }) {
    $('modalRoot').innerHTML = `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><div>${icon ? `<div class="modal-ico${danger ? ' danger' : ''}">${ic(icon)}</div>` : ''}<h2>${esc(title)}</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Cerrar">${ic('x')}</button></div>${html}</div></div>`;
    const bg = $('modalRoot').firstElementChild;
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) closeModal(); });
    bg.querySelector('[data-close]').addEventListener('click', closeModal);
    return bg.querySelector('.modal');
  }
  function confirmModal({ title, text, label, danger }) {
    return new Promise((res) => {
      const m = openModal({ title, icon: danger ? 'trash' : 'check', danger, html: `<p class="modal-text">${text}</p>
        <div class="modal-actions"><button type="button" class="button outline" data-no>Volver</button>
        <button type="button" class="button ${danger ? 'danger' : 'primary'}" data-yes>${esc(label || 'Confirmar')}</button></div>` });
      m.querySelector('[data-no]').onclick = () => { closeModal(); res(false); };
      m.querySelector('[data-close]').onclick = () => { closeModal(); res(false); };
      m.querySelector('[data-yes]').onclick = () => { closeModal(); res(true); };
    });
  }
  function askHora(horaActual) {
    return new Promise((res) => {
      const m = openModal({ title: 'Cambiar hora', icon: 'clock', html: `<div class="modal-body"><div class="field"><label>Nueva hora</label>
        <input type="time" id="mHora" value="${esc(horaActual)}"></div></div>
        <div class="modal-actions"><button type="button" class="button outline" data-no>Volver</button><button type="button" class="button primary" data-yes>Guardar</button></div>` });
      m.querySelector('[data-no]').onclick = () => { closeModal(); res(null); };
      m.querySelector('[data-yes]').onclick = () => { const v = m.querySelector('#mHora').value; closeModal(); res(v || null); };
    });
  }

  // ---------- Utilidades de turnos ----------
  const digitos = (t) => String(t || '').replace(/[^0-9]/g, '');
  function waUrl(tel, nombre) {
    let n = digitos(tel); if (n.length === 10) n = '57' + n;
    return `https://wa.me/${n}?text=${encodeURIComponent(`Hola ${nombre || ''}, te escribimos de Beatifull Nails ðŸ’…`)}`;
  }
  function filaTurno(t) {
    const [cls, txt] = ESTADO[t.estado] || ['warn', t.estado];
    const hora = t.hora ? fmt12h(t.hora) : '';
    const serv = (t.servicios || []).map((x) => x.nombre).join(', ') || 'Sin servicio';
    const tel = t.clienteTelefono || '';
    const id = esc(t.id);
    const descHtml = t.descripcion ? `<div class="recent-desc">${esc(t.descripcion)}</div>` : '';
    const porAprobar = t.estado === 'pendiente_aprobacion';
    const viva = t.estado === 'confirmado' || t.estado === 'completado';
    const acciones = [
      tel ? `<a class="icon-btn sm wa" title="WhatsApp" target="_blank" rel="noopener" href="${esc(waUrl(tel, t.clienteNombre))}">${ic('whatsapp')}</a>` : '',
      tel ? `<a class="icon-btn sm" title="Llamar" href="tel:${esc(tel.replace(/[^0-9+]/g, ''))}">${ic('phone')}</a>` : '',
      t.cancelToken && !esCancelado(t) && t.estado !== 'completado' ? `<button class="icon-btn sm" title="Copiar enlace para que la clienta cancele" data-act="enlace" data-token="${esc(t.cancelToken)}">${ic('external')}</button>` : '',
      t.hora && t.estado === 'confirmado' ? `<button class="icon-btn sm" title="Cambiar hora" data-act="hora" data-id="${id}" data-hora="${esc(t.hora)}">${ic('clock')}</button>` : '',
      porAprobar ? `<button class="icon-btn sm ok" title="Aprobar" data-act="aprobar" data-id="${id}">${ic('check')}</button>
                    <button class="icon-btn sm danger" title="Rechazar" data-act="rechazar" data-id="${id}">${ic('x')}</button>` : '',
      viva ? `<button class="icon-btn sm ok" title="${t.estado === 'completado' ? 'Volver a pendiente' : 'Marcar atendida'}" data-act="atendido" data-id="${id}">${ic('check')}</button>` : '',
      `<button class="icon-btn sm danger" title="Eliminar cita" data-act="eliminar" data-id="${id}" data-name="${esc(t.clienteNombre)}">${ic('trash')}</button>`
    ].join('');
    return `<div class="recent-row">
      <div class="recent-time">${hora || 'â€”'}<small>${hora ? 'turno' : 'sin hora'}</small></div>
      <div class="recent-main"><strong>${esc(t.clienteNombre || 'Clienta')}</strong><small>${esc(serv)} Â· ${esc(tel || 'Sin telÃ©fono')}</small>${t.clienteDescripcion ? `<small class="client-note"><b>DescripciÃ³n:</b> ${esc(t.clienteDescripcion)}</small>` : ''}</div>

      <span class="badge ${cls}">${txt}</span><div class="row-actions">${acciones}</div></div>`;
  }
  const refrescar = () => (currentSection === 'agenda' ? cargarYRenderizarAgenda() : cargarYRenderizarHoy());

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id } = b.dataset;
    try {
      if (act === 'enlace') {
        const url = new URL('cancelar.html?t=' + b.dataset.token, location.href).href;
        try { await navigator.clipboard.writeText(url); showToast('Enlace de cancelaciÃ³n copiado.'); }
        catch (_) { window.prompt('Copia este enlace:', url); }
        return;
      }
      if (act === 'hora') {
        const nueva = await askHora(b.dataset.hora);
        if (!nueva) return;
        await cambiarHoraTurno(id, nueva); showToast('Hora actualizada.');
      } else if (act === 'eliminar') {
        if (!(await confirmModal({ title: 'Eliminar cita', text: `Â¿Eliminar la cita de <b>${esc(b.dataset.name)}</b>? No se puede deshacer.`, label: 'Eliminar', danger: true }))) return;
        await eliminarCita(id); showToast('Cita eliminada.');
      } else if (act === 'atendido') {
        await toggleAtendido(id); showToast('Cita actualizada.');
      } else if (act === 'aprobar' || act === 'rechazar') {
        await apiRequest(`/turnos/${id}/${act}`, { method: 'PATCH' });
        showToast(act === 'aprobar' ? 'Turno aprobado.' : 'Turno rechazado.');
      }
      await refrescar();
    } catch (err) {
      showToast(err.message || 'No se pudo completar la acciÃ³n.');
      if (err.noAutorizado) cerrarSesion();
    }
  });

  // ---------- NavegaciÃ³n ----------
  function showSection(id) {
    currentSection = id;
    document.querySelectorAll('.section').forEach((x) => x.classList.toggle('active', x.id === 'sec-' + id));
    document.querySelectorAll('[data-section]').forEach((n) => n.classList.toggle('active', n.dataset.section === id));
    $('sectionTitle').textContent = TITLES[id] || '';
    window.scrollTo(0, 0);
  }
  function cargarSeccion(id) {
    ({ hoy: cargarYRenderizarHoy, agenda: cargarYRenderizarAgenda, clientes: cargarYRenderizarClientes,
       servicios: cargarYRenderizarServicios, resumen: cargarYRenderizarResumen, ajustes: cargarYRenderizarAjustes })[id]();
  }

  // ---------- Hoy ----------
  function updateStatusChip() {
    const chip = $('statusChip');
    chip.innerHTML = '<i></i>' + (diaHoy.abierto ? 'Abierto hoy' : 'Cerrado hoy');
    chip.className = 'status-chip' + (diaHoy.abierto ? '' : ' closed');
    $('btnCerrarHoy').querySelector('span').textContent = diaHoy.abierto ? 'Cerrar este dÃ­a' : 'Reabrir este dÃ­a';
  }
  async function cargarDiaHoy() {
    const d = await apiRequest('/horarios/' + fmtDateKey(new Date()));
    diaHoy = { abierto: !!d.abierto, libres: null, capacidad: null };
    if (!d.abierto) diaHoy.libres = 0;
    else if (d.modo === 'horarios_exactos') diaHoy.libres = (d.horas || []).filter((h) => h.libre).length;
    else if (d.modo === 'capacidad') { diaHoy.capacidad = d.capacidad; diaHoy.libres = Math.max(0, d.capacidad - d.turnosAdelante); }
  }
  async function cargarYRenderizarHoy() {
    try {
      await Promise.all([cargarTurnosDia(new Date()), cargarDiaHoy()]);
      renderHoy();
    } catch (e) {
      showToast('No se pudieron cargar los turnos de hoy.');
      if (e.noAutorizado) cerrarSesion();
    }
  }
  function renderHoy() {
    const hoy = new Date(), h = hoy.getHours();
    $('hoyDate').textContent = `${DIAS_SEMANA[hoy.getDay()]} ${hoy.getDate()} de ${MESES[hoy.getMonth()]}`;
    $('hoyGreeting').textContent = h < 12 ? 'Buenos dÃ­as' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
    const vivos = turnosHoy.filter((t) => !esCancelado(t));
    const hechas = vivos.filter((t) => t.estado === 'completado');
    const pend = vivos.filter((t) => t.estado !== 'completado');
    const canc = turnosHoy.length - vivos.length;
    $('stat-total').textContent = vivos.length;
    $('stat-pendientes').textContent = pend.length;
    $('stat-atendidas').textContent = hechas.length;
    $('stat-cupos').textContent = diaHoy.libres == null ? 'â€”' : diaHoy.libres;
    $('stat-canceladas').textContent = `${canc} cancelada${canc === 1 ? '' : 's'} hoy`;
    $('hoyLead').textContent = !diaHoy.abierto ? 'El dÃ­a estÃ¡ cerrado: nadie puede tomar turno.'
      : pend.length === 0 ? 'No tienes clientas pendientes por ahora.'
      : pend.length === 1 ? 'Tienes 1 clienta por atender.' : `Tienes ${pend.length} clientas por atender.`;
    updateStatusChip();
    const etiqueta = (t, c) => `<div style="font-size:11px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:${c};margin:6px 8px 8px;">${t}</div>`;
    $('clientesHoyList').innerHTML = !vivos.length ? vacio('calendar', 'Hoy no hay clientas en la fila', 'Cuando alguien tome un turno, aparecerÃ¡ aquÃ­.')
      : (pend.length ? etiqueta('Por atender', 'var(--gold)') + pend.map(filaTurno).join('') : '')
      + (hechas.length ? etiqueta('Atendidas', 'var(--green)') + hechas.map(filaTurno).join('') : '');
  }

  // ---------- Agenda ----------
  async function setDia(fecha, abrir) {
    const d = new Date(fecha + 'T00:00:00');
    const semanal = (horarioSemanal.find((x) => x.diaSemana == d.getDay()) || { abierto: true }).abierto;
    if (abrir === semanal) return apiRequest(`/horarios/${fecha}/cierre`, { method: 'DELETE' });
    return apiRequest(`/horarios/${fecha}/cierre`, { method: 'PUT', body: JSON.stringify({ cerrado: !abrir }) });
  }
  async function cargarYRenderizarAgenda() {
    try {
      await cargarAgenda();
      if (!agendaSel || !agendaDias.some((d) => d.fecha === agendaSel)) agendaSel = agendaDias[0] && agendaDias[0].fecha;
      const t = await apiRequest('/turnos/' + agendaSel);
      turnosAgenda = Array.isArray(t) ? t : [];
      renderAgenda();
    } catch (e) {
      showToast('No se pudo cargar la agenda.');
      if (e.noAutorizado) cerrarSesion();
    }
  }
  function renderAgenda() {
    $('agendaDias').innerHTML = '';
    agendaDias.forEach((d) => {
      const f = new Date(d.fecha + 'T00:00:00');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'day-pill' + (d.fecha === agendaSel ? ' active' : '') + (d.abierto ? '' : ' closed');
      b.innerHTML = `<small>${DIAS_CORTOS[f.getDay()]}</small><b>${f.getDate()}</b>`;
      b.onclick = () => { agendaSel = d.fecha; cargarYRenderizarAgenda(); };
      $('agendaDias').appendChild(b);
    });
    const dia = agendaDias.find((d) => d.fecha === agendaSel) || { abierto: true };
    $('btnAbrirCerrarDia').querySelector('span').textContent = dia.abierto ? 'Cerrar este dÃ­a' : 'Reabrir este dÃ­a';
    const vivos = turnosAgenda.filter((t) => !esCancelado(t));
    $('agendaDetalle').innerHTML = `
      <div class="mini-stats"><span class="mini-stat"><b>${vivos.length}</b>turnos</span>
        <span class="mini-stat"><b>${vivos.filter((t) => t.estado !== 'completado').length}</b>pendientes</span>
        <span class="mini-stat"><b>${vivos.filter((t) => t.estado === 'completado').length}</b>atendidas</span>
        <span class="mini-stat">${dia.abierto ? 'DÃ­a abierto' : 'DÃ­a cerrado'}</span></div>
      <div class="panel"><div class="panel-head"><div><h2>${esc(prettyDate(agendaSel))}</h2><p>Turnos de este dÃ­a.</p></div></div>
      ${vivos.length ? `<div class="recent-list">${vivos.map(filaTurno).join('')}</div>` : vacio('calendar', 'Sin turnos', 'Este dÃ­a no tiene clientas en la fila.')}</div>`;
  }

  // ---------- Clientas ----------
  async function cargarYRenderizarClientes() {
    try { clientesLista = await apiRequest('/clientes'); mostrarListaClientas(); renderClientes(); }
    catch (e) { showToast('No se pudieron cargar las clientas.'); if (e.noAutorizado) cerrarSesion(); }
  }
  function mostrarListaClientas() {
    $('clientListView').style.display = '';
    $('clientDetail').style.display = 'none';
    document.querySelector('#sec-clientes .filters-card').style.display = '';
    document.querySelector('#sec-clientes .status-tabs').style.display = '';
  }
  function renderClientes() {
    const q = $('buscadorClientes').value.trim().toLowerCase();
    const filtros = { todas: () => true, proximas: (c) => c.proximas > 0, canceladas: (c) => c.canceladas > 0, incompletas: (c) => c.incompleta, duplicadas: (c) => c.duplicada };
    const lista = clientesLista.filter(filtros[filtroClientes]).filter((c) => !q || (c.nombre || '').toLowerCase().includes(q) || (digitos(q) && digitos(c.telefono).includes(digitos(q))));
    $('clientesList').innerHTML = !lista.length ? vacio('users', 'No encontramos clientas', 'Prueba con otro nombre o quita los filtros.')
      : lista.map((c) => `<button type="button" class="recent-row" data-tel="${esc(c.telefono)}">
        <span class="avatar">${esc((c.nombre || '?').trim().slice(0, 1))}</span>
        <span class="recent-main"><strong>${esc(c.nombre)}</strong><small>${esc(c.telefono || 'Sin telÃ©fono')} Â· ${c.citas} cita${c.citas === 1 ? '' : 's'} Â· Ãºltima ${esc(prettyDate(c.ultima))}</small>
          <span class="tags">${c.proximas ? '<span class="badge gold">PrÃ³xima cita</span>' : ''}${c.canceladas ? '<span class="badge danger">Con cancelaciones</span>' : ''}${c.incompleta ? '<span class="badge warn">Datos incompletos</span>' : ''}${c.duplicada ? '<span class="badge info">Posible duplicada</span>' : ''}</span></span>
        <span class="chev">${ic('chevron')}</span></button>`).join('');
  }
  async function abrirClienta(tel) {
    try {
      const c = await apiRequest('/clientes/detalle?telefono=' + encodeURIComponent(tel));
      $('clientListView').style.display = 'none';
      document.querySelector('#sec-clientes .filters-card').style.display = 'none';
      document.querySelector('#sec-clientes .status-tabs').style.display = 'none';
      const det = $('clientDetail'); det.style.display = '';
      det.innerHTML = `<button class="button outline back-btn" id="clientBack">${ic('back')}Volver a clientas</button>
        <div class="detail-hero"><span class="avatar large">${esc((c.nombre || '?').trim().slice(0, 1))}</span>
          <div><h3>${esc(c.nombre)}</h3><p>${esc(c.telefono)}</p>
          <div class="row-actions"><a class="button light small" target="_blank" rel="noopener" href="${esc(waUrl(c.telefono, c.nombre))}">${ic('whatsapp')}WhatsApp</a>
          <a class="button outline small" href="tel:${esc(String(c.telefono).replace(/[^0-9+]/g, ''))}">${ic('phone')}Llamar</a></div></div></div>
        <div class="detail-stats">
          <div class="detail-item"><small>Citas</small><strong>${c.citas}</strong></div>
          <div class="detail-item"><small>Atendidas</small><strong>${c.completadas}</strong></div>
          <div class="detail-item"><small>Canceladas</small><strong>${c.canceladas}</strong></div>
          <div class="detail-item"><small>Total pagado</small><strong>${formatCOP(c.gastado)}</strong></div></div>
        ${c.canceladas >= 2 ? `<div class="notice">${ic('alert')}<span>Esta clienta tiene ${c.canceladas} cancelaciones. Puede valer la pena confirmar con ella antes de reservarle.</span></div>` : ''}
        <div class="panel"><div class="panel-head"><div><h2>Historial</h2><p>Todas sus citas, de la mÃ¡s reciente a la mÃ¡s antigua.</p></div></div>
        <div class="recent-list">${c.historial.map((t) => { const [cls, txt] = ESTADO[t.estado] || ['warn', t.estado];
          return `<div class="recent-row"><div class="recent-time hist-date">${esc(prettyDate(t.fecha).split(' de ')[0].split(' ').pop())}<small>${esc(MESES[new Date(t.fecha + 'T00:00:00').getMonth()].slice(0, 3))}</small></div>
          <div class="recent-main"><strong>${esc(t.servicios.map((x) => x.nombre).join(', ') || 'Sin servicio')}</strong><small>${esc(prettyDate(t.fecha))}${t.hora ? ' Â· ' + fmt12h(t.hora) : ''}</small>${t.clienteDescripcion ? `<small class="client-note"><b>DescripciÃ³n:</b> ${esc(t.clienteDescripcion)}</small>` : ''}</div>

          <div class="recent-meta"><span class="badge ${cls}">${txt}</span><small>${formatCOP(t.total)}</small></div></div>`; }).join('')}</div></div>`;
      $('clientBack').onclick = mostrarListaClientas;
      window.scrollTo(0, 0);
    } catch (e) { showToast(e.message || 'No se pudo abrir la ficha.'); }
  }
  $('clientesList').addEventListener('click', (e) => { const r = e.target.closest('[data-tel]'); if (r) abrirClienta(r.dataset.tel); });

  // ---------- Servicios ----------
  async function cargarYRenderizarServicios() {
    try { await cargarServicios(); renderServicios(); } catch (e) { showToast('No se pudo cargar el catÃ¡logo.'); }
  }
  function renderServicios() {
    $('serviciosList').innerHTML = !servicios.length ? `<div class="panel" style="grid-column:1/-1">${vacio('sparkle', 'AÃºn no hay servicios', 'Crea el primero para que tus clientas lo vean al reservar.')}</div>`
      : servicios.map((s) => { const on = s.activo !== false; return `<div class="service-card${on ? '' : ' inactive'}">
        <div class="service-top"><div class="service-name">${esc(s.nombre)}</div><div class="service-price">${formatCOP(s.precio)}</div></div>
        <div class="service-desc">${esc(s.descripcion || '')}</div>
        <div class="service-meta"><span class="badge ${on ? 'ok' : 'off'}">${on ? 'Activo' : 'Inactivo'}</span></div>
        <div class="service-actions"><button class="button light small" data-sv="toggle" data-id="${esc(s.id)}">${on ? 'Desactivar' : 'Activar'}</button>
          <button class="button outline small" data-sv="edit" data-id="${esc(s.id)}">${ic('edit')}Editar</button>
          <button class="button danger small" data-sv="del" data-id="${esc(s.id)}">${ic('trash')}</button></div></div>`; }).join('');
  }
  $('serviciosList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sv]'); if (!b) return;
    const s = servicios.find((x) => String(x.id) === b.dataset.id); if (!s) return;
    try {
      if (b.dataset.sv === 'edit') return openServicioModal(s);
      if (b.dataset.sv === 'toggle') { await saveServicio({ id: s.id, activo: s.activo === false }); showToast('Servicio actualizado.'); }
      if (b.dataset.sv === 'del') {
        if (!(await confirmModal({ title: 'Eliminar servicio', text: `Â¿Eliminar <b>${esc(s.nombre)}</b> del catÃ¡logo?`, label: 'Eliminar', danger: true }))) return;
        await deleteServicio(s.id); showToast('Servicio eliminado.');
      }
      await cargarYRenderizarServicios();
    } catch (err) { showToast(err.message || 'No se pudo actualizar el servicio.'); }
  });
  function openServicioModal(s) {
    const m = openModal({ title: s.id ? 'Editar servicio' : 'Nuevo servicio', icon: 'sparkle', html: `<div class="modal-body">
      <div class="field"><label>Nombre</label><input id="svNombre" value="${esc(s.nombre)}" placeholder="Ej: Semipermanente manos"></div>
      <div class="field"><label>Precio</label><input id="svPrecio" type="number" min="0" value="${esc(s.precio)}"></div>
      <div class="field"><label>DescripciÃ³n</label><textarea id="svDesc" rows="2">${esc(s.descripcion)}</textarea></div>
      <label style="display:flex;gap:8px;align-items:center;font-size:13px"><input id="svActivo" type="checkbox" style="width:auto;min-height:0" ${s.activo !== false ? 'checked' : ''}>Servicio activo</label></div>
      <div class="modal-actions"><button type="button" class="button outline" data-close>Cancelar</button><button type="button" class="button primary" data-save>Guardar</button></div>` });
    m.querySelector('.modal-actions [data-close]').onclick = closeModal;
    m.querySelector('[data-save]').onclick = async () => {
      const nombre = m.querySelector('#svNombre').value.trim(), precio = parseInt(m.querySelector('#svPrecio').value, 10);
      if (!nombre) return showToast('Ingresa el nombre del servicio.');
      if (!Number.isFinite(precio)) return showToast('Ingresa un precio vÃ¡lido.');
      try {
        await saveServicio({ id: s.id || null, nombre, precio, descripcion: m.querySelector('#svDesc').value.trim(), activo: m.querySelector('#svActivo').checked });
        closeModal(); showToast(s.id ? 'Servicio actualizado.' : 'Servicio creado.'); await cargarYRenderizarServicios();
      } catch (err) { showToast(err.message || 'No se pudo guardar el servicio.'); }
    };
  }

  // ---------- Resumen ----------
  async function cargarYRenderizarResumen() { await cargarEstadisticas(); renderResumen(); }
  function renderResumen() {
    const e = estadisticas;
    $('resumen-total').textContent = e.totalReservas !== undefined ? e.totalReservas : 'â€”';
    $('resumen-cancelaciones').textContent = e.cancelaciones !== undefined ? e.cancelaciones : 'â€”';
    $('resumen-servicio').textContent = e.servicioEstrella || 'â€”';
    $('resumen-servicio').classList.add('stat-text');
    $('resumen-recurrentes').textContent = e.clientasRecurrentes !== undefined ? e.clientasRecurrentes : 'â€”';
    $('destacadosList').innerHTML = Array.isArray(e.topServicios) && e.topServicios.length
      ? e.topServicios.map((s) => `<div class="recent-row"><div class="recent-main"><strong>${esc(s.nombre || s.servicio || 'â€”')}</strong></div><span class="badge gold">${s.cantidad || 0} cita${(s.cantidad || 0) === 1 ? '' : 's'}</span></div>`).join('')
      : vacio('chart', 'Sin estadÃ­sticas todavÃ­a', 'AparecerÃ¡n aquÃ­ cuando haya reservas este mes.');
    const pe = e.porEstado || { pendiente: 0, confirmada: 0, completada: 0, cancelada: 0 };
    const tot = Object.values(pe).reduce((a, b) => a + b, 0) || 1;
    const nombres = { pendiente: 'Pendientes', confirmada: 'Confirmadas', completada: 'Atendidas', cancelada: 'Canceladas' };
    $('resumenEstado').innerHTML = Object.keys(nombres).map((k) => `<div><div class="status-row-top"><span>${nombres[k]}</span><span>${pe[k]}</span></div>
      <div class="status-bar"><span class="status-fill ${k}" style="width:${Math.round((pe[k] / tot) * 100)}%"></span></div></div>`).join('');
    $('resumenIngresos').textContent = e.ingresosMes !== undefined ? `Ingresos del mes por turnos atendidos: ${formatCOP(e.ingresosMes)}` : 'CÃ³mo se reparten los turnos del mes.';
  }

  // ---------- Ajustes ----------
  async function cargarYRenderizarAjustes() {
    try {
      const fecha = fmtDateKey(new Date());
      const [, , pol, cfg] = await Promise.all([cargarHorarioSemanal(), cargarDiaHoy(), apiRequest('/ajustes/politica'), apiRequest(`/horarios/${fecha}/configuracion`)]);
      renderAjustes(cfg);
      $('ajustesHoras').value = pol.horasMinimas; $('ajustesPolitica').value = pol.texto; $('politicaVista').textContent = 'Vista para la clienta: ' + pol.descripcion;
    } catch (e) { showToast('No se pudieron cargar los ajustes.'); }
  }
  function renderAjustes(cfg) {
    $('scheduleRows').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
      const i = horarioSemanal.find((h) => h.diaSemana == dow) || { abierto: true, horaInicio: '08:00', horaFin: '17:30' };
      return `<div class="schedule-row${i.abierto ? '' : ' is-closed'}" data-dow="${dow}">
        <label class="schedule-day-toggle"><input type="checkbox" class="sched-open" ${i.abierto ? 'checked' : ''}><span>${DIAS_SEMANA[dow]}</span></label>
        <div class="schedule-row-times"><input type="time" class="sched-start" value="${esc(i.horaInicio || '08:00')}"><span>a</span><input type="time" class="sched-end" value="${esc(i.horaFin || '17:30')}"></div></div>`;
    }).join('');
    $('ajustesCapacidad').value = diaHoy.capacidad || '';

    // ---------- Horario de este dÃ­a ----------
    const fecha = fmtDateKey(new Date());
    const capacidad = cfg && cfg.capacidad != null ? cfg.capacidad : (diaHoy.capacidad || '');
    const minutos = cfg && cfg.minutosPorCliente != null ? cfg.minutosPorCliente : 30;
    const exactos = cfg && cfg.usaHorariosExactos !== undefined ? cfg.usaHorariosExactos : false;
    let editingSlots = (cfg && Array.isArray(cfg.horas) ? [...cfg.horas] : []);

    const cont = $('configHorarioDia');
    cont.innerHTML = `
      <div class="field"><label for="ajustesCapDia">Capacidad para hoy</label><input type="number" id="ajustesCapDia" min="1" max="200" inputmode="numeric" value="${esc(capacidad)}"></div>
      <div class="field"><label for="ajustesMinDia">Minutos aproximados por clienta</label><input type="number" id="ajustesMinDia" min="1" max="480" inputmode="numeric" value="${esc(minutos)}"></div>
      <div class="field" style="display:flex;align-items:center;gap:10px;"><input type="checkbox" id="slotsDiaOn" ${exactos ? 'checked' : ''}><label for="slotsDiaOn" style="margin:0;font-weight:700;font-size:13px;">Activar horarios exactos para hoy</label></div>
      <div id="slotsDiaSection" style="margin-top:10px;${exactos ? '' : 'opacity:.6;pointer-events:none;'}">
        <div style="font-size:12px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:#a98696;margin-bottom:6px;">Horarios disponibles</div>
        <div class="formgrid" style="margin-bottom:8px;">
          <div class="field"><input type="time" id="slotTimeDia"></div>
          <div class="field"><button class="button primary wide" type="button" id="addSlotDia">Agregar hora</button></div>
        </div>
        <div id="slotsListDia" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;"></div>
      </div>
      <button class="button primary wide" id="saveHorarioDia">Guardar horario de este dÃ­a</button>
      <p class="config-note">Los horarios exactos se aplican solo a esta fecha.</p>`;

    const slotsListDia = $('slotsListDia');
    const slotTimeDia = $('slotTimeDia');
    const addSlotDia = $('addSlotDia');
    const slotsDiaOn = $('slotsDiaOn');
    const slotsDiaSection = $('slotsDiaSection');

    function renderSlotsDia() {
      if (editingSlots.length === 0) {
        slotsListDia.innerHTML = '<div style="font-size:12px;color:#a98696;">TodavÃ­a no hay horarios cargados para hoy.</div>';
        return;
      }
      slotsListDia.innerHTML = editingSlots.map(t =>
        `<span class="slot-chip">${fmt12h(t)}<button type="button" data-time="${esc(t)}" aria-label="Quitar" style="margin-left:6px;font-size:18px;line-height:1;">Ã—</button></span>`
      ).join('');
      slotsListDia.querySelectorAll('button[data-time]').forEach(btn => {
        btn.addEventListener('click', () => {
          editingSlots = editingSlots.filter(t => t !== btn.dataset.time);
          renderSlotsDia();
        });
      });
    }
    renderSlotsDia();

    slotsDiaOn.addEventListener('change', () => {
      slotsDiaSection.style.opacity = slotsDiaOn.checked ? '1' : '.6';
      slotsDiaSection.style.pointerEvents = slotsDiaOn.checked ? '' : 'none';
    });

    addSlotDia.addEventListener('click', () => {
      const val = slotTimeDia.value;
      if (!val) { showToast('ElegÃ­ una hora para agregar.'); return; }
      if (!editingSlots.includes(val)) { editingSlots.push(val); editingSlots.sort(); slotTimeDia.value = ''; renderSlotsDia(); }
    });
    slotTimeDia.addEventListener('keydown', (e) => { if (e.key === 'Enter') addSlotDia.click(); });

    $('saveHorarioDia').addEventListener('click', async () => {
      const capVal = parseInt($('ajustesCapDia').value, 10);
      const minVal = parseInt($('ajustesMinDia').value, 10);
      if (!Number.isFinite(capVal) || capVal < 1) { showToast('Capacidad invÃ¡lida.'); return; }
      if (!Number.isFinite(minVal) || minVal < 1) { showToast('Minutos invÃ¡lidos.'); return; }
      if (slotsDiaOn.checked && editingSlots.length === 0) { showToast('Activaste horarios exactos pero no cargaste ninguna hora.'); return; }
      try {
        await apiRequest(`/horarios/${fecha}/configuracion`, {
          method: 'PUT',
          body: JSON.stringify({ capacidad: capVal, minutosPorCliente: minVal, usaHorariosExactos: slotsDiaOn.checked, horas: slotsDiaOn.checked ? editingSlots : [], scope: 'dia' })
        });
        showToast('Horario de este dÃ­a guardado.');
      } catch (e) { showToast('No se pudo guardar el horario de este dÃ­a.'); }
    });
  }
  $('scheduleRows').addEventListener('change', (e) => {
    if (e.target.classList.contains('sched-open')) e.target.closest('.schedule-row').classList.toggle('is-closed', !e.target.checked);
  });

  // ---------- Eventos ----------
  function initEventListeners() {
    const pin = $('pinInput'), btn = $('btnLogin');
    btn.addEventListener('click', async () => {
      const v = pin.value.trim();
      if (v.length < 4 || v.length > 6) return setPinError('El PIN debe tener entre 4 y 6 dÃ­gitos.');
      btn.disabled = true;
      try {
        await login(v); mostrarPanel(true); showSection('hoy'); showToast('Bienvenida de vuelta.'); await iniciarPanel();
      } catch (e) { setPinError(e.message || 'PIN incorrecto.'); }
      finally { btn.disabled = false; }
    });
    pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    pin.addEventListener('input', () => setPinError(''));

    const salir = async () => { if (await confirmModal({ title: 'Cerrar sesiÃ³n', text: 'Â¿Quieres salir del panel de administraciÃ³n?', label: 'Cerrar sesiÃ³n' })) cerrarSesion(); };
    $('btnLogout').addEventListener('click', salir);
    $('btnLogoutTop').addEventListener('click', salir);

    document.querySelectorAll('[data-section]').forEach((n) => n.addEventListener('click', () => { showSection(n.dataset.section); cargarSeccion(n.dataset.section); }));

    const alternarDia = async (fecha, abierto) => {
      try { await setDia(fecha, !abierto); showToast(abierto ? 'DÃ­a cerrado.' : 'DÃ­a abierto de nuevo.'); await refrescar(); }
      catch (e) { showToast(e.message || 'No se pudo cambiar el dÃ­a.'); }
    };
    $('btnCerrarHoy').addEventListener('click', () => alternarDia(fmtDateKey(new Date()), diaHoy.abierto));
    $('btnAbrirCerrarDia').addEventListener('click', () => {
      const d = agendaDias.find((x) => x.fecha === agendaSel); if (d) alternarDia(d.fecha, d.abierto);
    });

    $('buscadorClientes').addEventListener('input', renderClientes);
    document.querySelectorAll('.chip[data-filter]').forEach((c) => c.addEventListener('click', () => {
      filtroClientes = c.dataset.filter;
      document.querySelectorAll('.chip[data-filter]').forEach((x) => x.classList.toggle('active', x === c));
      renderClientes();
    }));

    $('btnAgregarServicio').addEventListener('click', () => openServicioModal({}));

    $('btnGuardarHorario').addEventListener('click', async () => {
      const dias = []; let valido = true;
      document.querySelectorAll('#scheduleRows .schedule-row').forEach((r) => {
        const abierto = r.querySelector('.sched-open').checked, inicio = r.querySelector('.sched-start').value || '08:00', fin = r.querySelector('.sched-end').value || '17:00';
        if (abierto && inicio >= fin) valido = false;
        dias.push({ diaSemana: parseInt(r.dataset.dow, 10), abierto, horaInicio: inicio, horaFin: fin });
      });
      if (!valido) return showToast('La hora de cierre debe ser despuÃ©s de la apertura.');
      try { await guardarHorarioSemanal(dias); await cargarHorarioSemanal(); showToast('Horario semanal actualizado.'); }
      catch (e) { showToast(e.message || 'No se pudo guardar el horario.'); }
    });
    $('btnGuardarPolitica').addEventListener('click', async () => {
      try {
        const r = await apiRequest('/ajustes/politica', { method: 'PUT', body: JSON.stringify({ horasMinimas: $('ajustesHoras').value, texto: $('ajustesPolitica').value }) });
        $('politicaVista').textContent = 'Vista para la clienta: ' + r.politica.descripcion; showToast('PolÃ­tica guardada.');
      } catch (e) { showToast(e.message || 'No se pudo guardar la polÃ­tica.'); }
    });
    $('btnGuardarCapacidad').addEventListener('click', async () => {
      const capacidad = parseInt($('ajustesCapacidad').value, 10);
      if (!Number.isFinite(capacidad) || capacidad < 1) return showToast('Ingresa un nÃºmero vÃ¡lido de turnos.');
      try { await guardarConfiguracionDia(new Date(), { capacidad }); showToast('Capacidad guardada.'); }
      catch (e) { showToast(e.message || 'No se pudo guardar la capacidad.'); }
    });
  }

  // ---------- Arranque ----------
  async function iniciarPanel() {
    try { await cargarHorarioSemanal(); } catch (e) {}
    await cargarYRenderizarHoy();
  }
  async function iniciar() {
    const guardado = sessionStorage.getItem(TOKEN_KEY) || null;
    if (guardado) {
      token = guardado;
      if (await verificarSesion()) { mostrarPanel(true); showSection('hoy'); await iniciarPanel(); return; }
    }
    mostrarPanel(false);
  }
  initEventListeners();
  iniciar();
})();

