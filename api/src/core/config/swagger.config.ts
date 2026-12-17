import { ConfigService } from '@nestjs/config';

export function shouldEnableSwagger(config: ConfigService): boolean {
  const explicit = config.get<string | boolean>('SWAGGER_ENABLED');
  if (explicit === true || String(explicit).toLowerCase() === 'true') return true;
  if (explicit === false || String(explicit).toLowerCase() === 'false') return false;
  return config.get<string>('NODE_ENV') !== 'production';
}
