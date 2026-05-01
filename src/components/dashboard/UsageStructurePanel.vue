<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

interface UsageSegment {
  key: string
  label: string
  value: number
  color: string
}

const props = defineProps<{
  segments: UsageSegment[]
  segmentTotal: number
  totalDisplay: string
  formatValue: (value: number) => string
  missingCostEntries: number
}>()

const { t } = useI18n()

const donutSegments = computed(() => {
  const circumference = 2 * Math.PI * 40
  let offset = 0
  return props.segments.map((seg) => {
    const pct = props.segmentTotal > 0 ? seg.value / props.segmentTotal : 0
    const dashLen = Math.max(pct * circumference, seg.value > 0 ? 1 : 0)
    const dashOffset = -offset
    offset += dashLen
    return { ...seg, dashLen, dashOffset }
  })
})
</script>

<template>
  <div class="usage-structure">
    <div class="usage-bar">
      <div
        v-for="seg in segments"
        :key="seg.key"
        class="usage-bar-seg"
        :style="{
          width: `${Math.max((seg.value / segmentTotal) * 100, seg.value > 0 ? 4 : 0)}%`,
          background: seg.color,
        }"
      />
    </div>

    <div class="usage-legend">
      <div v-for="seg in segments" :key="`${seg.key}-row`" class="usage-legend-item">
        <span class="legend-dot" :style="{ background: seg.color }" />
        <span class="legend-label">{{ seg.label }}</span>
        <span class="legend-val">{{ formatValue(seg.value) }}</span>
        <span class="legend-pct">
          {{ segmentTotal > 0 ? `${((seg.value / segmentTotal) * 100).toFixed(1)}%` : '0%' }}
        </span>
      </div>
    </div>

    <div class="donut-container">
      <svg class="donut-svg" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--bg-secondary)" stroke-width="12" />
        <circle
          v-for="seg in donutSegments"
          :key="`donut-${seg.key}`"
          cx="50" cy="50" r="40"
          fill="none"
          :stroke="seg.color"
          stroke-width="12"
          :stroke-dasharray="`${seg.dashLen} 251.33`"
          :stroke-dashoffset="seg.dashOffset"
          stroke-linecap="round"
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div class="donut-center">
        <div class="dc-val">{{ totalDisplay }}</div>
        <div class="dc-label">Total</div>
      </div>
    </div>

    <div v-if="missingCostEntries > 0" class="missing-note">
      {{ t('pages.dashboard.usage.missingCostEntries', { count: missingCostEntries }) }}
    </div>
  </div>
</template>

<style scoped>
.usage-structure {
  display: flex;
  flex-direction: column;
}
.usage-bar {
  height: 14px;
  border-radius: 7px;
  display: flex;
  overflow: hidden;
  margin-bottom: 12px;
  background: var(--bg-secondary);
}
.usage-bar-seg {
  height: 100%;
  transition: width 0.5s;
  min-width: 0;
}
.usage-legend {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}
.usage-legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex-shrink: 0;
}
.legend-label {
  color: var(--text-secondary);
  flex: 1;
}
.legend-val {
  color: var(--text-primary);
  font-weight: 600;
}
.legend-pct {
  color: var(--text-secondary);
  font-size: 11px;
}
.donut-container {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20px;
}
.donut-svg {
  width: 100px;
  height: 100px;
}
.donut-center {
  text-align: center;
}
.dc-val {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-primary);
}
.dc-label {
  font-size: 11px;
  color: var(--text-secondary);
}
.missing-note {
  margin-top: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}
</style>
