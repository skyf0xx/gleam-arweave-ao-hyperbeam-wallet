export function pluginErrorCode(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}
