import { expect, it } from 'vitest'
import { parseNlx, serializeCommand } from '../../src/commands'

const agent = 'pnpm'
function _(arg: string, expected: string) {
  return async () => {
    expect(
      serializeCommand(await parseNlx(agent, arg.split(' ').filter(Boolean))),
    ).toBe(
      expected,
    )
  }
}

it('single uninstall', _('esbuild', 'pnpm dlx esbuild'))
it('multiple', _('esbuild --version', 'pnpm dlx esbuild --version'))
it('local', _('--local esbuild', 'pnpm exec esbuild'))
it('local with arguments', _('--local esbuild --version', 'pnpm exec esbuild --version'))
it('keeps a trailing --local as the local binary selector', _('wrangler d1 migrations list DB --local', 'pnpm exec wrangler d1 migrations list DB'))
it('consumes only the leading --local', _('--local wrangler d1 migrations list DB --local', 'pnpm exec wrangler d1 migrations list DB --local'))
