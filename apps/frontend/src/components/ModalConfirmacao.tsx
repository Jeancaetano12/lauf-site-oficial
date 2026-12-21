import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';
import { FiAlertTriangle, FiLoader, FiX } from 'react-icons/fi';

export interface ModalConfirmacaoProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isLoading?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  titulo: string;
  descricao: string;
  confirmLabel: string;
  loadingLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  icon?: ReactNode;
}

const VARIANT_STYLES = {
  primary: {
    iconBadge: 'bg-brand-purple/10 text-brand-purple',
    confirmButton:
      'bg-brand-purple hover:bg-brand-purple-hover focus-visible:ring-brand-purple',
  },
  danger: {
    iconBadge: 'bg-red-50 text-red-600',
    confirmButton:
      'bg-red-600 hover:bg-red-700 focus-visible:ring-red-600',
  },
} as const;

/**
 * Modal acessível de confirmação com controle de foco, fechamento via Escape/backdrop e estado de carregamento.
 */
export default function ModalConfirmacao({
  isOpen,
  onClose,
  onConfirm,
  isLoading = false,
  triggerRef,
  titulo,
  descricao,
  confirmLabel,
  loadingLabel,
  cancelLabel = 'Cancelar',
  variant = 'danger',
  icon,
}: ModalConfirmacaoProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      cancelButtonRef.current?.focus();
      return;
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef?.current?.focus();
    }
  }, [isOpen, triggerRef]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isLoading, onClose]);

  if (!isOpen) {
    return null;
  }

  const styles = VARIANT_STYLES[variant];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isLoading) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md bg-brand-white rounded-2xl shadow-2xl border border-brand-gray-medium p-6 space-y-5 text-left"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-lg shrink-0 ${styles.iconBadge}`}>
              {icon ?? <FiAlertTriangle aria-hidden="true" className="text-xl" />}
            </div>
            <div className="space-y-1">
              <h3 id={titleId} className="text-lg font-bold text-brand-black">
                {titulo}
              </h3>
              <p id={descriptionId} className="text-sm text-slate-600">
                {descricao}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            disabled={isLoading}
            className="cursor-pointer p-1.5 rounded-lg text-slate-600 hover:text-brand-black hover:bg-brand-gray-light transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <FiX aria-hidden="true" className="text-lg" />
          </button>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="cursor-pointer px-4 py-2.5 rounded-lg border border-brand-gray-medium bg-brand-white hover:bg-brand-gray-light text-brand-black font-medium text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-white font-medium text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${styles.confirmButton}`}
          >
            {isLoading && (
              <FiLoader
                aria-hidden="true"
                className="animate-spin motion-reduce:animate-none"
              />
            )}
            {isLoading ? (loadingLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
