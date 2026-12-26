// Sinh icon PWA từ một hình duy nhất: ô vuông màu thương hiệu với bốn ô trắng (cùng hình `LayoutGrid` ở logo
// sidebar).
//   node scripts/generate-pwa-icons.mjs
// Dùng `sharp`, vốn được cài sẵn dưới node_modules vì Next phụ thuộc vào nó (không phải dependency của app,
// nên script chỉ chạy tay, không nằm trong build).

import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const BRAND = "#7960CE";
const OUT = fileURLToPath(new URL("../public/icons/", import.meta.url));

/** SVG 512×512. */
function iconSvg({ padding, rounded }) {
  const inner = 512 - padding * 2;
  const gap = inner * 0.1;
  const cell = (inner - gap) / 2;
  const radius = cell * 0.22;
  const cells = [0, 1]
    .flatMap((row) => [0, 1].map((col) => [padding + col * (cell + gap), padding + row * (cell + gap)]))
    .map(([x, y]) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="${radius.toFixed(1)}" fill="#fff"/>`)
    .join("");
  const bg = `<rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="${BRAND}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}${cells}</svg>`;
}

const regular = iconSvg({ padding: 128, rounded: true });
const maskable = iconSvg({ padding: 160, rounded: false });

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}icon.svg`, `${regular}\n`);
const targets = [
  ["icon-192.png", regular, 192],
  ["icon-512.png", regular, 512],
  ["icon-maskable-512.png", maskable, 512],
  ["apple-touch-icon.png", maskable, 180],
];
for (const [name, svg, size] of targets) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(`${OUT}${name}`);
  console.log(`${name} ${size}x${size}`);
}
