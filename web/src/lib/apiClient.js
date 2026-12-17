import axios from 'axios';
import { toast } from 'react-toastify';

import camelizeKeys from '../utils/camelizeKeys';

const apiClient = axios;
const responseCache = new Map();
const GET_TTL = 5000;
const MAX_CACHE_SIZE = 100;

let configured = false;
let cacheContext = 'anonymous';

if (!apiClient.interceptors) {
  apiClient.interceptors = { request: { use: () => {} }, response: { use: () => {} } };
}
if (!apiClient.defaults) apiClient.defaults = {};

function readCookie(name) {
  if (typeof document === 'undefined') return null;
  const value = document.cookie
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.split('=')[1]) : null;
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = sortValue(value[key]);
        return result;
      }, {});
  }
  return value;
}

function stableStringify(value) {
  if (!value) return '';
  if (typeof value !== 'object') return String(value);
  return JSON.stringify(sortValue(value));
}

export function makeHttpCacheKey(config, context = cacheContext) {
  const method = (config.method || 'get').toLowerCase();
  const baseURL = config.baseURL || apiClient.defaults.baseURL || '';
  return `${context}:${method}:${baseURL}:${config.url || ''}?${stableStringify(config.params)}`;
}

function pruneCache() {
  const now = Date.now();
  for (const [key, entry] of responseCache.entries()) {
    if (now - entry.at > GET_TTL) responseCache.delete(key);
  }
}

export function clearHttpCache() {
  responseCache.clear();
}

export function setHttpCacheContext(context) {
  const next = context || 'anonymous';
  if (next !== cacheContext) {
    cacheContext = next;
    clearHttpCache();
  }
}

export function isRequestCanceled(error) {
  return apiClient.isCancel?.(error) || error?.code === 'ERR_CANCELED';
}

export function configureApiClient({ baseURL } = {}) {
  if (baseURL) apiClient.defaults.baseURL = baseURL;
  apiClient.defaults.withCredentials = true;
  configured = true;
  return apiClient;
}

export function ensureApiConfigured() {
  if (!configured) configureApiClient();
  return apiClient;
}

apiClient.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  if (!['get', 'head', 'options'].includes(method)) {
    const csrf = readCookie('csrf_token');
    if (csrf) {
      config.headers = config.headers || {};
      config.headers['X-CSRF-Token'] = csrf;
    }
  }

  if (method === 'get') {
    pruneCache();
    const hit = responseCache.get(makeHttpCacheKey(config));
    if (hit && Date.now() - hit.at < GET_TTL) {
      config.__fromCache = true;
      config.adapter = async () => ({
        data: hit.payload.data,
        status: hit.payload.status,
        statusText: hit.payload.statusText,
        headers: hit.payload.headers,
        config,
        request: undefined,
      });
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    if (response.data && typeof response.data === 'object') {
      response.data = camelizeKeys(response.data);
    }

    const config = response.config || {};
    const method = (config.method || 'get').toLowerCase();
    if (!config.__fromCache && method === 'get') {
      responseCache.set(makeHttpCacheKey(config), {
        at: Date.now(),
        payload: {
          data: response.data,
          headers: response.headers ?? {},
          status: response.status ?? 200,
          statusText: response.statusText ?? 'OK',
        },
      });
      while (responseCache.size > MAX_CACHE_SIZE) {
        responseCache.delete(responseCache.keys().next().value);
      }
    } else if (method !== 'get') {
      clearHttpCache();
    }
    return response;
  },
  async (error) => {
    if (isRequestCanceled(error)) return Promise.reject(error);

    const config = error?.config || {};
    const status = error?.response?.status;
    const shouldRetry = status === 429 || status === 503;
    config.__retryCount = config.__retryCount || 0;
    if (shouldRetry && config.__retryCount < 3) {
      config.__retryCount += 1;
      const delay = 500 * 2 ** (config.__retryCount - 1) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return apiClient.request(config);
    }

    const message = error.response?.data?.message || error.message;
    if (message && !config.suppressToast) toast.error(message);
    if (status === 401 && typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

configureApiClient();

export default apiClient;
