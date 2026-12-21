import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SOLICITACOES_QUERY_KEY,
  useSolicitacoes,
  type PaginationMeta,
  type SolicitacaoInscricao,
  type SolicitacoesListResponse,
} from '../hooks/useSolicitacoes';
import { api } from '../services/api';
import SolicitacaoDetalhes from './SolicitacaoDetalhes';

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

function ListagemSolicitacoesObservadora() {
  const { solicitacoes } = useSolicitacoes({
    status: 'PENDENTE',
    page: 1,
    limit: 10,
  });

  return (
    <ul aria-label="listagem-solicitacoes">
      {solicitacoes.map((item) => (
        <li key={item.id}>
          {item.nome} - {item.status}
        </li>
      ))}
    </ul>
  );
}

function renderDetalhes(
  initialPath: string,
  queryClient = createTestQueryClient(),
  withListObserver = false,
) {
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        {withListObserver && <ListagemSolicitacoesObservadora />}
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/solicitacoes" element={<div>Lista de Solicitações</div>} />
            <Route path="/solicitacoes/:id" element={<SolicitacaoDetalhes />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

describe('SolicitacaoDetalhes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('deve carregar os detalhes isoladamente sem disparar GET /usuarios/solicitacoes e formatar campos', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: makeSolicitacao() });

    renderDetalhes('/solicitacoes/sol_1');

    expect(
      await screen.findByRole('heading', { name: 'Maria Silva' }),
    ).toBeInTheDocument();
    expect(screen.getByText('PENDENTE')).toBeInTheDocument();
    expect(screen.getByText('maria@lauf.br')).toBeInTheDocument();
    expect(screen.getByText('(85) 99999-9999')).toBeInTheDocument();
    expect(screen.getByText('Engenharia da Computação')).toBeInTheDocument();
    expect(screen.getByText('Feminino')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Aprovar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rejeitar/i })).toBeInTheDocument();

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/usuarios/solicitacoes/sol_1');
    expect(api.get).not.toHaveBeenCalledWith(
      '/usuarios/solicitacoes',
      expect.anything(),
    );
  });

  it('deve exibir "Solicitação não encontrada." quando o backend retornar null ou corpo vazio', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: null });

    const first = renderDetalhes('/solicitacoes/sol_inexistente');

    expect(
      await screen.findByText('Solicitação não encontrada.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Voltar para Solicitações/i }),
    ).toBeInTheDocument();

    first.unmount();

    vi.mocked(api.get).mockResolvedValueOnce({ data: '' });
    renderDetalhes('/solicitacoes/sol_vazio');

    expect(
      await screen.findByText('Solicitação não encontrada.'),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: /Voltar para Solicitações/i }),
    );
    expect(await screen.findByText('Lista de Solicitações')).toBeInTheDocument();
  });

  it('deve exibir banner role="alert" e botão de voltar quando GET de detalhes falhar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockRejectedValueOnce(
      makeAxiosError(500, 'Erro interno ao buscar detalhes.'),
    );

    renderDetalhes('/solicitacoes/sol_erro');

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent('Erro interno ao buscar detalhes.');
    expect(
      screen.getByRole('button', { name: /Voltar para Solicitações/i }),
    ).toBeInTheDocument();
  });

  it('deve aprovar nos detalhes, invalidar SOLICITACOES_QUERY_KEY e sincronizar detalhes e listagem observadora', async () => {
    let statusAtual: SolicitacaoInscricao['status'] = 'PENDENTE';

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/usuarios/solicitacoes') {
        const items =
          statusAtual === 'PENDENTE'
            ? [makeSolicitacao({ status: statusAtual })]
            : [];
        return { data: makeListResponse(items) };
      }
      if (url === '/usuarios/solicitacoes/sol_1') {
        return { data: makeSolicitacao({ status: statusAtual }) };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    vi.mocked(api.patch).mockImplementation(async (url: string) => {
      if (url === '/auth/solicitacoes/sol_1/aprovar') {
        statusAtual = 'APROVADA';
        return { data: { message: 'Solicitação aprovada.' } };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    renderDetalhes('/solicitacoes/sol_1', queryClient, true);

    expect(
      await screen.findByRole('heading', { name: 'Maria Silva' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Maria Silva - PENDENTE')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Aprovar/i }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/auth/solicitacoes/sol_1/aprovar');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: SOLICITACOES_QUERY_KEY,
    });

    expect(await screen.findByText('APROVADA')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText('Maria Silva - PENDENTE'),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /Aprovar/i }),
    ).not.toBeInTheDocument();
  });

  it('deve rejeitar nos detalhes, invalidar SOLICITACOES_QUERY_KEY e sincronizar detalhes e listagem observadora', async () => {
    let statusAtual: SolicitacaoInscricao['status'] = 'PENDENTE';

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/usuarios/solicitacoes') {
        const items =
          statusAtual === 'PENDENTE'
            ? [makeSolicitacao({ status: statusAtual })]
            : [];
        return { data: makeListResponse(items) };
      }
      if (url === '/usuarios/solicitacoes/sol_1') {
        return { data: makeSolicitacao({ status: statusAtual }) };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    vi.mocked(api.patch).mockImplementation(async (url: string) => {
      if (url === '/auth/solicitacoes/sol_1/rejeitar') {
        statusAtual = 'REJEITADA';
        return { data: { message: 'Solicitação rejeitada', id: 'sol_1' } };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    renderDetalhes('/solicitacoes/sol_1', queryClient, true);

    expect(
      await screen.findByRole('heading', { name: 'Maria Silva' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Maria Silva - PENDENTE')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Rejeitar/i }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/auth/solicitacoes/sol_1/rejeitar');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: SOLICITACOES_QUERY_KEY,
    });

    expect(await screen.findByText('REJEITADA')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText('Maria Silva - PENDENTE'),
      ).not.toBeInTheDocument();
    });
  });

  it('deve exibir erro inline role="alert" quando PATCH falhar preservando os detalhes da solicitação', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.get).mockResolvedValue({ data: makeSolicitacao() });
    vi.mocked(api.patch).mockRejectedValueOnce(
      makeAxiosError(500, 'Não foi possível enviar o e-mail de aprovação.'),
    );

    renderDetalhes('/solicitacoes/sol_1');

    expect(
      await screen.findByRole('heading', { name: 'Maria Silva' }),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Aprovar/i }));

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent(
      'Não foi possível enviar o e-mail de aprovação.',
    );
    expect(
      screen.getByRole('heading', { name: 'Maria Silva' }),
    ).toBeInTheDocument();
    expect(screen.getByText('maria@lauf.br')).toBeInTheDocument();
  });
});
