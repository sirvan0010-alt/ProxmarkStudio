export type BleLinkStatus = 'not-applicable' | 'connecting' | 'connected' | 'disconnected' | 'unknown'
export type BleLinkEvent = 'connect-started' | 'gatt-connected' | 'gatt-disconnected' | 'transport-error' | 'closed'

export function transitionBleLinkStatus(event: BleLinkEvent): BleLinkStatus {
  switch (event) {
    case 'connect-started': return 'connecting'
    case 'gatt-connected': return 'connected'
    case 'gatt-disconnected': return 'disconnected'
    case 'transport-error': return 'unknown'
    case 'closed': return 'not-applicable'
  }
}
