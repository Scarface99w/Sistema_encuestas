// Menú hamburguesa para pantallas angostas (< 768px, ver el @media en
// css/style.css). Se importa igual en las 5 páginas que tienen
// <aside class="sidebar"> (index, mis-encuestas, crear-encuesta,
// responder, resultados) para no repetir esta lógica 5 veces — es
// puro DOM/UI, no depende de sesión ni de ninguna llamada a la API,
// así que no importa en qué orden se cargue respecto a api.js o al
// script propio de cada página.
//
// Las páginas de auth (login/registro/recuperar-password) no tienen
// .sidebar en su HTML (son una tarjeta centrada aparte), así que ahí
// este script simplemente no encuentra nada que hacer y no pasa nada.
(function () {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;

    // Botón hamburguesa (☰): se inyecta directo en <body>, no dentro
    // del sidebar, porque tiene que seguir visible incluso con el
    // panel cerrado. Su apariencia (y que solo se vea debajo de
    // 768px) la controla la clase .boton-hamburguesa en style.css.
    const botonAbrir = document.createElement('button');
    botonAbrir.type = 'button';
    botonAbrir.className = 'boton-hamburguesa';
    botonAbrir.setAttribute('aria-label', 'Abrir menú');
    botonAbrir.textContent = '☰';

    // Fondo oscuro detrás del panel: además de dar contraste, un clic
    // ahí (fuera del panel) también cierra el menú.
    const fondo = document.createElement('div');
    fondo.className = 'sidebar-fondo';

    // Botón ✕ para cerrar, se agrega arriba del sidebar mismo (no
    // en <body>) porque solo tiene sentido mientras el panel está
    // abierto y visible.
    const botonCerrar = document.createElement('button');
    botonCerrar.type = 'button';
    botonCerrar.className = 'sidebar-cerrar';
    botonCerrar.setAttribute('aria-label', 'Cerrar menú');
    botonCerrar.textContent = '✕';
    sidebar.prepend(botonCerrar);

    document.body.append(botonAbrir, fondo);

    function abrirMenu() {
        sidebar.classList.add('sidebar-abierto');
        fondo.classList.add('visible');
    }

    function cerrarMenu() {
        sidebar.classList.remove('sidebar-abierto');
        fondo.classList.remove('visible');
    }

    botonAbrir.addEventListener('click', abrirMenu);
    botonCerrar.addEventListener('click', cerrarMenu);
    fondo.addEventListener('click', cerrarMenu);

    // Tecla Escape también cierra, además del clic afuera y el botón ✕
    document.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape') cerrarMenu();
    });
})();
