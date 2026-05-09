import type {
  SessionsUsageResult,
  SessionsUsageTotals,
  SessionsUsageDailyItem,
  SessionsUsageModelItem,
} from './types'

// ---- Lightweight value extractors (mirrors RPCClient helpers exactly) ----

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return {}
}

function asStr(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return fallback
}

function asNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function asList(value: unknown, keys: string[]): unknown[] {
  if (Array.isArray(value)) return value as unknown[]
  if (!value || typeof value !== 'object') return []

  const record = value as Record<string, unknown>
  for (const key of keys) {
    const candidate = record[key]
    if (Array.isArray(candidate)) return candidate as unknown[]
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      const entries = Object.entries(candidate as Record<string, unknown>)
      if (
        entries.length > 0 &&
        entries.every(([, item]) => item && typeof item === 'object' && !Array.isArray(item))
      ) {
        return entries.map(([id, item]) =>
          ({ id, ...(item as Record<string, unknown>) } as unknown)
        )
      }
    }
  }

  const entries = Object.entries(record)
  if (
    entries.length > 0 &&
    entries.every(([, item]) => item && typeof item === 'object' && !Array.isArray(item))
  ) {
    return entries.map(([id, item]) =>
      ({ id, ...(item as Record<string, unknown>) } as unknown)
    )
  }

  return []
}

// ---- Totals normalization (identical logic to RPCClient.normalizeUsageTotals) ----

function normalizeTotals(value: unknown): SessionsUsageTotals {
  const row = asRecord(value)
  return {
    input: asNum(row.input),
    output: asNum(row.output),
    cacheRead: asNum(row.cacheRead),
    cacheWrite: asNum(row.cacheWrite),
    totalTokens: asNum(row.totalTokens || row.tokens || row.total),
    totalCost: asNum(row.totalCost || row.cost),
    inputCost: asNum(row.inputCost),
    outputCost: asNum(row.outputCost),
    cacheReadCost: asNum(row.cacheReadCost),
    cacheWriteCost: asNum(row.cacheWriteCost),
    missingCostEntries: asNum(row.missingCostEntries),
  }
}

function zeroTotals(): SessionsUsageTotals {
  return {
    input: 0, output: 0, cacheRead: 0, cacheWrite: 0,
    totalTokens: 0, totalCost: 0,
    inputCost: 0, outputCost: 0, cacheReadCost: 0, cacheWriteCost: 0,
    missingCostEntries: 0,
  }
}

function addTotals(dst: SessionsUsageTotals, src: SessionsUsageTotals): void {
  dst.input += src.input
  dst.output += src.output
  dst.cacheRead += src.cacheRead
  dst.cacheWrite += src.cacheWrite
  dst.totalTokens += src.totalTokens
  dst.totalCost += src.totalCost
  dst.inputCost += src.inputCost
  dst.outputCost += src.outputCost
  dst.cacheReadCost += src.cacheReadCost
  dst.cacheWriteCost += src.cacheWriteCost
  dst.missingCostEntries += src.missingCostEntries
}

// ---- Daily / Model normalization ----

function normalizeDailyItem(item: unknown): SessionsUsageDailyItem {
  const day = asRecord(item)
  return {
    date: asStr(day.date),
    tokens: asNum(day.tokens),
    cost: asNum(day.cost),
    messages: asNum(day.messages),
    toolCalls: asNum(day.toolCalls),
    errors: asNum(day.errors),
  }
}

function normalizeModelItem(item: unknown): SessionsUsageModelItem {
  const entry = asRecord(item)
  return {
    provider: asStr(entry.provider) || undefined,
    model: asStr(entry.model) || undefined,
    count: asNum(entry.count),
    totals: normalizeTotals(entry.totals),
  }
}

// ---- Main normalization (identical logic to RPCClient.normalizeSessionsUsageResult) ----

/**
 * Normalize a raw sessions.usage RPC payload into a SessionsUsageResult.
 * Mirrors RPCClient.normalizeSessionsUsageResult exactly.
 */
export function normalizeSessionsUsageResult(payload: unknown): SessionsUsageResult {
  const row = asRecord(payload)

  const sessions = asList(payload, ['sessions', 'items', 'list', 'data'])
    .map((item) => {
      const s = asRecord(item)
      return {
        key: asStr(s.key || s.sessionKey || s.id),
        label: asStr(s.label) || undefined,
        sessionId: asStr(s.sessionId || s.id) || undefined,
        updatedAt: asNum(s.updatedAt) || undefined,
        agentId: asStr(s.agentId || s.agent) || undefined,
        channel: asStr(s.channel) || undefined,
        chatType: asStr(s.chatType) || undefined,
        modelProvider: asStr(s.modelProvider || s.providerOverride || s.provider) || undefined,
        model: asStr(s.model || s.modelOverride) || undefined,
        usage: null,
      }
    })
    .filter((s) => !!s.key) as SessionsUsageResult['sessions']

  const aggregatesRow = asRecord(row.aggregates)

  const daily = asList(
    row.aggregates ? aggregatesRow.daily : row.daily,
    ['daily', 'items', 'list', 'data']
  )
    .map(normalizeDailyItem)
    .filter((d) => !!d.date)

  const byModel = asList(aggregatesRow.byModel, ['byModel', 'items', 'list', 'data'])
    .map(normalizeModelItem)
    .filter((m) => m.count > 0 || m.totals.totalTokens > 0 || m.totals.totalCost > 0)

  const byProvider = asList(aggregatesRow.byProvider, ['byProvider', 'items', 'list', 'data'])
    .map(normalizeModelItem)
    .filter((m) => m.count > 0 || m.totals.totalTokens > 0 || m.totals.totalCost > 0)

  const byAgent = asList(aggregatesRow.byAgent, ['byAgent', 'items', 'list', 'data'])
    .map((item) => {
      const entry = asRecord(item)
      return {
        agentId: asStr(entry.agentId || entry.agent),
        totals: normalizeTotals(entry.totals),
      }
    })
    .filter((a) => !!a.agentId) as SessionsUsageResult['aggregates']['byAgent']

  const byChannel = asList(aggregatesRow.byChannel, ['byChannel', 'items', 'list', 'data'])
    .map((item) => {
      const entry = asRecord(item)
      return {
        channel: asStr(entry.channel),
        totals: normalizeTotals(entry.totals),
      }
    })
    .filter((c) => !!c.channel) as SessionsUsageResult['aggregates']['byChannel']

  const messagesRow = asRecord(aggregatesRow.messages)
  const toolsRow = asRecord(aggregatesRow.tools)
  const toolItems = Array.isArray(toolsRow.tools)
    ? (toolsRow.tools as unknown[]).map((tool) => {
        const t = asRecord(tool)
        return {
          name: asStr(t.name || t.tool || t.id, 'unknown'),
          count: asNum(t.count || t.calls),
        }
      })
    : []

  return {
    updatedAt: asNum(row.updatedAt, Date.now()),
    startDate: asStr(row.startDate),
    endDate: asStr(row.endDate),
    sessions,
    totals: normalizeTotals(row.totals),
    aggregates: {
      messages: {
        total: asNum(messagesRow.total),
        user: asNum(messagesRow.user),
        assistant: asNum(messagesRow.assistant),
        toolCalls: asNum(messagesRow.toolCalls),
        toolResults: asNum(messagesRow.toolResults),
        errors: asNum(messagesRow.errors),
      },
      tools: {
        totalCalls: asNum(toolsRow.totalCalls || toolsRow.calls),
        uniqueTools: asNum(toolsRow.uniqueTools || toolsRow.unique),
        tools: toolItems,
      },
      byModel,
      byProvider,
      byAgent,
      byChannel,
      daily,
    },
  }
}

// ---- mergeUsageResults: multi-node aggregation ----

/**
 * Merge multiple SessionsUsageResult objects into a single aggregated result.
 *
 * Merge strategy:
 * - totals: all numeric fields summed
 * - aggregates.daily: merged by date key, same-date values summed
 * - aggregates.byModel / byProvider: merged by (provider, model) key, totals summed
 * - aggregates.byAgent / byChannel: merged by agentId / channel key, totals summed
 * - aggregates.tools: merged by tool name, counts summed
 * - aggregates.messages: all counters summed
 * - sessions: concatenated
 */
export function mergeUsageResults(results: SessionsUsageResult[]): SessionsUsageResult | null {
  const valid = results.filter(Boolean)
  if (valid.length === 0) return null

  const first = valid[0]!
  const merged: SessionsUsageResult = {
    updatedAt: Date.now(),
    startDate: first.startDate,
    endDate: first.endDate,
    sessions: [],
    totals: zeroTotals(),
    aggregates: {
      messages: { total: 0, user: 0, assistant: 0, toolCalls: 0, toolResults: 0, errors: 0 },
      tools: { totalCalls: 0, uniqueTools: 0, tools: [] },
      byModel: [],
      byProvider: [],
      byAgent: [],
      byChannel: [],
      daily: [],
    },
  }

  const dailyMap = new Map<string, SessionsUsageDailyItem>()
  const byModelMap = new Map<string, SessionsUsageModelItem>()
  const byProviderMap = new Map<string, SessionsUsageModelItem>()
  const byAgentMap = new Map<string, SessionsUsageResult['aggregates']['byAgent'][number]>()
  const byChannelMap = new Map<string, SessionsUsageResult['aggregates']['byChannel'][number]>()
  const toolsMap = new Map<string, number>()

  for (const r of valid) {
    addTotals(merged.totals, r.totals)

    const m = merged.aggregates.messages
    const rm = r.aggregates.messages
    m.total += rm.total
    m.user += rm.user
    m.assistant += rm.assistant
    m.toolCalls += rm.toolCalls
    m.toolResults += rm.toolResults
    m.errors += rm.errors

    merged.aggregates.tools.totalCalls += r.aggregates.tools.totalCalls
    merged.aggregates.tools.uniqueTools += r.aggregates.tools.uniqueTools
    for (const tool of r.aggregates.tools.tools) {
      toolsMap.set(tool.name, (toolsMap.get(tool.name) || 0) + tool.count)
    }

    for (const day of r.aggregates.daily) {
      const existing = dailyMap.get(day.date)
      if (existing) {
        existing.tokens += day.tokens
        existing.cost += day.cost
        existing.messages += day.messages
        existing.toolCalls += day.toolCalls
        existing.errors += day.errors
      } else {
        dailyMap.set(day.date, { ...day })
      }
    }

    for (const item of r.aggregates.byModel) {
      const key = `${item.provider || ''}|${item.model || ''}`
      const existing = byModelMap.get(key)
      if (existing) {
        existing.count += item.count
        addTotals(existing.totals, item.totals)
      } else {
        byModelMap.set(key, {
          provider: item.provider,
          model: item.model,
          count: item.count,
          totals: { ...item.totals },
        })
      }
    }

    for (const item of r.aggregates.byProvider) {
      const key = item.provider || ''
      const existing = byProviderMap.get(key)
      if (existing) {
        existing.count += item.count
        addTotals(existing.totals, item.totals)
      } else {
        byProviderMap.set(key, {
          provider: item.provider,
          model: item.model,
          count: item.count,
          totals: { ...item.totals },
        })
      }
    }

    for (const item of r.aggregates.byAgent) {
      const existing = byAgentMap.get(item.agentId)
      if (existing) {
        addTotals(existing.totals, item.totals)
      } else {
        byAgentMap.set(item.agentId, {
          agentId: item.agentId,
          totals: { ...item.totals },
        })
      }
    }

    for (const item of r.aggregates.byChannel) {
      const existing = byChannelMap.get(item.channel)
      if (existing) {
        addTotals(existing.totals, item.totals)
      } else {
        byChannelMap.set(item.channel, {
          channel: item.channel,
          totals: { ...item.totals },
        })
      }
    }

    merged.sessions.push(...r.sessions)
  }

  merged.aggregates.daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date))
  merged.aggregates.tools.tools = [...toolsMap.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
  merged.aggregates.byModel = [...byModelMap.values()]
  merged.aggregates.byProvider = [...byProviderMap.values()]
  merged.aggregates.byAgent = [...byAgentMap.values()]
  merged.aggregates.byChannel = [...byChannelMap.values()]

  return merged
}
