-- Corrección de una sola vez: GETDATE() (hora local del servidor)
-- estaba guardado en columnas DATETIME que la API siempre serializa
-- e interpreta como si fueran UTC. Este script:
--   1) Reemplaza los DEFAULT de las columnas de fecha por GETUTCDATE(),
--      para que las filas nuevas ya se guarden en UTC real.
--   2) Corrige las filas que ya existen, sumándoles el desfase actual
--      entre hora local y UTC (para que representen el mismo instante
--      real, pero con el valor correcto para ser leído como UTC).
USE encuestas_db;
GO

-- --- usuarios.fecha_registro ---
DECLARE @constraint_name NVARCHAR(200);
SELECT @constraint_name = dc.name
FROM sys.default_constraints dc
JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
WHERE dc.parent_object_id = OBJECT_ID('usuarios') AND c.name = 'fecha_registro';

IF @constraint_name IS NOT NULL
    EXEC('ALTER TABLE usuarios DROP CONSTRAINT ' + @constraint_name);

ALTER TABLE usuarios ADD CONSTRAINT DF_usuarios_fecha_registro DEFAULT GETUTCDATE() FOR fecha_registro;
GO

-- --- encuestas.fecha_creacion ---
DECLARE @constraint_name NVARCHAR(200);
SELECT @constraint_name = dc.name
FROM sys.default_constraints dc
JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
WHERE dc.parent_object_id = OBJECT_ID('encuestas') AND c.name = 'fecha_creacion';

IF @constraint_name IS NOT NULL
    EXEC('ALTER TABLE encuestas DROP CONSTRAINT ' + @constraint_name);

ALTER TABLE encuestas ADD CONSTRAINT DF_encuestas_fecha_creacion DEFAULT GETUTCDATE() FOR fecha_creacion;
GO

-- --- encuestas.fecha_edicion ---
DECLARE @constraint_name NVARCHAR(200);
SELECT @constraint_name = dc.name
FROM sys.default_constraints dc
JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
WHERE dc.parent_object_id = OBJECT_ID('encuestas') AND c.name = 'fecha_edicion';

IF @constraint_name IS NOT NULL
    EXEC('ALTER TABLE encuestas DROP CONSTRAINT ' + @constraint_name);

ALTER TABLE encuestas ADD CONSTRAINT DF_encuestas_fecha_edicion DEFAULT GETUTCDATE() FOR fecha_edicion;
GO

-- --- Corrección de las filas ya existentes ---
-- El desfase se calcula en el momento de correr el script (no un
-- número fijo), por si el servidor no está exactamente a 6 horas de UTC.
DECLARE @offset_segundos INT = DATEDIFF(SECOND, GETDATE(), GETUTCDATE());

UPDATE usuarios
SET fecha_registro = DATEADD(SECOND, @offset_segundos, fecha_registro);

UPDATE encuestas
SET fecha_creacion = DATEADD(SECOND, @offset_segundos, fecha_creacion),
    fecha_edicion = DATEADD(SECOND, @offset_segundos, fecha_edicion);
GO
