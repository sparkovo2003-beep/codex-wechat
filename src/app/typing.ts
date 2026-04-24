export async function withTyping<T>(run: () => Promise<T>): Promise<T> {
  return run();
}
