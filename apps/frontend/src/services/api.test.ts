import axios, { AxiosError, AxiosHeaders } from 'axios';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setSessionExpiredCallback } from './api';

function createAxiosError(
  status: number | null,
  config: InternalAxiosRequestConfig,
): AxiosError {
  if (status === null) {
    return new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
  }

  return new AxiosError(
    `Request failed with status code ${status}`,
    status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
    config,
    undefined,
    {
      status,
      statusText: `HTTP ${status}`,
      headers: new AxiosHeaders(),
      config,
      data: { message: `Erro ${status}` },
    },
  );
}

function createOkResponse<T>(
  data: T,
  config: InternalAxiosRequestConfig,
): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  };
}

describe('api interceptor 401/refresh', () => {
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    setSessionExpiredCallback(null);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('deve enfileirar requisições concorrentes em failedQueue, fazer apenas 1 refresh e refazer todas após 200', async () => {
    const onSessionExpired = vi.fn();
    setSessionExpiredCallback(onSessionExpired);

    let aulasAttempts = 0;
    let perfilAttempts = 0;
    const adapterMock = vi.fn<AxiosAdapter>(async (config) => {
      if (config.url === '/aulas') {
        aulasAttempts += 1;
        if (aulasAttempts === 1) {
          throw createAxiosError(401, config);
        }
        return createOkResponse({ aulas: ['Aula 1'] }, config);
      }

      if (config.url === '/perfil') {
        perfilAttempts += 1;
        if (perfilAttempts === 1) {
          throw createAxiosError(401, config);
        }
        return createOkResponse({ nome: 'Usuário Teste' }, config);
      }

      throw new Error(`URL inesperada: ${config.url}`);
    });
    api.defaults.adapter = adapterMock;

    let resolveRefresh: ((value: AxiosResponse) => void) | undefined;
    const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    const primeiraRequisicao = api.get<{ aulas: string[] }>('/aulas');
    const segundaRequisicao = api.get<{ nome: string }>('/perfil');

    // Aguarda ambas as requisições atingirem o interceptor e entrarem no fluxo de refresh
    await vi.advanceTimersByTimeAsync(0);
    expect(adapterMock).toHaveBeenCalledTimes(2);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    resolveRefresh?.(
      createOkResponse({}, { headers: new AxiosHeaders() } as InternalAxiosRequestConfig),
    );

    const [resAulas, resPerfil] = await Promise.all([
      primeiraRequisicao,
      segundaRequisicao,
    ]);

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy).toHaveBeenCalledWith(
      `${api.defaults.baseURL}/auth/refresh`,
      {},
      { withCredentials: true },
    );
    expect(resAulas.data).toEqual({ aulas: ['Aula 1'] });
    expect(resPerfil.data).toEqual({ nome: 'Usuário Teste' });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('deve aplicar retry com backoff em falha transitória 503 e refazer a requisição quando o refresh recuperar', async () => {
    const onSessionExpired = vi.fn();
    setSessionExpiredCallback(onSessionExpired);

    let requestAttempts = 0;
    api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
      requestAttempts += 1;
      if (requestAttempts === 1) {
        throw createAxiosError(401, config);
      }
      return createOkResponse({ ok: true }, config);
    });

    const refreshSpy = vi
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(
        createAxiosError(503, { headers: new AxiosHeaders() } as InternalAxiosRequestConfig),
      )
      .mockResolvedValueOnce(
        createOkResponse({}, { headers: new AxiosHeaders() } as InternalAxiosRequestConfig),
      );

    const requestPromise = api.get<{ ok: boolean }>('/aulas');

    await vi.advanceTimersByTimeAsync(0);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    // Antes dos 300ms de backoff inicial não deve ter executado o retry
    await vi.advanceTimersByTimeAsync(299);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    const response = await requestPromise;

    expect(refreshSpy).toHaveBeenCalledTimes(2);
    expect(response.data).toEqual({ ok: true });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('deve aplicar retry com backoff em erro de rede no refresh e recuperar sem acionar expiração', async () => {
    const onSessionExpired = vi.fn();
    setSessionExpiredCallback(onSessionExpired);

    let requestAttempts = 0;
    api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
      requestAttempts += 1;
      if (requestAttempts === 1) {
        throw createAxiosError(401, config);
      }
      return createOkResponse({ recuperado: true }, config);
    });

    const refreshSpy = vi
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(
        createAxiosError(null, { headers: new AxiosHeaders() } as InternalAxiosRequestConfig),
      )
      .mockResolvedValueOnce(
        createOkResponse({}, { headers: new AxiosHeaders() } as InternalAxiosRequestConfig),
      );

    const requestPromise = api.get<{ recuperado: boolean }>('/aulas');

    await vi.advanceTimersByTimeAsync(0);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(300);
    const response = await requestPromise;

    expect(refreshSpy).toHaveBeenCalledTimes(2);
    expect(response.data).toEqual({ recuperado: true });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('deve esgotar os retries em erro 502/503 contínuo e rejeitar sem acionar sessionExpiredCallback', async () => {
    const onSessionExpired = vi.fn();
    setSessionExpiredCallback(onSessionExpired);

    api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
      throw createAxiosError(401, config);
    });

    const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(async () => {
      throw createAxiosError(502, {
        headers: new AxiosHeaders(),
      } as InternalAxiosRequestConfig);
    });

    const requestPromise = api.get('/aulas');
    const rejectionAssertion = expect(requestPromise).rejects.toThrow();

    await vi.advanceTimersByTimeAsync(0);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(300);
    expect(refreshSpy).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(600);
    await rejectionAssertion;

    expect(refreshSpy).toHaveBeenCalledTimes(3);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('deve esgotar os retries em erro de rede contínuo e rejeitar sem acionar sessionExpiredCallback', async () => {
    const onSessionExpired = vi.fn();
    setSessionExpiredCallback(onSessionExpired);

    api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
      throw createAxiosError(401, config);
    });

    const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(async () => {
      throw createAxiosError(null, {
        headers: new AxiosHeaders(),
      } as InternalAxiosRequestConfig);
    });

    const requestPromise = api.get('/aulas');
    const rejectionAssertion = expect(requestPromise).rejects.toThrow();

    await vi.advanceTimersByTimeAsync(0);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await rejectionAssertion;

    expect(refreshSpy).toHaveBeenCalledTimes(3);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it.each([401, 403])(
    'deve interromper imediatamente sem retry quando o refresh retornar %i, rejeitar a fila e acionar sessionExpiredCallback uma vez',
    async (statusDefinitivo) => {
      const onSessionExpired = vi.fn();
      setSessionExpiredCallback(onSessionExpired);

      const adapterMock = vi.fn<AxiosAdapter>(async (config) => {
        throw createAxiosError(401, config);
      });
      api.defaults.adapter = adapterMock;

      let rejectRefresh: ((error: unknown) => void) | undefined;
      const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(
        () =>
          new Promise((_, reject) => {
            rejectRefresh = reject;
          }),
      );

      const primeira = api.get('/aulas');
      const segunda = api.get('/perfil');
      const primeiraAssertion = expect(primeira).rejects.toThrow();
      const segundaAssertion = expect(segunda).rejects.toThrow();

      await vi.advanceTimersByTimeAsync(0);
      expect(adapterMock).toHaveBeenCalledTimes(2);
      expect(refreshSpy).toHaveBeenCalledTimes(1);

      rejectRefresh?.(
        createAxiosError(statusDefinitivo, {
          headers: new AxiosHeaders(),
        } as InternalAxiosRequestConfig),
      );

      await Promise.all([primeiraAssertion, segundaAssertion]);

      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(onSessionExpired).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    '/auth/login',
    '/auth/validar-sessao',
    '/auth/refresh',
    '/auth/logout',
  ])(
    'não deve disparar refresh nem sessionExpiredCallback quando %s retornar 401',
    async (authUrl) => {
      const onSessionExpired = vi.fn();
      setSessionExpiredCallback(onSessionExpired);

      api.defaults.adapter = vi.fn<AxiosAdapter>(async (config) => {
        throw createAxiosError(401, config);
      });

      const refreshSpy = vi.spyOn(axios, 'post');

      await expect(api.post(authUrl)).rejects.toThrow();

      expect(refreshSpy).not.toHaveBeenCalled();
      expect(onSessionExpired).not.toHaveBeenCalled();
    },
  );
});
