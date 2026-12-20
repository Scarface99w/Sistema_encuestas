// Lógica de responder.html: muestra una encuesta activa una pregunta
// a la vez y manda las respuestas al backend cuando el usuario
// termina. Requiere sesión iniciada (POST /api/respuestas es
// protegido), así que antes de cargar nada se revisa si hay sesión y,
// si no, se manda al usuario a loguearse guardando esta misma URL
// para regresarlo aquí después (ver login.js, que lee ese ?redirect=).

const idEncuesta = new URLSearchParams(window.location.search).get('id');
const zona = document.getElementById('zona-responder');

// Guarda las respuestas ya contestadas mientras el usuario navega
// entre preguntas con Atrás/Siguiente, para no perderlas.
// Forma: { [id_pregunta]: valor }
const respuestas = {};
let preguntaActual = 0;
let encuesta = null;

// Reemplaza el contenido de la tarjeta por un mensaje de error + link
// para volver. mensaje se asigna con textContent aparte del innerHTML
// (no se mete crudo en el template) para no confiar directo un string
// que en el caso de errores de la API viene del backend.
function mostrarError(mensaje) {
    zona.innerHTML = `
        <p class="mensaje-error visible" id="texto-error"></p>
        <p><a href="index.html" class="enlace">&larr; Volver a Encuestas disponibles</a></p>
    `;
    document.getElementById('texto-error').textContent = mensaje;
}

// --- ARRANQUE ---
// 1) valida que la URL traiga ?id=
// 2) confirma que haya sesión activa (si no, redirige a login.html)
// 3) carga la encuesta, valida que esté activa, y pinta la primera pregunta
(async function iniciar() {
    if (!idEncuesta) {
        mostrarError('Falta el id de la encuesta en la URL.');
        return;
    }

    try {
        await apiFetch('/auth/me');
    } catch (error) {
        // Sin sesión: se guarda esta URL exacta (responder.html?id=X)
        // en ?redirect= para que login.js pueda mandar de vuelta aquí
        // después de un login exitoso, sin perder el intento de responder
        const aqui = window.location.pathname + window.location.search;
        window.location.href = `login.html?redirect=${encodeURIComponent(aqui)}`;
        return;
    }

    // Ya hay sesión confirmada: sí tiene sentido mostrar "Panel de creador"
    const seccionMisEncuestas = document.getElementById('seccion-mis-encuestas');
    if (seccionMisEncuestas) seccionMisEncuestas.style.display = '';

    // Se checa ANTES de cargar ninguna pregunta: si el usuario ya
    // respondió esta encuesta, no tiene caso dejarlo avanzar por todas
    // las preguntas para enterarse hasta el final (cuando de todos
    // modos POST /api/respuestas respondería 409). GET /encuestas/:id
    // no sabe esto (es pública, no depende de quién la pide), así que
    // hace falta esta consulta aparte contra las respuestas guardadas.
    try {
        const { ya_respondio } = await apiFetch(`/respuestas/${idEncuesta}/ya-respondi`);
        if (ya_respondio) {
            mostrarError('Ya respondiste esta encuesta.');
            return;
        }
    } catch (error) {
        mostrarError(error.message);
        return;
    }

    try {
        encuesta = await apiFetch(`/encuestas/${idEncuesta}`);
    } catch (error) {
        mostrarError(error.message);
        return;
    }

    // Chequeo en el cliente para no hacer pasar al usuario por toda la
    // encuesta si de entrada no se puede responder (el backend igual
    // lo vuelve a validar al mandar POST /api/respuestas, por si el
    // estado cambia justo mientras alguien está respondiendo)
    if (encuesta.estado !== 'activa') {
        mostrarError('Esta encuesta no está activa, no se puede responder.');
        return;
    }

    if (!encuesta.preguntas || encuesta.preguntas.length === 0) {
        mostrarError('Esta encuesta todavía no tiene preguntas.');
        return;
    }

    renderizarPregunta();
})();

// --- PINTAR LA PREGUNTA ACTUAL ---

// Arma la barra de progreso, "Pregunta X de Y", el texto de la
// pregunta, el input según su tipo, y los botones Atrás/Siguiente
// (el botón cambia a "Enviar respuestas" en la última pregunta).
function renderizarPregunta() {
    const pregunta = encuesta.preguntas[preguntaActual];
    const total = encuesta.preguntas.length;
    const esUltima = preguntaActual === total - 1;
    const progresoPorcentaje = ((preguntaActual + 1) / total) * 100;

    zona.innerHTML = `
        <p class="progreso-titulo" id="texto-titulo-encuesta"></p>
        <div class="barra-progreso"><div class="barra-progreso-relleno" style="width: ${progresoPorcentaje}%"></div></div>

        <p class="pregunta-contador">Pregunta ${preguntaActual + 1} de ${total}</p>
        <h2 class="pregunta-texto" id="texto-pregunta"></h2>

        <div id="zona-input"></div>
        <p id="error-respuesta" class="respuesta-error"></p>

        <div class="responder-nav">
            <button type="button" class="boton-atras" id="btn-atras" ${preguntaActual === 0 ? 'disabled' : ''}>Atrás</button>
            <button type="button" class="boton-primario-chico" id="btn-siguiente">${esUltima ? 'Enviar respuestas' : 'Siguiente'}</button>
        </div>
    `;

    // Título de la encuesta y texto de la pregunta: textContent en vez
    // de meterlos en el template de arriba (misma razón que en las
    // tarjetas de index.html)
    document.getElementById('texto-titulo-encuesta').textContent = encuesta.titulo;
    document.getElementById('texto-pregunta').textContent = pregunta.texto_pregunta;

    renderizarInput(pregunta);

    document.getElementById('btn-atras').addEventListener('click', irAtras);
    document.getElementById('btn-siguiente').addEventListener('click', irSiguiente);
}

// Pinta el input correcto según tipo_pregunta, precargando la
// respuesta ya guardada si el usuario había contestado esta misma
// pregunta antes de darle "Atrás".
function renderizarInput(pregunta) {
    const zonaInput = document.getElementById('zona-input');
    const valorGuardado = respuestas[pregunta.id];

    if (pregunta.tipo_pregunta === 'abierta') {
        zonaInput.innerHTML = '<textarea class="textarea-respuesta" id="input-abierta" placeholder="Escribe tu respuesta..."></textarea>';
        document.getElementById('input-abierta').value = valorGuardado || '';
        return;
    }

    if (pregunta.tipo_pregunta === 'opcion_multiple') {
        const contenedor = document.createElement('div');
        contenedor.className = 'opciones';

        pregunta.opciones.forEach((opcion) => {
            const fila = document.createElement('label');
            fila.className = 'opcion-radio';
            if (valorGuardado === opcion.texto_opcion) fila.classList.add('seleccionada');

            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'opcion-actual';
            input.value = opcion.texto_opcion;
            input.checked = valorGuardado === opcion.texto_opcion;

            const texto = document.createElement('span');
            texto.textContent = opcion.texto_opcion;

            fila.append(input, texto);
            contenedor.appendChild(fila);
        });

        // Los radios ya se excluyen solos por compartir "name"; esto
        // solo actualiza qué fila se ve resaltada como seleccionada
        contenedor.addEventListener('change', () => {
            contenedor.querySelectorAll('.opcion-radio').forEach((fila) => {
                fila.classList.toggle('seleccionada', fila.querySelector('input').checked);
            });
        });

        zonaInput.innerHTML = '';
        zonaInput.appendChild(contenedor);
        return;
    }

    if (pregunta.tipo_pregunta === 'escala') {
        const contenedor = document.createElement('div');
        contenedor.className = 'escala-opciones';

        for (let n = 1; n <= 5; n++) {
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.className = 'escala-boton';
            boton.textContent = String(n);
            boton.dataset.valor = String(n);
            if (String(valorGuardado) === String(n)) boton.classList.add('seleccionada');

            boton.addEventListener('click', () => {
                contenedor.querySelectorAll('.escala-boton').forEach((b) => b.classList.remove('seleccionada'));
                boton.classList.add('seleccionada');
            });

            contenedor.appendChild(boton);
        }

        zonaInput.innerHTML = '';
        zonaInput.appendChild(contenedor);
    }
}

// Lee del DOM la respuesta que el usuario dio a la pregunta actual,
// según su tipo. Devuelve null si no contestó nada, para poder
// bloquear el avance con un mensaje en vez de mandar una respuesta vacía.
function leerRespuestaActual(pregunta) {
    if (pregunta.tipo_pregunta === 'abierta') {
        const texto = document.getElementById('input-abierta').value.trim();
        return texto || null;
    }

    if (pregunta.tipo_pregunta === 'opcion_multiple') {
        const seleccionado = document.querySelector('input[name="opcion-actual"]:checked');
        return seleccionado ? seleccionado.value : null;
    }

    if (pregunta.tipo_pregunta === 'escala') {
        const seleccionado = document.querySelector('.escala-boton.seleccionada');
        return seleccionado ? seleccionado.dataset.valor : null;
    }

    return null;
}

// Botón "Atrás": guarda lo que llevaba (aunque esté vacío no se
// bloquea, a diferencia de "Siguiente") y retrocede una pregunta.
function irAtras() {
    if (preguntaActual === 0) return;

    const pregunta = encuesta.preguntas[preguntaActual];
    const valor = leerRespuestaActual(pregunta);
    if (valor !== null) respuestas[pregunta.id] = valor;

    preguntaActual--;
    renderizarPregunta();
}

// Botón "Siguiente" / "Enviar respuestas": exige una respuesta antes
// de avanzar (o de enviar, si es la última pregunta).
async function irSiguiente() {
    const pregunta = encuesta.preguntas[preguntaActual];
    const valor = leerRespuestaActual(pregunta);

    if (valor === null) {
        document.getElementById('error-respuesta').textContent = 'Responde esta pregunta antes de continuar.';
        return;
    }

    respuestas[pregunta.id] = valor;

    const esUltima = preguntaActual === encuesta.preguntas.length - 1;
    if (!esUltima) {
        preguntaActual++;
        renderizarPregunta();
        return;
    }

    await enviarRespuestas();
}

// POST /api/respuestas con el array { id_pregunta, valor } armado a
// partir de todo lo que se fue guardando en `respuestas`.
async function enviarRespuestas() {
    const boton = document.getElementById('btn-siguiente');
    boton.disabled = true;

    const arregloRespuestas = Object.entries(respuestas).map(([idPregunta, valor]) => ({
        id_pregunta: Number(idPregunta),
        valor
    }));

    try {
        await apiFetch('/respuestas', {
            method: 'POST',
            body: JSON.stringify({ id_encuesta: Number(idEncuesta), respuestas: arregloRespuestas })
        });

        zona.innerHTML = `
            <h2 class="pregunta-texto">¡Gracias por tus respuestas!</h2>
            <p class="contenido-subtexto" id="texto-gracias"></p>
            <p style="margin-top: 20px;"><a href="index.html" class="enlace">&larr; Volver a Encuestas disponibles</a></p>
        `;
        document.getElementById('texto-gracias').textContent = `Tu respuesta a "${encuesta.titulo}" quedó registrada.`;
    } catch (error) {
        // Cubre los casos que ya maneja el backend: 409 si el usuario
        // ya había respondido esta encuesta antes, y 400 si la encuesta
        // dejó de estar activa justo mientras alguien la respondía
        document.getElementById('error-respuesta').textContent = error.message;
        boton.disabled = false;
    }
}
