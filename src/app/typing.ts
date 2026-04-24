import { logger } from "../util/logger.js";

export function createTypingController(deps: {
  isTypingSupported: () => Promise<boolean>;
  sendTyping: (
    peerId: string,
    command: "Typing" | "Cancel",
    contextToken?: string,
  ) => Promise<void>;
}) {
  let supported: boolean | null = null;

  return {
    async withTyping<T>(
      peerId: string,
      contextToken: string | undefined,
      run: () => Promise<T>,
    ): Promise<T> {
      if (supported === null) {
        try {
          supported = await deps.isTypingSupported();
        } catch (error) {
          supported = false;
          logger.warn("typing_support_check_failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (!supported) {
        return run();
      }

      try {
        await deps.sendTyping(peerId, "Typing", contextToken);
      } catch (error) {
        logger.warn("typing_start_failed", {
          peerId,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      try {
        return await run();
      } finally {
        try {
          await deps.sendTyping(peerId, "Cancel", contextToken);
        } catch (error) {
          logger.warn("typing_stop_failed", {
            peerId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
  };
}

export async function withTyping<T>(run: () => Promise<T>): Promise<T> {
  return run();
}
