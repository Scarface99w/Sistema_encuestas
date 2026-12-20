-- Sistema de Encuestas - Crear base de datos y tablas
CREATE DATABASE encuestas_db;
GO

USE encuestas_db;
GO

-- Usuarios registrados (creadores y personas que responden)
CREATE TABLE usuarios (
    id INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    telefono VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    fecha_registro DATETIME DEFAULT GETUTCDATE()
);
GO

-- Encuestas creadas por un usuario
CREATE TABLE encuestas (
    id INT IDENTITY(1,1) PRIMARY KEY,
    titulo VARCHAR(150) NOT NULL,
    descripcion TEXT,
    id_usuario_creador INT FOREIGN KEY REFERENCES usuarios(id),
    fecha_creacion DATETIME DEFAULT GETUTCDATE(),
    fecha_edicion DATETIME DEFAULT GETUTCDATE(),
    estado VARCHAR(20) DEFAULT 'borrador' -- borrador, activa o cerrada
);
GO

-- Preguntas que pertenecen a una encuesta
CREATE TABLE preguntas (
    id INT IDENTITY(1,1) PRIMARY KEY,
    id_encuesta INT FOREIGN KEY REFERENCES encuestas(id),
    texto_pregunta TEXT NOT NULL,
    tipo_pregunta VARCHAR(30) NOT NULL, -- abierta, opcion_multiple o escala
    orden INT
);
GO

-- Opciones de respuesta, solo para preguntas de opcion multiple
CREATE TABLE opciones_pregunta (
    id INT IDENTITY(1,1) PRIMARY KEY,
    id_pregunta INT FOREIGN KEY REFERENCES preguntas(id),
    texto_opcion VARCHAR(200) NOT NULL
);
GO

-- Tokens temporales para recuperar contraseña
CREATE TABLE password_reset_tokens (
    id INT IDENTITY(1,1) PRIMARY KEY,
    id_usuario INT FOREIGN KEY REFERENCES usuarios(id),
    token VARCHAR(255) NOT NULL,
    expira_en DATETIME NOT NULL,
    usado BIT DEFAULT 0
);
GO
