import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

function Greeting({ name }: { name: string }) {
  return (
    <section>
      <h1>Xin chào {name}</h1>
      <button type="button">Bấm vào đây</button>
    </section>
  );
}

let renderedInPreviousTest = false;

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

    renderedInPreviousTest = true;
  });

  it("cleanup() của setup tháo cây DOM giữa các test", () => {
    // ⚠️ Ca này cố ý phụ thuộc ca ngay trên: chỉ `afterEach` mới quan sát được `cleanup()`, nên một test đơn
    // lẻ không tự kiểm được.
    expect(renderedInPreviousTest).toBe(true);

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

describe("vi.stubGlobal với fetch (tự kiểm hạ tầng)", () => {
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
