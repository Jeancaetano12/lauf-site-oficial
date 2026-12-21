import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { useAuth, type DecodedToken } from '../context/AuthContext';
import {
  AULAS_QUERY_KEY,
  useAulas,
  type Aula,
  type Professor,
} from '../hooks/useAulas';
import { api } from '../services/api';
import AulaDetalhes from './AulasDetalhes';

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

function makeUser(overrides: Partial<DecodedToken> = {}): DecodedToken {
  return {
    sub: 'coord_1',
    id: 'coord_1',
    nome: 'Coord. Teste',
    email: 'coord@lauf.br',
    matricula: '87654321',
    telefone: '85988888888',
    cargo: 'COORDENADOR',
    genero: 'MASCULINO',
    curso: 'ENGENHARIA_DA_COMPUTACAO',
    ...overrides,
  };
}

function mockAuthState(user: DecodedToken | null = makeUser()) {
  vi.mocked(useAuth).mockReturnValue({
    user,
    isAuthenticated: Boolean(user),
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    logoff: vi.fn(),
    updateUser: vi.fn(),
    concluirCadastro: vi.fn(),
    solicitarRecuperacaoSenha: vi.fn(),
    redefinirSenha: vi.fn(),
  });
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

function ListagemAulasObservadora() {
  const { aulas } = useAulas();
  return (
    <ul aria-label="listagem-aulas">
      {aulas.map((item) => (
        <li key={item.id}>
          {item.titulo} - {item.status}
        </li>
      ))}
    </ul>
  );
}

function renderDetalhes(queryClient: QueryClient, withListObserver = false) {
  return render(
    <QueryClientProvider client={queryClient}>
      {withListObserver && <ListagemAulasObservadora />}
      <MemoryRouter initialEntries={['/aulas/aula_1']}>
        <Routes>
          <Route path="/aulas" element={<div>Lista de Aulas</div>} />
          <Route path="/aulas/:id" element={<AulaDetalhes />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AulaDetalhes', () => {
  it('deve cancelar a aula ao confirmar window.confirm, invalidar [aulas] e atualizar detalhes e listagem', async () => {
    mockAuthState(makeUser({ cargo: 'COORDENADOR' }));

    const aulaAgendada = makeAula({ status: 'AGENDADA' });
    const aulaCancelada = makeAula({ status: 'CANCELADA' });
    let canceled = false;

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/aulas') {
        return { data: [canceled ? aulaCancelada : aulaAgendada] };
      }
      if (url === '/aulas/aula_1') {
        return { data: canceled ? aulaCancelada : aulaAgendada };
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.mocked(api.patch).mockImplementation(async () => {
      canceled = true;
      return { data: aulaCancelada };
    });

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const queryClient = createTestQueryClient();

    renderDetalhes(queryClient, true);

    expect(await screen.findByRole('heading', { name: 'Anatomia Aplicada' })).toBeInTheDocument();
    expect(await screen.findByText('Anatomia Aplicada - AGENDADA')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Cancelar Aula/i }));

    expect(confirmSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/aulas/aula_1', {
        status: 'CANCELADA',
      });
    });

    expect(await screen.findByText('CANCELADA')).toBeInTheDocument();
    expect(await screen.findByText('Anatomia Aplicada - CANCELADA')).toBeInTheDocument();
    expect(queryClient.getQueryData<Aula[]>(AULAS_QUERY_KEY)?.[0]?.status).toBe(
      'CANCELADA',
    );
  });

  it('não deve disparar PATCH nem travar o botão quando o usuário recusa window.confirm', async () => {
    mockAuthState(makeUser({ cargo: 'COORDENADOR' }));

    vi.mocked(api.get).mockResolvedValueOnce({ data: makeAula() });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const queryClient = createTestQueryClient();

    renderDetalhes(queryClient);

    const cancelButton = await screen.findByRole('button', {
      name: /Cancelar Aula/i,
    });
    const user = userEvent.setup();
    await user.click(cancelButton);

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(api.patch).not.toHaveBeenCalled();
    expect(cancelButton).not.toBeDisabled();
  });

  it('deve editar a aula via ModalEditarAula, invalidar [aulas] e refletir o novo título nos detalhes e listagem', async () => {
    mockAuthState(makeUser({ cargo: 'COORDENADOR' }));

    const aulaOriginal = makeAula();
    const aulaEditada = makeAula({ titulo: 'Anatomia Avançada' });
    const professoresMock: Professor[] = [
      { id: 'prof_1', nome: 'Dr. Silva' },
      { id: 'prof_2', nome: 'Dra. Costa' },
    ];
    let edited = false;

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/aulas') {
        return { data: [edited ? aulaEditada : aulaOriginal] };
      }
      if (url === '/aulas/aula_1') {
        return { data: edited ? aulaEditada : aulaOriginal };
      }
      if (url === '/aulas/professores') {
        return { data: professoresMock };
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.mocked(api.patch).mockImplementation(async () => {
      edited = true;
      return { data: aulaEditada };
    });

    const queryClient = createTestQueryClient();
    renderDetalhes(queryClient, true);

    expect(await screen.findByRole('heading', { name: 'Anatomia Aplicada' })).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith('/aulas/professores');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Editar/i }));

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/aulas/professores');
    });

    const tituloInput = await screen.findByLabelText(/Título da Aula/i);
    await user.clear(tituloInput);
    await user.type(tituloInput, 'Anatomia Avançada');
    await user.click(screen.getByRole('button', { name: /Atualizar/i }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        '/aulas/aula_1',
        expect.objectContaining({
          id: 'aula_1',
          titulo: 'Anatomia Avançada',
          local: 'Sala 101',
          professorId: 'prof_1',
          status: 'AGENDADA',
        }),
      );
    });

    expect(
      await screen.findByRole('heading', { name: 'Anatomia Avançada' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Anatomia Avançada - AGENDADA'),
    ).toBeInTheDocument();
    expect(queryClient.getQueryData<Aula[]>(AULAS_QUERY_KEY)?.[0]?.titulo).toBe(
      'Anatomia Avançada',
    );
  });

  it('deve exibir erro de cancelamento em banner inline preservando os detalhes da aula', async () => {
    mockAuthState(makeUser({ cargo: 'COORDENADOR' }));

    vi.mocked(api.get).mockResolvedValue({ data: makeAula() });
    vi.mocked(api.patch).mockRejectedValueOnce(new Error('Falha de rede'));
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const queryClient = createTestQueryClient();
    renderDetalhes(queryClient);

    expect(
      await screen.findByRole('heading', { name: 'Anatomia Aplicada' }),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Cancelar Aula/i }));

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent('Erro ao cancelar aula.');
    expect(
      screen.getByRole('heading', { name: 'Anatomia Aplicada' }),
    ).toBeInTheDocument();
  });
});
