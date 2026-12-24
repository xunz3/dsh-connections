import type { SettingsHostChoice } from '../../shared/settings-host-protocol.js'
import { StateDot } from '../native-controls.js'

const states = {
  connected: 'done', connecting: 'ongoing', updating: 'ongoing', disconnected: 'idle', error: 'error',
} as const

/** The native dot is decorative. Its caller supplies the localized status. */
export function HostDot({ phase }: { phase: SettingsHostChoice['phase'] }) {
  const state = states[phase]
  return <StateDot state={state} size={state === 'ongoing' ? 12 : 6} />
}
