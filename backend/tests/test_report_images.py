import hashlib
import json
from io import BytesIO
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from tests.test_reportes_ucs import report_db
from app.models import RegistroMaestro
from app.auth.router import TEST_ACCESS, TEST_USER, current_user
from app.database import get_db
from app.reportes import image_storage, images
from app.reportes.image_storage import LocalImageStorage, MAX_IMAGE_BYTES, PHOTO_FOLDERS, inspect_jpeg, jpeg_dimensions, photo_filename
from app.reportes.router import (Emission, PreviewEmission, SaveEmission, ImageUpload, Report, preview, save,
                                get_report, history, store_uploaded_image, router, FORMATS, sample)

JPEG = b'\xff\xd8\xff\xc0\x00\x0b\x08\x00\x64\x00\xc8\x01\x01\x11\x00\xff\xd9'


@pytest.fixture
def photo_setup(report_db, monkeypatch, tmp_path):
    db = report_db
    images.ImageBase.metadata.create_all(db.get_bind())
    db.add(RegistroMaestro(idd=1, codigo_muestra='DH-UCS-M01', tipo_ensayo='UCS', sondaje='DH'))
    db.add(RegistroMaestro(idd=2, codigo_muestra='DH-UCS-M02', tipo_ensayo='Determinación de constantes elásticas', sondaje='DH'))
    db.commit()
    monkeypatch.setenv('REPORT_PHOTO_STORAGE', 'local')
    monkeypatch.setattr(image_storage, 'LOCAL_PHOTO_ROOT', tmp_path / 'fotografias')
    store = image_storage.storage()
    actor = TEST_USER if TEST_ACCESS else SimpleNamespace(id=42, usuario='TEST_PHOTOS')
    return db, actor, store


def uploaded(setup, position='antes', request_id=None, content=JPEG):
    db, actor, _ = setup
    payload = ImageUpload(codigo_muestra='DH-UCS-M01', posicion=position, solicitud_id=request_id or uuid4())
    return UUID(store_uploaded_image(payload, BytesIO(content), db, actor)['id_imagen'])


def test_preview_uses_local_photos_without_storage_or_sql_writes(photo_setup, monkeypatch):
    db, actor, store = photo_setup
    monkeypatch.setattr(images, 'storage', lambda: pytest.fail('Preview must not access the filesystem'))
    emission = PreviewEmission(codigo_muestra='DH-UCS-M01',
                               fotografias_locales={'antes': {'ancho': 1600, 'alto': 2560}, 'despues': {'ancho': 1707, 'alto': 2560}})
    html = preview(emission, db, actor)['html']
    assert html.count('data-report-photo=') == 2
    assert '/api/reportes/imagenes/locales/antes' in html
    assert 'class="firmas firmas-comunes"' in html
    assert db.scalar(select(func.count()).select_from(images.ReportImage)) == 0
    assert db.scalar(select(func.count()).select_from(Report)) == 0
    assert not store.root.exists()
    for fields in ({'antes': {'ancho': 10, 'alto': 20}},
                   {'antes': {'ancho': 10, 'alto': 20}, 'despues': {'ancho': 20, 'alto': 10}}):
        with pytest.raises(HTTPException) as error:
            preview(emission.model_copy(update={'fotografias_locales': PreviewEmission(**{**emission.model_dump(), 'fotografias_locales': fields}).fotografias_locales}), db, actor)
        assert error.value.status_code == 422


def test_save_history_and_retry_keep_one_file_per_slot(photo_setup):
    db, actor, store = photo_setup
    request_id = uuid4()
    before = uploaded(photo_setup, request_id=request_id)
    after = uploaded(photo_setup, 'despues', request_id)
    assert uploaded(photo_setup, request_id=request_id) == before
    emission = SaveEmission(codigo_muestra='DH-UCS-M01',
                            solicitud_id=request_id, imagenes={'antes': before, 'despues': after})
    issued = save(emission, db, actor)
    stored = db.get(Report, issued['id_reporte'])
    assert stored.version_plantilla == 'ucs-v4'
    assert {photo['proveedor'] for photo in json.loads(stored.datos_emitidos)['imagenes'].values()} == {'local'}
    assert 'data:image' not in stored.datos_emitidos and 'Bearer' not in stored.datos_emitidos
    assert save(emission, db, actor)['id_reporte'] == issued['id_reporte']
    paths = list((store.root / 'UCS').glob('*.jpg'))
    assert len(paths) == 2
    assert all(path.name.startswith('DH-UCS-M01_') and path.read_bytes() == JPEG for path in paths)
    assert any('_ANTES_' in path.name and str(before)[:12] in path.name for path in paths)
    assert any('_DESPUES_' in path.name and str(after)[:12] in path.name for path in paths)
    stream, size = images.download_image(db, before)
    assert stream.read() == JPEG and size == len(JPEG)
    stream.close()
    db.get(RegistroMaestro, 1).ucs_resistencia = 999
    db.flush()
    assert get_report(issued['id_reporte'], db)['html'] == issued['html']
    with pytest.raises(HTTPException) as error:
        save(emission.model_copy(update={'solicitud_id': uuid4()}), db, actor)
    assert error.value.status_code == 409


@pytest.mark.skipif(not TEST_ACCESS, reason="Run with ESPECIALES_TEST_ACCESS=1")
def test_guest_reports_and_photos_are_separate_from_account_history(photo_setup):
    db, _, store = photo_setup
    reference = dict(codigo_muestra='DH-UCS-M01')

    def issue(setup):
        request_id = uuid4()
        before = uploaded(setup, request_id=request_id)
        after = uploaded(setup, 'despues', request_id)
        emission = SaveEmission(**reference, solicitud_id=request_id,
                                imagenes={'antes': before, 'despues': after})
        return save(emission, db, setup[1])['id_reporte'], before

    account = SimpleNamespace(id=42, usuario='TEST_PHOTOS')
    account_report, account_photo = issue((db, account, store))
    guest_report, guest_photo = issue((db, TEST_USER, store))

    assert [item['id_reporte'] for item in history(q='', page=1, db=db)['items']] == [guest_report]
    assert f'EE-{guest_report:06d}' in get_report(guest_report, db)['html']
    assert db.get(Report, guest_report).usuario_emisor == TEST_USER.usuario
    with pytest.raises(HTTPException) as error:
        get_report(account_report, db)
    assert error.value.status_code == 404
    with pytest.raises(HTTPException) as error:
        images.download_image(db, account_photo, owner_id=TEST_USER.id)
    assert error.value.status_code == 404
    stream, _ = images.download_image(db, guest_photo, owner_id=TEST_USER.id)
    with stream:
        assert stream.read() == JPEG


def test_interrupted_upload_can_be_retried_without_duplicate_files(photo_setup, monkeypatch):
    db, _, store = photo_setup
    request_id = uuid4()
    def interrupted(self, *args):
        publish(self, *args)
        raise HTTPException(503, 'Respuesta interrumpida después de guardar la fotografía.')

    publish = LocalImageStorage.upload
    monkeypatch.setattr(LocalImageStorage, 'upload', interrupted)
    with pytest.raises(HTTPException):
        uploaded(photo_setup, request_id=request_id)
    pending = db.scalar(select(images.ReportImage))
    assert pending.estado == 'pendiente' and pending.id_reporte is None
    file_id = pending.objeto
    monkeypatch.setattr(LocalImageStorage, 'upload', publish)
    uploaded(photo_setup, request_id=request_id)
    assert list((store.root / 'UCS').iterdir()) == [store.root / 'UCS' / file_id]
    assert db.scalar(select(images.ReportImage)).estado == 'lista'
    with pytest.raises(HTTPException) as conflict:
        uploaded(photo_setup, request_id=request_id, content=JPEG.replace(b'\x00\xc8', b'\x00\xc9'))
    assert conflict.value.status_code == 409


def test_type_ownership_pairs_and_unissued_download_are_checked(photo_setup):
    db, actor, _ = photo_setup
    before = uploaded(photo_setup)
    with pytest.raises(HTTPException) as error:
        images.download_image(db, before)
    assert error.value.status_code == 404
    with pytest.raises(HTTPException):
        images.owned_image(db, before, SimpleNamespace(id=99))
    db.add(RegistroMaestro(idd=3, codigo_muestra='DH-PF-M01', tipo_ensayo='Propiedades físicas'))
    db.flush()
    with pytest.raises(HTTPException) as wrong_type:
        store_uploaded_image(ImageUpload(codigo_muestra='DH-PF-M01', posicion='antes', solicitud_id=uuid4()), BytesIO(JPEG), db, actor)
    assert wrong_type.value.status_code == 422
    base = dict(codigo_muestra='DH-UCS-M01', solicitud_id=uuid4())
    with pytest.raises(HTTPException) as pair:
        save(SaveEmission(**base, imagenes={'antes': before}), db, actor)
    assert pair.value.status_code == 422
    after = uploaded(photo_setup, 'despues')
    db.get(images.ReportImage, str(after)).ancho = 50
    with pytest.raises(HTTPException) as orientation:
        save(SaveEmission(**base, imagenes={'antes': before, 'despues': after}), db, actor)
    assert orientation.value.status_code == 422
    db.rollback()
    with pytest.raises(HTTPException):
        preview(PreviewEmission(codigo_muestra='DH-UCS-M01', imagenes={'antes': before}), db, actor)


def test_optional_images_keep_template_and_signatures(photo_setup):
    db, actor, _ = photo_setup
    issued = save(SaveEmission(codigo_muestra='DH-UCS-M01', solicitud_id=uuid4()), db, actor)
    assert db.get(Report, issued['id_reporte']).version_plantilla == 'ucs-v4'
    assert '<figure' not in issued['html'] and '<figcaption' not in issued['html']
    for text in ('Ejecutor del Ensayo', 'Supervisor de Laboratorio'):
        assert text in issued['html']
    assert issued['html'].count('class="firma-trazo"') == 2


@pytest.mark.parametrize('dimensions', [((400,600),(800,1200)), ((600,400),(1200,800)), ((400,600),(600,800)), ((1200,800),(1600,900))])
def test_frames_follow_aspect_ratio_and_align_captions(dimensions):
    data = {'imagenes': {position: {'ancho': width, 'alto': height} for position, (width, height) in zip(('antes', 'despues'), dimensions)}}
    layout = images.photo_layout(data)
    assert layout['antes']['alto'] == layout['despues']['alto']
    for position, (width, height) in zip(('antes', 'despues'), dimensions):
        box = layout[position]
        assert abs((box['ancho']-3.7)-(box['alto']-3)*width/height) < 0.001
        assert box['alto']-3 <= 66.001 and box['ancho']-3.7 <= 72.001
    assert sum(box['ancho'] for box in layout.values())+20 <= 171.401


def test_encoded_validation_limits_size_and_never_reads_unbounded():
    class BoundedReader(BytesIO):
        def read(self, size=-1):
            assert 0 < size <= 65536
            return super().read(size)
    assert inspect_jpeg(BoundedReader(JPEG)) == (len(JPEG), 200, 100, hashlib.sha256(JPEG).hexdigest())
    large_jpeg = JPEG[:-2].replace(b'\x00\xc8', b'\x0a\x00') + b'\0' * (MAX_IMAGE_BYTES - len(JPEG)) + JPEG[-2:]
    assert inspect_jpeg(BoundedReader(large_jpeg)) == (MAX_IMAGE_BYTES, 2560, 100, hashlib.sha256(large_jpeg).hexdigest())
    for content in (JPEG[:-2], b'<html>bad</html>', b'\xff\xd8BAD\xff\xd9', b'x'*(MAX_IMAGE_BYTES+1)):
        with pytest.raises(HTTPException):
            inspect_jpeg(BoundedReader(content))
    with pytest.raises(HTTPException):
        jpeg_dimensions(JPEG.replace(b'\x00\xc8', b'\x0a\x01'))
    assert images.photo_layout({}) == {}


def test_local_storage_detects_changed_or_missing_files_and_rejects_unsafe_paths(tmp_path):
    store = LocalImageStorage(tmp_path / 'fotos')
    digest = hashlib.sha256(JPEG).hexdigest()
    filename = photo_filename('../DH/UCS:M01', 'antes', '12345678-1234-5678', images.now())
    assert '/' not in filename and ':' not in filename and '_ANTES_' in filename
    store.upload(filename, 'UCS', BytesIO(JPEG), len(JPEG), digest)
    with store.download(filename, 'UCS', len(JPEG), digest) as stream:
        assert stream.read() == JPEG
    path = store.root / 'UCS' / filename
    path.write_bytes(JPEG.replace(b'\x00\xc8', b'\x00\xc9'))
    with pytest.raises(HTTPException) as changed:
        store.upload(filename, 'UCS', BytesIO(JPEG), len(JPEG), digest)
    assert changed.value.status_code == 409 and path.read_bytes() != JPEG
    path.unlink()
    with pytest.raises(HTTPException) as missing:
        store.download(filename, 'UCS', len(JPEG), digest)
    assert missing.value.status_code == 410
    for unsafe, folder in (('../other.jpg', 'UCS'), ('valid.jpg', '../otra')):
        with pytest.raises(HTTPException) as rejected:
            store.delete(unsafe, folder)
        assert rejected.value.status_code == 409


def test_http_upload_checks_mode_and_bounds_the_body(monkeypatch):
    monkeypatch.setenv('REPORT_PHOTO_STORAGE', 'local')
    import app.reportes.router as routes
    calls = []
    def store(payload, stream, db, user):
        calls.append((payload, stream.read()))
        return {'id_imagen': str(uuid4()), 'estado': 'lista'}
    monkeypatch.setattr(routes, 'store_uploaded_image', store)
    app = FastAPI()
    app.include_router(router, dependencies=[Depends(current_user)])
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[current_user] = lambda: SimpleNamespace(id=42)
    path = f'/api/reportes/imagenes/cargas?codigo_muestra=DH-UCS-M01&posicion=antes&solicitud_id={uuid4()}'
    with TestClient(app) as client:
        monkeypatch.setenv('REPORT_PHOTO_STORAGE', 'disabled')
        assert client.post(path, content=JPEG, headers={'Content-Type': 'image/jpeg'}).status_code == 403
        assert not calls
        monkeypatch.setenv('REPORT_PHOTO_STORAGE', 'local')
        assert client.post(path, content=JPEG, headers={'Content-Type': 'image/jpeg'}).status_code == 201
        assert len(calls) == 1
        assert client.post(path, content=b'x'*(MAX_IMAGE_BYTES+1), headers={'Content-Type': 'image/jpeg'}).status_code == 413
        assert client.post(path, content=iter([b'x'*65536]*17), headers={'Content-Type': 'image/jpeg'}).status_code == 413
        assert client.post(path, content=JPEG, headers={'Content-Type': 'text/plain'}).status_code == 415
        assert len(calls) == 1
        for _ in range(2):
            assert routes._photo_transfers.acquire(blocking=False)
        try:
            assert client.post(path, content=JPEG, headers={'Content-Type': 'image/jpeg'}).status_code == 429
        finally:
            for _ in range(2):
                routes._photo_transfers.release()


def test_published_mode_preserves_emission_without_photos(photo_setup, monkeypatch):
    db, actor, store = photo_setup
    monkeypatch.setenv('REPORT_PHOTO_STORAGE', 'disabled')
    selection = {'codigo_muestra': 'DH-UCS-M01'}
    pair = {'antes': {'ancho': 200, 'alto': 100}, 'despues': {'ancho': 200, 'alto': 100}}
    assert sample(**selection, db=db)['fotografias_habilitadas'] is False
    with pytest.raises(HTTPException) as incompatible_preview:
        preview(PreviewEmission(**selection, fotografias_locales=pair), db, actor)
    assert incompatible_preview.value.status_code == 403
    with pytest.raises(HTTPException) as incompatible_save:
        save(SaveEmission(**selection, solicitud_id=uuid4(), imagenes={'antes': uuid4(), 'despues': uuid4()}), db, actor)
    assert incompatible_save.value.status_code == 403
    assert 'data-report-photo=' not in preview(PreviewEmission(**selection), db, actor)['html']
    issued = save(SaveEmission(**selection, solicitud_id=uuid4()), db, actor)
    assert 'data-report-photo=' not in get_report(issued['id_reporte'], db)['html']
    assert not store.root.exists()


def test_http_history_photo_is_private_and_releases_transfer_limit(monkeypatch):
    monkeypatch.setenv('REPORT_PHOTO_STORAGE', 'local')
    calls = []
    def download(db, image_id, *, owner_id=None):
        calls.append(image_id)
        return BytesIO(JPEG), len(JPEG)
    monkeypatch.setattr(images, 'download_image', download)
    app = FastAPI()
    app.include_router(router, dependencies=[Depends(current_user)])
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[current_user] = lambda: SimpleNamespace(id=42)
    path = '/api/reportes/imagenes/' + str(uuid4())
    with TestClient(app) as client:
        response = client.get(path)
        assert response.status_code == 200 and response.content == JPEG
        assert response.headers['cache-control'] == 'private, no-store'
        assert response.headers['content-type'] == 'image/jpeg'
        assert len(calls) == 1
        def unauthorized():
            raise HTTPException(401, 'Se requiere una sesión.')
        app.dependency_overrides[current_user] = unauthorized
        assert client.get(path).status_code == 401
        assert len(calls) == 1
    from app.reportes.router import _photo_transfers
    acquired = 0
    try:
        for _ in range(2):
            assert _photo_transfers.acquire(blocking=False)
            acquired += 1
    finally:
        for _ in range(acquired):
            _photo_transfers.release()


@pytest.mark.parametrize('kind,code,folder_key,abbreviation,version', [
    ('UCS', 'MULTI-UCS-M01', 'ucs', 'UCS', 'ucs-v4'),
    ('Corte directo', 'MULTI-CD-M01', 'corte-directo', 'CD', 'corte-directo-v4'),
    ('Compresión triaxial', 'MULTI-TX-M01', 'compresion-triaxial', 'TX', 'compresion-triaxial-v4'),
    ('Tracción indirecta', 'MULTI-TI-M01', 'traccion-indirecta', 'TI', 'traccion-indirecta-v3'),
    # CE uses UCS in its code but must keep its own template and local folder.
    ('Determinación de constantes elásticas', 'MULTI-UCS-M02', 'constantes-elasticas', 'CE', 'constantes-elasticas-v3'),
])
def test_complete_photo_flow_for_each_assay_type(photo_setup, monkeypatch, kind, code, folder_key, abbreviation, version):
    db, actor, store = photo_setup
    report_format = FORMATS[kind.casefold()]
    result_values = {field: '1' if field in {'ucs_rotura', 'triaxial_rotura', 'traccion_vacia_28', 'corte_tipo_fractura'} else 12.5
                     for field in report_format.result_fields}
    db.add_all(
        RegistroMaestro(
            idd=idd, codigo_muestra=code + stage, tipo_ensayo=kind, sondaje='MULTI',
            desde=desde, hasta=60.0, **result_values,
        )
        for idd, (stage, desde) in enumerate(
            [('A', 58.0), ('B', 59.0)] if abbreviation == 'TX' else [('', 58.0), ('', 58.0)], 10,
        )
    )
    db.commit()
    assert sample(codigo_muestra=code, db=db)['fotografias_habilitadas'] is True
    common = dict(codigo_muestra=code)
    # Ordinary reports omit the whole photo section in every assay type.
    empty = preview(PreviewEmission(**common), db, actor)['html']
    assert 'data-report-photo=' not in empty and 'class="fotos"' not in empty
    assert empty.count('class="firmas firmas-comunes"') == 1
    local = dict(antes={'ancho': 200, 'alto': 100}, despues={'ancho': 200, 'alto': 100})
    monkeypatch.setattr(images, 'storage', lambda: pytest.fail('Preview must not access the filesystem'))
    preview_html = preview(PreviewEmission(**common, fotografias_locales=local), db, actor)['html']
    assert preview_html.count('data-report-photo=') == 2
    assert preview_html.count('class="fotos"') == 1
    assert preview_html.index('class="fotos"') < preview_html.index('class="firmas firmas-comunes"')
    with pytest.raises(HTTPException) as incomplete:
        preview(PreviewEmission(**common, fotografias_locales={'antes': local['antes']}), db, actor)
    assert incomplete.value.status_code == 422
    monkeypatch.setattr(images, 'storage', lambda: store)
    request_id, refs = uuid4(), {}
    for position in ('antes', 'despues'):
        upload = ImageUpload(codigo_muestra=code, posicion=position, solicitud_id=request_id)
        refs[position] = UUID(store_uploaded_image(upload, BytesIO(JPEG), db, actor)['id_imagen'])
        row = db.get(images.ReportImage, str(refs[position]))
        assert row.bucket == PHOTO_FOLDERS[folder_key]
        assert row.codigo_muestra == code
    payload = SaveEmission(**common, solicitud_id=request_id, imagenes=refs)
    issued = save(payload, db, actor)
    report = db.get(Report, issued['id_reporte'])
    assert issued['sigla_ensayo'] == abbreviation and report.version_plantilla == version
    snapshot = json.loads(report.datos_emitidos)
    assert set(snapshot['corridas'][0]) == {'idd', *report_format.result_fields}
    assert len(snapshot['corridas']) == 2
    assert {value['bucket'] for value in snapshot['imagenes'].values()} == {PHOTO_FOLDERS[folder_key]}
    assert issued['html'].count('data-report-photo=') == 2
    assert issued['html'].count('class="firmas firmas-comunes"') == 1
    if abbreviation == 'CD':
        assert issued['html'].index('data-report-charts') < issued['html'].index('class="fotos"')
    assert get_report(report.id_reporte, db)['html'] == issued['html']
    for position in ('antes', 'despues'):
        stream, size = images.download_image(db, refs[position])
        try:
            assert stream.read() == JPEG and size == len(JPEG)
        finally:
            stream.close()
    assert save(payload, db, actor)['id_reporte'] == report.id_reporte
    assert len(list(store.root.rglob('*.jpg'))) == 2
