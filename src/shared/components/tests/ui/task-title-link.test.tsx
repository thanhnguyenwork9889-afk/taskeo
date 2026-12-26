import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { TaskTitleLink } from "../../ui/task-title-link";

it("tên công việc là liên kết mở chi tiết, id được encode", () => {
  render(<TaskTitleLink task={{ id: "a/b&c", title: "Gọi khách", status: "TODO" }} />);
  expect(screen.getByRole("link", { name: "Gọi khách" })).toHaveAttribute("href", "/tasks?task=a%2Fb%26c");
});
