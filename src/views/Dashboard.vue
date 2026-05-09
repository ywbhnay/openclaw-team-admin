<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { NAlert, NSpin } from 'naive-ui'
import {
  CalendarOutline,
  ChatbubblesOutline,
  ExtensionPuzzleOutline,
  FlashOutline,
  SparklesOutline,
} from '@vicons/ionicons5'
import { useI18n } from 'vue-i18n'
import DashboardTopBar from '@/components/dashboard/DashboardTopBar.vue'
import MetricCardRow from '@/components/dashboard/MetricCardRow.vue'
import type { MetricCard } from '@/components/dashboard/MetricCardRow.vue'
import GatewayStatsPanel from '@/components/dashboard/GatewayStatsPanel.vue'
import InstanceListPanel from '@/components/dashboard/InstanceListPanel.vue'
import type { InstanceInfo } from '@/components/dashboard/InstanceListPanel.vue'
import TokenTrendChart from '@/components/dashboard/TokenTrendChart.vue'
import UsageStructurePanel from '@/components/dashboard/UsageStructurePanel.vue'
import RankingsPanel from '@/components/dashboard/RankingsPanel.vue'
import type { RankingItem } from '@/components/dashboard/RankingsPanel.vue'
import { useWebSocketStore } from '@/stores/websocket'
import { useHermesConnectionStore } from '@/stores/hermes/connection'
import { useNodesStore } from '@/stores/nodes'
import { formatRelativeTime } from '@/utils/format'
import { normalizeSessionsUsageResult, mergeUsageResults } from '@/api/usage-normalizer'
import { internalApi } from '@/api/internal-api'
import type {
  CostUsageSummary,
  CronJob,
  ModelInfo,
  OpenClawConfig,
  SessionsUsageResult,
  SessionsUsageTotals,
  Skill,
} from '@/api/types'

type RangePreset = 'today' | '7d' | '30d' | 'custom'
type UsageMode = 'tokens' | 'cost'

const wsStore = useWebSocketStore()
const hermesConnStore = useHermesConnectionStore()
const nodesStore = useNodesStore()
const isHermes = computed(() => hermesConnStore.currentGateway === 'hermes')
const { t, locale } = useI18n()
const loading = ref(true)
const refreshing = ref(false)
const usageError = ref<string | null>(null)
const lastUpdatedAt = ref<number | null>(null)
const rangePreset = ref<RangePreset>('7d')
const usageMode = ref<UsageMode>('tokens')
const usageStartDate = ref('')
const usageEndDate = ref('')

const stats = ref({
  sessionCount: 0,
  cronCount: 0,
  modelCount: 0,
  installedSkills: 0,
})

const sessionsUsageResult = ref<SessionsUsageResult | null>(null)
const usageCostSummary = ref<CostUsageSummary | null>(null)

// Per-node usage totals for instance list table
const nodeUsageTotals = ref<Map<string, number>>(new Map())

let cleanupStateChange: (() => void) | null = null
let retryAfterFirstConnect = false

const ZERO_USAGE_TOTALS: SessionsUsageTotals = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  totalCost: 0,
  inputCost: 0,
  outputCost: 0,
  cacheReadCost: 0,
  cacheWriteCost: 0,
  missingCostEntries: 0,
}

const lastUpdatedText = computed(() => {
  if (!lastUpdatedAt.value) return t('pages.dashboard.lastUpdated.none')
  return t('pages.dashboard.lastUpdated.text', { time: formatRelativeTime(lastUpdatedAt.value) })
})

const usageTotals = computed(() =>
  sessionsUsageResult.value?.totals || usageCostSummary.value?.totals || ZERO_USAGE_TOTALS
)

const usageSessions = computed(() => sessionsUsageResult.value?.sessions || [])

const tokenTotalDisplay = computed(() => formatCompactNumber(usageTotals.value.totalTokens))
const costTotalDisplay = computed(() => formatUsd(usageTotals.value.totalCost))

const usageSegments = computed(() => {
  const totals = usageTotals.value
  if (usageMode.value === 'tokens') {
    return [
      { key: 'input', label: t('pages.dashboard.usage.segments.input'), value: totals.input, color: '#2a7fff' },
      { key: 'output', label: t('pages.dashboard.usage.segments.output'), value: totals.output, color: '#18a058' },
      { key: 'cacheRead', label: t('pages.dashboard.usage.segments.cacheRead'), value: totals.cacheRead, color: '#13c2c2' },
      { key: 'cacheWrite', label: t('pages.dashboard.usage.segments.cacheWrite'), value: totals.cacheWrite, color: '#f0a020' },
    ]
  }
  return [
    { key: 'inputCost', label: t('pages.dashboard.usage.segments.inputCost'), value: totals.inputCost, color: '#2a7fff' },
    { key: 'outputCost', label: t('pages.dashboard.usage.segments.outputCost'), value: totals.outputCost, color: '#18a058' },
    { key: 'cacheReadCost', label: t('pages.dashboard.usage.segments.cacheReadCost'), value: totals.cacheReadCost, color: '#13c2c2' },
    { key: 'cacheWriteCost', label: t('pages.dashboard.usage.segments.cacheWriteCost'), value: totals.cacheWriteCost, color: '#f0a020' },
  ]
})

const segmentTotal = computed(() => {
  const sum = usageSegments.value.reduce((acc, item) => acc + item.value, 0)
  return sum > 0 ? sum : 1
})

const dailyUsage = computed(() => {
  const fromSessions = sessionsUsageResult.value?.aggregates?.daily || []
  if (fromSessions.length > 0) return fromSessions
  const fromCost = usageCostSummary.value?.daily || []
  return fromCost.map((item) => ({
    date: item.date,
    tokens: item.totalTokens,
    cost: item.totalCost,
    messages: 0,
    toolCalls: 0,
    errors: 0,
  }))
})

const dailyUsageVisible = computed(() => dailyUsage.value.slice(-14))

const trendSeries = computed(() =>
  dailyUsageVisible.value.map((item) => ({
    date: item.date,
    value: usageMode.value === 'tokens' ? item.tokens : item.cost,
    messages: item.messages,
    errors: item.errors,
  }))
)

const usageKpis = computed(() => {
  const totals = usageTotals.value
  const rows = dailyUsage.value
  const totalMessages = rows.reduce((acc, item) => acc + (item.messages || 0), 0)
  const totalToolCalls = rows.reduce((acc, item) => acc + (item.toolCalls || 0), 0)
  const totalErrors = rows.reduce((acc, item) => acc + (item.errors || 0), 0)
  const activeDays = rows.filter((item) => {
    if (usageMode.value === 'tokens') return item.tokens > 0
    return item.cost > 0
  }).length
  const avgTokensPerMessage = totalMessages > 0 ? totals.totalTokens / totalMessages : 0
  const errorRate = totalMessages > 0 ? (totalErrors / totalMessages) * 100 : 0
  const cacheReadRatio = totals.input > 0 ? (totals.cacheRead / totals.input) * 100 : 0

  return [
    { key: 'messages', label: t('pages.dashboard.kpis.messages.label'), value: formatCompactNumber(totalMessages), hint: totalMessages > 0 ? t('pages.dashboard.kpis.messages.hint', { days: rows.length }) : t('pages.dashboard.kpis.messages.emptyHint'), changeUp: true },
    { key: 'tool-calls', label: t('pages.dashboard.kpis.toolCalls.label'), value: formatCompactNumber(totalToolCalls), hint: totalToolCalls > 0 ? t('pages.dashboard.kpis.toolCalls.hint', { tool: topTools.value[0]?.name || '-' }) : t('pages.dashboard.kpis.toolCalls.emptyHint'), changeUp: true },
    { key: 'error-rate', label: t('pages.dashboard.kpis.errorRate.label'), value: `${errorRate.toFixed(errorRate >= 1 ? 1 : 2)}%`, hint: t('pages.dashboard.kpis.errorRate.hint', { errors: formatCompactNumber(totalErrors), messages: formatCompactNumber(totalMessages) }), changeUp: false },
    { key: 'avg-token', label: t('pages.dashboard.kpis.avgTokens.label'), value: avgTokensPerMessage > 0 ? formatCompactNumber(avgTokensPerMessage) : '0', hint: t('pages.dashboard.kpis.avgTokens.hint'), changeUp: true },
    { key: 'cache-read-ratio', label: t('pages.dashboard.kpis.cacheReadRatio.label'), value: `${cacheReadRatio.toFixed(cacheReadRatio >= 10 ? 1 : 2)}%`, hint: t('pages.dashboard.kpis.cacheReadRatio.hint', { cacheRead: formatCompactNumber(totals.cacheRead), input: formatCompactNumber(totals.input) }), changeUp: true },
    { key: 'active-days', label: t('pages.dashboard.kpis.activeDays.label'), value: String(activeDays), hint: t('pages.dashboard.kpis.activeDays.hint', { days: rows.length }), changeUp: true },
  ]
})

const topModels = computed(() => {
  const list = sessionsUsageResult.value?.aggregates?.byModel || []
  const key = usageMode.value === 'tokens' ? 'totalTokens' : 'totalCost'
  return [...list].sort((a, b) => (b.totals[key] || 0) - (a.totals[key] || 0)).slice(0, 5)
})

const topProviders = computed(() => {
  const list = sessionsUsageResult.value?.aggregates?.byProvider || []
  const key = usageMode.value === 'tokens' ? 'totalTokens' : 'totalCost'
  return [...list].sort((a, b) => (b.totals[key] || 0) - (a.totals[key] || 0)).slice(0, 5)
})

const topTools = computed(() => {
  const list = sessionsUsageResult.value?.aggregates?.tools?.tools || []
  return [...list].sort((a, b) => b.count - a.count).slice(0, 6)
})

const topModelMax = computed(() =>
  Math.max(...topModels.value.map((item) => usageMetric(item.totals)), 0)
)
const topProviderMax = computed(() =>
  Math.max(...topProviders.value.map((item) => usageMetric(item.totals)), 0)
)
const topToolMax = computed(() =>
  Math.max(...topTools.value.map((item) => item.count || 0), 0)
)

onMounted(async () => {
  await nodesStore.startPolling()
  applyRangePreset('7d', false)
  if (isHermes.value) {
    if (!hermesConnStore.hermesConnected) {
      await hermesConnStore.connect()
    }
  } else {
    retryAfterFirstConnect = wsStore.state !== 'connected'
    cleanupStateChange = wsStore.subscribe('stateChange', () => {
      maybeRetryAfterConnect()
    })
  }
  await refreshDashboard()
  if (!isHermes.value) {
    maybeRetryAfterConnect()
  }
})

onUnmounted(() => {
  nodesStore.stopPolling()
  cleanupStateChange?.()
  cleanupStateChange = null
})

function maybeRetryAfterConnect() {
  if (!retryAfterFirstConnect) return
  if (wsStore.state !== 'connected') return
  if (refreshing.value) return
  retryAfterFirstConnect = false
  void refreshDashboard()
}

async function refreshDashboard() {
  if (refreshing.value) return
  refreshing.value = true
  usageError.value = null

  try {
    if (isHermes.value) {
      if (!hermesConnStore.hermesConnected) {
        await hermesConnStore.connect()
      }
      const hermesApi = hermesConnStore.getClient()
      if (!hermesApi) throw new Error('Hermes not connected')

      const [sessionsRes, cronsRes, skillsRes, usageRes] = await Promise.allSettled([
        hermesApi.listSessions(),
        hermesApi.listCronJobs(),
        hermesApi.listSkills(),
        hermesApi.getUsageAnalytics(7),
      ])

      const sessionList = sessionsRes.status === 'fulfilled' ? (sessionsRes.value as any[]) : []
      const cronList = cronsRes.status === 'fulfilled' ? (cronsRes.value as any[]) : []
      const skillList = skillsRes.status === 'fulfilled' ? (skillsRes.value as any[]) : []

      stats.value = {
        sessionCount: sessionList.length,
        cronCount: cronList.filter((job: any) => job.enabled).length,
        modelCount: 1,
        installedSkills: skillList.length,
      }

      if (usageRes.status === 'fulfilled') {
        const usage = usageRes.value as any
        sessionsUsageResult.value = {
          updatedAt: Date.now(),
          startDate: usageStartDate.value || '',
          endDate: usageEndDate.value || '',
          sessions: [],
          totals: {
            input: usage.total_input_tokens || 0,
            output: usage.total_output_tokens || 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: (usage.total_input_tokens || 0) + (usage.total_output_tokens || 0),
            totalCost: usage.total_cost_usd || 0,
            inputCost: 0,
            outputCost: 0,
            cacheReadCost: 0,
            cacheWriteCost: 0,
            missingCostEntries: 0,
          },
          aggregates: {
            messages: { total: 0, user: 0, assistant: 0, toolCalls: 0, toolResults: 0, errors: 0 },
            tools: { totalCalls: 0, uniqueTools: 0, tools: [] },
            byModel: [],
            byProvider: [],
            byAgent: [],
            byChannel: [],
            daily: [],
          },
        } as SessionsUsageResult
      } else {
        sessionsUsageResult.value = null
      }
    } else {
      // Multi-node aggregation: query all connected nodes, skip the main gateway.
      const connectedNodes = nodesStore.nodes.filter((n: any) => n.connected)
      console.log('[Dashboard] connectedNodes:', connectedNodes.length, 'total nodes:', nodesStore.nodes.length, 'nodes:', JSON.stringify(nodesStore.nodes.map((n: any) => ({ id: n.id, name: n.name, connected: n.connected, status: n.status }))));

      if (connectedNodes.length === 0) {
        // No connected nodes — reset to zeros
        stats.value = { sessionCount: 0, cronCount: 0, modelCount: 0, installedSkills: 0 }
        sessionsUsageResult.value = null
        usageCostSummary.value = null
        nodeUsageTotals.value = new Map()
      } else {
        // Fetch data from each connected node in parallel
        const nodeResults = await Promise.allSettled(
          connectedNodes.map(async (node: any) => {
            const [usageRes, costRes, sessionsRes, cronRes, skillsRes, configRes, modelsRes] = await Promise.allSettled([
              internalApi.dispatch(node.id, 'sessions.usage', {
                startDate: usageStartDate.value,
                endDate: usageEndDate.value,
                limit: 10000,
              }),
              internalApi.dispatch(node.id, 'usage.cost', {}),
              internalApi.dispatch(node.id, 'sessions.list', {}),
              internalApi.dispatch(node.id, 'cron.list', {}),
              internalApi.dispatch(node.id, 'skills.status', {}),
              internalApi.dispatch(node.id, 'config.get', {}),
              internalApi.dispatch(node.id, 'models.list', {}),
            ])

            return {
              nodeId: node.id,
              usage: usageRes.status === 'fulfilled' ? usageRes.value : null,
              cost: costRes.status === 'fulfilled' ? costRes.value : null,
              sessions: sessionsRes.status === 'fulfilled' ? sessionsRes.value : null,
              cron: cronRes.status === 'fulfilled' ? cronRes.value : null,
              skills: skillsRes.status === 'fulfilled' ? skillsRes.value : null,
              config: configRes.status === 'fulfilled' ? configRes.value : null,
              models: modelsRes.status === 'fulfilled' ? modelsRes.value : null,
            }
          })
        )

        // Aggregate stats
        let totalSessions = 0
        let totalCrons = 0
        let totalSkills = 0
        const allModelRefs = new Set<string>()
        const usageResults: SessionsUsageResult[] = []
        const perNodeTokens = new Map<string, number>()

        for (const result of nodeResults) {
          if (result.status !== 'fulfilled') continue
          const nodeData = result.value

          // Usage from sessions.usage: normalize for detailed breakdown (messages, tools, byModel, etc.)
          if (nodeData.usage?.data) {
            try {
              const normalized = normalizeSessionsUsageResult(nodeData.usage.data)
              usageResults.push(normalized)
            } catch {
              // Skip this node's usage data if normalization fails
            }
          }

          // Usage from usage.cost: full aggregate without pagination limits
          // This gives us the complete token count for the date range
          if (nodeData.cost?.data?.daily) {
            const costDaily = nodeData.cost.data.daily
            let nodeTotalTokens = 0
            for (const day of costDaily) {
              nodeTotalTokens += day.totalTokens || 0
            }
            perNodeTokens.set(nodeData.nodeId, nodeTotalTokens)
          }

          // Sessions count: sessions.list returns { sessions: [...], count: N }
          const sessionsPayload = nodeData.sessions
          let sessionsCount = 0
          if (sessionsPayload) {
            const sessionList = extractList(sessionsPayload, ['sessions', 'items', 'list', 'data'])
            sessionsCount = sessionList.length
          }
          totalSessions += sessionsCount

          // Cron count (enabled only)
          const cronList = extractList(nodeData.cron, ['cron', 'items', 'jobs', 'list', 'data'])
          totalCrons += cronList.filter((job: any) => job.enabled).length

          // Skills: skills.status returns { skills: [...] }, filter by source !== 'openclaw-bundled'
          const skillsPayload = nodeData.skills
          let installedCount = 0
          if (skillsPayload) {
            console.log('[Dashboard] node', nodeData.nodeId, 'skills payload keys:', Object.keys(skillsPayload));
            const skillsList = extractList(skillsPayload, ['skills', 'items', 'list', 'data'])
            console.log('[Dashboard] node', nodeData.nodeId, 'skillsList length:', skillsList.length, 'first item source:', (skillsList[0] as any)?.source);
            installedCount = skillsList.filter((s: any) => s.source !== 'openclaw-bundled').length
            console.log('[Dashboard] node', nodeData.nodeId, 'installedCount:', installedCount);
          }
          totalSkills += installedCount

          // Model refs: union across nodes
          if (nodeData.config?.data) {
            collectConfiguredModelRefs(nodeData.config.data, allModelRefs)
          }
          if (nodeData.models?.data) {
            const modelList = extractModelList(nodeData.models.data)
            for (const m of modelList) {
              if (m.id) allModelRefs.add(m.id)
            }
          }
        }

        // Merge usage results from all nodes
        let mergedUsage = mergeUsageResults(usageResults)

        // Augment with usage.cost data for complete token totals
        // usage.cost has the full historical aggregate without session scan limits
        // BUT usage.cost only has tokens/cost — no messages/toolCalls/errors
        // So we merge: use cost for tokens, keep sessions.usage for everything else
        const costTokensByDate: Map<string, { tokens: number; cost: number }> = new Map()
        for (const result of nodeResults) {
          if (result.status !== 'fulfilled') continue
          const costData = result.value.cost?.data
          if (costData?.daily) {
            for (const day of costData.daily) {
              const existing = costTokensByDate.get(day.date) || { tokens: 0, cost: 0 }
              existing.tokens += day.totalTokens || 0
              existing.cost += day.totalCost || 0
              costTokensByDate.set(day.date, existing)
            }
          }
        }

        // Patch the merged usage: override tokens from cost data, keep messages/toolCalls from sessions.usage
        if (costTokensByDate.size > 0 && mergedUsage) {
          const patchedDaily: SessionsUsageResult['aggregates']['daily'] = []

          // First, include all dates from sessions.usage (preserve messages/toolCalls/errors)
          const existingByDate = new Map<string, SessionsUsageResult['aggregates']['daily'][number]>()
          for (const day of (mergedUsage.aggregates.daily || [])) {
            existingByDate.set(day.date, { ...day })
          }

          // Build merged daily array: all dates from either source
          const allDates = new Set([...existingByDate.keys(), ...costTokensByDate.keys()])
          for (const date of allDates) {
            const existing = existingByDate.get(date)
            const cost = costTokensByDate.get(date)
            patchedDaily.push({
              date,
              tokens: cost?.tokens ?? existing?.tokens ?? 0,
              cost: cost?.cost ?? existing?.cost ?? 0,
              messages: existing?.messages ?? 0,
              toolCalls: existing?.toolCalls ?? 0,
              errors: existing?.errors ?? 0,
            })
          }

          patchedDaily.sort((a, b) => a.date.localeCompare(b.date))
          mergedUsage.aggregates.daily = patchedDaily

          // Update totals: tokens from cost, messages/toolCalls from sessions.usage
          let grandTokens = 0
          for (const d of patchedDaily) grandTokens += d.tokens
          mergedUsage.totals.totalTokens = grandTokens

          // Adjust input/output proportionally based on sessions.usage ratios
          const sessTotals = usageResults.reduce((acc, u) => ({
            input: acc.input + (u.totals.input || 0),
            output: acc.output + (u.totals.output || 0),
            cacheRead: acc.cacheRead + (u.totals.cacheRead || 0),
            cacheWrite: acc.cacheWrite + (u.totals.cacheWrite || 0),
          }), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
          const sessSum = sessTotals.input + sessTotals.output + sessTotals.cacheRead + sessTotals.cacheWrite
          if (sessSum > 0) {
            mergedUsage.totals.input = Math.round(grandTokens * sessTotals.input / sessSum)
            mergedUsage.totals.output = Math.round(grandTokens * sessTotals.output / sessSum)
            mergedUsage.totals.cacheRead = Math.round(grandTokens * sessTotals.cacheRead / sessSum)
            mergedUsage.totals.cacheWrite = Math.round(grandTokens * sessTotals.cacheWrite / sessSum)
          }
        }

        stats.value = {
          sessionCount: totalSessions,
          cronCount: totalCrons,
          modelCount: allModelRefs.size || 0,
          installedSkills: totalSkills,
        }
        console.log('[Dashboard] stats.value:', JSON.stringify(stats.value));

        if (mergedUsage) {
          sessionsUsageResult.value = mergedUsage
        } else {
          sessionsUsageResult.value = null
          if (usageResults.length === 0) {
            usageError.value = 'No usage data available from connected nodes'
          }
        }
        usageCostSummary.value = null
        nodeUsageTotals.value = perNodeTokens
      }
    }

    lastUpdatedAt.value = Date.now()
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function applyRangePreset(preset: Exclude<RangePreset, 'custom'>, refresh = true) {
  rangePreset.value = preset
  const today = new Date()
  const end = formatYmd(today)
  if (preset === 'today') {
    usageStartDate.value = end
    usageEndDate.value = end
  } else if (preset === '7d') {
    usageStartDate.value = formatYmd(addDays(today, -6))
    usageEndDate.value = end
  } else {
    usageStartDate.value = formatYmd(addDays(today, -29))
    usageEndDate.value = end
  }
  if (refresh) {
    void refreshDashboard()
  }
}

function addDays(base: Date, offset: number): Date {
  const next = new Date(base)
  next.setDate(next.getDate() + offset)
  return next
}

function formatYmd(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

function extractList(payload: unknown, keys: string[]): unknown[] {
  if (Array.isArray(payload)) return payload
  const row = toRecord(payload)
  if (!row) return []
  for (const key of keys) {
    const candidate = row[key]
    if (Array.isArray(candidate)) return candidate
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      // Check nested object with the same keys
      const inner = toRecord(candidate)
      if (inner) {
        if (Array.isArray(inner.items)) return inner.items
        // Also try the original keys on the nested object
        for (const k of keys) {
          const nested = inner[k]
          if (Array.isArray(nested)) return nested
        }
      }
    }
  }
  return []
}

function extractModelList(raw: unknown): ModelInfo[] {
  if (Array.isArray(raw)) return raw as ModelInfo[]
  const row = toRecord(raw)
  if (!row) return []
  if (Array.isArray(row.models)) return row.models as ModelInfo[]
  return []
}

function splitModelRef(value: string): { providerId: string; modelId: string } | null {
  const modelRef = value.trim()
  const slashIndex = modelRef.indexOf('/')
  if (slashIndex <= 0 || slashIndex >= modelRef.length - 1) return null
  const providerId = modelRef.slice(0, slashIndex).trim()
  const modelId = modelRef.slice(slashIndex + 1).trim()
  if (!providerId || !modelId) return null
  return { providerId, modelId }
}

function collectConfiguredModelRefs(input: unknown, refs: Set<string>) {
  if (!input) return
  if (typeof input === 'string') {
    const parsed = splitModelRef(input)
    if (parsed) refs.add(`${parsed.providerId}/${parsed.modelId}`)
    return
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      collectConfiguredModelRefs(item, refs)
    }
    return
  }
  const row = toRecord(input)
  if (!row) return
  for (const candidate of [row.id, row.model, row.ref, row.primary]) {
    if (typeof candidate === 'string') {
      const parsed = splitModelRef(candidate)
      if (parsed) refs.add(`${parsed.providerId}/${parsed.modelId}`)
    }
  }
  for (const [key, value] of Object.entries(row)) {
    const keyParsed = splitModelRef(key)
    if (keyParsed) refs.add(`${keyParsed.providerId}/${keyParsed.modelId}`)
    if (typeof value === 'string') {
      const valueParsed = splitModelRef(value)
      if (valueParsed) refs.add(`${valueParsed.providerId}/${valueParsed.modelId}`)
    }
  }
}

function collectProviderModelIds(provider: unknown, modelIds: Set<string>) {
  const row = toRecord(provider)
  if (!row) return
  const extract = (value: unknown) => {
    if (!value) return
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && item.trim()) {
          modelIds.add(item.trim())
          continue
        }
        const itemRow = toRecord(item)
        if (!itemRow) continue
        const id =
          (typeof itemRow.id === 'string' && itemRow.id.trim()) ||
          (typeof itemRow.name === 'string' && itemRow.name.trim()) ||
          ''
        if (id) modelIds.add(id)
      }
      return
    }
    const mapRow = toRecord(value)
    if (!mapRow) return
    for (const [key, item] of Object.entries(mapRow)) {
      const normalizedKey = key.trim()
      if (!normalizedKey) continue
      if (typeof item === 'string' && item.trim()) {
        modelIds.add(item.trim())
        continue
      }
      const itemRow = toRecord(item)
      if (itemRow) {
        const id =
          (typeof itemRow.id === 'string' && itemRow.id.trim()) ||
          (typeof itemRow.name === 'string' && itemRow.name.trim()) ||
          normalizedKey
        if (id) modelIds.add(id)
      } else {
        modelIds.add(normalizedKey)
      }
    }
  }
  extract(row.models)
  extract(row.modelIds)
  extract(row.availableModels)
  extract(row.whitelist)
}

function resolveConfiguredModelCount(config: OpenClawConfig | null, fallbackModels: ModelInfo[]): number {
  const refs = new Set<string>()
  const defaultsRaw = toRecord(config?.agents?.defaults)
  const defaultsModelRaw = toRecord(defaultsRaw?.model)
  collectConfiguredModelRefs(config?.models?.primary, refs)
  collectConfiguredModelRefs(config?.models?.fallback, refs)
  collectConfiguredModelRefs(defaultsRaw?.models, refs)
  collectConfiguredModelRefs(defaultsModelRaw?.primary, refs)
  collectConfiguredModelRefs(defaultsModelRaw?.fallback, refs)
  collectConfiguredModelRefs(defaultsModelRaw?.fallbacks, refs)
  if (refs.size > 0) return refs.size

  const providerModelIds = new Set<string>()
  const providers = toRecord(config?.models?.providers)
  if (providers) {
    for (const provider of Object.values(providers)) {
      collectProviderModelIds(provider, providerModelIds)
    }
  }
  if (providerModelIds.size > 0) return providerModelIds.size

  const fallbackIds = new Set(
    fallbackModels
      .filter((model) => model.available !== false)
      .map((model) => model.id)
      .filter((id) => !!id)
  )
  return fallbackIds.size
}

function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat(locale.value, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

function formatUsd(value: number): string {
  return new Intl.NumberFormat(locale.value, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
    maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
  }).format(value)
}

function formatUsageValue(value: number): string {
  return usageMode.value === 'tokens' ? formatCompactNumber(value) : formatUsd(value)
}

function usageMetric(totals: SessionsUsageTotals): number {
  return usageMode.value === 'tokens' ? totals.totalTokens : totals.totalCost
}

// ---- Adapter computed properties for sub-components ----

const gatewayTotal = computed(() => nodesStore.nodes.length)
const gatewayConnected = computed(() => nodesStore.nodes.filter((n: any) => n.connected).length)
const gatewayDisconnected = computed(() => gatewayTotal.value - gatewayConnected.value)

function extractHostFromUrl(url: string): string {
  try { return new URL(url).hostname } catch { return url || '-' }
}
function formatNodeUptime(since: number | null): string {
  if (!since) return '-'
  const s = Math.floor((Date.now() - since) / 1000)
  if (s <= 0) return '-'
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d}d ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
  return `${h}h ${String(m).padStart(2, '0')}m`
}

const adapterInstances = computed<InstanceInfo[]>(() =>
  nodesStore.nodes.map((n) => ({
    nodeName: n.name,
    ipAddress: extractHostFromUrl(n.ws_url),
    uptime: formatNodeUptime(n.connectedSince || n.connectingSince),
    sessions: n.sessionCount,
    tasks: n.taskCount,
    models: n.agentCount,
    skills: n.pluginCount,
    tokens: formatCompactNumber(nodeUsageTotals.value.get(n.id) ?? 0),
    connected: n.connected,
  }))
)

const adapterMetrics = computed<MetricCard[]>(() => [
  { id: 'sessions', labelKey: 'pages.dashboard.stats.sessions', value: String(stats.value.sessionCount), change: '', changeUp: true, colorClass: 'green', icon: ChatbubblesOutline },
  { id: 'cron', labelKey: 'pages.dashboard.stats.cronJobs', value: String(stats.value.cronCount), change: '', changeUp: true, colorClass: 'green', icon: CalendarOutline },
  { id: 'models', labelKey: 'pages.dashboard.stats.models', value: String(stats.value.modelCount), change: '', changeUp: true, colorClass: 'blue', icon: SparklesOutline },
  { id: 'skills', labelKey: 'pages.dashboard.stats.skills', value: String(stats.value.installedSkills), change: '', changeUp: true, colorClass: 'blue', icon: ExtensionPuzzleOutline },
  { id: 'tokens', labelKey: 'pages.dashboard.stats.totalTokens', value: tokenTotalDisplay.value, change: '', changeUp: true, colorClass: 'green', icon: FlashOutline },
  { id: 'gateway', labelKey: 'pages.dashboard.gatewayStats.title', value: `${gatewayConnected.value}/${gatewayTotal.value}`, change: '', changeUp: true, colorClass: 'green', icon: FlashOutline },
])

const adapterUsageKpis = computed<MetricCard[]>(() =>
  usageKpis.value.map((kpi) => ({
    id: kpi.key,
    labelKey: '',
    label: kpi.label,
    value: kpi.value,
    change: kpi.hint,
    changeUp: kpi.changeUp,
    colorClass: (kpi.key === 'error-rate' ? 'red' : 'blue') as MetricCard['colorClass'],
    icon: FlashOutline,
  }))
)

const adapterTopModels = computed<RankingItem[]>(() =>
  topModels.value.map((item) => ({
    name: item.provider ? `${item.provider}/${item.model || '-'}` : item.model || '-',
    value: usageMetric(item.totals),
    displayValue: usageMode.value === 'tokens'
      ? formatCompactNumber(item.totals.totalTokens)
      : formatUsd(item.totals.totalCost),
  }))
)

const adapterTopProviders = computed<RankingItem[]>(() =>
  topProviders.value.map((item) => ({
    name: item.provider || '-',
    value: usageMetric(item.totals),
    displayValue: usageMode.value === 'tokens'
      ? formatCompactNumber(item.totals.totalTokens)
      : formatUsd(item.totals.totalCost),
  }))
)

const adapterTopTools = computed<RankingItem[]>(() =>
  topTools.value.map((item) => ({
    name: item.name,
    value: item.count || 0,
    displayValue: String(item.count || 0),
  }))
)
</script>

<template>
  <NSpin :show="loading">
    <div class="dashboard-page">
      <DashboardTopBar
        :range-preset="rangePreset"
        :loading="refreshing"
        @update:range-preset="(v) => applyRangePreset(v as Exclude<RangePreset, 'custom'>)"
        @refresh="refreshDashboard"
      />

      <NAlert v-if="usageError" type="warning" :bordered="false">
        {{ t('pages.dashboard.usage.error', { error: usageError }) }}
      </NAlert>

      <div class="top-section">
        <GatewayStatsPanel
          :total-gateways="gatewayTotal"
          :connected-count="gatewayConnected"
          :disconnected-count="gatewayDisconnected"
        />
        <InstanceListPanel :instances="adapterInstances" />
      </div>

      <MetricCardRow :metrics="adapterMetrics" />

      <div class="chart-section">
        <div class="panel chart-panel">
          <div class="chart-header">
            <div>
              <div class="chart-title">{{ t('pages.dashboard.cards.trend') }}</div>
              <div class="chart-subtitle">{{ usageMode === 'tokens' ? tokenTotalDisplay : costTotalDisplay }}</div>
            </div>
            <div class="chart-mode-toggle">
              <button
                :class="{ active: usageMode === 'tokens' }"
                @click="usageMode = 'tokens'"
              >{{ t('pages.dashboard.usageMode.tokens') }}</button>
              <button
                :class="{ active: usageMode === 'cost' }"
                @click="usageMode = 'cost'"
              >Cost</button>
            </div>
          </div>
          <TokenTrendChart
            :series="trendSeries"
            :format-value="formatUsageValue"
          />
        </div>

        <div class="panel chart-panel">
          <div class="chart-header">
            <div class="chart-title">{{ t('pages.dashboard.cards.structure') }}</div>
          </div>
          <UsageStructurePanel
            :segments="usageSegments"
            :segment-total="segmentTotal"
            :total-display="usageMode === 'tokens' ? tokenTotalDisplay : costTotalDisplay"
            :format-value="formatUsageValue"
            :missing-cost-entries="usageTotals.missingCostEntries"
          />
        </div>
      </div>

      <MetricCardRow :metrics="adapterUsageKpis" />

      <div class="bottom-rankings">
        <RankingsPanel
          :title="t('pages.dashboard.top.models')"
          :items="adapterTopModels"
          :max-value="topModelMax"
          bar-class="model"
        />
        <RankingsPanel
          :title="t('pages.dashboard.top.tools')"
          :items="adapterTopTools"
          :max-value="topToolMax"
          bar-class="tool"
        />
        <RankingsPanel
          :title="t('pages.dashboard.top.providers')"
          :items="adapterTopProviders"
          :max-value="topProviderMax"
          bar-class="provider"
        />
      </div>
    </div>
  </NSpin>
</template>

<style scoped>
.dashboard-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.top-section {
  display: grid;
  grid-template-columns: 380px 1fr;
  gap: 16px;
}

.chart-section {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 16px;
}

.chart-panel {
  background: var(--panel-bg);
  border: 1px solid var(--panel-border);
  border-radius: 8px;
  padding: 16px;
  position: relative;
  overflow: hidden;
  transition: all 0.2s;
}
.chart-panel:hover {
  border-color: var(--panel-hover-border);
}
.chart-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--panel-top-glow), transparent);
}

.chart-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.chart-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
}
.chart-subtitle {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.chart-mode-toggle {
  display: flex;
  gap: 2px;
  background: var(--bg-secondary);
  border-radius: 6px;
  padding: 2px;
  border: 1px solid var(--panel-border);
}
.chart-mode-toggle button {
  padding: 3px 10px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}
.chart-mode-toggle button.active {
  background: var(--accent-green);
  color: #fff;
}

.bottom-rankings {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

@media (max-width: 1200px) {
  .top-section {
    grid-template-columns: 1fr;
  }
  .chart-section {
    grid-template-columns: 1fr;
  }
  .bottom-rankings {
    grid-template-columns: 1fr;
  }
}
</style>
