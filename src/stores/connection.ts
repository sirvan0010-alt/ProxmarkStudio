import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useSettingsStore } from './settings'
import { useToastStore } from './toast'
import * as pm3 from '@/services/pm3'
import type { SessionInfo } from '@/services/pm3'
import {
  listSerialPorts,
  isAndroid,
  type SerialPortInfo,
} from '@/services/backend'
import { openAndroidTransport, type AndroidTransport } from '@/services/androidTransport'
import {
  openBleBridge,
  type BleBridge,
  type BleDeviceInfo,
  type BleUartConfig,
} from '@/services/ble'
import { parseDeviceInfo, retainConfirmedBattery, hasDeviceDetails as deviceHasDetails, type DeviceInfo } from '@/services/deviceInfo'
import { errorMessage } from '@/utils/format'
import {
  buildTcpEndpoint,
  formatTcpEndpoint,
  parseTcpEndpointString,
  isLoopbackTcpEndpoint,
  type TcpEndpoint,
} from '@/utils/tcp'
import type { TranslationKey } from '@/i18n/en'
import { runBackgroundCommandSequenceIfIdle, runCommandSequenceExclusiveIfIdle, waitForCommandIdle } from '@/services/commandQueue'
import { isAppForeground } from '@/services/appLifecycle'
import { setAndroidConnectionForeground } from '@/services/androidConnectionForeground'
import { canAutoReconnect, getAutoReconnectDelayMs, MAX_AUTO_RECONNECT_ATTEMPTS } from '@/services/wirelessRecovery'
import { transitionBleLinkStatus, type BleLinkStatus } from '@/services/bleLinkState'
import { BleSessionCoordinator } from '@/services/bleSessionCoordinator'
import { NativeSessionOwnership } from '@/services/nativeSessionOwnership'

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error'
export type Transport = 'usb' | 'ble' | 'spp' | 'tcp'

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

export const useConnectionStore = defineStore('connection', () => {
  const settings = useSettingsStore()
  const toast = useToastStore()

  const status = ref<ConnectionStatus>('idle')
  const transport = ref<Transport | null>(null)
  const portLabel = ref('')
  const session = ref<SessionInfo | null>(null)
  const device = ref<DeviceInfo | null>(null)
  const clientVersion = ref('')
  const connectedAt = ref<number | null>(null)
  const lastError = ref('')
  const probing = ref(false)
  const batteryRefreshing = ref(false)
  const batteryRefreshError = ref('')
  const disconnecting = ref(false)
  const serialPorts = ref<SerialPortInfo[]>([])
  const loadingPorts = ref(false)
  const bridgePort = ref<number | null>(null)
  const lastBleDevice = ref<BleDeviceInfo | null>(null)
  const bleLinkStatus = ref<BleLinkStatus>('not-applicable')
  const autoReconnectPending = ref(false)
  const autoReconnectAttempt = ref(0)
  const lastSerial = ref('')
  const lastTcp = ref<TcpEndpoint | null>(null)
  const initialised = ref(false)

  let bridge: BleBridge | null = null
  let androidTransport: AndroidTransport | null = null
  let bleDisconnectGeneration: number | null = null
  let tcpDisconnectGeneration: number | null = null
  let deviceWatchTimer: number | null = null
  let deviceCheckBusy = false
  let lastBleConfig: BleUartConfig | undefined
  let connectionGeneration = 0
  let sessionWatchTimer: number | null = null
  let sessionWatchBusy = false
  let sessionStatusFailures = 0
  let autoReconnectTimer: number | null = null
  let intentionalDisconnect = false
  let bleNativeOwnerGeneration: number | null = null

  const nativeSession = new NativeSessionOwnership()
  const disconnectNative = (waitForIdle: boolean) => pm3.disconnect(waitForIdle ? {} : { waitForIdle: false })

  const bleSessions = new BleSessionCoordinator<BleDeviceInfo, BleBridge, SessionInfo, Parameters<typeof openBleBridge>[1]>({
    openBridge: (bleDevice, options) => openBleBridge(bleDevice, options),
    connectClient: (openedBridge) => {
      const ownerGeneration = connectionGeneration
      bleNativeOwnerGeneration = ownerGeneration
      return nativeSession.connect(
        ownerGeneration,
        () => pm3.connect(`tcp:127.0.0.1:${openedBridge.port}`),
        disconnectNative,
        (info) => info.open && !info.offline,
      ).catch((error) => {
        // If a prior owner could not be released, remember that exact owner so
        // the coordinator retries it rather than releasing an unrelated session.
        const retainedOwner = nativeSession.ownerGeneration
        if (retainedOwner !== null) bleNativeOwnerGeneration = retainedOwner
        throw error
      })
    },
    disconnectClient: (waitForIdle) => {
      const ownerGeneration = bleNativeOwnerGeneration
      if (ownerGeneration === null) return Promise.resolve(false)
      return nativeSession.releaseIfOwned(ownerGeneration, disconnectNative, waitForIdle).then(() => {
        if (nativeSession.ownerGeneration !== ownerGeneration && bleNativeOwnerGeneration === ownerGeneration) {
          bleNativeOwnerGeneration = null
        }
      })
    },
    isOpen: (info) => info.open && !info.offline,
    timeoutMs: 45000,
  })

  const DEVICE_WATCH_INTERVAL = 2500
  const SESSION_WATCH_INTERVAL = 3000
  const SESSION_STATUS_FAILURE_LIMIT = 3

  function portKey(value: string): string {
    // Windows exposes the same port as COM3 and \\.\COM3 depending on the API.
    return value
      .trim()
      .replace(/^\\\\\.\\/, '')
      .toLowerCase()
  }

  function stopDeviceWatch() {
    if (deviceWatchTimer !== null) {
      window.clearInterval(deviceWatchTimer)
      deviceWatchTimer = null
    }
  }

  function stopSessionWatch() {
    if (sessionWatchTimer !== null) {
      window.clearInterval(sessionWatchTimer)
      sessionWatchTimer = null
    }
    sessionWatchBusy = false
    sessionStatusFailures = 0
  }

  function clearAutoReconnect() {
    if (autoReconnectTimer !== null) {
      window.clearTimeout(autoReconnectTimer)
      autoReconnectTimer = null
    }
    autoReconnectPending.value = false
  }

  function startSessionWatch() {
    stopSessionWatch()
    if (!isAppForeground()) return
    if (transport.value !== 'ble' && transport.value !== 'tcp') return
    sessionWatchTimer = window.setInterval(() => {
      void checkWirelessSession()
    }, SESSION_WATCH_INTERVAL)
  }

  async function checkWirelessSession() {
    if (!isConnected.value || (transport.value !== 'ble' && transport.value !== 'tcp') || sessionWatchBusy) return
    // Do not probe session state while a macro or command owns the client stream.
    if (!(await waitForCommandIdle(0))) return
    sessionWatchBusy = true
    const generation = connectionGeneration
    try {
      const info = await withTimeout(pm3.status(), 4000, 'Wireless session status timed out')
      if (generation !== connectionGeneration || !isConnected.value) return
      if (!info.open || info.offline) {
        if (transport.value === 'ble') await handleBleDisconnect(generation)
        else await handleTcpDisconnect(generation)
        return
      }
      sessionStatusFailures = 0
      session.value = info
    } catch {
      if (generation === connectionGeneration) {
        sessionStatusFailures += 1
        if (sessionStatusFailures >= SESSION_STATUS_FAILURE_LIMIT) {
          if (transport.value === 'ble') await handleBleDisconnect(generation)
          else if (transport.value === 'tcp') await handleTcpDisconnect(generation)
        }
      }
    } finally {
      sessionWatchBusy = false
    }
  }

  function scheduleAutoReconnect(lostTransport: 'ble' | 'tcp', generation: number) {
    const hasTarget = lostTransport === 'ble' ? Boolean(lastBleDevice.value) : Boolean(lastTcp.value)
    if (!canAutoReconnect({
      transport: lostTransport,
      intentionalDisconnect,
      hasSavedTarget: hasTarget,
      attempts: autoReconnectAttempt.value,
      maxAttempts: MAX_AUTO_RECONNECT_ATTEMPTS,
    })) {
      autoReconnectPending.value = false
      return
    }
    if (autoReconnectTimer !== null) return

    const nextAttempt = autoReconnectAttempt.value + 1
    const delay = getAutoReconnectDelayMs(nextAttempt)
    autoReconnectPending.value = true
    autoReconnectTimer = window.setTimeout(() => {
      autoReconnectTimer = null
      void (async () => {
        if (generation !== connectionGeneration || intentionalDisconnect) {
          autoReconnectPending.value = false
          return
        }
        // Never start a new client session while an old command/macro may
        // still be completing. No command is ever replayed after reconnect.
        const idle = await waitForCommandIdle(8000)
        if (!idle || generation !== connectionGeneration || intentionalDisconnect) {
          lastError.value = 'Automatické obnovení pozastaveno: předchozí příkaz ještě není bezpečně ukončen.'
          autoReconnectPending.value = false
          return
        }
        autoReconnectAttempt.value = nextAttempt
        const reconnectGeneration = generation + 1
        try {
          if (lostTransport === 'ble' && lastBleDevice.value) {
            await connectBle(lastBleDevice.value, lastBleConfig, true)
          } else if (lostTransport === 'tcp' && lastTcp.value) {
            await connectTcp(lastTcp.value.host, lastTcp.value.port, true)
          }
          autoReconnectAttempt.value = 0
          autoReconnectPending.value = false
          toast.success('Bezdrátové spojení bylo automaticky obnoveno.')
        } catch {
          // A user-initiated or newer transport attempt owns the state now.
          if (connectionGeneration === reconnectGeneration) {
            scheduleAutoReconnect(lostTransport, reconnectGeneration)
          }
        }
      })()
    }, delay)
  }


  async function checkDevicePresence() {
    if (!isConnected.value || (transport.value !== 'usb' && transport.value !== 'spp')) {
      stopDeviceWatch()
      return
    }
    if (deviceCheckBusy) return
    const checkGeneration = connectionGeneration
    const checkTransport = transport.value
    const expected = [session.value?.port, lastSerial.value, portLabel.value]
      .filter((value): value is string => Boolean(value))
      .map(portKey)
    if (!expected.length) return

    deviceCheckBusy = true
    try {
      const ports = await listSerialPorts()
      if (checkGeneration !== connectionGeneration || checkTransport !== transport.value) return
      serialPorts.value = ports
      if (!isConnected.value) return

      const present = ports.some((port) => expected.includes(portKey(port.path)))
      if (!present) await handleDeviceLost(checkGeneration)
    } catch {
      // A transient enumeration failure is not proof that the device is gone.
    } finally {
      deviceCheckBusy = false
    }
  }

  function startDeviceWatch() {
    stopDeviceWatch()
    if (transport.value !== 'usb' && transport.value !== 'spp') return
    deviceWatchTimer = window.setInterval(() => {
      void checkDevicePresence()
    }, DEVICE_WATCH_INTERVAL)
  }

  async function handleDeviceLost(expectedGeneration = connectionGeneration) {
    if (expectedGeneration !== connectionGeneration) return
    if (transport.value !== 'usb' && transport.value !== 'spp') return
    if (!session.value?.open) return
    const lostGeneration = expectedGeneration

    stopDeviceWatch()
    lastError.value = settings.t('home.deviceLost')
    status.value = 'error'
    session.value = null
    device.value = null
    connectedAt.value = null
    toast.error(settings.t('home.deviceLostToast'), settings.t('home.deviceLostBody'))

    const nativeTransport = androidTransport
    androidTransport = null
    if (nativeTransport) await nativeTransport.close().catch(() => {})

    // Release only the native session that belonged to the lost transport.
    // A delayed USB/SPP callback must never close a newer connection.
    try {
      await withTimeout(nativeSession.releaseIfOwned(lostGeneration, disconnectNative, false), 3000, 'disconnect timed out')
    } catch (error) {
      if (lostGeneration === connectionGeneration) {
        lastError.value = `Native cleanup failed after device loss: ${errorMessage(error)}`
      }
    }
  }

  const isConnected = computed(
    () => status.value === 'connected' && Boolean(session.value?.open) && !session.value?.offline,
  )
  const isBusy = computed(() => status.value === 'connecting' || probing.value)
  const hasDeviceDetails = computed(() => deviceHasDetails(device.value))
  const usbPorts = computed(() => serialPorts.value.filter((port) => port.kind !== 'bluetooth'))
  const sppPorts = computed(() => serialPorts.value.filter((port) => port.kind === 'bluetooth'))
  const transportKey = computed<TranslationKey>(() => {
    switch (transport.value) {
      case 'usb':
        return 'home.transportUsb'
      case 'ble':
        return 'home.transportBle'
      case 'spp':
        return 'home.transportSpp'
      case 'tcp':
        return 'home.transportTcp'
      default:
        return 'home.transportOffline'
    }
  })

  function applySession(info: SessionInfo, chosenTransport: Transport, label: string) {
    session.value = info
    transport.value = chosenTransport
    portLabel.value = label || info.port
    status.value = 'connected'
    connectedAt.value = Date.now()
    lastError.value = ''
    startDeviceWatch()
    startSessionWatch()
  }

  function resetSession() {
    stopDeviceWatch()
    stopSessionWatch()
    session.value = null
    device.value = null
    batteryRefreshing.value = false
    batteryRefreshError.value = ''
    status.value = 'idle'
    transport.value = null
    portLabel.value = ''
    connectedAt.value = null
    bridgePort.value = null
    bleLinkStatus.value = transitionBleLinkStatus('closed')
  }

  async function init() {
    if (initialised.value) return
    initialised.value = true
    try {
      clientVersion.value = await pm3.version()
    } catch {
      /* the plugin may not be available in a plain browser preview */
    }
    try {
      const info = await pm3.status()
      if (info.open && !info.offline) {
        // A loopback TCP endpoint does not prove that this store owns a BLE
        // bridge. It may be BLE, Android USB/SPP proxying, or another local
        // service. Adopt it conservatively as generic TCP; never run BLE bridge
        // cleanup or persist it as a reconnect target without explicit ownership.
        const detected: Transport = info.port.startsWith('tcp:') ? 'tcp' : 'usb'
        let label = info.port
        if (detected === 'tcp') {
          const endpoint = parseTcpEndpointString(info.port)
          if (endpoint && !isLoopbackTcpEndpoint(info.port)) {
            lastTcp.value = endpoint
            label = formatTcpEndpoint(endpoint)
          } else {
            lastTcp.value = null
          }
        }
        if (!nativeSession.adopt(connectionGeneration)) throw new Error('Could not safely adopt the existing native session.')
        applySession(info, detected, label)
        void probeDevice()
      }
    } catch {
      /* no session yet */
    }
  }

  function handleAppVisibility(foreground: boolean) {
    if (!isAndroid) return
    if (!foreground) {
      // Do not poll a native client while Android may suspend the WebView.
      // Keep the transport open; reconnect/verification happens after resume.
      stopSessionWatch()
      stopDeviceWatch()
      return
    }
    if ((transport.value === 'ble' || transport.value === 'tcp') && isConnected.value) {
      void setAndroidConnectionForeground(true).catch((error) => {
        console.warn('Could not restore Android connection foreground service', error)
      })
    }
    if (transport.value === 'ble' || transport.value === 'tcp') startSessionWatch()
    if (transport.value === 'usb' || transport.value === 'spp') startDeviceWatch()
    if (isConnected.value) void refreshSession()
  }

  async function refreshSession() {
    const generation = connectionGeneration
    try {
      const info = await pm3.status()
      // A status response belongs to the session that requested it. Never let
      // a delayed result overwrite or tear down a newer connection.
      if (generation !== connectionGeneration) return null
      if (info.open && !info.offline) {
        if (status.value === 'connected') session.value = info
      } else if (status.value === 'connected') {
        // The client closed the session underneath us (for example after the
        // cable was pulled while a command was running).
        if (transport.value === 'ble') await handleBleDisconnect(generation)
        else if (transport.value === 'tcp') await handleTcpDisconnect(generation)
        else await handleDeviceLost()
      }
      return info
    } catch {
      return null
    }
  }

  async function refreshPorts() {
    loadingPorts.value = true
    try {
      serialPorts.value = await listSerialPorts()
    } catch (error) {
      serialPorts.value = []
      lastError.value = errorMessage(error)
    } finally {
      loadingPorts.value = false
    }
  }

  async function probeDevice() {
    if (!isConnected.value || batteryRefreshing.value) return
    const generation = connectionGeneration
    probing.value = true
    try {
      const [versionResult, statusResult] = await Promise.allSettled([
        withTimeout(pm3.execute('hw version'), 20000, 'hw version timed out'),
        withTimeout(pm3.execute('hw status'), 20000, 'hw status timed out'),
      ])
      const versionOut = versionResult.status === 'fulfilled' ? versionResult.value.output : ''
      const statusOut = statusResult.status === 'fulfilled' ? statusResult.value.output : ''
      // The commands may finish after a reconnect. Their data belongs only to
      // the generation that started the probe.
      if (!isConnected.value || generation !== connectionGeneration) return
      device.value = parseDeviceInfo(versionOut, statusOut)
      if (!versionOut && !statusOut) {
        const reason =
          versionResult.status === 'rejected' ? errorMessage(versionResult.reason) : 'No identification output'
        lastError.value = reason
      }
    } finally {
      if (generation === connectionGeneration) probing.value = false
    }
  }

  /**
   * Refresh BWM telemetry while the Battery page is visible.
   * Reuses the native client command stream; never opens another transport.
   */
  async function refreshBattery(options: { background?: boolean } = {}): Promise<boolean> {
    if (!isConnected.value || batteryRefreshing.value || probing.value) return false

    const generation = connectionGeneration
    batteryRefreshing.value = true
    batteryRefreshError.value = ''
    try {
      const result = await withTimeout(
        (options.background
          ? runBackgroundCommandSequenceIfIdle((lease) => pm3.executeWithLease('hw status', lease), 1500)
          : runCommandSequenceExclusiveIfIdle((lease) => pm3.executeWithLease('hw status', lease))),
        15000,
        'hw status battery refresh timed out',
      )
      if (result === null) return false
      if (!isConnected.value || generation !== connectionGeneration) return false
      const parsed = parseDeviceInfo('', result.output)
      const retainedBattery = retainConfirmedBattery(device.value?.battery ?? null, parsed.battery)
      if (device.value) device.value = { ...device.value, battery: retainedBattery }
      else device.value = { ...parsed, battery: retainedBattery }
      if (!parsed.battery) batteryRefreshError.value = 'Firmware did not report a BWM Battery section; retaining the last confirmed sample.'
      return parsed.battery !== null
    } catch (error) {
      if (generation === connectionGeneration) batteryRefreshError.value = errorMessage(error)
      return false
    } finally {
      if (generation === connectionGeneration) batteryRefreshing.value = false
    }
  }

  async function openSession(port: string, chosenTransport: Transport, label?: string, expectedGeneration = connectionGeneration) {
    if (expectedGeneration !== connectionGeneration) throw new Error('Connection attempt was superseded.')
    // Drain any previous BLE operation before another transport can use the
    // process-wide native client. Cleanup failure blocks the new connection.
    await bleSessions.disconnect(false)
    if (expectedGeneration !== connectionGeneration) throw new Error('Connection attempt was superseded.')
    status.value = 'connecting'
    lastError.value = ''
    transport.value = chosenTransport
    portLabel.value = label ?? port
    try {
      const info = await withTimeout(
        nativeSession.connect(expectedGeneration, () => pm3.connect(port), disconnectNative, (value) => value.open && !value.offline),
        45000,
        'Connection timed out',
      )
      if (expectedGeneration !== connectionGeneration) throw new Error('Connection attempt was superseded.')
      if (!info.open || info.offline) {
        throw new Error('The client opened an offline session instead of connecting to the device.')
      }
      applySession(info, chosenTransport, label ?? port)
      void probeDevice()
      return info
    } catch (error) {
      // A newer connection attempt or an intentional disconnect owns the
      // shared native client now. A stale attempt must not tear it down.
      if (expectedGeneration === connectionGeneration) {
        // Reserve the next generation in the gate without changing the UI
        // generation. The timed-out native promise remains serialized and any
        // late success is cleaned before that next generation can connect.
        nativeSession.invalidate(expectedGeneration + 1)
        status.value = 'error'
        lastError.value = errorMessage(error)
        session.value = null
        transport.value = chosenTransport
        portLabel.value = label ?? port
        // NativeSessionOwnership owns late-result cleanup and retains the
        // owner if native disconnect cannot be confirmed.
      }
      throw error
    }
  }

  async function connectUsb(port: string, notifyError = true) {
    if (isConnected.value && !(await disconnect(true))) throw new Error(lastError.value || 'Previous native session could not be released.')
    intentionalDisconnect = true
    const attempt = ++connectionGeneration
    nativeSession.invalidate(attempt)
    clearAutoReconnect()
    autoReconnectAttempt.value = 0
    lastSerial.value = port
    lastBleDevice.value = null
    lastTcp.value = null
    let openedAndroidTransport: AndroidTransport | null = null
    try {
      if (isAndroid) {
        if (attempt !== connectionGeneration) throw new Error('Connection attempt was superseded.')
        status.value = 'connecting'
        transport.value = 'usb'
        portLabel.value = port
        lastError.value = ''
        openedAndroidTransport = await openAndroidTransport('usb', port, () => { void handleDeviceLost(attempt) })
        if (attempt !== connectionGeneration) {
          await openedAndroidTransport.close().catch(() => {})
          openedAndroidTransport = null
          throw new Error('Connection attempt was superseded.')
        }
        androidTransport = openedAndroidTransport
        const info = await openSession(`tcp:127.0.0.1:${openedAndroidTransport.port}`, 'usb', port, attempt)
        if (notifyError) toast.success(settings.t('home.connectedToast', { port }))
        return info
      }
      const info = await openSession(port, 'usb', undefined, attempt)
      if (notifyError) toast.success(settings.t('home.connectedToast', { port }))
      return info
    } catch (error) {
      if (openedAndroidTransport) {
        if (androidTransport === openedAndroidTransport) androidTransport = null
        await openedAndroidTransport.close().catch(() => {})
      }
      if (attempt === connectionGeneration) {
        status.value = 'error'
        lastError.value = errorMessage(error)
        transport.value = 'usb'
        portLabel.value = port
        if (notifyError) toast.error(settings.t('home.connectionFailed'), errorMessage(error))
      }
      throw error
    }
  }

  async function connectSpp(port: string) {
    if (isConnected.value && !(await disconnect(true))) throw new Error(lastError.value || 'Previous native session could not be released.')
    intentionalDisconnect = true
    const attempt = ++connectionGeneration
    nativeSession.invalidate(attempt)
    clearAutoReconnect()
    autoReconnectAttempt.value = 0
    lastSerial.value = port
    lastBleDevice.value = null
    lastTcp.value = null
    let openedAndroidTransport: AndroidTransport | null = null
    try {
      if (isAndroid) {
        if (attempt !== connectionGeneration) throw new Error('Connection attempt was superseded.')
        status.value = 'connecting'
        transport.value = 'spp'
        portLabel.value = port
        lastError.value = ''
        openedAndroidTransport = await openAndroidTransport('spp', port, () => { void handleDeviceLost(attempt) })
        if (attempt !== connectionGeneration) {
          await openedAndroidTransport.close().catch(() => {})
          openedAndroidTransport = null
          throw new Error('Connection attempt was superseded.')
        }
        androidTransport = openedAndroidTransport
        const info = await openSession(`tcp:127.0.0.1:${openedAndroidTransport.port}`, 'spp', port, attempt)
        toast.success(settings.t('home.connectedToast', { port }))
        return info
      }
      const info = await openSession(port, 'spp', undefined, attempt)
      toast.success(settings.t('home.connectedToast', { port }))
      return info
    } catch (error) {
      if (openedAndroidTransport) {
        if (androidTransport === openedAndroidTransport) androidTransport = null
        await openedAndroidTransport.close().catch(() => {})
      }
      if (attempt === connectionGeneration) {
        status.value = 'error'
        lastError.value = errorMessage(error)
        transport.value = 'spp'
        portLabel.value = port
        toast.error(settings.t('home.connectionFailed'), errorMessage(error))
      }
      throw error
    }
  }

  async function connectTcp(host: string, port: number, automatic = false) {
    if (isConnected.value && !(await disconnect(true))) throw new Error(lastError.value || 'Previous native session could not be released.')
    const endpoint: TcpEndpoint = { host, port }
    const label = formatTcpEndpoint(endpoint)
    lastBleDevice.value = null
    lastSerial.value = ''
    lastTcp.value = endpoint
    intentionalDisconnect = false
    clearAutoReconnect()
    if (!automatic) autoReconnectAttempt.value = 0
    const attempt = ++connectionGeneration
    nativeSession.invalidate(attempt)
    try {
      const info = await openSession(buildTcpEndpoint(endpoint), 'tcp', label, attempt)
      void setAndroidConnectionForeground(true, !automatic).catch((error) => {
        console.warn('Could not start Android connection foreground service', error)
      })
      autoReconnectAttempt.value = 0
      toast.success(settings.t('home.tcpConnectedToast', { endpoint: label }))
      return info
    } catch (error) {
      if (attempt === connectionGeneration) toast.error(settings.t('home.connectionFailed'), errorMessage(error))
      throw error
    }
  }

  async function connectBle(bleDevice: BleDeviceInfo, config?: BleUartConfig, automatic = false) {
    if (isConnected.value && !(await disconnect(true))) throw new Error(lastError.value || 'Previous native session could not be released.')
    status.value = 'connecting'
    transport.value = 'ble'
    bleLinkStatus.value = transitionBleLinkStatus('connect-started')
    portLabel.value = `BLE · ${bleDevice.name}`
    lastError.value = ''
    lastBleDevice.value = bleDevice
    lastBleConfig = config ? { ...config } : undefined
    lastSerial.value = ''
    lastTcp.value = null
    intentionalDisconnect = false
    clearAutoReconnect()
    if (!automatic) autoReconnectAttempt.value = 0
    const attempt = ++connectionGeneration
    nativeSession.invalidate(attempt)
    let openedBridge: BleBridge | null = null

    try {
      const result = await bleSessions.connect(bleDevice, {
        config: lastBleConfig,
        onDisconnect: () => {
          void handleBleDisconnect(attempt)
        },
        onLinkStateChange: (linkStatus) => {
          if (attempt === connectionGeneration) {
            bleLinkStatus.value = transitionBleLinkStatus(linkStatus === 'connected' ? 'gatt-connected' : 'gatt-disconnected')
          }
        },
        onTransportError: () => {
          if (attempt !== connectionGeneration) return
          bleLinkStatus.value = transitionBleLinkStatus('transport-error')
          void handleBleDisconnect(attempt)
        },
      })
      openedBridge = result.bridge
      const info = result.session
      if (attempt !== connectionGeneration || intentionalDisconnect) {
        // The coordinator owns cleanup of a superseded BLE attempt. Do not
        // enqueue a second disconnect here: it could invalidate a newer BLE attempt.
        throw new Error('BLE connection attempt was superseded.')
      }
      bridge = openedBridge
      bridgePort.value = openedBridge.port
      applySession(info, 'ble', `BLE · ${bleDevice.name}`)
      void setAndroidConnectionForeground(true, !automatic).catch((error) => {
        console.warn('Could not start Android connection foreground service', error)
      })
      autoReconnectAttempt.value = 0
      autoReconnectPending.value = false
      toast.success(settings.t('toast.bleConnected'))
      void probeDevice()
      return info
    } catch (error) {
      if (bridge === openedBridge) bridge = null
      if (attempt === connectionGeneration) {
        lastError.value = errorMessage(error)
        if (bleLinkStatus.value !== 'not-applicable') bleLinkStatus.value = transitionBleLinkStatus('gatt-disconnected')
        status.value = 'error'
        bridgePort.value = null
        toast.error(settings.t('home.connectionFailed'), lastError.value)
      }
      throw error
    }
  }

  async function handleBleDisconnect(expectedGeneration = connectionGeneration) {
    if (transport.value !== 'ble' || expectedGeneration !== connectionGeneration || intentionalDisconnect) return
    if (bleDisconnectGeneration === expectedGeneration) return
    bleDisconnectGeneration = expectedGeneration
    const cleanupGeneration = ++connectionGeneration
    nativeSession.invalidate(cleanupGeneration)
    stopSessionWatch()
    void setAndroidConnectionForeground(false).catch((error) => {
      console.warn('Could not stop Android connection foreground service', error)
    })
    try {
      lastError.value = 'Bluetooth LE client bridge or transport lost'
      status.value = 'error'
      session.value = null
      device.value = null
      connectedAt.value = null
      bridgePort.value = null
      toast.error(settings.t('toast.bleDisconnected'))
      try {
        await bleSessions.disconnect(false)
        if (connectionGeneration !== cleanupGeneration) return
        bridge = null
      } catch (error) {
        // Coordinator retains the bridge/native owner for a later retry.
        if (connectionGeneration !== cleanupGeneration) return
        lastError.value = `BLE cleanup failed: ${errorMessage(error)}`
      }
      if (connectionGeneration !== cleanupGeneration) return
      scheduleAutoReconnect('ble', cleanupGeneration)
    } finally {
      if (bleDisconnectGeneration === expectedGeneration) bleDisconnectGeneration = null
    }
  }

  async function handleTcpDisconnect(expectedGeneration = connectionGeneration) {
    if (transport.value !== 'tcp' || expectedGeneration !== connectionGeneration || intentionalDisconnect) return
    if (tcpDisconnectGeneration === expectedGeneration) return
    tcpDisconnectGeneration = expectedGeneration
    const cleanupGeneration = ++connectionGeneration
    nativeSession.invalidate(cleanupGeneration)
    stopSessionWatch()
    void setAndroidConnectionForeground(false).catch((error) => {
      console.warn('Could not stop Android connection foreground service', error)
    })
    try {
      lastError.value = settings.t('home.tcpLinkLost')
      status.value = 'error'
      session.value = null
      device.value = null
      connectedAt.value = null
      toast.error(settings.t('home.deviceLostToast'), settings.t('home.tcpLinkLostBody'))
      try {
        await nativeSession.releaseIfOwned(expectedGeneration, disconnectNative, false)
      } catch (error) {
        if (connectionGeneration !== cleanupGeneration) return
        lastError.value = `TCP native cleanup failed: ${errorMessage(error)}`
      }
      if (connectionGeneration !== cleanupGeneration) return
      scheduleAutoReconnect('tcp', cleanupGeneration)
    } finally {
      if (tcpDisconnectGeneration === expectedGeneration) tcpDisconnectGeneration = null
    }
  }

  async function disconnect(silent = false): Promise<boolean> {
    if (disconnecting.value) return false
    intentionalDisconnect = true
    const disconnectedOwnerGeneration = nativeSession.ownerGeneration
    connectionGeneration += 1
    nativeSession.invalidate(connectionGeneration)
    clearAutoReconnect()
    autoReconnectAttempt.value = 0
    stopSessionWatch()
    const wasConnected = Boolean(session.value?.open)
    const wasBleTransport = transport.value === 'ble'
    const bleBridge = bridge
    const nativeTransport = androidTransport
    bridge = null
    androidTransport = null
    disconnecting.value = true
    let disconnectSucceeded = true
    try {
      // Drain any retained BLE coordinator ownership first; this is a no-op
      // when no BLE session exists. Then release a non-BLE native owner.
      await bleSessions.disconnect(true)
      if (disconnectedOwnerGeneration !== null) {
        await nativeSession.releaseIfOwned(disconnectedOwnerGeneration, disconnectNative, true)
      }
    } catch (error) {
      disconnectSucceeded = false
      lastError.value = errorMessage(error)
    } finally {
      void setAndroidConnectionForeground(false).catch((error) => {
        console.warn('Could not stop Android connection foreground service', error)
      })
      if (bleBridge && !wasBleTransport) {
        try { await bleBridge.close() }
        catch (error) { disconnectSucceeded = false; lastError.value = errorMessage(error) }
      }
      if (nativeTransport) {
        try { await nativeTransport.close() }
        catch (error) { disconnectSucceeded = false; lastError.value = errorMessage(error) }
      }
      resetSession()
      disconnecting.value = false
      if (wasConnected && !silent) toast.info(settings.t('home.disconnectedToast'))
    }
    return disconnectSucceeded
  }

  async function reconnect() {
    if (lastBleDevice.value) return connectBle(lastBleDevice.value, lastBleConfig)
    if (lastTcp.value) return connectTcp(lastTcp.value.host, lastTcp.value.port)
    if (lastSerial.value) {
      return transport.value === 'spp' ? connectSpp(lastSerial.value) : connectUsb(lastSerial.value)
    }
    return null
  }

  function clearError() {
    if (status.value === 'error') {
      status.value = session.value?.open ? 'connected' : 'idle'
      lastError.value = ''
    }
  }

  return {
    status,
    transport,
    portLabel,
    session,
    device,
    clientVersion,
    connectedAt,
    lastError,
    probing,
    batteryRefreshing,
    batteryRefreshError,
    disconnecting,
    serialPorts,
    loadingPorts,
    bridgePort,
    lastBleDevice,
    bleLinkStatus,
    lastTcp,
    autoReconnectPending,
    autoReconnectAttempt,
    lastSerial,
    isConnected,
    isBusy,
    hasDeviceDetails,
    usbPorts,
    sppPorts,
    transportKey,
    init,
    refreshSession,
    refreshPorts,
    probeDevice,
    refreshBattery,
    connectUsb,
    connectSpp,
    connectBle,
    connectTcp,
    disconnect,
    handleAppVisibility,
    reconnect,
    clearError,
  }
})
