import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { x } from 'tinyexec'
import { expect, it } from 'vitest'

async function setupPackage() {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'ni-completion-'))
  const nested = path.join(root, 'src', 'components')
  await fs.mkdir(nested, { recursive: true })
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({
    scripts: { hello: 'echo hi', world: 'echo w' },
  }))
  await fs.writeFile(path.join(root, 'package-lock.json'), '{}')
  return { root, nested }
}

async function bashComplete(root: string, args: string[], compLine: string) {
  const nr = path.join(__dirname, '../../src/commands/nr.ts')
  const { stdout } = await x('tsx', [
    nr,
    '-C',
    root,
    '--completion',
    ...args,
  ], {
    throwOnError: true,
    nodeOptions: {
      env: {
        COMP_CWORD: '1',
        COMP_LINE: compLine,
      },
    },
  })
  return stdout.trim()
}

it('completes the scripts of the package above `-C`', async () => {
  const { nested } = await setupPackage()

  const nr = path.join(__dirname, '../../src/commands/nr.ts')
  const { stdout } = await x('tsx', [nr, '-C', nested, '--completion', ''], { throwOnError: true })

  expect(stdout.trim()).toBe('hello\nworld')
})

it('narrows the scripts in bash when words are supplied', async () => {
  const { root } = await setupPackage()

  expect(await bashComplete(root, ['nr', 'hel'], 'hel')).toBe('hello')
})

it('narrows the scripts in bash when words are missing', async () => {
  const { root } = await setupPackage()

  expect(await bashComplete(root, [], 'hel')).toBe('hello')
})

it('lists all scripts in bash when nothing has been typed', async () => {
  const { root } = await setupPackage()

  expect(await bashComplete(root, [], '')).toBe('hello\nworld')
})
