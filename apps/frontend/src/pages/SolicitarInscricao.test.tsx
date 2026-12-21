import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/api';
import SolicitarInscricao from './SolicitarInscricao';

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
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

function renderSolicitarInscricao() {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/solicitar-inscricao']}>
        <SolicitarInscricao />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function preencherFormulario(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
) {
  await user.type(
    screen.getByPlaceholderText('Seu nome completo'),
    '  Maria Silva  ',
  );
  await user.type(
    screen.getByPlaceholderText('exemplo@gmail.com'),
    '  maria@lauf.br  ',
  );
  await user.type(screen.getByPlaceholderText('00000000'), ' 12345678');
  await user.type(screen.getByPlaceholderText('(00) 00000-0000'), '85999999999');

  const generoSelect = container.querySelector<HTMLSelectElement>(
    'select[name="genero"]',
  );
  const cursoSelect = container.querySelector<HTMLSelectElement>(
    'select[name="curso"]',
  );
  const cargoSelect = container.querySelector<HTMLSelectElement>(
    'select[name="cargo"]',
  );

  if (!generoSelect || !cursoSelect || !cargoSelect) {
    throw new Error('Selects obrigatórios não encontrados no formulário.');
  }

  await user.selectOptions(generoSelect, 'FEMININO');
  await user.selectOptions(cursoSelect, 'ENGENHARIA_DA_COMPUTACAO');
  await user.selectOptions(cargoSelect, 'ALUNO');
}

describe('SolicitarInscricao', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('não deve disparar nenhuma chamada GET protegida ao montar a rota pública', () => {
    renderSolicitarInscricao();

    expect(
      screen.getByRole('heading', { name: 'Solicite sua Inscrição' }),
    ).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('deve exibir estado de envio, enviar POST com campos aparados e renderizar tela de sucesso ao resolver', async () => {
    let resolvePost!: (value: { data: { message: string; id: string } }) => void;
    const postPromise = new Promise<{ data: { message: string; id: string } }>(
      (resolve) => {
        resolvePost = resolve;
      },
    );
    vi.mocked(api.post).mockReturnValueOnce(postPromise);

    const { container } = renderSolicitarInscricao();
    const user = userEvent.setup();

    await preencherFormulario(user, container);
    const submitButton = screen.getByRole('button', {
      name: 'Enviar Solicitação',
    });
    await user.click(submitButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Enviando\.\.\./i })).toBeDisabled();
    });

    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/auth/solicitar-inscricao', {
      nome: 'Maria Silva',
      email: 'maria@lauf.br',
      matricula: '12345678',
      telefone: '85999999999',
      curso: 'ENGENHARIA_DA_COMPUTACAO',
      cargoPretendido: 'ALUNO',
      genero: 'FEMININO',
    });
    expect(api.get).not.toHaveBeenCalled();

    await act(async () => {
      resolvePost({
        data: {
          message: 'Solicitação criada com sucesso.',
          id: 'sol_100',
        },
      });
      await postPromise;
    });

    expect(
      await screen.findByRole('heading', { name: 'Solicitação Recebida!' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Solicitação criada com sucesso.'),
    ).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('deve exibir banner de erro com mensagem da API e permanecer no formulário quando POST falhar com string', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.post).mockRejectedValueOnce(
      makeAxiosError(
        400,
        'Já existe uma solicitação com este e-mail ou matrícula.',
      ),
    );

    const { container } = renderSolicitarInscricao();
    const user = userEvent.setup();

    await preencherFormulario(user, container);
    await user.click(
      screen.getByRole('button', { name: 'Enviar Solicitação' }),
    );

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent(
      'Não foi possível enviar a solicitação',
    );
    expect(alertBanner).toHaveTextContent(
      'Já existe uma solicitação com este e-mail ou matrícula.',
    );
    expect(
      screen.queryByRole('heading', { name: 'Solicitação Recebida!' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Solicite sua Inscrição' }),
    ).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalledWith({
      top: 0,
      behavior: 'smooth',
    });
    expect(api.get).not.toHaveBeenCalled();
  });

  it('deve exibir mensagens de validação em array do NestJS no banner role="alert" sem ir para sucesso', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.post).mockRejectedValueOnce(
      makeAxiosError(400, [
        'A matrícula deve ter 8 ou 9 dígitos.',
        'E-mail inválido.',
      ]),
    );

    const { container } = renderSolicitarInscricao();
    const user = userEvent.setup();

    await preencherFormulario(user, container);
    await user.click(
      screen.getByRole('button', { name: 'Enviar Solicitação' }),
    );

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent(
      'A matrícula deve ter 8 ou 9 dígitos., E-mail inválido.',
    );
    expect(
      screen.queryByRole('heading', { name: 'Solicitação Recebida!' }),
    ).not.toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
  });
});
