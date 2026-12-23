import fs from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const tempDirs: string[] = []

function makeTempDir(prefix: string) {
  const dir = fs.mkdtempSync(join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.resetModules()
})

afterAll(() => {
  for (const dir of tempDirs)
    fs.rmSync(dir, { recursive: true, force: true })
})

vi.mock('../../src/detect', () => ({
  detect: vi.fn(),
}))

it('uses the configured fallback without detecting the package manager twice', async () => {
  vi.stubEnv('NI_DEFAULT_AGENT', 'bun')
  const { detect, getCliCommand, parseNa } = await import('../../src')
  vi.mocked(detect).mockClear().mockResolvedValueOnce(undefined)

  const command = await getCliCommand(parseNa, [], { programmatic: true })

  expect(detect).toHaveBeenCalledOnce()
  expect(command?.command).toBe('bun')
})

it('has correct defaults', async () => {
  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config).toEqual({
    defaultAgent: 'prompt',
    globalAgent: 'npm',
    runAgent: undefined,
    useSfw: false,
    catalog: true,
    noLastCommand: false,
  })
})

it('loads .nirc', async () => {
  vi.stubEnv('NI_CONFIG_FILE', join(__dirname, './.nirc'))

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config).toEqual({
    defaultAgent: 'npm',
    globalAgent: 'pnpm',
    runAgent: undefined,
    useSfw: true,
    catalog: true,
    noLastCommand: false,
  })
})

it('reads environment variable config', async () => {
  vi.stubEnv('NI_DEFAULT_AGENT', 'npm')
  vi.stubEnv('NI_GLOBAL_AGENT', 'pnpm')
  vi.stubEnv('NI_USE_SFW', 'true')

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config).toEqual({
    defaultAgent: 'npm',
    globalAgent: 'pnpm',
    runAgent: undefined,
    useSfw: true,
    catalog: true,
    noLastCommand: false,
  })
})

it('enables noLastCommand via NI_NO_LAST_COMMAND env var', async () => {
  vi.stubEnv('NI_NO_LAST_COMMAND', 'true')

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config.noLastCommand).toBe(true)
})

it('keeps noLastCommand false when NI_NO_LAST_COMMAND is not "true"', async () => {
  vi.stubEnv('NI_NO_LAST_COMMAND', 'false')

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config.noLastCommand).toBe(false)
})

it('reads catalog=existing from .nirc', async () => {
  vi.stubEnv('NI_CONFIG_FILE', join(__dirname, './.nirc-catalog-existing'))

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config.catalog).toBe('existing')
})

it('sets catalog to "existing" via NI_CATALOG env var', async () => {
  vi.stubEnv('NI_CATALOG', 'existing')

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config.catalog).toBe('existing')
})

it('disables catalog via NI_CATALOG=false', async () => {
  vi.stubEnv('NI_CATALOG', 'false')

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config.catalog).toBe(false)
})

it('keeps catalog enabled for any other NI_CATALOG value', async () => {
  vi.stubEnv('NI_CATALOG', 'true')

  const { getConfig } = await import('../../src/config')
  const config = await getConfig()

  expect(config.catalog).toBe(true)
})

describe('upward .nirc discovery', () => {
  it('layers ~/.nirc, ancestor .nirc, and nearest .nirc with nearest winning', async () => {
    const home = makeTempDir('ni-home-')
    const workspace = makeTempDir('ni-project-')
    const nested = join(workspace, 'packages', 'app')
    fs.mkdirSync(nested, { recursive: true })

    fs.writeFileSync(join(home, '.nirc'), 'defaultAgent=npm\nglobalAgent=yarn\nuseSfw=true\n')
    fs.writeFileSync(join(workspace, '.nirc'), 'defaultAgent=pnpm\ncatalog=false\n')
    fs.writeFileSync(join(nested, '.nirc'), 'defaultAgent=bun\nnoLastCommand=true\n')

    vi.stubEnv('NI_CONFIG_FILE', undefined)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)

    const { getConfig } = await import('../../src/config')
    const config = await getConfig(nested)

    expect(config).toEqual({
      defaultAgent: 'bun',
      globalAgent: 'yarn',
      runAgent: undefined,
      useSfw: true,
      catalog: false,
      noLastCommand: true,
    })
  })

  it('lets NI_* environment variables override discovered .nirc files', async () => {
    const home = makeTempDir('ni-home-')
    const project = makeTempDir('ni-project-')
    fs.writeFileSync(join(project, '.nirc'), 'defaultAgent=pnpm\nuseSfw=true\ncatalog=false\n')

    vi.stubEnv('NI_CONFIG_FILE', undefined)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    vi.stubEnv('NI_DEFAULT_AGENT', 'bun')
    vi.stubEnv('NI_CATALOG', 'existing')

    const { getConfig } = await import('../../src/config')
    const config = await getConfig(project)

    expect(config.defaultAgent).toBe('bun')
    expect(config.useSfw).toBe(true)
    expect(config.catalog).toBe('existing')
  })

  it('does not traverse upward when NI_CONFIG_FILE is set', async () => {
    const home = makeTempDir('ni-home-')
    const project = makeTempDir('ni-project-')
    const explicit = join(home, 'custom.nirc')
    fs.writeFileSync(explicit, 'globalAgent=yarn\n')
    fs.writeFileSync(join(project, '.nirc'), 'defaultAgent=bun\n')

    vi.stubEnv('NI_CONFIG_FILE', explicit)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)

    const { getConfig } = await import('../../src/config')
    const config = await getConfig(project)

    expect(config.defaultAgent).toBe('prompt')
    expect(config.globalAgent).toBe('yarn')
  })

  it('does not read ~/.nirc twice when home is an ancestor of cwd', async () => {
    const home = makeTempDir('ni-home-')
    const nested = join(home, 'repos', 'app')
    fs.mkdirSync(nested, { recursive: true })
    fs.writeFileSync(join(home, '.nirc'), 'nonsense=1\n')

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubEnv('NI_CONFIG_FILE', undefined)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)

    const { getConfig } = await import('../../src/config')
    await getConfig(nested)

    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('applies ~/.nirc as baseline before ancestors above home', async () => {
    const shared = makeTempDir('ni-shared-')
    const home = join(shared, 'user')
    const project = join(home, 'project')
    fs.mkdirSync(project, { recursive: true })
    fs.writeFileSync(join(shared, '.nirc'), 'defaultAgent=pnpm\n')
    fs.writeFileSync(join(home, '.nirc'), 'defaultAgent=npm\nglobalAgent=yarn\n')

    vi.stubEnv('NI_CONFIG_FILE', undefined)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)

    const { getConfig } = await import('../../src/config')
    const config = await getConfig(project)

    expect(config.defaultAgent).toBe('pnpm')
    expect(config.globalAgent).toBe('yarn')
  })

  it('caches configs separately per cwd', async () => {
    const home = makeTempDir('ni-home-')
    const projectA = makeTempDir('ni-a-')
    const projectB = makeTempDir('ni-b-')
    fs.writeFileSync(join(projectA, '.nirc'), 'defaultAgent=pnpm\n')
    fs.writeFileSync(join(projectB, '.nirc'), 'defaultAgent=bun\n')

    vi.stubEnv('NI_CONFIG_FILE', undefined)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)

    const { getConfig } = await import('../../src/config')

    expect((await getConfig(projectA)).defaultAgent).toBe('pnpm')
    expect((await getConfig(projectB)).defaultAgent).toBe('bun')
  })

  it('uses the cwd passed to getCliCommand when resolving defaultAgent', async () => {
    const home = makeTempDir('ni-home-')
    const project = makeTempDir('ni-project-')
    fs.writeFileSync(join(project, '.nirc'), 'defaultAgent=pnpm\n')

    vi.stubEnv('NI_CONFIG_FILE', undefined)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)

    const { detect, getCliCommand, parseNa } = await import('../../src')
    vi.mocked(detect).mockClear().mockResolvedValueOnce(undefined)

    const command = await getCliCommand(parseNa, [], { programmatic: true }, project)

    expect(command?.command).toBe('pnpm')
  })
})
