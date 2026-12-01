'use client';

import { useTranslation } from '@/lib/i18n';
import { knowledgeMessages } from './permission-select.messages';
import { CaretDown, SelectionCheck, ShieldCheck } from '@/components/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import styles from './permission-select.module.css';

export type PermissionOption = { value: string; label: string; description: string };

export function PermissionSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly PermissionOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t: knowledgeT } = useTranslation(knowledgeMessages);

  const selected = options.find((option) => option.value === value)!;
  return (
    <div className="grid gap-1.5">
      <span className="text-[11px] font-medium text-[var(--muted-strong)]">{label}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={`${label}：${selected.label}`}
            className="group flex w-full items-center gap-3 rounded-lg border border-[var(--control-border)] bg-[var(--panel)] px-3 py-2.5 text-left outline-none focus-visible:border-[var(--muted-strong)] disabled:pointer-events-none disabled:opacity-50"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--muted-strong)]">
              <ShieldCheck size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-[var(--ink)]">
                {selected.label}
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-[var(--muted-strong)]">
                {selected.description}
              </span>
            </span>
            <CaretDown
              aria-hidden
              size={14}
              className="shrink-0 text-[var(--muted)] group-aria-expanded:rotate-180"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={6}
          onEscapeKeyDown={(event) => event.stopPropagation()}
          className="z-[100] w-[var(--radix-dropdown-menu-trigger-width)] max-w-[calc(100vw-32px)] rounded-lg p-1.5 max-h-[320px] overflow-y-auto"
        >
          {options.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onSelect={() => onChange(option.value)}
              className={cn(
                'h-auto min-h-12 items-center gap-3 rounded-md px-3 py-2',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className={styles.badge} data-permission={option.value === 'explicit' || option.value === '' ? 'none' : option.value}>{option.label}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-[var(--muted-strong)]">
                  {option.description}
                </span>
              </span>
              {option.value === value ? (
                <SelectionCheck
                  aria-label={knowledgeT('currentOption')}
                  className="shrink-0 text-[var(--accent-ink)]"
                />
              ) : (
                <span className="w-[18px] shrink-0" />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
