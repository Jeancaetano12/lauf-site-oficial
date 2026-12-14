import { useCallback } from 'react';
import { isAxiosError } from 'axios';
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '../services/api';

export interface Aula {
  id: string;
  titulo: string;
  local: string;
  descricao?: string;
  status: 'AGENDADA' | 'CONCLUIDA' | 'CANCELADA';
  dataHora: string;
  professor: {
    id: string;
    nome: string;
  };
}

export interface Professor {
  id: string;
  nome: string;
}

export interface CriarAulaDTO {
  professorId: string;
  titulo: string;
  local: string;
  descricao?: string;
  status: 'AGENDADA' | 'CONCLUIDA' | 'CANCELADA';
  dataHora: string; // ISO String
}

export interface UpdateAulaDTO {
  id: string;
  titulo?: string;
  local?: string;
  descricao?: string;
  dataHora?: string;
  status?: 'AGENDADA' | 'CONCLUIDA' | 'CANCELADA';
  professorId?: string;
}

export interface UseAulasOptions {
  enableProfessores?: boolean;
}

export const AULAS_QUERY_KEY = ['aulas'] as const;
export const PROFESSORES_QUERY_KEY = ['professores'] as const;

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

export function useAulas(options?: UseAulasOptions) {
  const queryClient = useQueryClient();

  const aulasQuery = useQuery<Aula[], Error>({
    queryKey: AULAS_QUERY_KEY,
    queryFn: async () => {
      try {
        const response = await api.get<Aula[]>('/aulas');
        return response.data;
      } catch (err) {
        console.error('Falha ao buscar aulas:', err);
        throw new Error(extractErrorMessage(err, 'Erro ao buscar as aulas.'), {
          cause: err,
        });
      }
    },
  });

  const professoresQuery = useQuery<Professor[], Error>({
    queryKey: PROFESSORES_QUERY_KEY,
    enabled: options?.enableProfessores ?? false,
    queryFn: async () => {
      try {
        const response = await api.get<Professor[]>('/aulas/professores');
        return response.data;
      } catch (err) {
        console.error('Falha ao buscar professores:', err);
        throw new Error(
          extractErrorMessage(err, 'Erro ao buscar professores.'),
          { cause: err },
        );
      }
    },
  });

  const criarMutation = useMutation<boolean, Error, CriarAulaDTO>({
    mutationFn: async (dados) => {
      try {
        await api.post('/aulas', dados);
        return true;
      } catch (err) {
        throw new Error(
          extractErrorMessage(err, 'Erro desconhecido ao agendar aula.'),
          { cause: err },
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AULAS_QUERY_KEY });
    },
  });

  const updateMutation = useMutation<
    boolean,
    Error,
    { id: string; dados: UpdateAulaDTO | CriarAulaDTO }
  >({
    mutationFn: async ({ id, dados }) => {
      try {
        await api.patch(`/aulas/${id}`, dados);
        return true;
      } catch (err) {
        throw new Error(extractErrorMessage(err, 'Erro ao atualizar aula.'), {
          cause: err,
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AULAS_QUERY_KEY });
    },
  });

  const cancelarMutation = useMutation<boolean, Error, string>({
    mutationFn: async (id) => {
      try {
        await api.patch(`/aulas/${id}`, { status: 'CANCELADA' });
        return true;
      } catch (err) {
        throw new Error(extractErrorMessage(err, 'Erro ao cancelar aula.'), {
          cause: err,
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AULAS_QUERY_KEY });
    },
  });

  const { refetch: refetchAulas } = aulasQuery;
  const { refetch: refetchProfessores } = professoresQuery;
  const { reset: resetCriar, mutateAsync: mutateCriar } = criarMutation;
  const { reset: resetUpdate, mutateAsync: mutateUpdate } = updateMutation;
  const { reset: resetCancelar, mutateAsync: mutateCancelar } =
    cancelarMutation;

  const refetch = useCallback(() => refetchAulas(), [refetchAulas]);

  const fetchProfessores = useCallback(async () => {
    await refetchProfessores();
  }, [refetchProfessores]);

  const criarAula = useCallback(
    async (dados: CriarAulaDTO): Promise<boolean> => {
      resetCriar();
      return mutateCriar(dados);
    },
    [resetCriar, mutateCriar],
  );

  const updateAula = useCallback(
    async (
      id: string,
      dados: UpdateAulaDTO | CriarAulaDTO,
    ): Promise<boolean> => {
      resetUpdate();
      return mutateUpdate({ id, dados });
    },
    [resetUpdate, mutateUpdate],
  );

  const cancelarAula = useCallback(
    async (id: string): Promise<boolean> => {
      resetCancelar();
      return mutateCancelar(id);
    },
    [resetCancelar, mutateCancelar],
  );

  const error =
    criarMutation.error?.message ??
    updateMutation.error?.message ??
    cancelarMutation.error?.message ??
    aulasQuery.error?.message ??
    professoresQuery.error?.message ??
    null;

  return {
    aulas: aulasQuery.data ?? [],
    professores: professoresQuery.data ?? [],
    isLoading: aulasQuery.isLoading,
    isFetching: aulasQuery.isFetching,
    isCreating: criarMutation.isPending,
    isUpdating: updateMutation.isPending,
    isCanceling: cancelarMutation.isPending,
    error,
    cancelError: cancelarMutation.error?.message ?? null,
    refetch,
    fetchProfessores,
    criarAula,
    updateAula,
    cancelarAula,
  };
}

export function useAulaDetalhes(id?: string) {
  const query = useQuery<Aula, Error>({
    queryKey: [...AULAS_QUERY_KEY, id],
    enabled: Boolean(id),
    queryFn: async () => {
      try {
        const response = await api.get<Aula>(`/aulas/${id}`);
        return response.data;
      } catch (err) {
        throw new Error(
          extractErrorMessage(err, 'Erro ao carregar detalhes da aula.'),
          { cause: err },
        );
      }
    },
  });

  return {
    aula: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch,
  };
}
