// Rutas de autenticación. Solo conectan método HTTP + ruta con la
// función correspondiente del controller — la lógica real vive en
// controllers/authController.js.

const express = require('express');
const router = express.Router();

const {
    registro,
    login,
    logout,
    me,
    recuperarPassword,
    resetPassword
} = require('../controllers/authController');
const { verificarAuth } = require('../middleware/auth');

router.post('/registro', registro);
router.post('/login', login);
router.post('/logout', logout);
router.post('/recuperar-password', recuperarPassword);
router.post('/reset-password', resetPassword);

// /me pasa primero por verificarAuth: si no hay cookie válida, el
// middleware corta la petición con 401 antes de llegar al controller
router.get('/me', verificarAuth, me);

module.exports = router;
