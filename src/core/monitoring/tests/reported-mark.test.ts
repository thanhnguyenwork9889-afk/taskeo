import { describe, expect, it } from "vitest";
import { isReported, markReported } from "../reported-mark";

describe("reported-mark", () => {
  it("marks an error object", () => {
    const error = new Error("boom");

    expect(isReported(error)).toBe(false);
    markReported(error);

    expect(isReported(error)).toBe(true);
    expect(Object.keys(error)).toEqual([]);
  });

  it.each(["boom", 42, true, null, undefined, Symbol("x")])("ignores a non-object: %s", (value) => {
    expect(() => markReported(value)).not.toThrow();
    expect(isReported(value)).toBe(false);
  });

  it.each([Object.freeze, Object.seal, Object.preventExtensions])(
    "does not throw on a non-extensible object (%o)",
    (lock) => {
      const error = lock(new Error("boom"));

      expect(() => markReported(error)).not.toThrow();
      expect(isReported(error)).toBe(false);
    },
  );

  it("can be marked twice, also after being frozen", () => {
    const error = new Error("boom");

    markReported(error);
    expect(() => markReported(error)).not.toThrow();
    Object.freeze(error);
    expect(() => markReported(error)).not.toThrow();

    expect(isReported(error)).toBe(true);
  });
});
