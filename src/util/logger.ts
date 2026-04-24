export type LogFields = Record<string, string | number | boolean | null | undefined>;

function emit(
  level: "info" | "warn" | "error",
  message: string,
  fields?: LogFields,
): void {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      message,
      fields: fields ?? null,
    }),
  );
}

export { emit };

export const logger = {
  info(message: string, fields?: LogFields): void {
    emit("info", message, fields);
  },
  warn(message: string, fields?: LogFields): void {
    emit("warn", message, fields);
  },
  error(message: string, fields?: LogFields): void {
    emit("error", message, fields);
  },
};
