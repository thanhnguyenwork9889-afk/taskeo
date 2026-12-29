import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DocKindFilter } from "../../../components/files/doc-kind-filter";
import { parseDocKindParam } from "../../../services/files/docs-params";

function chips() {
  return within(screen.getByRole("navigation", { name: "Lọc theo loại" })).getAllByRole("link");
}

/** Nhãn của các chip đang được đánh dấu `aria-current`. */
function current() {
  return chips()
    .filter((link) => link.getAttribute("aria-current") === "true")
    .map((link) => link.textContent);
}

describe("DocKindFilter", () => {
  it("mỗi chip là link tới đúng URL lọc", () => {
    render(<DocKindFilter active={null} />);

    expect(chips().map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Tất cả", "/docs"],
      ["Soạn thảo", "/docs?type=doc"],
      ["Bảng tính", "/docs?type=sheet"],
      ["Trình chiếu", "/docs?type=slide"],
    ]);
  });

  it.each([
    ["doc", "Soạn thảo"],
    ["sheet", "Bảng tính"],
    ["slide", "Trình chiếu"],
  ])("?type=%s → chỉ chip %s được chọn", (type, label) => {
    render(<DocKindFilter active={parseDocKindParam(type)} />);

    expect(current()).toEqual([label]);
  });

  it.each([[null], [""], ["   "], ["pdf"], [["doc", "sheet"]]])("?type=%j → chọn \"Tất cả\"", (type) => {
    render(<DocKindFilter active={parseDocKindParam(type)} />);

    expect(current()).toEqual(["Tất cả"]);
  });
});
