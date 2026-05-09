import { ref, onUnmounted } from 'vue'
import { defineStore } from 'pinia'
import { internalApi } from '@/api/internal-api'

export interface NodeMetrics {
  id: string
  name: string
  ws_url: string
  status: string
  connected: boolean
  lastSeen: number | null
  lastError: string | null
  connectingSince: number | null
  connectedSince: number | null
  reconnectAttempts: number
  tags: string[]
  sessionCount: number
  pluginCount: number
  channelCount: number
  agentCount: number
  taskCount: number
}

export const useNodesStore = defineStore('nodes', () => {
  const nodes = ref<NodeMetrics[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const pollTimer = ref<ReturnType<typeof setInterval> | null>(null)

  function mapNode(n: any): NodeMetrics {
    return {
      id: n.nodeId || n.id,
      name: n.name || n.id,
      ws_url: n.ws_url || '',
      status: n.status || 'offline',
      connected: n.connected ?? (n.status === 'connected'),
      lastSeen: n.lastSeen || null,
      lastError: n.lastError || null,
      connectingSince: n.connectingSince || null,
      connectedSince: n.connectedSince || null,
      reconnectAttempts: n.reconnectAttempts || 0,
      tags: Array.isArray(n.tags) ? n.tags : [],
      sessionCount: n.sessionCount || 0,
      pluginCount: n.pluginCount || 0,
      channelCount: n.channelCount || 0,
      agentCount: n.agentCount || 0,
      taskCount: n.taskCount || 0,
    }
  }

  async function fetchNodes() {
    error.value = null
    try {
      const res = await internalApi.listNodesMetrics()
      console.log('[nodesStore] fetchNodes result:', JSON.stringify(res).slice(0, 200))
      if (res.success) {
        nodes.value = (res.data || []).map(mapNode)
        console.log('[nodesStore] nodes set:', nodes.value.length)
      } else {
        error.value = res.error || 'Failed to fetch nodes'
        console.error('[nodesStore] !res.success:', res.error)
      }
    } catch (e: any) {
      error.value = e.message
      console.error('[nodesStore] fetchNodes error:', e.message)
    } finally {
      loading.value = false
    }
  }

  function startPolling(intervalMs = 5000) {
    stopPolling()
    const initial = fetchNodes()
    pollTimer.value = setInterval(() => {
      fetchNodes()
    }, intervalMs)
    return initial
  }

  function stopPolling() {
    if (pollTimer.value) {
      clearInterval(pollTimer.value)
      pollTimer.value = null
    }
  }

  onUnmounted(() => {
    stopPolling()
  })

  async function addNode(config: any) {
    const res = await internalApi.addNode(config)
    if (!res.success && res.error) throw new Error(res.error)
    await fetchNodes()
    return res
  }

  async function updateNode(id: string, updates: any) {
    const res = await internalApi.updateNode(id, updates)
    if (!res.success && res.error) throw new Error(res.error)
    await fetchNodes()
    return res
  }

  async function deleteNode(id: string) {
    const res = await internalApi.deleteNode(id)
    if (!res.success && res.error) throw new Error(res.error)
    await fetchNodes()
    return res
  }

  return {
    nodes,
    loading,
    error,
    fetchNodes,
    startPolling,
    stopPolling,
    addNode,
    updateNode,
    deleteNode,
  }
})
