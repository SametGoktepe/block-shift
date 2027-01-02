import { expect, mock, test } from 'claude-code/testing'

import { problems, unpainted } from '../hooks/colors'
import { MIN_DWELL_MS, periodAt, sceneForTool, sceneForTurnEnd, waitBeforeSwitch, type Period, type Scene } from '../hooks/machine'
import { SVG_LIMIT, sceneAlt, sceneSvg, stripSvg } from '../hooks/scene'

const SCENES: readonly Scene[] = ['idle', 'thinking', 'explore', 'build', 'run', 'fix', 'commit', 'push', 'waiting', 'helpers', 'failure', 'done']
const PERIODS: readonly Period[] = ['sabah', 'gunduz', 'aksamustu', 'aksam']

const PUSH = { tool: 'Bash', command: 'git push origin main' } as const

const BACKDROP = {
  plugin: 'block-shift',
  component: 'Backdrop',
  surface: 'desktop',
  props: { scene: 'block-shift', plugin: 'block-shift', glass: false },
} as const

const BAND = {
  plugin: 'block-shift',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: { hasSurvey: false, isWorking: false, maxRows: 12, bodyColumns: 100, scroll: { offset: 0, bodyRows: 12 }, view: {} },
} as const

test('a tool call opens its scene', async () => {
  expect(sceneForTool('Read', undefined, false)).toBe('explore')
  expect(sceneForTool('Edit', undefined, false)).toBe('build')
  expect(sceneForTool('Edit', undefined, true)).toBe('fix')
  expect(sceneForTool('Agent', undefined, false)).toBe('helpers')
  expect(sceneForTool('AskUserQuestion', undefined, false)).toBe('waiting')
  expect(sceneForTool('mcp__server__tool', undefined, false)).toBe('run')
  expect(sceneForTool('Bash', 'npm test', false)).toBe('run')
  expect(sceneForTool('Bash', 'git log --oneline', false)).toBe('run')
  expect(sceneForTool('Bash', 'git -C repo commit -m "x"', false)).toBe('commit')
  expect(sceneForTool('Bash', 'R=/a; git -C $R push origin main', false)).toBe('push')
})

test('a word in a commit message is not a subcommand', async () => {
  expect(sceneForTool('Bash', 'git commit -m "fix push order"', false)).toBe('commit')
  expect(sceneForTool('Bash', 'echo git push', false)).toBe('run')
})

test('a turn ends in a celebration only for an answer', async () => {
  expect(sceneForTurnEnd('answer')).toBe('done')
  expect(sceneForTurnEnd('aborted')).toBe('idle')
  expect(sceneForTurnEnd('error')).toBe('failure')
  expect(sceneForTurnEnd('refusal')).toBe('failure')
})

test('the sky changes at 06, 10, 16 and 19', async () => {
  expect([5, 6, 9, 10, 15, 16, 18, 19, 23, 0].map(periodAt)).toEqual([
    'aksam', 'sabah', 'sabah', 'gunduz', 'gunduz', 'aksamustu', 'aksamustu', 'aksam', 'aksam', 'aksam',
  ])
})

test('a scene waits out its dwell, a question and a failure cut in', async () => {
  expect(waitBeforeSwitch(1000, 500, 'explore')).toBe(MIN_DWELL_MS - 500)
  expect(waitBeforeSwitch(5000, 500, 'explore')).toBe(0)
  expect(waitBeforeSwitch(1000, 500, 'waiting')).toBe(0)
  expect(waitBeforeSwitch(1000, 500, 'failure')).toBe(0)
})

test('every scene fits the app\'s SVG limit and draws whole', async () => {
  let longest = 0

  for (const scene of SCENES) {
    for (const period of PERIODS) {
      for (const helpers of [0, 3]) {
        const svg = sceneSvg({ scene, period, helpers, isStill: false })

        longest = Math.max(longest, svg.length)
        expect(svg.includes('undefined') || svg.includes('NaN')).toBe(false)
      }
    }
    expect(sceneAlt(scene).length).toBeGreaterThan(10)
  }
  expect(longest).toBeLessThan(SVG_LIMIT)
})

test('the camp stands left of the text column', async () => {
  const svg = sceneSvg({ scene: 'idle', period: 'gunduz', helpers: 0, isStill: true })
  const stageX = Number(/<svg x="(-?\d+)"/.exec(svg)?.[1])

  // The stage is 128 wide; the scene's centre, where the text column sits, is 160.
  expect(stageX + 128).toBeLessThan(160)
})

test('the ground stays still: no colour shares a name with a motion', async () => {
  const svg = sceneSvg({ scene: 'push', period: 'gunduz', helpers: 3, isStill: false })

  expect(/\.c[0-9a-z]+\{animation/.test(svg)).toBe(false)
  // The push cart still rolls.
  expect(svg.includes('<g class="mc">') && svg.includes('.mc{animation')).toBe(true)
})

/** Every played frame list of a drawing, as the scene pixels each frame covers. */
function playedFrames(svg: string): number[][] {
  const lists: number[][] = []

  for (const open of svg.matchAll(/<g class="f[^"]* a\d+_\d+_(\d+)">/g)) {
    const start = open.index + open[0].length
    let depth = 1
    let end = start

    for (const tag of svg.slice(start).matchAll(/<(\/?)g[ >]/g)) {
      depth += tag[1] === '/' ? -1 : 1
      end = start + tag.index

      if (depth === 0) {
        break
      }
    }
    const covered = new Set<string>()

    for (const rect of svg.slice(start, end).matchAll(/M(-?\d+) (-?\d+)h(\d+)v(\d+)/g)) {
      const [x = 0, y = 0, w = 0, h = 0] = rect.slice(1).map(Number)

      for (let i = 0; i < w * h; i += 1) {
        covered.add(`${x + (i % w)},${y + Math.floor(i / w)}`)
      }
    }
    if (open[1] === '0') {
      lists.push([])
    }
    lists.at(-1)?.push(covered.size)
  }

  return lists
}

test('nothing bigger than one block comes or goes at once', async () => {
  const block = 16 * 16

  for (const scene of SCENES) {
    const lists = playedFrames(sceneSvg({ scene, period: 'aksam', helpers: 3, isStill: false }))

    for (const sizes of lists) {
      const steps = sizes.map((size, i) => Math.abs(size - (sizes[(i + 1) % sizes.length] ?? size)))
      expect({ scene, isCalm: Math.max(...steps) <= block }).toEqual({ scene, isCalm: true })
    }
  }
  expect(playedFrames(sceneSvg({ scene: 'build', period: 'aksam', helpers: 0, isStill: false })).map(sizes => sizes.length)).toEqual([6, 2])
})

test('one frame hides at the very mark where the next one shows', async () => {
  const svg = sceneSvg({ scene: 'build', period: 'aksam', helpers: 0, isStill: false })

  for (const count of [2, 3, 4, 6]) {
    for (let i = 1; i < count; i += 1) {
      const shows = svg.match(new RegExp(`@keyframes k${count}_${i}\\{0%\\{opacity:0\\}([\\d.]+)%\\{opacity:1\\}`))?.[1]
      const hides = svg.match(new RegExp(`@keyframes k${count}_${i - 1}\\{[^@]*?([\\d.]+)%,to\\{opacity:0\\}`))?.[1]
      expect(shows).toBeDefined()
      expect(hides).toBe(shows)
    }
  }
  expect(/\.a\d+_\d+_\d+\{animation:k\d+_\d+ \d+ms steps\(1,end\) infinite\}/.test(svg)).toBe(true)
})

test('the desktop app paints the colours', async () => {
  expect(unpainted).toBe(undefined)
})

test('role text stays readable: its hand-set stops are the ones the app reads', async () => {
  expect(problems.filter(line => /^text-(accent|danger|success|warning|pro) /.test(line))).toEqual([])
})

test('the backdrop follows the agent', async ($, on) => {
  const clock = mock.clock(on)

  mock.store(on)
  on('command.register', () => ({ value: { command: 'shift' } }))
  on('session.messages', () => ({ value: [] }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'test' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const alt = async (): Promise<unknown> => {
    const ui = await $.ui.mount(BACKDROP)
    const found = await ui.find({ type: 'Svg' })

    await ui.unmount()

    return found?.props.alt
  }

  expect(await alt()).toBe(sceneAlt('idle'))

  await clock.advance(MIN_DWELL_MS)
  await $.tool.call(PUSH)
  expect(await alt()).toBe(sceneAlt('push'))

  // The scene stays until the next tool call or the end of the turn.
  await clock.advance(MIN_DWELL_MS)
  expect(await alt()).toBe(sceneAlt('push'))
})

// `$.ui.invalidate('ui.render')` names no drawing: the app then re-asks about every
// row of the chat, and a long chat flickers on each scene change.
test('a scene change redraws the backdrop and leaves the chat alone', async ($, on) => {
  const clock = mock.clock(on)
  const wideRedraws: string[] = []

  mock.store(on)
  on('command.register', () => ({ value: { command: 'shift' } }))
  on('session.messages', () => ({ value: [] }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'test' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('ui.invalidate', (_, e) => {
    wideRedraws.push(e.event)

    return { value: undefined }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BACKDROP)

  await clock.advance(MIN_DWELL_MS)
  await $.tool.call(PUSH)

  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe(sceneAlt('push'))
  expect(wideRedraws).toEqual([])
  await ui.unmount()
})

// The app drops the picture from a new-chat band of more than 65536 characters,
// counted as JSON over every mod's row, so the strip takes at most half.
test('the new-chat strip fits the band it shares', async () => {
  for (const period of PERIODS) {
    const svg = stripSvg({ scene: 'idle', period, helpers: 0, isStill: false })

    expect(JSON.stringify(svg).length).toBeLessThan(32768)
  }
})

for (const [name, rows, isShown] of [
  ['a new chat shows the strip until its first prompt', [], true],
  ['a resumed chat shows no strip', [{ role: 'user', text: 'hello', toolUses: [] }], false],
] as const) {
  test(name, async ($, on) => {
    mock.clock(on)
    mock.store(on)
    on('command.register', () => ({ value: { command: 'shift' } }))
    on('session.messages', () => ({ value: [...rows] }))
    on('theme.set', () => ({ value: { isDrawn: true, requestId: 'test' } }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('prompt.submit', (_, e) => ({ text: e.text }))
    on('ui.render', { component: 'AbovePrompt' }, ($$, e) => $$.ui.resolve(e).Box({}))

    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

    const strip = async (): Promise<{ alt: unknown; hasWords: boolean }> => {
      const ui = await $.ui.mount(BAND)
      const svg = await ui.find({ type: 'Svg' })
      const text = await ui.find({ type: 'Text' })

      await ui.unmount()

      return { alt: svg?.props.alt, hasWords: text !== undefined }
    }

    expect(await strip()).toEqual(isShown ? { alt: sceneAlt('idle'), hasWords: true } : { alt: undefined, hasWords: false })
    await $.prompt.submit({ text: 'hello' })
    expect(await strip()).toEqual({ alt: undefined, hasWords: false })
  })
}
