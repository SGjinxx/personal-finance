import { deflateSync } from 'node:zlib';

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const data = Buffer.concat([Buffer.from(type), body]);
  const head = Buffer.alloc(4);
  const tail = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  tail.writeUInt32BE(crc32(data));
  return Buffer.concat([head, data, tail]);
}

const mix = (a, b, t) => a.map((channel, index) => channel * (1 - t) + b[index] * t);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const distance = ([ax, ay], [bx, by], x, y) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
const stroke = (points, x, y, radius) => clamp((radius - Math.min(...points.slice(1).map((p, index) => distance(points[index], p, x, y)))) * 400 + .5, 0, 1);

export function iconPng(size) {
  const pixels = Buffer.alloc((size * 3 + 1) * size);
  const mountain = [[.27, .67], [.37, .41], [.48, .58], [.61, .33], [.73, .45]];
  const corner = [[.64, .32], [.76, .31], [.76, .43]];
  const baseline = [[.27, .74], [.73, .74]];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = (col + .5) / size;
      const y = (row + .5) / size;
      const glow = clamp(1 - Math.hypot((x - .82) * 1.07, (y - .1) * 1.22), 0, 1);
      let color = mix([19, 48, 34], [47, 128, 86], glow * .92);
      color = mix(color, [133, 198, 161], stroke(baseline, x, y, .009) * .55);
      color = mix(color, mix([104, 229, 163], [205, 255, 227], 1 - y), stroke(mountain, x, y, .036));
      color = mix(color, [166, 249, 203], stroke(corner, x, y, .018));
      const pixel = row * (size * 3 + 1) + 1 + col * 3;
      color.forEach((channel, index) => { pixels[pixel + index] = Math.round(channel); });
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))
  ]);
}
