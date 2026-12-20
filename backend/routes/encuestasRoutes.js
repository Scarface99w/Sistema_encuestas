// Rutas de encuestas. Solo conectan método HTTP + ruta con la función
// correspondiente del controller — la lógica real vive en
// controllers/encuestasController.js.

const express = require('express');
const router = express.Router();

const {
    listarPublicas,
    obtenerDetalle,
    crear,
    listarMias,
    editar,
    publicar,
    cerrar,
    eliminar
} = require('../controllers/encuestasController');
const { verificarAuth } = require('../middleware/auth');

// IMPORTANTE: "/mias" debe declararse antes que "/:id", si no Express
// interpreta "mias" como si fuera el valor del parámetro :id
router.get('/', listarPublicas);
router.get('/mias', verificarAuth, listarMias);
router.get('/:id', obtenerDetalle);

router.post('/', verificarAuth, crear);
router.put('/:id', verificarAuth, editar);
router.put('/:id/publicar', verificarAuth, publicar);
router.put('/:id/cerrar', verificarAuth, cerrar);
router.delete('/:id', verificarAuth, eliminar);

module.exports = router;
