'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

let listenerInstalled = false;
let lastAnnouncement = '';
const activeTimers = new WeakMap<HTMLElement, number>();
const stateCallbacks = new WeakMap<HTMLElement, (status: 'idle' | 'copied' | 'failed') => void>();

function reportCopyResult(button: HTMLElement, ok: boolean) {
  const tip = button.nextElementSibling as HTMLElement | null;
  const prevTimer = activeTimers.get(button);
  if (prevTimer) window.clearTimeout(prevTimer);

  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');

  let message = ok ? 'Copied' : 'Copy failed';
  // VoiceOver deduplicates identical sequential live-region strings
  if (message === lastAnnouncement) message += '\u00A0';
  lastAnnouncement = message;

  if (tip) tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  stateCallbacks.get(button)?.(ok ? 'copied' : 'failed');

  requestAnimationFrame(() => {
    if (tip) tip.textContent = message;
  });

  const timer = window.setTimeout(() => {
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    if (tip) tip.textContent = '';
    stateCallbacks.get(button)?.('idle');
  }, 2000);
  activeTimers.set(button, timer);
}

async function performCopy(button: HTMLElement, target: HTMLElement) {
  const text =
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
      ? target.value
      : target.innerText.trim();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    reportCopyResult(button, true);
  } catch {
    reportCopyResult(button, false);
  }
}

function ensureGlobalCopyListener() {
  if (listenerInstalled || typeof window === 'undefined') return;
  listenerInstalled = true;

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event: Event) => {
        const cmdEvent = event as Event & {
          command?: string;
          source?: HTMLElement | null;
        };
        if (
          cmdEvent.command === '--copy' &&
          cmdEvent.source instanceof HTMLElement &&
          cmdEvent.target instanceof HTMLElement
        ) {
          void performCopy(cmdEvent.source, cmdEvent.target);
        }
      },
      true
    );
  } else {
    document.addEventListener('click', (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const el = event.target as HTMLElement | null;
      const button = el?.closest('button[command="--copy"]') as HTMLElement | null;
      if (!button) return;
      const targetId = button.getAttribute('commandfor');
      if (!targetId) return;
      const target = document.getElementById(targetId);
      if (target) void performCopy(button, target);
    });
  }
}

interface CopyButtonProps {
  targetId: string;
  label: string;
  visibleText?: string;
  className?: string;
}

export function CopyButton({ targetId, label, visibleText, className = '' }: CopyButtonProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    ensureGlobalCopyListener();
    const btn = btnRef.current;
    if (!btn) return;
    stateCallbacks.set(btn, setStatus);
    return () => {
      stateCallbacks.delete(btn);
    };
  }, []);

  return (
    <span className="relative inline-flex items-center">
      <button
        ref={btnRef}
        type="button"
        {...({ command: '--copy', commandfor: targetId } as Record<string, string>)}
        aria-label={visibleText ? undefined : label}
        className={`inline-flex min-h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${className}`}
      >
        {status === 'copied' ? (
          <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {visibleText ? <span>{visibleText}</span> : null}
      </button>
      <span
        role="status"
        className={`pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-lg transition-opacity duration-150 ${
          status === 'idle'
            ? 'opacity-0'
            : status === 'copied'
              ? 'border-emerald-400/40 bg-emerald-950/95 text-emerald-200 opacity-100'
              : 'border-rose-400/40 bg-rose-950/95 text-rose-200 opacity-100'
        }`}
      />
    </span>
  );
}
