//@ts-nocheck

import { mkdir, rm, writeFile } from 'node:fs/promises'
import { frameScreenshot } from 'appshots'
import { createCanvas, loadImage } from 'canvas'

// ==========================================
// 1. MARKETING HEADLINES PER SCREENSHOT
// ==========================================
const SLIDES = [
  {
    file: '01_crosspost_dark.png',
    title: 'Post Everywhere at Once',
    subtitle: 'Local-first cross-posting directly from your phone',
  },
  {
    file: '02_connections_dark.png',
    title: 'Connect Six Networks',
    subtitle: 'Bluesky, Mastodon, X, Threads, Farcaster & Lens',
  },
  {
    file: '03_composer_dark.png',
    title: 'Customize Every Post',
    subtitle: 'Tailor text, threads, and media per platform',
  },
  {
    file: '04_import_dark.png',
    title: 'Self-Host Sync Ready',
    subtitle: 'Import saved accounts securely over HTTPS',
  },
  {
    file: '05_connections_light.png',
    title: 'Keys Stay on Device',
    subtitle: 'Encrypted locally with Android Keystore',
  },
]

// ==========================================
// 2. PLAY STORE TARGET PRESETS
// ==========================================
const TARGETS = [
  {
    folder: 'phoneScreenshots',
    device: 'android-phone', // 1080 x 1920
    padding: 0.05,
    titleSize: 0.058,
    subtitleSize: 0.03,
    trimMiddleGapPx: 190,
  },
  {
    folder: 'sevenInchScreenshots',
    device: 'android-tablet-10',
    padding: 0.1,
    titleSize: 0.052, // Reduced from 0.065 to prevent edge clipping
    subtitleSize: 0.028,
    trimMiddleGapPx: 0,
  },
  {
    folder: 'tenInchScreenshots',
    device: 'android-tablet-10',
    padding: 0.1,
    titleSize: 0.052, // Reduced from 0.065 to prevent edge clipping
    subtitleSize: 0.028,
    trimMiddleGapPx: 0,
  },
]

const BACKGROUND = 'linear-gradient(135deg, #0f172a, #312e81)'

// Uses @napi-rs/canvas (already loaded by appshots) to avoid Windows sharp+canvas DLL conflict
async function tightenPhoneSpacing (
  pngBuffer: Buffer,
  cutHeight: number,
): Promise<Buffer> {
  if (cutHeight <= 0) return pngBuffer

  const img = await loadImage(pngBuffer)
  const width = img.width
  const height = img.height
  const cutY = 330 // Safely below subtitle text and above phone bezel
  const newHeight = height - cutHeight

  const canvas = createCanvas(width, newHeight)
  const ctx = canvas.getContext('2d')

  // Draw top header (0 .. cutY)
  ctx.drawImage(img, 0, 0, width, cutY, 0, 0, width, cutY)
  // Draw bottom phone frame pulled up by cutHeight
  ctx.drawImage(
    img,
    0,
    cutY + cutHeight,
    width,
    height - (cutY + cutHeight),
    0,
    cutY,
    width,
    height - (cutY + cutHeight),
  )

  return canvas.toBuffer('image/png')
}

export async function frameAllScreenshots () {
  for (const target of TARGETS) {
    const rawDir = `screenshots/raw/${target.folder}`
    const outDir = `screenshots/framed/${target.folder}`

    console.log(`\n🎨 Framing ${target.folder} (${target.device})...`)
    await rm(outDir, { recursive: true, force: true })
    await mkdir(outDir, { recursive: true })

    for (const slide of SLIDES) {
      const inputPath = `${rawDir}/${slide.file}`
      const outputPath = `${outDir}/${slide.file}`

      if (!(await Bun.file(inputPath).exists())) {
        console.warn(`⚠️ Skipping missing raw screenshot: ${inputPath}`)
        continue
      }

      console.log(`  ✨ Rendering ${slide.file}...`)
      let buffer = await frameScreenshot({
        input: inputPath,
        device: target.device,
        title: slide.title,
        subtitle: slide.subtitle,
        options: {
          background: BACKGROUND,
          textPosition: 'top',
          autoFitTitle: true,
          titleSize: target.titleSize,
          subtitleSize: target.subtitleSize,
          padding: target.padding,
          shadow: true,
        },
      })

      buffer = await tightenPhoneSpacing(buffer, target.trimMiddleGapPx)
      await writeFile(outputPath, buffer)
    }
  }

  console.log(
    '\n🎉 All framed Play Store screenshots saved to ./screenshots/framed/',
  )
}

if (import.meta.main) {
  frameAllScreenshots().catch((err) => {
    console.error('❌ Error:', err.message || err)
    process.exit(1)
  })
}
