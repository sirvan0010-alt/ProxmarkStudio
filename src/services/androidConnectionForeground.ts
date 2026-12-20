import { invoke } from '@tauri-apps/api/core'
import { isAndroid } from '@/services/backend'

/**
 * Keep the Android process at foreground-service priority while a user-started
 * BLE or Wi-Fi/TCP hardware session is active. Desktop platforms are unaffected.
 */
export async function setAndroidConnectionForeground(active: boolean): Promise<void> {
  if (!isAndroid) return
  await invoke(
    active
      ? 'plugin:transport|start_connection_foreground'
      : 'plugin:transport|stop_connection_foreground',
  )
}
