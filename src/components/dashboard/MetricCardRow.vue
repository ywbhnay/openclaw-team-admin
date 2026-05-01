<script setup lang="ts">
import { NIcon } from 'naive-ui'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'

export interface MetricCard {
  id: string
  labelKey: string
  label?: string
  value: string
  change: string
  changeUp: boolean
  colorClass: 'green' | 'blue' | 'orange' | 'red'
  icon: Component
}

defineProps<{
  metrics: MetricCard[]
}>()

const { t } = useI18n()
</script>

<template>
  <div class="metrics-row">
    <div
      v-for="m in metrics"
      :key="m.id"
      class="metric-card"
      :class="m.colorClass"
    >
      <div class="mc-label">{{ m.label || t(m.labelKey) }}</div>
      <div class="mc-value">{{ m.value }}</div>
      <div class="mc-change" :class="m.changeUp ? 'up' : 'down'">
        <span class="mc-change-arrow">{{ m.changeUp ? '&#9650;' : '&#9660;' }}</span>
        {{ m.change }}
        <span class="mc-change-hint"> {{ t('pages.dashboard.vsYesterday') }}</span>
      </div>
      <div class="mc-icon">
        <NIcon :component="m.icon" size="18" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.metrics-row {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 12px;
  margin-bottom: 16px;
}
@media (max-width: 1200px) {
  .metrics-row { grid-template-columns: repeat(3, 1fr); }
}
@media (max-width: 768px) {
  .metrics-row { grid-template-columns: repeat(2, 1fr); }
}
.metric-card {
  background: var(--panel-bg);
  border: 1px solid var(--panel-border);
  border-radius: 8px;
  padding: 14px 16px;
  position: relative;
  overflow: hidden;
  transition: all 0.25s;
  cursor: pointer;
}
.metric-card:hover {
  border-color: var(--panel-hover-border);
  transform: translateY(-2px);
  box-shadow: 0 4px 16px rgba(0,0,0,0.3);
}
.metric-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10%;
  bottom: 10%;
  width: 3px;
  border-radius: 0 2px 2px 0;
}
.metric-card.green::before {
  background: var(--accent-green);
  box-shadow: 0 0 8px rgba(46,213,115,0.4);
}
.metric-card.blue::before {
  background: var(--accent-blue);
  box-shadow: 0 0 8px rgba(30,144,255,0.4);
}
.metric-card.orange::before {
  background: var(--accent-orange);
  box-shadow: 0 0 8px rgba(255,165,2,0.4);
}
.metric-card.red::before {
  background: var(--accent-red);
  box-shadow: 0 0 8px rgba(255,71,87,0.4);
}
.mc-label {
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 6px;
}
.mc-value {
  font-size: 28px;
  font-weight: 700;
  color: var(--metric-value-color);
  line-height: 1.1;
}
.mc-change {
  font-size: 11px;
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.mc-change.up { color: var(--accent-green); }
.mc-change.down { color: var(--accent-red); }
.mc-change-arrow { font-size: 9px; }
.mc-change-hint { color: var(--text-secondary); }
.mc-icon {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(46,213,115,0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.4;
}
</style>
