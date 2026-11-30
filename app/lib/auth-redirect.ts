export function safeNext(
  value: string | null | undefined,
  fallback = "/profile",
): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return fallback;
  }
  return /^\/(?:login|reset-password|api\/)/.test(value) ? fallback : value;
}
