// Rasterize the CourseNest SVG into crisp PNG and multi-size Windows ICO assets.
// Pure Node: scanline fills at 3x resolution keep builds independent of native tools.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const mark = fs.readFileSync(path.join(__dirname, '../resources/branding/coursenest/mark.svg'), 'utf8');
const shapes = [...mark.matchAll(/<path fill="(#[0-9A-Fa-f]{6})" d="([^"]+)"/g)].map(([, fill, data]) => ({ fill, data }));
if (shapes.length !== 4) throw new Error('CourseNest symbol must contain its four filled paths.');

function polygon(data, transform) {
  const tokens = data.match(/[MLCZ]|-?\d+(?:\.\d+)?/g); const points = [];
  let i = 0, x = 0, y = 0;
  const point = (px, py) => points.push(transform(px, py));
  while (i < tokens.length) {
    const command = tokens[i++];
    if (command === 'M' || command === 'L') { x = Number(tokens[i++]); y = Number(tokens[i++]); point(x, y); }
    else if (command === 'C') {
      const ax = Number(tokens[i++]), ay = Number(tokens[i++]), bx = Number(tokens[i++]), by = Number(tokens[i++]), cx = Number(tokens[i++]), cy = Number(tokens[i++]);
      for (let step = 1; step <= 32; step++) { const t = step / 32, u = 1 - t; point(u ** 3 * x + 3 * u ** 2 * t * ax + 3 * u * t ** 2 * bx + t ** 3 * cx, u ** 3 * y + 3 * u ** 2 * t * ay + 3 * u * t ** 2 * by + t ** 3 * cy); }
      x = cx; y = cy;
    } else if (command !== 'Z') throw new Error(`Unsupported SVG path command: ${command}`);
  }
  return points;
}
const tile = 'M59 8L197 8C225 8 248 31 248 59L248 197C248 225 225 248 197 248L59 248C31 248 8 225 8 197L8 59C8 31 31 8 59 8Z';
const layers = [{ fill: '#E9EDFA', points: polygon(tile, (x, y) => [x, y]) }, ...shapes.map(shape => ({ fill: shape.fill, points: polygon(shape.data, (x, y) => [x * 0.69 + 39.68, y * 0.69 + 50.72]) }))];
function crc32(buffer) { let crc = -1; for (const byte of buffer) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } return (crc ^ -1) >>> 0; }
function chunk(type, data) { const name = Buffer.from(type), length = Buffer.alloc(4), crc = Buffer.alloc(4); length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([name, data]))); return Buffer.concat([length, name, data, crc]); }
function render(size) {
  const scale = 3, highSize = size * scale, pixels = Buffer.alloc(highSize * highSize * 4), ratio = highSize / 256;
  for (const layer of layers) {
    const color = [1, 3, 5].map(index => parseInt(layer.fill.slice(index, index + 2), 16));
    const points = layer.points.map(([x, y]) => [x * ratio, y * ratio]);
    for (let y = 0; y < highSize; y++) {
      const scan = y + 0.5, intersections = [];
      for (let index = 0; index < points.length; index++) {
        const [ax, ay] = points[index], [bx, by] = points[(index + 1) % points.length];
        if ((ay <= scan && by > scan) || (by <= scan && ay > scan)) intersections.push(ax + (scan - ay) * (bx - ax) / (by - ay));
      }
      intersections.sort((a, b) => a - b);
      for (let index = 0; index + 1 < intersections.length; index += 2) for (let x = Math.max(0, Math.ceil(intersections[index] - 0.5)); x < Math.min(highSize, Math.ceil(intersections[index + 1] - 0.5)); x++) {
        const offset = (y * highSize + x) * 4; pixels[offset] = color[0]; pixels[offset + 1] = color[1]; pixels[offset + 2] = color[2]; pixels[offset + 3] = 255;
      }
    }
  }
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sums = [0, 0, 0, 0];
    for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) { const offset = ((y * scale + sy) * highSize + x * scale + sx) * 4; for (let c = 0; c < 3; c++) sums[c] += pixels[offset + c] * pixels[offset + 3] / 255; sums[3] += pixels[offset + 3]; }
    const offset = (y * size + x) * 4;
    for (let c = 0; c < 3; c++) rgba[offset + c] = sums[3] ? Math.round(sums[c] * 255 / sums[3]) : 0;
    rgba[offset + 3] = Math.round(sums[3] / (scale * scale));
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const rows = Buffer.concat(Array.from({ length: size }, (_, y) => Buffer.concat([Buffer.from([0]), rgba.subarray(y * size * 4, (y + 1) * size * 4)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const outputFlag = process.argv.indexOf('--output');
if (outputFlag >= 0 && !process.argv[outputFlag + 1]) throw new Error('--output requires a directory.');
const output = outputFlag >= 0 ? path.resolve(process.argv[outputFlag + 1]) : path.join(__dirname, '../resources');
fs.mkdirSync(output, { recursive: true }); fs.writeFileSync(path.join(output, 'icon.png'), render(512));
const sizes = [16, 24, 32, 48, 64, 128, 256], images = sizes.map(render), directory = Buffer.alloc(6 + sizes.length * 16);
directory.writeUInt16LE(1, 2); directory.writeUInt16LE(sizes.length, 4); let offset = directory.length;
sizes.forEach((size, i) => { const entry = 6 + i * 16; directory[entry] = size === 256 ? 0 : size; directory[entry + 1] = directory[entry]; directory.writeUInt16LE(1, entry + 4); directory.writeUInt16LE(32, entry + 6); directory.writeUInt32LE(images[i].length, entry + 8); directory.writeUInt32LE(offset, entry + 12); offset += images[i].length; });
fs.writeFileSync(path.join(output, 'icon.ico'), Buffer.concat([directory, ...images]));
