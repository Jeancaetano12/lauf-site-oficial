import type { RefObject } from 'react';
import { FiLogOut } from 'react-icons/fi';
import ModalConfirmacao from './ModalConfirmacao';

interface ModalConfirmarSaidaProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isLoading?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

/**
 * Modal de confirmação padrão para encerrar apenas a sessão do navegador atual.
 */
export default function ModalConfirmarSaida({
  isOpen,
  onClose,
  onConfirm,
  isLoading = false,
  triggerRef,
}: ModalConfirmarSaidaProps) {
  return (
    <ModalConfirmacao
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      isLoading={isLoading}
      triggerRef={triggerRef}
      variant="primary"
      icon={<FiLogOut aria-hidden="true" className="text-xl" />}
      titulo="Sair da conta?"
      descricao="A sessão deste navegador será encerrada imediatamente, exigindo novo login para acessar novamente."
      confirmLabel="Confirmar saída"
      loadingLabel="Saindo..."
    />
  );
}
