# Sistema de Encuestas — Plan técnico

Proyecto universitario que combina base de datos relacional (SQL Server) y no relacional (MongoDB) en un mismo sistema.

## Stack

- **Backend:** Node.js + Express
- **Base relacional:** SQL Server (driver `mssql`)
- **Base no relacional:** MongoDB (driver `mongodb`)
- **Frontend:** HTML + CSS + JavaScript vanilla
- **Auth:** JWT guardado en cookie `httpOnly` (más seguro que localStorage para un servidor con acceso público) + `bcrypt` para hash de contraseñas
- **Emails:** Resend, para el correo de recuperación de contraseña

**Dependencias principales:** `express`, `mssql`, `mongodb`, `bcrypt`, `jsonwebtoken`, `cookie-parser`, `resend`

## Por qué cada base de datos

| Dato | Motor | Razón |
|---|---|---|
| Usuarios, encuestas, preguntas | SQL Server | Relaciones fijas (usuario → encuesta → pregunta), integridad referencial con FKs |
| Respuestas de los usuarios | MongoDB | Cada encuesta tiene distinto número/tipo de preguntas → las respuestas no tienen forma fija |

---

## 1. Estructura de carpetas

```
encuestas-app/
├── backend/
│   ├── config/
│   │   ├── sqlserver.js       # conexión a SQL Server
│   │   └── mongo.js           # conexión a MongoDB
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── encuestasController.js
│   │   ├── preguntasController.js
│   │   └── respuestasController.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── encuestasRoutes.js
│   │   └── respuestasRoutes.js
│   ├── middleware/
│   │   └── auth.js            # lee el JWT desde la cookie httpOnly, protege rutas privadas
│   ├── db/
│   │   └── schema.sql         # script de creación de tablas
│   ├── app.js
│   └── package.json
├── frontend/
│   ├── index.html               # explorar encuestas (público) — "Encuestas disponibles"
│   ├── responder.html           # responder una encuesta (con barra de progreso)
│   ├── mis-encuestas.html       # panel del creador — "Mis encuestas"
│   ├── crear-encuesta.html      # editor de encuesta (crear y editar usan la misma vista)
│   ├── resultados.html          # resultados de una encuesta
│   ├── login.html
│   ├── registro.html
│   ├── recuperar-password.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── api.js               # funciones fetch reutilizables
│       ├── auth.js               # login, registro, recuperar password
│       ├── explorar.js
│       ├── responder.js
│       ├── mis-encuestas.js
│       ├── editor.js             # crear y editar encuesta
│       └── resultados.js
└── PLAN.md
```

---

## 2. SQL Server — esquema

```sql
CREATE TABLE usuarios (
    id INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    telefono VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    fecha_registro DATETIME DEFAULT GETUTCDATE()
);

CREATE TABLE encuestas (
    id INT IDENTITY(1,1) PRIMARY KEY,
    titulo VARCHAR(150) NOT NULL,
    descripcion TEXT,
    id_usuario_creador INT FOREIGN KEY REFERENCES usuarios(id),
    fecha_creacion DATETIME DEFAULT GETUTCDATE(),
    fecha_edicion DATETIME DEFAULT GETUTCDATE(),
    estado VARCHAR(20) DEFAULT 'borrador' -- 'borrador' | 'activa' | 'cerrada'
);

CREATE TABLE preguntas (
    id INT IDENTITY(1,1) PRIMARY KEY,
    id_encuesta INT FOREIGN KEY REFERENCES encuestas(id),
    texto_pregunta TEXT NOT NULL,
    tipo_pregunta VARCHAR(30) NOT NULL, -- 'abierta' | 'opcion_multiple' | 'escala'
    orden INT
);

CREATE TABLE opciones_pregunta (
    id INT IDENTITY(1,1) PRIMARY KEY,
    id_pregunta INT FOREIGN KEY REFERENCES preguntas(id),
    texto_opcion VARCHAR(200) NOT NULL
);

CREATE TABLE password_reset_tokens (
    id INT IDENTITY(1,1) PRIMARY KEY,
    id_usuario INT FOREIGN KEY REFERENCES usuarios(id),
    token VARCHAR(255) NOT NULL,
    expira_en DATETIME NOT NULL,
    usado BIT DEFAULT 0
);
```

> Nota: agregué `opciones_pregunta` porque las preguntas de opción múltiple necesitan guardar sus opciones — esto también es SQL porque cada opción pertenece siempre a una sola pregunta (relación fija).
>
> Solo 3 tipos de pregunta: una pregunta "sí/no" se crea igual que una de opción múltiple, solo con 2 opciones ("Sí" y "No") — no necesita un tipo aparte en la base de datos.

---

## 3. MongoDB — colección `respuestas`

```json
{
  "_id": ObjectId,
  "id_encuesta": 5,
  "id_usuario": 12,
  "fecha_respuesta": "2026-08-01T10:00:00Z",
  "respuestas": [
    { "id_pregunta": 1, "valor": "Muy probable" },
    { "id_pregunta": 2, "valor": "Me gustaría que el soporte respondiera más rápido" }
  ]
}
```

No requiere creación previa — se genera con el primer `insertOne`.

---

## 4. Endpoints

### Auth
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/auth/registro` | Crea usuario en SQL Server |
| POST | `/api/auth/login` | Valida credenciales, genera JWT y lo manda en cookie `httpOnly` |
| POST | `/api/auth/logout` | Limpia la cookie de sesión |
| POST | `/api/auth/recuperar-password` | Genera token de recuperación (expira en ~1h) y envía el enlace por correo con **Resend** |
| POST | `/api/auth/reset-password` | Recibe el token + nueva contraseña, valida que no haya expirado, actualiza el hash |
| GET | `/api/auth/me` | Devuelve los datos del usuario logueado (para pintar el header) o 401 si no hay sesión |

### Encuestas (SQL Server)
| Método | Ruta | Descripción | Protegida |
|---|---|---|---|
| GET | `/api/encuestas` | Lista encuestas con `estado = 'activa'` (vista pública "Encuestas disponibles") | No |
| GET | `/api/encuestas/:id` | Detalle de una encuesta + sus preguntas + opciones | No |
| POST | `/api/encuestas` | Crea encuesta en estado `borrador` con preguntas y opciones | Sí |
| GET | `/api/encuestas/mias` | Lista TODAS las encuestas del usuario logueado (sin importar estado) | Sí |
| PUT | `/api/encuestas/:id` | Edita encuesta (solo si `id_usuario_creador` = usuario actual) | Sí |
| PUT | `/api/encuestas/:id/publicar` | Cambia `estado` de `borrador` a `activa` | Sí |
| PUT | `/api/encuestas/:id/cerrar` | Cambia `estado` a `cerrada` | Sí |
| DELETE | `/api/encuestas/:id` | Elimina encuesta (mismo chequeo) | Sí |

### Respuestas (MongoDB)
| Método | Ruta | Descripción | Protegida |
|---|---|---|---|
| POST | `/api/respuestas` | Guarda las respuestas de un usuario a una encuesta | Sí (usuario logueado) |
| GET | `/api/respuestas/:id_encuesta` | Trae todas las respuestas de una encuesta (para resultados) | Sí, solo si es el creador |

---

## 5. Regla de negocio clave: control de acceso

En cada endpoint de edición/resultados hay que verificar server-side que:

```js
if (encuesta.id_usuario_creador !== req.usuario.id) {
    return res.status(403).json({ error: "No tienes permiso" });
}
```

Esto aplica en: editar encuesta, eliminar encuesta, ver "mis encuestas", ver resultados. Sin este chequeo, cualquier usuario logueado podría editar o ver resultados de encuestas ajenas solo cambiando el `id` en la URL.

---

## 6. Header dinámico según sesión

En `index.html` (y el resto de páginas), el header debe verificar si hay sesión activa (llamando a algo como `GET /api/auth/me` con la cookie) y renderizar:

- **Sin sesión:** botones "Iniciar sesión" y "Registrarse"
- **Con sesión:** avatar circular con iniciales del usuario → al hacer clic, menú con nombre + email del usuario y la opción "Cerrar sesión" (sin "Mi cuenta")

---

## 8. Comentarios en el código

Como vas a tener que explicarle al ingeniero para qué sirve cada cosa, todo el código se comenta con ese fin — no como documentación formal, sino como apuntes que te sirvan a ti para repasar antes de la sustentación:

- **Backend (controllers/routes/middleware):** comentario arriba de cada función explicando qué hace y por qué, y comentarios en las líneas que no sean obvias (ej. por qué se valida algo, por qué se usa una transacción, por qué ese query específico)
- **Conexión a las bases de datos (`config/sqlserver.js`, `config/mongo.js`):** comentado el porqué de cada opción de configuración
- **Frontend JS (`frontend/js/*.js`):** comentado qué hace cada función y qué endpoint consume
- **Schema SQL (`schema.sql`):** comentario arriba de cada tabla explicando su propósito y sus relaciones
- **Consultas a MongoDB:** comentario explicando por qué ese dato va en Mongo y no en SQL (para tener lista la justificación oral)

La estructura de carpetas ya queda separada por capas (sección 1): `backend/` (Node/Express + conexión a ambas bases), `frontend/` (HTML) y dentro de `frontend/js/` (la lógica que conecta con la API) — así cuando el ingeniero pregunte "¿dónde está la parte de X?" es fácil ubicarlo.

---
