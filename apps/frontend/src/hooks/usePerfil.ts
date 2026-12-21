import { useCallback } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Curso, Genero, UsuarioResumo } from '@lauf/shared';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export const PERFIL_QUERY_KEY = ['perfil'] as const;

export interface AtualizarPerfilPayload {
  nome?: string;
  telefone?: string;
  curso?: Curso;
  genero?: Genero;
}

const DEFAULT_CONFLICT_MESSAGE = 'Este telefone já está em uso por outro usuário.';

function formatBackendMessage(
  message: string | string[] | undefined,
): string | null {
  if (Array.isArray(message)) {
    const joined = message.join(', ').trim();
    return joined.length > 0 ? joined : null;
  }
  if (typeof message === 'string' && message.trim().length > 0) {
    return message;
  }
  return null;
}

function extractPerfilError(
  err: unknown,
  fallback: string,
  conflictFallback?: string,
): string {
  if (isAxiosError<{ message?: string | string[] }>(err)) {
    const formatted = formatBackendMessage(err.response?.data?.message);
    if (conflictFallback && err.response?.status === 409) {
      return formatted ?? conflictFallback;
    }
    if (formatted) {
      return formatted;
    }
  }
  return fallback;
}

export function usePerfil() {
  const { updateUser, logout, logoff } = useAuth();
  const queryClient = useQueryClient();

  const perfilQuery = useQuery<UsuarioResumo, Error>({
    queryKey: PERFIL_QUERY_KEY,
    queryFn: async () => {
      try {
        const response = await api.get<UsuarioResumo>('/usuarios/me');
        return response.data;
      } catch (err) {
        throw new Error(
          extractPerfilError(err, 'Erro ao carregar os dados do perfil.'),
          { cause: err },
        );
      }
    },
  });

  const updateMutation = useMutation<
    UsuarioResumo,
    Error,
    AtualizarPerfilPayload
  >({
    mutationFn: async (payload) => {
      try {
        const response = await api.patch<UsuarioResumo>('/usuarios/me', payload);
        return response.data;
      } catch (err) {
        throw new Error(
          extractPerfilError(
            err,
            'Erro ao atualizar os dados do perfil.',
            DEFAULT_CONFLICT_MESSAGE,
          ),
          { cause: err },
        );
      }
    },
    onSuccess: (usuarioAtualizado) => {
      queryClient.setQueryData<UsuarioResumo>(PERFIL_QUERY_KEY, usuarioAtualizado);
      updateUser(usuarioAtualizado);
    },
  });

  const { refetch: refetchPerfil } = perfilQuery;
  const { reset: resetUpdate, mutateAsync: mutateUpdate } = updateMutation;

  const refetch = useCallback(() => refetchPerfil(), [refetchPerfil]);

  const atualizarPerfil = useCallback(
    async (payload: AtualizarPerfilPayload): Promise<UsuarioResumo> => {
      resetUpdate();
      return mutateUpdate(payload);
    },
    [resetUpdate, mutateUpdate],
  );

  const resetUpdateError = useCallback(() => {
    resetUpdate();
  }, [resetUpdate]);

  const isConflictError =
    isAxiosError(updateMutation.error?.cause) &&
    updateMutation.error.cause.response?.status === 409;

  const clearSessionCache = useCallback(() => {
    queryClient.clear();
  }, [queryClient]);

  const sair = useCallback(async () => {
    try {
      await logout();
    } finally {
      queryClient.clear();
    }
  }, [logout, queryClient]);

  const encerrarTodasSessoes = useCallback(async () => {
    try {
      await logoff();
    } finally {
      queryClient.clear();
    }
  }, [logoff, queryClient]);

  return {
    perfil: perfilQuery.data ?? null,
    isLoading: perfilQuery.isLoading,
    isFetching: perfilQuery.isFetching,
    isError: perfilQuery.isError,
    queryError: perfilQuery.error?.message ?? null,
    isSaving: updateMutation.isPending,
    updateError: updateMutation.error?.message ?? null,
    isConflictError,
    refetch,
    atualizarPerfil,
    resetUpdateError,
    clearSessionCache,
    sair,
    encerrarTodasSessoes,
  };
}
