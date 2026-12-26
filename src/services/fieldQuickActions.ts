export interface FieldQuickAction {
  name: string
  command: string
  actionType: 'command'
  category: string
  icon: 'activity' | 'antenna' | 'cpu' | 'radio' | 'scan'
  color: 'blue' | 'amber' | 'violet' | 'cyan' | 'gray'
  confirm: boolean
}

// Native Proxmark/Iceman commands only. Keep this data-only module free of
// Vue, Pinia and application path aliases so Node CI can validate it directly.
export const FIELD_QUICK_ACTIONS: FieldQuickAction[] = [
  { name: 'Změřit anténu', command: 'hw tune', actionType: 'command', category: 'Anténa', icon: 'antenna', color: 'cyan', confirm: false },
  { name: 'LF anténa + RGB', command: 'lf tune --rgb', actionType: 'command', category: 'Anténa', icon: 'antenna', color: 'amber', confirm: true },
  { name: 'HF ISO14443-A – průběžná čtečka', command: 'hf 14a reader -@', actionType: 'command', category: 'HF / NFC', icon: 'scan', color: 'violet', confirm: true },
  { name: 'LF EM410x – sledovat', command: 'lf em 410x watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'blue', confirm: true },
  { name: 'LF HID – sledovat', command: 'lf hid watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'cyan', confirm: true },
  { name: 'LF IO Prox – sledovat', command: 'lf io watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'amber', confirm: true },
  { name: 'LF AWID – sledovat', command: 'lf awid watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'violet', confirm: true },
  { name: 'BWM – stav automatického vypnutí', command: 'pm5 bwm idle', actionType: 'command', category: 'BWM / napájení', icon: 'cpu', color: 'gray', confirm: false },
  { name: 'BWM – chování při odpojení USB', command: 'pm5 bwm unplug', actionType: 'command', category: 'BWM / napájení', icon: 'cpu', color: 'gray', confirm: false },
  { name: 'BWM – stav úsporného režimu', command: 'pm5 bwm powersave', actionType: 'command', category: 'BWM / napájení', icon: 'cpu', color: 'gray', confirm: false },
  { name: 'BWM – stav Wi-Fi', command: 'pm5 bwm wifi status', actionType: 'command', category: 'BWM / napájení', icon: 'activity', color: 'blue', confirm: false },
]
