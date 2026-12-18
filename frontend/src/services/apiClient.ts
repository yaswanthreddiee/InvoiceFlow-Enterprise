import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '@/config/env';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    status = 500,
    code = 'INTERNAL_ERROR',
    details?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessTokenMemory: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

export function resolveBackendFileUrl(downloadPath: string): string {
  if (downloadPath.startsWith('http://') || downloadPath.startsWith('https://')) {
    return downloadPath;
  }
  const serverOrigin = env.apiBaseUrl.replace(/\/api\/?$/, '');
  return `${serverOrigin}${downloadPath.startsWith('/') ? '' : '/'}${downloadPath}`;
}

function triggerAnchorDownload(href: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Downloads a private backend/signed file directly to the user's local machine
 * without relying on `window.open` (which browsers block after async awaits).
 */
export async function downloadBackendFile(
  downloadPath: string,
  fallbackFileName: string
): Promise<string> {
  const isExternal = downloadPath.startsWith('http://') || downloadPath.startsWith('https://');
  const urlWithDisposition = isExternal
    ? downloadPath
    : `${resolveBackendFileUrl(downloadPath)}${downloadPath.includes('?') ? '&' : '?'}download=1`;

  let response: Response;
  try {
    response = await fetch(urlWithDisposition, { credentials: isExternal ? 'omit' : 'include' });
  } catch (err) {
    if (isExternal) {
      triggerAnchorDownload(urlWithDisposition, fallbackFileName);
      return fallbackFileName;
    }
    throw err;
  }

  if (!response.ok) {
    let message = `Unable to download file (${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload?.message) message = payload.message;
    } catch {
      // non-JSON response
    }
    throw new ApiError(message, response.status, 'DOWNLOAD_FAILED');
  }

  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename\*?=(?:UTF-8''|")?([^\";]+)/i.exec(disposition);
  const resolvedName = match?.[1] ? decodeURIComponent(match[1].replace(/"/g, '').trim()) : fallbackFileName;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  triggerAnchorDownload(objectUrl, resolvedName);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return resolvedName;
}

export const httpClient = axios.create({
  baseURL: env.apiBaseUrl,
  withCredentials: true,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

httpClient.interceptors.request.use((config) => {
  (config as InternalAxiosRequestConfig & { _perfStart?: number })._perfStart = performance.now();
  if (accessTokenMemory) {
    config.headers.Authorization = `Bearer ${accessTokenMemory}`;
  }
  return config;
});

httpClient.interceptors.response.use(
  (response) => {
    const start = (response.config as InternalAxiosRequestConfig & { _perfStart?: number })._perfStart;
    if (start !== undefined) {
      const elapsed = performance.now() - start;
      if (elapsed >= 800 && typeof console !== 'undefined') {
        console.warn(`[Perf] Slow API ${response.config.method?.toUpperCase()} ${response.config.url}: ${elapsed.toFixed(0)}ms`);
      }
    }
    return response;
  },
  async (
    error: AxiosError<{
      error?: { code?: string; message?: string; details?: Array<{ field: string; message: string }> };
    }>
  ) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const status = error.response?.status ?? 500;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/refresh') &&
      !env.useMockApi
    ) {
      originalRequest._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post<{ data: { accessToken: string; user?: unknown } }>(
              `${env.apiBaseUrl}/auth/refresh`,
              {},
              { withCredentials: true }
            )
            .then((res) => {
              const nextToken = res.data.data.accessToken;
              setAccessToken(nextToken);
              if (res.data.data.user && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('invoiceflow:user-refreshed', { detail: res.data.data.user }));
              }
              return nextToken;
            })
            .catch(() => {
              setAccessToken(null);
              return null;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const newToken = await refreshPromise;
        if (newToken) {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return httpClient(originalRequest);
        }
      } catch {
        setAccessToken(null);
      }
    }

    const payload = error.response?.data?.error;
    return Promise.reject(
      new ApiError(
        payload?.message || error.message || 'An unexpected error occurred',
        status,
        payload?.code || 'API_ERROR',
        payload?.details
      )
    );
  }
);
