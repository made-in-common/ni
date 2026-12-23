import type { Agent } from 'package-manager-detector'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import ini from 'ini'
import { findConfigFiles } from './fs'

interface Config {
  defaultAgent: Agent | 'prompt'
  globalAgent: Agent
  runAgent: 'node' | undefined
  useSfw: boolean
  /**
   * `true` to use catalogs whenever they are detected, `false` to disable
   * catalog mode, `'existing'` to only reuse catalog entries that already exist
   * and install any other package normally.
   */
  catalog: boolean | 'existing'
  noLastCommand: boolean
}

const defaultConfig: Config = {
  defaultAgent: 'prompt',
  globalAgent: 'npm',
  runAgent: undefined,
  useSfw: false,
  catalog: true,
  noLastCommand: false,
}

const configKeys = Object.keys(defaultConfig)

/**
 * The option `key` was probably meant to be, if any. `ini` lowercases nothing
 * and validates nothing, so a `defaultagent=npm` parses cleanly and then does
 * nothing at all.
 */
function suggestKey(key: string): string | undefined {
  const lowerCased = key.toLowerCase()
  return configKeys.find(known => known.toLowerCase() === lowerCased)
}

function readRcFile(path: string): Partial<Config> {
  let contents: string

  try {
    contents = fs.readFileSync(path, 'utf-8')
  }
  catch (error) {
    console.warn(`[ni] cannot read ${path}: ${(error as Error).message}`)
    return {}
  }

  let parsed: Record<string, unknown>

  // `ini` accepts almost anything, but it does throw: dotted sections are
  // merged into the values already parsed, and a `null` value passes its
  // `typeof === 'object'` check on the way in.
  try {
    parsed = ini.parse(contents)
  }
  catch (error) {
    console.warn(`[ni] cannot parse ${path}: ${(error as Error).message}`)
    return {}
  }

  const known: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(parsed)) {
    if (configKeys.includes(key)) {
      known[key] = value
      continue
    }

    const suggestion = suggestKey(key)
    console.warn(
      `[ni] unknown option "${key}" in ${path}${suggestion
        ? ` (did you mean "${suggestion}"?)`
        : ''}`,
    )
  }

  return known as Partial<Config>
}

const configCache = new Map<string, Config>()

export async function getConfig(cwd: string = process.cwd()): Promise<Config> {
  const customRcPath = process.env.NI_CONFIG_FILE
  const rcPath = customRcPath
    ? path.resolve(customRcPath)
    : undefined
  const resolvedCwd = path.resolve(cwd)
  const cacheKey = rcPath
    ? `file:${rcPath}`
    : `cwd:${resolvedCwd}`

  const cached = configCache.get(cacheKey)
  if (cached)
    return cached

  let fileConfig: Partial<Config> = {}
  if (rcPath) {
    if (fs.existsSync(rcPath))
      fileConfig = readRcFile(rcPath)
    else
      console.warn(`[ni] NI_CONFIG_FILE points to ${rcPath}, which does not exist`)
  }
  else {
    const homeConfig = path.resolve(os.homedir(), '.nirc')
    const rcFiles = findConfigFiles(resolvedCwd, '.nirc').reverse()
    const homeIndex = rcFiles.indexOf(homeConfig)
    if (homeIndex > 0) {
      rcFiles.splice(homeIndex, 1)
      rcFiles.unshift(homeConfig)
    }
    for (const filePath of rcFiles)
      Object.assign(fileConfig, readRcFile(filePath))
  }

  const config: Config = {
    ...defaultConfig,
    ...fileConfig,
  }

  if (process.env.NI_DEFAULT_AGENT)
    config.defaultAgent = process.env.NI_DEFAULT_AGENT as Agent

  if (process.env.NI_GLOBAL_AGENT)
    config.globalAgent = process.env.NI_GLOBAL_AGENT as Agent

  if (process.env.NI_RUN_AGENT === 'node')
    config.runAgent = process.env.NI_RUN_AGENT

  if (process.env.NI_USE_SFW !== undefined)
    config.useSfw = process.env.NI_USE_SFW === 'true'

  if (process.env.NI_CATALOG !== undefined) {
    config.catalog = process.env.NI_CATALOG === 'existing'
      ? 'existing'
      : process.env.NI_CATALOG !== 'false'
  }

  if (process.env.NI_NO_LAST_COMMAND !== undefined)
    config.noLastCommand = process.env.NI_NO_LAST_COMMAND === 'true'

  configCache.set(cacheKey, config)
  return config
}

export async function getDefaultAgent(programmatic?: boolean, cwd?: string) {
  const { defaultAgent } = await getConfig(cwd)
  if (defaultAgent === 'prompt' && (programmatic || process.env.CI))
    return 'npm'
  return defaultAgent
}

export async function getGlobalAgent(cwd?: string) {
  const { globalAgent } = await getConfig(cwd)
  return globalAgent
}

export async function getRunAgent(cwd?: string) {
  const { runAgent } = await getConfig(cwd)
  return runAgent
}

export async function getUseSfw(cwd?: string) {
  const { useSfw } = await getConfig(cwd)
  return useSfw
}

export async function getCatalog(cwd?: string) {
  const { catalog } = await getConfig(cwd)
  return catalog
}
