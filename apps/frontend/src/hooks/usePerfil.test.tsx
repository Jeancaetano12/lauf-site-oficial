import { type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { Cargo, Curso, Genero, type UsuarioResumo } from '@lauf/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { PERFIL_QUERY_KEY, usePerfil } from './usePerfil';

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
    nome: 'Atleta Teste',
    email: 'atleta@lauf.com',
    matricula: '12345678',
    telefone: '85999999999',
    cargo: Cargo.ALUNO,
    curso: Curso.ENGENHARIA_DA_COMPUTACAO,
    genero: Genero.MASCULINO,
    ...overrides,
  };
}

function makeAxiosStatusError(status: number, message?: string | string[]) {
  const headers = new AxiosHeaders();
  return new AxiosError(
    `Request failed with status ${status}`,
    status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
    { headers },
    undefined,
    {
      data: message !== undefined ? { message } : {},
      status,
      statusText: `HTTP ${status}`,
      headers,
      config: { headers },
    },
  );
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 1000 * 60 * 5,
      },
    },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }

  return { queryClient, Wrapper };
}

describe('usePerfil', () => {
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

  it('deve buscar GET /usuarios/me, armazenar em PERFIL_QUERY_KEY e reutilizar cache dentro do staleTime', async () => {
    const usuario = makeUsuario();
    vi.mocked(api.get).mockResolvedValueOnce({ data: usuario });

    const { queryClient, Wrapper } = createWrapper();
    const firstMount = renderHook(() => usePerfil(), { wrapper: Wrapper });

    expect(firstMount.result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(firstMount.result.current.isLoading).toBe(false);
    });

    expect(firstMount.result.current.perfil).toEqual(usuario);
    expect(firstMount.result.current.isError).toBe(false);
    expect(firstMount.result.current.queryError).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/usuarios/me');
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toEqual(usuario);

    firstMount.unmount();

    const secondMount = renderHook(() => usePerfil(), { wrapper: Wrapper });
    expect(secondMount.result.current.isLoading).toBe(false);
    expect(secondMount.result.current.perfil).toEqual(usuario);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('deve expor isError e queryError quando GET /usuarios/me falhar e permitir refetch', async () => {
    const usuario = makeUsuario();
    vi.mocked(api.get)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ data: usuario });

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => usePerfil(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.perfil).toBeNull();
    expect(result.current.queryError).toBe('Erro ao carregar os dados do perfil.');

    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(false);
    });

    expect(result.current.perfil).toEqual(usuario);
    expect(result.current.queryError).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('deve enviar PATCH /usuarios/me parcial, atualizar cache [perfil] e chamar updateUser no AuthContext', async () => {
    const usuarioInicial = makeUsuario();
    const usuarioAtualizado = makeUsuario({
      nome: 'Atleta Atualizado',
      telefone: '85988887777',
    });

    vi.mocked(api.get).mockResolvedValueOnce({ data: usuarioInicial });
    vi.mocked(api.patch).mockResolvedValueOnce({ data: usuarioAtualizado });

    const { queryClient, Wrapper } = createWrapper();
    const { result } = renderHook(() => usePerfil(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      const res = await result.current.atualizarPerfil({
        nome: 'Atleta Atualizado',
        telefone: '85988887777',
      });
      expect(res).toEqual(usuarioAtualizado);
    });

    expect(api.patch).toHaveBeenCalledWith('/usuarios/me', {
      nome: 'Atleta Atualizado',
      telefone: '85988887777',
    });
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toEqual(usuarioAtualizado);
    await waitFor(() => {
      expect(result.current.perfil).toEqual(usuarioAtualizado);
    });
    expect(updateUserMock).toHaveBeenCalledTimes(1);
    expect(updateUserMock).toHaveBeenCalledWith(usuarioAtualizado);
    expect(result.current.isConflictError).toBe(false);
    expect(result.current.updateError).toBeNull();
  });

  it('deve detectar erro 409 Conflict com mensagem específica e tratar erro 400 em array sem usar any', async () => {
    const usuarioInicial = makeUsuario();
    vi.mocked(api.get).mockResolvedValueOnce({ data: usuarioInicial });
    vi.mocked(api.patch)
      .mockRejectedValueOnce(makeAxiosStatusError(409))
      .mockRejectedValueOnce(
        makeAxiosStatusError(409, 'Telefone já vinculado a outro atleta.'),
      )
      .mockRejectedValueOnce(
        makeAxiosStatusError(400, [
          'O nome é obrigatório.',
          'O telefone deve conter apenas números.',
        ]),
      );

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => usePerfil(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await expect(
        result.current.atualizarPerfil({ telefone: '85977776666' }),
      ).rejects.toThrow('Este telefone já está em uso por outro usuário.');
    });

    await waitFor(() => {
      expect(result.current.isConflictError).toBe(true);
      expect(result.current.updateError).toBe(
        'Este telefone já está em uso por outro usuário.',
      );
    });

    await act(async () => {
      await expect(
        result.current.atualizarPerfil({ telefone: '85977775555' }),
      ).rejects.toThrow('Telefone já vinculado a outro atleta.');
    });

    await waitFor(() => {
      expect(result.current.isConflictError).toBe(true);
      expect(result.current.updateError).toBe(
        'Telefone já vinculado a outro atleta.',
      );
    });

    await act(async () => {
      await expect(
        result.current.atualizarPerfil({ nome: '' }),
      ).rejects.toThrow(
        'O nome é obrigatório., O telefone deve conter apenas números.',
      );
    });

    await waitFor(() => {
      expect(result.current.isConflictError).toBe(false);
      expect(result.current.updateError).toBe(
        'O nome é obrigatório., O telefone deve conter apenas números.',
      );
    });

    act(() => {
      result.current.resetUpdateError();
    });

    await waitFor(() => {
      expect(result.current.updateError).toBeNull();
      expect(result.current.isConflictError).toBe(false);
    });
  });

  it('deve executar queryClient.clear() em sair e encerrarTodasSessoes mesmo se logoff falhar', async () => {
    const usuario = makeUsuario();
    vi.mocked(api.get).mockResolvedValue({ data: usuario });

    const { queryClient, Wrapper } = createWrapper();
    const clearSpy = vi.spyOn(queryClient, 'clear');

    const { result } = renderHook(() => usePerfil(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.perfil).toEqual(usuario);
    });

    await act(async () => {
      await result.current.sair();
    });

    expect(logoutMock).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toBeUndefined();

    queryClient.setQueryData(PERFIL_QUERY_KEY, usuario);
    logoffMock.mockRejectedValueOnce(new Error('Falha de rede no logoff'));

    await act(async () => {
      await expect(result.current.encerrarTodasSessoes()).rejects.toThrow(
        'Falha de rede no logoff',
      );
    });

    expect(logoffMock).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(PERFIL_QUERY_KEY)).toBeUndefined();
  });
});
