import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Test khói cho hạ tầng test component (T024 · P1). Không kiểm code nghiệp vụ nào — chỉ chứng minh
// bốn thứ mà mọi `*.test.tsx` sau này dựa vào, để khi một trong chúng vỡ thì lỗi chỉ về đúng đây
// chứ không hiện ra dưới dạng một test component nào đó đỏ vì lý do khó hiểu.

function Greeting({ name }: { name: string }) {
  return (
    <section>
      <h1>Xin chào {name}</h1>
      <button type="button">Bấm vào đây</button>
    </section>
  );
}

describe("hạ tầng test jsdom", () => {
  it("chạy trong jsdom: có document và window thật", () => {
    expect(typeof document).toBe("object");
    expect(document.body).toBeInstanceOf(HTMLElement);
    expect(window.location.href).toContain("http");
  });

  it("render được component React và matcher jest-dom hoạt động", () => {
    render(<Greeting name="Thanh" />);

    expect(screen.getByRole("heading", { name: "Xin chào Thanh" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bấm vào đây" })).toBeEnabled();
    expect(screen.queryByText("Xin chào Ai Đó")).not.toBeInTheDocument();
  });

  it("cleanup() của setup tháo cây DOM giữa các test", () => {
    // Test trước đã render <Greeting>; nếu afterEach(cleanup) không chạy thì nút vẫn còn đây.
    expect(screen.queryByRole("button", { name: "Bấm vào đây" })).not.toBeInTheDocument();
    expect(document.body.textContent).toBe("");
  });

  it("scrollIntoView đã được stub: gọi trên phần tử thật không ném lỗi", () => {
    // jsdom không có layout nên không cài đặt API này; search-dialog.tsx gọi nó khi đổi dòng chọn.
    expect(typeof Element.prototype.scrollIntoView).toBe("function");

    render(<Greeting name="Thanh" />);
    const button = screen.getByRole("button", { name: "Bấm vào đây" });

    expect(() => button.scrollIntoView({ block: "nearest" })).not.toThrow();
  });
});

describe("vi.stubGlobal với fetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("thay được fetch toàn cục, đếm số lần gọi và rẽ theo URL", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL) =>
        new Response(JSON.stringify({ url: String(input) }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetch("/api/files?q=abc");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/files?q=abc");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ url: "/api/files?q=abc" });
  });
});
