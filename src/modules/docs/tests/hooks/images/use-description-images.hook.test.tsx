import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderSuspendedInShell } from "@/test/render";
import { useDescriptionImages } from "../../../hooks/images/use-description-images";

function Reason() {
  return <p>{useDescriptionImages({ taskId: "t1" }).unavailable ?? "dùng được"}</p>;
}

describe("useDescriptionImages", () => {
  it.each([
    ["demo → nói cần đăng nhập", { isDemo: true }, /Bản dùng thử chưa chèn được hình/],
    ["chưa kết nối Drive → nói cần kết nối", { isDemo: false, driveConnected: false }, /Kết nối Google Drive để chèn hình/],
    ["đã kết nối → chèn được", { isDemo: false, driveConnected: true }, "dùng được"],
  ])("%s", async (_name, options, expected) => {
    await renderSuspendedInShell(<Reason />, options);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
