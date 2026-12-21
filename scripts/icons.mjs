// Regenerate after changing app/icon.svg. The SVG stays the browser's scalable icon.
import { readFile, writeFile } from "node:fs/promises"
import sharp from "sharp"

const artwork = await readFile("app/icon.svg", "utf8")
const square = artwork.replace('rx="15"', 'rx="0"')
const maskable = square.replace(/<path /, '<g transform="translate(6.4 6.4) scale(.8)"><path ').replace("</svg>", "</g></svg>")
const render = (svg, size) => sharp(Buffer.from(svg), { density: 1152 }).resize(size).png()

await Promise.all([
  render(square, 180).removeAlpha().toFile("app/apple-icon.png"),
  render(artwork, 192).toFile("public/app-icon-192.png"),
  render(artwork, 512).toFile("public/app-icon-512.png"),
  render(maskable, 512).removeAlpha().toFile("public/app-icon-maskable.png"),
])

// ICO directory followed by its standalone PNG frames, including a true 16px tab icon.
const sizes = [16, 32, 48]
const directory = Buffer.alloc(6 + 16 * sizes.length)
directory.writeUInt16LE(1, 2)
directory.writeUInt16LE(sizes.length, 4)
const frames = []
let offset = directory.length
for (const [index, size] of sizes.entries()) {
  const frame = await render(artwork, size).toBuffer()
  const base = 6 + 16 * index
  directory[base] = directory[base + 1] = size
  directory.writeUInt16LE(1, base + 4)
  directory.writeUInt16LE(32, base + 6)
  directory.writeUInt32LE(frame.length, base + 8)
  directory.writeUInt32LE(offset, base + 12)
  frames.push(frame)
  offset += frame.length
}
await writeFile("app/favicon.ico", Buffer.concat([directory, ...frames]))
