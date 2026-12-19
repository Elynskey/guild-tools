/** The text to show in an error's collapsed "Error details" block. */
export function errorDetail(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
