export function errorMessage(err: unknown): string {
  if (err instanceof Error && /timeout/i.test(err.message)) {
    return "Request timed out. Please retry with a smaller question.";
  }

  return "Request failed. Please retry.";
}
