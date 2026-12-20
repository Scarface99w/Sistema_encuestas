// Controlador de encuestas: todo lo que toca las tablas encuestas,
// preguntas y opciones_pregunta vive aquí porque son datos con
// relaciones fijas (una pregunta siempre pertenece a una encuesta,
// una opción siempre pertenece a una pregunta) -> SQL Server.

const { getPool, sql } = require('../config/sqlserver');
const { getDb } = require('../config/mongo');

// Tipos de pregunta válidos, para no dejar guardar cualquier string.
// 'opcion_multiple' cubre también las preguntas sí/no (con solo 2 opciones,
// como explica la nota del PLAN.md: no necesitan un tipo aparte).
const TIPOS_PREGUNTA_VALIDOS = ['abierta', 'opcion_multiple', 'escala'];

// Revisa que el usuario logueado sea el dueño de la encuesta.
// Se usa en editar/publicar/cerrar/eliminar: sin este chequeo cualquier
// usuario logueado podría manipular encuestas ajenas solo cambiando
// el :id en la URL (regla de negocio de la sección 5 del PLAN.md).
async function verificarPropietario(pool, idEncuesta, idUsuario) {
    const resultado = await pool.request()
        .input('id', sql.Int, idEncuesta)
        .query('SELECT id, id_usuario_creador, estado FROM encuestas WHERE id = @id');

    const encuesta = resultado.recordset[0];
    if (!encuesta) return { error: 404, mensaje: 'Encuesta no encontrada' };
    if (encuesta.id_usuario_creador !== idUsuario) return { error: 403, mensaje: 'No tienes permiso sobre esta encuesta' };
    return { encuesta };
}

// Valida el arreglo de preguntas que manda el frontend (crear y editar
// comparten esta misma forma de validar, porque usan la misma vista).
function validarPreguntas(preguntas) {
    if (!Array.isArray(preguntas) || preguntas.length === 0) {
        return 'La encuesta necesita al menos una pregunta';
    }
    for (const pregunta of preguntas) {
        if (!pregunta.texto_pregunta || !TIPOS_PREGUNTA_VALIDOS.includes(pregunta.tipo_pregunta)) {
            return `Pregunta inválida: "${pregunta.texto_pregunta || ''}"`;
        }
    }
    return null;
}

// Inserta las preguntas (y sus opciones, si aplica) de una encuesta.
// Se usa tanto al crear como al editar. Recibe la transacción para que
// estos inserts formen parte de la misma operación atómica que el resto.
async function insertarPreguntas(transaction, idEncuesta, preguntas) {
    for (let i = 0; i < preguntas.length; i++) {
        const pregunta = preguntas[i];

        const preguntaResult = await new sql.Request(transaction)
            .input('id_encuesta', sql.Int, idEncuesta)
            .input('texto_pregunta', sql.Text, pregunta.texto_pregunta)
            .input('tipo_pregunta', sql.VarChar, pregunta.tipo_pregunta)
            .input('orden', sql.Int, pregunta.orden ?? i)
            .query(`INSERT INTO preguntas (id_encuesta, texto_pregunta, tipo_pregunta, orden)
                    OUTPUT INSERTED.id
                    VALUES (@id_encuesta, @texto_pregunta, @tipo_pregunta, @orden)`);

        const idPregunta = preguntaResult.recordset[0].id;

        // Solo las preguntas de opción múltiple guardan opciones
        if (pregunta.tipo_pregunta === 'opcion_multiple' && Array.isArray(pregunta.opciones)) {
            for (const textoOpcion of pregunta.opciones) {
                await new sql.Request(transaction)
                    .input('id_pregunta', sql.Int, idPregunta)
                    .input('texto_opcion', sql.VarChar, textoOpcion)
                    .query('INSERT INTO opciones_pregunta (id_pregunta, texto_opcion) VALUES (@id_pregunta, @texto_opcion)');
            }
        }
    }
}

// GET /api/encuestas
// Vista pública "Encuestas disponibles": solo las que el creador ya
// publicó. Las que están en 'borrador' o 'cerrada' no aparecen aquí.
async function listarPublicas(req, res) {
    try {
        const pool = await getPool();
        // num_preguntas sale de una subconsulta correlacionada (cuenta
        // las preguntas de cada encuesta) para que el frontend pueda
        // mostrar "N preguntas" en cada tarjeta sin pedir el detalle
        // completo de cada encuesta una por una
        const resultado = await pool.request()
            .query(`SELECT e.id, e.titulo, e.descripcion, e.fecha_creacion,
                           (SELECT COUNT(*) FROM preguntas p WHERE p.id_encuesta = e.id) AS num_preguntas
                    FROM encuestas e WHERE e.estado = 'activa'
                    ORDER BY e.fecha_creacion DESC`);
        res.json(resultado.recordset);
    } catch (error) {
        console.error('Error al listar encuestas:', error);
        res.status(500).json({ error: 'Error al listar encuestas' });
    }
}

// GET /api/encuestas/:id
// Detalle de una encuesta + sus preguntas + las opciones de cada
// pregunta. No está protegida: la usa tanto quien va a responder la
// encuesta como el editor del creador para cargar los datos a editar.
async function obtenerDetalle(req, res) {
    const { id } = req.params;
    try {
        const pool = await getPool();

        const encuestaResult = await pool.request()
            .input('id', sql.Int, id)
            .query('SELECT id, titulo, descripcion, id_usuario_creador, estado, fecha_creacion FROM encuestas WHERE id = @id');

        const encuesta = encuestaResult.recordset[0];
        if (!encuesta) {
            return res.status(404).json({ error: 'Encuesta no encontrada' });
        }

        const preguntasResult = await pool.request()
            .input('id_encuesta', sql.Int, id)
            .query(`SELECT id, texto_pregunta, tipo_pregunta, orden
                    FROM preguntas WHERE id_encuesta = @id_encuesta ORDER BY orden`);

        const preguntas = preguntasResult.recordset;
        const idsPreguntas = preguntas.map(p => p.id);

        // Trae las opciones de TODAS las preguntas en una sola consulta
        // (en vez de una consulta por pregunta) para no hacer N+1 queries.
        // Los ids vienen de nuestra propia consulta anterior, no de
        // input del usuario, así que es seguro concatenarlos directo.
        let opciones = [];
        if (idsPreguntas.length > 0) {
            const opcionesResult = await pool.request()
                .query(`SELECT id, id_pregunta, texto_opcion FROM opciones_pregunta
                        WHERE id_pregunta IN (${idsPreguntas.join(',')})`);
            opciones = opcionesResult.recordset;
        }

        encuesta.preguntas = preguntas.map(pregunta => ({
            ...pregunta,
            opciones: opciones.filter(o => o.id_pregunta === pregunta.id)
        }));

        res.json(encuesta);
    } catch (error) {
        console.error('Error al obtener encuesta:', error);
        res.status(500).json({ error: 'Error al obtener la encuesta' });
    }
}

// POST /api/encuestas
// Crea la encuesta en estado 'borrador' junto con sus preguntas y
// opciones. Todo dentro de una transacción: si falla el insert de
// cualquier pregunta u opción, se deshace todo (no queremos una
// encuesta a medias guardada en la base).
async function crear(req, res) {
    const { titulo, descripcion, preguntas } = req.body;

    if (!titulo) {
        return res.status(400).json({ error: 'El título es obligatorio' });
    }
    const errorPreguntas = validarPreguntas(preguntas);
    if (errorPreguntas) {
        return res.status(400).json({ error: errorPreguntas });
    }

    const pool = await getPool();
    const transaction = new sql.Transaction(pool);

    try {
        await transaction.begin();

        const encuestaResult = await new sql.Request(transaction)
            .input('titulo', sql.VarChar, titulo)
            .input('descripcion', sql.Text, descripcion || null)
            .input('id_usuario_creador', sql.Int, req.usuario.id)
            .query(`INSERT INTO encuestas (titulo, descripcion, id_usuario_creador)
                    OUTPUT INSERTED.id
                    VALUES (@titulo, @descripcion, @id_usuario_creador)`);

        const idEncuesta = encuestaResult.recordset[0].id;

        await insertarPreguntas(transaction, idEncuesta, preguntas);

        await transaction.commit();
        res.status(201).json({ id: idEncuesta, mensaje: 'Encuesta creada en borrador' });
    } catch (error) {
        await transaction.rollback();
        console.error('Error al crear encuesta:', error);
        res.status(500).json({ error: 'Error al crear la encuesta' });
    }
}

// GET /api/encuestas/mias
// Panel del creador "Mis encuestas": TODAS las encuestas del usuario
// logueado sin importar su estado (borrador, activa o cerrada).
async function listarMias(req, res) {
    try {
        const pool = await getPool();
        const resultado = await pool.request()
            .input('id_usuario', sql.Int, req.usuario.id)
            .query(`SELECT id, titulo, descripcion, estado, fecha_creacion, fecha_edicion
                    FROM encuestas WHERE id_usuario_creador = @id_usuario
                    ORDER BY fecha_edicion DESC`);
        const encuestas = resultado.recordset;

        // El número de respuestas no vive en SQL Server (las respuestas
        // están en Mongo, ver respuestasController.js), así que se cuenta
        // aparte con un aggregate: un solo query a Mongo que agrupa por
        // id_encuesta y cuenta documentos, en vez de una consulta por
        // encuesta (evita otro caso de N+1).
        const idsEncuestas = encuestas.map(e => e.id);
        if (idsEncuestas.length > 0) {
            const db = await getDb();
            const conteos = await db.collection('respuestas')
                .aggregate([
                    { $match: { id_encuesta: { $in: idsEncuestas } } },
                    { $group: { _id: '$id_encuesta', total: { $sum: 1 } } }
                ])
                .toArray();

            const conteoPorEncuesta = new Map(conteos.map(c => [c._id, c.total]));
            encuestas.forEach(e => {
                e.num_respuestas = conteoPorEncuesta.get(e.id) || 0;
            });
        }

        res.json(encuestas);
    } catch (error) {
        console.error('Error al listar mis encuestas:', error);
        res.status(500).json({ error: 'Error al listar tus encuestas' });
    }
}

// PUT /api/encuestas/:id
// Edita título/descripción y reemplaza el set completo de preguntas y
// opciones. Se borran las preguntas/opciones viejas y se insertan las
// nuevas en vez de calcular un diff pregunta por pregunta: más simple,
// y el editor del frontend siempre manda la encuesta completa (usa la
// misma vista para crear y editar).
async function editar(req, res) {
    const { id } = req.params;
    const { titulo, descripcion, preguntas } = req.body;

    if (!titulo) {
        return res.status(400).json({ error: 'El título es obligatorio' });
    }
    const errorPreguntas = validarPreguntas(preguntas);
    if (errorPreguntas) {
        return res.status(400).json({ error: errorPreguntas });
    }

    const pool = await getPool();

    const permiso = await verificarPropietario(pool, id, req.usuario.id);
    if (permiso.error) {
        return res.status(permiso.error).json({ error: permiso.mensaje });
    }

    const transaction = new sql.Transaction(pool);

    try {
        await transaction.begin();

        await new sql.Request(transaction)
            .input('id', sql.Int, id)
            .input('titulo', sql.VarChar, titulo)
            .input('descripcion', sql.Text, descripcion || null)
            .query(`UPDATE encuestas SET titulo = @titulo, descripcion = @descripcion, fecha_edicion = GETUTCDATE()
                    WHERE id = @id`);

        const preguntasViejas = await new sql.Request(transaction)
            .input('id_encuesta', sql.Int, id)
            .query('SELECT id FROM preguntas WHERE id_encuesta = @id_encuesta');

        // Hay que borrar primero las opciones y luego las preguntas,
        // porque opciones_pregunta tiene una FK hacia preguntas
        const idsPreguntasViejas = preguntasViejas.recordset.map(p => p.id);
        if (idsPreguntasViejas.length > 0) {
            await new sql.Request(transaction)
                .query(`DELETE FROM opciones_pregunta WHERE id_pregunta IN (${idsPreguntasViejas.join(',')})`);
            await new sql.Request(transaction)
                .input('id_encuesta', sql.Int, id)
                .query('DELETE FROM preguntas WHERE id_encuesta = @id_encuesta');
        }

        await insertarPreguntas(transaction, id, preguntas);

        await transaction.commit();
        res.json({ mensaje: 'Encuesta actualizada' });
    } catch (error) {
        await transaction.rollback();
        console.error('Error al editar encuesta:', error);
        res.status(500).json({ error: 'Error al editar la encuesta' });
    }
}

// PUT /api/encuestas/:id/publicar
// Pasa la encuesta a 'activa' para que aparezca en la vista pública.
// Se usa tanto para publicar una encuesta en 'borrador' por primera
// vez como para REACTIVAR una que estaba 'cerrada' (decisión de
// negocio: sí se permite reabrir): el UPDATE no valida de qué estado
// viene, así que un solo endpoint cubre los dos casos sin duplicar
// esta misma consulta en una ruta aparte. Solo el creador puede hacerlo.
async function publicar(req, res) {
    const { id } = req.params;
    try {
        const pool = await getPool();

        const permiso = await verificarPropietario(pool, id, req.usuario.id);
        if (permiso.error) {
            return res.status(permiso.error).json({ error: permiso.mensaje });
        }

        await pool.request()
            .input('id', sql.Int, id)
            .query(`UPDATE encuestas SET estado = 'activa', fecha_edicion = GETUTCDATE() WHERE id = @id`);

        res.json({ mensaje: 'Encuesta publicada' });
    } catch (error) {
        console.error('Error al publicar encuesta:', error);
        res.status(500).json({ error: 'Error al publicar la encuesta' });
    }
}

// PUT /api/encuestas/:id/cerrar
// Cierra la encuesta: ya no se puede responder ni aparece en la lista
// pública, pero sus resultados siguen disponibles para el creador.
async function cerrar(req, res) {
    const { id } = req.params;
    try {
        const pool = await getPool();

        const permiso = await verificarPropietario(pool, id, req.usuario.id);
        if (permiso.error) {
            return res.status(permiso.error).json({ error: permiso.mensaje });
        }

        await pool.request()
            .input('id', sql.Int, id)
            .query(`UPDATE encuestas SET estado = 'cerrada', fecha_edicion = GETUTCDATE() WHERE id = @id`);

        res.json({ mensaje: 'Encuesta cerrada' });
    } catch (error) {
        console.error('Error al cerrar encuesta:', error);
        res.status(500).json({ error: 'Error al cerrar la encuesta' });
    }
}

// DELETE /api/encuestas/:id
// Elimina la encuesta y todo lo que depende de ella. El orden importa:
// primero opciones, luego preguntas, y al final la encuesta, porque
// las FK del schema no tienen ON DELETE CASCADE.
async function eliminar(req, res) {
    const { id } = req.params;
    const pool = await getPool();

    const permiso = await verificarPropietario(pool, id, req.usuario.id);
    if (permiso.error) {
        return res.status(permiso.error).json({ error: permiso.mensaje });
    }

    const transaction = new sql.Transaction(pool);
    try {
        await transaction.begin();

        const preguntas = await new sql.Request(transaction)
            .input('id_encuesta', sql.Int, id)
            .query('SELECT id FROM preguntas WHERE id_encuesta = @id_encuesta');

        const idsPreguntas = preguntas.recordset.map(p => p.id);
        if (idsPreguntas.length > 0) {
            await new sql.Request(transaction)
                .query(`DELETE FROM opciones_pregunta WHERE id_pregunta IN (${idsPreguntas.join(',')})`);
        }

        await new sql.Request(transaction)
            .input('id_encuesta', sql.Int, id)
            .query('DELETE FROM preguntas WHERE id_encuesta = @id_encuesta');

        await new sql.Request(transaction)
            .input('id', sql.Int, id)
            .query('DELETE FROM encuestas WHERE id = @id');

        await transaction.commit();
        res.json({ mensaje: 'Encuesta eliminada' });
    } catch (error) {
        await transaction.rollback();
        console.error('Error al eliminar encuesta:', error);
        res.status(500).json({ error: 'Error al eliminar la encuesta' });
    }
}

module.exports = {
    listarPublicas,
    obtenerDetalle,
    crear,
    listarMias,
    editar,
    publicar,
    cerrar,
    eliminar
};
