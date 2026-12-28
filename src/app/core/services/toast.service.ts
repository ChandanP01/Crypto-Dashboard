import { Injectable, signal } from '@angular/core';
import { ToastMessage } from '../models/crypto.models';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly _toasts = signal<ToastMessage[]>([]);
  readonly toasts = this._toasts.asReadonly();

  show(
    title: string,
    message: string,
    variant: ToastMessage['variant'] = 'info',
    durationMs = 4500,
  ): void {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const toast: ToastMessage = { id, title, message, variant, durationMs };
    this._toasts.update((list) => [...list.slice(-4), toast]);

    if (durationMs > 0) {
      setTimeout(() => this.dismiss(id), durationMs);
    }
  }

  dismiss(id: string): void {
    this._toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
