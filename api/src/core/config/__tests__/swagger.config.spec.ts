import { ConfigService } from '@nestjs/config';

import { shouldEnableSwagger } from '../swagger.config';

const config = (values: Record<string, unknown>) =>
  ({ get: (key: string) => values[key] }) as ConfigService;

describe('shouldEnableSwagger', () => {
  it('is enabled by default outside production', () => {
    expect(shouldEnableSwagger(config({ NODE_ENV: 'development' }))).toBe(true);
  });

  it('is disabled by default in production', () => {
    expect(shouldEnableSwagger(config({ NODE_ENV: 'production' }))).toBe(false);
  });

  it('can be explicitly enabled in production', () => {
    expect(shouldEnableSwagger(config({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }))).toBe(
      true
    );
  });
});
