// Funciones fetch reutilizables para hablar con el backend.
// Centralizadas aquí para no repetir la URL base ni las opciones de
// fetch en cada página.

// Ruta relativa: como el backend sirve este frontend como estáticos
// desde el mismo servidor (ver app.js), frontend y API quedan en el
// mismo origen (http://localhost:3000) y no hace falta escribir el
// host completo.
const API_BASE = '/api';

// Wrapper sobre fetch que:
// 1) siempre manda credentials: 'include', para que el navegador
//    guarde y reenvíe la cookie httpOnly del JWT de sesión (sin esto,
//    el navegador no manda la cookie y el backend no reconoce la sesión)
// 2) manda el body como JSON con el header correcto
// 3) si el backend responde con error, lanza un Error con el mensaje
//    que mandó el backend, para que cada página lo muestre tal cual
async function apiFetch(ruta, opciones = {}) {
    const respuesta = await fetch(`${API_BASE}${ruta}`, {
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        ...opciones
    });

    // Algunas respuestas (204, o si el servidor no está levantado y
    // el navegador da su propio error) no traen JSON válido
    const datos = await respuesta.json().catch(() => ({}));

    if (!respuesta.ok) {
        throw new Error(datos.error || 'Ocurrió un error inesperado. Intenta de nuevo.');
    }

    return datos;
}
