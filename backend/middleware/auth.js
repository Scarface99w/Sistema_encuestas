// Middleware que protege las rutas privadas.
// Lee el JWT desde la cookie httpOnly "token" (no desde un header
// Authorization) porque el frontend es HTML/JS vanilla y así el
// navegador manda la cookie solo automáticamente en cada petición.

const jwt = require('jsonwebtoken');

function verificarAuth(req, res, next) {
    const token = req.cookies.token;

    if (!token) {
        return res.status(401).json({ error: 'No hay sesión activa' });
    }

    try {
        // Si el token es válido, jwt.verify regresa el payload que se firmó
        // en el login/registro ({ id, nombre, email })
        const datos = jwt.verify(token, process.env.JWT_SECRET);
        req.usuario = datos; // lo dejamos disponible para el siguiente controlador
        next();
    } catch (error) {
        // Token alterado o expirado (jwt.verify lanza error en ambos casos)
        return res.status(401).json({ error: 'Sesión inválida o expirada' });
    }
}

module.exports = { verificarAuth };
