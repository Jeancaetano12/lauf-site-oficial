import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Cargo, Curso, Genero } from '@lauf/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../context/AuthContext';
import { PERFIL_QUERY_KEY } from '../hooks/usePerfil';
import BoasVindas from './BoasVindas';

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

describe('BoasVindas', () => {
  const logoutMock = vi.fn<() => Promise<void>>();

  beforeEach(() => {
    vi.clearAllMocks();
    logoutMock.mockResolvedValue(undefined);

    vi.mocked(useAuth).mockReturnValue({
      user: {
        sub: 'usr_1',
        id: 'usr_1',
        nome: 'Maria Silva',
        email: 'maria.silva@lauf.com',
        matricula: '20241234',
        telefone: '85999998888',
        cargo: Cargo.ALUNO,
        curso: Curso.ENGENHARIA_DA_COMPUTACAO,
        genero: Genero.FEMININO,
      },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: logoutMock,
      logoff: vi.fn(),
      updateUser: vi.fn(),
      concluirCadastro: vi.fn(),
      solicitarRecuperacaoSenha: vi.fn(),
      redefinirSenha: vi.fn(),
    });
  });

  it('deve abrir modal acessível ao clicar em Sair, permitir cancelar e confirmar logout limpando QueryClient', async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(PERFIL_QUERY_KEY, { id: 'usr_1' });
    const clearSpy = vi.spyOn(queryClient, 'clear');

    render(
      <QueryClientProvider client={queryClient}>
        <BoasVindas />
      </QueryClientProvider>,
    );

    const sairBtn = screen.getByRole('button', { name: 'Sair' });
    await user.click(sairBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const cancelarBtn = screen.getByRole('button', { name: 'Cancelar' });
    expect(cancelarBtn).toHaveFocus();
    expect(logoutMock).not.toHaveBeenCalled();

    await user.click(cancelarBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sairBtn).toHaveFocus();
    expect(logoutMock).not.toHaveBeenCalled();

    await user.click(sairBtn);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sairBtn).toHaveFocus();
    expect(logoutMock).not.toHaveBeenCalled();

    await user.click(sairBtn);
    await user.click(screen.getByRole('button', { name: 'Confirmar saída' }));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
    });
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toBeUndefined();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
