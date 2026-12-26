// Lớp gọi API dùng chung của `components/layout`: gửi request, đọc envelope `{ data, error }`, lỗi có
// `status` / `code`, predicate `retry` của TanStack Query.

import {
  API_READ_TIMEOUT_MESSAGE,
  API_READ_TIMEOUT_MS,
  API_TIMEOUT_CODE,
  API_WRITE_TIMEOUT_MESSAGE,
  API_WRITE_TIMEOUT_MS,
} from "@/shared/constants/timeouts";
import { withEitherSignal } from "./abort-signal";

/** Câu thông báo khi API không trả `error.message` dùng được (kể cả body không phải JSON). */
export const API_FALLBACK_MESSAGE = "Không gọi được máy chủ";
/** Câu thông báo khi phản hồi 2xx nhưng sai hình dạng (JSON hỏng hoặc `parse` trả `null`). */
export const API_MALFORMED_MESSAGE = "Phản hồi từ máy chủ không hợp lệ";
const MAX_NETWORK_RETRIES = 1;

/** Lỗi khi API trả mã không OK hoặc phản hồi sai hình dạng. */
export class ApiEnvelopeError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CreateDocRequestError";
    this.status = status;
    this.code = code;
  }
}

/** Object thuần (không phải mảng, không phải null) — guard dùng chung cho mọi hàm đọc body. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorFromBody(body: unknown, status: number): ApiEnvelopeError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" && error.message.trim() ? error.message : API_FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new ApiEnvelopeError(message, status, code);
}

/** Đọc JSON; JSON hỏng → `{ ok: false }`. */
async function readBody(response: Response, signal?: AbortSignal): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await response.json() };
  } catch (error) {
    if (signal?.aborted) throw signal.reason ?? error;
    return { ok: false };
  }
}

interface RequestTimeoutOptions {
  timeoutMs: number;
  /** Câu của lỗi quá hạn. */
  message: string;
  /** Signal của nơi gọi (TanStack Query…); abort → ném lại lý do abort gốc. */
  signal?: AbortSignal;
}

/** Chạy `run` (gồm cả `fetch` lẫn đọc body) với hạn chờ `timeoutMs`; `run` phải dừng theo signal nhận được. */
export async function withRequestTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  { timeoutMs, message, signal }: RequestTimeoutOptions,
): Promise<T> {
  const timeout = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = !signal?.aborted;
    timeout.abort();
  }, timeoutMs);
  try {
    return await (signal ? withEitherSignal(signal, timeout.signal, run) : run(timeout.signal));
  } catch (error) {
    if (timedOut) throw new ApiEnvelopeError(message, 0, API_TIMEOUT_CODE);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Lỗi quá hạn chờ phía client (`status` 0; server trả cùng `code` kèm status thật thì không tính). */
export function isApiTimeoutError(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 0 && error.code === API_TIMEOUT_CODE;
}

/** Hạn và câu báo mặc định theo method: GET (hoặc không ghi) là đọc, còn lại là ghi. */
function defaultTimeoutFor(method: string | undefined): { timeoutMs: number; message: string } {
  if ((method ?? "GET").toUpperCase() === "GET") {
    return { timeoutMs: API_READ_TIMEOUT_MS, message: API_READ_TIMEOUT_MESSAGE };
  }
  return { timeoutMs: API_WRITE_TIMEOUT_MS, message: API_WRITE_TIMEOUT_MESSAGE };
}

/**
 * Gửi request, đọc envelope `{ data, error }`; mã không OK / JSON hỏng / `parse` trả `null` →
 * `ApiEnvelopeError` (status, `error.code` nếu có).
 */
export async function requestJson<T>(
  url: string,
  init: RequestInit,
  parse: (body: unknown) => T | null,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const fallback = defaultTimeoutFor(init.method);
  const send = async (signal: AbortSignal): Promise<T> => {
    const headers = { Accept: "application/json", ...init.headers };
    const response = await fetch(url, { ...init, headers, signal });
    const body = await readBody(response, init.signal ?? undefined);
    if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
    const value = body.ok ? parse(body.value) : null;
    if (value === null) throw new ApiEnvelopeError(API_MALFORMED_MESSAGE, response.status);
    return value;
  };
  return withRequestTimeout(send, {
    timeoutMs: options.timeoutMs ?? fallback.timeoutMs,
    message: fallback.message,
    signal: init.signal ?? undefined,
  });
}

/** Predicate `retry` của TanStack Query: quá hạn và 4xx không thử lại; 5xx / lỗi mạng thử lại tối đa 1 lần. */
export function shouldRetryApiQuery(failureCount: number, error: unknown): boolean {
  if (isApiTimeoutError(error)) return false;
  if (error instanceof ApiEnvelopeError && error.status >= 400 && error.status < 500) return false;
  return failureCount < MAX_NETWORK_RETRIES;
}
