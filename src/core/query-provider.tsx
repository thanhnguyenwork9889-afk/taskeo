"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

const STALE_TIME_MS = 60_000;

function createQueryClient(): QueryClient {
  return new QueryClient({
    // Tải lại khi quay lại tab bật riêng ở query cần (workspace, thẻ Hoạt động, lịch: T132), không bật cho danh sách Drive.
    defaultOptions: { queries: { staleTime: STALE_TIME_MS, refetchOnWindowFocus: false } },
  });
}

/** TanStack Query cho phần giao diện trong app shell. Mỗi trình duyệt một QueryClient, giữ qua các lần render. */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
