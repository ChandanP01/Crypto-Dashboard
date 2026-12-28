import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
      aria-live="polite"
    >
      @for (toast of toastService.toasts(); track toast.id) {
        <div
          class="pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-md transition-all"
          style="background-color: var(--bg-secondary); border-color: var(--border-strong);"
          [class.border-emerald-500/50]="toast.variant === 'success'"
          [class.border-amber-500/50]="toast.variant === 'warning'"
          [class.border-rose-500/50]="toast.variant === 'error'"
          [class.border-sky-500/50]="toast.variant === 'info'"
        >
          <span
            class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
            [class.bg-emerald-400]="toast.variant === 'success'"
            [class.bg-amber-400]="toast.variant === 'warning'"
            [class.bg-rose-400]="toast.variant === 'error'"
            [class.bg-sky-400]="toast.variant === 'info'"
          ></span>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold" style="color: var(--text-primary);">
              {{ toast.title }}
            </p>
            <p class="mt-0.5 text-xs" style="color: var(--text-secondary);">
              {{ toast.message }}
            </p>
          </div>
          <button
            type="button"
            (click)="toastService.dismiss(toast.id)"
            class="rounded p-1 text-xs opacity-60 transition hover:opacity-100"
            style="color: var(--text-secondary);"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
}
