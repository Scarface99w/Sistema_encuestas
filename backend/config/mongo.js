// Conexión a MongoDB usando el driver oficial "mongodb".
// Este archivo se importa donde se necesite leer/guardar
// documentos en la colección "respuestas".

const { MongoClient } = require('mongodb');
require('dotenv').config();

const uri = process.env.MONGO_URI;
const client = new MongoClient(uri);

let db;

async function getDb() {
    if (db) return db; // si ya está conectado, lo reutilizamos

    await client.connect();
    db = client.db(process.env.MONGO_DB_NAME);
    console.log('Conectado a MongoDB');

    // Índice único: un mismo usuario no puede tener más de un documento
    // de respuestas para la misma encuesta. respuestasController.js ya
    // revisa esto con un findOne antes de insertar, pero ese chequeo por
    // sí solo no es atómico (dos peticiones casi simultáneas del mismo
    // usuario podrían pasar el findOne antes de que cualquiera de las
    // dos haya insertado su documento). El índice único hace que Mongo
    // mismo rechace el segundo insert aunque eso pase — createIndex no
    // hace nada si el índice ya existe, así que es seguro llamarlo en
    // cada arranque del servidor.
    await db.collection('respuestas').createIndex(
        { id_encuesta: 1, id_usuario: 1 },
        { unique: true }
    );

    return db;
}

module.exports = { getDb };
