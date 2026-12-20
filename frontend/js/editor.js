// Lógica de crear-encuesta.html: el editor sirve tanto para CREAR una
// encuesta nueva como para EDITAR una existente — la diferencia es si
// la URL trae ?id= o no (misma vista para las dos, como dice la
// sección 1 del PLAN.md).
//
// Requiere sesión iniciada (crear/editar son endpoints protegidos),
// así que primero se revisa si hay sesión y, si no, se manda a
// login.html guardando esta URL para regresar aquí después.

const idEncuesta = new URLSearchParams(window.location.search).get('id');
const modoEditar = Boolean(idEncuesta);

const zona = document.getElementById('zona-editor');
const zonaBotones = document.getElementById('zona-botones-editor');

// Estado del formulario en memoria. Arranca vacío para "crear", o se
// prellena con lo que traiga GET /api/encuestas/:id para "editar".
// Cada pregunta: { texto_pregunta, tipo_pregunta, opciones: string[] }
const estado = {
    titulo: '',
    descripcion: '',
    preguntas: []
};

let usuarioActual = null;

// Reemplaza toda la zona del editor por un mensaje de error (para
// errores que impiden usar el editor por completo, como no ser el
// dueño de la encuesta). mensaje se asigna con textContent aparte del
// innerHTML porque en el caso de errores de la API viene del backend.
function mostrarError(mensaje) {
    zona.innerHTML = `
        <p class="mensaje-error visible" id="texto-error"></p>
        <p><a href="mis-encuestas.html" class="enlace">&larr; Volver a Mis encuestas</a></p>
    `;
    document.getElementById('texto-error').textContent = mensaje;
    zonaBotones.innerHTML = '';
}

// --- ARRANQUE ---
(async function iniciar() {
    try {
        const datos = await apiFetch('/auth/me');
        usuarioActual = datos.usuario;
    } catch (error) {
        const aqui = window.location.pathname + window.location.search;
        window.location.href = `login.html?redirect=${encodeURIComponent(aqui)}`;
        return;
    }

    const seccionMisEncuestas = document.getElementById('seccion-mis-encuestas');
    if (seccionMisEncuestas) seccionMisEncuestas.style.display = '';

    if (modoEditar) {
        try {
            const encuesta = await apiFetch(`/encuestas/${idEncuesta}`);

            // GET /api/encuestas/:id es pública (no valida quién puede
            // verla), así que el chequeo de "eres el dueño" se hace
            // aquí mismo antes de dejar editar nada. El backend igual
            // lo vuelve a revisar al guardar (PUT), y respondería 403
            // si alguien se saltara este chequeo del cliente a mano —
            // esto solo evita que llenen todo el formulario para que
            // falle hasta el final.
            if (encuesta.id_usuario_creador !== usuarioActual.id) {
                mostrarError('No tienes permiso para editar esta encuesta.');
                return;
            }

            estado.titulo = encuesta.titulo;
            estado.descripcion = encuesta.descripcion || '';
            estado.preguntas = encuesta.preguntas
                .slice()
                .sort((a, b) => a.orden - b.orden)
                .map((p) => ({
                    texto_pregunta: p.texto_pregunta,
                    tipo_pregunta: p.tipo_pregunta,
                    opciones: (p.opciones || []).map((o) => o.texto_opcion)
                }));
        } catch (error) {
            mostrarError(error.message);
            return;
        }
    }

    renderizarBotones();
    renderizarEditor();
})();

// --- BOTONES DEL HEADER (Vista previa / Publicar) ---

function renderizarBotones() {
    zonaBotones.innerHTML = '';

    // "Vista previa" solo tiene sentido en modo editar: abre la
    // encuesta ya guardada tal como la vería quien la responde. En
    // modo crear todavía no hay ningún id que previsualizar (nada se
    // ha guardado en la base todavía).
    if (modoEditar) {
        const enlacePreview = document.createElement('a');
        enlacePreview.href = `responder.html?id=${idEncuesta}`;
        enlacePreview.target = '_blank';
        enlacePreview.rel = 'noopener';
        enlacePreview.className = 'boton-secundario';
        enlacePreview.textContent = 'Vista previa';
        zonaBotones.appendChild(enlacePreview);
    }

    const botonPublicar = document.createElement('button');
    botonPublicar.type = 'button';
    botonPublicar.className = 'boton-primario-chico';
    botonPublicar.textContent = 'Publicar';
    botonPublicar.addEventListener('click', publicar);
    zonaBotones.appendChild(botonPublicar);
}

// --- RENDER PRINCIPAL DEL EDITOR ---

// Reconstruye todo el formulario a partir de `estado`. Solo se llama
// cuando cambia la ESTRUCTURA (agregar/quitar pregunta u opción,
// cambiar el tipo de una pregunta) — nunca en cada tecla que se
// escribe, porque reconstruir el DOM mientras alguien está escribiendo
// le haría perder el foco y la posición del cursor en el input.
function renderizarEditor() {
    zona.innerHTML = '';

    zona.appendChild(crearTarjetaInfo());

    estado.preguntas.forEach((pregunta, indice) => {
        zona.appendChild(crearTarjetaPregunta(pregunta, indice));
    });

    const botonAgregarPregunta = document.createElement('button');
    botonAgregarPregunta.type = 'button';
    botonAgregarPregunta.className = 'boton-agregar-punteado';
    botonAgregarPregunta.textContent = '+ Agregar pregunta';
    botonAgregarPregunta.addEventListener('click', () => {
        estado.preguntas.push({ texto_pregunta: '', tipo_pregunta: 'abierta', opciones: [] });
        renderizarEditor();
    });
    zona.appendChild(botonAgregarPregunta);
}

// Tarjeta de título + descripción de la encuesta.
function crearTarjetaInfo() {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta-editor';

    const inputTitulo = document.createElement('input');
    inputTitulo.type = 'text';
    inputTitulo.className = 'input-titulo-encuesta';
    inputTitulo.placeholder = 'Título de la encuesta';
    inputTitulo.value = estado.titulo;
    inputTitulo.addEventListener('input', (e) => { estado.titulo = e.target.value; });

    const inputDescripcion = document.createElement('textarea');
    inputDescripcion.className = 'input-descripcion-encuesta';
    inputDescripcion.placeholder = 'Descripción (opcional)';
    inputDescripcion.rows = 2;
    inputDescripcion.value = estado.descripcion;
    inputDescripcion.addEventListener('input', (e) => { estado.descripcion = e.target.value; });

    tarjeta.append(inputTitulo, inputDescripcion);
    return tarjeta;
}

// Tarjeta de una pregunta: encabezado con "Pregunta N" + Eliminar,
// texto de la pregunta, selector de tipo, y el editor de
// opciones/preview que corresponda según el tipo elegido.
function crearTarjetaPregunta(pregunta, indice) {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta-editor';

    const encabezado = document.createElement('div');
    encabezado.className = 'pregunta-editor-header';

    const numero = document.createElement('span');
    numero.className = 'pregunta-editor-numero';
    numero.textContent = `Pregunta ${indice + 1}`;

    const botonEliminar = document.createElement('button');
    botonEliminar.type = 'button';
    botonEliminar.className = 'boton-eliminar';
    botonEliminar.textContent = '✕ Eliminar';
    botonEliminar.addEventListener('click', () => {
        estado.preguntas.splice(indice, 1);
        renderizarEditor();
    });

    encabezado.append(numero, botonEliminar);

    const inputTexto = document.createElement('input');
    inputTexto.type = 'text';
    inputTexto.className = 'input-texto-pregunta';
    inputTexto.placeholder = 'Escribe la pregunta...';
    inputTexto.value = pregunta.texto_pregunta;
    inputTexto.addEventListener('input', (e) => { pregunta.texto_pregunta = e.target.value; });

    const filaTipo = document.createElement('div');
    filaTipo.className = 'fila-tipo-pregunta';

    const etiquetaTipo = document.createElement('label');
    etiquetaTipo.textContent = 'Tipo de pregunta';

    const selectTipo = document.createElement('select');
    selectTipo.className = 'select-tipo-pregunta';
    [
        { valor: 'abierta', texto: 'Abierta' },
        { valor: 'opcion_multiple', texto: 'Opción múltiple' },
        { valor: 'escala', texto: 'Escala del 1 al 5' }
    ].forEach(({ valor, texto }) => {
        const opcion = document.createElement('option');
        opcion.value = valor;
        opcion.textContent = texto;
        if (pregunta.tipo_pregunta === valor) opcion.selected = true;
        selectTipo.appendChild(opcion);
    });

    selectTipo.addEventListener('change', (e) => {
        pregunta.tipo_pregunta = e.target.value;
        // Si cambia a opción múltiple y todavía no traía opciones,
        // arranca con 2 vacías (elegir entre 1 sola opción no tendría sentido)
        if (pregunta.tipo_pregunta === 'opcion_multiple' && pregunta.opciones.length === 0) {
            pregunta.opciones = ['', ''];
        }
        renderizarEditor();
    });

    filaTipo.append(etiquetaTipo, selectTipo);

    tarjeta.append(encabezado, inputTexto, filaTipo);

    if (pregunta.tipo_pregunta === 'opcion_multiple') {
        tarjeta.appendChild(crearEditorOpciones(pregunta));
    } else if (pregunta.tipo_pregunta === 'escala') {
        tarjeta.appendChild(crearPreviewEscala());
    } else {
        tarjeta.appendChild(crearPreviewAbierta());
    }

    return tarjeta;
}

// Lista editable de opciones para una pregunta de opción múltiple: un
// input por opción + botón para quitarla, y un botón para agregar más.
function crearEditorOpciones(pregunta) {
    const contenedor = document.createElement('div');

    pregunta.opciones.forEach((textoOpcion, i) => {
        const fila = document.createElement('div');
        fila.className = 'fila-opcion-editor';

        const punto = document.createElement('span');
        punto.className = 'punto-opcion';

        const inputOpcion = document.createElement('input');
        inputOpcion.type = 'text';
        inputOpcion.placeholder = `Opción ${i + 1}`;
        inputOpcion.value = textoOpcion;
        inputOpcion.addEventListener('input', (e) => { pregunta.opciones[i] = e.target.value; });

        const botonQuitar = document.createElement('button');
        botonQuitar.type = 'button';
        botonQuitar.className = 'boton-quitar-opcion';
        botonQuitar.textContent = '✕';
        botonQuitar.addEventListener('click', () => {
            pregunta.opciones.splice(i, 1);
            renderizarEditor();
        });

        fila.append(punto, inputOpcion, botonQuitar);
        contenedor.appendChild(fila);
    });

    const botonAgregarOpcion = document.createElement('button');
    botonAgregarOpcion.type = 'button';
    botonAgregarOpcion.className = 'boton-agregar-punteado';
    botonAgregarOpcion.textContent = '+ Agregar opción';
    botonAgregarOpcion.addEventListener('click', () => {
        pregunta.opciones.push('');
        renderizarEditor();
    });
    contenedor.appendChild(botonAgregarOpcion);

    return contenedor;
}

// Las preguntas de escala siempre son del 1 al 5 (no hay nada que
// configurar), así que solo se muestra un preview de cómo se va a
// ver, igual que en responder.html.
function crearPreviewEscala() {
    const contenedor = document.createElement('div');
    contenedor.className = 'escala-preview';
    for (let n = 1; n <= 5; n++) {
        const casilla = document.createElement('span');
        casilla.textContent = String(n);
        contenedor.appendChild(casilla);
    }
    return contenedor;
}

// Las preguntas abiertas tampoco tienen nada que configurar más allá
// del texto de la pregunta, así que solo se avisa que el encuestado
// va a ver un campo de texto libre.
function crearPreviewAbierta() {
    const preview = document.createElement('div');
    preview.className = 'abierta-preview';
    preview.textContent = 'El encuestado escribirá su respuesta en un campo de texto libre';
    return preview;
}

// --- VALIDACIÓN Y GUARDADO ---

// Revisa las reglas mínimas antes de mandar algo al backend: título no
// vacío, al menos 1 pregunta, ninguna pregunta vacía, y las de opción
// múltiple con al menos 1 opción y sin opciones vacías. Devuelve un
// mensaje de error o null si todo está bien.
function validarFormulario() {
    if (!estado.titulo.trim()) {
        return 'Ponle un título a la encuesta.';
    }
    if (estado.preguntas.length === 0) {
        return 'Agrega al menos una pregunta.';
    }
    for (let i = 0; i < estado.preguntas.length; i++) {
        const pregunta = estado.preguntas[i];
        if (!pregunta.texto_pregunta.trim()) {
            return `La pregunta ${i + 1} no puede quedar vacía.`;
        }
        if (pregunta.tipo_pregunta === 'opcion_multiple') {
            const opcionesLlenas = pregunta.opciones.filter((o) => o.trim());
            if (opcionesLlenas.length === 0) {
                return `La pregunta ${i + 1} es de opción múltiple: agrégale al menos una opción.`;
            }
            if (opcionesLlenas.length !== pregunta.opciones.length) {
                return `La pregunta ${i + 1} tiene una opción vacía.`;
            }
        }
    }
    return null;
}

// Arma el payload en el mismo formato que espera el backend tanto para
// crear como para editar (ver controllers/encuestasController.js):
// { titulo, descripcion, preguntas: [{ texto_pregunta, tipo_pregunta, orden, opciones }] }
function armarPayload() {
    return {
        titulo: estado.titulo.trim(),
        descripcion: estado.descripcion.trim(),
        preguntas: estado.preguntas.map((p, i) => ({
            texto_pregunta: p.texto_pregunta.trim(),
            tipo_pregunta: p.tipo_pregunta,
            orden: i + 1,
            opciones: p.tipo_pregunta === 'opcion_multiple'
                ? p.opciones.map((o) => o.trim()).filter(Boolean)
                : undefined
        }))
    };
}

// Botón "Publicar": en modo crear, crea la encuesta (queda en
// 'borrador') y de inmediato la publica ('activa'), porque en este
// editor "Publicar" significa "ya está lista para salir al público".
// En modo editar, el propósito es distinto: solo actualiza el
// contenido con PUT /api/encuestas/:id, sin tocar el estado actual
// (si ya estaba 'activa' sigue 'activa'; si estaba 'cerrada' sigue
// 'cerrada') — ese endpoint del backend no cambia el estado.
async function publicar() {
    const errorValidacion = validarFormulario();
    if (errorValidacion) {
        mostrarErrorFormulario(errorValidacion);
        return;
    }

    const payload = armarPayload();

    try {
        if (modoEditar) {
            await apiFetch(`/encuestas/${idEncuesta}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
        } else {
            const creada = await apiFetch('/encuestas', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            await apiFetch(`/encuestas/${creada.id}/publicar`, { method: 'PUT' });
        }

        window.location.href = 'mis-encuestas.html';
    } catch (error) {
        // Cubre, entre otras cosas, el 403 si alguien intentó editar
        // una encuesta ajena forzando el id en la URL y burlando el
        // chequeo del lado del cliente que ya se hizo al cargar la página
        mostrarErrorFormulario(error.message);
    }
}

// Muestra un error de validación/guardado arriba del formulario, sin
// reconstruir nada (a diferencia de mostrarError(), que reemplaza toda
// la zona) para no perder lo que el usuario ya llevaba escrito.
function mostrarErrorFormulario(mensaje) {
    let contenedor = document.getElementById('error-formulario');
    if (!contenedor) {
        contenedor = document.createElement('p');
        contenedor.id = 'error-formulario';
        contenedor.className = 'mensaje-error visible';
        zona.prepend(contenedor);
    }
    contenedor.textContent = mensaje;
    contenedor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
