import { type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/api';
import {
  type Aula,
  type CriarAulaDTO,
  type Professor,
  useAulaDetalhes,
  useAulas,
} from './useAulas';

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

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

function makeAula(overrides: Partial<Aula> = {}): Aula {
  return {
    id: 'aula_1',
    titulo: 'Anatomia Aplicada',
    local: 'Sala 101',
    descricao: 'Aula inaugural',
    status: 'AGENDADA',
    dataHora: '2026-12-20T10:00:00.000Z',
    professor: {
      id: 'prof_1',
      nome: 'Dr. Silva',
    },
    ...overrides,
  };
}

function makeValidationAxiosError(message: string | string[]) {
  const headers = new AxiosHeaders();
  return new AxiosError(
    'Validation failed',
    'ERR_BAD_REQUEST',
    { headers },
    undefined,
    {
      data: { message },
      status: 400,
      statusText: 'Bad Request',
      headers,
      config: { headers },
    },
  );
}

function makeApiAxiosError(status: number, message: string | string[]) {
  const headers = new AxiosHeaders();
  return new AxiosError(
    `Request failed with status code ${status}`,
    status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
    { headers },
    undefined,
    {
      data: { message },
      status,
      statusText: `HTTP ${status}`,
      headers,
      config: { headers },
    },
  );
}

describe('useAulas', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });
  it('deve buscar aulas na montagem inicial e reutilizar o cache do QueryClient em nova montagem dentro do staleTime', async () => {
    const aulasMock: Aula[] = [makeAula()];
    vi.mocked(api.get).mockResolvedValueOnce({ data: aulasMock });

    const { Wrapper } = createWrapper();

    const firstMount = renderHook(() => useAulas(), { wrapper: Wrapper });

    expect(firstMount.result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(firstMount.result.current.isLoading).toBe(false);
    });

    expect(firstMount.result.current.aulas).toEqual(aulasMock);
    expect(firstMount.result.current.error).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/aulas');

    firstMount.unmount();

    const secondMount = renderHook(() => useAulas(), { wrapper: Wrapper });

    expect(secondMount.result.current.isLoading).toBe(false);
    expect(secondMount.result.current.aulas).toEqual(aulasMock);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('deve enviar POST /aulas em criarAula e invalidar a query de aulas disparando refetch automático', async () => {
    const aulaInicial = makeAula();
    const aulaCriada = makeAula({
      id: 'aula_2',
      titulo: 'Fisiologia Humana',
      local: 'Lab 2',
    });

    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: [aulaInicial] })
      .mockResolvedValueOnce({ data: [aulaInicial, aulaCriada] });
    vi.mocked(api.post).mockResolvedValueOnce({ data: aulaCriada });

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAulas(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const novaAula: CriarAulaDTO = {
      professorId: 'prof_1',
      titulo: 'Fisiologia Humana',
      local: 'Lab 2',
      descricao: 'Prática',
      status: 'AGENDADA',
      dataHora: '2026-12-21T14:00:00.000Z',
    };

    let created = false;
    await act(async () => {
      created = await result.current.criarAula(novaAula);
    });

    expect(created).toBe(true);
    expect(api.post).toHaveBeenCalledWith('/aulas', novaAula);

    await waitFor(() => {
      expect(result.current.aulas).toEqual([aulaInicial, aulaCriada]);
    });
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(result.current.isCreating).toBe(false);
  });

  it('deve concatenar erros de validação NestJS em updateAula, preencher error e limpá-lo ao concluir nova tentativa com sucesso', async () => {
    const aulaInicial = makeAula();
    const aulaAtualizada = makeAula({ titulo: 'Anatomia Avançada' });

    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: [aulaInicial] })
      .mockResolvedValueOnce({ data: [aulaAtualizada] });

    vi.mocked(api.patch)
      .mockRejectedValueOnce(
        makeValidationAxiosError([
          'titulo deve ter ao menos 3 caracteres',
          'local é obrigatório',
        ]),
      )
      .mockResolvedValueOnce({ data: aulaAtualizada });

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAulas(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const expectedError =
      'titulo deve ter ao menos 3 caracteres, local é obrigatório';

    await act(async () => {
      await expect(
        result.current.updateAula('aula_1', { id: 'aula_1', titulo: 'A' }),
      ).rejects.toThrow(expectedError);
    });

    await waitFor(() => {
      expect(result.current.error).toBe(expectedError);
    });
    expect(result.current.isUpdating).toBe(false);

    let updated = false;
    await act(async () => {
      updated = await result.current.updateAula('aula_1', {
        id: 'aula_1',
        titulo: 'Anatomia Avançada',
      });
    });

    expect(updated).toBe(true);
    expect(api.patch).toHaveBeenLastCalledWith('/aulas/aula_1', {
      id: 'aula_1',
      titulo: 'Anatomia Avançada',
    });

    await waitFor(() => {
      expect(result.current.error).toBeNull();
      expect(result.current.aulas).toEqual([aulaAtualizada]);
    });
  });

  it('deve enviar PATCH /aulas/:id com status CANCELADA em cancelarAula e invalidar listagem e detalhes da aula', async () => {
    const aulaAgendada = makeAula({ status: 'AGENDADA' });
    const aulaCancelada = makeAula({ status: 'CANCELADA' });

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/aulas') {
        const isAfterCancel = vi.mocked(api.patch).mock.calls.length > 0;
        return { data: [isAfterCancel ? aulaCancelada : aulaAgendada] };
      }
      if (url === '/aulas/aula_1') {
        const isAfterCancel = vi.mocked(api.patch).mock.calls.length > 0;
        return { data: isAfterCancel ? aulaCancelada : aulaAgendada };
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.mocked(api.patch).mockResolvedValueOnce({ data: aulaCancelada });

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({
        aulasHook: useAulas(),
        detalhesHook: useAulaDetalhes('aula_1'),
      }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.aulasHook.isLoading).toBe(false);
      expect(result.current.detalhesHook.isLoading).toBe(false);
    });

    expect(result.current.detalhesHook.aula?.status).toBe('AGENDADA');

    let canceled = false;
    await act(async () => {
      canceled = await result.current.aulasHook.cancelarAula('aula_1');
    });

    expect(canceled).toBe(true);
    expect(api.patch).toHaveBeenCalledWith('/aulas/aula_1', {
      status: 'CANCELADA',
    });

    await waitFor(() => {
      expect(result.current.aulasHook.aulas[0]?.status).toBe('CANCELADA');
      expect(result.current.detalhesHook.aula?.status).toBe('CANCELADA');
    });
    expect(result.current.aulasHook.isCanceling).toBe(false);
    expect(result.current.aulasHook.cancelError).toBeNull();
  });

  it('deve controlar busca de professores via enableProfessores e fetchProfessores com cache compartilhado', async () => {
    const aulasMock: Aula[] = [makeAula()];
    const professoresMock: Professor[] = [
      { id: 'prof_1', nome: 'Dr. Silva' },
      { id: 'prof_2', nome: 'Dra. Costa' },
    ];

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/aulas') return { data: aulasMock };
      if (url === '/aulas/professores') return { data: professoresMock };
      throw new Error(`URL inesperada: ${url}`);
    });

    const disabledWrapper = createWrapper();
    const disabledHook = renderHook(
      () => useAulas({ enableProfessores: false }),
      { wrapper: disabledWrapper.Wrapper },
    );

    await waitFor(() => {
      expect(disabledHook.result.current.isLoading).toBe(false);
    });

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).not.toHaveBeenCalledWith('/aulas/professores');
    expect(disabledHook.result.current.professores).toEqual([]);

    await act(async () => {
      await disabledHook.result.current.fetchProfessores();
    });

    await waitFor(() => {
      expect(disabledHook.result.current.professores).toEqual(professoresMock);
    });
    expect(api.get).toHaveBeenCalledWith('/aulas/professores');

    vi.clearAllMocks();

    const enabledWrapper = createWrapper();
    const firstEnabled = renderHook(
      () => useAulas({ enableProfessores: true }),
      { wrapper: enabledWrapper.Wrapper },
    );

    await waitFor(() => {
      expect(firstEnabled.result.current.professores).toEqual(professoresMock);
    });
    expect(api.get).toHaveBeenCalledWith('/aulas/professores');

    const callsAfterFirstEnabled = vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url === '/aulas/professores').length;
    expect(callsAfterFirstEnabled).toBe(1);

    firstEnabled.unmount();

    const secondEnabled = renderHook(
      () => useAulas({ enableProfessores: true }),
      { wrapper: enabledWrapper.Wrapper },
    );

    expect(secondEnabled.result.current.professores).toEqual(professoresMock);
    const callsAfterSecondEnabled = vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url === '/aulas/professores').length;
    expect(callsAfterSecondEnabled).toBe(1);
  });

  it('deve expor mensagem da API em error quando GET /aulas falhar com AxiosError', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockRejectedValueOnce(
      makeApiAxiosError(503, 'Serviço de aulas indisponível'),
    );

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAulas(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(api.get).toHaveBeenCalledWith('/aulas');
    expect(result.current.aulas).toEqual([]);
    expect(result.current.error).toBe('Serviço de aulas indisponível');
  });

  it('deve expor fallback padrão em error quando GET /aulas falhar com erro genérico de rede', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Falha de rede'));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAulas(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(api.get).toHaveBeenCalledWith('/aulas');
    expect(result.current.aulas).toEqual([]);
    expect(result.current.error).toBe('Erro ao buscar as aulas.');
  });

  it.each([
    {
      cenario: 'mensagem da API',
      erro: makeApiAxiosError(400, 'Conflito de horário para o professor'),
      mensagemEsperada: 'Conflito de horário para o professor',
    },
    {
      cenario: 'erro genérico com fallback',
      erro: new Error('Timeout inesperado'),
      mensagemEsperada: 'Erro desconhecido ao agendar aula.',
    },
  ])(
    'deve tratar falha em criarAula ($cenario), restaurar isCreating e não disparar refetch de /aulas',
    async ({ erro, mensagemEsperada }) => {
      const aulaInicial = makeAula();
      vi.mocked(api.get).mockResolvedValueOnce({ data: [aulaInicial] });
      vi.mocked(api.post).mockRejectedValueOnce(erro);

      const { Wrapper } = createWrapper();
      const { result } = renderHook(() => useAulas(), { wrapper: Wrapper });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const novaAula: CriarAulaDTO = {
        professorId: 'prof_1',
        titulo: 'Robótica Aplicada',
        local: 'Lab 3',
        descricao: 'Sensores',
        status: 'AGENDADA',
        dataHora: '2026-12-22T15:00:00.000Z',
      };

      await act(async () => {
        await expect(result.current.criarAula(novaAula)).rejects.toThrow(
          mensagemEsperada,
        );
      });

      await waitFor(() => {
        expect(result.current.error).toBe(mensagemEsperada);
      });
      expect(result.current.isCreating).toBe(false);
      expect(api.get).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    {
      cenario: 'mensagem da API',
      erro: makeApiAxiosError(409, 'Aula já está concluída'),
      mensagemEsperada: 'Aula já está concluída',
    },
    {
      cenario: 'erro genérico com fallback',
      erro: new Error('Erro de conexão'),
      mensagemEsperada: 'Erro ao cancelar aula.',
    },
  ])(
    'deve tratar falha em cancelarAula ($cenario), expor error e cancelError, restaurar isCanceling e não disparar refetch',
    async ({ erro, mensagemEsperada }) => {
      const aulaInicial = makeAula();
      vi.mocked(api.get).mockResolvedValueOnce({ data: [aulaInicial] });
      vi.mocked(api.patch).mockRejectedValueOnce(erro);

      const { Wrapper } = createWrapper();
      const { result } = renderHook(() => useAulas(), { wrapper: Wrapper });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await expect(result.current.cancelarAula('aula_1')).rejects.toThrow(
          mensagemEsperada,
        );
      });

      await waitFor(() => {
        expect(result.current.error).toBe(mensagemEsperada);
        expect(result.current.cancelError).toBe(mensagemEsperada);
      });
      expect(result.current.isCanceling).toBe(false);
      expect(api.get).toHaveBeenCalledTimes(1);
    },
  );

  it('não deve chamar api.get em useAulaDetalhes quando id for indefinido', () => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAulaDetalhes(undefined), {
      wrapper: Wrapper,
    });

    expect(api.get).toHaveBeenCalledTimes(0);
    expect(result.current.aula).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it.each([
    {
      cenario: 'mensagem da API',
      erro: makeApiAxiosError(404, 'Aula não encontrada'),
      mensagemEsperada: 'Aula não encontrada',
    },
    {
      cenario: 'erro genérico com fallback',
      erro: new Error('Falha de rede'),
      mensagemEsperada: 'Erro ao carregar detalhes da aula.',
    },
  ])(
    'deve expor erro em useAulaDetalhes quando GET /aulas/:id falhar ($cenario)',
    async ({ erro, mensagemEsperada }) => {
      vi.mocked(api.get).mockRejectedValueOnce(erro);

      const { Wrapper } = createWrapper();
      const { result } = renderHook(() => useAulaDetalhes('aula_1'), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(api.get).toHaveBeenCalledWith('/aulas/aula_1');
      expect(result.current.aula).toBeNull();
      expect(result.current.error).toBe(mensagemEsperada);
    },
  );
});
