import type { WebBootGraph } from '@deepseek-ai/dsh-client-modules'

export const bootVersion = (globalThis as typeof globalThis & { __DSH_BOOT__?: WebBootGraph }).__DSH_BOOT__?.release?.version

/** Cordis in Harness 0.4 uses colon-separated associated services. Older
 * Hosts only recognize dots, which also work on Hosts without a release label. */
export function remoteService(name: 'connections' | 'settings' | 'account', version = bootVersion) {
  return version?.startsWith('0.4.') ? `remote:${name}` as const : `remote.${name}` as const
}
