import {
  GridOutline,
  ChatboxEllipsesOutline,
  PeopleOutline,
  ConstructOutline,
  StorefrontOutline,
  SparklesOutline,
  GitNetworkOutline,
  ExtensionPuzzleOutline,
  ChatbubblesOutline,
  BookOutline,
  CalendarOutline,
  PulseOutline,
  ServerOutline,
  ArchiveOutline,
  CogOutline,
  TerminalOutline,
  DesktopOutline,
  FolderOutline,
  CodeSlashOutline,
} from '@vicons/ionicons5'
import type { Component } from 'vue'

export interface SidebarItem {
  routeName: string
  labelKey: string
  icon: Component
  badge?: number
  gateway: 'openclaw' | 'hermes'
}

export interface SidebarSection {
  labelKey: string
  items: SidebarItem[]
}

function openClawSections(): SidebarSection[] {
  return [
    {
      labelKey: 'sidebar.sections.coreBusiness',
      items: [
        { routeName: 'Dashboard', labelKey: 'routes.dashboard', icon: GridOutline, gateway: 'openclaw' },
        { routeName: 'Chat', labelKey: 'routes.chat', icon: ChatboxEllipsesOutline, gateway: 'openclaw' },
        { routeName: 'Agents', labelKey: 'routes.agents', icon: PeopleOutline, gateway: 'openclaw' },
        { routeName: 'Office', labelKey: 'routes.office', icon: ConstructOutline, gateway: 'openclaw' },
        { routeName: 'MyWorld', labelKey: 'routes.myworld', icon: StorefrontOutline, gateway: 'openclaw' },
      ],
    },
    {
      labelKey: 'sidebar.sections.agentModel',
      items: [
        { routeName: 'Models', labelKey: 'routes.models', icon: SparklesOutline, gateway: 'openclaw' },
        { routeName: 'Channels', labelKey: 'routes.channels', icon: GitNetworkOutline, gateway: 'openclaw' },
        { routeName: 'Skills', labelKey: 'routes.skills', icon: ExtensionPuzzleOutline, gateway: 'openclaw' },
        { routeName: 'Sessions', labelKey: 'routes.sessions', icon: ChatbubblesOutline, gateway: 'openclaw' },
        { routeName: 'Memory', labelKey: 'routes.memory', icon: BookOutline, gateway: 'openclaw' },
        { routeName: 'Cron', labelKey: 'routes.cron', icon: CalendarOutline, gateway: 'openclaw' },
      ],
    },
    {
      labelKey: 'sidebar.sections.systemOps',
      items: [
        { routeName: 'System', labelKey: 'routes.system', icon: PulseOutline, gateway: 'openclaw' },
        { routeName: 'Nodes', labelKey: 'routes.nodes', icon: ServerOutline, gateway: 'openclaw' },
        { routeName: 'Backup', labelKey: 'routes.backup', icon: ArchiveOutline, gateway: 'openclaw' },
        { routeName: 'Settings', labelKey: 'routes.settings', icon: CogOutline, gateway: 'openclaw' },
      ],
    },
  ]
}

function hermesSections(): SidebarSection[] {
  return [
    {
      labelKey: 'sidebar.sections.coreBusiness',
      items: [
        { routeName: 'HermesDashboard', labelKey: 'routes.hermesDashboard', icon: GridOutline, gateway: 'hermes' },
        { routeName: 'HermesChat', labelKey: 'routes.hermesChat', icon: ChatboxEllipsesOutline, gateway: 'hermes' },
      ],
    },
    {
      labelKey: 'sidebar.sections.agentModel',
      items: [
        { routeName: 'HermesModels', labelKey: 'routes.hermesModels', icon: SparklesOutline, gateway: 'hermes' },
        { routeName: 'HermesChannels', labelKey: 'routes.hermesChannels', icon: GitNetworkOutline, gateway: 'hermes' },
        { routeName: 'HermesSkills', labelKey: 'routes.hermesSkills', icon: ExtensionPuzzleOutline, gateway: 'hermes' },
        { routeName: 'HermesSessions', labelKey: 'routes.hermesSessions', icon: ChatbubblesOutline, gateway: 'hermes' },
        { routeName: 'HermesMemory', labelKey: 'routes.hermesMemory', icon: BookOutline, gateway: 'hermes' },
        { routeName: 'HermesCron', labelKey: 'routes.hermesCron', icon: CalendarOutline, gateway: 'hermes' },
        { routeName: 'HermesCli', labelKey: 'routes.hermesCli', icon: CodeSlashOutline, gateway: 'hermes' },
      ],
    },
    {
      labelKey: 'sidebar.sections.systemOps',
      items: [
        { routeName: 'HermesSystem', labelKey: 'routes.hermesSystem', icon: CogOutline, gateway: 'hermes' },
        { routeName: 'HermesTerminal', labelKey: 'routes.hermesTerminal', icon: TerminalOutline, gateway: 'hermes' },
        { routeName: 'HermesRemoteDesktop', labelKey: 'routes.hermesRemoteDesktop', icon: DesktopOutline, gateway: 'hermes' },
        { routeName: 'HermesFiles', labelKey: 'routes.hermesFiles', icon: FolderOutline, gateway: 'hermes' },
      ],
    },
  ]
}

export function getSidebarConfig(gateway: 'openclaw' | 'hermes'): SidebarSection[] {
  return gateway === 'hermes' ? hermesSections() : openClawSections()
}
