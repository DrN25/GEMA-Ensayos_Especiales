"""Private local storage for optimized report photographs."""
import hashlib
import os
import re
from contextlib import suppress
from pathlib import Path
from shutil import copyfileobj
from tempfile import NamedTemporaryFile

from fastapi import HTTPException

MAX_IMAGE_BYTES = 1024 * 1024
MAX_IMAGE_SIDE = 2560
BLOCK_SIZE = 64 * 1024
LOCAL_PHOTO_ROOT = Path(__file__).resolve().parents[2] / 'datos' / 'reportes' / 'fotografias'
PHOTO_FOLDERS = {
    'ucs': 'UCS',
    'constantes-elasticas': 'Constantes elásticas',
    'compresion-triaxial': 'Compresión triaxial',
    'corte-directo': 'Corte directo',
    'traccion-indirecta': 'Tracción indirecta',
}


def jpeg_dimensions(data):
    if not data.startswith(b'\xff\xd8'):
        raise HTTPException(422, 'La fotografía optimizada debe ser JPEG.')
    pos = 2
    while pos + 4 <= len(data):
        if data[pos] != 255:
            break
        while pos < len(data) and data[pos] == 255:
            pos += 1
        if pos >= len(data):
            break
        marker = data[pos]
        pos += 1
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            continue
        length = int.from_bytes(data[pos:pos+2], 'big')
        if length < 2 or pos + length > len(data):
            break
        if marker in (0xC0, 0xC1, 0xC2):
            height = int.from_bytes(data[pos+3:pos+5], 'big')
            width = int.from_bytes(data[pos+5:pos+7], 'big')
            if length >= 8 and 0 < width <= MAX_IMAGE_SIDE and 0 < height <= MAX_IMAGE_SIDE:
                return width, height
            raise HTTPException(422, f'La fotografía supera las dimensiones admitidas ({MAX_IMAGE_SIDE} píxeles).')
        if marker in (0xDA, 0xD9):
            break
        pos += length
    raise HTTPException(422, 'La cabecera JPEG no es válida o es demasiado grande.')


def inspect_jpeg(stream):
    """Validate encoded bytes with a 64 KiB header, never decoding an image."""
    stream.seek(0)
    size, prefix, ending = 0, b'', b''
    digest = hashlib.sha256()
    while block := stream.read(BLOCK_SIZE):
        size += len(block)
        if size > MAX_IMAGE_BYTES:
            raise HTTPException(413, 'La fotografía optimizada supera 1 MiB.')
        digest.update(block)
        if len(prefix) < BLOCK_SIZE:
            prefix += block[:BLOCK_SIZE-len(prefix)]
        ending = (ending + block)[-2:]
    if not size or ending != b'\xff\xd9':
        raise HTTPException(422, 'La fotografía JPEG está incompleta.')
    width, height = jpeg_dimensions(prefix)
    stream.seek(0)
    return size, width, height, digest.hexdigest()


def photo_filename(code, position, image_id, registered):
    safe = re.sub(r'[^\w.-]+', '_', code, flags=re.UNICODE).strip('._')[:150] or 'MUESTRA'
    return f'{safe}_{position.upper()}_{registered:%Y%m%dT%H%M%SZ}_{image_id[:12]}.jpg'


class LocalImageStorage:
    provider = 'local'

    def __init__(self, root):
        self.root = root.resolve()

    def _path(self, folder, filename):
        if folder not in PHOTO_FOLDERS.values() or not re.fullmatch(r'[\w-][\w.-]{0,244}\.jpg', filename):
            raise HTTPException(409, 'La referencia de la fotografía local no es válida.')
        path = self.root / folder / filename
        try:
            if path.resolve() != path:
                raise HTTPException(409, 'La fotografía debe estar dentro de la carpeta local de reportes.')
        except (OSError, RuntimeError) as exc:
            raise HTTPException(503, 'No se pudo resolver la ubicación de la fotografía local.') from exc
        return path

    def upload(self, filename, folder, stream, size, digest):
        path = self._path(folder, filename)
        temp_path = None
        try:
            if path.exists():
                with self.download(filename, folder, size, digest):
                    return
            path.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=path.parent, prefix='.carga-', suffix='.tmp', delete=False) as output:
                temp_path = Path(output.name)
                stream.seek(0)
                copyfileobj(stream, output, length=BLOCK_SIZE)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temp_path, path)
        except OSError as exc:
            raise HTTPException(503, 'No se pudo guardar la fotografía. Revisa los permisos y el espacio en disco.') from exc
        finally:
            if temp_path is not None:
                with suppress(OSError):
                    temp_path.unlink(missing_ok=True)

    def download(self, filename, folder, size, digest):
        path = self._path(folder, filename)
        try:
            stream = path.open('rb')
        except FileNotFoundError as exc:
            raise HTTPException(410, 'No se encontró la fotografía en la carpeta local de reportes.') from exc
        except OSError as exc:
            raise HTTPException(503, 'No se pudo leer la fotografía local. Revisa los permisos de la carpeta.') from exc
        try:
            actual_size, _, _, actual_digest = inspect_jpeg(stream)
        except HTTPException as exc:
            stream.close()
            raise HTTPException(409, 'La fotografía local cambió desde que se guardó el reporte.') from exc
        except OSError as exc:
            stream.close()
            raise HTTPException(503, 'No se pudo leer la fotografía local. Revisa los permisos de la carpeta.') from exc
        if (actual_size, actual_digest) != (size, digest):
            stream.close()
            raise HTTPException(409, 'La fotografía local cambió desde que se guardó el reporte.')
        return stream

    def delete(self, filename, folder):
        path = self._path(folder, filename)
        try:
            path.unlink(missing_ok=True)
        except OSError as exc:
            raise HTTPException(503, 'No se pudo retirar la fotografía local pendiente.') from exc


def photographs_enabled():
    return os.environ.get('REPORT_PHOTO_STORAGE', 'local').strip().lower() == 'local'


def require_photographs():
    if not photographs_enabled():
        raise HTTPException(403, 'El registro fotográfico está disponible en la instalación local de GEMA.')


def storage():
    require_photographs()
    return LocalImageStorage(LOCAL_PHOTO_ROOT)
