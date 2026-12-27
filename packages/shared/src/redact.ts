const SECRET_PATTERNS = [
  /Bearer\s+[A-Za-z0-9._\-]+/gi,
  /tg_[A-Za-z0-9._\-]{12,}/g,
  /AIza[0-9A-Za-z_\-]{20,}/g,
  /password["']?\s*[:=]\s*["']?[^"'\s,}]+/gi,
  /token["']?\s*[:=]\s*["']?[^"'\s,}]+/gi,
  /secret["']?\s*[:=]\s*["']?[^"'\s,}]+/gi,
];

export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, "[REDACTED]");
  }
  return output;
}

export function safeLogObject(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (/secret|password|token|authorization|apikey|api_key/i.test(key)) {
      result[key] = "[REDACTED]";
      continue;
    }
    if (typeof value === "string") {
      result[key] = redactSecrets(value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = safeLogObject(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}
