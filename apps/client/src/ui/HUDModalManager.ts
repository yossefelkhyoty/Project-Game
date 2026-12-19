/**
 * Central HUD modal coordinator.
 * Keeps `body.modal-open` synchronized across all UI modals (`MarketOS`,
 * `CashierUI`, `ShelfInspect`, `Settings`, `Help`, `Level`, `Rating`,
 * `ShiftSummary`, `RoleDrawer`, `Profile`, and `BigMap`) so background HUD
 * cards, floating `[E]` prompts, minimap, and keycap hints hide cleanly whenever
 * a dialog is active.
 */
class HUDModalManagerImpl {
  private sources = new Set<string>();

  public setOpen(sourceId: string, isOpen: boolean): void {
    if (isOpen) {
      this.sources.add(sourceId);
    } else {
      this.sources.delete(sourceId);
    }
    this.syncBodyClass();
  }

  public isAnyModalOpen(): boolean {
    return this.sources.size > 0;
  }

  public clearAll(): void {
    this.sources.clear();
    this.syncBodyClass();
  }

  private syncBodyClass(): void {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("modal-open", this.sources.size > 0);
  }
}

export const hudModalManager = new HUDModalManagerImpl();
