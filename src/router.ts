import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import BatteryView from '@/views/BatteryView.vue'
import Pm5PowerView from '@/views/Pm5PowerView.vue'
import SmartAntennaView from '@/views/SmartAntennaView.vue'
import QuickActionsView from '@/views/QuickActionsView.vue'
import CommandCenterView from '@/views/CommandCenterView.vue'
import ReaderAnalyzerView from '@/views/ReaderAnalyzerView.vue'
import IdentityLabView from '@/views/IdentityLabView.vue'
import SecurityAssessmentView from '@/views/SecurityAssessmentView.vue'
import InstallationAssessmentView from '@/views/InstallationAssessmentView.vue'
import WirelessWorkbenchView from '@/views/WirelessWorkbenchView.vue'
import { useSettingsStore } from '@/stores/settings'
import { useFirmwareStore } from '@/stores/firmware'
import { useToastStore } from '@/stores/toast'
import type { TranslationKey } from '@/i18n/en'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { title: 'nav.home' },
    },
    {
      path: '/battery',
      name: 'battery',
      component: BatteryView,
      meta: { title: 'battery.title' },
    },
    {
      path: '/power-management',
      name: 'power-management',
      component: Pm5PowerView,
      meta: { title: 'power.title' },
    },
    {
      path: '/antenna',
      name: 'smart-antenna',
      component: SmartAntennaView,
      meta: { title: 'antenna.title' },
    },
    {
      path: '/files',
      name: 'files',
      component: () => import('@/views/FilesView.vue'),
      meta: { title: 'nav.files' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
      meta: { title: 'nav.settings' },
    },
    {
      path: '/quick-actions',
      name: 'quick-actions',
      component: QuickActionsView,
      meta: { title: 'nav.quickActions' },
    },
    {
      path: '/command-center',
      name: 'command-center',
      component: CommandCenterView,
      meta: { title: 'nav.commandCenter' },
    },
    {
      path: '/wireless-workbench',
      name: 'wireless-workbench',
      component: WirelessWorkbenchView,
      meta: { title: 'nav.wirelessWorkbench' },
    },
    {
      path: '/trace-analysis',
      name: 'trace-analysis',
      component: () => import('@/views/TraceAnalysisView.vue'),
      meta: { title: 'nav.traceAnalysis' },
    },
    {
      path: '/reader-analyzer',
      name: 'reader-analyzer',
      component: ReaderAnalyzerView,
      meta: { title: 'nav.readerAnalyzer' },
    },
    {
      path: '/identity-lab',
      name: 'identity-lab',
      component: IdentityLabView,
      meta: { title: 'nav.identityLab' },
    },
    {
      path: '/security-assessment',
      name: 'security-assessment',
      component: SecurityAssessmentView,
      meta: { title: 'nav.securityAssessment' },
    },
    {
      path: '/installation-assessment',
      name: 'installation-assessment',
      component: InstallationAssessmentView,
      meta: { title: 'nav.installationAssessment' },
    },
    {
      path: '/work-orders',
      name: 'work-orders',
      component: () => import('@/views/WorkOrdersView.vue'),
      meta: { title: 'nav.workOrders' },
    },
    {
      path: '/catalog',
      name: 'catalog',
      component: () => import('@/views/CommandCatalogView.vue'),
      meta: { title: 'nav.catalog' },
    },
    {
      path: '/macros',
      name: 'macros',
      component: () => import('@/views/MacrosView.vue'),
      meta: { title: 'nav.macros' },
    },
    {
      path: '/history',
      name: 'history',
      component: () => import('@/views/MacroHistoryView.vue'),
      meta: { title: 'nav.history' },
    },
    {
      path: '/terminal',
      name: 'terminal',
      component: () => import('@/views/TerminalView.vue'),
      meta: { title: 'nav.terminal' },
    },
    {
      path: '/flash',
      name: 'flash',
      component: () => import('@/views/FlashView.vue'),
      meta: { title: 'flash.title' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

router.beforeEach((to) => {
  if (to.name === 'flash') return true
  const firmware = useFirmwareStore()
  if (!firmware.flashing) return true
  const settings = useSettingsStore()
  const toast = useToastStore()
  toast.warning(settings.t('flash.flashInProgress'), settings.t('flash.flashInProgressBody'))
  return false
})

export type TabRoute = 'home' | 'files' | 'settings' | 'quick-actions' | 'command-center'

const tabRoutes = new Set<string>(['home', 'files', 'settings', 'quick-actions', 'command-center'])
let lastTab: TabRoute = 'home'
let lastBackAt = 0
const EXIT_WINDOW_MS = 2000

function isTabRoute(name: unknown): name is TabRoute {
  return typeof name === 'string' && tabRoutes.has(name)
}

// Remember which tab is underneath auxiliary pages (terminal, firmware) so
// Android back returns there.
router.afterEach((to) => {
  if (isTabRoute(to.name)) {
    lastTab = to.name
    lastBackAt = 0
  }
  const settings = useSettingsStore()
  const title = to.meta?.title as TranslationKey | undefined
  document.title = title ? `${settings.t(title)} · Proxmark Studio` : 'Proxmark Studio'
})

declare global {
  interface Window {
    /** Called by the Android activity before it closes the app. */
    __pm3HandleBack?: () => boolean
  }
}

/**
 * Wire the Android back button. Tab pages are top-level destinations, so back
 * never walks the tab history: the first press asks for confirmation and a
 * second press within two seconds closes the app. From an auxiliary page back
 * returns to the tab that opened it.
 */
export function installBackHandler() {
  if (typeof window === 'undefined') return
  const settings = useSettingsStore()
  const toast = useToastStore()
  window.__pm3HandleBack = () => {
    const current = router.currentRoute.value
    if (isTabRoute(current.name)) {
      const now = Date.now()
      if (now - lastBackAt > EXIT_WINDOW_MS) {
        lastBackAt = now
        toast.info(settings.t('shell.pressBackAgain'))
        return true
      }
      lastBackAt = 0
      return false
    }
    void router.replace({ name: lastTab })
    return true
  }
}

const viewPreloaders = [
  () => import('@/views/BatteryView.vue'),
  () => import('@/views/Pm5PowerView.vue'),
  () => import('@/views/FilesView.vue'),
  () => import('@/views/SettingsView.vue'),
  () => import('@/views/QuickActionsView.vue'),
  () => import('@/views/CommandCenterView.vue'),
  () => import('@/views/ReaderAnalyzerView.vue'),
  () => import('@/views/SecurityAssessmentView.vue'),
  () => import('@/views/InstallationAssessmentView.vue'),
  () => import('@/views/WorkOrdersView.vue'),
  () => import('@/views/WirelessWorkbenchView.vue'),
  () => import('@/views/TerminalView.vue'),
  () => import('@/views/FlashView.vue'),
]

let viewsPreloaded = false

/** Warm the route chunks after the first screen so page switches feel instant. */
export function preloadViews() {
  if (viewsPreloaded) return
  viewsPreloaded = true
  // xterm and the terminal view are heavy; on a phone preloading them right
  // after launch causes more jank than it saves.
  const mobile = window.matchMedia('(max-width: 860px)').matches
  const preloaders = mobile ? viewPreloaders.slice(0, 2) : viewPreloaders
  window.setTimeout(() => {
    for (const load of preloaders) void load()
  }, 700)
}
