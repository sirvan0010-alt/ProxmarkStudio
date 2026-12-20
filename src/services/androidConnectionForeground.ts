import { invoke } from '@tauri-apps/api/core'
import { isAndroid, isTauri } from '@/services/backend'
import { isAppForeground } from '@/services/appLifecycle'

/**
 * Keep the Android process at foreground-service priority while a user-started
 * BLE or Wi-Fi/TCP hardware session is active. Desktop platforms are unaffected.
 */
export async function setAndroidConnectionForeground(
  active: boolean,
  resetDisabled = false,
): Promise<void> {
  if (!isAndroid || !isTauri) return
  // Android 12+ restricts starting foreground services from the background.
  // If a reconnect completes while backgrounded, onResume will retry this.
  if (active && !isAppForeground()) return
  if (active) {
    await invoke('plugin:transport|start_connection_foreground', { resetDisabled })
  } else {
    await invoke('plugin:transport|stop_connection_foreground')
  }
}
