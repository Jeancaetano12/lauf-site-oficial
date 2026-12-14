import axios, { isAxiosError } from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';

export type SessionExpiredCallback = () => void;

interface FailedQueueItem {
  resolve: () => void;
  reject: (error: unknown) => void;
}

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const AUTH_EXCLUDED_PATHS = [
  '/auth/login',
  '/auth/validar-sessao',
  '/auth/refresh',
  '/auth/logout',
];

const REFRESH_MAX_RETRIES = 2;
const REFRESH_BASE_DELAY_MS = 300;

// Cria a instância base do axios
export const api = axios.create({
  baseURL: import.meta.env.VITE_BACK_API_URL || '/api',
  withCredentials: true, // Garante que cookies sejam sempre enviados
});

// Flag para saber se já estamos atualizando o token
let isRefreshing = false;
// Fila de requisições que estão esperando o token atualizar
let failedQueue: FailedQueueItem[] = [];
// Callback desacoplado para sinalizar expiração de sessão ao AuthProvider
let sessionExpiredCallback: SessionExpiredCallback | null = null;

export function setSessionExpiredCallback(
  callback: SessionExpiredCallback | null,
): () => void {
  sessionExpiredCallback = callback;

  return () => {
    if (sessionExpiredCallback === callback) {
      sessionExpiredCallback = null;
    }
  };
}

const processQueue = (error: unknown): void => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve();
    }
  });

  failedQueue = [];
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const isDefinitiveAuthError = (error: unknown): boolean =>
  isAxiosError(error) &&
  (error.response?.status === 401 || error.response?.status === 403);

const isTransientRefreshError = (error: unknown): boolean =>
  !isAxiosError(error) || !error.response || error.response.status >= 500;

const refreshSessionWithRetry = async (): Promise<void> => {
  for (let attempt = 0; attempt <= REFRESH_MAX_RETRIES; attempt += 1) {
    try {
      // O backend lerá o cookie 'refreshToken' e setará um novo 'accessToken'
      await axios.post(`${api.defaults.baseURL}/auth/refresh`, {}, { withCredentials: true });
      return;
    } catch (err: unknown) {
      if (isDefinitiveAuthError(err)) {
        throw err;
      }

      if (isTransientRefreshError(err) && attempt < REFRESH_MAX_RETRIES) {
        await wait(REFRESH_BASE_DELAY_MS * 2 ** attempt);
        continue;
      }

      throw err;
    }
  }
};

// Interceptor de Response: intercepta erros 401 e tenta atualizar o token via cookies
api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!isAxiosError(error)) {
      return Promise.reject(error);
    }

    const axiosError: AxiosError = error;
    const originalRequest = axiosError.config as RetryableRequestConfig | undefined;

    if (!originalRequest) {
      return Promise.reject(error);
    }

    // Se o erro for 401 e não for a própria rota de refresh que falhou
    if (axiosError.response?.status === 401 && !originalRequest._retry) {
      // Ignora rotas de autenticação que naturalmente podem retornar 401 sem precisar de refresh
      if (AUTH_EXCLUDED_PATHS.some((path) => originalRequest.url?.includes(path))) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise<void>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then(() => {
            originalRequest._retry = true;
            return api(originalRequest);
          })
          .catch((err: unknown) => {
            return Promise.reject(err);
          });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        await refreshSessionWithRetry();

        processQueue(null);
        isRefreshing = false;

        // Refaz a requisição original
        return api(originalRequest);
      } catch (refreshError: unknown) {
        processQueue(refreshError);
        isRefreshing = false;

        // Encerra a sessão apenas em 401/403 definitivo no refresh; falhas transitórias preservam a tela atual
        if (isDefinitiveAuthError(refreshError)) {
          sessionExpiredCallback?.();
        }

        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);
