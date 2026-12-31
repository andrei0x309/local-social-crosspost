import { $ } from 'bun'

const CONFIG = {
    buildGradlePath: './android/app/build.gradle',
    changelogPath: './CHANGELOG.md',
    maxFallbackCommits: 50,
}

async function main () {
    const gradleText = await Bun.file(CONFIG.buildGradlePath).text()
    const versionNameMatch = gradleText.match(
        /versionName\s*=?\s*["']([^"']+)["']/,
    )
    const versionCodeMatch = gradleText.match(/versionCode\s*=?\s*(\d+)/)

    if (!versionNameMatch?.[1]) {
        throw new Error(`Could not find versionName in ${CONFIG.buildGradlePath}`)
    }

    const versionName = versionNameMatch[1]
    const versionCode = versionCodeMatch?.[1] ?? 'unknown'
    const headingVersion = versionName.startsWith('v')
        ? versionName
        : `v${versionName}`
    const date = new Date().toISOString().slice(0, 10)
    const header = `## ${headingVersion} (build ${versionCode}) - ${date}`

    const existingChangelog = (await Bun.file(CONFIG.changelogPath).exists())
        ? await Bun.file(CONFIG.changelogPath).text()
        : '# Changelog\n'

    if (existingChangelog.includes(`## ${headingVersion}`)) {
        console.log(
            `⚠️ ${CONFIG.changelogPath} already has an entry for ${headingVersion}.`,
        )
        return
    }

    const latestTag = (
        await $`git describe --tags --abbrev=0`.nothrow().quiet().text()
    ).trim()

    const rawLog = latestTag
        ? await $`git log ${latestTag}..HEAD --pretty=format:%s --no-merges`
            .nothrow()
            .quiet()
            .text()
        : await $`git log -n ${CONFIG.maxFallbackCommits} --pretty=format:%s --no-merges`
            .nothrow()
            .quiet()
            .text()

    const commits = rawLog
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('chore(release):'))

    const bullets = commits.length
        ? commits.map((msg) => `- ${msg}`).join('\n')
        : '- Maintenance and stability improvements'

    const newEntry = `${header}\n\n${bullets}\n`
    const bodyWithoutTitle = existingChangelog.replace(/^#\s+Changelog\s*/i, '').trim()
    const updatedChangelog = bodyWithoutTitle
        ? `# Changelog\n\n${newEntry}\n${bodyWithoutTitle}\n`
        : `# Changelog\n\n${newEntry}`

    await Bun.write(CONFIG.changelogPath, updatedChangelog)
    console.log(
        `✅ Added ${headingVersion} (${commits.length} commit${commits.length === 1 ? '' : 's'}) to ${CONFIG.changelogPath}`,
    )
}

main().catch((err) => {
    console.error('❌ Error:', err.message || err)
    process.exit(1)
})
