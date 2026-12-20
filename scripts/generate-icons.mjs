#!/usr/bin/env node
/**
 * Orbit icon generator — no native image dependencies.
 *
 * Rasterises the ring-and-dot mark analytically with 4× supersampling and
 * writes PNGs through a tiny encoder on top of node:zlib, so the brand assets
 * can be regenerated on any machine with Node alone.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const assets = join(root, 'packages', 'ui-theme', 'assets')
const resources = join(root, 'apps', 'browser', 'resources')
const publicDir = join(root, 'apps', 'browser', 'src', 'renderer', 'public')

// Deep-space indigo/violet brand palette.
const INK = [11, 9, 18]
const INK_TOP = [27, 22, 49]
const RING = [185, 168, 255]
const DOT = [255, 255, 255]
const ACCENT = [124, 104, 255]

/**
 * Colour of the icon at a normalised point (0..1). Returns [r, g, b, a] with
 * premultiplied alpha so accent edges blend cleanly.
 */
function shadeIcon(u, v) {
  const px = u * 1024
  const py = v * 1024

  // Rounded-square plate.
  const radius = 220
  const inset = 32
  const left = inset
  const right = 1024 - inset
  const cx = Math.min(Math.max(px, left + radius), right - radius)
  const cy = Math.min(Math.max(py, left + radius), right - radius)
  const dx = px - cx
  const dy = py - cy
  if (Math.hypot(dx, dy) > radius) return [0, 0, 0, 0]

  // Vertical gradient plate.
  const t = py / 1024
  let r = INK_TOP[0] + (INK[0] - INK_TOP[0]) * t
  let g = INK_TOP[1] + (INK[1] - INK_TOP[1]) * t
  let b = INK_TOP[2] + (INK[2] - INK_TOP[2]) * t

  // Aurora bloom behind the ring.
  const glowDist = Math.hypot(px - 470, py - 560)
  const glow = Math.max(0, 1 - glowDist / 520) ** 2
  r += ACCENT[0] * 0.16 * glow
  g += ACCENT[1] * 0.16 * glow
  b += ACCENT[2] * 0.16 * glow

  // Ring.
  const ringDist = Math.hypot(px - 512, py - 512)
  const ring = Math.abs(ringDist - 296)
  const ringAlpha = clamp(1 - (ring - 30) / 6) // 60 px stroke, 6 px feather
  if (ringAlpha > 0) {
    r += (RING[0] - r) * ringAlpha
    g += (RING[1] - g) * ringAlpha
    b += (RING[2] - b) * ringAlpha
  }

  // Dot sitting on the ring at -42°.
  const angle = (-42 * Math.PI) / 180
  const dotX = 512 + 296 * Math.cos(angle)
  const dotY = 512 + 296 * Math.sin(angle)
  const dotDist = Math.hypot(px - dotX, py - dotY)
  const dotAlpha = clamp(1 - (dotDist - 86) / 5)
  if (dotAlpha > 0) {
    r += (DOT[0] - r) * dotAlpha
    g += (DOT[1] - g) * dotAlpha
    b += (DOT[2] - b) * dotAlpha
  }

  return [r, g, b, 255]
}

function clamp(value) {
  return Math.max(0, Math.min(1, value))
}

function render(size) {
  const out = Buffer.alloc(size * size * 4)
  const samples = 4
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size
          const v = (y + (sy + 0.5) / samples) / size
          const [pr, pg, pb, pa] = shadeIcon(u, v)
          const alpha = pa / 255
          r += pr * alpha
          g += pg * alpha
          b += pb * alpha
          a += pa
        }
      }
      const n = samples * samples
      const alpha = a / n
      const index = (y * size + x) * 4
      const unpremultiply = alpha > 0 ? 255 / alpha : 0
      out[index] = Math.round((r / n) * (unpremultiply / 255))
      out[index + 1] = Math.round((g / n) * (unpremultiply / 255))
      out[index + 2] = Math.round((b / n) * (unpremultiply / 255))
      out[index + 3] = Math.round(alpha)
    }
  }
  return out
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function png(rgba, size) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <circle cx="16" cy="16" r="10.6" stroke="currentColor" stroke-width="2.6" opacity="0.92"/>
  <circle cx="23.5" cy="8.5" r="3.5" fill="currentColor"/>
</svg>
`

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <linearGradient id="plate" x1="512" y1="32" x2="512" y2="992" gradientUnits="userSpaceOnUse">
      <stop stop-color="#1B1631"/>
      <stop offset="1" stop-color="#0B0912"/>
    </linearGradient>
    <radialGradient id="bloom" cx="0" cy="0" r="1" gradientTransform="translate(470 560) rotate(90) scale(520)">
      <stop stop-color="#7C68FF" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#7C68FF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="32" y="32" width="960" height="960" rx="220" fill="url(#plate)"/>
  <rect x="32" y="32" width="960" height="960" rx="220" fill="url(#bloom)"/>
  <circle cx="512" cy="512" r="296" stroke="#B9A8FF" stroke-width="60"/>
  <circle cx="732" cy="314" r="88" fill="#FFFFFF"/>
</svg>
`

const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 64" fill="none">
  <g transform="translate(8 8)">
    <circle cx="24" cy="24" r="15.9" stroke="#B9A8FF" stroke-width="3.9"/>
    <circle cx="35.25" cy="12.75" r="5.25" fill="#B9A8FF"/>
  </g>
  <text x="72" y="42" fill="#F4EFFF" font-family="Roboto Flex, Segoe UI, sans-serif" font-size="36" font-weight="700" letter-spacing="-1.2">orbit</text>
</svg>
`

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data)
  console.log('wrote', path)
}

mkdirSync(assets, { recursive: true })
mkdirSync(resources, { recursive: true })
mkdirSync(publicDir, { recursive: true })

write(join(assets, 'orbit-mark.svg'), markSvg)
write(join(assets, 'orbit-wordmark.svg'), wordmarkSvg)
write(join(assets, 'app-icon.svg'), iconSvg)
write(join(publicDir, 'favicon.svg'), iconSvg)

const sizes = [1024, 512, 256, 128, 64, 48, 32, 16]
for (const size of sizes) {
  const rgba = render(size)
  const target =
    size === 1024
      ? join(resources, 'icon.png')
      : join(resources, `icon-${size}.png`)
  write(target, png(rgba, size))
}

write(join(publicDir, 'favicon-32.png'), png(render(32), 32))
