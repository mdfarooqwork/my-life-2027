import sharp from 'sharp'
import { readFileSync } from 'node:fs'
const svg = readFileSync('public/icon.svg', 'utf8'), square = svg.replace('rx="112"', '')
for (const [src, n, f] of [[svg, 192, 'icon-192'], [svg, 512, 'icon-512'], [square.replace('scale(.86)', 'scale(.72)'), 512, 'icon-maskable-512'], [square, 180, 'apple-touch-icon']])
  await sharp(Buffer.from(src)).resize(n, n).png().toFile(`public/${f}.png`)
