// Sinh icon PWA và favicon từ một hình duy nhất: lát cam trên mặt bàn (cùng hình
// `src/shared/components/ui/logo.tsx`) trên nền trắng.
//   node scripts/generate-pwa-icons.mjs
// Dùng `sharp`, vốn được cài sẵn dưới node_modules vì Next phụ thuộc vào nó (không phải dependency của app,
// nên script chỉ chạy tay, không nằm trong build).

import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const OUT = fileURLToPath(new URL("../public/icons/", import.meta.url));
const FAVICON = fileURLToPath(new URL("../src/app/favicon.ico", import.meta.url));
const FAVICON_SIZE = 48;
const ICO_HEADER_BYTES = 22;

const MARK = [
  '<path d="M4 20a12 12 0 0 1 24 0z" fill="#FF6B2C"/>',
  '<path d="M16 20V11M16 20l-6.4-6.4M16 20l6.4-6.4" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" fill="none"/>',
  '<rect x="2" y="23" width="28" height="4" rx="1.5" fill="#14163A"/>',
].join("");

/** SVG 512×512. Hình gốc (khung 32) chiếm x 2..30, y 8..27 nên tâm của nó là (16, 17.5). */
function iconSvg({ scale, rounded }) {
  const bg = `<rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="#FFFFFF"/>`;
  const mark = `<g transform="translate(${256 - 16 * scale} ${256 - 17.5 * scale}) scale(${scale})">${MARK}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}${mark}</svg>`;
}

function png(svg, size) {
  return sharp(Buffer.from(svg)).resize(size, size).ensureAlpha().png({ compressionLevel: 9 }).toBuffer();
}

/** ICO chứa đúng một ảnh PNG: ICONDIR (6 byte) + một ICONDIRENTRY (16 byte) + dữ liệu PNG. */
function toIco(image, size) {
  const header = Buffer.alloc(ICO_HEADER_BYTES);
  header.writeUInt16LE(1, 2); // loại: icon
  header.writeUInt16LE(1, 4); // số ảnh
  header.writeUInt8(size, 6);
  header.writeUInt8(size, 7);
  header.writeUInt16LE(1, 10); // planes
  header.writeUInt16LE(32, 12); // bit mỗi điểm ảnh
  header.writeUInt32LE(image.length, 14);
  header.writeUInt32LE(ICO_HEADER_BYTES, 18);
  return Buffer.concat([header, image]);
}

const regular = iconSvg({ scale: 13, rounded: true });
// Vùng an toàn của icon maskable là hình tròn bán kính 40% (≈ 205px): góc xa nhất của hình ở ≈ 17 × 10.5 = 177px.
const maskable = iconSvg({ scale: 10.5, rounded: false });
const favicon = iconSvg({ scale: 16, rounded: true });

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}icon.svg`, `${regular}\n`);
const targets = [
  ["icon-192.png", regular, 192],
  ["icon-512.png", regular, 512],
  ["icon-maskable-512.png", maskable, 512],
  ["apple-touch-icon.png", maskable, 180],
];
for (const [name, svg, size] of targets) {
  await writeFile(`${OUT}${name}`, await png(svg, size));
  console.log(`${name} ${size}x${size}`);
}
await writeFile(FAVICON, toIco(await png(favicon, FAVICON_SIZE), FAVICON_SIZE));
console.log(`favicon.ico ${FAVICON_SIZE}x${FAVICON_SIZE}`);
