// Regenerate both SVG masters and all Chrome PNG sizes with `node scripts/generate-icons.mjs`.
// Uses only Node's standard library so the published project needs no image build dependency.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../extension/icons");
const sizes = [16, 32, 48, 128];
const tag = [[8, 12], [15, 5.5], [26.5, 5.5], [26.5, 16], [19, 23.5], [15, 23.5], [8, 16]];
const variants = {
  // Weee! Design: Atmosphere Blue #001BA5, Flow Teal #00B2EA.
  active: { background: [0, 27, 165], accent: [0, 178, 234] },
  inactive: { background: [140, 150, 146], accent: [228, 233, 230] }
};

function withinRoundedSquare(x, y) {
  const nearX = Math.max(9, Math.min(x, 23));
  const nearY = Math.max(9, Math.min(y, 23));
  return (x - nearX) ** 2 + (y - nearY) ** 2 <= 49;
}

function withinPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function rgbaAt(x, y, variant) {
  if (!withinRoundedSquare(x, y)) return [0, 0, 0, 0];
  if (withinPolygon(x, y, tag)) {
    return (x - 21.5) ** 2 + (y - 10.5) ** 2 <= 4
      ? [...variant.accent, 255] : [255, 255, 255, 255];
  }
  return [...variant.background, 255];
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([name, data])) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, name, data, checksum]);
}

function png(size, variant) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sums = [0, 0, 0, 0];
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const color = rgbaAt((x + (sx + 0.5) / 4) * 32 / size,
          (y + (sy + 0.5) / 4) * 32 / size, variant);
        for (let channel = 0; channel < 4; channel++) sums[channel] += color[channel];
      }
      const offset = y * (1 + size * 4) + 1 + x * 4;
      const coverage = sums[3] / 255;
      for (let channel = 0; channel < 3; channel++) {
        raw[offset + channel] = coverage ? Math.round(sums[channel] / coverage) : 0;
      }
      raw[offset + 3] = Math.round(sums[3] / 16);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function hex(rgb) { return `#${rgb.map(value => value.toString(16).padStart(2, "0")).join("")}`; }

await mkdir(directory, { recursive: true });
for (const [name, variant] of Object.entries(variants)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Weee 跟买匹配">
  <rect x="2" y="2" width="28" height="28" rx="7" fill="${hex(variant.background)}"/>
  <path d="M8 12 15 5.5H26.5V16L19 23.5H15L8 16Z" fill="#fff"/>
  <circle cx="21.5" cy="10.5" r="2" fill="${hex(variant.accent)}"/>
</svg>\n`;
  await writeFile(path.join(directory, `${name}.svg`), svg);
  for (const size of sizes) await writeFile(path.join(directory, `${name}-${size}.png`), png(size, variant));
}
