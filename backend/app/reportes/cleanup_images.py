"""Manual cleanup of local photographs without an issued report."""
import argparse
from datetime import timedelta

from sqlalchemy import select

from app.database import SessionLocal
from app.reportes.images import ReportImage, now
from app.reportes.image_storage import PHOTO_FOLDERS, storage


def main():
    parser = argparse.ArgumentParser(description='Limpiar fotografías no asociadas a reportes, de más de 24 horas.')
    parser.add_argument('--apply', action='store_true', help='Eliminar archivos locales sin reporte y sus metadatos. Sin esta opción solo enumera candidatos.')
    args = parser.parse_args()
    cutoff = now()-timedelta(hours=24)
    store = storage()
    folders = set(PHOTO_FOLDERS.values())
    with SessionLocal() as db:
        ids = list(db.scalars(select(ReportImage.id_imagen).where(
            ReportImage.id_reporte.is_(None), ReportImage.proveedor == store.provider,
            ReportImage.bucket.in_(folders),
            ReportImage.fecha_registro < cutoff).limit(100)))
        print(f'Candidatos en este lote: {len(ids)}. Modo: {"APLICAR" if args.apply else "SIMULACIÓN"}.')
        if not args.apply:
            return
        db.commit()
        for image_id in ids:
            query = select(ReportImage).where(ReportImage.id_imagen == image_id).with_hint(
                ReportImage, 'WITH (UPDLOCK, ROWLOCK)', dialect_name='mssql').with_for_update()
            image = db.scalar(query)
            if image is None or image.id_reporte is not None or image.fecha_registro >= cutoff:
                db.rollback()
                continue
            if image.proveedor != store.provider or image.bucket not in folders:
                db.rollback()
                print('Omitida fotografía de otro almacenamiento.')
                continue
            store.delete(image.objeto, image.bucket)
            db.delete(image)
            db.commit()
        print('Lote completado. Repetir si quedan candidatos.')


if __name__ == '__main__':
    main()
