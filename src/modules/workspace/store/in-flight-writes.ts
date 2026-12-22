import type { QueryKey } from "@tanstack/react-query";

// Đếm thao tác ghi đang bay theo từng query key (T029 · R14). Provider configured bắt đầu một lần ghi
// bằng `begin(keys)` và kết thúc bằng `end(keys)`; chỉ những key mà bộ đếm về 0 mới được invalidate.
// Nhờ vậy refetch của lần ghi trước không đè bản lạc quan của lần ghi sau trên cùng danh sách: key
// vẫn luôn được invalidate, chỉ là ở lần ghi **cuối** cùng kết thúc (thành công hay lỗi).
// Không React, không gọi QueryClient: chỉ đếm, để test thuần.

export interface InFlightWrites {
  /** Tăng bộ đếm của mỗi key (một lần ghi bắt đầu). */
  begin(keys: readonly QueryKey[]): void;
  /** Giảm bộ đếm của mỗi key; trả các key đã về 0 (cần invalidate ngay), theo thứ tự đầu vào. */
  end(keys: readonly QueryKey[]): QueryKey[];
  /** Số lần ghi đang bay có đụng `key` (cho test / chẩn đoán). */
  count(key: QueryKey): number;
  /** Còn lần ghi nào chưa gửi xong (đang bay hoặc đang xếp hàng) không. */
  pending(): boolean;
}

const hashKey = (key: QueryKey): string => JSON.stringify(key);

export function createInFlightWrites(): InFlightWrites {
  const counts = new Map<string, number>();
  return {
    begin(keys) {
      for (const key of keys) {
        const hash = hashKey(key);
        counts.set(hash, (counts.get(hash) ?? 0) + 1);
      }
    },
    end(keys) {
      const settled: QueryKey[] = [];
      for (const key of keys) {
        const hash = hashKey(key);
        const next = (counts.get(hash) ?? 0) - 1;
        if (next > 0) {
          counts.set(hash, next);
        } else {
          counts.delete(hash);
          settled.push(key);
        }
      }
      return settled;
    },
    count(key) {
      return counts.get(hashKey(key)) ?? 0;
    },
    pending() {
      return counts.size > 0;
    },
  };
}

// Hàng đợi ghi theo thực thể (T029 · R18). Bộ đếm ở trên chỉ hoãn invalidate; còn hai PATCH / DELETE
// cho **cùng** một id vẫn có thể tới server sai thứ tự và giá trị cuối người dùng chọn bị mất. `run`
// nối `task` vào sau lần ghi trước của cùng `key` (gọi đồng bộ lúc bắt đầu thao tác nên thứ tự gửi
// đúng thứ tự gọi). Lần trước lỗi không chặn lần sau; khoá rảnh thì bị xoá khỏi map.

export interface EntityWriteQueue {
  /** Chạy `task` sau khi mọi `task` đã xếp trước đó cho cùng `key` kết thúc (thành công hay lỗi). */
  run<T>(key: string, task: () => Promise<T>): Promise<T>;
  /** Số khoá còn lần ghi đang chờ / đang chạy (cho test / chẩn đoán). */
  size(): number;
}

const ignore = () => undefined;

export function createEntityWriteQueue(): EntityWriteQueue {
  const tails = new Map<string, Promise<void>>();
  return {
    run(key, task) {
      const previous = tails.get(key) ?? Promise.resolve();
      const result = previous.then(task);
      // `tail` không bao giờ reject: lần ghi sau vẫn chạy khi lần này lỗi.
      const tail = result.then(ignore, ignore);
      tails.set(key, tail);
      void tail.then(() => {
        if (tails.get(key) === tail) tails.delete(key);
      });
      return result;
    },
    size() {
      return tails.size;
    },
  };
}
