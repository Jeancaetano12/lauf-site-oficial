import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ModalAgendarAula from '../components/ModalAgendarAula';
import { useAuth, type DecodedToken } from '../context/AuthContext';
import { AULAS_QUERY_KEY, type Aula, type Professor } from '../hooks/useAulas';
import { api } from '../services/api';
import Aulas from './Aulas';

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
    sub: 'prof_1',
    id: 'prof_1',
    nome: 'Dr. Silva',
    email: 'silva@lauf.br',
    matricula: '12345678',
    telefone: '85999999999',
    cargo: 'PROFESSOR',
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

function makeCurrentMonthIso(day: number, hour = 10): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), day, hour, 0, 0);
  return target.toISOString();
}

function makeAula(overrides: Partial<Aula> = {}): Aula {
  return {
    id: 'aula_1',
    titulo: 'Anatomia Aplicada',
    local: 'Sala 101',
    descricao: 'Aula inaugural',
    status: 'AGENDADA',
    dataHora: makeCurrentMonthIso(10, 10),
    professor: {
      id: 'prof_1',
      nome: 'Dr. Silva',
    },
    ...overrides,
  };
}

describe('Aulas', () => {
  it('deve renderizar aulas de GET /aulas e atualizar automaticamente após agendar via ModalAgendarAula sem callback manual', async () => {
    mockAuthState(makeUser({ cargo: 'COORDENADOR' }));

    const aulaInicial = makeAula();
    const aulaAgendada = makeAula({
      id: 'aula_2',
      titulo: 'Fisiologia Humana',
      local: 'Lab 2',
      dataHora: makeCurrentMonthIso(15, 8),
    });
    const professoresMock: Professor[] = [
      { id: 'prof_1', nome: 'Dr. Silva' },
      { id: 'prof_2', nome: 'Dra. Costa' },
    ];

    let hasCreated = false;
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/aulas') {
        return { data: hasCreated ? [aulaInicial, aulaAgendada] : [aulaInicial] };
      }
      if (url === '/aulas/professores') {
        return { data: professoresMock };
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.mocked(api.post).mockImplementation(async () => {
      hasCreated = true;
      return { data: aulaAgendada };
    });

    const queryClient = createTestQueryClient();
    const dataInicial = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      15,
    );

    function FluxoAgendamentoTeste() {
      const [modalAberto, setModalAberto] = useState(false);

      return (
        <>
          <button type="button" onClick={() => setModalAberto(true)}>
            Abrir Agendamento Teste
          </button>
          <Aulas />
          <ModalAgendarAula
            isOpen={modalAberto}
            onClose={() => setModalAberto(false)}
            dataInicial={dataInicial}
          />
        </>
      );
    }

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <FluxoAgendamentoTeste />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Anatomia Aplicada')).toBeInTheDocument();
    expect(screen.queryByText('Fisiologia Humana')).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith('/aulas/professores');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Abrir Agendamento Teste' }));

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/aulas/professores');
    });

    await user.type(screen.getByLabelText(/Título da Aula/i), 'Fisiologia Humana');
    await user.type(screen.getByLabelText(/Local/i), 'Lab 2');
    await user.selectOptions(
      await screen.findByLabelText(/Professor/i),
      'prof_1',
    );
    await user.click(screen.getByRole('button', { name: 'Agendar' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/aulas',
        expect.objectContaining({
          titulo: 'Fisiologia Humana',
          local: 'Lab 2',
          professorId: 'prof_1',
          status: 'AGENDADA',
        }),
      );
    });

    expect(await screen.findByText('Fisiologia Humana')).toBeInTheDocument();
    expect(queryClient.getQueryData<Aula[]>(AULAS_QUERY_KEY)).toEqual([
      aulaInicial,
      aulaAgendada,
    ]);
  });

  it('não deve buscar /aulas/professores quando o modal é aberto por um PROFESSOR', async () => {
    mockAuthState(makeUser({ id: 'prof_1', cargo: 'PROFESSOR' }));

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/aulas') {
        return { data: [makeAula()] };
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.mocked(api.post).mockResolvedValueOnce({ data: makeAula({ id: 'aula_2' }) });

    const queryClient = createTestQueryClient();
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ModalAgendarAula
            isOpen={true}
            onClose={vi.fn()}
            dataInicial={new Date(2026, 11, 20)}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.type(screen.getByLabelText(/Título da Aula/i), 'Biomecânica');
    await user.type(screen.getByLabelText(/Local/i), 'Sala 3');
    await user.click(screen.getByRole('button', { name: 'Agendar' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/aulas',
        expect.objectContaining({
          titulo: 'Biomecânica',
          local: 'Sala 3',
          professorId: 'prof_1',
        }),
      );
    });
    expect(api.get).not.toHaveBeenCalledWith('/aulas/professores');
  });
});
