import { HelpCircle } from 'lucide-react';
import { IconButton } from '@/shared/ui/IconButton';
import { Popover } from '@/shared/ui/Popover';

const SYNTAX_EXAMPLES = [
  { syntax: '"склад север"', meaning: 'точная фраза в названии или описании' },
  {
    syntax: '@status=в-работе',
    meaning: 'статус: не-начат, в-работе, требует-внимания, на-проверке, завершён',
  },
  { syntax: '@is=избранное / @is=демо / @is=архив', meaning: 'избранные, демо или архивные проекты' },
  { syntax: '@tag=warehouse', meaning: 'фильтр по тегу проекта' },
  { syntax: '@updated=7д / @updated=30д', meaning: 'изменены за последние 7 или 30 дней' },
  { syntax: '@created=2026-01-01..2026-12-31', meaning: 'диапазон даты создания' },
  { syntax: '@sort=названию / обновлению / созданию', meaning: 'сортировка списка' },
  { syntax: '-@status=завершён', meaning: 'исключение по фильтру (префикс -)' },
];

export function SearchSyntaxPopover() {
  return (
    <Popover
      align="end"
      title="Синтаксис поиска и фильтров"
      description="Введите @ для автоподсказок, перемещайтесь стрелками и нажимайте Enter."
      trigger={
        <IconButton
          size="sm"
          variant="ghost"
          label="Справка по синтаксису поиска"
          icon={<HelpCircle className="h-3.5 w-3.5" />}
        />
      }
    >
      <div className="space-y-2 border-t border-border-subtle pt-2.5">
        {SYNTAX_EXAMPLES.map((item) => (
          <div key={item.syntax} className="space-y-0.5">
            <div className="font-mono text-[0.6875rem] text-text-primary">{item.syntax}</div>
            <div className="text-[0.6875rem] leading-snug text-text-muted">{item.meaning}</div>
          </div>
        ))}
      </div>
    </Popover>
  );
}
