import type { ApiErrorResponse, ApiSuccessResponse, PaginationMeta } from "../../../shared/types/index.js";
import { AppError } from "./errors.js";
import { getEnv } from "./env.js";
import { ZodError } from "zod";

export function buildSecurityHeaders(req?: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "X-XSS-Protection": "0",
  };

  const allowedOrigin = getEnv("FRONTEND_URL");
  const requestOrigin = req?.headers.get("origin");
  if (allowedOrigin && requestOrigin && requestOrigin === allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Idempotency-Key";
    headers["Vary"] = "Origin";
  }

  return headers;
}

export function jsonSuccess<T>(
  data: T,
  status = 200,
  meta?: PaginationMeta,
  extraHeaders?: Record<string, string>,
  req?: Request
): Response {
  const body: ApiSuccessResponse<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
  };

  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...buildSecurityHeaders(req),
      ...extraHeaders,
    },
  });
}

export function handleError(err: unknown, req?: Request): Response {
  if (err instanceof AppError) {
    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    };
    return new Response(JSON.stringify(body), {
      status: err.statusCode,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...buildSecurityHeaders(req),
      },
    });
  }

  if (err instanceof ZodError) {
    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: err.issues[0]?.message ?? "Request validation failed",
        details: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
    return new Response(JSON.stringify(body), {
      status: 400,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...buildSecurityHeaders(req),
      },
    });
  }

  // Postgres unique/check constraint mapping
  const pgCode =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";
  if (pgCode === "23505") {
    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: "DUPLICATE_RECORD",
        message: "A record with that unique value already exists.",
      },
    };
    return new Response(JSON.stringify(body), {
      status: 409,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...buildSecurityHeaders(req),
      },
    });
  }
  if (pgCode === "23503") {
    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: "FOREIGN_KEY_VIOLATION",
        message: "Operation blocked because related records depend on this entity.",
      },
    };
    return new Response(JSON.stringify(body), {
      status: 409,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...buildSecurityHeaders(req),
      },
    });
  }
  if (pgCode === "23514") {
    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: "CONSTRAINT_VIOLATION",
        message: "Data violates a database integrity constraint.",
      },
    };
    return new Response(JSON.stringify(body), {
      status: 400,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...buildSecurityHeaders(req),
      },
    });
  }

  console.error("[API_ERROR]", err);
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected server error occurred.",
    },
  };
  return new Response(JSON.stringify(body), {
    status: 500,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...buildSecurityHeaders(req),
    },
  });
}
