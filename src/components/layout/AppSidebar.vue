<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NIcon, NTooltip } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import {
  ChevronBack,
  ChevronForward,
  SettingsOutline,
  HelpCircleOutline,
  LogOutOutline,
} from '@vicons/ionicons5'
import { useAuthStore } from '@/stores/auth'
import { useWebSocketStore } from '@/stores/websocket'
import { useHermesConnectionStore } from '@/stores/hermes/connection'
import { getSidebarConfig } from './sidebarConfig'

defineProps<{ collapsed: boolean }>()
const emit = defineEmits<{ 'toggle-collapse': [] }>()

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const authStore = useAuthStore()
const wsStore = useWebSocketStore()
const connStore = useHermesConnectionStore()

const isHermes = computed(() => connStore.currentGateway === 'hermes')

const sections = computed(() => {
  return getSidebarConfig(connStore.currentGateway as 'openclaw' | 'hermes')
})

function isActive(routeName: string): boolean {
  return route.name === routeName
}

function navigate(routeName: string) {
  router.push({ name: routeName })
}

function handleLogout() {
  if (isHermes.value) {
    connStore.disconnect()
  } else {
    wsStore.disconnect('manual')
  }
  authStore.logout()
  router.push({ name: 'Login' })
}

function openSettings() {
  router.push({ name: 'Settings' })
}
</script>

<template>
  <div class="sidebar-wrapper" :class="{ collapsed }">
    <!-- Logo Area -->
    <div class="sidebar-logo">
      <div class="logo-icon" :class="{ hermes: isHermes }">
        <span v-if="!isHermes">🦞</span>
        <span v-else class="hermes-letter">H</span>
      </div>
      <span v-if="!collapsed" class="logo-text">
        {{ isHermes ? 'Hermes Agent' : 'OpenClaw-Admin' }}
      </span>
    </div>

    <!-- Navigation Sections -->
    <div class="sidebar-nav">
      <template v-for="section in sections" :key="section.labelKey">
        <div v-if="!collapsed" class="sidebar-section-label">
          {{ t(section.labelKey) }}
        </div>
        <div class="sidebar-menu">
          <template v-for="item in section.items" :key="item.routeName">
            <NTooltip v-if="collapsed" placement="right" trigger="hover">
              <template #trigger>
                <div
                  class="sidebar-menu-item"
                  :class="{ active: isActive(item.routeName) }"
                  @click="navigate(item.routeName)"
                >
                  <NIcon :component="item.icon" size="20" />
                </div>
              </template>
              {{ t(item.labelKey) }}
            </NTooltip>
            <div
              v-else
              class="sidebar-menu-item"
              :class="{ active: isActive(item.routeName) }"
              @click="navigate(item.routeName)"
            >
              <NIcon :component="item.icon" size="18" />
              <span class="menu-label">{{ t(item.labelKey) }}</span>
              <span v-if="item.badge" class="menu-badge">{{ item.badge }}</span>
            </div>
          </template>
        </div>
      </template>
    </div>

    <!-- Spacer pushes footer to bottom -->
    <div class="sidebar-spacer" />

    <!-- Footer -->
    <div class="sidebar-footer">
      <div class="footer-avatar">A</div>
      <div v-if="!collapsed" class="footer-user">
        <div class="footer-name">Admin</div>
        <div class="footer-role">{{ t('sidebar.role') }}</div>
      </div>
      <div v-if="!collapsed" class="footer-icons">
        <NTooltip trigger="hover">
          <template #trigger>
            <button class="footer-icon-btn" @click="openSettings">
              <NIcon :component="SettingsOutline" size="16" />
            </button>
          </template>
          {{ t('routes.settings') }}
        </NTooltip>
        <NTooltip trigger="hover">
          <template #trigger>
            <button class="footer-icon-btn">
              <NIcon :component="HelpCircleOutline" size="16" />
            </button>
          </template>
          Help
        </NTooltip>
        <NTooltip trigger="hover">
          <template #trigger>
            <button class="footer-icon-btn" @click="handleLogout">
              <NIcon :component="LogOutOutline" size="16" />
            </button>
          </template>
          {{ t('common.logout') }}
        </NTooltip>
      </div>
    </div>

    <!-- Collapse Toggle -->
    <div class="collapse-toggle" @click="emit('toggle-collapse')">
      <NIcon :component="collapsed ? ChevronForward : ChevronBack" size="16" />
    </div>
  </div>
</template>

<style scoped>
.sidebar-wrapper {
  width: 240px;
  height: 100%;
  background: var(--sidebar-bg);
  border-right: 1px solid var(--sidebar-border);
  display: flex;
  flex-direction: column;
  transition: width 0.25s ease;
  overflow: hidden;
  user-select: none;
}
.sidebar-wrapper.collapsed {
  width: 64px;
}

/* Logo */
.sidebar-logo {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 16px 14px;
  border-bottom: 1px solid var(--sidebar-border);
  flex-shrink: 0;
}
.logo-icon {
  width: 32px;
  height: 32px;
  background: linear-gradient(135deg, var(--accent-green), var(--accent-blue));
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 17px;
}
.logo-icon.hermes {
  background: linear-gradient(135deg, #667eea, #764ba2);
}
.hermes-letter {
  font-size: 15px;
  font-weight: 700;
  color: #fff;
}
.logo-text {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: 0.3px;
  white-space: nowrap;
}

/* Nav */
.sidebar-nav {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}
.sidebar-section-label {
  padding: 12px 12px 4px;
  font-size: 10px;
  font-weight: 600;
  color: var(--sidebar-section-label);
  text-transform: uppercase;
  letter-spacing: 1.5px;
  white-space: nowrap;
}
.sidebar-menu {
  padding: 4px 8px;
}
.sidebar-menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  color: var(--sidebar-text);
  transition: all 0.2s;
  position: relative;
  margin-bottom: 2px;
  white-space: nowrap;
}
.sidebar-menu-item:hover {
  background: var(--sidebar-hover-bg);
  color: var(--sidebar-text-hover);
}
.sidebar-menu-item.active {
  background: var(--sidebar-active-bg);
  color: var(--sidebar-text-active);
  box-shadow: var(--sidebar-active-shadow);
}
.sidebar-menu-item.active::before {
  content: '';
  position: absolute;
  left: -8px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  background: var(--sidebar-active-border);
  border-radius: 0 3px 3px 0;
  box-shadow: 0 0 8px rgba(46, 213, 115, 0.5);
}
.menu-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.menu-badge {
  margin-left: auto;
  background: var(--accent-red);
  color: #fff;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 10px;
  font-weight: 600;
  flex-shrink: 0;
}

/* Footer */
.sidebar-spacer {
  flex: 1;
  min-height: 0;
}
.sidebar-footer {
  padding: 12px;
  border-top: 1px solid var(--sidebar-border);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.footer-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--accent-blue), var(--accent-green));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
}
.footer-user {
  flex: 1;
  min-width: 0;
}
.footer-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.2;
}
.footer-role {
  font-size: 11px;
  color: var(--sidebar-section-label);
}
.footer-icons {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.footer-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--sidebar-text);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}
.footer-icon-btn:hover {
  background: var(--sidebar-hover-bg);
  color: var(--sidebar-text-hover);
}

/* Collapse Toggle */
.collapse-toggle {
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-top: 1px solid var(--sidebar-border);
  cursor: pointer;
  color: var(--sidebar-text);
  transition: all 0.2s;
  flex-shrink: 0;
}
.collapse-toggle:hover {
  background: var(--sidebar-hover-bg);
  color: var(--sidebar-text-hover);
}
</style>
