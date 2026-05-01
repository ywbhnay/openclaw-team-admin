<script setup lang="ts">
import { useI18n } from 'vue-i18n'

export interface RankingItem {
  name: string
  value: number
  displayValue: string
}

defineProps<{
  title: string
  items: RankingItem[]
  maxValue: number
  barClass?: 'model' | 'provider' | 'tool'
}>()

const { t } = useI18n()

function barWidth(value: number, max: number): string {
  if (max <= 0 || value <= 0) return '0%'
  return `${Math.max((value / max) * 100, 8)}%`
}

function rankClass(index: number): string {
  if (index === 0) return 'r1'
  if (index === 1) return 'r2'
  if (index === 2) return 'r3'
  return 'r-rest'
}
</script>

<template>
  <div class="panel rankings-panel">
    <div class="panel-title">
      {{ title }}
      <span class="view-all">{{ t('pages.dashboard.viewAll') }}</span>
    </div>
    <ul v-if="items.length" class="ranking-list">
      <li v-for="(item, index) in items" :key="item.name" class="ranking-item">
        <span class="rank" :class="rankClass(index)">{{ index + 1 }}</span>
        <span class="rname">{{ item.name }}</span>
        <div class="rbar-wrap">
          <div
            class="rbar"
            :class="barClass ?? 'model'"
            :style="{ width: barWidth(item.value, maxValue) }"
          />
        </div>
        <span class="rval">{{ item.displayValue }}</span>
      </li>
    </ul>
    <div v-else class="ranking-empty">{{ t('common.empty') }}</div>
  </div>
</template>

<style scoped>
.rankings-panel {
  background: var(--panel-bg);
  border: 1px solid var(--panel-border);
  border-radius: 8px;
  padding: 16px;
  position: relative;
  overflow: hidden;
  transition: all 0.2s;
  height: 100%;
}
.rankings-panel:hover {
  border-color: var(--panel-hover-border);
}
.rankings-panel::before {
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
.ranking-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ranking-item {
  display: flex;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid rgba(42, 45, 58, 0.3);
  font-size: 12px;
}
.ranking-item:last-child {
  border-bottom: none;
}
.rank {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  margin-right: 10px;
  flex-shrink: 0;
}
.rank.r1 {
  background: rgba(46, 213, 115, 0.2);
  color: var(--accent-green);
}
.rank.r2 {
  background: rgba(30, 144, 255, 0.2);
  color: var(--accent-blue);
}
.rank.r3 {
  background: rgba(255, 165, 2, 0.2);
  color: var(--accent-orange);
}
.rank.r-rest {
  background: var(--bg-secondary);
  color: var(--text-secondary);
}
.rname {
  flex: 0 0 140px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rbar-wrap {
  flex: 1;
  height: 4px;
  background: var(--bg-secondary);
  border-radius: 2px;
  margin: 0 10px;
  overflow: hidden;
}
.rbar {
  height: 100%;
  border-radius: 2px;
  transition: width 0.5s;
}
.rbar.model {
  background: linear-gradient(90deg, rgba(42, 127, 255, 0.9), rgba(42, 127, 255, 0.45));
}
.rbar.provider {
  background: linear-gradient(90deg, rgba(46, 213, 115, 0.9), rgba(46, 213, 115, 0.45));
}
.rbar.tool {
  background: linear-gradient(90deg, rgba(255, 165, 2, 0.95), rgba(255, 165, 2, 0.45));
}
.rval {
  color: var(--text-secondary);
  font-size: 11px;
  white-space: nowrap;
}
.ranking-empty {
  font-size: 12px;
  color: var(--text-secondary);
}
</style>
