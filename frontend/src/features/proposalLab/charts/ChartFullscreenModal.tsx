import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export default function ChartFullscreenModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const headingId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-navy-950/85 p-3 backdrop-blur-sm sm:p-6"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-navy-800 bg-navy-950 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-navy-800 bg-navy-900 px-4 py-3 sm:px-5">
          <h4 id={headingId} className="truncate text-sm font-bold text-slate-100 sm:text-base">
            {title}
          </h4>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Cerrar pantalla completa"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-navy-800 bg-navy-950 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
