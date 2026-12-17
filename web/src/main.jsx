import React from 'react';
import ReactDOM from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import { BrowserRouter } from 'react-router-dom';

import App from './App.jsx';
import './assets/styles/index.css';
import 'sweetalert2/dist/sweetalert2.min.css';
import './assets/styles/sweetalert-fix.css';
import 'react-toastify/dist/ReactToastify.css';
import './assets/styles/toast.css';
import { configureApiClient } from './lib/apiClient.js';
import { AuthProvider } from './pages/auth/useAuth.jsx';
import { ThemeProvider } from './theme/useTheme.jsx';

const runtimeWindow = Function("return typeof window !== 'undefined' ? window : undefined;")();

function resolveApiBaseUrl(runtime) {
  const fallbackOrigin = runtime?.location?.origin;
  const rawValue = import.meta.env.VITE_API_URL;

  let parsedUrl;
  const defaultOrigin = fallbackOrigin ?? 'http://localhost';

  try {
    parsedUrl = new URL(rawValue ?? defaultOrigin, fallbackOrigin ?? defaultOrigin);
  } catch (error) {
    console.warn(`Failed to parse VITE_API_URL. Falling back to ${defaultOrigin}.`, error);
    parsedUrl = new URL(defaultOrigin);
  }

  const isLocal = parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';

  const resolvedBeforeSanitizing = parsedUrl.href;
  const shouldForceHttps =
    runtime?.location?.protocol === 'https:' && parsedUrl.protocol === 'http:' && !isLocal;

  if (shouldForceHttps) {
    if (import.meta.env.PROD) {
      console.warn(
        `VITE_API_URL resolved to insecure endpoint "${resolvedBeforeSanitizing}". Forcing HTTPS to match current origin.`
      );
    }
    parsedUrl.protocol = 'https:';
  }

  return {
    baseUrl: parsedUrl.href.replace(/\/$/, ''),
    isLocal,
  };
}

let apiConfig;
let probedTls = false;

function ensureApiClientConfigured() {
  if (!apiConfig && runtimeWindow) {
    apiConfig = resolveApiBaseUrl(runtimeWindow);
  }

  if (apiConfig) {
    configureApiClient({ baseURL: apiConfig.baseUrl });

    if (import.meta.env.PROD && !apiConfig.isLocal && !probedTls) {
      probedTls = true;
      fetch(apiConfig.baseUrl, { method: 'HEAD', mode: 'no-cors' }).catch(() => {
        console.warn(
          `Unable to reach backend over HTTPS at ${apiConfig.baseUrl}. ` +
            `Please configure SSL before deployment.`
        );
      });
    }
  }
}

ensureApiClientConfigured();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <AuthProvider>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </AuthProvider>
      </BrowserRouter>
    </HelmetProvider>
  </React.StrictMode>
);
