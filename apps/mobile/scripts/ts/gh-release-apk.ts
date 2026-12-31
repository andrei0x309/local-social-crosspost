//@ts-nocheck
import { unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'

// ==========================================
// 1. CONFIGURATION VARIABLES
// ==========================================
const CONFIG = {
  buildGradlePath: './android/app/build.gradle',
  releaseApkPath: './android/app/build/outputs/apk/release/app-release.apk',
  changelogPath: './CHANGELOG.md',
}

// ==========================================
// 2. RELEASE FLOW
// ==========================================
async function main () {
  // Verify APK exists
  if (!(await Bun.file(CONFIG.releaseApkPath).exists())) {
    throw new Error(`APK not found at: ${CONFIG.releaseApkPath}`)
  }

  // Extract versionName from build.gradle
  const gradleText = await Bun.file(CONFIG.buildGradlePath).text()
  const versionMatch = gradleText.match(/versionName\s*=?\s*["']([^"']+)["']/)
  if (!versionMatch?.[1]) {
    throw new Error(`Could not find versionName in ${CONFIG.buildGradlePath}`)
  }
  const version = versionMatch[1]
  const tag = version.startsWith('v') ? version : `v${version}`

  // Extract latest changelog section (everything from first ## up to the next ##)
  const changelogText = await Bun.file(CONFIG.changelogPath).text()
  const sections = changelogText.split(/\r?\n##\s+/)

  if (sections.length < 2) {
    throw new Error(
      `Could not find any '## ' entries in ${CONFIG.changelogPath}`,
    )
  }

  // sections[0] is "# Changelog", sections[1] is the latest entry title + all its content
  const notes = `## ${sections[1].trim()}`
  const title = `Release ${version}`

  console.log(`🚀 Publishing ${tag} via GitHub CLI...`)
  console.log(
    `\n--- Release Notes Preview ---\n${notes}\n-----------------------------\n`,
  )

  const notesFilePath = join(tmpdir(), `release-notes-${tag}.md`)
  await Bun.write(notesFilePath, notes)

  try {
    await $`gh release create ${tag} ${CONFIG.releaseApkPath} --title ${title} --notes-file ${notesFilePath} --generate-notes`
  } finally {
    await unlink(notesFilePath).catch(() => { })
  }

  console.log('🎉 Done!')
}

main().catch((err) => {
  console.error('❌ Error:', err.message)
  process.exit(1)
})
