import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeFileSafe } from '../src/utils'

describe('writeFileSafe', () => {
  const dirs: string[] = []

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
  })

  it('waits for the write to reach disk', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ni-write-'))
    dirs.push(dir)
    const target = path.join(dir, 'nested', 'file.txt')

    const result = await writeFileSafe(target, 'hello')

    expect(result).toBe(true)
    expect(await readFile(target, 'utf-8')).toBe('hello')
  })
})
