const { Router } = require('express');
const neg = require('../services/negocioService');
const verificarOwner = require('../middleware/verificarOwner');
const detectarOwner = require('../middleware/detectarOwner');

const router = Router();
const responder = (res, r, estado = 400) => (r.ok ? res.json(r) : res.status(estado).json(r));

// Catálogo: público ve solo los activos; la dueña puede pedir todos con ?todos=1
router.get('/servicios', detectarOwner, (req, res) => res.json(neg.listarServicios(req.esDueña && req.query.todos === '1')));
router.post('/servicios/save', verificarOwner, (req, res) => responder(res, neg.guardarServicio(req.body || {})));
router.post('/servicios/delete', verificarOwner, (req, res) => {
  if (!neg.eliminarServicio((req.body || {}).id)) return res.status(404).json({ error: 'no_encontrado', message: 'No se encontró el servicio.' });
  res.json({ ok: true });
});

router.get('/estadisticas', verificarOwner, (req, res) => res.json(neg.estadisticas()));

router.get('/clientes', verificarOwner, (req, res) => res.json(neg.listarClientes()));
router.get('/clientes/detalle', verificarOwner, (req, res) => {
  const d = neg.detalleCliente(req.query.telefono);
  if (!d) return res.status(404).json({ error: 'no_encontrado', message: 'No se encontró la clienta.' });
  res.json(d);
});

router.get('/ajustes/politica', (req, res) => res.json(neg.obtenerPolitica()));
router.put('/ajustes/politica', verificarOwner, (req, res) => responder(res, neg.guardarPolitica(req.body || {})));

// Cancelación por la clienta (el token del enlace es su "llave")
router.get('/cancelaciones/:token', (req, res) => responder(res, neg.infoCancelacion(req.params.token), 404));
router.post('/cancelaciones/:token', (req, res) => responder(res, neg.cancelarPorToken(req.params.token)));

module.exports = router;
