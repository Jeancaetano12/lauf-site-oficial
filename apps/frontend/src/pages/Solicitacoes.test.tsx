import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SOLICITACOES_QUERY_KEY,
  type PaginationMeta,
  type SolicitacaoInscricao,
  type SolicitacoesListResponse,
} from '../hooks/useSolicitacoes';
import { api } from '../services/api';
import Solicitacoes from './Solicitacoes';

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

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

function renderSolicitacoes(queryClient = createTestQueryClient()) {
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/solicitacoes']}>
          <Solicitacoes />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

describe('Solicitacoes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('deve carregar pendentes inicialmente e alternar filtros Aprovadas e Todas', async () => {
    const pendente = makeSolicitacao({
      id: 'sol_1',
      nome: 'Maria Pendente',
      status: 'PENDENTE',
    });
    const aprovada = makeSolicitacao({
      id: 'sol_2',
      nome: 'Carlos Aprovado',
      status: 'APROVADA',
    });
    const rejeitada = makeSolicitacao({
      id: 'sol_3',
      nome: 'Ana Rejeitada',
      status: 'REJEITADA',
    });

    vi.mocked(api.get).mockImplementation(async (_url, config) => {
      const params = config?.params as
        | { status?: string; page?: number; limit?: number }
        | undefined;
      if (params?.status === 'PENDENTE') {
        return { data: makeListResponse([pendente]) };
      }
      if (params?.status === 'APROVADA') {
        return { data: makeListResponse([aprovada]) };
      }
      return { data: makeListResponse([pendente, aprovada, rejeitada]) };
    });

    renderSolicitacoes();

    expect(await screen.findByText('Maria Pendente')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes', {
      params: { status: 'PENDENTE', page: 1, limit: 10 },
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Aprovadas' }));

    expect(await screen.findByText('Carlos Aprovado')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes', {
      params: { status: 'APROVADA', page: 1, limit: 10 },
    });

    await user.click(screen.getByRole('button', { name: 'Todas' }));

    expect(await screen.findByText('Ana Rejeitada')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes', {
      params: { page: 1, limit: 10 },
    });
  });

  it('deve navegar entre páginas usando Próxima e Anterior', async () => {
    const pagina1 = makeSolicitacao({ id: 'sol_p1', nome: 'Atleta Página 1' });
    const pagina2 = makeSolicitacao({ id: 'sol_p2', nome: 'Atleta Página 2' });

    vi.mocked(api.get).mockImplementation(async (_url, config) => {
      const params = config?.params as { page?: number } | undefined;
      if (params?.page === 2) {
        return {
          data: makeListResponse([pagina2], {
            total: 12,
            page: 2,
            limit: 10,
            totalPages: 2,
          }),
        };
      }
      return {
        data: makeListResponse([pagina1], {
          total: 12,
          page: 1,
          limit: 10,
          totalPages: 2,
        }),
      };
    });

    renderSolicitacoes();

    expect(await screen.findByText('Atleta Página 1')).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Anterior/i })).toBeDisabled();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Próxima/i }));

    expect(await screen.findByText('Atleta Página 2')).toBeInTheDocument();
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Próxima/i })).toBeDisabled();
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes', {
      params: { status: 'PENDENTE', page: 2, limit: 10 },
    });

    await user.click(screen.getByRole('button', { name: /Anterior/i }));

    expect(await screen.findByText('Atleta Página 1')).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
  });

  it('deve aprovar e recusar solicitações atualizando a listagem automaticamente via invalidação de cache', async () => {
    let pendentes = [
      makeSolicitacao({ id: 'sol_1', nome: 'Maria Silva', status: 'PENDENTE' }),
      makeSolicitacao({ id: 'sol_2', nome: 'João Souza', status: 'PENDENTE' }),
    ];

    vi.mocked(api.get).mockImplementation(async () => ({
      data: makeListResponse(pendentes),
    }));

    vi.mocked(api.patch).mockImplementation(async (url: string) => {
      if (url === '/auth/solicitacoes/sol_1/aprovar') {
        pendentes = pendentes.filter((item) => item.id !== 'sol_1');
        return { data: { message: 'Solicitação aprovada.' } };
      }
      if (url === '/auth/solicitacoes/sol_2/rejeitar') {
        pendentes = pendentes.filter((item) => item.id !== 'sol_2');
        return { data: { message: 'Solicitação rejeitada', id: 'sol_2' } };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    renderSolicitacoes(queryClient);

    expect(await screen.findByText('Maria Silva')).toBeInTheDocument();
    expect(screen.getByText('João Souza')).toBeInTheDocument();

    const user = userEvent.setup();
    const botoesAceitar = screen.getAllByRole('button', { name: /Aceitar/i });
    await user.click(botoesAceitar[0]);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        '/auth/solicitacoes/sol_1/aprovar',
      );
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: SOLICITACOES_QUERY_KEY,
    });

    await waitFor(() => {
      expect(screen.queryByText('Maria Silva')).not.toBeInTheDocument();
    });
    expect(screen.getByText('João Souza')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Recusar/i }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        '/auth/solicitacoes/sol_2/rejeitar',
      );
    });

    expect(
      await screen.findByText('Nenhuma solicitação encontrada.'),
    ).toBeInTheDocument();
  });

  it('deve exibir banner role="alert" quando a consulta inicial de solicitações falhar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockRejectedValueOnce(
      makeAxiosError(500, 'Erro interno ao consultar solicitações.'),
    );

    renderSolicitacoes();

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent(
      'Erro interno ao consultar solicitações.',
    );
  });

  it('deve exibir erro inline role="alert" quando aprovar/recusar falhar sem ocultar a listagem nem gerar rejeição não tratada', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockResolvedValue({
      data: makeListResponse([
        makeSolicitacao({ id: 'sol_1', nome: 'Maria Silva', status: 'PENDENTE' }),
      ]),
    });
    vi.mocked(api.patch)
      .mockRejectedValueOnce(
        makeAxiosError(400, 'Esta solicitação já foi processada.'),
      )
      .mockRejectedValueOnce(
        makeAxiosError(500, 'Não foi possível enviar o e-mail de rejeição.'),
      );

    renderSolicitacoes();

    expect(await screen.findByText('Maria Silva')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Aceitar/i }));

    const alertAprovar = await screen.findByRole('alert');
    expect(alertAprovar).toHaveTextContent(
      'Esta solicitação já foi processada.',
    );
    expect(screen.getByText('Maria Silva')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Recusar/i }));

    const alertReprovar = await screen.findByRole('alert');
    expect(alertReprovar).toHaveTextContent(
      'Não foi possível enviar o e-mail de rejeição.',
    );
    expect(screen.getByText('Maria Silva')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Aprovadas' }));

    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
