// Lógica de las páginas de autenticación: login, registro, recuperar
// contraseña y resetear contraseña. Cada formulario se conecta a su
// endpoint usando apiFetch (definida en api.js), que ya manda
// credentials: 'include' para que la cookie httpOnly de sesión se
// guarde/lea correctamente.
//
// Este mismo archivo se carga en las 4 páginas; cada bloque revisa si
// el formulario que le corresponde existe en la página actual antes
// de engancharse (por eso los "if (formX)").

// Muestra un mensaje de error dentro de #mensaje-error de la página
// actual. Se reusa en los 4 formularios.
function mostrarError(mensaje) {
    const contenedor = document.getElementById('mensaje-error');
    if (!contenedor) return;
    contenedor.textContent = mensaje;
    contenedor.classList.add('visible');
}

function ocultarError() {
    const contenedor = document.getElementById('mensaje-error');
    if (!contenedor) return;
    contenedor.classList.remove('visible');
}

function mostrarExito(mensaje) {
    const contenedor = document.getElementById('mensaje-exito');
    if (!contenedor) return;
    contenedor.textContent = mensaje;
    contenedor.classList.add('visible');
}

// Envuelve el handler de submit de un formulario para:
// - evitar el submit normal del navegador (recargar la página)
// - limpiar el error anterior antes de reintentar
// - desactivar el botón mientras la petición está en curso (evita que
//   el usuario mande el formulario dos veces haciendo doble clic)
// - si la función lanza un error (de apiFetch o de una validación
//   manual como "las contraseñas no coinciden"), mostrarlo en pantalla
function manejarSubmit(boton, funcion) {
    return async (evento) => {
        evento.preventDefault();
        ocultarError();
        boton.disabled = true;
        try {
            await funcion();
        } catch (error) {
            mostrarError(error.message);
        } finally {
            boton.disabled = false;
        }
    };
}

// Si la página se abrió con ?redirect=algo (por ejemplo,
// responder.html mandó aquí a un usuario sin sesión para que se
// loguee y regrese a terminar de responder), ese destino se usa
// después de un login/registro exitoso en vez de index.html.
// También se copia ese mismo parámetro al link "¿No tienes cuenta?
// Regístrate" / "¿Ya tienes cuenta? Inicia sesión", para que cambiar
// de una página a la otra no pierda el destino guardado.
const redirigirA = new URLSearchParams(window.location.search).get('redirect');

const linkAltAuth = document.getElementById('link-alt-auth');
if (linkAltAuth && redirigirA) {
    const url = new URL(linkAltAuth.href);
    url.searchParams.set('redirect', redirigirA);
    linkAltAuth.href = url.toString();
}

// --- LOGIN --- (login.html -> POST /api/auth/login)
const formLogin = document.getElementById('form-login');
if (formLogin) {
    const boton = document.getElementById('btn-login');
    formLogin.addEventListener('submit', manejarSubmit(boton, async () => {
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;

        await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });

        // Si no lanzó error, el login fue exitoso y la cookie de
        // sesión ya quedó guardada en el navegador
        window.location.href = redirigirA || 'index.html';
    }));
}

// --- REGISTRO --- (registro.html -> POST /api/auth/registro)
const formRegistro = document.getElementById('form-registro');
if (formRegistro) {
    const boton = document.getElementById('btn-registro');
    formRegistro.addEventListener('submit', manejarSubmit(boton, async () => {
        const nombre = document.getElementById('nombre').value.trim();
        const email = document.getElementById('email').value.trim();
        const telefono = document.getElementById('telefono').value.trim();
        const password = document.getElementById('password').value;
        const confirmarPassword = document.getElementById('confirmar-password').value;

        // Validación en el cliente: el backend no recibe
        // "confirmar-password", así que este chequeo solo existe aquí
        if (password !== confirmarPassword) {
            throw new Error('Las contraseñas no coinciden');
        }

        await apiFetch('/auth/registro', {
            method: 'POST',
            body: JSON.stringify({ nombre, email, telefono, password })
        });

        // El registro también deja al usuario logueado (misma cookie
        // que login), por eso se redirige igual que ahí
        window.location.href = redirigirA || 'index.html';
    }));
}

// --- RECUPERAR CONTRASEÑA --- (recuperar-password.html -> POST /api/auth/recuperar-password)
const formRecuperar = document.getElementById('form-recuperar');
if (formRecuperar) {
    const boton = document.getElementById('btn-recuperar');
    formRecuperar.addEventListener('submit', manejarSubmit(boton, async () => {
        const email = document.getElementById('email').value.trim();

        const datos = await apiFetch('/auth/recuperar-password', {
            method: 'POST',
            body: JSON.stringify({ email })
        });

        // El backend siempre responde el mismo mensaje exista o no el
        // email en la base (para no revelar qué correos están
        // registrados), así que aquí solo se muestra tal cual llega
        formRecuperar.style.display = 'none';
        mostrarExito(datos.mensaje);
    }));
}

// --- RESETEAR CONTRASEÑA --- (reset-password.html -> POST /api/auth/reset-password)
// El token llega como query param en el link que manda el correo:
// reset-password.html?token=xxxxx
const formReset = document.getElementById('form-reset');
if (formReset) {
    const boton = document.getElementById('btn-reset');
    const token = new URLSearchParams(window.location.search).get('token');

    if (!token) {
        mostrarError('Este enlace no es válido. Solicita uno nuevo desde "Recuperar contraseña".');
        formReset.style.display = 'none';
    }

    formReset.addEventListener('submit', manejarSubmit(boton, async () => {
        const password = document.getElementById('password').value;
        const confirmarPassword = document.getElementById('confirmar-password').value;

        if (password !== confirmarPassword) {
            throw new Error('Las contraseñas no coinciden');
        }

        await apiFetch('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token, password })
        });

        formReset.style.display = 'none';
        mostrarExito('Contraseña actualizada correctamente. Ya puedes iniciar sesión.');
    }));
}
