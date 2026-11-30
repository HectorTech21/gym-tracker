// Genera los iconos PNG de la PWA sin dependencias: node scripts/generate-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const BG = [11, 13, 16];
const ACCENT = [74, 222, 128];
const INK = [5, 46, 20];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x + 0.5, y + 0.5);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}
const inRoundRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
// Mancuerna en coordenadas 0..1
function dumbbell(u, v) {
  const parts = [
    [0.16, 0.34, 0.24, 0.66, 0.03], [0.26, 0.27, 0.36, 0.73, 0.03], // discos izq.
    [0.64, 0.27, 0.74, 0.73, 0.03], [0.76, 0.34, 0.84, 0.66, 0.03], // discos der.
    [0.34, 0.46, 0.66, 0.54, 0.02], // barra
  ];
  return parts.some(([a, b, c, d, r]) => inRoundRect(u, v, a, b, c, d, r));
}
function icon(size, { maskable = false } = {}) {
  return png(size, (x, y) => {
    const u = x / size, v = y / size;
    if (maskable) {
      // Zona segura del 80 %: fondo verde completo y mancuerna más pequeña.
      const s = 0.62, o = (1 - s) / 2;
      return dumbbell((u - o) / s, (v - o) / s) ? INK : ACCENT;
    }
    const pad = 0.06;
    if (!inRoundRect(u, v, pad, pad, 1 - pad, 1 - pad, 0.2)) return BG;
    const s = 0.8, o = (1 - s) / 2;
    return dumbbell((u - o) / s, (v - o) / s) ? INK : ACCENT;
  });
}
writeFileSync("public/icons/icon-192.png", icon(192));
writeFileSync("public/icons/icon-512.png", icon(512));
writeFileSync("public/icons/icon-maskable-512.png", icon(512, { maskable: true }));
// iOS recorta y no admite transparencia: fondo verde completo.
writeFileSync("public/apple-touch-icon.png", icon(180, { maskable: true }));
console.log("Iconos generados");
