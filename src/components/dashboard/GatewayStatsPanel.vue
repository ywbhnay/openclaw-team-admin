<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  totalGateways: number
  connectedCount: number
  disconnectedCount: number
}>()

const { t } = useI18n()

const connectedPct = computed(() => {
  if (props.totalGateways === 0) return '0'
  return ((props.connectedCount / props.totalGateways) * 100).toFixed(1)
})
</script>

<template>
  <div class="panel gateway-stats-panel">
    <div class="panel-title">{{ t('pages.dashboard.gatewayStats.title') }}</div>
    <div class="gateway-stats">
      <div class="gateway-globe">
        <svg viewBox="0 0 160 120" class="globe-svg">
          <ellipse cx="80" cy="60" rx="56" ry="56" class="globe-circle-bg" />
          <ellipse cx="80" cy="60" rx="56" ry="56" class="globe-circle" />
          <ellipse cx="80" cy="60" rx="20" ry="56" class="globe-meridian" />
          <ellipse cx="80" cy="60" rx="56" ry="20" class="globe-parallel" />
          <line x1="24" y1="30" x2="44" y2="48" class="globe-line" />
          <line x1="50" y1="80" x2="68" y2="68" class="globe-line" />
          <line x1="100" y1="40" x2="114" y2="28" class="globe-line" />
          <circle cx="44" cy="42" r="3" class="globe-dot connected" />
          <circle cx="68" cy="36" r="3" class="globe-dot connected" />
          <circle cx="52" cy="58" r="3" class="globe-dot connected" />
          <circle cx="90" cy="48" r="3" class="globe-dot connected" />
          <circle cx="104" cy="62" r="3" class="globe-dot connected" />
          <circle cx="78" cy="70" r="3" class="globe-dot connected" />
          <circle cx="62" cy="76" r="3" class="globe-dot disconnected" />
          <circle cx="110" cy="38" r="3" class="globe-dot disconnected" />
          <circle cx="32" cy="54" r="2" class="globe-dot connected" />
          <circle cx="98" cy="76" r="2" class="globe-dot connected" />
          <circle cx="118" cy="52" r="2" class="globe-dot connected" />
          <circle cx="42" cy="30" r="2" class="globe-dot connected" />
        </svg>
      </div>
      <div class="gateway-numbers">
        <div class="gn-total">{{ totalGateways }}</div>
        <div class="gn-total-label">{{ t('pages.dashboard.gatewayStats.allGateways') }}</div>
        <div class="gn-connected">{{ connectedCount }} <span class="gn-pct">{{ connectedPct }}%</span></div>
        <div class="gn-connected-label">{{ t('pages.dashboard.gatewayStats.connected') }}</div>
        <div class="gn-disconnected">{{ disconnectedCount }} <span class="gn-pct">{{ (100 - Number(connectedPct)).toFixed(1) }}%</span></div>
        <div class="gn-disconnected-label">{{ t('pages.dashboard.gatewayStats.disconnected') }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gateway-stats-panel {
  background: var(--panel-bg);
  border: 1px solid var(--panel-border);
  border-radius: 8px;
  padding: 16px;
  position: relative;
  overflow: hidden;
  transition: all 0.2s;
}
.gateway-stats-panel:hover {
  border-color: var(--panel-hover-border);
}
.gateway-stats-panel::before {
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
}
.gateway-stats {
  display: flex;
  align-items: center;
  gap: 20px;
}
.gateway-globe {
  width: 160px;
  height: 120px;
  flex-shrink: 0;
}
.globe-svg {
  width: 100%;
  height: 100%;
}
.globe-circle-bg {
  fill: radial-gradient(circle at 40% 40%, rgba(46,213,115,0.05), transparent);
}
.globe-circle {
  fill: none;
  stroke: rgba(46, 213, 115, 0.2);
  stroke-width: 1;
}
.globe-meridian {
  fill: none;
  stroke: rgba(46, 213, 115, 0.1);
  stroke-width: 0.5;
}
.globe-parallel {
  fill: none;
  stroke: rgba(46, 213, 115, 0.1);
  stroke-width: 0.5;
}
.globe-line {
  stroke: rgba(46, 213, 115, 0.15);
  stroke-width: 0.5;
}
.globe-dot {
  stroke-width: 2;
}
.globe-dot.connected {
  fill: var(--accent-green);
  stroke: rgba(46, 213, 115, 0.4);
}
.globe-dot.disconnected {
  fill: var(--accent-red);
  stroke: rgba(255, 71, 87, 0.4);
}
.gateway-numbers {
  flex: 1;
}
.gn-total {
  font-size: 36px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1;
}
.gn-total-label {
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 10px;
}
.gn-connected {
  font-size: 24px;
  font-weight: 700;
  color: var(--accent-green);
}
.gn-connected-label {
  font-size: 11px;
  color: var(--accent-green);
  opacity: 0.7;
}
.gn-disconnected {
  font-size: 24px;
  font-weight: 700;
  color: var(--accent-red);
  margin-top: 4px;
}
.gn-disconnected-label {
  font-size: 11px;
  color: var(--accent-red);
  opacity: 0.7;
}
.gn-pct {
  font-size: 13px;
  opacity: 0.7;
}
</style>
