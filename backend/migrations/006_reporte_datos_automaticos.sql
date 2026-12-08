-- Ejecutar en la base de Ensayos Especiales antes de desplegar el backend nuevo.
-- Respaldar dbo.reporte_ensayo y dbo.reporte_ensayo_imagen y pausar la emisión.
-- Todos los reportes existentes son de prueba. La conversión limpia ambas tablas.
-- Los archivos de Google Drive y la secuencia IDENTITY se conservan.
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.registro_maestro', N'U') IS NULL
   OR OBJECT_ID(N'dbo.reporte_ensayo', N'U') IS NULL
   OR OBJECT_ID(N'dbo.reporte_ensayo_imagen', N'U') IS NULL
    THROW 51130, N'Selecciona la base de Ensayos Especiales con las migraciones 002 y 003 aplicadas.', 1;

IF COL_LENGTH(N'dbo.registro_maestro', N'longitud_muestra') IS NULL
   OR COL_LENGTH(N'dbo.reporte_ensayo', N'numero_informe') IS NULL
   OR COL_LENGTH(N'dbo.reporte_ensayo', N'fecha_emision') IS NULL
    THROW 51131, N'El esquema no tiene las columnas esperadas para los reportes automáticos.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @Obsoletas TABLE (nombre sysname PRIMARY KEY);
    INSERT INTO @Obsoletas (nombre) VALUES
        (N'texto_titulo'), (N'ubicacion'), (N'muestreo'), (N'ejecutor'), (N'supervisor'),
        (N'material'), (N'presentacion'), (N'muestreado'), (N'profundidad');

    DECLARE @Tabla int = OBJECT_ID(N'dbo.reporte_ensayo');
    DECLARE @Columnas nvarchar(max);
    SELECT @Columnas = STRING_AGG(CONVERT(nvarchar(max), QUOTENAME(c.name)), N', ')
    FROM sys.columns AS c
    INNER JOIN @Obsoletas AS obsoleta ON obsoleta.nombre = c.name
    WHERE c.object_id = @Tabla;

    DECLARE @ImagenesEliminadas bigint = 0;
    DECLARE @ReportesEliminados bigint = 0;
    DECLARE @EsquemaActualizado bit = 0;

    -- Las columnas antiguas distinguen la primera aplicación de una reejecución.
    IF @Columnas IS NOT NULL
    BEGIN
        DECLARE @Comandos nvarchar(max);
        SELECT @Comandos = STRING_AGG(CONVERT(nvarchar(max),
            N'ALTER TABLE dbo.reporte_ensayo DROP CONSTRAINT ' + QUOTENAME(dc.name) + N';'), NCHAR(10))
        FROM sys.default_constraints AS dc
        INNER JOIN sys.columns AS c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
        INNER JOIN @Obsoletas AS obsoleta ON obsoleta.nombre = c.name
        WHERE c.object_id = @Tabla;

        IF @Comandos IS NOT NULL
            EXEC sys.sp_executesql @Comandos;

        SET @Comandos = N'ALTER TABLE dbo.reporte_ensayo DROP COLUMN ' + @Columnas + N';';
        EXEC sys.sp_executesql @Comandos;

        -- La clave foránea requiere limpiar primero las imágenes, incluidas las pendientes sin reporte.
        DELETE FROM dbo.reporte_ensayo_imagen;
        SET @ImagenesEliminadas = ROWCOUNT_BIG();

        DELETE FROM dbo.reporte_ensayo;
        SET @ReportesEliminados = ROWCOUNT_BIG();

        SET @EsquemaActualizado = 1;
    END;

    COMMIT TRANSACTION;

    SELECT DB_NAME() AS BaseActual,
           @EsquemaActualizado AS EsquemaActualizado,
           @ReportesEliminados AS ReportesEliminados,
           @ImagenesEliminadas AS RegistrosDeImagenEliminados;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
