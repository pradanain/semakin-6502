import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface WhatsappPayload {
  target: string;
  message: string;
  schedule?: string | number;
  delay?: number;
  [key: string]: unknown;
}

type ProviderResponse = Record<string, unknown>;
type ErrorDetails = {
  name: string;
  status?: unknown;
  code?: unknown;
  errno?: unknown;
  address?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getErrorDetails(error: unknown): ErrorDetails {
  if (!isRecord(error)) return { name: 'UnknownError' };
  const cause = isRecord(error.cause) ? error.cause : undefined;
  return {
    name: typeof error.name === 'string' ? error.name : 'UnknownError',
    status: error.status,
    code: error.code ?? cause?.code,
    errno: error.errno ?? cause?.errno,
    address: cause?.address,
  };
}

function getProviderMessage(data: ProviderResponse | undefined, fallback: string): string {
  for (const key of ['message', 'detail', 'error']) {
    if (typeof data?.[key] === 'string' && data[key].length > 0) return data[key];
  }
  return fallback;
}

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly token?: string;
  private readonly apiUrl?: string;
  private readonly useBearer: boolean;

  constructor(private readonly config: ConfigService) {
    const fonnte = this.config.get<string>('FONNTE_TOKEN');
    const generic = this.config.get<string>('WHATSAPP_TOKEN');
    this.token = fonnte || generic || undefined;

    const rawUrl = this.config.get<string>('WHATSAPP_API_URL');
    if (rawUrl) {
      try {
        const url = new URL(rawUrl);
        if (!url.pathname.endsWith('/send')) {
          url.pathname = url.pathname.replace(/\/$/, '') + '/send';
          this.logger.warn("WHATSAPP_API_URL missing '/send' path; normalized provider endpoint");
        }
        this.apiUrl = url.toString();
      } catch {
        this.logger.warn('Invalid WHATSAPP_API_URL; WhatsApp delivery disabled');
        this.apiUrl = undefined;
      }
    } else {
      this.apiUrl = undefined;
    }

    const hasBearerPrefix = (this.token || '').toLowerCase().startsWith('bearer ');
    this.useBearer = !!generic && !hasBearerPrefix;
  }

  private maskTarget(target: string): string {
    const normalized = String(target || '');
    if (normalized.length <= 4) return '*'.repeat(normalized.length);
    return `${'*'.repeat(normalized.length - 4)}${normalized.slice(-4)}`;
  }

  async send(to: string, message: string, options: Record<string, unknown> = {}, maxAttempts = 1) {
    if (!this.apiUrl || !this.token) {
      this.logger.error('WhatsApp service is not configured properly');
      return;
    }

    const payload: WhatsappPayload = { target: to, message, ...options };
    const maskedTarget = this.maskTarget(to);

    const form = new FormData();
    for (const [k, v] of Object.entries(payload)) {
      if (v !== undefined && v !== null) {
        form.append(k, v instanceof Blob ? v : String(v));
      }
    }

    const headers: Record<string, string> = {
      Authorization: this.useBearer
        ? `Bearer ${String(this.token).replace(/^bearer\s+/i, '')}`
        : String(this.token),
    };

    const formHeaders = (
      form as FormData & { getHeaders?: () => Record<string, string> }
    ).getHeaders?.();
    if (formHeaders && formHeaders['content-type']) {
      headers['Content-Type'] = formHeaders['content-type'];
    }

    let urlForLog = this.apiUrl;
    try {
      const u = new URL(this.apiUrl);
      urlForLog = `${u.origin}${u.pathname}`;
    } catch {
      // Ignore invalid URL for logging mask; fall back to full value
    }

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        this.logger.debug('Sending WhatsApp message', {
          target: maskedTarget,
          options: {
            method: 'POST',
            hasContentType: Boolean(headers['Content-Type']),
          },
          url: urlForLog,
        });

        const res = await fetch(this.apiUrl, {
          method: 'POST',
          headers,
          body: form,
          signal: controller.signal,
        });

        if (!res.ok) {
          const text = await res.text();
          let data: ProviderResponse | undefined;
          try {
            const parsed: unknown = JSON.parse(text);
            data = isRecord(parsed) ? parsed : undefined;
          } catch {
            data = undefined;
          }

          const message = getProviderMessage(data, text || 'Unknown error');
          const quotaExceeded =
            res.status === 429 || data?.code === 'quota_exceeded' || /quota/i.test(message);

          if (quotaExceeded) {
            this.logger.error(`WhatsApp quota exhausted: ${res.status} ${res.statusText}`, {
              status: res.status,
              target: maskedTarget,
            });
            return {
              success: false,
              quotaExceeded: true,
              status: res.status,
              message,
              data,
            };
          }

          this.logger.error(`Failed to send WhatsApp message: ${res.status} ${res.statusText}`, {
            status: res.status,
            target: maskedTarget,
          });

          if (res.status >= 500 && attempt + 1 < maxAttempts) {
            continue;
          }
          throw new Error(`WhatsApp API responded with ${res.status}`);
        }

        const parsed: unknown = await res.json().catch(() => undefined);
        const data = isRecord(parsed) ? parsed : undefined;
        if (
          data?.success === false ||
          (typeof data?.message === 'string' && /error/i.test(data.message))
        ) {
          const errorMessage =
            typeof data?.message === 'string'
              ? data.message
              : 'WhatsApp API returned success: false';
          this.logger.error('WhatsApp API error', {
            status: res.status,
            target: maskedTarget,
          });
          throw new Error(errorMessage);
        }
        this.logger.debug('WhatsApp API accepted message', { target: maskedTarget });
        return data;
      } catch (err) {
        const details = getErrorDetails(err);
        if (details.name === 'AbortError') {
          this.logger.error('WhatsApp request timed out after 10s', {
            url: urlForLog,
            target: maskedTarget,
          });
        } else {
          this.logger.error('WhatsApp message send failed', {
            errorClass: details.name,
            status: details.status,
            code: details.code,
            errno: details.errno,
            address: details.address,
            url: urlForLog,
            target: maskedTarget,
          });
        }
        if (attempt + 1 >= maxAttempts) {
          throw err;
        }
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  async sendMessage(
    to: string,
    message: string,
    options: Record<string, unknown> = {},
    maxAttempts = 1
  ) {
    return this.send(to, message, options, maxAttempts);
  }
}
