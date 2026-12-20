// Lógica de index.html ("Encuestas disponibles").
// Al cargar la página pasan dos cosas independientes:
// 1) se piden las encuestas activas (GET /api/encuestas) y se pintan
//    como tarjetas
// 2) se pregunta si hay sesión activa (GET /api/auth/me) para pintar
//    el header (botones de login/registro vs. avatar del usuario) y
//    mostrar u ocultar el link "Panel de creador" del sidebar

// --- TARJETAS DE ENCUESTAS ---

// Arma el HTML de una tarjeta con DOM (createElement + textContent)
// en vez de un template string con los datos metidos crudos: así el
// título/descripción de la encuesta nunca se interpreta como HTML,
// aunque llegara a traer caracteres como "<" o ">".
function crearTarjetaEncuesta(encuesta) {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta-encuesta';

    const titulo = document.createElement('h3');
    titulo.textContent = encuesta.titulo;

    const descripcion = document.createElement('p');
    descripcion.textContent = encuesta.descripcion || '';

    const pie = document.createElement('div');
    pie.className = 'tarjeta-encuesta-pie';

    const contadorPreguntas = document.createElement('span');
    contadorPreguntas.className = 'tarjeta-encuesta-preguntas';
    const n = encuesta.num_preguntas;
    contadorPreguntas.textContent = `${n} ${n === 1 ? 'pregunta' : 'preguntas'}`;

    const botonResponder = document.createElement('a');
    botonResponder.className = 'boton-primario-chico';
    botonResponder.href = `responder.html?id=${encuesta.id}`;
    botonResponder.textContent = 'Responder';

    pie.append(contadorPreguntas, botonResponder);
    tarjeta.append(titulo, descripcion, pie);
    return tarjeta;
}

// Trae las encuestas activas (GET /api/encuestas, endpoint público)
// y las pinta. Si no hay ninguna, o si falla la petición, se muestra
// un texto en vez de dejar la cuadrícula vacía sin explicación.
async function cargarEncuestas() {
    const contenedor = document.getElementById('lista-encuestas');
    try {
        const encuestas = await apiFetch('/encuestas');

        if (encuestas.length === 0) {
            contenedor.innerHTML = '<p class="texto-vacio">Todavía no hay encuestas activas. ¡Vuelve pronto!</p>';
            return;
        }

        contenedor.innerHTML = '';
        encuestas.forEach(encuesta => contenedor.appendChild(crearTarjetaEncuesta(encuesta)));
    } catch (error) {
        contenedor.innerHTML = `<p class="texto-vacio">No se pudieron cargar las encuestas: ${error.message}</p>`;
    }
}

// --- HEADER SEGÚN SESIÓN ---

// Saca las iniciales del nombre completo (máx. 2 letras) para el
// círculo del avatar, ej. "María González" -> "MG"
function obtenerIniciales(nombre) {
    return nombre
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(palabra => palabra[0].toUpperCase())
        .join('');
}

// Pinta los botones "Iniciar sesión" / "Registrarse" en el header
// cuando NO hay sesión activa
function pintarSinSesion() {
    const zona = document.getElementById('zona-sesion');
    zona.innerHTML = `
        <a href="login.html" class="boton-secundario">Iniciar sesión</a>
        <a href="registro.html" class="boton-primario-chico">Registrarse</a>
    `;
}

// Pinta el avatar con menú desplegable cuando SÍ hay sesión activa.
// El menú trae nombre + email del usuario y "Cerrar sesión" (sin
// "Mi cuenta", como define la sección 6 del PLAN.md). "Cerrar sesión"
// llama a POST /api/auth/logout y recarga la página para que el
// header y el sidebar se vuelvan a pintar como "sin sesión".
function pintarConSesion(usuario) {
    const zona = document.getElementById('zona-sesion');
    zona.innerHTML = `
        <div class="avatar-menu">
            <button type="button" class="avatar-circulo" id="btn-avatar">${obtenerIniciales(usuario.nombre)}</button>
            <div class="avatar-dropdown" id="avatar-dropdown">
                <div class="avatar-dropdown-info">
                    <div class="avatar-dropdown-nombre"></div>
                    <div class="avatar-dropdown-email"></div>
                </div>
                <button type="button" class="avatar-dropdown-item" id="btn-logout">Cerrar sesión</button>
            </div>
        </div>
    `;

    // Nombre/email se asignan con textContent (no arriba en el
    // template) por la misma razón que las tarjetas: no confiar datos
    // del usuario directo a innerHTML
    zona.querySelector('.avatar-dropdown-nombre').textContent = usuario.nombre;
    zona.querySelector('.avatar-dropdown-email').textContent = usuario.email;

    const botonAvatar = document.getElementById('btn-avatar');
    const dropdown = document.getElementById('avatar-dropdown');

    botonAvatar.addEventListener('click', (evento) => {
        evento.stopPropagation(); // si no, el listener del document (abajo) lo cerraría al toque
        dropdown.classList.toggle('visible');
    });

    // Cierra el menú al hacer clic en cualquier otro lado de la página
    document.addEventListener('click', () => dropdown.classList.remove('visible'));

    document.getElementById('btn-logout').addEventListener('click', async () => {
        await apiFetch('/auth/logout', { method: 'POST' });
        window.location.reload();
    });
}

// Muestra u oculta la sección "Panel de creador" del sidebar según
// haya sesión: sin sesión no tiene sentido poder entrar ahí, porque
// el endpoint que usa esa página (GET /api/encuestas/mias) es
// protegido y respondería 401.
function mostrarPanelCreador(mostrar) {
    const seccion = document.getElementById('seccion-mis-encuestas');
    if (seccion) seccion.style.display = mostrar ? '' : 'none';
}

// GET /api/auth/me: si responde 200 hay sesión activa (pinta el
// avatar y habilita "Panel de creador"); si responde 401, apiFetch
// lanza un error y se pinta el estado "sin sesión".
async function cargarSesion() {
    try {
        const datos = await apiFetch('/auth/me');
        pintarConSesion(datos.usuario);
        mostrarPanelCreador(true);
    } catch (error) {
        pintarSinSesion();
        mostrarPanelCreador(false);
    }
}

cargarEncuestas();
cargarSesion();
