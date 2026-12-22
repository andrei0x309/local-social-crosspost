import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('isolates preferences and enforces demo and posting-token permissions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'localcrosspost-access-'))
  try {
    const process = Bun.spawn(
      [
        globalThis.process.execPath,
        'run',
        join(import.meta.dir, 'access.fixture.ts'),
      ],
      {
        env: {
          ...globalThis.process.env,
          APP_DATA_DIR: directory,
          DATABASE_URL: '',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    )
    const [exitCode, stdout, stderr] = await Promise.all([
      process.exited,
      new Response(process.stdout).text(),
      new Response(process.stderr).text(),
    ])
    expect({ exitCode, stdout, stderr }).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
