import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { Injectable, Injector, inject } from '@angular/core';
import { CommandPaletteComponent } from './command-palette.component';

@Injectable({ providedIn: 'root' })
export class CommandPaletteService {
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private overlayRef?: OverlayRef;

  open(): void {
    if (this.overlayRef?.hasAttached()) {
      this.close();
      return;
    }

    const positionStrategy = this.overlay
      .position()
      .global()
      .centerHorizontally()
      .top('12vh');

    this.overlayRef = this.overlay.create({
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-dark-backdrop',
      positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.block(),
    });

    this.overlayRef.backdropClick().subscribe(() => this.close());

    const portalInjector = Injector.create({
      providers: [{ provide: OverlayRef, useValue: this.overlayRef }],
      parent: this.injector,
    });

    const portal = new ComponentPortal(CommandPaletteComponent, null, portalInjector);
    this.overlayRef.attach(portal);
  }

  close(): void {
    this.overlayRef?.dispose();
    this.overlayRef = undefined;
  }
}
