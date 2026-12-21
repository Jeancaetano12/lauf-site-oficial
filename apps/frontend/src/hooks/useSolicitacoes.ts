import { useCallback } from 'react';
import { isAxiosError } from 'axios';
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '../services/api';

export type StatusSolicitacao = 'PENDENTE' | 'APROVADA' | 'REJEITADA';

export interface SolicitarInscricaoData {
  nome: string;
  email: string;
  matricula: string;
  telefone: string;
  curso: string;
  cargoPretendido: string;
  genero: string;
}

export interface SolicitarInscricaoResponse {
  message: string;
  id?: string;
}

export interface ModerarSolicitacaoResponse {
  message: string;
  id?: string;
}

export interface SolicitacaoInscricao {
  id: string;
  nome: string;
  email?: string;
  telefone?: string;
  curso?: string;
  genero?: string;
  matricula: string;
  cargoPretendido: string;
  status: StatusSolicitacao;
  criadoEm: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SolicitacoesListResponse {
  data: SolicitacaoInscricao[];
  meta: PaginationMeta;
}

export interface UseSolicitacoesParams {
  status?: StatusSolicitacao;
  page?: number;
  limit?: number;
}

export const SOLICITACOES_QUERY_KEY = ['solicitacoes'] as const;

function extractErrorMessage(err: unknown, fallback: string): string {
  if (isAxiosError<{ message?: string | string[] }>(err)) {
    const msg = err.response?.data?.message;
    if (Array.isArray(msg)) {
      const joined = msg.join(', ').trim();
      return joined.length > 0 ? joined : fallback;
    }
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg;
    }
  }
  return fallback;
}

function useModerarSolicitacao() {
  const queryClient = useQueryClient();

  const aprovarMutation = useMutation<ModerarSolicitacaoResponse, Error, string>({
    mutationFn: async (id) => {
      try {
        const response = await api.patch<ModerarSolicitacaoResponse>(
          `/auth/solicitacoes/${id}/aprovar`,
        );
        return response.data;
      } catch (err) {
        console.error('Falha ao aprovar solicitação:', err);
        throw new Error(
          extractErrorMessage(err, 'Erro ao aprovar solicitação.'),
          { cause: err },
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SOLICITACOES_QUERY_KEY });
    },
  });

  const reprovarMutation = useMutation<ModerarSolicitacaoResponse, Error, string>({
    mutationFn: async (id) => {
      try {
        const response = await api.patch<ModerarSolicitacaoResponse>(
          `/auth/solicitacoes/${id}/rejeitar`,
        );
        return response.data;
      } catch (err) {
        console.error('Falha ao reprovar solicitação:', err);
        throw new Error(
          extractErrorMessage(err, 'Erro ao reprovar solicitação.'),
          { cause: err },
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SOLICITACOES_QUERY_KEY });
    },
  });

  const { reset: resetAprovar, mutateAsync: mutateAprovar } = aprovarMutation;
  const { reset: resetReprovar, mutateAsync: mutateReprovar } =
    reprovarMutation;

  const aprovarSolicitacao = useCallback(
    async (id: string): Promise<ModerarSolicitacaoResponse> => {
      resetAprovar();
      resetReprovar();
      return mutateAprovar(id);
    },
    [resetAprovar, resetReprovar, mutateAprovar],
  );

  const reprovarSolicitacao = useCallback(
    async (id: string): Promise<ModerarSolicitacaoResponse> => {
      resetReprovar();
      resetAprovar();
      return mutateReprovar(id);
    },
    [resetReprovar, resetAprovar, mutateReprovar],
  );

  const resetActionError = useCallback(() => {
    resetAprovar();
    resetReprovar();
  }, [resetAprovar, resetReprovar]);

  return {
    isApproving: aprovarMutation.isPending,
    isRejecting: reprovarMutation.isPending,
    isMutating: aprovarMutation.isPending || reprovarMutation.isPending,
    actionError:
      aprovarMutation.error?.message ?? reprovarMutation.error?.message ?? null,
    resetActionError,
    aprovarSolicitacao,
    reprovarSolicitacao,
  };
}

export function useSolicitacoes(params?: UseSolicitacoesParams) {
  const status = params?.status;
  const page = params?.page ?? 1;
  const limit = params?.limit ?? 10;

  const solicitacoesQuery = useQuery<SolicitacoesListResponse, Error>({
    queryKey: [...SOLICITACOES_QUERY_KEY, { status, page, limit }],
    queryFn: async () => {
      try {
        const response = await api.get<SolicitacoesListResponse>(
          '/usuarios/solicitacoes',
          {
            params: {
              ...(status ? { status } : {}),
              page,
              limit,
            },
          },
        );
        return response.data;
      } catch (err) {
        console.error('Falha ao buscar solicitações:', err);
        throw new Error(
          extractErrorMessage(err, 'Erro ao buscar solicitações.'),
          { cause: err },
        );
      }
    },
  });

  const moderacao = useModerarSolicitacao();
  const { refetch: refetchSolicitacoes } = solicitacoesQuery;

  const refetch = useCallback(
    () => refetchSolicitacoes(),
    [refetchSolicitacoes],
  );

  return {
    solicitacoes: solicitacoesQuery.data?.data ?? [],
    meta: solicitacoesQuery.data?.meta ?? null,
    isLoading: solicitacoesQuery.isLoading,
    isFetching: solicitacoesQuery.isFetching,
    error: solicitacoesQuery.error?.message ?? null,
    ...moderacao,
    refetch,
  };
}

export function useSolicitacaoDetalhes(id?: string) {
  const detalhesQuery = useQuery<SolicitacaoInscricao | null, Error>({
    queryKey: [...SOLICITACOES_QUERY_KEY, id],
    enabled: Boolean(id),
    queryFn: async () => {
      try {
        const response = await api.get<SolicitacaoInscricao | null>(
          `/usuarios/solicitacoes/${id}`,
        );
        return response.data && typeof response.data === 'object'
          ? response.data
          : null;
      } catch (err) {
        console.error('Falha ao buscar detalhes da solicitação:', err);
        throw new Error(
          extractErrorMessage(err, 'Erro ao carregar detalhes da solicitação.'),
          { cause: err },
        );
      }
    },
  });

  const moderacao = useModerarSolicitacao();
  const { refetch: refetchDetalhes } = detalhesQuery;

  const refetch = useCallback(() => refetchDetalhes(), [refetchDetalhes]);

  return {
    solicitacao: detalhesQuery.data ?? null,
    isLoading: detalhesQuery.isLoading,
    isFetching: detalhesQuery.isFetching,
    error: detalhesQuery.error?.message ?? null,
    ...moderacao,
    refetch,
  };
}

export function useSolicitarInscricao() {
  const inscricaoMutation = useMutation<
    SolicitarInscricaoResponse,
    Error,
    SolicitarInscricaoData
  >({
    mutationFn: async (data) => {
      try {
        const response = await api.post<SolicitarInscricaoResponse>(
          '/auth/solicitar-inscricao',
          data,
        );
        return response.data;
      } catch (err) {
        console.error('Falha ao solicitar inscrição:', err);
        throw new Error(
          extractErrorMessage(
            err,
            'Ocorreu um erro ao processar sua solicitação. Verifique os dados e tente novamente.',
          ),
          { cause: err },
        );
      }
    },
  });

  const { reset, mutateAsync } = inscricaoMutation;

  const solicitarInscricao = useCallback(
    async (
      data: SolicitarInscricaoData,
    ): Promise<SolicitarInscricaoResponse> => {
      reset();
      return mutateAsync(data);
    },
    [reset, mutateAsync],
  );

  return {
    solicitarInscricao,
    isPending: inscricaoMutation.isPending,
    error: inscricaoMutation.error?.message ?? null,
    reset,
  };
}
