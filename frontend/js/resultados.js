// Lógica de resultados.html: agarra las respuestas guardadas en
// Mongo (un documento por persona que respondió, cada uno con un
// array de { id_pregunta, valor }) y las resume pregunta por
// pregunta — barras para opción múltiple/escala, listado completo
// para las abiertas. Solo el creador de la encuesta puede entrar
// aquí (GET /api/respuestas/:id_encuesta es protegido y verifica
// dueño en el backend), así que antes de pedir nada se confirma
// sesión, igual que en responder.js y editor.js.

const idEncuesta = new URLSearchParams(window.location.search).get('id');
const zona = document.getElementById('zona-resultados');

// Reemplaza toda la zona por un mensaje de error + link para volver.
// Se usa tanto si la encuesta no existe (404) como si el usuario
// logueado no es su dueño (403 desde el backend) — en ambos casos
// apiFetch ya nos da el mensaje exacto que mandó el servidor.
function mostrarError(mensaje) {
    zona.innerHTML = `
        <p class="mensaje-error visible" id="texto-error"></p>
        <p><a href="mis-encuestas.html" class="enlace">&larr; Volver a Mis encuestas</a></p>
    `;
    document.getElementById('texto-error').textContent = mensaje;
}

// --- AGREGACIÓN ---
// `documentos` es el array que regresa GET /api/respuestas/:id_encuesta:
// un documento de Mongo por persona que respondió, cada uno con
// `respuestas: [{ id_pregunta, valor }, ...]`. Para resumir una
// pregunta hay que recorrer TODOS los documentos y sacar, de cada
// uno, el valor que corresponde a esa pregunta en particular.

// Junta en un solo array los valores que dio cada persona para una
// pregunta específica (recorre todos los documentos filtrando por
// id_pregunta). Sirve tanto para contar (opción múltiple/escala)
// como para listar tal cual (abierta).
function valoresDeLaPregunta(documentos, idPregunta) {
    const valores = [];
    for (const doc of documentos) {
        const respuesta = doc.respuestas.find(r => r.id_pregunta === idPregunta);
        if (respuesta) valores.push(respuesta.valor);
    }
    return valores;
}

// Cuenta cuántas veces aparece cada valor dentro de un array de
// valores ya extraído con valoresDeLaPregunta. Regresa un Map
// etiqueta -> conteo, en el mismo orden en que se pasan las
// etiquetas esperadas (las opciones de la pregunta, o "1".."5" para
// escala), para que las barras siempre salgan en un orden fijo y no
// en el orden random en que llegaron las respuestas.
function contarValores(valores, etiquetasEsperadas) {
    const conteo = new Map(etiquetasEsperadas.map(etiqueta => [etiqueta, 0]));
    for (const valor of valores) {
        if (conteo.has(valor)) conteo.set(valor, conteo.get(valor) + 1);
    }
    return conteo;
}

// --- RENDER DE UNA PREGUNTA ---

// Arma una fila de barra horizontal: etiqueta + barra rellena según
// el conteo (proporcional al valor más alto de esa pregunta, no al
// total de respuestas, para que la barra más votada siempre se vea
// completa) + el número a la derecha.
function crearFilaBarra(etiqueta, conteo, conteoMaximo) {
    const fila = document.createElement('div');
    fila.className = 'barra-resultado-fila';

    const label = document.createElement('span');
    label.className = 'barra-resultado-label';
    label.textContent = etiqueta;

    const track = document.createElement('div');
    track.className = 'barra-resultado-track';
    const fill = document.createElement('div');
    fill.className = 'barra-resultado-fill';
    // Si nadie ha respondido nada todavía (conteoMaximo 0), se deja
    // la barra en 0% en vez de dividir entre cero
    fill.style.width = conteoMaximo > 0 ? `${(conteo / conteoMaximo) * 100}%` : '0%';
    track.appendChild(fill);

    const numero = document.createElement('span');
    numero.className = 'barra-resultado-count';
    numero.textContent = String(conteo);

    fila.append(label, track, numero);
    return fila;
}

// Pregunta de opción múltiple o escala: una barra por cada opción
// posible (o por cada valor 1-5 en escala), aunque nadie la haya
// elegido (se muestra en 0 en vez de desaparecer).
function crearResumenBarras(pregunta, documentos) {
    const etiquetas = pregunta.tipo_pregunta === 'escala'
        ? ['1', '2', '3', '4', '5']
        : pregunta.opciones.map(o => o.texto_opcion);

    const valores = valoresDeLaPregunta(documentos, pregunta.id);
    const conteo = contarValores(valores, etiquetas);
    const conteoMaximo = Math.max(0, ...conteo.values());

    const contenedor = document.createElement('div');
    etiquetas.forEach(etiqueta => {
        contenedor.appendChild(crearFilaBarra(etiqueta, conteo.get(etiqueta), conteoMaximo));
    });
    return contenedor;
}

// Pregunta abierta: no hay nada que contar, se listan todas las
// respuestas de texto tal cual llegaron. textContent (no innerHTML)
// porque cada respuesta es texto libre que escribió otro usuario.
function crearListaAbiertas(pregunta, documentos) {
    const valores = valoresDeLaPregunta(documentos, pregunta.id);

    const contenedor = document.createElement('div');

    const contador = document.createElement('p');
    contador.className = 'abierta-resultado-contador';
    contador.textContent = `${valores.length} ${valores.length === 1 ? 'respuesta' : 'respuestas'}`;
    contenedor.appendChild(contador);

    valores.forEach(valor => {
        const tarjeta = document.createElement('div');
        tarjeta.className = 'tarjeta-respuesta-abierta';
        tarjeta.textContent = valor;
        contenedor.appendChild(tarjeta);
    });

    return contenedor;
}

const ETIQUETAS_TIPO = {
    opcion_multiple: 'opción múltiple',
    escala: 'escala',
    abierta: 'texto abierto'
};

// Arma la tarjeta completa de una pregunta: título + tipo, y adentro
// el resumen que le toque según su tipo.
function crearTarjetaPregunta(pregunta, documentos) {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta-pregunta-resultado';

    const titulo = document.createElement('h3');
    titulo.className = 'pregunta-resultado-titulo';
    titulo.textContent = `${pregunta.texto_pregunta} — `;
    const tipo = document.createElement('span');
    tipo.className = 'pregunta-resultado-tipo';
    tipo.textContent = ETIQUETAS_TIPO[pregunta.tipo_pregunta] || pregunta.tipo_pregunta;
    titulo.appendChild(tipo);
    tarjeta.appendChild(titulo);

    const resumen = pregunta.tipo_pregunta === 'abierta'
        ? crearListaAbiertas(pregunta, documentos)
        : crearResumenBarras(pregunta, documentos);
    tarjeta.appendChild(resumen);

    return tarjeta;
}

// --- ARRANQUE ---
// 1) confirma que haya sesión activa (si no, redirige a login.html
//    guardando esta URL para volver aquí después del login)
// 2) trae la encuesta (título/descripción/preguntas) y sus respuestas
//    guardadas en Mongo, y arma el resumen pregunta por pregunta
(async function iniciar() {
    if (!idEncuesta) {
        mostrarError('Falta el id de la encuesta en la URL.');
        return;
    }

    try {
        await apiFetch('/auth/me');
    } catch (error) {
        const aqui = window.location.pathname + window.location.search;
        window.location.href = `login.html?redirect=${encodeURIComponent(aqui)}`;
        return;
    }

    let encuesta;
    let documentos;
    try {
        // GET /encuestas/:id no exige ser dueño (es público, lo usa
        // también responder.html), pero GET /respuestas/:id_encuesta
        // sí lo exige: si esta petición falla con 403, es porque la
        // encuesta es de otro usuario, y ese es justo el mensaje que
        // hay que mostrarle en pantalla (no un crash silencioso)
        encuesta = await apiFetch(`/encuestas/${idEncuesta}`);
        documentos = await apiFetch(`/respuestas/${idEncuesta}`);
    } catch (error) {
        mostrarError(error.message);
        return;
    }

    zona.innerHTML = `
        <a href="mis-encuestas.html" class="enlace-volver">&larr; Mis encuestas</a>
        <div class="resultados-header">
            <h1 id="texto-titulo"></h1>
            <p class="contenido-subtexto" id="texto-descripcion"></p>
            <p class="resultados-total" id="texto-total"></p>
        </div>
        <div id="zona-preguntas"></div>
    `;

    document.getElementById('texto-titulo').textContent = `Resultados — ${encuesta.titulo}`;
    document.getElementById('texto-descripcion').textContent = encuesta.descripcion || '';
    document.getElementById('texto-total').textContent =
        `${documentos.length} ${documentos.length === 1 ? 'respuesta recibida' : 'respuestas recibidas'}`;

    const zonaPreguntas = document.getElementById('zona-preguntas');

    // Encuesta publicada pero todavía sin ninguna respuesta: se
    // avisa en vez de mostrar tarjetas de preguntas vacías con
    // barras en cero y "0 respuestas" en cada una
    if (documentos.length === 0) {
        zonaPreguntas.innerHTML = '<p class="texto-vacio">Esta encuesta todavía no tiene respuestas.</p>';
        return;
    }

    encuesta.preguntas.forEach(pregunta => {
        zonaPreguntas.appendChild(crearTarjetaPregunta(pregunta, documentos));
    });
})();
