import { logger } from "../util/logger.js";

export function createTypingController(deps: {
  isTypingSupported: (
    peerId: string,
    contextToken?: string,
  ) => Promise<boolean>;
  sendTyping: (
    peerId: string,
    command: "Typing" | "Cancel",
    contextToken?: string,
  ) => Promise<void>;
}) {
  return {
    async withTyping<T>(
      peerId: string,
      contextToken: string | undefined,
      run: () => Promise<T>,
    ): Promise<T> {
      let supported = false;
      try {
        supported = await deps.isTypingSupported(peerId, contextToken);
      } catch (error) {
        logger.warn("typing_support_check_failed", {
          peerId,
          error: error instanceof Error ? error.message : String(error),
        });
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
