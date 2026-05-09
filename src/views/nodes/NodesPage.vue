<script setup lang="ts">
import { onMounted, onUnmounted, ref, computed } from 'vue'
import {
  NCard, NGrid, NGridItem, NButton, NSpace, NTag, NText, NIcon,
  NSpin, NModal, NInput, NForm, NFormItem, useMessage, NButtonGroup,
  NAlert,
} from 'naive-ui'
import {
  RefreshOutline, AddOutline, TrashOutline, CreateOutline,
  PulseOutline, AlertCircleOutline, CheckmarkCircleOutline,
} from '@vicons/ionicons5'
import { useI18n } from 'vue-i18n'
import { useNodesStore } from '@/stores/nodes'
import { formatRelativeTime } from '@/utils/format'

const nodesStore = useNodesStore()
const message = useMessage()
const { t } = useI18n()

const showFormModal = ref(false)
const editingNode = ref<null | { id: string; name: string; ws_url: string; tags?: string[] }>(null)
const formData = ref<{ name: string; ws_url: string; auth_token: string; auth_password: string; tags: string[] }>({ name: '', ws_url: '', auth_token: '', auth_password: '', tags: [] })
const submitting = ref(false)

// Elapsed time tracking for connecting nodes
const elapsed = ref<Record<string, number>>({})
let elapsedTimer: ReturnType<typeof setInterval> | null = null

function updateElapsed() {
  const now = Date.now()
  const next: Record<string, number> = {}
  for (const node of nodesStore.nodes) {
    if (node.status === 'connecting' && node.connectingSince) {
      next[node.id] = Math.max(0, Math.floor((now - node.connectingSince) / 1000))
    }
  }
  elapsed.value = next
}

onMounted(() => {
  nodesStore.fetchNodes()
  nodesStore.startPolling(5000)
  elapsedTimer = setInterval(updateElapsed, 1000)
})

onUnmounted(() => {
  nodesStore.stopPolling()
  if (elapsedTimer) clearInterval(elapsedTimer)
})

function openAddForm() {
  editingNode.value = null
  formData.value = { name: '', ws_url: '', auth_token: '', auth_password: '', tags: [] }
  showFormModal.value = true
}

function openEditForm(node: { id: string; name: string; ws_url: string; tags?: string[] }) {
  editingNode.value = node
  formData.value = {
    name: node.name || '',
    ws_url: node.ws_url || '',
    auth_token: '',
    auth_password: '',
    tags: node.tags || [],
  }
  showFormModal.value = true
}

async function submitForm() {
  if (!formData.value.name.trim() || !formData.value.ws_url.trim()) {
    message.warning(t('pages.nodes.nameAndWsRequired'))
    return
  }
  submitting.value = true
  try {
    if (editingNode.value) {
      const updates: Record<string, unknown> = { ...formData.value }
      if (!updates.auth_token) delete updates.auth_token
      if (!updates.auth_password) delete updates.auth_password
      await nodesStore.updateNode(editingNode.value.id, updates)
      message.success(t('pages.nodes.nodeUpdated'))
    } else {
      const id = 'node-' + Date.now()
      await nodesStore.addNode({ id, ...formData.value })
      message.success(t('pages.nodes.nodeAdded'))
    }
    showFormModal.value = false
  } catch (e: unknown) {
    message.error((e as Error).message || t('pages.nodes.operationFailed'))
  } finally {
    submitting.value = false
  }
}

async function confirmDelete(node: { id: string }) {
  try {
    await nodesStore.deleteNode(node.id)
    message.success(t('pages.nodes.nodeDeleted'))
  } catch (e: unknown) {
    message.error((e as Error).message || t('pages.nodes.deleteFailed'))
  }
}

function statusType(status: string) {
  if (status === 'connected' || status === 'online') return 'success'
  if (status === 'connecting') return 'warning'
  return 'default'
}

function statusIcon(status: string) {
  if (status === 'connected' || status === 'online') return CheckmarkCircleOutline
  if (status === 'connecting') return PulseOutline
  return AlertCircleOutline
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    connected: 'pages.nodes.statusOnline',
    online: 'pages.nodes.statusOnline',
    connecting: 'pages.nodes.statusConnecting',
    disconnected: 'pages.nodes.statusDisconnected',
    error: 'pages.nodes.statusError',
    offline: 'pages.nodes.statusOffline',
  }
  return t(map[status] || status)
}

function formatElapsed(seconds: number) {
  if (!seconds || seconds < 0) return ''
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s}s`
}

function reconnectLabel(node: { reconnectAttempts: number }) {
  if (node.reconnectAttempts > 0) {
    return t('pages.nodes.reconnectAttempts', { count: node.reconnectAttempts })
  }
  return ''
}
</script>

<template>
  <NSpace vertical :size="16">
    <NCard :title="t('pages.nodes.title')" class="app-card">
      <template #header-extra>
        <NSpace :size="8">
          <NButton size="small" type="primary" @click="openAddForm">
            <template #icon><NIcon :component="AddOutline" /></template>
            {{ t('common.add') }}
          </NButton>
          <NButton size="small" @click="nodesStore.fetchNodes()">
            <template #icon><NIcon :component="RefreshOutline" /></template>
            {{ t('common.refresh') }}
          </NButton>
        </NSpace>
      </template>

      <NSpin :show="nodesStore.loading && nodesStore.nodes.length === 0">
        <!-- Store-level error -->
        <NAlert
          v-if="nodesStore.error"
          type="error"
          :title="nodesStore.error"
          closable
          style="margin-bottom: 16px;"
        />

        <NGrid v-if="nodesStore.nodes.length" cols="1 s:2 m:3" responsive="screen" :x-gap="16" :y-gap="16">
          <NGridItem v-for="node in nodesStore.nodes" :key="node.id">
            <NCard
              :bordered="true"
              hoverable
              :class="{
                'node-card--error': node.lastError,
              }"
              style="border-radius: var(--radius);"
            >
              <NSpace vertical :size="10">
                <!-- Header: name + status -->
                <NSpace justify="space-between" align="center">
                  <NSpace align="center" :size="8">
                    <NIcon
                      :component="statusIcon(node.status)"
                      :class="{
                        'pulse-anim': node.status === 'connecting',
                      }"
                      :style="{
                        color:
                          node.status === 'connected' || node.status === 'online'
                            ? 'var(--color-success, #18a058)'
                            : node.status === 'connecting'
                              ? 'var(--color-warning, #f0a020)'
                              : 'var(--color-error, #d03050)',
                      }"
                    />
                    <NText strong>{{ node.name }}</NText>
                    <NText depth="3" style="font-size: 12px;">
                      {{ node.ws_url }}
                    </NText>
                  </NSpace>
                  <NTag :type="statusType(node.status)" size="small" round :bordered="false">
                    {{ statusLabel(node.status) }}
                  </NTag>
                </NSpace>

                <!-- Connecting: elapsed time + reconnect attempts -->
                <div
                  v-if="node.status === 'connecting' && elapsed[node.id] !== undefined"
                  style="display: flex; align-items: center; gap: 8px; padding: 6px 12px; background: rgba(240, 160, 32, 0.08); border-radius: 6px;"
                >
                  <NSpin :size="14" />
                  <NText depth="3" style="font-size: 13px;">
                    {{ t('pages.nodes.connectingWaiting') }} {{ formatElapsed(elapsed[node.id] ?? 0) }}{{ reconnectLabel(node) }}
                  </NText>
                </div>

                <!-- Error display -->
                <NAlert
                  v-if="node.lastError"
                  type="error"
                  style="border-radius: var(--radius);"
                >
                  {{ node.lastError }}
                </NAlert>

                <!-- Tags -->
                <NSpace v-if="node.tags && node.tags.length" :size="4" style="flex-wrap: wrap;">
                  <NTag v-for="tag in node.tags.slice(0, 5)" :key="tag" size="tiny" round :bordered="false">
                    {{ tag }}
                  </NTag>
                </NSpace>

                <!-- Footer: lastSeen + actions -->
                <NSpace justify="space-between" align="center">
                  <NText depth="3" style="font-size: 12px;">
                    {{ node.lastSeen ? formatRelativeTime(node.lastSeen) : t('common.never') }}
                  </NText>
                  <NButtonGroup>
                    <NButton size="tiny" @click="openEditForm(node)" :title="t('common.edit')">
                      <template #icon><NIcon :component="CreateOutline" /></template>
                    </NButton>
                    <NButton size="tiny" type="error" @click="confirmDelete(node)" :title="t('common.delete')">
                      <template #icon><NIcon :component="TrashOutline" /></template>
                    </NButton>
                  </NButtonGroup>
                </NSpace>
              </NSpace>
            </NCard>
          </NGridItem>
        </NGrid>

        <div v-if="!nodesStore.loading && nodesStore.nodes.length === 0"
          style="text-align: center; padding: 60px 0; color: var(--text-secondary);">
          {{ t('pages.nodes.empty') }}
        </div>
      </NSpin>
    </NCard>

    <!-- Add/Edit Node Modal -->
    <NModal v-model:show="showFormModal" preset="card" :title="editingNode ? t('pages.nodes.editNode') : t('pages.nodes.addNode')"
      style="max-width: 480px;" :mask-closable="false">
      <NForm label-placement="top">
        <NFormItem :label="t('pages.nodes.name')" required>
          <NInput v-model:value="formData.name" :placeholder="t('pages.nodes.namePlaceholder')" />
        </NFormItem>
        <NFormItem :label="t('pages.nodes.wsUrl')" required>
          <NInput v-model:value="formData.ws_url" :placeholder="t('pages.nodes.wsUrlPlaceholder')" />
        </NFormItem>
        <NFormItem :label="t('pages.nodes.authToken')">
          <NInput v-model:value="formData.auth_token" :placeholder="t('pages.nodes.authTokenPlaceholder')" type="password" show-password-on="click" />
          <div v-if="editingNode" style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
            {{ t('pages.nodes.authTokenHint') }}
          </div>
        </NFormItem>
        <NFormItem :label="t('pages.nodes.authPassword')">
          <NInput v-model:value="formData.auth_password" :placeholder="t('pages.nodes.authPasswordPlaceholder')" type="password" show-password-on="click" />
          <div v-if="editingNode" style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
            {{ t('pages.nodes.authPasswordHint') }}
          </div>
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="showFormModal = false">{{ t('common.cancel') }}</NButton>
          <NButton type="primary" :loading="submitting" @click="submitForm">
            {{ editingNode ? t('common.save') : t('common.add') }}
          </NButton>
        </NSpace>
      </template>
    </NModal>
  </NSpace>
</template>

<style scoped>
.pulse-anim {
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.4; }
  50% { opacity: 1; }
}

.node-card--error {
  border-color: var(--color-error, #d03050) !important;
}
</style>
