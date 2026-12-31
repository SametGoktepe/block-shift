/** What the mascot is doing. Each name is one scene of the design system. */
export type Scene =
  | 'idle'
  | 'thinking'
  | 'explore'
  | 'build'
  | 'run'
  | 'fix'
  | 'commit'
  | 'push'
  | 'waiting'
  | 'helpers'
  | 'failure'
  | 'done'

/** The four skies of the day, by local hour. */
export type Period = 'sabah' | 'gunduz' | 'aksamustu' | 'aksam'

/** What the backdrop and the new-chat strip draw. */
export type Picture = { scene: Scene; period: Period; helpers: number; isStill: boolean }

declare module 'claude-code' {
  interface PluginState {
    'block-shift': { picture: Picture; hasStrip: boolean }
  }
}
