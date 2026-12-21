import { fstatSync, readdirSync, readlinkSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import process from 'node:process'
import { isatty } from 'node:tty'

let terminalId: string | undefined

/**
 * The terminal this process runs in. Every terminal has to allocate a pty, so
 * its device name covers iTerm2, Terminal.app, Kitty, WezTerm, tmux, VS Code
 * and the rest alike. Windows has no such name, so an interactive tab's shell
 * (the parent process) stands in for it.
 */
export function getTerminalId(): string {
  return terminalId ??= resolveTerminalId()
}

function resolveTerminalId(): string {
  for (const fd of [0, 1, 2]) {
    if (!isatty(fd))
      continue

    const name = ttyName(fd)
    if (name)
      return name
  }

  return `ppid-${process.ppid}`
}

/**
 * The device name behind `fd` — `ttys008` on macOS, `pts/3` on Linux. Node has
 * no `ttyname(3)`: Linux reports it via `/proc`, macOS only lets us match the
 * device number against `/dev`.
 */
function ttyName(fd: number): string | undefined {
  if (process.platform === 'linux') {
    try {
      const path = readlinkSync(`/proc/self/fd/${fd}`)
      if (path.startsWith('/dev/'))
        return basename(path)
    }
    catch {
      // Not a symlink, fall back to the device number
    }
  }

  try {
    const { rdev } = fstatSync(fd)
    for (const name of readdirSync('/dev')) {
      if (name.startsWith('tty') && statSync(`/dev/${name}`).rdev === rdev)
        return name
    }
  }
  catch {
    // No /dev to scan, the parent process is the only identifier left
  }
}
