import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { installBackHandler, router } from './router'
import { useSettingsStore } from './stores/settings'
import { ensureMacroRunArchiveRecovered } from './services/macroRunArchive'
import '@xterm/xterm/css/xterm.css'
import './styles/tokens.css'
import './styles/base.css'

// Reconcile interrupted macro archives before the UI can start another macro.
void ensureMacroRunArchiveRecovered().catch(() => undefined)

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)
installBackHandler()

const settings = useSettingsStore()
settings.hydrate()
settings.listenForSystemLocale()

app.mount('#app')
