import Link from "next/link";
import { DOC_KIND_LABEL, DOC_KINDS } from "@/shared/constants/labels";
import type { DocKind } from "@/shared/types";
import { control, cx } from "@/shared/components/ui/styles";

const chip = cx(control, "inline-flex items-center border px-3.5 text-sm font-medium");
const chipOn = "border-ink bg-ink text-white";
const chipOff = "border-line-strong text-ink hover:bg-white";

const OPTIONS: readonly (DocKind | null)[] = [null, ...DOC_KINDS];

/** Chip lọc theo loại của trang /docs; bộ lọc nằm ở URL (`?type=`) nên mỗi chip là một link. */
export function DocKindFilter({ active }: { active: DocKind | null }) {
  return (
    <nav aria-label="Lọc theo loại" className="flex flex-wrap gap-2">
      {OPTIONS.map((kind) => (
        <Link
          key={kind ?? "all"}
          href={kind ? `/docs?type=${kind}` : "/docs"}
          // `"true"`, không phải `"page"`: thanh điều hướng bên đã đánh dấu trang hiện tại.
          aria-current={kind === active ? "true" : undefined}
          className={cx(chip, kind === active ? chipOn : chipOff)}
        >
          {kind ? DOC_KIND_LABEL[kind] : "Tất cả"}
        </Link>
      ))}
    </nav>
  );
}
