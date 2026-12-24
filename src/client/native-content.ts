import type { NativeSettingsAdapter } from './local-presentation.js'
import { createNativeSettings as settings5 } from '@connections-native/rc5/settings'
import { createNativeSettings as settings022 } from '@connections-native/v022/settings'
import { createNativeSettings as settings030 } from '@connections-native/v030/settings'
import { createNativeSettings as settings040 } from '@connections-native/v040/settings'
import { nativeSnapshotStores } from './settings-native/snapshot-store.js'

/** Only the pre-consumer Settings bootstrap remains version-composed. Account
 * stays an independently activated native plugin and uses public slot inputs. */
export function nativeSettingsContent(version: string, adapt: NativeSettingsAdapter) {
  if (version === '0.2.1-rc.2' || version === '0.2.1-rc.3' || version === '0.2.1-rc.5') return settings5(adapt, nativeSnapshotStores)
  if (version === '0.2.2-rc.5') return settings022(adapt, nativeSnapshotStores)
  if (version === '0.3.0-rc.4' || version === '0.3.0-rc.5') return settings030(adapt, nativeSnapshotStores)
  if (version === '0.4.0-alpha.1') return settings040(adapt, nativeSnapshotStores)
  throw new Error('Unsupported native settings version')
}
