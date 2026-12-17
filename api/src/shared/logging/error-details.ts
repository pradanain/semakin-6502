export function getErrorClass(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}
