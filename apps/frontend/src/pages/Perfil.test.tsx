import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { Cargo, Curso, Genero, type UsuarioResumo } from '@lauf/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../context/AuthContext';
import { PERFIL_QUERY_KEY } from '../hooks/usePerfil';
import { api } from '../services/api';
import { formatarGenero, formatarNomeCurso } from '../utils/formatters';
import Perfil from './Perfil';

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

function makeUsuario(overrides: Partial<UsuarioResumo> = {}): UsuarioResumo {
  return {
    id: 'usr_1',
    nome: 'Maria Silva',
    email: 'maria.silva@lauf.com',
    matricula: '20241234',
    telefone: '85999998888',
    cargo: Cargo.ALUNO,
    curso: Curso.ENGENHARIA_DA_COMPUTACAO,
    genero: Genero.FEMININO,
    ...overrides,
  };
}

function makeConflictError(message = 'Este telefone já está em uso por outro usuário.') {
  const headers = new AxiosHeaders();
  return new AxiosError(
    'Conflict',
    'ERR_BAD_REQUEST',
    { headers },
    undefined,
    {
      data: { message },
      status: 409,
      statusText: 'Conflict',
      headers,
      config: { headers },
    },
  );
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 1000 * 60 * 5,
      },
    },
  });
}

function renderPerfil(queryClient = createTestQueryClient()) {
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Perfil />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

describe('Perfil', () => {
  const updateUserMock = vi.fn();
  const logoutMock = vi.fn<() => Promise<void>>();
  const logoffMock = vi.fn<() => Promise<void>>();

  beforeEach(() => {
    vi.clearAllMocks();
    logoutMock.mockResolvedValue(undefined);
    logoffMock.mockResolvedValue(undefined);

    vi.mocked(useAuth).mockReturnValue({
      user: { ...makeUsuario(), sub: 'usr_1' },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: logoutMock,
      logoff: logoffMock,
      updateUser: updateUserMock,
      concluirCadastro: vi.fn(),
      solicitarRecuperacaoSenha: vi.fn(),
      redefinirSenha: vi.fn(),
    });
  });

  it('deve exibir carregamento inicial, estado de erro e recarregar via Tentar novamente', async () => {
    const user = userEvent.setup();
    const usuario = makeUsuario();

    vi.mocked(api.get)
      .mockRejectedValueOnce(new Error('Falha de rede'))
      .mockResolvedValueOnce({ data: usuario });

    renderPerfil();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Carregando dados do perfil...',
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Erro ao carregar os dados do perfil.');
    expect(screen.queryByLabelText('Nome completo')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByLabelText('Nome completo')).toHaveValue(
      'Maria Silva',
    );
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('deve exibir atributos institucionais somente leitura, remover conteúdo legado e formatar campos editáveis', async () => {
    const usuario = makeUsuario({ cargo: Cargo.COORDENADOR });
    vi.mocked(api.get).mockResolvedValueOnce({ data: usuario });

    renderPerfil();

    expect(await screen.findByLabelText('Nome completo')).toHaveValue(
      'Maria Silva',
    );
    expect(
      screen.queryByText(/Bem-vindo/i),
    ).not.toBeInTheDocument();

    expect(screen.getByText('maria.silva@lauf.com')).toBeInTheDocument();
    expect(screen.getByText('20241234')).toBeInTheDocument();
    expect(screen.getByText('Coordenador')).toBeInTheDocument();

    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Matrícula')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Cargo')).not.toBeInTheDocument();

    expect(screen.getByLabelText('Telefone')).toHaveValue('(85) 99999-8888');
    expect(screen.getByLabelText('Curso')).toHaveValue(
      Curso.ENGENHARIA_DA_COMPUTACAO,
    );
    expect(screen.getByLabelText('Gênero')).toHaveValue(Genero.FEMININO);

    expect(
      screen.getByRole('option', {
        name: formatarNomeCurso(Curso.ENGENHARIA_DA_COMPUTACAO),
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', {
        name: formatarGenero(Genero.PREFIRO_NAO_INFORMAR),
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: 'Salvar alterações' }),
    ).toBeDisabled();
  });

  it('deve validar campos client-side antes de chamar API e enviar PATCH diff-only quando válido', async () => {
    const user = userEvent.setup();
    const usuario = makeUsuario();
    const usuarioAtualizado = makeUsuario({
      nome: 'Maria Oliveira',
      telefone: '85977776666',
    });

    vi.mocked(api.get).mockResolvedValueOnce({ data: usuario });
    vi.mocked(api.patch).mockResolvedValueOnce({ data: usuarioAtualizado });

    renderPerfil();

    const nomeInput = await screen.findByLabelText('Nome completo');
    const telefoneInput = screen.getByLabelText('Telefone');
    const salvarBtn = screen.getByRole('button', { name: 'Salvar alterações' });

    expect(salvarBtn).toBeDisabled();

    await user.clear(nomeInput);
    await user.type(nomeInput, 'AAAA');
    await user.clear(telefoneInput);
    await user.type(telefoneInput, '858888');

    expect(salvarBtn).toBeEnabled();
    await user.click(salvarBtn);

    expect(api.patch).not.toHaveBeenCalled();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveFocus();
    expect(nomeInput).toHaveAttribute('aria-invalid', 'true');
    expect(telefoneInput).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getByText(
        'O nome deve conter apenas letras e espaços, sem repetição de uma única letra.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Informe um telefone válido com 11 dígitos no formato DDD + 9xxxxxxxx.',
      ),
    ).toBeInTheDocument();

    await user.clear(nomeInput);
    await user.type(nomeInput, '  Maria Oliveira  ');
    await user.clear(telefoneInput);
    await user.type(telefoneInput, '85977776666');

    expect(telefoneInput).toHaveValue('(85) 97777-6666');

    await user.click(salvarBtn);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledTimes(1);
    });

    expect(api.patch).toHaveBeenCalledWith('/usuarios/me', {
      nome: 'Maria Oliveira',
      telefone: '85977776666',
    });
    expect(updateUserMock).toHaveBeenCalledWith(usuarioAtualizado);

    const statusBanner = await screen.findByRole('status');
    expect(statusBanner).toHaveTextContent('Perfil atualizado com sucesso.');
    expect(
      screen.getByRole('button', { name: 'Salvar alterações' }),
    ).toBeDisabled();
  });

  it('deve destacar conflito 409 com alerta focado e erro inline no campo telefone', async () => {
    const user = userEvent.setup();
    const usuario = makeUsuario();

    vi.mocked(api.get).mockResolvedValueOnce({ data: usuario });
    vi.mocked(api.patch).mockRejectedValueOnce(
      makeConflictError('Este telefone já está em uso por outro usuário.'),
    );

    renderPerfil();

    const telefoneInput = await screen.findByLabelText('Telefone');
    await user.clear(telefoneInput);
    await user.type(telefoneInput, '85911112222');

    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Este telefone já está em uso por outro usuário.',
    );
    expect(alert).toHaveFocus();
    expect(telefoneInput).toHaveAttribute('aria-invalid', 'true');
    expect(telefoneInput).toHaveAttribute(
      'aria-describedby',
      'perfil-telefone-erro',
    );
    expect(
      document.getElementById('perfil-telefone-erro'),
    ).toHaveTextContent('Este telefone já está em uso por outro usuário.');
  });

  it('deve abrir modal acessível ao clicar em Sair, cancelar com foco restaurado e confirmar logout limpando QueryClient', async () => {
    const user = userEvent.setup();
    const usuario = makeUsuario();
    vi.mocked(api.get).mockResolvedValueOnce({ data: usuario });

    const { queryClient } = renderPerfil();
    const clearSpy = vi.spyOn(queryClient, 'clear');

    const sairBtn = await screen.findByRole('button', { name: 'Sair' });
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toEqual(usuario);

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
    expect(screen.getByRole('dialog')).toBeInTheDocument();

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

  it('deve abrir modal acessível ao clicar em Encerrar todas as sessões, cancelar com foco restaurado e confirmar logoff', async () => {
    const user = userEvent.setup();
    const usuario = makeUsuario();
    vi.mocked(api.get).mockResolvedValueOnce({ data: usuario });

    const { queryClient } = renderPerfil();
    const clearSpy = vi.spyOn(queryClient, 'clear');

    const triggerBtn = await screen.findByRole('button', {
      name: 'Encerrar todas as sessões',
    });

    await user.click(triggerBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const cancelarBtn = screen.getByRole('button', { name: 'Cancelar' });
    expect(cancelarBtn).toHaveFocus();

    await user.click(cancelarBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(triggerBtn).toHaveFocus();
    expect(logoffMock).not.toHaveBeenCalled();

    await user.click(triggerBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(triggerBtn).toHaveFocus();
    expect(logoffMock).not.toHaveBeenCalled();

    await user.click(triggerBtn);
    await user.click(
      screen.getByRole('button', { name: 'Confirmar encerramento' }),
    );

    await waitFor(() => {
      expect(logoffMock).toHaveBeenCalledTimes(1);
    });
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toBeUndefined();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
