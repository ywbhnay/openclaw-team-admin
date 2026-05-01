<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { NButton, NIcon } from 'naive-ui'
import { RefreshOutline } from '@vicons/ionicons5'

defineProps<{
  rangePreset: string
  loading: boolean
}>()

const emit = defineEmits<{
  'update:rangePreset': [value: string]
  refresh: []
}>()

const { t } = useI18n()

const timeOptions = [
  { value: 'today', label: 'pages.dashboard.range.today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: 'custom', label: 'Custom' },
]
</script>

<template>
  <div class="top-bar">
    <div class="top-bar-left">
      <h1>{{ t('pages.dashboard.hero.title') }}</h1>
      <p>{{ t('pages.dashboard.hero.subtitle') }}</p>
    </div>
    <div class="top-bar-right">
      <div class="time-filter">
        <button
          v-for="opt in timeOptions"
          :key="opt.value"
          :class="{ active: rangePreset === opt.value }"
          @click="emit('update:rangePreset', opt.value)"
        >
          {{ opt.label.startsWith('pages.') ? t(opt.label) : opt.label }}
        </button>
      </div>
      <NButton
        class="btn-refresh"
        :disabled="loading"
        size="small"
        @click="emit('refresh')"
      >
        <template #icon>
          <NIcon :component="RefreshOutline" />
        </template>
        {{ loading ? '...' : t('pages.dashboard.globalRefresh') }}
      </NButton>
    </div>
  </div>
</template>

<style scoped>
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px 12px;
}
.top-bar-left h1 {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-primary);
}
.top-bar-left p {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.top-bar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}
.time-filter {
  display: flex;
  gap: 2px;
  background: var(--panel-bg);
  border-radius: 8px;
  padding: 3px;
  border: 1px solid var(--panel-border);
}
.time-filter button {
  padding: 5px 14px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--sidebar-text);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.time-filter button.active,
.time-filter button:hover {
  background: var(--sidebar-active-bg);
  color: var(--accent-green);
}
.btn-refresh {
  border: 1px solid var(--panel-border);
  background: linear-gradient(135deg, rgba(46,213,115,0.12), rgba(30,144,255,0.12));
  color: var(--accent-green);
  border-radius: 8px;
  transition: all 0.2s;
}
.btn-refresh:hover {
  box-shadow: 0 0 12px rgba(46,213,115,0.2);
}
</style>
