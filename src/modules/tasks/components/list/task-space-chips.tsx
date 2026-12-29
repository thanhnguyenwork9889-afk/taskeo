import type { Space } from "@/shared/types";
import { control, cx } from "@/shared/components/ui/styles";

interface TaskSpaceChipsProps {
  spaces: Space[];
  value: string;
  onChange: (spaceId: string) => void;
}

export function TaskSpaceChips({ spaces, value, onChange }: TaskSpaceChipsProps) {
  const chips = [{ id: "", name: "Tất cả" }, ...spaces];
  return (
    <div role="group" aria-label="Lọc theo không gian" className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={value === chip.id}
          onClick={() => onChange(chip.id)}
          className={cx(control, "border px-3.5 text-sm font-medium", value === chip.id ? "border-ink bg-ink text-white" : "border-line-strong text-ink hover:bg-white")}
        >
          {chip.name}
        </button>
      ))}
    </div>
  );
}
