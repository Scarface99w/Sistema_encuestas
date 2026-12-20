// Conexión a SQL Server usando el paquete "mssql".
// Este archivo se importa en cualquier controlador que necesite
// hacer una consulta a las tablas (usuarios, encuestas, preguntas, etc).

const sql = require('mssql');
require('dotenv').config();

// Configuración de la conexión, tomada de las variables de entorno (.env)
const config = {
    server: process.env.DB_SERVER,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
        trustServerCertificate: true, // necesario para conectar en local sin certificado SSL válido
        encrypt: false                 // en local no se necesita cifrado; en un servidor real conviene poner true
    }
};

// "pool" es un conjunto de conexiones reutilizables.
// En vez de abrir y cerrar una conexión nueva en cada consulta
// (que es lento), se abre un pool una sola vez al arrancar el
// servidor y se reutiliza en cada query.
let pool;

async function getPool() {
    if (pool) return pool; // si ya existe, lo regresamos directo

    pool = await sql.connect(config);
    console.log('Conectado a SQL Server');
    return pool;
}

module.exports = { getPool, sql };
