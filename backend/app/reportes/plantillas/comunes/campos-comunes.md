# Origen de los campos comunes

La plantilla común conserva los motivos gráficos del encabezado y deja vacía su parte central. La franja de tipo de ensayo y las secciones de datos aparecen en la primera hoja. El formulario de Reportes y el diálogo de Verificar Ensayo muestran los mismos datos de solo lectura.

## Datos de Registro

| Campo | Origen |
| --- | --- |
| Laboratorio Ejecutor | `dbo.registro_maestro.laboratorio` |
| Proyecto | `dbo.registro_maestro.proyecto`. Se muestran Ferro para FRBB y Chalco para CHABB. |
| Campaña de perforación | `dbo.registro_maestro.campana` |
| Fecha de Reporte | El backend asigna la fecha local de Lima al guardar. |
| Código de Reporte | El backend forma `EE-000123` a partir de `id_reporte` al emitir. La vista previa indica que se asigna al guardar. |

## Datos de la Muestra

| Columna | Campos y origen en `dbo.registro_maestro` |
| --- | --- |
| Izquierda | Código (`codigo_muestra`, con la consolidación de etapas triaxiales), Sondaje (`sondaje`), Observaciones (`observacion`) y Fecha de Ejecución del Ensayo (`mes` y `anio`). |
| Central | Coordenadas (`este`, `norte` y `elevacion`, una por línea) y Sector (`sectores`). |
| Derecha | Litología (`lito1` / `lito2` / `lito3`), Profundidad (`desde` y `hasta`) y Longitud de muestra (`longitud_muestra`). |

Las coordenadas y profundidades se muestran con dos decimales. La longitud registrada también se presenta con dos decimales. Los niveles litológicos disponibles conservan su orden y se separan con « / ». La fecha del ensayo muestra el mes y el año disponibles. Los campos faltantes se indican con «—».

En los ensayos triaxiales con etapas identificadas por una letra final en el código TX o TRX, el informe muestra el código base y conserva una fila de resultados por registro. La profundidad abarca el menor `desde` y el mayor `hasta` disponibles. Si las etapas tienen distintas longitudes registradas, se presenta el rango entre la menor y la mayor.

## Firmas y fotografías

Las firmas de los cinco formatos tienen los textos fijos «Ejecutor del Ensayo» y «Supervisor de Laboratorio». Se conservan los recuadros opcionales de las fotos Antes/Después y la carga a Drive al guardar.

## Persistencia

`dbo.reporte_ensayo` conserva las columnas físicas `numero_informe` y `fecha_emision` para los valores automáticos. `datos_emitidos` conserva una instantánea del contexto, las filas de resultados y las referencias de fotos. El historial usa esa instantánea y permite buscar por código de reporte o de muestra. La primera aplicación de `006_reporte_datos_automaticos.sql` retira las columnas de captura manual y vacía las tablas de reportes e imágenes de prueba en SQL.
