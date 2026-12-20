// Controlador de respuestas.
//
// Por qué esto vive en MongoDB y no en SQL Server (la pregunta que
// seguro sale en la sustentación): cada encuesta puede tener un número
// y tipo de preguntas distinto (una encuesta tiene 3 preguntas, otra
// tiene 10; una es de escala, otra de opción múltiple, otra abierta).
// Eso significa que el documento de "respuestas de un usuario a una
// encuesta" no tiene una forma fija de columnas — varía según la
// encuesta que se está respondiendo. SQL Server necesita que cada fila
// de una tabla tenga las mismas columnas; Mongo no, porque guarda
// documentos JSON con la forma que cada uno necesite. Por eso las
// respuestas se guardan como un array de { id_pregunta, valor } dentro
// de un documento, en vez de forzarlas a columnas fijas.
//
// Lo que SÍ tiene forma fija (la encuesta, sus preguntas, quién es el
// dueño) sigue viviendo en SQL Server, y este controlador cruza contra
// esa base para las validaciones y el chequeo de permisos.

const { getPool, sql } = require('../config/sqlserver');
const { getDb } = require('../config/mongo');

const NOMBRE_COLECCION = 'respuestas';

// Busca si un usuario ya tiene un documento de respuestas guardado
// para una encuesta. La usan tanto guardarRespuesta (para no
// duplicar) como verificarYaRespondio (para avisar desde el frontend
// ANTES de dejar avanzar por las preguntas) — misma consulta, un solo
// lugar para no tener la regla de negocio repetida en dos funciones.
async function buscarRespuestaExistente(coleccion, idEncuesta, idUsuario) {
    return coleccion.findOne({ id_encuesta: idEncuesta, id_usuario: idUsuario });
}

// POST /api/respuestas
// Guarda las respuestas de un usuario logueado a una encuesta.
// id_usuario sale de la sesión (JWT), no del body, para que nadie
// pueda mandar respuestas a nombre de otro usuario.
async function guardarRespuesta(req, res) {
    const idEncuesta = Number(req.body.id_encuesta);
    const respuestas = req.body.respuestas;

    if (!idEncuesta || !Array.isArray(respuestas) || respuestas.length === 0) {
        return res.status(400).json({ error: 'id_encuesta y al menos una respuesta son obligatorios' });
    }

    try {
        const pool = await getPool();

        // La encuesta y sus preguntas viven en SQL Server (relaciones
        // fijas), así que se consulta ahí para validar antes de escribir
        // nada en Mongo: no se puede responder una encuesta que no
        // existe, ni una que está en 'borrador' o ya 'cerrada'.
        const encuestaResult = await pool.request()
            .input('id', sql.Int, idEncuesta)
            .query('SELECT id, estado FROM encuestas WHERE id = @id');

        const encuesta = encuestaResult.recordset[0];
        if (!encuesta) {
            return res.status(404).json({ error: 'Encuesta no encontrada' });
        }
        if (encuesta.estado !== 'activa') {
            return res.status(400).json({ error: 'Esta encuesta no está activa, no se puede responder' });
        }

        // Trae los ids de preguntas reales de esta encuesta, para
        // rechazar cualquier id_pregunta que no le pertenezca (evita
        // que alguien mande respuestas "sueltas" con ids inventados o
        // de otra encuesta)
        const preguntasResult = await pool.request()
            .input('id_encuesta', sql.Int, idEncuesta)
            .query('SELECT id FROM preguntas WHERE id_encuesta = @id_encuesta');

        const idsPreguntasValidas = new Set(preguntasResult.recordset.map(p => p.id));

        const respuestasNormalizadas = [];
        for (const r of respuestas) {
            const idPregunta = Number(r.id_pregunta);
            if (!idsPreguntasValidas.has(idPregunta)) {
                return res.status(400).json({ error: `La pregunta ${r.id_pregunta} no pertenece a esta encuesta` });
            }
            respuestasNormalizadas.push({ id_pregunta: idPregunta, valor: r.valor });
        }

        const db = await getDb();
        const coleccion = db.collection(NOMBRE_COLECCION);

        // Un mismo usuario no puede responder la misma encuesta dos
        // veces: se busca primero si ya existe un documento suyo para
        // esta encuesta antes de insertar uno nuevo. Este findOne es
        // solo el camino rápido para el caso normal (devuelve el 409 sin
        // siquiera intentar el insert); la garantía real está en el
        // índice único { id_encuesta, id_usuario } de config/mongo.js,
        // que cubre el caso en que dos peticiones lleguen casi al mismo
        // tiempo (por ejemplo un doble clic) y ambas pasen este chequeo
        // antes de que cualquiera haya insertado todavía.
        const yaRespondio = await buscarRespuestaExistente(coleccion, idEncuesta, req.usuario.id);
        if (yaRespondio) {
            return res.status(409).json({ error: 'Ya respondiste esta encuesta' });
        }

        try {
            // No hace falta crear la colección antes: Mongo la crea sola
            // con este primer insertOne (como dice la sección 3 del PLAN.md)
            await coleccion.insertOne({
                id_encuesta: idEncuesta,
                id_usuario: req.usuario.id,
                fecha_respuesta: new Date(),
                respuestas: respuestasNormalizadas
            });
        } catch (errorInsert) {
            // Código 11000 = choque contra el índice único: significa que,
            // entre el findOne de arriba y este insert, otra petición del
            // mismo usuario ya alcanzó a guardar su respuesta primero. Es
            // el mismo caso de negocio que el findOne (ya respondió), solo
            // que atrapado por la base de datos en vez de por el chequeo
            // previo, así que se responde igual con 409.
            if (errorInsert.code === 11000) {
                return res.status(409).json({ error: 'Ya respondiste esta encuesta' });
            }
            throw errorInsert;
        }

        res.status(201).json({ mensaje: 'Respuestas guardadas' });
    } catch (error) {
        console.error('Error al guardar respuestas:', error);
        res.status(500).json({ error: 'Error al guardar las respuestas' });
    }
}

// GET /api/respuestas/:id_encuesta
// Trae todas las respuestas de una encuesta, para la vista de
// resultados. Protegida: solo el creador de esa encuesta puede verlas.
// El dueño vive en SQL Server (encuestas.id_usuario_creador), no en
// Mongo, así que el chequeo de permiso cruza a esa base primero —
// misma regla de negocio de la sección 5 del PLAN.md que se usa en
// encuestas: sin este chequeo, cualquier usuario logueado podría ver
// resultados ajenos solo cambiando el :id_encuesta en la URL.
async function obtenerRespuestas(req, res) {
    const idEncuesta = Number(req.params.id_encuesta);

    try {
        const pool = await getPool();
        const encuestaResult = await pool.request()
            .input('id', sql.Int, idEncuesta)
            .query('SELECT id, id_usuario_creador FROM encuestas WHERE id = @id');

        const encuesta = encuestaResult.recordset[0];
        if (!encuesta) {
            return res.status(404).json({ error: 'Encuesta no encontrada' });
        }
        if (encuesta.id_usuario_creador !== req.usuario.id) {
            return res.status(403).json({ error: 'No tienes permiso para ver estas respuestas' });
        }

        const db = await getDb();
        const respuestas = await db.collection(NOMBRE_COLECCION)
            .find({ id_encuesta: idEncuesta })
            .toArray();

        res.json(respuestas);
    } catch (error) {
        console.error('Error al obtener respuestas:', error);
        res.status(500).json({ error: 'Error al obtener las respuestas' });
    }
}

// GET /api/respuestas/:id_encuesta/ya-respondi
// Le dice al frontend si el usuario logueado ya respondió esta
// encuesta, para que responder.html pueda avisar de inmediato al
// cargar la página en vez de dejarlo avanzar por todas las preguntas
// y enterarse hasta el final (cuando POST /api/respuestas ya
// respondería 409). A diferencia de obtenerRespuestas, aquí no hace
// falta ser el creador de la encuesta: cualquier usuario logueado
// puede preguntar "¿yo ya respondí esto?" sobre sí mismo.
async function verificarYaRespondio(req, res) {
    const idEncuesta = Number(req.params.id_encuesta);

    try {
        const db = await getDb();
        const coleccion = db.collection(NOMBRE_COLECCION);
        const yaRespondio = await buscarRespuestaExistente(coleccion, idEncuesta, req.usuario.id);
        res.json({ ya_respondio: Boolean(yaRespondio) });
    } catch (error) {
        console.error('Error al verificar si ya respondió:', error);
        res.status(500).json({ error: 'Error al verificar la respuesta' });
    }
}

module.exports = { guardarRespuesta, obtenerRespuestas, verificarYaRespondio };
