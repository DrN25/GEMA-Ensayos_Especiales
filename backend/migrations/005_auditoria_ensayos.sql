-- Ejecutar en SSMS en la base de Ensayos Especiales seleccionada.
-- Crea únicamente las tablas propias del módulo Revisión de Ensayos.
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.registro_maestro', N'U') IS NULL
BEGIN
    THROW 51000, N'Seleccione la base de Ensayos Especiales que contiene dbo.registro_maestro.', 1;
END;

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.auditoria_ensayos_ejecucion', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.auditoria_ensayos_ejecucion (
        id varchar(36) NOT NULL PRIMARY KEY,
        lugar varchar(12) NOT NULL UNIQUE CHECK (lugar IN ('actual', 'proceso')),
        estado varchar(12) NOT NULL CHECK (estado IN ('ejecutando', 'completo', 'fallido')),
        version varchar(32) NOT NULL,
        inicio datetime2 NOT NULL,
        fin datetime2 NULL,
        vence datetime2 NOT NULL,
        resumen nvarchar(max) NULL
    );
END;

IF OBJECT_ID(N'dbo.auditoria_ensayos_detalle', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.auditoria_ensayos_detalle (
        id int IDENTITY(1, 1) NOT NULL PRIMARY KEY,
        ejecucion_id varchar(36) NOT NULL REFERENCES dbo.auditoria_ensayos_ejecucion(id) ON DELETE CASCADE,
        control varchar(12) NOT NULL,
        estado nvarchar(16) NOT NULL CHECK (estado IN (N'Revisar', N'Pendiente', N'Referencia')),
        codigo nvarchar(150) NOT NULL,
        sondaje nvarchar(100) NOT NULL,
        anio int NULL,
        laboratorio nvarchar(100) NOT NULL,
        tipo varchar(8) NOT NULL,
        evidencia nvarchar(max) NOT NULL
    );
    CREATE INDEX IX_auditoria_ensayos_detalle_control
        ON dbo.auditoria_ensayos_detalle (ejecucion_id, control, estado, id);
END;

COMMIT TRANSACTION;
