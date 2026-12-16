import "server-only";
import { z } from "zod";
import {
  isJsonContentType,
  UNSUPPORTED_MEDIA_TYPE_CODE,
  UNSUPPORTED_MEDIA_TYPE_MESSAGE,
} from "@/shared/utils/request-guard";
import { hasNoNul, ID_MAX_LENGTH } from "@/shared/schemas/validation";
import { summarizeError } from "@/core/error-summary";
import { reportServerError } from "../monitoring/report-server-error";
import { RATE_LIMITED_CODE } from "@/shared/constants/limits";

/**
 * Lỗi trả cho client: thông điệp ngắn, `details` chỉ có khi là lỗi validate, `code` chỉ có khi
 * client cần phân biệt loại lỗi (vd `drive_not_connected`).
 */
export interface ApiError {
  message: string;
  details?: unknown;
  code?: string;
}

/** Dạng phản hồi chung của mọi API route. */
export type ApiResponse<T> = { data: T; error: null } | { data: null; error: ApiError };

export type JsonReadResult = { ok: true; value: unknown } | { ok: false; response: Response };

const INVALID_JSON_MESSAGE = "Dữ liệu gửi lên không phải JSON hợp lệ";
const VALIDATION_MESSAGE = "Dữ liệu gửi lên không hợp lệ";
const UNAUTHORIZED_MESSAGE = "Bạn cần đăng nhập để tiếp tục";
const UNAVAILABLE_MESSAGE = "Máy chủ chưa được cấu hình đăng nhập và cơ sở dữ liệu";
const UNEXPECTED_MESSAGE = "Đã có lỗi xảy ra, vui lòng thử lại sau";
const TOO_MANY_REQUESTS_MESSAGE = "Bạn thao tác quá nhanh, vui lòng thử lại sau";

export function ok<T>(data: T, status = 200): Response {
  const body: ApiResponse<T> = { data, error: null };
  return Response.json(body, { status });
}

export function fail(status: number, message: string, details?: unknown): Response {
  const error: ApiError = details === undefined ? { message } : { message, details };
  const body: ApiResponse<never> = { data: null, error };
  return Response.json(body, { status });
}

/** Như `fail` nhưng kèm `error.code` máy đọc được (không kèm `details`). */
export function failWithCode(status: number, message: string, code: string): Response {
  const body: ApiResponse<never> = { data: null, error: { message, code } };
  return Response.json(body, { status });
}

export function unauthorized(): Response {
  return fail(401, UNAUTHORIZED_MESSAGE);
}

/** 429 `rate_limited` kèm header `Retry-After` (giây). */
export function tooManyRequests(retryAfterSeconds: number, message = TOO_MANY_REQUESTS_MESSAGE): Response {
  const response = failWithCode(429, message, RATE_LIMITED_CODE);
  response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}

export function unavailable(): Response {
  return fail(503, UNAVAILABLE_MESSAGE);
}

/** Lỗi Zod → 400 kèm `details = z.flattenError(err)` để client hiện lỗi theo trường. */
export function validationError(error: z.ZodError): Response {
  return fail(400, VALIDATION_MESSAGE, z.flattenError(error));
}

/**
 * Đọc body JSON. `Content-Type` phải là `application/json` (cho phép tham số như `; charset=utf-8`,
 * không phân biệt hoa thường); sai hoặc vắng → 415 `unsupported_media_type` mà không đọc body, để
 * chặn form HTML / `text/plain` gửi từ trang khác (request "simple" không cần preflight, T053).
 * Body hỏng hoặc rỗng → phản hồi 400 dựng sẵn.
 */
export async function readJson(request: Request): Promise<JsonReadResult> {
  if (!isJsonContentType(request.headers.get("content-type"))) {
    return {
      ok: false,
      response: failWithCode(415, UNSUPPORTED_MEDIA_TYPE_MESSAGE, UNSUPPORTED_MEDIA_TYPE_CODE),
    };
  }
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return { ok: false, response: fail(400, INVALID_JSON_MESSAGE) };
  }
}

/**
 * Lỗi không lường trước: log ngữ cảnh + tóm tắt lỗi (name, code, vị trí trong code; không message,
 * vì message có thể lặp lại nội dung người dùng), gửi về Sentry, trả 500 chung.
 */
export function handleUnexpected(error: unknown, context: string): Response {
  console.error(context, summarizeError(error));
  reportServerError(error, context);
  return fail(500, UNEXPECTED_MESSAGE);
}

/** Query có key gửi lặp (vd `?limit=1&limit=2`) → thông điệp 400. */
export function duplicateQueryKeyMessage(key: string): string {
  return `Tham số "${key}" chỉ được gửi một lần`;
}

/** id trong URL rỗng, quá dài hoặc có NUL → route coi như không tồn tại (404), không gọi DB. */
export function isValidRouteId(id: string): boolean {
  return id.length > 0 && id.length <= ID_MAX_LENGTH && hasNoNul(id);
}
