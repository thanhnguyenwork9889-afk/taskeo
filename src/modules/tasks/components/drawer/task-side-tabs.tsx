"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { control, cx } from "@/shared/components/ui/styles";

export interface SideTab {
  id: string;
  label: string;
  count: number;
  content: ReactNode;
}

/**
 * Thẻ của cột phải; mũi tên trái / phải, Home, End chuyển thẻ. Thẻ không chọn chỉ bị ẩn chứ không gỡ: gỡ sẽ huỷ
 * việc chọn / gắn file đang chạy.
 */
export function TaskSideTabs({ label, tabs }: { label: string; tabs: readonly SideTab[] }) {
  const baseId = useId();
  const list = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState(tabs[0]?.id);

  const onKeyDown = (event: KeyboardEvent) => {
    const current = tabs.findIndex((tab) => tab.id === activeId);
    const targets: Partial<Record<string, number>> = {
      ArrowRight: (current + 1) % tabs.length,
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActiveId(tabs[next].id);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <>
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex shrink-0 gap-2 border-b border-line px-5 md:px-6">
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-controls={`${baseId}-panel-${tab.id}`}
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveId(tab.id)}
              className={cx(
                control,
                "-mb-px flex items-center gap-2 rounded-b-none border-b-2 px-2 text-sm",
                active ? "border-brand font-semibold text-brand-ink" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {tab.label}
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-muted">{tab.count}</span>
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${baseId}-panel-${tab.id}`}
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={tab.id !== activeId}
          // Nhật ký dài không có gì để focus: cho bàn phím vào để cuộn.
          tabIndex={0}
          className="p-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand md:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
        >
          {tab.content}
        </div>
      ))}
    </>
  );
}
