// Punto de entrada del backend.
// Por ahora solo arranca el servidor y prueba que las dos
// bases de datos conecten bien. Las rutas reales (auth,
// encuestas, respuestas) se van a ir agregando después.

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
require('dotenv').config();

const { getPool } = require('./config/sqlserver');
const { getDb } = require('./config/mongo');
const authRoutes = require('./routes/authRoutes');
const encuestasRoutes = require('./routes/encuestasRoutes');
const respuestasRoutes = require('./routes/respuestasRoutes');

const app = express();
app.use(express.json());       // permite leer JSON en el body de las peticiones
app.use(cookieParser());       // permite leer cookies (para el JWT de sesión)

// Sirve el frontend (HTML/CSS/JS vanilla) como archivos estáticos desde
// el mismo servidor Express. Así frontend y API quedan en el mismo
// origen (http://localhost:3000) y el navegador puede guardar/mandar
// la cookie httpOnly del JWT sin tener que configurar CORS ni relajar
// SameSite (si el frontend viviera en otro puerto, sería otro origen y
// las cookies se complican bastante).
app.use(express.static(path.join(__dirname, '..', 'frontend')));

const PORT = 3000;

// Ruta de prueba, solo para confirmar que el servidor responde
app.get('/api/ping', (req, res) => {
    res.json({ mensaje: 'Servidor funcionando' });
});

app.use('/api/auth', authRoutes);
app.use('/api/encuestas', encuestasRoutes);
app.use('/api/respuestas', respuestasRoutes);

async function iniciarServidor() {
    try {
        await getPool(); // conecta a SQL Server
        await getDb();   // conecta a MongoDB

        app.listen(PORT, () => {
            console.log(`Servidor corriendo en http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error('Error al conectar a las bases de datos:', error);
    }
}

iniciarServidor();
