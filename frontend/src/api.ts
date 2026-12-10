import { ApiErrorPayload, StagesResponse, StatsResponse } from "./types";

export class ApiRequestError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    throw new ApiRequestError(
      res.status,
      "INVALID_RESPONSE",
      `Server returned invalid JSON (HTTP ${res.status})`
    );
  }
  if (!res.ok) {
    const errPayload = body as ApiErrorPayload;
    throw new ApiRequestError(
      res.status,
      errPayload?.error?.code || "HTTP_ERROR",
      errPayload?.error?.message || `Request failed with HTTP ${res.status}`
    );
  }
  return body as T;
}

export async function fetchStages(): Promise<StagesResponse> {
  const res = await fetch("/api/stages");
  return parseJsonOrThrow<StagesResponse>(res);
}

export async function fetchStats(options: {
  stage?: string;
  url?: string;
  refresh?: boolean;
}): Promise<StatsResponse> {
  const params = new URLSearchParams();
  if (options.url) {
    params.set("url", options.url);
  } else if (options.stage) {
    params.set("stage", options.stage);
  }
  if (options.refresh) {
    params.set("refresh", "true");
  }
  const res = await fetch(`/api/stats?${params.toString()}`);
  return parseJsonOrThrow<StatsResponse>(res);
}

export function buildIconUrl(iconPath: string | null): string | null {
  if (!iconPath) return null;
  return `/api/icon?path=${encodeURIComponent(iconPath)}`;
}
