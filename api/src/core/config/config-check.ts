import 'dotenv/config';
import { runDiagnosticsFromEnv } from './config-diagnostics.util';

const { errors, warnings } = runDiagnosticsFromEnv(process.env);

if (warnings.length) {
  console.warn('Config warnings:');
  for (const w of warnings) console.warn(`- ${w}`);
  console.warn('');
}

if (errors.length) {
  console.error('Config errors:');
  for (const e of errors) console.error(`- ${e}`);
  process.exitCode = 1;
} else {
  console.log('Config OK');
}
