import { Be_Vietnam_Pro } from "next/font/google";

// File định nghĩa font dùng chung: mỗi lần gọi `Be_Vietnam_Pro(...)` là một instance font riêng trong bundle, nên khai
// một lần ở đây và cho `layout.tsx` lẫn `global-error.tsx` import (xem
// node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md, mục "Using a font definitions
// file").
// Be Vietnam Pro không phải font biến thiên nên phải khai từng độ đậm đang dùng.
export const beVietnam = Be_Vietnam_Pro({
  variable: "--font-vietnam",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin", "vietnamese"],
});
