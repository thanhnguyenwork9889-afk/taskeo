/** Cấu hình `Sentry.init` dùng chung cho Node, Edge và trình duyệt: chỉ theo dõi lỗi. */
import type { ExhaustiveDataCollection } from "@sentry/nextjs";
import type { AppEnv } from "../../app";
import { dropBreadcrumb, filterSentryEvent } from "@/shared/utils/sentry-event-filter";

/** SDK bật mặc định mọi mục nên phải tắt từng mục; bản SDK mới thêm mục nào thì cũng phải tắt ở đây. */
const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 0,
} satisfies ExhaustiveDataCollection;

/** Danh sách cho phép: integration mới của SDK mặc định bị tắt. */
const ALLOWED_INTEGRATIONS: ReadonlySet<string> = new Set([
  "EventFilters",
  "FunctionToString",
  "BrowserApiErrors",
  "GlobalHandlers",
  "LinkedErrors",
  "Dedupe",
  "OnUncaughtException",
  "OnUnhandledRejection",
]);

function dropPayload(): null {
  return null;
}

function keepAllowedIntegrations<T extends { name: string }>(integrations: T[]): T[] {
  return integrations.filter((integration) => ALLOWED_INTEGRATIONS.has(integration.name));
}

interface SentryOptionsInput {
  dsn: string | null;
  environment: AppEnv;
  release: string | undefined;
}

/** Không có DSN → `null`: không khởi tạo SDK. */
export function buildSentryOptions({ dsn, environment, release }: SentryOptionsInput) {
  if (dsn === null) return null;
  return {
    dsn,
    environment,
    release,
    // Ghi rõ `false`: để trống thì SDK đọc SENTRY_DEBUG và log debug có message lỗi.
    debug: false,
    dataCollection: DATA_COLLECTION,
    integrations: keepAllowedIntegrations,
    beforeSend: filterSentryEvent,
    traceLifecycle: "static" as const,
    beforeSendTransaction: dropPayload,
    // SDK không có option tắt logs / metrics, nên bỏ ở bước gửi.
    beforeSendLog: dropPayload,
    beforeSendMetric: dropPayload,
    beforeBreadcrumb: dropBreadcrumb,
    maxBreadcrumbs: 0,
    sendClientReports: false,
    spotlight: false,
    enableOpenTelemetrySetup: false,
  };
}
