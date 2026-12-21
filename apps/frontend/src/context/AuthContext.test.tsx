import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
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
});
