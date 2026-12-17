export interface DiagnosticsResult {
  errors: string[];
  warnings: string[];
}

function has(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function runDiagnosticsFromEnv(env: NodeJS.ProcessEnv): DiagnosticsResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const nodeEnv = env.NODE_ENV;
  const isProd = nodeEnv === 'production';

  // JWT secret
  if (!has(env.JWT_SECRET)) {
    errors.push('JWT_SECRET belum diatur.');
  } else if (env.JWT_SECRET.length < 16) {
    errors.push('JWT_SECRET minimal 16 karakter.');
  } else if (isProd && env.JWT_SECRET.length < 32) {
    warnings.push('JWT_SECRET sebaiknya >= 32 karakter pada production.');
  }

  // Database: either DATABASE_URL or pieces
  if (has(env.DATABASE_URL)) {
    try {
      const u = new URL(env.DATABASE_URL);
      if (u.protocol !== 'mysql:') {
        errors.push('DATABASE_URL harus menggunakan skema mysql://');
      }
      if (!u.hostname || !u.pathname.replace(/^\//, '')) {
        errors.push('DATABASE_URL tidak lengkap (host atau nama database kosong).');
      }
    } catch {
      errors.push('DATABASE_URL tidak valid.');
    }
  } else {
    if (!has(env.DATABASE_HOST) || !has(env.DATABASE_USER) || !has(env.DATABASE_NAME)) {
      errors.push(
        'Koneksi database belum lengkap. Atur DATABASE_URL atau ketiga variabel: DATABASE_HOST, DATABASE_USER, DATABASE_NAME.'
      );
    }
  }

  // CORS_ORIGIN (optional but recommended)
  if (has(env.CORS_ORIGIN)) {
    const items = env.CORS_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const origin of items) {
      if (origin === '*') continue;
      try {
        const u = new URL(origin);
        if (!/^https?:$/.test(u.protocol)) {
          warnings.push(`CORS_ORIGIN berisi protokol tidak umum: ${origin}`);
        }
      } catch {
        warnings.push(`CORS_ORIGIN item tidak valid: ${origin}`);
      }
    }
  } else if (isProd) {
    warnings.push('CORS_ORIGIN tidak diatur pada production (disarankan diisi eksplisit).');
  }

  // Redis URL (optional)
  if (has(env.REDIS_URL)) {
    try {
      const u = new URL(env.REDIS_URL);
      if (u.protocol !== 'redis:' && u.protocol !== 'rediss:') {
        warnings.push('REDIS_URL sebaiknya menggunakan redis:// atau rediss://');
      }
    } catch {
      warnings.push('REDIS_URL tidak valid.');
    }
  }

  // Web URL (optional)
  if (has(env.WEB_URL)) {
    try {
      const u = new URL(env.WEB_URL);
      if (isProd && u.protocol !== 'https:') {
        warnings.push('WEB_URL pada production sebaiknya menggunakan HTTPS.');
      }
    } catch {
      warnings.push('WEB_URL tidak valid.');
    }
  }

  // WhatsApp / notification tokens
  const hasFonnte = has(env.FONNTE_TOKEN);
  const hasGeneric = has(env.WHATSAPP_TOKEN);
  if (!hasFonnte && !hasGeneric) {
    warnings.push(
      'Token notifikasi (FONNTE_TOKEN/WHATSAPP_TOKEN) tidak diatur. Notifikasi akan non-aktif.'
    );
  }

  // WhatsApp API URL (optional here; service melakukan normalisasi /send)
  if (has(env.WHATSAPP_API_URL)) {
    try {
      const url = new URL(env.WHATSAPP_API_URL);
      if (!url.pathname.endsWith('/send')) {
        warnings.push('WHATSAPP_API_URL tidak berakhiran /send (akan dinormalisasi saat runtime).');
      }
    } catch {
      warnings.push('WHATSAPP_API_URL tidak valid.');
    }
  }

  // Throttling basic sanity
  if (has(env.THROTTLE_TTL)) {
    const ttl = Number(env.THROTTLE_TTL);
    if (!Number.isFinite(ttl) || ttl <= 0) {
      warnings.push('THROTTLE_TTL harus berupa angka > 0.');
    }
  }
  if (has(env.THROTTLE_LIMIT)) {
    const lim = Number(env.THROTTLE_LIMIT);
    if (!Number.isFinite(lim) || lim <= 0) {
      warnings.push('THROTTLE_LIMIT harus berupa angka > 0.');
    }
  }

  return { errors, warnings };
}
