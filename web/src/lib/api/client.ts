import type { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { apiErrorBodySchema, fieldIssueSchema, type FieldIssue } from "./schemas";

export const NETWORK_ERROR_MESSAGE = "No se pudo conectar con la API de VoyBus";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get fieldIssues(): FieldIssue[] {
    const parsed = fieldIssueSchema.safeParse(this.details);
    return parsed.success ? parsed.data : [];
  }
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler;
}

function apiBaseUrl(): string {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base)
    throw new ApiError(0, "CONFIG", "Falta NEXT_PUBLIC_API_URL en la configuración de la web");
  return base.replace(/\/+$/, "");
}

interface ApiFetchOptions<S extends z.ZodType> {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  schema: S;
  /** false en el ingreso: un 401 ahí es una clave mala, no una sesión vencida. */
  auth?: boolean;
  signal?: AbortSignal;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function apiFetch<S extends z.ZodType>(
  path: string,
  { method = "GET", body, schema, auth = true, signal }: ApiFetchOptions<S>,
): Promise<z.infer<S>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getSession()?.token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "NETWORK_ERROR", NETWORK_ERROR_MESSAGE);
  }

  const payload = await readJson(response);

  if (!response.ok) {
    const parsed = apiErrorBodySchema.safeParse(payload);
    const error = parsed.success
      ? new ApiError(
          response.status,
          parsed.data.error.code,
          parsed.data.error.message,
          parsed.data.error.details,
        )
      : new ApiError(response.status, "HTTP_ERROR", `La API respondió ${response.status}`);
    if (response.status === 401 && auth) onUnauthorized?.();
    throw error;
  }

  const result = schema.safeParse(payload);
  if (!result.success) {
    const where = result.error.issues
      .slice(0, 3)
      .map((issue) => issue.path.join(".") || "(raíz)")
      .join(", ");
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      `La respuesta de ${method} ${path} no tiene la forma esperada (${where})`,
    );
  }
  return result.data;
}
