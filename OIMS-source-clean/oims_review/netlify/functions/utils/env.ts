export function getEnv(key: string): string | undefined {
  const netlifyGlobal = (
    globalThis as { Netlify?: { env?: { get(k: string): string | undefined } } }
  ).Netlify;
  if (netlifyGlobal?.env?.get) {
    const val = netlifyGlobal.env.get(key);
    if (val !== undefined && val !== "") return val;
  }
  const val = process.env[key];
  return val !== undefined && val !== "" ? val : undefined;
}

export function requireEnv(key: string): string {
  const val = getEnv(key);
  if (!val) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return val;
}

export function getJwtSecret(): Uint8Array {
  const secret = getEnv("JWT_SECRET");
  if (!secret || secret.length < 32) {
    if (getEnv("NODE_ENV") === "test") {
      return new TextEncoder().encode("test-jwt-secret-minimum-32-chars-long-oims");
    }
    throw new Error(
      "JWT_SECRET environment variable must be configured and at least 32 characters long."
    );
  }
  return new TextEncoder().encode(secret);
}

export function isProduction(): boolean {
  return getEnv("NODE_ENV") === "production";
}
