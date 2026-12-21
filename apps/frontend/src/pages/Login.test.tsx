import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type InitialEntry,
} from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../context/AuthContext';
import Login from './Login';

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

function mockAuthState(overrides: Partial<ReturnType<typeof useAuth>> = {}) {
  const state: ReturnType<typeof useAuth> = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    logoff: vi.fn().mockResolvedValue(undefined),
    updateUser: vi.fn(),
    concluirCadastro: vi.fn().mockResolvedValue(undefined),
    solicitarRecuperacaoSenha: vi.fn().mockResolvedValue(undefined),
    redefinirSenha: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };

  vi.mocked(useAuth).mockReturnValue(state);
  return state;
}

function DestinoProbe({ titulo }: { titulo: string }) {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div>
      <h1>{titulo}</h1>
      <span data-testid="destino-atual">
        {`${location.pathname}${location.search}`}
      </span>
      <button type="button" onClick={() => navigate(-1)}>
        Voltar histórico
      </button>
    </div>
  );
}

interface RenderLoginOptions {
  initialEntries?: InitialEntry[];
  initialIndex?: number;
}

function renderLogin(options: RenderLoginOptions = {}) {
  const initialEntries: InitialEntry[] = options.initialEntries ?? ['/login'];
  const initialIndex = options.initialIndex ?? initialEntries.length - 1;

  return render(
    <MemoryRouter initialEntries={initialEntries} initialIndex={initialIndex}>
      <Routes>
        <Route path="/publica" element={<DestinoProbe titulo="Página Pública" />} />
        <Route path="/login" element={<Login />} />
        <Route path="/hub" element={<DestinoProbe titulo="Hub Principal" />} />
        <Route path="/aulas" element={<DestinoProbe titulo="Página de Aulas" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Login', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exibe orientação de matrícula 8/9 dígitos com aria-describedby e maxLength=9 em campos acessíveis por label', () => {
    mockAuthState();

    renderLogin();

    const matriculaInput = screen.getByLabelText('Matrícula');
    const senhaInput = screen.getByLabelText('Senha');

    expect(matriculaInput).toHaveAttribute('id', 'login-matricula');
    expect(matriculaInput).toHaveAttribute('maxLength', '9');
    expect(matriculaInput).toHaveAttribute(
      'aria-describedby',
      'matricula-format-help',
    );
    expect(senhaInput).toHaveAttribute('id', 'login-senha');
    expect(
      screen.getByText(
        'Use 8 dígitos para aluno ou 9 dígitos para professor e coordenador.',
      ),
    ).toHaveAttribute('id', 'matricula-format-help');
  });

  it.each([
    { perfil: 'aluno (8 dígitos)', matricula: '20241234' },
    { perfil: 'professor/coordenador (9 dígitos)', matricula: '202412345' },
  ])(
    'aceita e submete matrícula de $perfil sem bloqueio no cliente',
    async ({ matricula }) => {
      const loginMock = vi.fn().mockResolvedValue(undefined);
      mockAuthState({ login: loginMock });

      const user = userEvent.setup();
      renderLogin();

      await user.type(screen.getByLabelText('Matrícula'), matricula);
      await user.type(screen.getByLabelText('Senha'), 'SenhaForte123!');
      await user.click(
        screen.getByRole('button', { name: 'Entrar no Portal' }),
      );

      await waitFor(() => {
        expect(loginMock).toHaveBeenCalledTimes(1);
      });
      expect(loginMock).toHaveBeenCalledWith(matricula, 'SenhaForte123!');
    },
  );

  it('redireciona após login para location.state.from preservando pathname e search com replace: true', async () => {
    const loginMock = vi.fn().mockResolvedValue(undefined);
    mockAuthState({ login: loginMock });

    const user = userEvent.setup();
    renderLogin({
      initialEntries: [
        '/publica',
        {
          pathname: '/login',
          state: {
            from: {
              pathname: '/aulas',
              search: '?filtro=hoje',
            },
          },
        },
      ],
      initialIndex: 1,
    });

    await user.type(screen.getByLabelText('Matrícula'), '20241234');
    await user.type(screen.getByLabelText('Senha'), 'senha123');
    await user.click(screen.getByRole('button', { name: 'Entrar no Portal' }));

    expect(await screen.findByText('Página de Aulas')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent(
      '/aulas?filtro=hoje',
    );

    await user.click(screen.getByRole('button', { name: 'Voltar histórico' }));
    expect(await screen.findByText('Página Pública')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent('/publica');
  });

  it('redireciona após login para fallback /hub com replace: true quando state.from está ausente', async () => {
    const loginMock = vi.fn().mockResolvedValue(undefined);
    mockAuthState({ login: loginMock });

    const user = userEvent.setup();
    renderLogin({
      initialEntries: ['/publica', '/login'],
      initialIndex: 1,
    });

    await user.type(screen.getByLabelText('Matrícula'), '202412345');
    await user.type(screen.getByLabelText('Senha'), 'senha123');
    await user.click(screen.getByRole('button', { name: 'Entrar no Portal' }));

    expect(await screen.findByText('Hub Principal')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent('/hub');

    await user.click(screen.getByRole('button', { name: 'Voltar histórico' }));
    expect(await screen.findByText('Página Pública')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent('/publica');
  });

  it('redireciona automaticamente quando já autenticado e isLoading é false', async () => {
    mockAuthState({ isAuthenticated: true, isLoading: false });

    renderLogin({
      initialEntries: [
        '/publica',
        {
          pathname: '/login',
          state: {
            from: {
              pathname: '/aulas',
              search: '?filtro=hoje',
            },
          },
        },
      ],
      initialIndex: 1,
    });

    expect(await screen.findByText('Página de Aulas')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent(
      '/aulas?filtro=hoje',
    );
  });

  it('redireciona automaticamente para /hub quando já autenticado sem state.from', async () => {
    mockAuthState({ isAuthenticated: true, isLoading: false });

    renderLogin();

    expect(await screen.findByText('Hub Principal')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent('/hub');
  });

  it('não redireciona enquanto isAuthLoading for true e mantém o botão de envio desabilitado', () => {
    mockAuthState({ isAuthenticated: true, isLoading: true });

    renderLogin();

    expect(screen.getByText('Bem-vindo de volta')).toBeInTheDocument();
    expect(screen.queryByText('Hub Principal')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Entrar no Portal' }),
    ).toBeDisabled();
  });

  it('exibe estado de carregamento e desabilita o botão durante envio pendente', async () => {
    let resolveLogin: (() => void) | undefined;
    const loginMock = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveLogin = resolve;
        }),
    );
    mockAuthState({ login: loginMock });

    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText('Matrícula'), '20241234');
    await user.type(screen.getByLabelText('Senha'), 'senha123');
    await user.click(screen.getByRole('button', { name: 'Entrar no Portal' }));

    const loadingButton = await screen.findByRole('button', {
      name: /Entrando\.\.\./i,
    });
    expect(loadingButton).toBeDisabled();

    await act(async () => {
      resolveLogin?.();
    });

    expect(await screen.findByText('Hub Principal')).toBeInTheDocument();
    expect(screen.getByTestId('destino-atual')).toHaveTextContent('/hub');
  });

  it('exibe alert de falha, permanece em /login e reabilita o botão quando login rejeita', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const loginMock = vi
      .fn()
      .mockRejectedValue(new Error('Credenciais inválidas'));
    mockAuthState({ login: loginMock });

    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText('Matrícula'), '20241234');
    await user.type(screen.getByLabelText('Senha'), 'senha-errada');
    await user.click(screen.getByRole('button', { name: 'Entrar no Portal' }));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        'Falha no login. Verifique sua matrícula e senha.',
      );
    });

    expect(screen.getByText('Bem-vindo de volta')).toBeInTheDocument();
    expect(screen.queryByText('Hub Principal')).not.toBeInTheDocument();

    const submitButton = screen.getByRole('button', {
      name: 'Entrar no Portal',
    });
    expect(submitButton).toBeEnabled();
  });
});
