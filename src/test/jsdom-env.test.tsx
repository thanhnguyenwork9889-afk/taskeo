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

/** Ca `cleanup()` chỉ có nghĩa khi ca render ngay trước nó vừa chạy; biến này canh đúng điều đó. */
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

    // Gieo cho ca `cleanup()` ngay dưới, và cho nó biết là ca này **đã** chạy.
    renderedInPreviousTest = true;
  });

  it("cleanup() của setup tháo cây DOM giữa các test", () => {
    // ⚠️ Ca này **cố ý phụ thuộc ca ngay trên**: chỉ `afterEach` mới quan sát được `cleanup()`, nên
    // một test đơn lẻ không tự kiểm được. Cái chốt là `renderedInPreviousTest`: chạy riêng ca này
    // (`vitest run -t "cleanup"` lúc ca trên bị lọc mất) thì nó **đỏ** ở khẳng định đầu, thay vì
    // xanh rỗng trên một DOM chưa bao giờ render (review R4).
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

// Ca dưới đây là **tự kiểm hạ tầng**, không tính vào vùng phủ của repo: nó chứng minh `vi.stubGlobal`
// + `Response` của jsdom hoạt động như các file test khác đang giả định, chứ không chặn đột biến nào
// trong `src/` (xoá nó đi thì chỉ mất một lời giải thích, không mất lớp chắn nào).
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
