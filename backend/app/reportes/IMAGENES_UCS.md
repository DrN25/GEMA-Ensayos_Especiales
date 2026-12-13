# Fotografías de Reportes

En la ejecución local, Reportes conserva las fotografías optimizadas en
`backend/datos/reportes/fotografias/`. La carpeta se crea con el primer guardado
y contiene una subcarpeta por tipo de ensayo. Está excluida de Git y del contexto
de Docker. Los archivos se consultan mediante la API de Reportes con los controles
de acceso existentes.

## Configuración y comprobación

- La ejecución directa habilita las fotografías por defecto. El valor explícito
  es `REPORT_PHOTO_STORAGE=local` en el entorno del backend.
- El despliegue de `docker-compose.yml` fija `REPORT_PHOTO_STORAGE=disabled`. El
  formulario omite el registro fotográfico y sigue permitiendo emitir, consultar
  y descargar reportes sin fotos. La API también rechaza las cargas y las
  referencias a fotos en ese modo.
- Seleccione un par Antes y Después con la misma orientación, genere la vista
  previa y confirme que aún no haya archivos nuevos. Tras guardar, compruebe los
  JPEG en la subcarpeta del tipo y descargue el PDF desde el historial tras
  reiniciar el backend. Use una copia local de SQL Server para las pruebas.

Las imágenes mantienen el límite de JPEG de 1 MiB y 2560 px por lado. SQL Server
conserva el proveedor `local`, la subcarpeta, el nombre, las dimensiones, el
tamaño y el SHA-256. El PDF se genera en el navegador. Para respaldar o mover una
instalación, conserve la base SQL y el árbol de fotografías del mismo momento.

## Historial de pruebas anterior

Los reportes de prueba con fotografías del almacenamiento anterior pueden
seguir listados en el historial. Sus fotografías requieren el almacenamiento
con el que fueron emitidos. Los reportes nuevos del despliegue pueden guardarse
y descargarse sin fotografías. Esta actualización no modifica la base ni sus
registros existentes.

Para revisar cargas locales sin reporte asociado, ejecute
`python -m app.reportes.cleanup_images` desde `backend`. En simulación enumera
las cargas de más de 24 horas. Revise los candidatos antes de usar `--apply`.
