<script setup lang="ts">
import { useI18n } from 'vue-i18n'

export interface InstanceInfo {
  nodeName: string
  ipAddress: string
  uptime: string
  sessions: number
  tasks: number
  models: number
  skills: number
  tokens: string
  connected: boolean
}

defineProps<{
  instances: InstanceInfo[]
}>()

const { t } = useI18n()
</script>

<template>
  <div class="panel instance-list-panel">
    <div class="panel-title">
      {{ t('pages.dashboard.instanceList.title') }}
      <span class="view-all">{{ t('pages.dashboard.viewAll') }}</span>
    </div>
    <div class="table-wrap">
      <table class="instance-table">
        <thead>
          <tr>
            <th>{{ t('pages.dashboard.instanceList.columns.nodeName') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.ip') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.uptime') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.sessions') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.tasks') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.models') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.skills') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.tokens') }}</th>
            <th>{{ t('pages.dashboard.instanceList.columns.status') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="inst in instances" :key="inst.nodeName">
            <td>
              <span class="status-dot" :class="inst.connected ? 'green' : 'red'" />
              {{ inst.nodeName }}
            </td>
            <td>{{ inst.ipAddress }}</td>
            <td>{{ inst.uptime }}</td>
            <td>{{ inst.sessions }}</td>
            <td>{{ inst.tasks }}</td>
            <td>{{ inst.models }}</td>
            <td>{{ inst.skills }}</td>
            <td>{{ inst.tokens }}</td>
            <td>
              <span class="status-text" :class="inst.connected ? 'green' : 'red'">
                {{ inst.connected ? t('pages.dashboard.gatewayStats.connected') : t('pages.dashboard.gatewayStats.disconnected') }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.instance-list-panel {
  background: var(--panel-bg);
  border: 1px solid var(--panel-border);
  border-radius: 8px;
  padding: 16px;
  position: relative;
  overflow: hidden;
  transition: all 0.2s;
}
.instance-list-panel:hover {
  border-color: var(--panel-hover-border);
}
.instance-list-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--panel-top-glow), transparent);
}
.panel-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.view-all {
  font-size: 11px;
  color: var(--accent-green);
  cursor: pointer;
  font-weight: 400;
}
.table-wrap {
  overflow-x: auto;
}
.instance-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.instance-table th {
  text-align: left;
  padding: 8px 10px;
  color: var(--text-secondary);
  font-weight: 500;
  font-size: 11px;
  border-bottom: 1px solid var(--panel-border);
  white-space: nowrap;
}
.instance-table td {
  padding: 7px 10px;
  color: var(--text-primary);
  border-bottom: 1px solid rgba(42, 45, 58, 0.5);
  white-space: nowrap;
}
.instance-table tr:hover td {
  background: rgba(46, 213, 115, 0.03);
}
.status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-right: 6px;
}
.status-dot.green {
  background: var(--accent-green);
  box-shadow: 0 0 4px rgba(46, 213, 115, 0.5);
}
.status-dot.red {
  background: var(--accent-red);
  box-shadow: 0 0 4px rgba(255, 71, 87, 0.5);
}
.status-text {
  font-size: 12px;
}
.status-text.green {
  color: var(--accent-green);
}
.status-text.red {
  color: var(--accent-red);
}
</style>
