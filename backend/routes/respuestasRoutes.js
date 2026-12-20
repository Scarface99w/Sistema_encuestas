// Rutas de respuestas. Solo conectan método HTTP + ruta con la
// función correspondiente del controller — la lógica real vive en
// controllers/respuestasController.js.

const express = require('express');
const router = express.Router();

const { guardarRespuesta, obtenerRespuestas, verificarYaRespondio } = require('../controllers/respuestasController');
const { verificarAuth } = require('../middleware/auth');

// Las tres rutas requieren sesión: guardar respuestas necesita saber
// quién responde, ver resultados necesita saber quién pregunta (para
// el chequeo de "solo el creador puede ver"), y "ya-respondi" necesita
// saber sobre quién está preguntando.
// IMPORTANTE: "/:id_encuesta/ya-respondi" debe declararse antes que
// "/:id_encuesta", igual que "/mias" antes que "/:id" en
// encuestasRoutes.js, para que Express no la confunda con el :id_encuesta
router.post('/', verificarAuth, guardarRespuesta);
router.get('/:id_encuesta/ya-respondi', verificarAuth, verificarYaRespondio);
router.get('/:id_encuesta', verificarAuth, obtenerRespuestas);

module.exports = router;
