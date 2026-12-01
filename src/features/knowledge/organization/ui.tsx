'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { createTranslator, useTranslation } from '@/lib/i18n';
import { usePageVisible } from '@/lib/page-visibility';
import { cn } from '@/lib/utils';
import { organizationErrorTextOf } from './errors';
import { knowledgeMessages } from './ui.messages';
import dialogStyles from './organization-dialog.module.css';

const knowledgeT = createTranslator(knowledgeMessages);

/** Modal dialog: Escape closes, backdrop click closes, the first field is focused. */
export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 'w-[440px]',
  footerStyle,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer: ReactNode;
  width?: string;
  footerStyle?: CSSProperties;
}) {
  const visible = usePageVisible();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open || !visible) return undefined;
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    return () => {
      if (dialog?.open && typeof dialog.close === 'function') dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open, visible]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <dialog ref={dialogRef} aria-label={title} aria-modal="true"
      className={cn(dialogStyles.dialog, width)}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
      }}
    >
      <div
        className={cn(
          'flex flex-col gap-4 px-5 pt-4',
        )}
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
            {title}
          </h2>
          {description ? (
            <p className="text-[11.5px] leading-relaxed text-[var(--muted-strong)]">
              {description}
            </p>
          ) : null}
        </div>
        {children}
        <div className="fob-dialog-footer [--dialog-footer-inset:0px]" style={footerStyle}>{footer}</div>
      </div>
    </dialog>, document.body,
  );
}

export function DialogButton({
  variant = 'outline',
  ...props
}: { variant?: 'primary' | 'outline' | 'danger'; loading?: boolean } & React.ComponentProps<'button'>) {
  return (
    <Button
      type="button"
      size="sm"
      variant={variant === 'primary' || variant === 'danger' ? 'default' : 'outline'}
      {...props}
      className={cn(
        'h-[30px] rounded-[6px] px-3 text-[11.5px] shadow-none',
        variant === 'danger' && 'bg-[var(--err-ink)] text-white hover:opacity-90',
        props.className,
      )}
    />
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  busy,
  danger = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
}) {
  const { t: knowledgeT } = useTranslation(knowledgeMessages);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={title}
      width="w-[400px]"
      footer={
        <>
          <DialogButton onClick={onClose}>{knowledgeT('cancel')}</DialogButton>
          <DialogButton variant={danger ? 'danger' : 'primary'} loading={busy} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </DialogButton>
        </>
      }
    >
      <div className="text-[11.5px] leading-relaxed text-[var(--ink-soft)]">{body}</div>
    </ModalDialog>
  );
}

/** Reports a failed mutation as a Chinese error line plus the rollback note. */
export function mutationErrorText(actionLabel: string, error: unknown): string {
  return knowledgeT('valueFailedPreviousStateRestoredValue', {
    v0: actionLabel,
    v1: organizationErrorTextOf(error),
  });
}

export function NameField({
  label,
  value,
  onChange,
  onSubmit,
  placeholder,
  autoFocus,
  invalidReason,
  maxLength = 120,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  invalidReason?: string;
  maxLength?: number;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium text-[var(--muted-strong)]">{label}</span>
      <input
        value={value}
        autoFocus={autoFocus}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={invalidReason ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && onSubmit) {
            event.preventDefault();
            onSubmit();
          }
        }}
        className={cn(
          'h-8 rounded-[6px] border bg-panel px-2.5 text-[12px] text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--muted)]',
          invalidReason
            ? 'border-[var(--err-ink)]'
            : 'border-[var(--line)] focus:border-[var(--accent)]',
        )}
      />
      {invalidReason ? (
        <span className="text-[10.5px] text-[var(--err-ink)]">{invalidReason}</span>
      ) : null}
    </label>
  );
}
