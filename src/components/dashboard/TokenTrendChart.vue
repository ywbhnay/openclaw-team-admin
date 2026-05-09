<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

interface TrendPoint {
  date: string
  value: number
  messages: number
  errors: number
}

interface GeometryPoint extends TrendPoint {
  x: number
  y: number
}

const props = defineProps<{
  series: TrendPoint[]
  formatValue: (value: number) => string
}>()

const { t } = useI18n()

const WIDTH = 760
const HEIGHT = 240
const LEFT = 56
const RIGHT = 18
const TOP = 18
const BOTTOM = 44

const geometry = computed(() => {
  const usableWidth = WIDTH - LEFT - RIGHT
  const usableHeight = HEIGHT - TOP - BOTTOM
  const maxValue = Math.max(...props.series.map((item) => item.value), 0, 1)

  const points: GeometryPoint[] = props.series.map((item, index) => {
    const x = props.series.length === 1
      ? LEFT + usableWidth / 2
      : LEFT + (index / (props.series.length - 1)) * usableWidth
    const y = TOP + usableHeight - (item.value / maxValue) * usableHeight
    return { ...item, x, y }
  })

  const polyline = points.map((point) => `${point.x},${point.y}`).join(' ')
  const areaPath = points.length
    ? `M ${LEFT} ${TOP + usableHeight} L ${points.map((point) => `${point.x} ${point.y}`).join(' L ')} L ${LEFT + usableWidth} ${TOP + usableHeight} Z`
    : ''
  const guides = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    ratio,
    y: TOP + usableHeight - usableHeight * ratio,
    value: maxValue * ratio,
  }))

  return { width: WIDTH, height: HEIGHT, left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM, usableWidth, usableHeight, maxValue, points, polyline, areaPath, guides }
})

const axisLabels = computed(() => {
  if (props.series.length === 0) return { start: '-', mid: '-', end: '-' }
  const s = props.series
  return {
    start: s[0]?.date.slice(5) || '-',
    mid: s[Math.floor((s.length - 1) / 2)]?.date.slice(5) || '-',
    end: s[s.length - 1]?.date.slice(5) || '-',
  }
})

const svgRef = ref<SVGSVGElement | null>(null)
const hoverIndex = ref<number | null>(null)
const tooltipStyle = ref<Record<string, string> | null>(null)

const hoveredPoint = computed(() => {
  if (hoverIndex.value === null) return null
  return geometry.value.points[hoverIndex.value] || null
})

const hoveredText = computed(() => {
  const point = hoveredPoint.value
  if (!point) return ''
  return t('pages.dashboard.trend.pointTitle', {
    date: point.date,
    value: props.formatValue(point.value),
    messages: point.messages,
    errors: point.errors,
  })
})

function clear() {
  hoverIndex.value = null
  tooltipStyle.value = null
}

function onMouseMove(event: MouseEvent) {
  const svg = svgRef.value
  const points = geometry.value.points
  if (!svg || points.length === 0) { clear(); return }

  const rect = svg.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) { clear(); return }

  const svgX = ((event.clientX - rect.left) / rect.width) * geometry.value.width
  const plotMinX = geometry.value.left
  const plotMaxX = geometry.value.left + geometry.value.usableWidth
  if (svgX < plotMinX || svgX > plotMaxX) { clear(); return }

  let nearestIndex = 0
  let nearestDistance = Math.abs(points[0]!.x - svgX)
  for (let i = 1; i < points.length; i += 1) {
    const distance = Math.abs(points[i]!.x - svgX)
    if (distance < nearestDistance) { nearestDistance = distance; nearestIndex = i }
  }

  const point = points[nearestIndex]
  if (!point) { clear(); return }
  hoverIndex.value = nearestIndex

  const pointPxX = (point.x / geometry.value.width) * rect.width
  const pointPxY = (point.y / geometry.value.height) * rect.height
  const tooltipWidth = 260
  const tooltipHeight = 32
  const margin = 8
  const offsetX = 12
  const offsetY = 10

  let left = pointPxX + offsetX
  let top = pointPxY - offsetY - tooltipHeight
  if (left + tooltipWidth > rect.width - margin) left = pointPxX - offsetX - tooltipWidth
  left = Math.max(margin, Math.min(left, rect.width - tooltipWidth - margin))
  if (top < margin) top = pointPxY + offsetY
  top = Math.max(margin, Math.min(top, rect.height - tooltipHeight - margin))

  tooltipStyle.value = { left: `${left}px`, top: `${top}px` }
}
</script>

<template>
  <div class="trend-chart-panel">
    <template v-if="geometry.points.length">
      <div class="trend-chart-canvas">
        <svg
          ref="svgRef"
          class="trend-chart-svg"
          :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
          preserveAspectRatio="none"
          @mousemove="onMouseMove"
          @mouseleave="clear"
        >
          <g v-for="guide in geometry.guides" :key="`guide-${guide.ratio}`">
            <line :x1="geometry.left" :y1="guide.y" :x2="geometry.left + geometry.usableWidth" :y2="guide.y" class="trend-grid-line" />
            <text x="4" :y="guide.y + 4" class="trend-grid-label">{{ formatValue(guide.value) }}</text>
          </g>
          <path v-if="geometry.areaPath" class="trend-area" :d="geometry.areaPath" />
          <polyline v-if="geometry.polyline" class="trend-line" :points="geometry.polyline" />
          <line v-if="hoveredPoint" class="trend-hover-line" :x1="hoveredPoint.x" :y1="geometry.top" :x2="hoveredPoint.x" :y2="geometry.top + geometry.usableHeight" />
          <circle
            v-for="point in geometry.points"
            :key="`point-${point.date}`"
            class="trend-point"
            :class="{ 'trend-point-active': hoveredPoint?.date === point.date }"
            :cx="point.x"
            :cy="point.y"
            :r="hoveredPoint?.date === point.date ? 6 : 3.5"
          />
        </svg>
        <div v-if="hoveredPoint && tooltipStyle" class="trend-tooltip" :style="tooltipStyle">
          {{ hoveredText }}
        </div>
      </div>
      <div class="trend-axis-note">
        <span>{{ axisLabels.start }}</span>
        <span>{{ axisLabels.mid }}</span>
        <span>{{ axisLabels.end }}</span>
      </div>
    </template>
    <div v-else class="daily-empty">{{ t('pages.dashboard.trend.empty') }}</div>
  </div>
</template>

<style scoped>
.trend-chart-panel {
  border: 1px solid var(--panel-border);
  border-radius: 10px;
  padding: 10px;
  background: linear-gradient(180deg, rgba(42, 127, 255, 0.06), transparent 38%);
}
.trend-chart-canvas {
  position: relative;
}
.trend-chart-svg {
  width: 100%;
  height: 250px;
  cursor: crosshair;
}
.trend-grid-line {
  stroke: var(--chart-grid);
  stroke-width: 1;
  stroke-dasharray: 4 4;
}
.trend-grid-label {
  fill: var(--text-secondary);
  font-size: 11px;
}
.trend-area {
  fill: var(--trend-area);
}
.trend-line {
  fill: none;
  stroke: var(--trend-line);
  stroke-width: 2.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.trend-hover-line {
  stroke: var(--trend-line);
  opacity: 0.6;
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.trend-point {
  fill: var(--accent-green);
  stroke: rgba(46, 213, 115, 0.3);
  stroke-width: 3;
}
.trend-point-active {
  stroke: rgba(46, 213, 115, 0.45);
  stroke-width: 6;
}
.trend-tooltip {
  position: absolute;
  width: 260px;
  height: 32px;
  padding: 6px 10px;
  border: 1px solid var(--panel-border);
  border-radius: 10px;
  background: var(--panel-bg);
  color: var(--text-primary);
  font-size: 12px;
  line-height: 20px;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
}
.trend-axis-note {
  margin-top: 6px;
  display: flex;
  justify-content: space-between;
  color: var(--text-secondary);
  font-size: 12px;
}
.daily-empty {
  font-size: 12px;
  color: var(--text-secondary);
  padding: 10px 0;
}
</style>
