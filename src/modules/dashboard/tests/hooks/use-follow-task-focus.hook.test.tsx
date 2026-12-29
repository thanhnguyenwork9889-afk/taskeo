import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { TaskGroups } from "../../services/tasks/task-groups";
import { useFollowTaskFocus } from "../../hooks/use-follow-task-focus";
import type { Task } from "@/shared/types";

const task = { id: "t1", status: "TODO" } as Task;
const groups = (place: keyof TaskGroups): TaskGroups => ({ overdue: [], today: [], upcoming: [], undated: [], [place]: [task] });

function Harness({ place }: { place: keyof TaskGroups }) {
  const { root, follow } = useFollowTaskFocus(groups(place));
  return (
    <section ref={root}>
      {/* key theo nhóm: dòng bị gỡ rồi dựng lại khi đổi nhóm, như danh sách thật. */}
      <div key={place} data-task="t1">
        <button type="button" aria-pressed={false} onClick={() => follow("t1")}>
          tick
        </button>
      </div>
      <p>nền</p>
    </section>
  );
}

const button = () => screen.getByRole("button", { name: "tick" });

describe("useFollowTaskFocus", () => {
  it("dòng đổi nhóm sau khi tick thì focus theo sang", () => {
    const view = render(<Harness place="overdue" />);
    button().focus();
    fireEvent.click(button());
    view.rerender(<Harness place="today" />);
    expect(button()).toHaveFocus();
  });

  it("người dùng đã bấm chỗ khác thì lần đổi nhóm sau không giật focus lại", () => {
    const view = render(<Harness place="overdue" />);
    fireEvent.click(button());
    fireEvent.pointerDown(screen.getByText("nền"));
    view.rerender(<Harness place="today" />);
    expect(button()).not.toHaveFocus();
  });
});
