import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { ConfigDiagnosticsService } from './config-diagnostics.service';
import { configurationValidationSchema } from './configuration.schema';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: configurationValidationSchema,
    }),
  ],
  providers: [ConfigDiagnosticsService],
})
export class AppConfigModule {}
