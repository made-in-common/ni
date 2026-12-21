import type { MockInstance } from 'vitest'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseNa, run } from '../../src'

async function writeFakeBin(dir: string, name: string, script: { win32: string, unix: string }) {
  const isWindows = process.platform === 'win32'
  const binPath = path.join(dir, isWindows
    ? `${name}.cmd`
    : name)
  await fs.writeFile(binPath, isWindows ? script.win32 : script.unix)
  if (!isWindows)
    await fs.chmod(binPath, 0o755)
}

const BROKEN_BIN = {
  win32: '@echo Internal Error: EACCES: permission denied>&2\r\n@exit /b 1\r\n',
  unix: '#!/bin/sh\necho "Internal Error: EACCES: permission denied" >&2\nexit 1\n',
}

describe('--version with a broken agent (#271)', () => {
  let fixture: string | undefined
  let systemBin: string
  let cwd: string
  let previousPath: string | undefined
  let logs: string[]
  let logSpy: MockInstance | undefined

  beforeEach(async () => {
    fixture = await fs.mkdtemp(path.join(tmpdir(), 'ni-version-'))
    systemBin = path.join(fixture, 'bin')
    cwd = path.join(fixture, 'cwd')
    await Promise.all([
      fs.mkdir(systemBin),
      fs.mkdir(cwd),
    ])
    await writeFakeBin(systemBin, 'npm', BROKEN_BIN)

    previousPath = process.env.PATH
    process.env.PATH = `${systemBin}${path.delimiter}${previousPath ?? ''}`
    vi.stubEnv('NI_GLOBAL_AGENT', 'npm')

    logs = []
    logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    })
  })

  afterEach(async () => {
    logSpy?.mockRestore()
    vi.unstubAllEnvs()
    if (previousPath === undefined)
      delete process.env.PATH
    else
      process.env.PATH = previousPath
    if (fixture)
      await fs.rm(fixture, { force: true, recursive: true })
  })

  it('prints ni/node and marks the broken global agent unavailable instead of throwing', async () => {
    await expect(run(parseNa, ['--version'], { cwd, programmatic: true })).resolves.toBeUndefined()

    expect(logs.some(l => l.includes('@antfu/ni'))).toBe(true)
    expect(logs.some(l => l.startsWith('node'))).toBe(true)
    expect(logs.some(l => l.includes('no lock file'))).toBe(true)
    expect(logs.some(l => l.includes('npm -g') && l.includes('unavailable'))).toBe(true)
  })

  it('still reports a working project agent when the global agent fails', async () => {
    await fs.writeFile(path.join(cwd, 'pnpm-lock.yaml'), '')
    await writeFakeBin(systemBin, 'pnpm', {
      win32: '@echo 9.0.0\r\n',
      unix: '#!/bin/sh\necho "9.0.0"\n',
    })

    await expect(run(parseNa, ['--version'], { cwd, programmatic: true })).resolves.toBeUndefined()

    expect(logs.some(l => l.includes('@antfu/ni'))).toBe(true)
    expect(logs.some(l => l.startsWith('node'))).toBe(true)
    expect(logs.some(l => l.startsWith('pnpm') && l.includes('v9.0.0'))).toBe(true)
    expect(logs.some(l => l.includes('npm -g') && l.includes('unavailable'))).toBe(true)
  })
})
