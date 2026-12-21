import { type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/api';
import {
  SOLICITACOES_QUERY_KEY,
  useSolicitacaoDetalhes,
  useSolicitacoes,
  useSolicitarInscricao,
  type PaginationMeta,
  type SolicitarInscricaoData,
  type SolicitacaoInscricao,
  type SolicitacoesListResponse,
} from './useSolicitacoes';

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

function makeSolicitacao(
  overrides: Partial<SolicitacaoInscricao> = {},
): SolicitacaoInscricao {
  return {
    id: 'sol_1',
    nome: 'Maria Silva',
    email: 'maria@lauf.br',
    telefone: '85999999999',
    curso: 'ENGENHARIA_DA_COMPUTACAO',
    genero: 'FEMININO',
    matricula: '12345678',
    cargoPretendido: 'ALUNO',
    status: 'PENDENTE',
    criadoEm: '2026-12-20T12:00:00.000Z',
    ...overrides,
  };
}

function makeListResponse(
  data: SolicitacaoInscricao[],
  metaOverrides: Partial<PaginationMeta> = {},
): SolicitacoesListResponse {
  return {
    data,
    meta: {
      total: data.length,
      page: 1,
      limit: 10,
      totalPages: 1,
      ...metaOverrides,
    },
  };
}

function makeAxiosError(status: number, message?: string | string[]) {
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

function makeInscricaoPayload(
  overrides: Partial<SolicitarInscricaoData> = {},
): SolicitarInscricaoData {
  return {
    nome: 'Maria Silva',
    email: 'maria@lauf.br',
    matricula: '12345678',
    telefone: '85999999999',
    curso: 'ENGENHARIA_DA_COMPUTACAO',
    cargoPretendido: 'ALUNO',
    genero: 'FEMININO',
    ...overrides,
  };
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

describe('useSolicitacoes hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('deve buscar GET /usuarios/solicitacoes com filtros/paginação, armazenar em cache e reutilizar dentro do staleTime', async () => {
    const response = makeListResponse([makeSolicitacao()], {
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    vi.mocked(api.get).mockResolvedValueOnce({ data: response });

    const { queryClient, Wrapper } = createWrapper();
    const firstMount = renderHook(
      () => useSolicitacoes({ status: 'PENDENTE', page: 1, limit: 10 }),
      { wrapper: Wrapper },
    );

    expect(firstMount.result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(firstMount.result.current.isLoading).toBe(false);
    });

    expect(firstMount.result.current.solicitacoes).toEqual(response.data);
    expect(firstMount.result.current.meta).toEqual(response.meta);
    expect(firstMount.result.current.error).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes', {
      params: { status: 'PENDENTE', page: 1, limit: 10 },
    });
    expect(
      queryClient.getQueryData([
        ...SOLICITACOES_QUERY_KEY,
        { status: 'PENDENTE', page: 1, limit: 10 },
      ]),
    ).toEqual(response);

    firstMount.unmount();

    const secondMount = renderHook(
      () => useSolicitacoes({ status: 'PENDENTE', page: 1, limit: 10 }),
      { wrapper: Wrapper },
    );
    expect(secondMount.result.current.isLoading).toBe(false);
    expect(secondMount.result.current.solicitacoes).toEqual(response.data);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('deve omitir status dos params HTTP quando status for undefined mantendo a query key estruturada', async () => {
    const response = makeListResponse(
      [makeSolicitacao({ status: 'APROVADA' })],
      { total: 12, page: 2, limit: 5, totalPages: 3 },
    );
    vi.mocked(api.get).mockResolvedValueOnce({ data: response });

    const { queryClient, Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useSolicitacoes({ status: undefined, page: 2, limit: 5 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes', {
      params: { page: 2, limit: 5 },
    });
    expect(
      queryClient.getQueryData([
        ...SOLICITACOES_QUERY_KEY,
        { status: undefined, page: 2, limit: 5 },
      ]),
    ).toEqual(response);
  });

  it('deve expor erro de string, array do NestJS e fallback quando GET /usuarios/solicitacoes falhar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get)
      .mockRejectedValueOnce(makeAxiosError(500, 'Falha interna na listagem.'))
      .mockRejectedValueOnce(
        makeAxiosError(400, ['Status inválido.', 'Página inválida.']),
      )
      .mockRejectedValueOnce(new Error('Network down'));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useSolicitacoes({ status: 'PENDENTE', page: 1, limit: 10 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.error).toBe('Falha interna na listagem.');
    });
    expect(result.current.solicitacoes).toEqual([]);
    expect(result.current.meta).toBeNull();

    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => {
      expect(result.current.error).toBe('Status inválido., Página inválida.');
    });

    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => {
      expect(result.current.error).toBe('Erro ao buscar solicitações.');
    });
  });

  it('useSolicitacaoDetalhes(undefined) deve respeitar enabled: false e não disparar api.get', () => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSolicitacaoDetalhes(undefined), {
      wrapper: Wrapper,
    });

    expect(result.current.solicitacao).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('useSolicitacaoDetalhes(id) deve buscar detalhe, salvar em [solicitacoes, id] e normalizar null ou corpo vazio', async () => {
    const detalhe = makeSolicitacao({ id: 'sol_1' });
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: detalhe })
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: '' });

    const { queryClient, Wrapper } = createWrapper();

    const detalheHook = renderHook(() => useSolicitacaoDetalhes('sol_1'), {
      wrapper: Wrapper,
    });
    await waitFor(() => {
      expect(detalheHook.result.current.isLoading).toBe(false);
    });
    expect(detalheHook.result.current.solicitacao).toEqual(detalhe);
    expect(detalheHook.result.current.error).toBeNull();
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes/sol_1');
    expect(
      queryClient.getQueryData([...SOLICITACOES_QUERY_KEY, 'sol_1']),
    ).toEqual(detalhe);

    const nullHook = renderHook(() => useSolicitacaoDetalhes('sol_null'), {
      wrapper: Wrapper,
    });
    await waitFor(() => {
      expect(nullHook.result.current.isLoading).toBe(false);
    });
    expect(nullHook.result.current.solicitacao).toBeNull();
    expect(nullHook.result.current.error).toBeNull();
    expect(
      queryClient.getQueryData([...SOLICITACOES_QUERY_KEY, 'sol_null']),
    ).toBeNull();

    const emptyBodyHook = renderHook(
      () => useSolicitacaoDetalhes('sol_vazio'),
      { wrapper: Wrapper },
    );
    await waitFor(() => {
      expect(emptyBodyHook.result.current.isLoading).toBe(false);
    });
    expect(emptyBodyHook.result.current.solicitacao).toBeNull();
    expect(emptyBodyHook.result.current.error).toBeNull();
    expect(
      queryClient.getQueryData([...SOLICITACOES_QUERY_KEY, 'sol_vazio']),
    ).toBeNull();
  });

  it('useSolicitacaoDetalhes(id) deve expor mensagem da API e fallback quando GET falhar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get)
      .mockRejectedValueOnce(makeAxiosError(403, 'Acesso restrito.'))
      .mockRejectedValueOnce(new Error('Timeout'));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSolicitacaoDetalhes('sol_1'), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).toBe('Acesso restrito.');
    });
    expect(result.current.solicitacao).toBeNull();

    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.error).toBe(
        'Erro ao carregar detalhes da solicitação.',
      );
    });
  });

  it('useSolicitarInscricao() deve chamar apenas POST /auth/solicitar-inscricao sem GET e propagar erros tipados', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const payload = makeInscricaoPayload();
    vi.mocked(api.post)
      .mockResolvedValueOnce({
        data: { message: 'Solicitação criada com sucesso.', id: 'sol_99' },
      })
      .mockRejectedValueOnce(
        makeAxiosError(
          400,
          'Já existe uma solicitação com este e-mail ou matrícula.',
        ),
      )
      .mockRejectedValueOnce(
        makeAxiosError(400, ['E-mail inválido.', 'Telefone inválido.']),
      )
      .mockRejectedValueOnce(new Error('Network error'));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSolicitarInscricao(), {
      wrapper: Wrapper,
    });

    expect(api.get).not.toHaveBeenCalled();

    await act(async () => {
      const response = await result.current.solicitarInscricao(payload);
      expect(response).toEqual({
        message: 'Solicitação criada com sucesso.',
        id: 'sol_99',
      });
    });

    expect(api.post).toHaveBeenCalledWith('/auth/solicitar-inscricao', payload);
    expect(api.get).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();

    await act(async () => {
      await expect(result.current.solicitarInscricao(payload)).rejects.toThrow(
        'Já existe uma solicitação com este e-mail ou matrícula.',
      );
    });
    await waitFor(() => {
      expect(result.current.error).toBe(
        'Já existe uma solicitação com este e-mail ou matrícula.',
      );
    });

    await act(async () => {
      await expect(result.current.solicitarInscricao(payload)).rejects.toThrow(
        'E-mail inválido., Telefone inválido.',
      );
    });
    await waitFor(() => {
      expect(result.current.error).toBe('E-mail inválido., Telefone inválido.');
    });

    await act(async () => {
      await expect(result.current.solicitarInscricao(payload)).rejects.toThrow(
        'Ocorreu um erro ao processar sua solicitação. Verifique os dados e tente novamente.',
      );
    });
    await waitFor(() => {
      expect(result.current.error).toBe(
        'Ocorreu um erro ao processar sua solicitação. Verifique os dados e tente novamente.',
      );
    });

    expect(api.get).not.toHaveBeenCalled();
  });

  it('aprovarSolicitacao e reprovarSolicitacao devem invalidar SOLICITACOES_QUERY_KEY sincronizando listagem e detalhes', async () => {
    let statusSol1: SolicitacaoInscricao['status'] = 'PENDENTE';
    let statusSol2: SolicitacaoInscricao['status'] = 'PENDENTE';

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/usuarios/solicitacoes') {
        const pendentes = [
          makeSolicitacao({ id: 'sol_1', status: statusSol1 }),
          makeSolicitacao({ id: 'sol_2', nome: 'João Souza', status: statusSol2 }),
        ].filter((item) => item.status === 'PENDENTE');
        return { data: makeListResponse(pendentes) };
      }
      if (url === '/usuarios/solicitacoes/sol_1') {
        return { data: makeSolicitacao({ id: 'sol_1', status: statusSol1 }) };
      }
      if (url === '/usuarios/solicitacoes/sol_2') {
        return {
          data: makeSolicitacao({
            id: 'sol_2',
            nome: 'João Souza',
            status: statusSol2,
          }),
        };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    vi.mocked(api.patch).mockImplementation(async (url: string) => {
      if (url === '/auth/solicitacoes/sol_1/aprovar') {
        statusSol1 = 'APROVADA';
        return { data: { message: 'Solicitação aprovada.' } };
      }
      if (url === '/auth/solicitacoes/sol_2/rejeitar') {
        statusSol2 = 'REJEITADA';
        return { data: { message: 'Solicitação rejeitada', id: 'sol_2' } };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    const { queryClient, Wrapper } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(
      () => ({
        lista: useSolicitacoes({ status: 'PENDENTE', page: 1, limit: 10 }),
        detalhe1: useSolicitacaoDetalhes('sol_1'),
        detalhe2: useSolicitacaoDetalhes('sol_2'),
      }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.lista.solicitacoes).toHaveLength(2);
      expect(result.current.detalhe1.solicitacao?.status).toBe('PENDENTE');
      expect(result.current.detalhe2.solicitacao?.status).toBe('PENDENTE');
    });

    await act(async () => {
      const res = await result.current.lista.aprovarSolicitacao('sol_1');
      expect(res).toEqual({ message: 'Solicitação aprovada.' });
    });

    expect(api.patch).toHaveBeenCalledWith('/auth/solicitacoes/sol_1/aprovar');
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: SOLICITACOES_QUERY_KEY,
    });

    await waitFor(() => {
      expect(result.current.lista.solicitacoes).toHaveLength(1);
      expect(result.current.lista.solicitacoes[0]?.id).toBe('sol_2');
      expect(result.current.detalhe1.solicitacao?.status).toBe('APROVADA');
    });

    await act(async () => {
      const res = await result.current.detalhe2.reprovarSolicitacao('sol_2');
      expect(res).toEqual({ message: 'Solicitação rejeitada', id: 'sol_2' });
    });

    expect(api.patch).toHaveBeenCalledWith('/auth/solicitacoes/sol_2/rejeitar');

    await waitFor(() => {
      expect(result.current.lista.solicitacoes).toHaveLength(0);
      expect(result.current.detalhe2.solicitacao?.status).toBe('REJEITADA');
    });
  });

  it('deve propagar erros de aprovar/reprovar via mutateAsync, expor actionError e não disparar refetch extra', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockResolvedValueOnce({
      data: makeListResponse([makeSolicitacao()]),
    });
    vi.mocked(api.patch)
      .mockRejectedValueOnce(
        makeAxiosError(400, 'Esta solicitação já foi processada.'),
      )
      .mockRejectedValueOnce(new Error('Erro de rede'))
      .mockRejectedValueOnce(
        makeAxiosError(400, ['Erro 1.', 'Erro 2.']),
      )
      .mockRejectedValueOnce(new Error('Erro de rede'));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useSolicitacoes({ status: 'PENDENTE', page: 1, limit: 10 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(api.get).toHaveBeenCalledTimes(1);

    await act(async () => {
      await expect(
        result.current.aprovarSolicitacao('sol_1'),
      ).rejects.toThrow('Esta solicitação já foi processada.');
    });

    await waitFor(() => {
      expect(result.current.actionError).toBe(
        'Esta solicitação já foi processada.',
      );
      expect(result.current.isApproving).toBe(false);
      expect(result.current.isMutating).toBe(false);
    });

    await act(async () => {
      await expect(
        result.current.aprovarSolicitacao('sol_1'),
      ).rejects.toThrow('Erro ao aprovar solicitação.');
    });

    await waitFor(() => {
      expect(result.current.actionError).toBe('Erro ao aprovar solicitação.');
    });

    await act(async () => {
      await expect(
        result.current.reprovarSolicitacao('sol_1'),
      ).rejects.toThrow('Erro 1., Erro 2.');
    });

    await waitFor(() => {
      expect(result.current.actionError).toBe('Erro 1., Erro 2.');
      expect(result.current.isRejecting).toBe(false);
      expect(result.current.isMutating).toBe(false);
    });

    await act(async () => {
      await expect(
        result.current.reprovarSolicitacao('sol_1'),
      ).rejects.toThrow('Erro ao reprovar solicitação.');
    });

    await waitFor(() => {
      expect(result.current.actionError).toBe('Erro ao reprovar solicitação.');
    });

    act(() => {
      result.current.resetActionError();
    });

    await waitFor(() => {
      expect(result.current.actionError).toBeNull();
    });

    expect(api.get).toHaveBeenCalledTimes(1);
  });
});
