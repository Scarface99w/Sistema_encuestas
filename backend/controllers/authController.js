// Controlador de autenticación: registro, login, logout,
// recuperar/reset de contraseña y "quién soy" (me).
// Todo lo que toca la tabla "usuarios" y "password_reset_tokens"
// vive aquí, usando SQL Server (son datos con relaciones fijas).

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Resend } = require('resend');

const { getPool, sql } = require('../config/sqlserver');

const resend = new Resend(process.env.RESEND_API_KEY);

const SALT_ROUNDS = 10;              // costo del hash de bcrypt: buen balance entre seguridad y velocidad
const JWT_EXPIRA = '2h';             // cuánto dura la sesión antes de tener que volver a loguearse
const JWT_EXPIRA_MS = 2 * 60 * 60 * 1000; // el mismo valor en milisegundos, para la cookie
const RESET_EXPIRA_MS = 60 * 60 * 1000;   // el link de recuperar contraseña dura 1 hora

// Firma un JWT con los datos básicos del usuario y lo manda en una
// cookie httpOnly. httpOnly evita que JavaScript del navegador pueda
// leer la cookie (protege el token si hubiera un ataque XSS), y
// sameSite:'lax' evita que la cookie se mande en peticiones que vienen
// de otros sitios (protección básica contra CSRF).
function generarYEnviarCookie(res, usuario) {
    const token = jwt.sign(
        { id: usuario.id, nombre: usuario.nombre, email: usuario.email },
        process.env.JWT_SECRET,
        { expiresIn: JWT_EXPIRA }
    );

    res.cookie('token', token, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: JWT_EXPIRA_MS
    });
}

// POST /api/auth/registro
// Crea un usuario nuevo en SQL Server. La contraseña nunca se guarda
// en texto plano: se hashea con bcrypt antes del INSERT, así si algún
// día roban la base de datos no pueden leer las contraseñas reales.
async function registro(req, res) {
    const { nombre, email, telefono, password } = req.body;

    if (!nombre || !email || !password) {
        return res.status(400).json({ error: 'Nombre, email y contraseña son obligatorios' });
    }

    try {
        const pool = await getPool();

        // La columna email ya es UNIQUE en la tabla, pero revisamos antes
        // para poder devolver un mensaje claro en vez de que truene el INSERT
        const existente = await pool.request()
            .input('email', sql.VarChar, email)
            .query('SELECT id FROM usuarios WHERE email = @email');

        if (existente.recordset.length > 0) {
            return res.status(409).json({ error: 'Ese email ya está registrado' });
        }

        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

        // OUTPUT INSERTED.* regresa la fila recién creada sin necesidad
        // de hacer un segundo SELECT para conseguir el id generado
        const resultado = await pool.request()
            .input('nombre', sql.VarChar, nombre)
            .input('email', sql.VarChar, email)
            .input('telefono', sql.VarChar, telefono || null)
            .input('password_hash', sql.VarChar, passwordHash)
            .query(`INSERT INTO usuarios (nombre, email, telefono, password_hash)
                    OUTPUT INSERTED.id, INSERTED.nombre, INSERTED.email
                    VALUES (@nombre, @email, @telefono, @password_hash)`);

        const usuario = resultado.recordset[0];

        generarYEnviarCookie(res, usuario);
        res.status(201).json({ usuario });
    } catch (error) {
        console.error('Error en registro:', error);
        res.status(500).json({ error: 'Error al registrar usuario' });
    }
}

// POST /api/auth/login
// Valida email + password contra lo guardado en SQL Server.
async function login(req, res) {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    }

    try {
        const pool = await getPool();
        const resultado = await pool.request()
            .input('email', sql.VarChar, email)
            .query('SELECT id, nombre, email, password_hash FROM usuarios WHERE email = @email');

        const usuario = resultado.recordset[0];

        // Mismo mensaje de error si el email no existe o si la contraseña
        // está mal, para no darle pistas a quien intenta adivinar qué
        // emails están registrados en el sistema
        if (!usuario) {
            return res.status(401).json({ error: 'Email o contraseña incorrectos' });
        }

        // bcrypt.compare hashea "password" con la misma sal que se usó al
        // guardar password_hash y compara los resultados; nunca se
        // comparan las contraseñas en texto plano
        const passwordValida = await bcrypt.compare(password, usuario.password_hash);
        if (!passwordValida) {
            return res.status(401).json({ error: 'Email o contraseña incorrectos' });
        }

        generarYEnviarCookie(res, usuario);
        res.json({ usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email } });
    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({ error: 'Error al iniciar sesión' });
    }
}

// POST /api/auth/logout
// Borra la cookie de sesión. clearCookie necesita las mismas opciones
// (httpOnly, sameSite) con las que se creó para que el navegador la
// reconozca y la elimine correctamente.
function logout(req, res) {
    res.clearCookie('token', { httpOnly: true, sameSite: 'lax' });
    res.json({ mensaje: 'Sesión cerrada' });
}

// GET /api/auth/me
// Le dice al frontend quién está logueado (para pintar el header con
// el avatar/nombre, o los botones de login/registro si no hay sesión).
// Pasa primero por el middleware verificarAuth, así que si llegamos
// aquí req.usuario ya trae los datos leídos del JWT.
function me(req, res) {
    res.json({ usuario: req.usuario });
}

// POST /api/auth/recuperar-password
// Genera un token aleatorio de un solo uso, lo guarda en
// password_reset_tokens con expiración de 1 hora, y le manda al
// usuario un correo con el link para resetear su contraseña usando Resend.
async function recuperarPassword(req, res) {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({ error: 'El email es obligatorio' });
    }

    try {
        const pool = await getPool();
        const resultado = await pool.request()
            .input('email', sql.VarChar, email)
            .query('SELECT id, nombre FROM usuarios WHERE email = @email');

        const usuario = resultado.recordset[0];

        // Respondemos el mismo mensaje exista o no el usuario, para no
        // revelar qué emails están registrados en el sistema
        if (!usuario) {
            return res.json({ mensaje: 'Si el email existe, se envió un correo con instrucciones' });
        }

        // Token aleatorio (no un JWT): no necesita contener datos ni ser
        // verificable por sí mismo, solo ser imposible de adivinar y
        // quedar guardado en la base para poder invalidarlo (usado = 1)
        const token = crypto.randomBytes(32).toString('hex');
        const expiraEn = new Date(Date.now() + RESET_EXPIRA_MS);

        await pool.request()
            .input('id_usuario', sql.Int, usuario.id)
            .input('token', sql.VarChar, token)
            .input('expira_en', sql.DateTime, expiraEn)
            .query(`INSERT INTO password_reset_tokens (id_usuario, token, expira_en)
                    VALUES (@id_usuario, @token, @expira_en)`);

        const linkReset = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password.html?token=${token}`;

        await resend.emails.send({
            from: 'onboarding@resend.dev', // dominio de pruebas de Resend, funciona sin verificar un dominio propio
            to: email,
            subject: 'Recupera tu contraseña',
            html: `<p>Hola ${usuario.nombre},</p>
                   <p>Haz clic en el siguiente enlace para elegir una nueva contraseña (válido por 1 hora):</p>
                   <p><a href="${linkReset}">${linkReset}</a></p>`
        });

        res.json({ mensaje: 'Si el email existe, se envió un correo con instrucciones' });
    } catch (error) {
        console.error('Error en recuperar-password:', error);
        res.status(500).json({ error: 'Error al procesar la solicitud' });
    }
}

// POST /api/auth/reset-password
// Recibe el token que llegó por correo + la nueva contraseña. Valida
// que el token exista, no esté usado y no haya expirado antes de
// actualizar el password_hash del usuario dueño de ese token.
async function resetPassword(req, res) {
    const { token, password } = req.body;

    if (!token || !password) {
        return res.status(400).json({ error: 'Token y nueva contraseña son obligatorios' });
    }

    try {
        const pool = await getPool();
        const resultado = await pool.request()
            .input('token', sql.VarChar, token)
            .query(`SELECT id, id_usuario, expira_en, usado
                    FROM password_reset_tokens WHERE token = @token`);

        const registroToken = resultado.recordset[0];

        if (!registroToken || registroToken.usado || new Date(registroToken.expira_en) < new Date()) {
            return res.status(400).json({ error: 'El enlace es inválido o ya expiró' });
        }

        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

        await pool.request()
            .input('id', sql.Int, registroToken.id_usuario)
            .input('password_hash', sql.VarChar, passwordHash)
            .query('UPDATE usuarios SET password_hash = @password_hash WHERE id = @id');

        // Se marca como usado para que el mismo link no se pueda reusar
        // aunque todavía no haya pasado 1 hora
        await pool.request()
            .input('id', sql.Int, registroToken.id)
            .query('UPDATE password_reset_tokens SET usado = 1 WHERE id = @id');

        res.json({ mensaje: 'Contraseña actualizada correctamente' });
    } catch (error) {
        console.error('Error en reset-password:', error);
        res.status(500).json({ error: 'Error al actualizar la contraseña' });
    }
}

module.exports = { registro, login, logout, me, recuperarPassword, resetPassword };
