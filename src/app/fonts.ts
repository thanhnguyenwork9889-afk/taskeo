import { Inter } from "next/font/google";

// File định nghĩa font dùng chung (T026 · R6): mỗi lần gọi `Inter(...)` là một instance font riêng
// trong bundle, nên khai một lần ở đây và cho `layout.tsx` lẫn `global-error.tsx` import (xem
// node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md, mục "Using a font
// definitions file"). `variable` sinh CSS variable `--font-inter` mà `globals.css` dùng cho `font-sans`.
export const inter = Inter({ variable: "--font-inter", subsets: ["latin", "vietnamese"] });
