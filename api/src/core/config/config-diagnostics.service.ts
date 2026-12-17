import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { runDiagnosticsFromEnv } from './config-diagnostics.util';

@Injectable()
export class ConfigDiagnosticsService implements OnModuleInit {
  private readonly logger = new Logger(ConfigDiagnosticsService.name);

  onModuleInit() {
    const { errors, warnings } = runDiagnosticsFromEnv(process.env);

    for (const w of warnings) {
      this.logger.warn(`[config] ${w}`);
    }
    if (errors.length) {
      for (const e of errors) {
        this.logger.error(`[config] ${e}`);
      }
      throw new Error(`Konfigurasi tidak valid (${errors.length} error).`);
    }
  }
}
