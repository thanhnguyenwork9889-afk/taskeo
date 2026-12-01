import { describe, expect, it } from "vitest";
import { isSearchShortcut, type SearchShortcutEvent } from "./search-hotkey";

// Phím tắt mở hộp thoại tìm kiếm (T023 · P10). File này ở project `node` nên chỉ kiểm **bảng
// luật** thuần: phần quyết định "có mở hộp thoại hay không" tách khỏi `app-shell.tsx` để duyệt
// được từng ca mà không cần DOM, nhất là các tổ hợp **không** được bắt: AltGr (`ctrl` + `alt`) là
// cách gõ ký tự trên bàn phím Việt / EU, còn `ctrl` + `shift` + `k` là phím mở Console của Chrome
// — bắt một trong hai là lấy phím của người dùng.
//
// Phần nối dây (listener có gắn thật, `preventDefault`, guard không xếp lớp hộp thoại) nằm ở
// `app-shell.test.tsx` (project `jsdom`, T024 · P6): hai tầng bù nhau chứ không thay nhau.

function event(overrides: Partial<SearchShortcutEvent> = {}): SearchShortcutEvent {
  return { key: "k", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...overrides };
}

describe("isSearchShortcut", () => {
  it("ctrl+k → true", () => {
    expect(isSearchShortcut(event({ ctrlKey: true }))).toBe(true);
  });

  it("cmd+k (metaKey, macOS) → true", () => {
    expect(isSearchShortcut(event({ metaKey: true }))).toBe(true);
  });

  it('"K" hoa (Caps Lock đang bật) → true', () => {
    expect(isSearchShortcut(event({ key: "K", ctrlKey: true }))).toBe(true);
    expect(isSearchShortcut(event({ key: "K", metaKey: true }))).toBe(true);
  });

  it("ctrl+cmd+k (bấm cả hai) → true", () => {
    expect(isSearchShortcut(event({ ctrlKey: true, metaKey: true }))).toBe(true);
  });

  it('"k" trơn → false (gõ chữ k vào ô nhập không mở hộp thoại)', () => {
    expect(isSearchShortcut(event())).toBe(false);
  });

  it("ctrl+j → false", () => {
    expect(isSearchShortcut(event({ key: "j", ctrlKey: true }))).toBe(false);
  });

  it("ctrl+alt+k → false (AltGr trên bàn phím Việt / EU gửi ctrl+alt)", () => {
    expect(isSearchShortcut(event({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isSearchShortcut(event({ metaKey: true, altKey: true }))).toBe(false);
  });

  it("ctrl+shift+k → false (phím mở Console của Chrome)", () => {
    expect(isSearchShortcut(event({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSearchShortcut(event({ metaKey: true, shiftKey: true }))).toBe(false);
  });

  it("alt+k / shift+k một mình → false", () => {
    expect(isSearchShortcut(event({ altKey: true }))).toBe(false);
    expect(isSearchShortcut(event({ shiftKey: true }))).toBe(false);
  });

  it('key là "Dead" hoặc "" → false, không ném', () => {
    expect(isSearchShortcut(event({ key: "Dead", ctrlKey: true }))).toBe(false);
    expect(isSearchShortcut(event({ key: "", ctrlKey: true }))).toBe(false);
    expect(isSearchShortcut(event({ key: "Unidentified", ctrlKey: true }))).toBe(false);
  });

  it('phím chức năng có chữ "k" trong tên → false', () => {
    // "k" là một ký tự của "Backspace"; so khớp phải là cả chuỗi, không phải `includes`.
    expect(isSearchShortcut(event({ key: "Backspace", ctrlKey: true }))).toBe(false);
    expect(isSearchShortcut(event({ key: "KanjiMode", ctrlKey: true }))).toBe(false);
  });

  it("nhận cả KeyboardEvent thật (chỉ đọc 5 thuộc tính, không gọi phương thức nào)", () => {
    const real = { key: "k", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, repeat: true, code: "KeyK" };
    expect(isSearchShortcut(real)).toBe(true);
  });
});
