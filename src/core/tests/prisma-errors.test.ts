import { describe, expect, it } from "vitest";
import { hasPrismaCode, isForeignKeyViolation, isRecordNotFound, isUniqueViolation } from "../prisma-errors";

const withCode = (code: string) => Object.assign(new Error("lỗi"), { code });

describe("prisma-errors", () => {
  it.each([
    ["P2002", isUniqueViolation],
    ["P2003", isForeignKeyViolation],
    ["P2025", isRecordNotFound],
  ])("%s chỉ khớp đúng hàm của nó", (code, matcher) => {
    const all = [isUniqueViolation, isForeignKeyViolation, isRecordNotFound];
    for (const candidate of all) expect(candidate(withCode(code))).toBe(candidate === matcher);
  });

  it.each([null, undefined, "P2002", 42, {}, { code: 2002 }, new Error("không có code")])(
    "giá trị %j không phải lỗi Prisma",
    (value) => {
      expect(hasPrismaCode(value, "P2002")).toBe(false);
      expect(isUniqueViolation(value)).toBe(false);
      expect(isForeignKeyViolation(value)).toBe(false);
      expect(isRecordNotFound(value)).toBe(false);
    },
  );
});
