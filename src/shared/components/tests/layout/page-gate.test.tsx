import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageGate, ShellReadyContext } from "../../layout/page-gate";

const LOADING_TEXT = "Đang tải không gian làm việc...";

describe("PageGate", () => {
  it("ngoài shell sẵn sàng (khung chờ của AppShell) → khung chờ, không render nội dung trang", () => {
    render(
      <PageGate>
        <p>Nội dung trang</p>
      </PageGate>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(LOADING_TEXT);
    expect(screen.queryByText("Nội dung trang")).not.toBeInTheDocument();
  });

  it("trong ShellFrame (ShellReadyContext = true) → nội dung trang, không khung chờ", () => {
    render(
      <ShellReadyContext value>
        <PageGate>
          <p>Nội dung trang</p>
        </PageGate>
      </ShellReadyContext>,
    );

    expect(screen.getByText("Nội dung trang")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
