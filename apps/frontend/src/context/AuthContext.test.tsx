import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { useState } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cargo, Curso, Genero, type UsuarioResumo } from '@lauf/shared';
import ProtectedRoute from '../components/ProtectedRoute';
import { api, setSessionExpiredCallback } from '../services/api';
import { AuthProvider, useAuth } from './AuthContext';

const MOCK_USUARIO: UsuarioResumo = {
  id: 'usr_1234567890abcdef',
  nome: 'Atleta Teste',
  email: 'atleta@lauf.com',
  matricula: '12345678',
  telefone: '85999999999',
  cargo: Cargo.ALUNO,
  genero: Genero.MASCULINO,
  curso: Curso.ENGENHARIA_DA_COMPUTACAO,
};

const USUARIO_ATUALIZADO: UsuarioResumo = {
  ...MOCK_USUARIO,
  nome: 'Atleta Atualizado',
  telefone: '85988887777',
  curso: Curso.JOGOS_DIGITAIS,
  genero: Genero.FEMININO,
};

function createAxiosError(
  status: number | null,
  config: InternalAxiosRequestConfig,
): AxiosError {
  if (status === null) {
    return new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
  }

  return new AxiosError(
    `Request failed with status code ${status}`,
    status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
    config,
    undefined,
    {
      status,
      statusText: `HTTP ${status}`,
      headers: new AxiosHeaders(),
      config,
      data: { message: `Erro ${status}` },
    },
  );
}

function createOkResponse<T>(
  data: T,
  config: InternalAxiosRequestConfig,
): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  };
}

function PaginaProtegidaComFormulario() {
  const { user, logout, logoff, updateUser } = useAuth();
  const [rascunho, setRascunho] = useState('');
  const [erroRequisicao, setErroRequisicao] = useState<string | null>(null);

  const handleCarregarAulas = async () => {
    try {
      await api.get('/aulas');
      setErroRequisicao(null);
    } catch {
      setErroRequisicao('Falha temporária ao carregar aulas');
    }
  };

  return (
    <div>
      <span data-testid="usuario-atual">
        {user
          ? `${user.sub}|${user.nome}|${user.telefone}|${user.curso}|${user.genero}`
          : ''}
      </span>
      <label htmlFor="rascunho-aula">Observações da aula</label>
      <input
        id="rascunho-aula"
        type="text"
        value={rascunho}
        onChange={(event) => setRascunho(event.target.value)}
      />
      <button type="button" onClick={handleCarregarAulas}>
        Carregar aulas
      </button>
      <button type="button" onClick={() => updateUser(USUARIO_ATUALIZADO)}>
        Atualizar usuário
      </button>
      <button type="button" onClick={logout}>
        Sair
      </button>
      <button type="button" onClick={logoff}>
        Encerrar todas
      </button>
      {erroRequisicao ? <p role="alert">{erroRequisicao}</p> : null}
    </div>
  );
}

function PainelAutenticacaoLogin() {
  const { user, isAuthenticated, isLoading, login } = useAuth();
  const [statusLogin, setStatusLogin] = useState<string>('ocioso');

  const handleExecutarLogin = async () => {
    try {
      await login('12345678', 'senha123');
      setStatusLogin('sucesso');
    } catch (error) {
      setStatusLogin(
        error instanceof Error ? error.message : 'Erro desconhecido',
      );
    }
  };

  return (
    <div>
      <div>Tela de Login</div>
      <span data-testid="auth-loading">{String(isLoading)}</span>
      <span data-testid="auth-authenticated">{String(isAuthenticated)}</span>
      <span data-testid="auth-user-sub">{user?.sub ?? 'null'}</span>
      <span data-testid="status-login">{statusLogin}</span>
      <button type="button" onClick={handleExecutarLogin}>
        Executar login
      </button>
      <Link to="/aulas">Ir para aulas</Link>
    </div>
  );
}

function renderAuthIntegrado() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/aulas']}>
        <Routes>
          <Route path="/login" element={<div>Tela de Login</div>} />
          <Route
            path="/aulas"
            element={
              <ProtectedRoute>
                <PaginaProtegidaComFormulario />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

function renderAuthComRotaLogin() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/aulas']}>
        <Routes>
          <Route path="/login" element={<PainelAutenticacaoLogin />} />
          <Route
            path="/aulas"
            element={
              <ProtectedRoute>
                <PaginaProtegidaComFormulario />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('AuthProvider + ProtectedRoute integração', () => {
  const originalAdapter = api.defaults.adapter;

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    setSessionExpiredCallback(null);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function mockSessaoInicialELogout() {
    return vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/validar-sessao') {
        return createOkResponse(
          { usuario: MOCK_USUARIO },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      if (url === '/auth/logout') {
        return createOkResponse(
          { ok: true },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      if (url === '/auth/logoff') {
        return createOkResponse(
          { ok: true },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      throw new Error(`POST inesperado em api.post: ${url}`);
    });
  }

  it('deve preservar o formulário em preenchimento na rota protegida quando o refresh falhar por erro 503 transitório', async () => {
    vi.useFakeTimers();
    mockSessaoInicialELogout();

    api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
      throw createAxiosError(401, config);
    });

    const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(async () => {
      throw createAxiosError(503, {
        headers: new AxiosHeaders(),
      } as InternalAxiosRequestConfig);
    });

    renderAuthIntegrado();

    // Avança microtasks da checagem inicial de sessão
    await act(async () => {
      await Promise.resolve();
    });

    const input = screen.getByLabelText('Observações da aula') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Treino intervalado 5km' } });
    fireEvent.click(screen.getByRole('button', { name: 'Carregar aulas' }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(refreshSpy).toHaveBeenCalledTimes(3);
    expect(screen.getByLabelText('Observações da aula')).toBeInTheDocument();
    expect((screen.getByLabelText('Observações da aula') as HTMLInputElement).value).toBe(
      'Treino intervalado 5km',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Falha temporária ao carregar aulas',
    );
    expect(screen.queryByText('Tela de Login')).not.toBeInTheDocument();
  });

  it('deve preservar o formulário em preenchimento na rota protegida quando o refresh falhar por erro de rede', async () => {
    vi.useFakeTimers();
    mockSessaoInicialELogout();

    api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
      throw createAxiosError(401, config);
    });

    const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(async () => {
      throw createAxiosError(null, {
        headers: new AxiosHeaders(),
      } as InternalAxiosRequestConfig);
    });

    renderAuthIntegrado();

    await act(async () => {
      await Promise.resolve();
    });

    const input = screen.getByLabelText('Observações da aula') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Anotação preservada offline' } });
    fireEvent.click(screen.getByRole('button', { name: 'Carregar aulas' }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(refreshSpy).toHaveBeenCalledTimes(3);
    expect((screen.getByLabelText('Observações da aula') as HTMLInputElement).value).toBe(
      'Anotação preservada offline',
    );
    expect(screen.queryByText('Tela de Login')).not.toBeInTheDocument();
  });

  it.each([401, 403])(
    'deve limpar o usuário e redirecionar via ProtectedRoute para /login quando o refresh retornar %i definitivo',
    async (statusDefinitivo) => {
      const initialHref = window.location.href;
      mockSessaoInicialELogout();

      api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
        throw createAxiosError(401, config);
      });

      const refreshSpy = vi.spyOn(axios, 'post').mockRejectedValueOnce(
        createAxiosError(statusDefinitivo, {
          headers: new AxiosHeaders(),
        } as InternalAxiosRequestConfig),
      );

      renderAuthIntegrado();

      const input = await screen.findByLabelText('Observações da aula');
      fireEvent.change(input, { target: { value: 'Texto antes da expiração' } });
      fireEvent.click(screen.getByRole('button', { name: 'Carregar aulas' }));

      expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
      expect(screen.queryByLabelText('Observações da aula')).not.toBeInTheDocument();
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(window.location.href).toBe(initialHref);
    },
  );

  it('deve chamar POST /auth/logout, limpar user e redirecionar via ProtectedRoute para /login sem alterar location.href', async () => {
    const initialHref = window.location.href;
    const apiPostSpy = mockSessaoInicialELogout();

    renderAuthIntegrado();

    await screen.findByLabelText('Observações da aula');
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledWith('/auth/logout');
    });

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
    expect(screen.queryByLabelText('Observações da aula')).not.toBeInTheDocument();
    expect(window.location.href).toBe(initialHref);
  });

  it('deve atualizar user via updateUser preservando sub: usuario.id e mantendo sessão autenticada', async () => {
    mockSessaoInicialELogout();

    renderAuthIntegrado();

    await screen.findByLabelText('Observações da aula');
    expect(screen.getByTestId('usuario-atual')).toHaveTextContent(
      'usr_1234567890abcdef|Atleta Teste|85999999999|ENGENHARIA_DA_COMPUTACAO|MASCULINO',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Atualizar usuário' }));

    expect(screen.getByTestId('usuario-atual')).toHaveTextContent(
      'usr_1234567890abcdef|Atleta Atualizado|85988887777|JOGOS_DIGITAIS|FEMININO',
    );
    expect(screen.queryByText('Tela de Login')).not.toBeInTheDocument();
  });

  it('deve chamar POST /auth/logoff, limpar user e redirecionar via ProtectedRoute para /login sem alterar location.href', async () => {
    const initialHref = window.location.href;
    const apiPostSpy = mockSessaoInicialELogout();

    renderAuthIntegrado();

    await screen.findByLabelText('Observações da aula');
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar todas' }));

    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledWith('/auth/logoff');
    });

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
    expect(screen.queryByLabelText('Observações da aula')).not.toBeInTheDocument();
    expect(window.location.href).toBe(initialHref);
  });

  it('deve garantir limpeza de user e redirecionamento para /login mesmo quando POST /auth/logoff falhar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const apiPostSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/validar-sessao') {
        return createOkResponse(
          { usuario: MOCK_USUARIO },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      if (url === '/auth/logoff') {
        throw createAxiosError(500, {
          headers: new AxiosHeaders(),
        } as InternalAxiosRequestConfig);
      }

      throw new Error(`POST inesperado em api.post: ${url}`);
    });

    renderAuthIntegrado();

    await screen.findByLabelText('Observações da aula');
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar todas' }));

    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledWith('/auth/logoff');
    });

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
    expect(screen.queryByLabelText('Observações da aula')).not.toBeInTheDocument();
  });

  it.each([
    { descricao: 'erro 401', status: 401 as number | null },
    { descricao: 'erro de rede', status: null as number | null },
  ])(
    'deve manter user null, finalizar isLoading e redirecionar para /login quando /auth/validar-sessao falhar com $descricao',
    async ({ status }) => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});

      const apiPostSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
        if (url === '/auth/validar-sessao') {
          throw createAxiosError(status, {
            headers: new AxiosHeaders(),
          } as InternalAxiosRequestConfig);
        }

        throw new Error(`POST inesperado em api.post: ${url}`);
      });

      renderAuthComRotaLogin();

      expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
      await waitFor(() => {
        expect(apiPostSpy).toHaveBeenCalledWith('/auth/validar-sessao');
      });
      expect(screen.getByTestId('auth-loading')).toHaveTextContent('false');
      expect(screen.getByTestId('auth-authenticated')).toHaveTextContent('false');
      expect(screen.getByTestId('auth-user-sub')).toHaveTextContent('null');
      expect(screen.queryByLabelText('Observações da aula')).not.toBeInTheDocument();
    },
  );

  it('deve manter user null, finalizar isLoading e redirecionar para /login quando /auth/validar-sessao responder 200 sem usuario', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const apiPostSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/validar-sessao') {
        return createOkResponse(
          {},
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      throw new Error(`POST inesperado em api.post: ${url}`);
    });

    renderAuthComRotaLogin();

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledWith('/auth/validar-sessao');
    });
    expect(screen.getByTestId('auth-loading')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-user-sub')).toHaveTextContent('null');
  });

  it('deve enviar POST /auth/login com credenciais, popular user com sub: usuario.id e liberar rota protegida em sucesso', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const apiPostSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/validar-sessao') {
        return createOkResponse(
          { usuario: null },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      if (url === '/auth/login') {
        return createOkResponse(
          { usuario: MOCK_USUARIO },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      throw new Error(`POST inesperado em api.post: ${url}`);
    });

    renderAuthComRotaLogin();

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Executar login' }));

    await waitFor(() => {
      expect(screen.getByTestId('status-login')).toHaveTextContent('sucesso');
    });

    expect(apiPostSpy).toHaveBeenCalledWith('/auth/login', {
      matricula: '12345678',
      senha: 'senha123',
    });
    expect(screen.getByTestId('auth-loading')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-authenticated')).toHaveTextContent('true');
    expect(screen.getByTestId('auth-user-sub')).toHaveTextContent(
      MOCK_USUARIO.id,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Ir para aulas' }));

    expect(
      await screen.findByLabelText('Observações da aula'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('usuario-atual')).toHaveTextContent(
      `${MOCK_USUARIO.id}|${MOCK_USUARIO.nome}`,
    );
  });

  it('deve propagar erro ao chamador e manter user null e isLoading false quando POST /auth/login falhar com 401', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const apiPostSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/validar-sessao') {
        return createOkResponse(
          { usuario: null },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      if (url === '/auth/login') {
        throw createAxiosError(401, {
          headers: new AxiosHeaders(),
        } as InternalAxiosRequestConfig);
      }

      throw new Error(`POST inesperado em api.post: ${url}`);
    });

    renderAuthComRotaLogin();

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Executar login' }));

    await waitFor(() => {
      expect(screen.getByTestId('status-login')).toHaveTextContent(
        'Request failed with status code 401',
      );
    });

    expect(apiPostSpy).toHaveBeenCalledWith('/auth/login', {
      matricula: '12345678',
      senha: 'senha123',
    });
    expect(screen.getByTestId('auth-loading')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-user-sub')).toHaveTextContent('null');
  });

  it('deve garantir limpeza de user no finally e redirecionamento para /login sem alterar location.href quando POST /auth/logout falhar', async () => {
    const initialHref = window.location.href;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const apiPostSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/auth/validar-sessao') {
        return createOkResponse(
          { usuario: MOCK_USUARIO },
          { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        );
      }

      if (url === '/auth/logout') {
        throw createAxiosError(500, {
          headers: new AxiosHeaders(),
        } as InternalAxiosRequestConfig);
      }

      throw new Error(`POST inesperado em api.post: ${url}`);
    });

    renderAuthComRotaLogin();

    await screen.findByLabelText('Observações da aula');
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledWith('/auth/logout');
    });

    expect(await screen.findByText('Tela de Login')).toBeInTheDocument();
    expect(screen.getByTestId('auth-authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-user-sub')).toHaveTextContent('null');
    expect(screen.queryByLabelText('Observações da aula')).not.toBeInTheDocument();
    expect(window.location.href).toBe(initialHref);
  });
});
