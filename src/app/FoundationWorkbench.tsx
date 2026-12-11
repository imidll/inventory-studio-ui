import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  FileText,
  Grid2x2Plus,
  Info,
  Layers,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { PROJECT_STATUSES } from '@/entities/project/types';
import { ProjectSearchBar } from '@/features/projects/ProjectSearchBar';
import { ProjectStatusLabel } from '@/features/projects/ProjectStatusLabel';
import { filterAndSortProjects } from '@/features/projects/searchParser';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
import { cn } from '@/shared/lib/cn';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Badge } from '@/shared/ui/Badge';
import { BrandHeaderLink } from '@/shared/ui/BrandHeaderLink';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Divider } from '@/shared/ui/Divider';
import { IconButton } from '@/shared/ui/IconButton';
import { Input } from '@/shared/ui/Input';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';
import { Popover } from '@/shared/ui/Popover';
import { Select, type SelectOption } from '@/shared/ui/Select';
import { Switch } from '@/shared/ui/Switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/shared/ui/Tabs';
import { Textarea } from '@/shared/ui/Textarea';
import { ThemeSwitcher } from '@/shared/ui/ThemeSwitcher';
import { Tooltip } from '@/shared/ui/Tooltip';
import { WindowControls } from '@/shared/ui/WindowControls';
import { useThemeStore } from '@/store/themeStore';

const DENSITY_OPTIONS: SelectOption[] = [
  { value: 'compact', label: 'Compact (32 px)', hint: 'Плотные таблицы и инспекторы' },
  { value: 'default', label: 'Default (36 px)', hint: 'Базовый баланс для desktop' },
  { value: 'comfortable', label: 'Comfortable (40 px)', hint: 'Свободный ритм форм' },
];

const SURFACE_TOKENS = [
  { token: '--bg-app', role: 'Фон рабочей среды', previewClass: 'bg-app' },
  { token: '--bg-panel', role: 'Основные панели и секции', previewClass: 'bg-panel' },
  { token: '--bg-surface', role: 'Вложенные контролы и подложки', previewClass: 'bg-surface' },
  { token: '--bg-elevated', role: 'Dialog, Popover, Select', previewClass: 'bg-elevated' },
];

interface FoundationWorkbenchProps {
  onBackToApp?: () => void;
}

export function FoundationWorkbench({ onBackToApp }: FoundationWorkbenchProps) {
  const mode = useThemeStore((state) => state.mode);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);

  const [activeTab, setActiveTab] = useState('tokens');
  const [density, setDensity] = useState('default');
  const [sampleInput, setSampleInput] = useState('INV-2026-0042');
  const [sampleTextarea, setSampleTextarea] = useState(
    'Однострочный ввод без переносов строки (до 3 строк по высоте).'
  );
  const [searchSample, setSearchSample] = useState('@is=архив');
  const [viewToggleSample, setViewToggleSample] = useState<'rows' | 'cards'>('rows');
  const [archiveToggleSample, setArchiveToggleSample] = useState(false);
  const [groupExpandedSample, setGroupExpandedSample] = useState(true);
  const [sidebarOpenSample, setSidebarOpenSample] = useState(true);
  const [sidebarTabSample, setSidebarTabSample] = useState<'sources' | 'audit' | 'reports'>('sources');
  const [splitLeftWidth, setSplitLeftWidth] = useState(180);
  const [bottomExpandedSample, setBottomExpandedSample] = useState(false);

  const [strictFocus, setStrictFocus] = useState(true);
  const [controlsDisabled, setControlsDisabled] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const parsedSampleSearch = filterAndSortProjects([], searchSample).parsed;

  const handleCopySpec = () => {
    const payload = `theme=${mode}; resolved=${resolvedTheme}; density=${density}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(payload).catch(() => undefined);
    }
    setCopiedToken(true);
    window.setTimeout(() => setCopiedToken(false), 1400);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-app text-text-primary">
      <header className="flex h-12 w-full shrink-0 items-center justify-between gap-4 border-b border-border-subtle bg-chrome pr-3 select-none">
        <div className="flex h-full items-center gap-2 min-w-0">
          <BrandHeaderLink onGoHome={onBackToApp} />
          <Divider orientation="vertical" className="mx-0.5" />
          <span className="truncate text-xs text-text-secondary">
            Технический фундамент и дизайн-система
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <ThemeSwitcher />
          <Divider orientation="vertical" className="mx-1" />
          <WindowControls onCloseAction={onBackToApp} closeLabel="Вернуться к проектам" />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1160px] space-y-5 px-6 py-6">
          <section className="flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-border-subtle bg-panel p-5 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-text-secondary shrink-0" />
                <h1 className="text-base font-semibold tracking-tight text-text-primary">
                  Базовая архитектура интерфейса
                </h1>
              </div>
              <p className="max-w-2xl text-[13px] leading-relaxed text-text-secondary">
                Проверка семантических токенов, тем оформления (Light / Dark с автоопределением
                системной темы) и всех компонентов интерфейса Inventory Studio.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Popover
                align="end"
                title="Параметры среды"
                description="Активное состояние токенов темы и плотности."
                trigger={
                  <Button variant="secondary" size="md">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Инспектор</span>
                  </Button>
                }
              >
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">Активная тема</span>
                    <span className="font-mono text-text-primary">{resolvedTheme}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">Плотность</span>
                    <span className="font-mono text-text-primary">{density}</span>
                  </div>
                </div>
              </Popover>

              <Button variant="secondary" size="md" onClick={() => setAlertOpen(true)}>
                AlertDialog
              </Button>

              <Button variant="primary" size="md" onClick={() => setDialogOpen(true)}>
                Открыть Dialog
              </Button>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="space-y-4 rounded-[var(--radius-lg)] border border-border-subtle bg-panel p-5 shadow-[var(--shadow-sm)] lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-text-primary">
                  Поверхности, статусы и семантика
                </h2>
                <IconButton
                  size="sm"
                  label={copiedToken ? 'Скопировано' : 'Скопировать снимок состояния'}
                  icon={
                    copiedToken ? (
                      <Check className="h-3.5 w-3.5 text-[var(--status-success-text)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                  onClick={handleCopySpec}
                />
              </div>

              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList>
                  <TabsTab value="tokens">Поверхности</TabsTab>
                  <TabsTab value="metrics">Метрики</TabsTab>
                  <TabsTab value="statuses">Статусы</TabsTab>
                  <TabsTab value="typography">Типографика</TabsTab>
                </TabsList>

                <TabsPanel value="tokens" className="space-y-4">
                  <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
                    {SURFACE_TOKENS.map((item) => (
                      <div
                        key={item.token}
                        className="flex items-center justify-between gap-3 bg-panel px-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`h-5 w-5 shrink-0 rounded-[4px] border border-border-default ${item.previewClass}`}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs text-text-primary">
                              {item.token}
                            </div>
                            <div className="truncate text-[11px] text-text-muted">{item.role}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-text-secondary">
                      Статусные и технические метки
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">Neutral</Badge>
                      <Badge variant="accent">Accent</Badge>
                      <Badge variant="success">Nominal</Badge>
                      <Badge variant="warning">Attention</Badge>
                      <Badge variant="danger">Conflict</Badge>
                    </div>
                  </div>
                </TabsPanel>

                <TabsPanel value="metrics" className="space-y-3">
                  <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Star className="h-3.5 w-3.5 shrink-0 fill-current text-[var(--status-warning-dot)]" />
                        <span className="truncate text-[13px] font-medium text-text-primary">
                          Склад «Север»
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="rounded-[4px] border border-border-subtle bg-surface px-1.5 py-px text-[10px] font-medium text-text-muted">
                          Демо
                        </span>
                        <span className="rounded-[4px] border border-border-subtle bg-surface px-1.5 py-px text-[10px] font-medium text-text-muted">
                          Архив
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-1">
                      <div className="min-w-0">
                        <div className="truncate text-[11px] leading-4 text-text-muted">Источники</div>
                        <div className="text-[13px] font-semibold leading-5 tabular-nums text-text-primary">
                          4
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] leading-4 text-text-muted">Строки</div>
                        <div className="text-[13px] font-semibold leading-5 tabular-nums text-text-primary">
                          2 690
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] leading-4 text-text-muted">Замечания</div>
                        <div className="text-[13px] font-semibold leading-5 tabular-nums text-[var(--status-danger-text)]">
                          147
                        </div>
                        <div className="text-[11px] leading-3.5 tabular-nums text-[var(--status-danger-text)]">
                          23 крит.
                        </div>
                      </div>
                      <div className="min-w-0 text-right">
                        <div className="truncate text-[11px] leading-4 text-text-muted">Проверка</div>
                        <div className="text-[12px] font-medium leading-5 tabular-nums text-text-primary">
                          21.11.2026
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-expanded={groupExpandedSample}
                    onClick={() => setGroupExpandedSample((prev) => !prev)}
                    className="focus-ring flex h-7 w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-border-subtle bg-surface/40 px-2.5 text-left transition-colors hover:bg-panel-subtle"
                  >
                    <span className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-text-secondary">Сегодня</span>
                      <span className="text-text-muted">четверг</span>
                    </span>
                    <span className="flex items-center gap-2 text-text-muted">
                      <span className="font-mono text-[11px] tabular-nums">5 проектов</span>
                      {groupExpandedSample ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </span>
                  </button>
                </TabsPanel>

                <TabsPanel value="statuses" className="space-y-3">
                  <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
                    {PROJECT_STATUSES.map((status) => (
                      <div
                        key={status}
                        className="flex items-center justify-between bg-panel px-3 py-2.5 text-xs"
                      >
                        <ProjectStatusLabel status={status} />
                        <span className="font-mono text-[11px] text-text-muted">{status}</span>
                      </div>
                    ))}
                  </div>
                </TabsPanel>

                <TabsPanel value="typography" className="space-y-3">
                  <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface p-3 space-y-2">
                    <div className="text-xs font-medium text-text-secondary">
                      UI Sans · Inter / System
                    </div>
                    <p className="text-[13px] leading-relaxed text-text-primary">
                      Спокойная нейтральная типографика для продолжительной работы с реестрами.
                    </p>
                    <p className="text-xs text-text-muted">Без описания (приглушённый вторичный текст)</p>
                  </div>

                  <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                      <Terminal className="h-3.5 w-3.5" />
                      <span>Monospace · JetBrains Mono</span>
                    </div>
                    <div className="font-mono text-xs tabular-nums text-text-primary">
                      REG-2026-081 · 1,248.50 · sha256:9f4c…a12e
                    </div>
                  </div>
                </TabsPanel>
              </Tabs>
            </section>

            <section className="space-y-5 rounded-[var(--radius-lg)] border border-border-subtle bg-panel p-5 shadow-[var(--shadow-sm)] lg:col-span-7">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-[13px] font-semibold text-text-primary">
                    Поля ввода и контролы интерфейса
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Одинарная рамка фокуса, поиск с автоподсказками @, меню, Select и Textarea.
                  </p>
                </div>
                <Tooltip content="Переключение глобального disabled-состояния для контролов ниже">
                  <span className="inline-flex text-text-muted cursor-help">
                    <Info className="h-4 w-4" />
                  </span>
                </Tooltip>
              </div>

              <Divider />

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-text-secondary">
                  Строка поиска с @-подсказками и индикатором применённых фильтров
                </span>
                <ProjectSearchBar
                  value={searchSample}
                  hasActiveFilters={parsedSampleSearch.hasActiveFilters}
                  availableTags={['warehouse', 'hardware', 'q1']}
                  onValueChange={setSearchSample}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="foundation-code-input"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Идентификатор (Input)
                  </label>
                  <Input
                    id="foundation-code-input"
                    monospace
                    disabled={controlsDisabled}
                    value={sampleInput}
                    onValueChange={setSampleInput}
                    placeholder="INV-0000"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-text-secondary">
                    Плотность строк (Select)
                  </span>
                  <Select
                    ariaLabel="Плотность строк"
                    disabled={controlsDisabled}
                    value={density}
                    onValueChange={setDensity}
                    options={DENSITY_OPTIONS}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="foundation-description-textarea"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Многострочное описание (Textarea, одинарная рамка, без Enter)
                </label>
                <Textarea
                  id="foundation-description-textarea"
                  rows={3}
                  disabled={controlsDisabled}
                  value={sampleTextarea}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault();
                  }}
                  onChange={(event) =>
                    setSampleTextarea(event.target.value.replace(/[\r\n]+/g, ' '))
                  }
                />
              </div>

              <div className="space-y-3 rounded-[var(--radius-md)] border border-border-subtle bg-surface/60 p-3.5">
                <Switch
                  checked={strictFocus}
                  disabled={controlsDisabled}
                  onCheckedChange={setStrictFocus}
                  label="Клавиатурная навигация и доступность"
                  description="Корректная навигация Tab и фокус-состояния без двойных обводок."
                />
                <Divider />
                <Switch
                  checked={controlsDisabled}
                  onCheckedChange={setControlsDisabled}
                  label="Имитация disabled-состояния контролов"
                  description="Проверяет визуальное ослабление и блокировку ввода."
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" disabled={controlsDisabled}>
                    Primary
                  </Button>
                  <Button variant="secondary" disabled={controlsDisabled}>
                    Secondary
                  </Button>
                  <Button variant="ghost" disabled={controlsDisabled}>
                    Ghost
                  </Button>
                  <Button variant="danger" disabled={controlsDisabled}>
                    Danger
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <IconButton
                    size="lg"
                    variant="ghost"
                    active={viewToggleSample === 'rows'}
                    label="Режим строк"
                    onClick={() => setViewToggleSample('rows')}
                    icon={<List className="h-[18px] w-[18px]" />}
                  />
                  <IconButton
                    size="lg"
                    variant="ghost"
                    active={viewToggleSample === 'cards'}
                    label="Режим карточек"
                    onClick={() => setViewToggleSample('cards')}
                    icon={<LayoutGrid className="h-[18px] w-[18px]" />}
                  />
                  <Divider orientation="vertical" className="mx-1" />
                  <IconButton
                    size="lg"
                    variant="ghost"
                    active={archiveToggleSample}
                    label="Архивы"
                    onClick={() => setArchiveToggleSample((prev) => !prev)}
                    icon={<Archive className="h-[18px] w-[18px]" />}
                  />
                  <Divider orientation="vertical" className="mx-1" />
                  <Menu
                    align="end"
                    trigger={
                      <IconButton
                        size="md"
                        variant="secondary"
                        label="Контекстное меню"
                        icon={<MoreHorizontal className="h-4 w-4" />}
                      />
                    }
                  >
                    <MenuItem icon={<Pencil className="h-4 w-4" />} onClick={() => undefined}>
                      Редактировать
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      destructive
                      icon={<Trash2 className="h-4 w-4" />}
                      onClick={() => setAlertOpen(true)}
                    >
                      Удалить
                    </MenuItem>
                  </Menu>
                </div>
              </div>
            </section>
          </div>

          <section className="space-y-4 rounded-[var(--radius-lg)] border border-border-subtle bg-panel p-5 shadow-[var(--shadow-sm)]">
            <div>
              <h2 className="text-[13px] font-semibold text-text-primary">
                Компоненты рабочего пространства: Sidebar, PanelSplitter и BottomPanel
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Интерактивная демонстрация вкладок левой панели, перетягиваемого разделителя и кнопки
                разворачивания нижней панели.
              </p>
            </div>

            <div className="flex h-44 overflow-hidden rounded-[var(--radius-lg)] border border-border-subtle bg-app p-2">
              <div className="flex w-[56px] shrink-0 flex-col items-center gap-1.5 py-1">
                {(
                  [
                    { id: 'sources', label: 'Источники', icon: Grid2x2Plus },
                    { id: 'audit', label: 'Аудит', icon: ShieldCheck },
                    { id: 'reports', label: 'Отчёты', icon: FileText },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const isCurrent = sidebarTabSample === tab.id;
                  const isOpen = isCurrent && sidebarOpenSample;

                  return (
                    <div key={tab.id} className="relative flex w-full justify-center pl-1.5 pr-1">
                      {isOpen && (
                        <span
                          aria-hidden="true"
                          className="absolute top-2 bottom-2 left-1 w-[3px] rounded-full bg-accent"
                        />
                      )}
                      <IconButton
                        size="xl"
                        variant="plain"
                        label={tab.label}
                        onClick={() => {
                          if (isCurrent) {
                            setSidebarOpenSample((prev) => !prev);
                          } else {
                            setSidebarTabSample(tab.id);
                            setSidebarOpenSample(true);
                          }
                        }}
                        className={cn(
                          'rounded-[10px] border',
                          isCurrent
                            ? 'border-border-default bg-surface text-text-bright hover:border-border-default hover:bg-surface/75'
                            : 'border-transparent bg-transparent text-text-muted hover:border-transparent hover:bg-panel hover:text-text-primary'
                        )}
                        icon={<Icon className="h-5 w-5" strokeWidth={1.75} />}
                      />
                    </div>
                  );
                })}
              </div>

              {sidebarOpenSample && (
                <>
                  <div
                    style={{ width: splitLeftWidth }}
                    className="flex shrink-0 flex-col justify-between rounded-[var(--radius-lg)] border border-border-subtle bg-panel p-3"
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                      {sidebarTabSample}
                    </span>
                    <span className="font-mono text-[11px] text-text-muted">
                      width: {splitLeftWidth}px
                    </span>
                  </div>
                  <PanelSplitter
                    orientation="vertical"
                    label="Демо разделителя панелей"
                    value={splitLeftWidth}
                    min={120}
                    max={280}
                    onResize={(next) => setSplitLeftWidth(Math.max(120, Math.min(280, Math.round(next))))}
                  />
                </>
              )}

              <div className="flex min-w-0 flex-1 flex-col rounded-[var(--radius-lg)] border border-border-subtle bg-panel overflow-hidden">
                <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-3">
                  <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                    {bottomExpandedSample ? 'Нижняя панель развёрнута' : 'Вывод и сообщения'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      size="xs"
                      variant="ghost"
                      label={bottomExpandedSample ? 'Восстановить размер' : 'Развернуть панель'}
                      aria-pressed={bottomExpandedSample}
                      onClick={() => setBottomExpandedSample((prev) => !prev)}
                      icon={
                        bottomExpandedSample ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronUp className="h-4 w-4" />
                        )
                      }
                    />
                    <IconButton
                      size="xs"
                      variant="ghost"
                      label="Скрыть панель"
                      icon={<X className="h-3.5 w-3.5" />}
                      onClick={() => setBottomExpandedSample(false)}
                    />
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 overflow-y-auto px-4 py-3 text-center">
                  <div className="m-auto text-xs text-text-secondary">
                    Потяните разделитель между панелями или проверьте кнопку развёртывания справа.
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        icon={<Layers />}
        title="Модальное окно Base UI"
        description="Проверка изоляции фокуса, закрытия по Escape и возврата фокуса. Окно адаптируется к текущей теме."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Отмена
            </Button>
            <Button variant="primary" onClick={() => setDialogOpen(false)}>
              Подтвердить
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px] text-text-secondary">
          <p>
            Контейнер использует токен <code className="font-mono text-text-primary">--bg-elevated</code>{' '}
            и автоматически адаптируется к текущей теме (
            <span className="font-mono text-text-primary">{resolvedTheme}</span>).
          </p>
        </div>
      </Dialog>

      <AlertDialog
        open={alertOpen}
        onOpenChange={setAlertOpen}
        icon={<AlertTriangle />}
        tone="danger"
        title="Подтверждение действия"
        description="Диалог запрашивает согласие перед необратимой операцией. Закрывается по Escape, крестику или клику вне окна."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAlertOpen(false)}>
              Отмена
            </Button>
            <Button variant="danger" onClick={() => setAlertOpen(false)}>
              Подтвердить
            </Button>
          </>
        }
      />
    </div>
  );
}
