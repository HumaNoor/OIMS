import { ValidationError } from "./errors.js";

export async function parseJsonBody<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
}

export function getQuery(req: Request): URLSearchParams {
  return new URL(req.url).searchParams;
}

export function getBooleanParam(
  query: URLSearchParams,
  key: string
): boolean | undefined {
  const val = query.get(key);
  if (val === "true") return true;
  if (val === "false") return false;
  return undefined;
}
