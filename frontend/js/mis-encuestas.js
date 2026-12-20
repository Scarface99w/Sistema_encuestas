// Lógica de mis-encuestas.html ("Panel de creador").
// Página protegida: solo tiene sentido si hay sesión, porque
// GET /api/encuestas/mias es un endpoint protegido (requiere el JWT
// de la cookie). Por eso lo primero que hace este script es confirmar
// la sesión antes de pedir nada más.

// --- TIEMPO RELATIVO ---

// Convierte una fecha ISO en un texto tipo "hace 3 horas" / "hace 2
// días" para "Editada hace X" de cada tarjeta, en vez de mostrar la
// fecha cruda.
function tiempoRelativo(fechaIso) {
    const segundos = Math.floor((Date.now() - new Date(fechaIso).getTime()) / 1000);

    if (segundos < 60) return 'hace un momento';

    const minutos = Math.floor(segundos / 60);
    if (minutos < 60) return `hace ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;

    const horas = Math.floor(minutos / 60);
    if (horas < 24) return `hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`;

    const dias = Math.floor(horas / 24);
    if (dias < 30) return `hace ${dias} ${dias === 1 ? 'día' : 'días'}`;

    const meses = Math.floor(dias / 30);
    if (meses < 12) return `hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;

    const anios = Math.floor(meses / 12);
    return `hace ${anios} ${anios === 1 ? 'año' : 'años'}`;
}

// --- BADGE DE ESTADO ---

// Mapea el estado de la encuesta (que viene tal cual de la columna
// "estado" en SQL Server) al texto y la clase CSS del badge.
const BADGES_ESTADO = {
    activa: { texto: 'Activa', clase: 'badge-activa' },
    borrador: { texto: 'Borrador', clase: 'badge-borrador' },
    cerrada: { texto: 'Cerrada', clase: 'badge-cerrada' }
};

// --- CAMBIAR DE ESTADO (publicar / cerrar) ---

// Llama al endpoint que corresponda según el estado actual de la
// encuesta (PUT .../publicar para pasar de 'borrador' a 'activa', PUT
// .../cerrar para pasar de 'activa' a 'cerrada' — no hay botón para
// 'cerrada' porque el PLAN.md no define una forma de reabrirla) y,
// si sale bien, recarga toda la lista para que la tarjeta se
// repinte con su nuevo badge/estado.
async function cambiarEstado(idEncuesta, ruta) {
    const errorEl = document.getElementById('error-accion');
    errorEl.classList.remove('visible');
    try {
        await apiFetch(`/encuestas/${idEncuesta}/${ruta}`, { method: 'PUT' });
        await cargarMisEncuestas();
    } catch (error) {
        errorEl.textContent = error.message;
        errorEl.classList.add('visible');
    }
}

// --- TARJETAS ---

// Arma la tarjeta de una encuesta con DOM (createElement + textContent)
// en vez de innerHTML con los datos metidos crudos, misma razón que en
// las tarjetas de index.html: el título es texto que escribió el
// usuario y no debe interpretarse nunca como HTML.
function crearTarjetaMia(encuesta) {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta-mia';

    const header = document.createElement('div');
    header.className = 'tarjeta-mia-header';

    const titulo = document.createElement('h3');
    titulo.textContent = encuesta.titulo;

    const badgeInfo = BADGES_ESTADO[encuesta.estado] || BADGES_ESTADO.borrador;
    const badge = document.createElement('span');
    badge.className = `badge-estado ${badgeInfo.clase}`;
    badge.textContent = badgeInfo.texto;

    header.append(titulo, badge);

    const meta = document.createElement('p');
    meta.className = 'tarjeta-mia-meta';
    const n = encuesta.num_respuestas;
    meta.textContent = `${n} ${n === 1 ? 'respuesta' : 'respuestas'} · Editada ${tiempoRelativo(encuesta.fecha_edicion)}`;

    const pie = document.createElement('div');
    pie.className = 'tarjeta-mia-pie';

    // Botón de cambio de estado: cambia según a dónde puede avanzar la
    // encuesta (borrador -> activa, activa -> cerrada, cerrada -> activa
    // de nuevo). Se arma como <button> (no <a>) porque no navega a otra
    // página, dispara una petición PUT y luego recarga la lista.
    // "Publicar" y "Reactivar" pegan al mismo endpoint (PUT .../publicar
    // deja la encuesta en 'activa' sin importar de qué estado viene),
    // solo cambia el texto del botón para que tenga sentido en cada caso.
    const botonEstado = document.createElement('button');
    botonEstado.type = 'button';
    botonEstado.className = 'boton-secundario';
    if (encuesta.estado === 'borrador') {
        botonEstado.textContent = 'Publicar';
        botonEstado.addEventListener('click', () => cambiarEstado(encuesta.id, 'publicar'));
        pie.appendChild(botonEstado);
    } else if (encuesta.estado === 'activa') {
        botonEstado.textContent = 'Cerrar';
        botonEstado.addEventListener('click', () => cambiarEstado(encuesta.id, 'cerrar'));
        pie.appendChild(botonEstado);
    } else {
        botonEstado.textContent = 'Reactivar';
        botonEstado.addEventListener('click', () => cambiarEstado(encuesta.id, 'publicar'));
        pie.appendChild(botonEstado);
    }

    const botonEditar = document.createElement('a');
    botonEditar.className = 'boton-secundario';
    botonEditar.href = `crear-encuesta.html?id=${encuesta.id}`;
    botonEditar.textContent = 'Editar';

    const botonResultados = document.createElement('a');
    botonResultados.className = 'boton-primario-chico';
    botonResultados.href = `resultados.html?id=${encuesta.id}`;
    botonResultados.textContent = 'Ver resultados';

    pie.append(botonEditar, botonResultados);
    tarjeta.append(header, meta, pie);
    return tarjeta;
}

// Estado vacío: se muestra en vez de la grilla en blanco cuando el
// usuario todavía no ha creado ninguna encuesta.
function crearEstadoVacio() {
    const contenedor = document.createElement('div');
    contenedor.className = 'estado-vacio';

    const texto = document.createElement('p');
    texto.textContent = 'Aún no has creado ninguna encuesta.';

    const boton = document.createElement('a');
    boton.className = 'boton-primario-chico';
    boton.href = 'crear-encuesta.html';
    boton.textContent = '+ Nueva encuesta';

    contenedor.append(texto, boton);
    return contenedor;
}

// Trae TODAS las encuestas del usuario (GET /api/encuestas/mias, ya
// incluye num_respuestas calculado en el backend) y las pinta. Aparte
// de usarse al cargar la página, cambiarEstado() la vuelve a llamar
// después de publicar/cerrar una encuesta para que su tarjeta se
// repinte con el badge y los botones que le correspondan al nuevo estado.
async function cargarMisEncuestas() {
    const contenedor = document.getElementById('lista-mis-encuestas');
    try {
        const encuestas = await apiFetch('/encuestas/mias');

        contenedor.innerHTML = '';
        if (encuestas.length === 0) {
            contenedor.appendChild(crearEstadoVacio());
            return;
        }

        encuestas.forEach(encuesta => contenedor.appendChild(crearTarjetaMia(encuesta)));
    } catch (error) {
        contenedor.innerHTML = `<p class="texto-vacio">No se pudieron cargar tus encuestas: ${error.message}</p>`;
    }
}

// --- ARRANQUE ---
// confirma que haya sesión activa (si no, redirige a login.html
// guardando esta URL para volver aquí después del login) y, si la
// hay, carga la lista
(async function iniciar() {
    try {
        await apiFetch('/auth/me');
    } catch (error) {
        const aqui = window.location.pathname + window.location.search;
        window.location.href = `login.html?redirect=${encodeURIComponent(aqui)}`;
        return;
    }

    await cargarMisEncuestas();
})();
