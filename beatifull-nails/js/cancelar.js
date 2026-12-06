/*
 * BEATIFULL NAILS — Cancelación de turno por la clienta
 * Se abre desde el enlace cancelar.html?t=TOKEN que recibe al reservar
 * (o que la dueña le envía). El token identifica el turno; no hay login.
 */
(function () {
  const card = document.getElementById('card');
  const token = new URLSearchParams(location.search).get('t');
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COP = (n) => '$' + Math.abs(Number(n) || 0).toLocaleString('es-CO');
  const check = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const alerta = '<svg viewBox="0 0 24 24"><path d="M12 4l9 16H3L12 4zM12 10v4M12 17.2v.1"/></svg>';

  function hora12(h) {
    if (!h) return null;
    let [hh, mm] = h.split(':'); hh = parseInt(hh, 10);
    return `${hh % 12 || 12}:${mm}${hh >= 12 ? 'pm' : 'am'}`;
  }
  function fechaBonita(f) {
    const d = new Date(f + 'T00:00:00');
    return `${DIAS_SEMANA[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
  }
  async function llamar(metodo) {
    const res = await fetch(`${API_BASE}/cancelaciones/${encodeURIComponent(token)}`, { method: metodo, cache: 'no-store' });
    return res.json().catch(() => ({ ok: false, message: 'No se pudo conectar con el servidor.' }));
  }
  function mensaje(clase, icono, titulo, texto) {
    card.innerHTML = `<div class="ok-ico ${clase}">${icono}</div><h1>${titulo}</h1><p class="subtle">${esc(texto)}</p>
      <a class="button outline wide" style="margin-top:18px" href="index.html">Ir al sitio de turnos</a>`;
  }

  async function iniciar() {
    if (!token) return mensaje('warn', alerta, 'Enlace incompleto', 'Abre el enlace completo que recibiste al reservar tu turno.');
    let info;
    try { info = await llamar('GET'); } catch (e) { info = { ok: false, message: 'No se pudo conectar con el servidor.' }; }
    if (!info.ok) return mensaje('warn', alerta, 'No encontramos tu turno', info.message);

    const t = info.turno;
    const hora = hora12(t.hora);
    card.innerHTML = `<span class="eyebrow">Hola, ${esc(t.clienteNombre)}</span><h1>${info.puedeCancelar ? '¿Quieres cancelar tu turno?' : 'Tu turno'}</h1>
      <div class="rows">
        <div><span>Fecha</span><b>${esc(fechaBonita(t.fecha))}</b></div>
        ${hora ? `<div><span>Hora</span><b>${esc(hora)}</b></div>` : ''}
        <div><span>Servicios</span><b>${esc(t.servicios.map((s) => s.nombre).join(', ') || '—')}</b></div>
        <div><span>Total</span><b>${COP(t.total)}</b></div></div>
      <p class="policy">${esc(info.politica.descripcion)}</p>
      ${info.puedeCancelar
        ? '<div id="msgErr" class="error" style="display:none"></div><button type="button" class="button danger wide" id="btnCancelar">Sí, cancelar mi turno</button><a class="button outline wide" style="margin-top:8px" href="index.html">No, mantener mi turno</a>'
        : `<div class="notice" style="margin:0"><span>${esc(info.motivo)}</span></div><a class="button outline wide" style="margin-top:14px" href="index.html">Ir al sitio de turnos</a>`}`;

    const btn = document.getElementById('btnCancelar');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = 'Cancelando…';
      const r = await llamar('POST');
      if (r.ok) return mensaje('', check, 'Turno cancelado', r.message);
      const err = document.getElementById('msgErr');
      err.textContent = r.message || 'No se pudo cancelar.'; err.style.display = 'block';
      btn.disabled = false; btn.textContent = 'Sí, cancelar mi turno';
    });
  }
  iniciar();
})();
