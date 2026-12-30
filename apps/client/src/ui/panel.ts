import {
  BUSINESSES,
  CHAOS_EVENTS,
  DEFAULT_UNLOCKED_CATEGORIES,
  EGYPTIAN_BILLS,
  MANAGER_DISPUTES,
  MARKETING_POST_PARTS,
  ROLES,
  SABER_QUOTES,
  SHOP_LEVEL_UNLOCKS,
  SUPPLIERS,
  applyCouponTotal,
  calcNeighborModifier,
  calcSafePurchaseCost,
  checkProductRestockCompatibility,
  getChapterForXp,
  getShopLevelInfo,
  isRivalLotId,
  normalizeInviteCode,
  type CharacterSkinId,
  type CityStoreLeaderboardEntry,
  type CityStoreSummary,
  type ElectricityBreakdown,
  type GlobalLeaderboardSort,
  type MultiplayerJoinMode,
  type ProjectJoinAlternative,
  type ProjectSummary,
  type StoreRatingBreakdown,
  type SupermarketLotId,
} from "@mashro3/shared";
import districtJson from "@mashro3/shared/district";
import type {
  BusinessType,
  CustomerOrder,
  CustomerSimSnapshot,
  DepartmentId,
  DistrictDefinition,
  FakkaRequestRecord,
  FurnitureKind,
  LedgerEntry,
  LiveTaskRecord,
  MissingCommentRecord,
  PlacedFurnitureRecord,
  PlotSnapshot,
  ProductMarketInsight,
  PublicChatMessage,
  RoleId,
  ShiftSummary,
  ThiefAlertRecord,
  WeeklyQuestRecord,
} from "@mashro3/shared/types";
import { net, type GroupInfo } from "../net";
import { audioManager } from "../audio/AudioManager";
import { hudModalManager } from "./HUDModalManager";
import { sfx } from "../audio/sfx";
import {
  renderEmptyPlotPreviewSvg,
  renderShopPreviewSvg,
} from "./clayArt";
import {
  formatDayClock,
  renderShelfInspectModal,
  type DeliveryView,
  type HeldBoxView,
  type ProductStateView,
  type SidewalkBoxView,
} from "./MarketModals";
import {
  characterSpriteUrl,
  directionalSpriteUrl,
  normalizeRotationIndex,
  renderCurrencyThumb,
  spriteUrl,
} from "../assets/supermarketSprites";
import { renderMarketOS } from "./MarketOS";
import { renderCashierUI } from "./CashierUI";
import { renderAuthScreen, renderProfileSetupModal } from "./AuthUI";
import { renderOnboardingGateUI, type OnboardingGateMode } from "./OnboardingGateUI";
import {
  isFullscreenActive,
  isTouchMobileViewport,
  onFullscreenStateChange,
  toggleAppFullscreen,
} from "./HUDLayout";
import { loadGuestSessionKeys, loadRememberedAuth } from "../services/ProjectPersistence";
import { renderProjectHub } from "./ProjectHubUI";
import { renderMainMenuUI } from "./MainMenuUI";
import { renderBuildModeUpgradeCard } from "../engine/FurnitureUpgradeSystem";
import { BOOMBOX_TRACK_LABELS, QUICK_EMOTES } from "../engine/InteractiveEvents";
import { renderJoinModeSelectorModal } from "./LobbyUI";
import { getShiftClosingBannerText } from "@mashro3/shared";
import { renderCompetitionLeaderboardModal, renderCompetitionPill } from "./CompetitionBoard";
import { renderPublicChat, renderPublicChatMessages, type ChatMessage } from "./PublicChatUI";
import { AlertBannerSystem } from "./AlertBannerSystem";

const district = districtJson as DistrictDefinition;

// Track recent toasts to prevent duplicates within 800ms
const recentToasts = new Map<string, number>();

export interface StreetPlayerSummary {
  sessionId: string;
  name: string;
  groupId: string;
  role: RoleId;
  x: number;
  y: number;
}

export interface CityJoinRequest {
  roomId?: string;
  cityRoomKey: string;
  joinMode: MultiplayerJoinMode;
  role: RoleId;
  targetStoreId?: string;
  lotId?: SupermarketLotId;
  project: ProjectSummary;
  isNewProject: boolean;
}

export interface UiHandlers {
  onJoinGame: (opts: {
    playerName: string;
    role: RoleId;
    inviteCode?: string;
    createGroupName?: string;
  }) => Promise<void>;
  onConnectLobby?: (opts: {
    playerName: string;
    role: RoleId;
    inviteCode?: string;
    createGroupName?: string;
  }) => Promise<boolean>;
  onRoleChange?: (role: RoleId) => void;
  onEnterWorld?: (role: RoleId) => void;
  onRentFocusPlot?: (plotId: string) => void;
  onEnterShop: (plot: PlotSnapshot) => void;
  onExitShop: () => void;
  onSendShopMsg: (type: string, data?: unknown) => void;
  onCameraPreset?: (preset: "checkout" | "shelves" | "fps" | "toggle_cam" | "toggle_iso") => void;
  onMenuViewChange?: (view: "cafe" | "diorama" | "rent" | "none") => void;
  onSpawnDeliveryBox?: () => void;
  onStartPlacement?: (kind: FurnitureKind) => void;
  onStartDecorPlacement?: (propId: string) => void;
  onToggleDecorGridSnap?: () => void;
  onFocusCheckout?: (active: boolean) => void;
  onCashierScanEffect?: (scannedMask?: number[]) => void;
  onToggleBuildMode?: () => void;
  onSelectBuildFurniture?: (furnitureId: string | null) => void;
  onRotatePlacement?: (deltaStep: number) => void;
  onCancelPlacement?: () => void;
  onSellHeldFurniture?: () => void;
  onLogoutToMenu?: () => void;
  onLaunchProject?: (project: ProjectSummary, isNewProject?: boolean) => Promise<void>;
  onLaunchCityJoin?: (req: CityJoinRequest) => Promise<void>;
  onVisitStore?: (storeId: string) => void;
  onSkipCinematic?: () => void;
  onSkinChange?: (skin: CharacterSkinId) => void;
  onLocateGridTarget?: (gx: number, gz: number) => { arrow: string; labelAr: string; offScreen: boolean };
}

export class GameUiController {
  private root: HTMLElement;
  private toastContainer: HTMLElement;
  private hoverEl: HTMLElement;
  private alertSystem: AlertBannerSystem;
  private handlers: UiHandlers;

  private joined = false;
  private mode: "street" | "shop" = "street";
  private authRestoring = Boolean(
    net.authToken || loadGuestSessionKeys().guestPlayerId || loadRememberedAuth(),
  );
  private lobbyScreen: "onboarding" | "main" | "auth" | "hub" | "join_friends" | "choose_project" | "choose_roles" | "rent_place" =
    net.authToken || loadGuestSessionKeys().guestPlayerId || loadRememberedAuth() ? "main" : "onboarding";
  private gateMode: OnboardingGateMode = "choose";
  private gateEmailDraft = "";
  private gateLoading = false;
  private gateError = "";
  private gateInfo = "";
  private resetToken = "";
  private authSkin: CharacterSkinId = net.selectedSkin || "manager";
  private authEmailMode: "login" | "register" = "login";
  private authLoading = false;
  private authError = "";
  private hubError = "";
  private hubCreatingSlotIdx: number | null = null;
  private hubNewShopName = "";
  private hubConfirmDeleteId: string | null = null;
  private startCreatingNew = false;
  private startError = "";
  private mmMobileTab: "projects" | "friends" | "leaderboard" = "projects";
  private mmSideTab: "friends" | "leaderboard" = "friends";
  private mmLeaderboardSort: GlobalLeaderboardSort = "cash";
  private mmFriendSearchDraft = "";
  private mmFriendMsg = "";
  private mmSocialLoading = false;
  private profileModalOpen = false;
  private profileDraftName = "";
  private profileDraftSkin: CharacterSkinId = "manager";
  private profileModalError = "";
  private lobbyDrawer: "none" | "profile" | "coop" | "settings" = "none";
  private lobbyDioramaPreview = false;
  private lobbyInviteCode = "";
  private joinCodeDraft = "";
  private urlJoinCode = "";
  private lobbyGroupName = "";
  private publicChatOpen = false;
  private publicChatDraft = "";
  private streetPlayers: StreetPlayerSummary[] = [];
  private selfSessionId = "";
  private selectedRentPlotId = "";
  private panelCollapsed = true;
  private tasksCollapsed = isTouchMobileViewport();
  private hudSettingsOpen = false;
  private helpOpen = false;
  private ratingPopoverOpen = false;
  private competitionBoardOpen = false;
  private cityLeaderboard: CityStoreLeaderboardEntry[] = [];
  private myStoreId = "store_lot_A";
  private viewingStoreId = "store_lot_A";
  private activeCityCode = "";
  private lobbyModeModal: {
    open: boolean;
    roomId?: string;
    inviteCode: string;
    cityRoomKey: string;
    cityName: string;
    stores: CityStoreSummary[];
    availableLots: SupermarketLotId[];
    joinMode: MultiplayerJoinMode;
    targetStoreId: string;
    selectedLotId: SupermarketLotId;
    lockedRivalLotId?: SupermarketLotId;
    competitiveProjectId: string;
    competitiveShopName: string;
    thiefModeEnabled?: boolean;
    loading: boolean;
    errorMsg: string;
    joinAlternatives: ProjectJoinAlternative[];
  } = {
    open: false,
    inviteCode: "",
    cityRoomKey: "",
    cityName: "الحي التجاري الكبير",
    stores: [],
    availableLots: ["lot_B", "lot_C", "lot_D"],
    joinMode: "coop",
    targetStoreId: "",
    selectedLotId: "lot_B",
    lockedRivalLotId: undefined,
    competitiveProjectId: "__new__",
    competitiveShopName: "",
    thiefModeEnabled: false,
    loading: false,
    errorMsg: "",
    joinAlternatives: [],
  };
  private activeTab: RoleId = "manager";
  private selectedPlot: PlotSnapshot | null = null;
  private plots: Record<string, PlotSnapshot> = {};
  private group: GroupInfo | null = null;
  private saberIdx = 0;

  // Shop live state mirror
  private shopState: Record<string, unknown> = {};
  private logs: string[] = [];
  private votes: Array<{ playerName: string; role: string; choice: string }> = [];
  private products: ProductStateView[] = [];
  private deliveries: DeliveryView[] = [];
  private sidewalkBoxes: SidewalkBoxView[] = [];
  private heldBox: HeldBoxView | null = null;
  private furniture: PlacedFurnitureRecord[] = [];
  private simCustomers: CustomerSimSnapshot[] = [];

  // Supermarket Simulator Interactive Modals
  private marketOsOpen = false;
  private levelUnlocksOpen = false;
  private levelUpBannerLevel: number | null = null;
  private marketOsTab: "orders" | "pricing" | "insights" | "furniture" | "decor" | "finance" = "orders";
  private marketOsDeptFilter: DepartmentId = "essentials";
  private marketOsCategoryFilter = "all";
  private marketOsHighlightFurniture: string | null = null;
  private pcCart: Record<string, number> = {};
  private cashierCustomerId: string | null = null;
  private cashierScannedIndices: number[] = [];
  private cashierScannedCount = 0;
  private cashierCombo = 0;
  private cashierComboPeak = 1;
  private cashierLastScanAt = 0;
  private cashierOpenedAt = 0;
  private cashierBagsPacked = 1;
  private cashierCashStack: number[] = [];
  private cashierCardStr = "";
  private cashierShake = false;
  private cinematicActive = false;
  private buildModeActive = false;
  private buildPlacementInfo: {
    active: boolean;
    kind: FurnitureKind | null;
    decorPropId?: string | null;
    gridSnap?: boolean;
    rotDeg: number;
    valid: boolean;
    moving?: boolean;
    selectedFurnitureId?: string | null;
    selectedFurnitureTier?: number;
  } = {
    active: false,
    kind: null,
    decorPropId: null,
    gridSnap: true,
    rotDeg: 0,
    valid: true,
    moving: false,
    selectedFurnitureId: null,
    selectedFurnitureTier: 1,
  };
  private activeFurnitureId: string | null = null;
  private draftPrices: Record<string, number> = {};
  private onboardingSkipped = false;
  private onboardingCollapsed = false;
  private onboardingSteps: Record<string, boolean> = {};

  // Render stability guards so live 250ms server ticks never break button clicks or inputs
  private isPointerDown = false;
  private pendingBgRender = false;
  private lastRenderAt = 0;
  private bgRenderTimer: number | null = null;
  private lastRenderedHtml = "";
  private lastHudStructSig = "";

  private shiftSummary: ShiftSummary | null = null;
  private dmReply = "";
  private postFeedback = "";

  // Ops haggling state
  private selectedSupplierId = SUPPLIERS[0].id;
  private haggleTries = 0;
  private haggleDiscount = 0;
  private haggleWalkedOut = false;

  // Marketing draft
  private mktPlatform = MARKETING_POST_PARTS.platforms[0].id;
  private mktContent = MARKETING_POST_PARTS.contents[0].id;
  private mktHashtag = MARKETING_POST_PARTS.hashtags[0].id;

  // Rent draft
  private rentBizType: Exclude<BusinessType, "empty"> = "cafe";
  private rentShopName = "";

  constructor(handlers: UiHandlers) {
    this.handlers = handlers;
    this.root = document.getElementById("ui-root")!;
    this.toastContainer = document.createElement("div");
    this.toastContainer.id = "toast-layer";
    this.toastContainer.className = "toast-container";
    document.body.appendChild(this.toastContainer);
    this.hoverEl = document.createElement("div");
    this.hoverEl.className = "hover-prompt";
    this.hoverEl.style.display = "none";
    document.body.appendChild(this.hoverEl);
    this.alertSystem = new AlertBannerSystem({
      onCatchThief: (customerId, playerThiefSessionId) => {
        if (playerThiefSessionId) {
          this.handlers.onSendShopMsg("catch_player_thief", { thiefSessionId: playerThiefSessionId });
        } else if (customerId) {
          this.handlers.onSendShopMsg("catch_shoplifter", { customerId });
        } else {
          this.handlers.onSendShopMsg("resolve_event");
        }
      },
      onFixBreaker: () => {
        this.handlers.onSendShopMsg("resolve_event");
      },
      onOpenMarketFinance: () => {
        this.openMarketOs("finance");
      },
      onGoOutFakka: (requestId) => {
        if (this.mode === "shop") {
          this.handlers.onExitShop();
        } else {
          this.handlers.onSendShopMsg("fulfill_fakka", { requestId });
        }
      },
    });
    const params = new URLSearchParams(window.location.search);
    const joinCode = normalizeInviteCode(params.get("join") || params.get("code") || "");
    if (joinCode && joinCode.length >= 4) {
      this.urlJoinCode = joinCode;
      this.lobbyInviteCode = joinCode;
      this.joinCodeDraft = joinCode;
      this.lobbyScreen = net.profile ? "hub" : "onboarding";
    }
    const resetToken = params.get("reset_token") || params.get("resetToken") || "";
    if (resetToken) {
      this.resetToken = resetToken;
      this.lobbyScreen = "onboarding";
      this.gateMode = "reset";
      this.gateInfo = "اكتب كلمة المرور الجديدة لحسابك.";
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("reset_token");
        cleanUrl.searchParams.delete("resetToken");
        window.history.replaceState({}, "", cleanUrl.toString());
      } catch {
        // ignore history errors
      }
    }
    onFullscreenStateChange(() => {
      if (this.joined) this.render();
    });
    this.root.addEventListener(
      "wheel",
      (e) => {
        const target = e.target as HTMLElement | null;
        if (
          document.body.classList.contains("modal-open") ||
          target?.closest?.(
            ".modal-backdrop, .mos-backdrop, .cui-backdrop, .competition-backdrop, .hub-canvas, .gate-backdrop, .auth-canvas, .clay-modal-scroll, .mos-scroll-body, .mm-scroll-body, .side-panel, .hud-settings-popover, .scrollable-panel",
          )
        ) {
          e.stopPropagation();
        }
      },
      { passive: true },
    );
    window.addEventListener("keydown", (e) => {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "SELECT") return;
      if (this.cashierCustomerId) {
        const cust = this.simCustomers.find((c) => c.id === this.cashierCustomerId);
        if (e.code === "Space") {
          e.preventDefault();
          const scanBtn = document.getElementById("btn-scan-next");
          if (scanBtn) scanBtn.click();
          else (document.getElementById("btn-confirm-cash") || document.getElementById("btn-confirm-card"))?.click();
          return;
        }
        if (cust?.paymentMethod === "cash") {
          if (/^Digit[1-6]$/.test(e.code)) {
            e.preventDefault();
            const bill = EGYPTIAN_BILLS[Number(e.code.replace("Digit", "")) - 1];
            if (bill) {
              sfx.playPaperRustle();
              this.cashierCashStack.push(bill);
              this.render();
            }
            return;
          }
          if (e.code === "Digit7") {
            e.preventDefault();
            sfx.playCoinClink();
            this.cashierCashStack.push(1);
            this.render();
            return;
          }
          if (e.code === "Backspace") {
            e.preventDefault();
            if (this.cashierCashStack.length > 0) {
              sfx.playPop();
              this.cashierCashStack.pop();
              this.render();
            }
            return;
          }
        } else if (cust?.paymentMethod === "card") {
          if (/^(Digit|Numpad)[0-9]$/.test(e.code)) {
            e.preventDefault();
            const d = e.code.slice(-1);
            if (this.cashierCardStr.length < 7) {
              sfx.playBeep();
              this.cashierCardStr += d;
              this.render();
            }
            return;
          }
          if (e.code === "Period" || e.code === "NumpadDecimal") {
            e.preventDefault();
            if (!this.cashierCardStr.includes(".") && this.cashierCardStr.length < 7) {
              sfx.playBeep();
              this.cashierCardStr = (this.cashierCardStr || "0") + ".";
              this.render();
            }
            return;
          }
          if (e.code === "Backspace") {
            e.preventDefault();
            sfx.playBeep();
            this.cashierCardStr = this.cashierCardStr.slice(0, -1);
            this.render();
            return;
          }
        }
        if (e.code === "Enter") {
          e.preventDefault();
          (document.getElementById("btn-confirm-cash") || document.getElementById("btn-confirm-card"))?.click();
          return;
        }
        if (e.code === "Escape") {
          this.cashierCustomerId = null;
          this.handlers.onSendShopMsg("claim_cashier_customer", { customerId: "" });
          this.handlers.onFocusCheckout?.(false);
          this.render();
          return;
        }
      }
      if (e.code === "KeyH" && this.joined) {
        this.panelCollapsed = !this.panelCollapsed;
        this.render();
      }
      if (e.code === "F1" && this.joined) {
        e.preventDefault();
        this.helpOpen = !this.helpOpen;
        this.render();
      }
      if (e.code === "Escape" && this.joined) {
        let closed = false;
        if (this.activeFurnitureId) {
          this.activeFurnitureId = null;
          closed = true;
        }
        if (this.marketOsOpen) {
          this.marketOsOpen = false;
          closed = true;
        }
        if (this.hudSettingsOpen) {
          this.hudSettingsOpen = false;
          closed = true;
        }
        if (this.levelUnlocksOpen) {
          this.levelUnlocksOpen = false;
          closed = true;
        }
        if (this.ratingPopoverOpen) {
          this.ratingPopoverOpen = false;
          closed = true;
        }
        if (this.competitionBoardOpen) {
          this.competitionBoardOpen = false;
          closed = true;
        }
        if (this.helpOpen) {
          this.helpOpen = false;
          closed = true;
        }
        if (closed) {
          this.render();
          return;
        }
      }
    });
    window.addEventListener("pointerdown", () => {
      this.isPointerDown = true;
    });
    const releasePointer = () => {
      if (!this.isPointerDown) return;
      this.isPointerDown = false;
      if (this.pendingBgRender) {
        this.pendingBgRender = false;
        window.setTimeout(() => this.scheduleStateRender(), 90);
      }
    };
    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);
    this.root.addEventListener("focusout", () => {
      if (this.pendingBgRender) {
        window.setTimeout(() => {
          if (!this.hasFocusedInput()) {
            this.pendingBgRender = false;
            this.scheduleStateRender();
          }
        }, 100);
      }
    });
    this.render();
  }

  private hasFocusedInput(): boolean {
    const active = document.activeElement;
    return Boolean(
      active &&
        this.root.contains(active) &&
        (active.tagName === "INPUT" || active.tagName === "SELECT" || active.tagName === "TEXTAREA"),
    );
  }

  private computeHudStructSig(): string {
    if (!this.joined) return "lobby";
    const s = this.shopState;
    const publicChat = (s.publicChat as PublicChatMessage[] | undefined) || [];
    const lastChatId = publicChat.length > 0 ? publicChat[publicChat.length - 1]?.id || "" : "";
    let queuedCount = 0;
    let checkingOutCount = 0;
    for (const c of this.simCustomers) {
      if (c.state === "queued") queuedCount += 1;
      else if (c.state === "checking_out") checkingOutCount += 1;
    }
    const deliveryTimerSig = this.marketOsOpen
      ? this.deliveries.map((d) => `${d.id}:${Math.max(0, Math.ceil(d.secondsLeft))}`).join(",")
      : "";
    return [
      this.mode,
      this.cinematicActive,
      this.panelCollapsed,
      this.tasksCollapsed,
      this.marketOsOpen,
      this.publicChatOpen,
      `${publicChat.length}:${lastChatId}`,
      this.cashierCustomerId || "",
      this.activeFurnitureId || "",
      this.competitionBoardOpen,
      Boolean(this.shiftSummary),
      this.buildModeActive,
      this.hudSettingsOpen,
      this.helpOpen,
      this.levelUnlocksOpen,
      this.ratingPopoverOpen,
      Boolean(s.shopOpen),
      Boolean(s.isClosing),
      Boolean(s.thiefModeEnabled),
      Boolean(s.requestingFakka),
      Boolean(s.isThief),
      Number(s.orderBanShiftsLeft || 0),
      Number(s.marketingBoostSecondsLeft || 0) > 0,
      Number(s.level || 1),
      this.simCustomers.length,
      `${queuedCount}:${checkingOutCount}`,
      this.deliveries.length,
      deliveryTimerSig,
      this.sidewalkBoxes.length,
      this.heldBox?.productId || "",
      this.heldBox?.units ?? 0,
      this.logs[0] || "",
      this.cityLeaderboard.length,
    ].join("|");
  }

  private patchLiveHudStats(): boolean {
    if (!this.joined || this.cinematicActive) return false;
    const cashEl = document.getElementById("hud-cash-val");
    if (!cashEl) return false;
    const cash = Number(this.shopState.cash ?? this.group?.cash ?? 5000);
    const rep = Number(this.shopState.reputation ?? this.group?.reputation ?? 25);
    const hype = Number(this.shopState.hype ?? this.group?.hype ?? 15);
    cashEl.textContent = `${cash.toLocaleString("en-US")} ج.م`;
    const repEl = document.getElementById("hud-rep-val");
    if (repEl) repEl.textContent = String(rep);
    const hypeEl = document.getElementById("hud-hype-val");
    if (hypeEl) hypeEl.textContent = String(hype);
    const openEl = document.getElementById("hud-open-label");
    if (openEl) {
      openEl.textContent = this.shopState.shopOpen
        ? `مفتوح · ${formatDayClock(Number(this.shopState.dayClockMinutes || 540))}`
        : this.shopState.isClosing
          ? `إغلاق (${this.simCustomers.length})`
          : "مغلق";
    }
    const boostEl = document.getElementById("hud-boost-val");
    if (boostEl) {
      boostEl.textContent = `${Math.max(0, Math.min(60, Math.round(Number(this.shopState.marketingBoostSecondsLeft ?? 0) || 0)))}ث`;
    }
    this.syncCriticalAlerts();
    return true;
  }

  private scheduleStateRender() {
    if (this.isPointerDown || this.hasFocusedInput()) {
      this.pendingBgRender = true;
      return;
    }
    const sig = this.computeHudStructSig();
    if (this.joined && sig === this.lastHudStructSig && this.patchLiveHudStats()) {
      return;
    }
    const elapsed = performance.now() - this.lastRenderAt;
    if (elapsed < 650) {
      if (this.bgRenderTimer === null) {
        this.bgRenderTimer = window.setTimeout(() => {
          this.bgRenderTimer = null;
          this.scheduleStateRender();
        }, 660 - elapsed);
      }
      return;
    }
    this.render();
  }

  private setRootHtml(html: string): boolean {
    if (html === this.lastRenderedHtml) return false;
    const scrollSelectors = [
      ".mos-scroll-body",
      ".clay-modal-scroll",
      ".side-panel",
      ".right-stack",
      ".mm-scroll-body",
      ".competition-list",
    ];
    const savedScroll = new Map<string, number>();
    for (const sel of scrollSelectors) {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (el && el.scrollTop > 0) savedScroll.set(sel, el.scrollTop);
    }
    this.lastRenderedHtml = html;
    this.lastRenderAt = performance.now();
    this.root.innerHTML = html;
    for (const [sel, top] of savedScroll.entries()) {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (el) el.scrollTop = top;
    }
    return true;
  }

  public setHoverPrompt(text: string) {
    if (!text) {
      this.hoverEl.style.display = "none";
      return;
    }
    this.hoverEl.textContent = text;
    this.hoverEl.style.display = "block";
  }

  public showToast(text: string, type: "info" | "success" | "warning" | "error" = "info") {
    const key = `${type}:${text}`;
    const lastShow = recentToasts.get(key) || 0;
    const now = Date.now();
    // If same text+type shown within last 800ms, don't show again
    if (now - lastShow < 800) return;
    recentToasts.set(key, now);

    const el = document.createElement("div");
    el.className = `toast-item ${type}`;
    const span = document.createElement("span");
    span.textContent = text;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close-btn";
    closeBtn.textContent = "✕";
    closeBtn.title = "إغلاق";
    closeBtn.onclick = () => el.remove();
    el.append(span, closeBtn);
    this.toastContainer.appendChild(el);
    if (type === "error") sfx.playAlert();
    else if (type === "success") sfx.playSuccess();
    setTimeout(() => {
      if (el.isConnected) el.remove();
    }, 3500);
  }

  public refreshLobby() {
    if (!this.joined) {
      this.renderLobby();
    }
  }

  public setJoined(joined: boolean) {
    this.joined = joined;
    this.activeTab = net.role;
    this.render();
  }

  public setCinematicActive(active: boolean) {
    this.cinematicActive = active;
    this.render();
  }

  public setMode(mode: "street" | "shop") {
    this.mode = mode;
    this.shiftSummary = null;
    this.render();
  }

  /** Mobile opens with the shop panel tucked away so it does not cover play. */
  public setPanelCollapsed(collapsed: boolean) {
    if (this.panelCollapsed === collapsed) return;
    this.panelCollapsed = collapsed;
    if (this.joined) this.render();
  }

  public setGroup(g: GroupInfo) {
    this.group = g;
    this.scheduleStateRender();
  }

  public setStreetPlayers(players: StreetPlayerSummary[], selfId: string) {
    this.streetPlayers = players;
    this.selfSessionId = selfId;
    if (!this.joined && (this.lobbyScreen === "join_friends" || this.lobbyScreen === "choose_roles")) {
      this.scheduleStateRender();
    }
  }

  public setPlots(plots: Record<string, PlotSnapshot>) {
    this.plots = plots;
    if (this.selectedPlot && plots[this.selectedPlot.id]) {
      this.selectedPlot = plots[this.selectedPlot.id];
    }
    if (!this.selectedRentPlotId || plots[this.selectedRentPlotId]?.businessType !== "empty") {
      const firstEmpty = Object.values(plots).find((p) => p.businessType === "empty");
      if (firstEmpty) {
        this.selectedRentPlotId = firstEmpty.id;
        if (!this.joined && this.lobbyScreen === "rent_place") {
          this.handlers.onRentFocusPlot?.(firstEmpty.id);
        }
      }
    }
    if (this.joined || this.lobbyScreen === "rent_place") {
      this.scheduleStateRender();
    }
  }

  public setSelectedPlot(plot: PlotSnapshot | null) {
    this.selectedPlot = plot;
    if (plot) {
      sfx.playPop();
      if (this.joined && this.mode === "street") {
        this.panelCollapsed = false;
      }
    }
    if (!this.joined && this.lobbyScreen === "rent_place" && plot && plot.businessType === "empty") {
      this.selectedRentPlotId = plot.id;
      this.handlers.onRentFocusPlot?.(plot.id);
    }
    this.render();
  }

  private async ensureLobbyConnected(createGroupName?: string) {
    if (!this.handlers.onConnectLobby) return false;
    return this.handlers.onConnectLobby({
      playerName: net.playerName || "يوسف",
      role: net.role,
      inviteCode: createGroupName ? undefined : this.lobbyInviteCode || "MASH33",
      createGroupName,
    });
  }

  public updateCityCompetitionState(opts: {
    leaderboard: CityStoreLeaderboardEntry[];
    myStoreId: string;
    viewingStoreId: string;
    cityRoomKey?: string;
  }) {
    this.cityLeaderboard = opts.leaderboard;
    this.myStoreId = opts.myStoreId || "store_lot_A";
    this.viewingStoreId = opts.viewingStoreId || this.myStoreId;
    if (opts.cityRoomKey) {
      this.activeCityCode = normalizeInviteCode(opts.cityRoomKey) || opts.cityRoomKey;
    }
    this.scheduleStateRender();
  }

  public updateShopSnapshot(
    snapshot: Record<string, unknown>,
    _orders: CustomerOrder[],
    logs: string[],
    votes: Array<{ playerName: string; role: string; choice: string }>,
    extended?: {
      products: ProductStateView[];
      deliveries: DeliveryView[];
      sidewalkBoxes: SidewalkBoxView[];
      heldBox: HeldBoxView | null;
      furniture: PlacedFurnitureRecord[];
      simCustomers: CustomerSimSnapshot[];
    },
  ) {
    this.shopState = snapshot;
    this.logs = logs;
    this.votes = votes;
    if (this.joined) this.syncPublicChatList();
    if (extended) {
      this.products = extended.products;
      this.deliveries = extended.deliveries;
      this.sidewalkBoxes = extended.sidewalkBoxes;
      this.heldBox = extended.heldBox;
      this.furniture = extended.furniture;
      this.simCustomers = extended.simCustomers;
      if (this.cashierCustomerId && !this.simCustomers.some((c) => c.id === this.cashierCustomerId)) {
        this.cashierCustomerId = null;
        this.handlers.onFocusCheckout?.(false);
      }
    }
    this.updateOnboardingProgress();
    this.scheduleStateRender();
  }

  private syncPublicChatList() {
    if (!this.publicChatOpen) return;
    const listEl = document.getElementById("public-chat-list");
    if (!listEl) return;
    const messages = (this.shopState.publicChat as ChatMessage[] | undefined) || [];
    const nearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 56;
    listEl.innerHTML = renderPublicChatMessages(messages);
    if (nearBottom) listEl.scrollTop = listEl.scrollHeight;
  }

  private updateOnboardingProgress() {
    const serverSteps = (this.shopState.onboardingSteps as Record<string, boolean> | undefined) || {};
    this.onboardingSteps = {
      order: Boolean(serverSteps.order),
      pickup: Boolean(serverSteps.pickup),
      stock: Boolean(serverSteps.stock),
      open: Boolean(serverSteps.open),
      checkout: Boolean(serverSteps.checkout),
    };
    if (typeof this.shopState.onboardingSkipped === "boolean") {
      this.onboardingSkipped = this.shopState.onboardingSkipped;
    }
  }

  public setBuildMode(active: boolean) {
    this.buildModeActive = active;
    if (!active) {
      this.buildPlacementInfo = { active: false, kind: null, rotDeg: 0, valid: true, moving: false };
    }
    this.render();
  }

  public showLevelUpBanner(level: number) {
    this.levelUpBannerLevel = level;
    this.render();
    window.setTimeout(() => {
      if (this.levelUpBannerLevel === level) {
        this.levelUpBannerLevel = null;
        this.render();
      }
    }, 4500);
  }

  public setBuildPlacementInfo(info: {
    active: boolean;
    kind: FurnitureKind | null;
    rotDeg: number;
    valid: boolean;
    moving?: boolean;
    selectedFurnitureId?: string | null;
    selectedFurnitureTier?: number;
  }) {
    const changed =
      this.buildPlacementInfo.active !== info.active ||
      this.buildPlacementInfo.kind !== info.kind ||
      this.buildPlacementInfo.rotDeg !== info.rotDeg ||
      this.buildPlacementInfo.valid !== info.valid ||
      Boolean(this.buildPlacementInfo.moving) !== Boolean(info.moving) ||
      this.buildPlacementInfo.selectedFurnitureId !== info.selectedFurnitureId ||
      this.buildPlacementInfo.selectedFurnitureTier !== info.selectedFurnitureTier;
    this.buildPlacementInfo = info;
    if (changed) this.scheduleStateRender();
  }

  public async refreshMainMenuSocialData(force = false) {
    if (!net.profile) return;
    if (this.mmSocialLoading && !force) return;
    this.mmSocialLoading = true;
    try {
      await Promise.all([
        net.fetchProjects(),
        net.fetchFriends(),
        net.fetchGlobalLeaderboard(this.mmLeaderboardSort),
      ]);
      if (!this.joined && this.lobbyScreen === "main") {
        this.renderLobby();
      }
    } finally {
      this.mmSocialLoading = false;
    }
  }

  public onSessionRestored(restored: boolean) {
    this.authRestoring = false;
    if (this.gateMode === "reset" && this.resetToken) {
      // A password-reset link is open — keep the reset screen on top even if a session was restored
      this.lobbyScreen = "onboarding";
      this.renderLobby();
      return;
    }
    if (restored && net.profile) {
      this.lobbyScreen = "main";
      this.renderLobby();
      void this.refreshMainMenuSocialData(true);
      if (this.lobbyInviteCode && !this.joined) {
        void this.openCityJoinModeSelector(this.lobbyInviteCode, "main");
      }
    } else if (!net.profile && !this.joined) {
      this.lobbyScreen = "onboarding";
      this.gateMode = "choose";
      this.renderLobby();
    }
  }

  private logoutAndOpenGate() {
    net.logoutAuth();
    this.authRestoring = false;
    this.profileModalOpen = false;
    this.lobbyDrawer = "none";
    this.gateMode = "choose";
    this.gateError = "";
    this.gateInfo = "";
    this.resetToken = "";
    this.lobbyScreen = "onboarding";
    this.renderLobby();
  }

  public returnToMainMenu() {
    this.joined = false;
    this.mode = "street";
    this.lobbyScreen = "main";
    this.cashierCustomerId = null;
    this.marketOsOpen = false;
    this.activeFurnitureId = null;
    this.shiftSummary = null;
    this.buildModeActive = false;
    this.competitionBoardOpen = false;
    this.hudSettingsOpen = false;
    this.helpOpen = false;
    this.publicChatOpen = false;
    this.publicChatDraft = "";
    this.lobbyInviteCode = this.urlJoinCode;
    this.joinCodeDraft = this.urlJoinCode;
    this.render();
    void this.refreshMainMenuSocialData(true);
  }

  public triggerCashierError() {
    sfx.playBuzzer();
    this.cashierShake = true;
    this.render();
    window.setTimeout(() => {
      this.cashierShake = false;
      this.scheduleStateRender();
    }, 420);
  }

  private isVisitorMode(): boolean {
    return (
      this.mode === "shop" &&
      Boolean(this.viewingStoreId && this.myStoreId && this.viewingStoreId !== this.myStoreId)
    );
  }

  public openMarketOs(tab?: "orders" | "pricing" | "insights" | "furniture" | "decor" | "finance") {
    if (this.isVisitorMode()) {
      this.showToast("👀 وضع الزيارة — للمشاهدة فقط! ارجع لمحلك لفتح MarketOS.", "info");
      return;
    }
    if (tab) this.marketOsTab = tab;
    this.marketOsOpen = true;
    this.render();
  }

  public resetOnboardingLocal() {
    this.onboardingSkipped = false;
    this.onboardingSteps = {};
    this.shiftSummary = null;
    this.render();
  }

  public openCashier(customerId?: string) {
    if (this.isVisitorMode()) {
      this.showToast("👀 وضع الزيارة — للمشاهدة فقط! لا يمكنك استخدام كاشير المنافس.", "info");
      return;
    }
    const waiting = this.simCustomers
      .filter((c) => c.state === "queued" || c.state === "checking_out")
      .sort((a, b) => {
        if (a.state === "checking_out" && b.state !== "checking_out") return -1;
        if (b.state === "checking_out" && a.state !== "checking_out") return 1;
        return 0;
      });
    const requested = customerId
      ? this.simCustomers.find((c) => c.id === customerId)
      : undefined;
    const target =
      requested && requested.cartItems.length > 0
        ? requested
        : waiting.find((c) => c.cartItems.length > 0) ||
          waiting[0] ||
          this.simCustomers.find((c) => c.cartItems.length > 0 && c.state !== "leaving");
    if (!target) {
      const anyShopping = this.simCustomers.some((c) => c.state === "shopping");
      this.showToast(
        anyShopping
          ? "🛒 الزباين لسه بيتسوقوا — استنى ثواني يوصلوا الكاشير!"
          : "مفيش زباين عند الكاشير دلوقتي! افتح المحل الأول 🟢",
        "info",
      );
      return;
    }
    // Close competing overlays so the cashier modal is visible and responsive immediately.
    this.marketOsOpen = false;
    this.activeFurnitureId = null;
    this.competitionBoardOpen = false;
    this.helpOpen = false;
    this.levelUnlocksOpen = false;
    this.ratingPopoverOpen = false;
    this.shiftSummary = null;
    this.cashierCustomerId = target.id;
    this.cashierScannedIndices = [];
    this.cashierScannedCount = 0;
    this.cashierCombo = 0;
    this.cashierComboPeak = 1;
    this.cashierLastScanAt = 0;
    this.cashierOpenedAt = performance.now();
    this.cashierBagsPacked = 1;
    this.cashierCashStack = [];
    this.cashierCardStr = "";
    this.cashierShake = false;
    this.handlers.onSendShopMsg("claim_cashier_customer", { customerId: target.id });
    this.handlers.onFocusCheckout?.(true);
    this.render();
  }

  public openFurnitureModal(furnitureId: string) {
    this.activeFurnitureId = furnitureId;
    this.render();
  }

  public showShiftSummary(summary: ShiftSummary) {
    this.shiftSummary = summary;
    sfx.playSuccess();
    this.render();
  }

  public setMarketingFeedback(postMsg: string, dmMsg: string) {
    if (postMsg) this.postFeedback = postMsg;
    if (dmMsg) this.dmReply = dmMsg;
    this.render();
  }

  private render() {
    if (!this.joined) {
      this.alertSystem.clear();
      audioManager.setShopMusicActive(false);
      audioManager.setDucked(false);
      document.body.classList.remove("hud-panel-open");
      hudModalManager.setOpen("panel_modal", false);
      this.renderLobby();
      return;
    }

    audioManager.setShopMusicActive(
      this.mode === "shop" &&
        (Boolean(this.shopState.shopOpen) || Boolean(this.shopState.isClosing)) &&
        !this.cinematicActive,
    );
    audioManager.setDucked(Boolean(this.cashierCustomerId || this.marketOsOpen));

    if (this.cinematicActive) {
      document.body.classList.remove("hud-panel-open");
      hudModalManager.setOpen("panel_modal", false);
      this.root.innerHTML = `
        <div style="position:fixed; inset:0; pointer-events:none; display:flex; flex-direction:column; justify-content:space-between; align-items:center; padding:26px 28px; z-index:45;">
          <div class="clay-card" style="pointer-events:auto; background:linear-gradient(135deg, rgba(255,248,232,0.96), rgba(242,228,203,0.96)); border:2.5px solid #E8B04B; padding:12px 26px; border-radius:22px; text-align:center; box-shadow:0 16px 36px rgba(31,75,79,0.22);">
            <div style="font-size:20px; font-weight:900; color:#1F4B4F;">🎉 افتتاح رسمي! مبروك مشروعكم الجديد 🎉</div>
            <div style="font-size:12.5px; font-weight:800; color:#C4623F; margin-top:3px;">${this.group?.name || "سوبر ماركت الصحاب"} — جولة الافتتاح الكبير</div>
          </div>
          <div style="width:100%; display:flex; justify-content:flex-end;">
            <button class="clay-btn btn-coral interactive" id="btn-skip-cinematic" style="pointer-events:auto; font-size:13.5px; padding:9px 20px; border-radius:16px; box-shadow:0 8px 20px rgba(0,0,0,0.18);">
              ⏭️ تخطي العرض (Skip)
            </button>
          </div>
        </div>
      `;
      document.getElementById("btn-skip-cinematic")?.addEventListener("click", () => {
        audioManager.playClick();
        this.handlers.onSkipCinematic?.();
      });
      return;
    }
    // Lets the touch-control CSS hide the action buttons while the shop panel
    // is expanded, so the two never draw on top of each other on tablets.
    document.body.classList.toggle("hud-panel-open", !this.panelCollapsed);

    const cash = Number(this.shopState.cash ?? this.group?.cash ?? 5000);
    const rep = Number(this.shopState.reputation ?? this.group?.reputation ?? 25);
    const hype = Number(this.shopState.hype ?? this.group?.hype ?? 15);
    const xp = Number(this.shopState.xp ?? this.group?.xp ?? 0);
    const marketingBoostSecondsLeft = Math.max(
      0,
      Math.min(60, Math.round(Number(this.shopState.marketingBoostSecondsLeft ?? 0) || 0)),
    );
    const weeklyQuests = (this.shopState.weeklyQuests as WeeklyQuestRecord[] | undefined) || [];
    const missingComments = (this.shopState.missingComments as MissingCommentRecord[] | undefined) || [];
    const publicChatMessages = (this.shopState.publicChat as ChatMessage[] | undefined) || [];
    const chapter = getChapterForXp(xp);
    const lvlInfo = getShopLevelInfo(xp);
    const shopLevel = Math.max(Number(this.shopState.level || 1), lvlInfo.level);

    const myOwnedPlot = Object.values(this.plots).find((p) => p.groupId === this.group?.id);

    const activeRole = ROLES[net.role] || ROLES.manager;
    const inviteCode =
      this.activeCityCode ||
      net.activeProject?.cityRoomKey ||
      net.activeProject?.inviteCode ||
      this.group?.inviteCode ||
      "MASH33";
    const isFullscreen = isFullscreenActive();

    const html = `
      <div class="top-hud">
        <!-- TOP-LEFT ISLAND: Crown Level & XP bar directly above 188px Minimap -->
        <div class="hud-island-left">
          <button class="hud-clay-pill" id="btn-level-unlocks" title="${chapter.titleAr} — عرض مميزات ومكافآت المستويات" style="width:186px; justify-content:space-between; padding:3px 8px; cursor:pointer; border-color:#E8B04B;">
            <img src="${spriteUrl("emote_crown")}" alt="Level" style="width:19px; height:19px; object-fit:contain;" />
            <div style="flex:1; text-align:right; line-height:1.15;">
              <div style="display:flex; justify-content:space-between; font-weight:900; font-size:11.5px; color:#1F4B4F;">
                <span>مستوى ${shopLevel}</span>
                <small style="font-size:9.5px; color:#C4623F;">${lvlInfo.isMax ? "MAX" : `${xp}/${lvlInfo.nextLevelXp}`}</small>
              </div>
              <div style="width:100%; height:6px; background:rgba(31,75,79,0.14); border-radius:99px; overflow:hidden; margin-top:2px;">
                <div style="width:${lvlInfo.progressPct}%; height:100%; background:linear-gradient(90deg, #7FBFB0, #E8B04B); border-radius:99px; transition:width .35s ease;"></div>
              </div>
            </div>
          </button>
        </div>

        <!-- TOP-CENTER ISLAND: Separate Cozy Clay Pills (Cash, Rep, Hype, Open/Close Switch) -->
        <div class="hud-island-center">
          <div class="hud-clay-pill" title="الخزنة" style="background:#FFF8E3; border-color:rgba(232,176,75,0.45);">
            ${renderCurrencyThumb(1, 17)}
            <b id="hud-cash-val" style="color:#6a3d10;">${cash.toLocaleString("en-US")} ج.م</b>
          </div>
          <div class="hud-clay-pill" title="السمعة">
            <span>⭐</span>
            <b id="hud-rep-val">${rep}</b>
          </div>
          ${
            this.mode === "shop"
              ? `<button class="hud-clay-pill interactive" id="btn-star-rating" title="تقييم تنسيق وديكور المحل — اضغط للتفاصيل" style="cursor:pointer; background:#FFF8E3; border-color:rgba(232,176,75,0.55);">
                   <span>🌟</span>
                   <b style="color:#8a5209;">${Number(this.shopState.starRating || 3.2).toFixed(1)} / 5.0</b>
                 </button>`
              : ""
          }
          <div class="hud-clay-pill" title="الهايب والحماس">
            <span>⚡</span>
            <b id="hud-hype-val" style="color:#b53d2a;">${hype}</b>
          </div>
          ${renderCompetitionPill(this.cityLeaderboard, this.myStoreId, marketingBoostSecondsLeft)}
          ${
            marketingBoostSecondsLeft > 0
              ? `<div class="hud-clay-pill" title="عداد حملة التسويق النشطة" style="background:#FFF1EE; border-color:#F07A5B; color:#b53d2a;">
                   <span>🔥</span>
                   <b id="hud-boost-val">${marketingBoostSecondsLeft}ث</b>
                 </div>`
              : ""
          }
          ${
            Boolean(this.shopState.isCityHost)
              ? `<button class="hud-clay-pill interactive" id="btn-hud-toggle-thief" title="تشغيل/إيقاف مود الحرامي للغرفة" style="cursor:pointer; background:${this.shopState.thiefModeEnabled ? "#ffe4e0" : "#FFF8EB"}; border-color:${this.shopState.thiefModeEnabled ? "#d94c3d" : "rgba(31,75,79,0.2)"}; color:${this.shopState.thiefModeEnabled ? "#9e1f16" : "#1F4B4F"};">
                   <span>🕵️</span>
                   <b>${this.shopState.thiefModeEnabled ? "الحرامي: شغال" : "الحرامي: مقفول"}</b>
                 </button>`
              : this.shopState.thiefModeEnabled
                ? `<div class="hud-clay-pill" title="مود الحرامي شغال في المدينة" style="background:#ffe4e0; border-color:#d94c3d; color:#9e1f16;">
                     <span>🕵️</span>
                     <b>الحرامي شغال</b>
                   </div>`
                : ""
          }
          <button class="hud-clay-pill interactive" id="btn-hud-fakka" title="طلب فكة 100 ج.م أو إلغاء الطلب" style="cursor:pointer; background:${this.shopState.requestingFakka ? "#FFF3D6" : "#FFF8EB"}; border-color:${this.shopState.requestingFakka ? "#E8B04B" : "rgba(31,75,79,0.2)"}; color:#7a4806;">
            <span>🪙</span>
            <b>${this.shopState.requestingFakka ? "لغى الفكة ✕" : "عايز فكة"}</b>
          </button>
          ${
            Number(this.shopState.orderBanShiftsLeft || 0) > 0
              ? `<div class="hud-clay-pill" title="حظر طلب بضاعة بسبب السرقة المتكررة" style="background:#ffe4e0; border-color:#d94c3d; color:#9e1f16;">
                   <span>🚫</span>
                   <b>حظر طلب: ${Number(this.shopState.orderBanShiftsLeft)} شيفت</b>
                 </div>`
              : ""
          }
          ${
            Boolean(this.shopState.isThief)
              ? `<div class="hud-clay-pill" title="اهرب بالكرتونة لمحلك!" style="background:#D94B43; border-color:#FFE2DC; color:#FFF9F2;">
                   <span>🚨</span>
                   <b>معاك مسروقات — اهرب لمحلك!</b>
                 </div>`
              : ""
          }
          ${
            this.mode === "shop"
              ? `<button class="hud-open-switch ${this.shopState.shopOpen ? "is-open" : "is-closed"}" id="btn-toggle-open" title="تبديل مفتوح / مغلق" style="${this.shopState.isClosing ? "background:linear-gradient(135deg,#C4623F,#E8B04B); color:#FFF8E8;" : ""}">
                   <span class="hud-open-knob">${this.shopState.shopOpen ? "✓" : this.shopState.isClosing ? "⏰" : "✕"}</span>
                   <span id="hud-open-label">${this.shopState.shopOpen ? `مفتوح · ${formatDayClock(Number(this.shopState.dayClockMinutes || 540))}` : this.shopState.isClosing ? `إغلاق (${this.simCustomers.length})` : "مغلق"}</span>
                 </button>`
              : ""
          }
        </div>

        <!-- TOP-RIGHT ISLAND: Shared City Code Capsule + Compact Ping Pill + Fullscreen & Utility Buttons -->
        <div class="hud-island-right">
          <button class="hud-brand interactive" id="btn-copy-invite-url" title="انسخ كود المدينة المشترك لدعوة أصدقائك (كود: ${inviteCode})" style="cursor:pointer;">
            <img src="/assets/logo-icon.svg" alt="المشروع" />
            <span style="font-weight:900; font-size:12.5px; color:var(--teal); max-width:130px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
              ${this.group?.name || "المشروع"}
            </span>
            <span class="badge" style="font-size:10px; padding:1px 7px; background:#E8B04B; color:#2b1c04;">🔑 كود المدينة: ${inviteCode}</span>
          </button>

          <!-- Color dot for connection quality (moved from main display) -->
          <div id="hud-ping-pill" class="hud-ping-pill" title="جودة الاتصال بالسيرفر" style="width:22px; padding:3px 4px;">
            <span style="display:inline-block;width:7px;height:7px;border-radius:999px;background:#7FBFB0;flex-shrink:0;"></span>
          </div>
          <button class="hud-fullscreen-btn ${isFullscreen ? "active" : ""}" id="btn-hud-fullscreen" title="تبديل ملء الشاشة">${isFullscreen ? "✕ خروج ملء" : "⛶ ملء الشاشة"}</button>
          <button class="hud-circle-btn" id="btn-open-hub" title="مشاريعي (تبديل المشروع)">📂</button>
          <button class="hud-circle-btn" id="btn-quick-sfx" title="كتم / تشغيل المؤثرات الصوتية (SFX)" style="opacity:${audioManager.sfxMuted ? "0.6" : "1"};">${audioManager.sfxMuted ? "🔇" : "🔊"}</button>
          <button class="hud-circle-btn" id="btn-quick-music" title="كتم / تشغيل الموسيقى" style="opacity:${audioManager.musicMuted ? "0.6" : "1"};">${audioManager.musicMuted ? "🎵✕" : "🎵"}</button>
          <button class="hud-circle-btn" id="btn-hud-settings" title="الإعدادات والكاميرا والصوت">⚙️</button>
          <button class="hud-circle-btn" id="btn-help" title="المساعدة (F1)">❔</button>
        </div>
      </div>

      ${
        this.hudSettingsOpen
          ? `<div class="hud-settings-popover interactive" id="hud-settings-popover" style="min-width:236px;">
               <button class="clay-btn btn-ghost" id="btn-toggle-cam" style="justify-content:flex-start; font-size:12px; padding:6px 10px;">📷 تبديل الكاميرا [V]</button>
               <button class="clay-btn btn-ghost" id="btn-fps-lock" style="justify-content:flex-start; font-size:12px; padding:6px 10px;">🖱️ تحكم حر بالماوس [L]</button>
               <div style="padding:6px 8px; border-radius:12px; background:rgba(31,75,79,0.06); display:flex; flex-direction:column; gap:6px; margin:2px 0;">
                 <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; font-weight:800; color:#1F4B4F;">
                   <span>🔊 المؤثرات (SFX)</span>
                   <button class="clay-btn btn-ghost" id="btn-mute" style="padding:2px 8px; font-size:11px;">${audioManager.sfxMuted ? "🔇 مكتوم" : "🔊 شغال"}</button>
                 </div>
                 <input type="range" id="range-sfx-vol" min="0" max="100" value="${Math.round(audioManager.sfxVolume * 100)}" style="width:100%; accent-color:#C4623F;" />
                 <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; font-weight:800; color:#1F4B4F;">
                   <span>🎵 موسيقى المحل</span>
                   <button class="clay-btn btn-ghost" id="btn-mute-music" style="padding:2px 8px; font-size:11px;">${audioManager.musicMuted ? "🔇 مكتوم" : "🎶 شغال"}</button>
                 </div>
                 <input type="range" id="range-music-vol" min="0" max="100" value="${Math.round(audioManager.musicVolume * 100)}" style="width:100%; accent-color:#7FBFB0;" />
               </div>
               <button class="clay-btn btn-ghost" id="btn-copy-code" style="justify-content:flex-start; font-size:12px; padding:6px 10px;">🔑 نسخ كود (${inviteCode})</button>
               <button class="clay-btn btn-ghost" id="btn-logout-menu" style="justify-content:flex-start; font-size:12px; padding:6px 10px; color:#b53d2a;">🚪 قائمة البداية</button>
             </div>`
          : ""
      }

      ${
        this.buildModeActive && this.mode === "shop"
          ? `<div class="build-toolbar interactive">
               ${
                 this.buildPlacementInfo.active && this.buildPlacementInfo.kind
                   ? `<img src="${directionalSpriteUrl(this.buildPlacementInfo.kind, Math.round(this.buildPlacementInfo.rotDeg / 90))}" alt="rot" style="width:36px; height:36px; object-fit:contain; background:#F2E4CB; border-radius:10px; padding:2px; border:1.5px solid #E8B04B;" />`
                   : ""
               }
               <span style="font-weight:900; font-size:12.5px; color:#FFF9EE;">
                 ${
                   this.buildPlacementInfo.active
                     ? `📐 زاوية ${this.buildPlacementInfo.rotDeg}° (اتجاه ${normalizeRotationIndex(Math.round(this.buildPlacementInfo.rotDeg / 90))})`
                     : "🏗️ وضع التعديل من فوق — اسحب أي قطعة بالماوس لتحريكها"
                 }
               </span>
               ${
                 this.buildPlacementInfo.active
                   ? `<button class="clay-btn btn-mustard" id="btn-build-rot-left" style="padding:5px 10px; font-size:11.5px;">⟲ لف -90° [Q]</button>
                      <button class="clay-btn btn-mustard" id="btn-build-rot-right" style="padding:5px 10px; font-size:11.5px;">⟳ لف +90° [R]</button>
                      ${
                        this.buildPlacementInfo.decorPropId
                          ? `<button class="clay-btn ${this.buildPlacementInfo.gridSnap ? "btn-mint" : "btn-ghost"}" id="btn-build-grid-snap" style="padding:5px 10px; font-size:11.5px;">🧲 شبكة [G]: ${this.buildPlacementInfo.gridSnap ? "مفعل" : "حر"}</button>`
                          : ""
                      }
                      ${this.buildPlacementInfo.moving ? `<button class="clay-btn btn-coral" id="btn-build-sell" style="padding:5px 10px; font-size:11.5px;">${this.buildPlacementInfo.decorPropId ? "🗑️ شيل الديكور" : "🗑️ بيع (+50%)"}</button>` : ""}
                      <button class="clay-btn btn-ghost" id="btn-build-cancel-piece" style="padding:5px 10px; font-size:11.5px;">إلغاء القطعة</button>`
                   : ""
               }
               <button class="clay-btn btn-coral" id="btn-build-exit" style="padding:5px 12px; font-size:11.5px;">✅ إنهاء التعديل [B]</button>
             </div>`
          : ""
      }

      ${
        this.buildModeActive && this.mode === "shop" && this.buildPlacementInfo.selectedFurnitureId
          ? renderBuildModeUpgradeCard({
              furniture: this.furniture.find((f) => f.id === this.buildPlacementInfo.selectedFurnitureId) ?? null,
              cash,
              shopLevel,
            })
          : ""
      }

      ${
        this.heldBox || this.shopState.holdingTrolley
          ? `<div id="contextual-action-banner" class="contextual-action-banner ${this.shopState.holdingTrolley ? "" : "is-box"}">
               <span>
                 ${
                   this.heldBox
                     ? this.shopState.holdingTrolley
                       ? `🛒 ترولي المخزن (${this.heldBox.boxCount || 1}/3 كراتين) · ${this.heldBox.emoji} ${this.heldBox.labelAr} (${this.heldBox.units}/${this.heldBox.maxUnits})`
                       : `📦 شايل كرتونة ${this.heldBox.emoji} ${this.heldBox.labelAr} (${this.heldBox.units}/${this.heldBox.maxUnits}) — اضغط على الرف للرص`
                     : `🛒 ماسك ترولي — اطلع بره خد لحد 3 كراتين`
                 }
               </span>
               ${this.heldBox?.units === 0 ? `<button class="clay-btn btn-mustard" id="btn-dump-floor">سيبها عالأرض</button>` : ""}
               ${!this.heldBox && this.shopState.holdingTrolley ? `<button class="clay-btn btn-mustard" id="btn-park-trolley">اركن الترولي [E]</button>` : ""}
             </div>`
          : ""
      }

      ${
        this.mode === "shop" && Boolean(this.shopState.isClosing) && this.simCustomers.length > 0
          ? `<div style="position:fixed; top:68px; left:50%; transform:translateX(-50%); z-index:46; background:linear-gradient(135deg,#9C5214,#C4623F); color:#FFF8E8; border:2px solid #F2E4CB; border-radius:999px; padding:6px 18px; font-size:12.5px; font-weight:900; box-shadow:0 8px 22px rgba(0,0,0,0.22); white-space:nowrap;">
               ${getShiftClosingBannerText(this.simCustomers.length)}
             </div>`
          : ""
      }

      ${
        this.isVisitorMode()
          ? `<div style="position:fixed; top:66px; left:50%; transform:translateX(-50%); z-index:45; background:linear-gradient(135deg,#1F4B4F,#2B676D); color:#FFF8EB; border:2.5px solid #E8B04B; border-radius:999px; padding:6px 16px; display:flex; align-items:center; gap:10px; font-size:12.5px; font-weight:900; box-shadow:0 8px 20px rgba(0,0,0,0.22); white-space:nowrap;">
               <span>👀 وضع الزيارة — تتجول داخل «${String(this.shopState.shopName || "محل منافس")}» (للمشاهدة فقط)</span>
               <button type="button" id="btn-return-my-store" class="clay-btn btn-mustard" style="padding:4px 10px; font-size:11.5px;">ارجع لمحلي 🏠</button>
             </div>`
          : ""
      }

      ${this.mode === "shop" ? this.renderShopBanners() : ""}

      <!-- LEFT DOCK: Directly beneath the 188px Minimap -->
      <div class="left-tasks-dock">
        ${this.mode === "street" ? this.renderStreetRightWidgets() : this.renderShopLogWidget()}
      </div>

      <!-- RIGHT EDGE COLLAPSIBLE DRAWER (Manager / Role / Plot Controls) -->
      <div class="right-drawer-wrap">
        <button class="right-drawer-tab" id="btn-toggle-panel" title="إظهار / إخفاء لوحة الدور (H)">
          <span>${this.panelCollapsed ? "◀" : "▶"}</span>
          <span style="font-size:18px;">${activeRole.emoji}</span>
          <span style="font-size:9.5px; writing-mode:vertical-rl; transform:rotate(180deg);">${activeRole.titleAr}</span>
        </button>
        ${
          this.panelCollapsed
            ? ""
            : `<div class="clay-card side-panel" id="side-panel">
                 ${this.mode === "street" ? this.renderStreetPanel(myOwnedPlot) : this.renderShopPanel()}
               </div>`
        }
      </div>

      <!-- QUICK EMOTES + BOOMBOX BAR -->
      ${
        this.mode === "shop" && !this.isVisitorMode() && !this.buildModeActive
          ? `<div class="interactive" style="position:fixed; bottom:84px; left:50%; transform:translateX(-50%); z-index:34; display:flex; align-items:center; gap:5px; background:rgba(242,228,203,0.92); backdrop-filter:blur(6px); border:2px solid rgba(31,75,79,0.22); border-radius:999px; padding:3px 10px; box-shadow:0 6px 16px rgba(31,75,79,0.14);">
               ${QUICK_EMOTES.map(
                 (em) => `
                 <button type="button" class="clay-btn btn-ghost" data-emote-id="${em.id}" title="${em.textAr} [${em.key}]" style="padding:3px 8px; font-size:11.5px; border-radius:999px;">
                   <span>${em.emoji}</span>
                   <span style="font-size:10px; opacity:0.75;">${em.key}</span>
                 </button>`,
               ).join("")}
               <button type="button" class="clay-btn btn-ghost" id="btn-toggle-boombox-hud" title="تبديل موسيقى الكاسيت" style="padding:3px 9px; font-size:11px; border-radius:999px; border-color:#E8B04B;">
                 📻 ${BOOMBOX_TRACK_LABELS[Number(this.shopState.boomboxTrack ?? 0)] || BOOMBOX_TRACK_LABELS[0]}
               </button>
             </div>`
          : ""
      }

      <!-- BOTTOM-CENTER FLOATING CLAY ACTION DOCK -->
      ${
        this.mode === "shop"
          ? this.isVisitorMode()
            ? `<div class="bottom-action-dock">
                 <button class="dock-tile-btn highlight" id="btn-dock-return-own" title="العودة إلى محلك">
                   <span style="font-size:21px; line-height:1;">🏠</span>
                   <span>ارجع لمحلي</span>
                 </button>
                 <button class="dock-tile-btn" id="btn-back-street" title="العودة للشارع">
                   <span style="font-size:21px; line-height:1;">🗺️</span>
                   <span>الشارع</span>
                 </button>
               </div>`
            : `<div class="bottom-action-dock">
               <button class="dock-tile-btn" id="btn-open-pc" title="MarketOS والطلبات والديكور">
                 <img src="${spriteUrl("util_pc_desk")}" alt="MarketOS" style="width:28px; height:28px; object-fit:contain;" />
                 <span>MarketOS</span>
               </button>
               <button class="dock-tile-btn highlight" id="btn-open-cashier" title="الكاشير">
                 <img src="${spriteUrl("checkout_front")}" alt="الكاشير" style="width:28px; height:28px; object-fit:contain;" />
                 <span>الكاشير</span>
               </button>
               <button class="dock-tile-btn ${this.buildModeActive ? "active" : ""}" id="btn-toggle-build" title="تحريك وتدوير الأثاث [B]">
                 <span style="font-size:21px; line-height:1;">🛠️</span>
                 <span>${this.buildModeActive ? "إنهاء" : "تعديل"}</span>
               </button>
               <button class="dock-tile-btn" id="btn-back-street" title="العودة للشارع">
                 <span style="font-size:21px; line-height:1;">🗺️</span>
                 <span>الشارع</span>
               </button>
             </div>`
          : `<div class="bottom-action-dock">
               <button class="dock-tile-btn highlight" id="btn-quick-enter" title="ادخل السوبر ماركت">
                 <span style="font-size:21px; line-height:1;">🛒</span>
                 <span>ادخل المحل</span>
               </button>
               <button class="dock-tile-btn" id="btn-toggle-iso" title="نظرة عامة للحي [I]">
                 <span style="font-size:21px; line-height:1;">🏙️</span>
                 <span>الخريطة</span>
               </button>
               <button class="dock-tile-btn" id="btn-open-hub-dock" title="مشاريعي">
                 <span style="font-size:21px; line-height:1;">📂</span>
                 <span>مشاريعي</span>
               </button>
             </div>`
      }

      ${
        this.marketOsOpen
          ? renderMarketOS({
              tab: this.marketOsTab,
              cash,
              shopName: String(this.shopState.shopName || "سوبر ماركت الصحاب"),
              shopLevel: Number(this.shopState.level || 1),
              shopOpen: Boolean(this.shopState.shopOpen),
              gridTier: Number(this.shopState.gridTier || 1),
              gridSize: Number(this.shopState.gridSize || 10),
              cameraInstalled: Boolean(this.shopState.cameraInstalled),
              antiTheftGatesInstalled: Boolean(this.shopState.antiTheftGatesInstalled),
              acUnitInstalled: Boolean(this.shopState.acUnitInstalled),
              aiCashierHired: Boolean(this.shopState.aiCashierHired),
              warehousePorterHired: Boolean(this.shopState.warehousePorterHired),
              storeCleanerHired: Boolean(this.shopState.storeCleanerHired),
              departments: (this.shopState.departments as Record<string, number> | undefined) || { essentials: 1 },
              unlockedCategories:
                (this.shopState.unlockedCategories as string[] | undefined) || [...DEFAULT_UNLOCKED_CATEGORIES],
              furniture: this.furniture,
              activeDeptFilter: this.marketOsDeptFilter,
              activeCategoryFilter: this.marketOsCategoryFilter,
              highlightFurnitureKind: this.marketOsHighlightFurniture,
              floorTheme: String(this.shopState.floorTheme || "terracotta_cream"),
              wallTheme: String(this.shopState.wallTheme || "pastel_cream"),
              decorProps: Array.isArray(this.shopState.decorProps) ? (this.shopState.decorProps as string[]) : [],
              ambienceScore: Number(this.shopState.ambienceScore || 38),
              currentElectricityBill: Number(this.shopState.currentElectricityBill || 0),
              unpaidElectricityBill: Number(this.shopState.unpaidElectricityBill || 0),
              electricityShiftRate: Number(this.shopState.electricityShiftRate || 45),
              electricityGraceWarning: Boolean(this.shopState.electricityGraceWarning),
              electricityCutOff: Boolean(this.shopState.electricityCutOff),
              nonEssentialPowerOn: this.shopState.nonEssentialPowerOn !== false,
              electricityBreakdown: (this.shopState.electricityBreakdown as ElectricityBreakdown | null | undefined) ?? null,
              products: this.products.map((p) =>
                this.draftPrices[p.id] !== undefined ? { ...p, retailPrice: this.draftPrices[p.id] } : p,
              ),
              cart: this.pcCart,
              deliveries: this.deliveries,
              sidewalkBoxes: this.sidewalkBoxes,
              ledger: (this.shopState.ledger as LedgerEntry[] | undefined) || [],
              shiftHistory: (this.shopState.shiftHistory as ShiftSummary[] | undefined) || [],
              marketInsights: (this.shopState.marketInsights as Record<string, ProductMarketInsight> | undefined) || {},
              missingComments,
              orderBanShiftsLeft: Number(this.shopState.orderBanShiftsLeft || 0),
            })
          : ""
      }
      ${
        this.cashierCustomerId && this.simCustomers.find((c) => c.id === this.cashierCustomerId)
          ? renderCashierUI({
              customer: this.simCustomers.find((c) => c.id === this.cashierCustomerId)!,
              waitingCustomers: this.simCustomers.filter(
                (c) => (c.state === "checking_out" || c.state === "queued") && c.cartItems.length > 0,
              ),
              aiCashierHired: Boolean(this.shopState.aiCashierHired),
              scannedIndices: this.cashierScannedIndices,
              scannedCount: this.cashierScannedCount,
              comboStreak: this.cashierCombo,
              bagsPacked: this.cashierBagsPacked,
              cashChangeStack: this.cashierCashStack,
              cardKeypadStr: this.cashierCardStr,
              shakeError: this.cashierShake,
            })
          : ""
      }
      ${
        this.activeFurnitureId &&
        (this.activeFurnitureId === "__backroom__" ||
          this.furniture.find((f) => f.id === this.activeFurnitureId))
          ? renderShelfInspectModal({
              furniture:
                this.activeFurnitureId === "__backroom__"
                  ? {
                      id: "__backroom__",
                      kind: "storage_rack",
                      gx: 0,
                      gz: 0,
                      rot: 0,
                      productA: "",
                      countA: 0,
                      productB: "",
                      countB: 0,
                    }
                  : this.furniture.find((f) => f.id === this.activeFurnitureId)!,
              products: this.products,
              heldBox: this.heldBox,
              sidewalkBoxes: this.sidewalkBoxes,
              readOnly: this.isVisitorMode(),
              cash,
              shopLevel,
            })
          : ""
      }
      ${this.shiftSummary ? this.renderShiftSummaryModal(this.shiftSummary) : ""}
      ${this.levelUnlocksOpen ? this.renderLevelUnlocksModal(shopLevel, xp) : ""}
      ${this.ratingPopoverOpen && this.mode === "shop" ? this.renderStarRatingModal() : ""}
      ${
        this.competitionBoardOpen
          ? renderCompetitionLeaderboardModal(this.cityLeaderboard, this.myStoreId, {
              weeklyQuests,
              marketingBoostSecondsLeft,
            })
          : ""
      }
      ${
        this.levelUpBannerLevel
          ? `<div style="position:fixed; top:76px; left:50%; transform:translateX(-50%); z-index:96; pointer-events:none; background:linear-gradient(135deg,#E8B04B,#C4623F); color:#FFF9EE; border:3px solid #FFF9EE; border-radius:999px; padding:10px 24px; font-weight:900; font-size:15px; box-shadow:0 14px 32px rgba(0,0,0,0.32); display:flex; align-items:center; gap:10px;">
               <img src="${spriteUrl("emote_crown")}" alt="Crown" style="width:32px; height:32px;" />
               <span>🎉 مبروك! السوبر ماركت وصل مستوى ${this.levelUpBannerLevel} — تم فتح أقسام ومميزات جديدة!</span>
             </div>`
          : ""
      }
      ${this.helpOpen ? this.renderHelpModal() : ""}
      ${renderPublicChat({
        open: this.publicChatOpen,
        messages: publicChatMessages,
        draft: this.publicChatDraft,
      })}
    `;

    document.body.classList.toggle(
      "has-context-banner",
      Boolean(this.joined && (this.heldBox || this.shopState.holdingTrolley)),
    );
    const hasCashierModal = Boolean(
      this.cashierCustomerId && this.simCustomers.find((c) => c.id === this.cashierCustomerId),
    );
    const hasShelfModal = Boolean(
      this.activeFurnitureId &&
        (this.activeFurnitureId === "__backroom__" ||
          this.furniture.find((f) => f.id === this.activeFurnitureId)),
    );
    const anyPanelModalOpen = Boolean(
      this.marketOsOpen ||
        hasCashierModal ||
        hasShelfModal ||
        this.shiftSummary ||
        this.levelUnlocksOpen ||
        this.ratingPopoverOpen ||
        this.competitionBoardOpen ||
        this.hudSettingsOpen ||
        this.helpOpen,
    );
    hudModalManager.setOpen("panel_modal", anyPanelModalOpen);
    this.lastHudStructSig = this.computeHudStructSig();
    if (this.setRootHtml(html)) {
      this.bindEvents(myOwnedPlot);
    }
    this.syncCriticalAlerts();
  }

  private syncCriticalAlerts() {
    if (!this.joined || this.cinematicActive) {
      this.alertSystem.clear();
      return;
    }

    const activePlayerThiefAlerts =
      (this.shopState.activeThiefAlerts as ThiefAlertRecord[] | undefined) || [];
    const victimThiefAlert = activePlayerThiefAlerts.find((a) => a.victimStoreId === this.myStoreId);
    const fakkaList = (this.shopState.fakkaRequests as FakkaRequestRecord[] | undefined) || [];
    const mySid = String(this.shopState.mySessionId || "");
    const openFakka = fakkaList.find(
      (r) => r.requesterSessionId !== mySid && (!r.storeId || r.storeId !== this.myStoreId),
    );

    const activeEventId = String(this.shopState.activeEventId || "");
    const eventResolved = Boolean(this.shopState.eventResolved);
    const thiefCust =
      this.mode === "shop" && !this.isVisitorMode()
        ? this.simCustomers.find((c) => c.isShoplifter && c.state !== "leaving")
        : undefined;
    const isThiefEvent = this.mode === "shop" && !this.isVisitorMode() && activeEventId === "shoplifter" && !eventResolved;
    let dirHint: { arrow: string; labelAr: string; offScreen: boolean } | undefined;
    let sectionNameAr = "البضاعة";
    if (thiefCust) {
      dirHint = this.handlers.onLocateGridTarget?.(thiefCust.gx, thiefCust.gz);
      let bestDist = Infinity;
      for (const f of this.furniture) {
        const d = Math.abs(f.gx - thiefCust.gx) + Math.abs(f.gz - thiefCust.gz);
        if (d < bestDist) {
          bestDist = d;
          sectionNameAr =
            f.kind === "fridge_double"
              ? "الثلاجات"
              : f.kind === "stand_produce" || f.kind === "dept_produce_scale"
                ? "ركن الخضار"
                : f.kind === "dept_bakery_oven"
                  ? "المخبز"
                  : f.kind === "dept_deli_cheese"
                    ? "ركن الأجبان"
                    : f.kind === "dept_butcher_fish"
                      ? "ركن اللحوم والأسماك"
                      : "الرفوف";
        }
      }
    }

    const isOutageEvent = this.mode === "shop" && !this.isVisitorMode() && activeEventId === "power_outage" && !eventResolved;
    const unpaid = this.mode === "shop" && !this.isVisitorMode() ? Math.round(Number(this.shopState.unpaidElectricityBill || 0)) : 0;
    const curBill = this.mode === "shop" && !this.isVisitorMode() ? Math.round(Number(this.shopState.currentElectricityBill || 0)) : 0;

    this.alertSystem.update({
      visible: true,
      thief: victimThiefAlert
        ? {
            active: true,
            playerThiefSessionId: victimThiefAlert.thiefSessionId,
            customMessageAr: `🚨 حرامي! ${victimThiefAlert.thiefName} سرق ${victimThiefAlert.productLabelAr} (${victimThiefAlert.source === "outside" ? "من الرصيف" : "من جوا المحل"}) — اجري وامسكه [E]!`,
          }
        : {
            active: Boolean(thiefCust) || isThiefEvent,
            customerId: thiefCust?.id,
            sectionNameAr,
            directionArrow: dirHint?.arrow,
            directionLabelAr: dirHint?.labelAr,
            offScreen: dirHint?.offScreen,
          },
      fakka: openFakka
        ? {
            active: true,
            requesterName: openFakka.shopName && !openFakka.isNpc ? `فريق «${openFakka.shopName}»` : openFakka.requesterName,
            amount: openFakka.amount,
            rewardCash: openFakka.rewardCash,
            requestId: openFakka.id,
            canExitToStreet: this.mode === "shop",
          }
        : undefined,
      electricity: {
        powerCut: this.mode === "shop" && !this.isVisitorMode() && (Boolean(this.shopState.electricityCutOff) || isOutageEvent),
        isOutageEvent,
        billDueAmount: unpaid > 0 ? unpaid : curBill,
        graceWarning: this.mode === "shop" && !this.isVisitorMode() && Boolean(this.shopState.electricityGraceWarning),
      },
    });
  }

  private renderAuthLobby() {
    const html = renderAuthScreen({
      displayName: net.playerName || "يوسف",
      selectedSkin: this.authSkin,
      emailMode: this.authEmailMode,
      pendingJoinCode: this.urlJoinCode,
      loading: this.authLoading,
      errorMsg: this.authError,
    });
    if (!this.setRootHtml(html)) return;

    const readName = () => {
      const inp = document.getElementById("auth-display-name") as HTMLInputElement | null;
      if (inp?.value.trim()) net.playerName = inp.value.trim().slice(0, 24);
    };

    document.getElementById("auth-display-name")?.addEventListener("input", readName);

    document.getElementById("btn-auth-back-menu")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "main";
      this.renderLobby();
    });

    this.root.querySelectorAll<HTMLElement>("[data-auth-skin]").forEach((btn) => {
      btn.onclick = () => {
        readName();
        this.authSkin = (btn.dataset.authSkin as CharacterSkinId) || "manager";
        net.selectedSkin = this.authSkin;
        sfx.playPop();
        this.renderLobby();
      };
    });

    this.root.querySelectorAll<HTMLElement>("[data-auth-mode]").forEach((btn) => {
      btn.onclick = () => {
        readName();
        this.authEmailMode = btn.dataset.authMode === "register" ? "register" : "login";
        sfx.playPop();
        this.renderLobby();
      };
    });

    document.getElementById("btn-auth-guest")?.addEventListener("click", async () => {
      readName();
      this.authLoading = true;
      this.authError = "";
      this.renderLobby();
      try {
        await net.loginGuest(net.playerName, this.authSkin);
        sfx.playSuccess();
        this.handlers.onSkinChange?.(this.authSkin);
        this.authLoading = false;
        this.lobbyScreen = "hub";
        this.renderLobby();
      } catch (err) {
        this.authLoading = false;
        this.authError = (err as Error).message || "تعذر الدخول السريع";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    document.getElementById("btn-auth-forgot")?.addEventListener("click", () => {
      readName();
      const email = (document.getElementById("auth-email") as HTMLInputElement | null)?.value.trim() || "";
      this.gateEmailDraft = email;
      sfx.playPop();
      this.lobbyScreen = "onboarding";
      this.gateMode = "forgot";
      this.gateError = "";
      this.gateInfo = "";
      this.renderLobby();
    });

    document.getElementById("btn-auth-email-submit")?.addEventListener("click", async () => {
      readName();
      const email = (document.getElementById("auth-email") as HTMLInputElement | null)?.value.trim() || "";
      const password = (document.getElementById("auth-password") as HTMLInputElement | null)?.value || "";
      this.authLoading = true;
      this.authError = "";
      this.renderLobby();
      try {
        await net.loginWithEmail({
          email,
          password,
          mode: this.authEmailMode,
          displayName: net.playerName,
          selectedSkin: this.authSkin,
        });
        sfx.playSuccess();
        if (net.profile) this.handlers.onSkinChange?.(net.profile.selectedSkin);
        this.authLoading = false;
        this.lobbyScreen = "hub";
        this.renderLobby();
      } catch (err) {
        this.authLoading = false;
        this.authError = (err as Error).message || "فشل تسجيل الدخول";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    document.getElementById("btn-auth-google")?.addEventListener("click", async () => {
      readName();
      const typed = (document.getElementById("auth-email") as HTMLInputElement | null)?.value.trim() || "";
      const email = typed.includes("@")
        ? typed
        : `${(net.playerName || "player").toLowerCase().replace(/[^a-z0-9]/g, "") || "mashro3"}@gmail.com`;
      this.authLoading = true;
      this.authError = "";
      this.renderLobby();
      try {
        await net.loginWithEmail({
          email,
          mode: "google",
          displayName: net.playerName,
          selectedSkin: this.authSkin,
        });
        sfx.playSuccess();
        if (net.profile) this.handlers.onSkinChange?.(net.profile.selectedSkin);
        this.authLoading = false;
        this.lobbyScreen = "hub";
        this.renderLobby();
      } catch (err) {
        this.authLoading = false;
        this.authError = (err as Error).message || "تعذر الربط مع Google";
        sfx.playAlert();
        this.renderLobby();
      }
    });
  }

  private renderProjectHubLobby() {
    if (!net.profile) {
      this.lobbyScreen = "auth";
      this.renderLobby();
      return;
    }
    const profile = net.profile;
    const hubHtml = renderProjectHub({
      profile,
      projects: net.projects,
      joinCodeDraft: this.joinCodeDraft,
      selectedRole: net.role,
      creatingSlotIdx: this.hubCreatingSlotIdx,
      newShopNameDraft: this.hubNewShopName,
      confirmDeleteId: this.hubConfirmDeleteId,
      thiefModeEnabled: net.hostThiefMode,
      errorMsg: this.hubError,
    });
    const modalHtml = this.profileModalOpen
      ? renderProfileSetupModal({
          profile,
          draftName: this.profileDraftName || profile.displayName,
          draftSkin: this.profileDraftSkin || profile.selectedSkin,
          errorMsg: this.profileModalError,
        })
      : "";
    const modeHtml = this.lobbyModeModal.open
      ? renderJoinModeSelectorModal({
          inviteCode: this.lobbyModeModal.inviteCode,
          cityName: this.lobbyModeModal.cityName,
          stores: this.lobbyModeModal.stores,
          availableLots: this.lobbyModeModal.availableLots,
          savedProjects: net.projects,
          joinMode: this.lobbyModeModal.joinMode,
          selectedRole: net.role,
          targetStoreId: this.lobbyModeModal.targetStoreId,
          selectedLotId: this.lobbyModeModal.selectedLotId,
          lockedRivalLotId: this.lobbyModeModal.lockedRivalLotId,
          competitiveProjectId: this.lobbyModeModal.competitiveProjectId,
          competitiveShopName: this.lobbyModeModal.competitiveShopName,
          loading: this.lobbyModeModal.loading,
          errorMsg: this.lobbyModeModal.errorMsg,
          joinAlternatives: this.lobbyModeModal.joinAlternatives,
        })
      : "";
    if (!this.setRootHtml(`${hubHtml}${modalHtml}${modeHtml}`)) return;
    if (this.lobbyModeModal.open) {
      this.bindLobbyModeModalEvents();
    }

    document.getElementById("btn-hub-toggle-thief")?.addEventListener("click", () => {
      net.hostThiefMode = !net.hostThiefMode;
      sfx.playPop();
      this.showToast(
        net.hostThiefMode
          ? "🕵️ تم تفعيل مود الحرامي للينك الدعوة والمدينة!"
          : "🔒 تم إيقاف مود الحرامي.",
        "info",
      );
      this.renderLobby();
    });

    document.getElementById("hub-join-code")?.addEventListener("input", (e) => {
      this.joinCodeDraft = normalizeInviteCode((e.target as HTMLInputElement).value);
      this.lobbyInviteCode = this.joinCodeDraft;
    });
    document.getElementById("hub-new-shop-name")?.addEventListener("input", (e) => {
      this.hubNewShopName = (e.target as HTMLInputElement).value;
    });

    this.root.querySelectorAll<HTMLElement>("[data-hub-role]").forEach((btn) => {
      btn.onclick = () => {
        net.role = (btn.dataset.hubRole as RoleId) || "manager";
        sfx.playPop();
        this.renderLobby();
      };
    });

    document.getElementById("btn-hub-join-code")?.addEventListener("click", async () => {
      const typed = normalizeInviteCode(
        (document.getElementById("hub-join-code") as HTMLInputElement | null)?.value || this.joinCodeDraft || "",
      );
      this.hubError = "";
      await this.openCityJoinModeSelector(typed, "hub");
    });

    this.root.querySelectorAll<HTMLElement>("[data-continue-project]").forEach((btn) => {
      const b = btn as HTMLButtonElement;
      b.onclick = async () => {
        const pid = b.dataset.continueProject;
        const proj = net.projects.find((p) => p.id === pid);
        if (!proj) return;
        b.disabled = true;
        b.textContent = "جاري الدخول...";
        sfx.playSuccess();
        try {
          await this.handlers.onLaunchProject?.(proj, false);
        } catch (err) {
          b.disabled = false;
          b.textContent = "▶️ استكمال اللعب";
          this.showToast((err as Error).message || "تعذر استكمال المشروع", "error");
        }
      };
    });

    this.root.querySelectorAll<HTMLElement>("[data-copy-invite]").forEach((btn) => {
      btn.onclick = () => {
        const code = btn.dataset.copyInvite || "";
        const thiefSuffix = net.hostThiefMode ? "&thief=1" : "";
        const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}${thiefSuffix}`;
        navigator.clipboard?.writeText(url).catch(() => {});
        sfx.playSuccess();
        this.showToast(
          net.hostThiefMode
            ? `🔗 تم نسخ رابط الدعوة + مود الحرامي 🕵️ (${code})`
            : `📋 تم نسخ كود ورابط الدعوة: ${code}`,
          "success",
        );
      };
    });

    this.root.querySelectorAll<HTMLElement>("[data-open-create-slot]").forEach((btn) => {
      btn.onclick = () => {
        this.hubCreatingSlotIdx = Number(btn.dataset.openCreateSlot || 0);
        this.hubNewShopName = "";
        this.hubError = "";
        sfx.playPop();
        this.renderLobby();
      };
    });

    document.getElementById("btn-hub-create-cancel")?.addEventListener("click", () => {
      this.hubCreatingSlotIdx = null;
      sfx.playPop();
      this.renderLobby();
    });

    document.getElementById("btn-hub-create-confirm")?.addEventListener("click", async () => {
      const raw = (document.getElementById("hub-new-shop-name") as HTMLInputElement | null)?.value.trim() || this.hubNewShopName.trim();
      const name = raw || `سوبر ماركت ${profile.displayName}`;
      this.hubError = "";
      try {
        const proj = await net.createProject(name, net.role, "supermarket");
        this.hubCreatingSlotIdx = null;
        this.hubNewShopName = "";
        sfx.playSuccess();
        await this.handlers.onLaunchProject?.(proj, true);
      } catch (err) {
        this.hubError = (err as Error).message || "تعذر إنشاء المشروع";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    this.root.querySelectorAll<HTMLElement>("[data-ask-delete]").forEach((btn) => {
      btn.onclick = () => {
        this.hubConfirmDeleteId = btn.dataset.askDelete || null;
        sfx.playPop();
        this.renderLobby();
      };
    });
    document.getElementById("btn-cancel-delete")?.addEventListener("click", () => {
      this.hubConfirmDeleteId = null;
      this.renderLobby();
    });
    this.root.querySelectorAll<HTMLElement>("[data-confirm-delete]").forEach((btn) => {
      btn.onclick = async () => {
        const pid = btn.dataset.confirmDelete;
        if (!pid) return;
        try {
          await net.deleteProject(pid);
          this.hubConfirmDeleteId = null;
          sfx.playPop();
          this.showToast("🗑️ تم حذف المشروع وتفريغ الخانة!", "info");
          this.renderLobby();
        } catch (err) {
          this.hubError = (err as Error).message;
          this.renderLobby();
        }
      };
    });
    this.bindTeamMembershipActions();

    document.getElementById("btn-hub-logout")?.addEventListener("click", () => {
      sfx.playPop();
      net.logoutAuth();
      this.lobbyScreen = "auth";
      this.renderLobby();
    });

    document.getElementById("btn-hub-edit-profile")?.addEventListener("click", () => {
      this.profileModalOpen = true;
      this.profileDraftName = profile.displayName;
      this.profileDraftSkin = profile.selectedSkin;
      this.profileModalError = "";
      sfx.playPop();
      this.renderLobby();
    });

    document.getElementById("btn-mm-switch-logout")?.addEventListener("click", () => {
      sfx.playPop();
      this.logoutAndOpenGate();
    });
    document.getElementById("btn-profile-logout")?.addEventListener("click", () => {
      sfx.playPop();
      this.logoutAndOpenGate();
    });
    document.getElementById("btn-profile-modal-close")?.addEventListener("click", () => {
      this.profileModalOpen = false;
      this.renderLobby();
    });
    document.getElementById("profile-edit-name")?.addEventListener("input", (e) => {
      this.profileDraftName = (e.target as HTMLInputElement).value;
    });
    this.root.querySelectorAll<HTMLElement>("[data-profile-skin]").forEach((btn) => {
      btn.onclick = () => {
        this.profileDraftSkin = (btn.dataset.profileSkin as CharacterSkinId) || "manager";
        sfx.playPop();
        this.renderLobby();
      };
    });
    document.getElementById("btn-profile-save")?.addEventListener("click", async () => {
      const nameVal = (document.getElementById("profile-edit-name") as HTMLInputElement | null)?.value.trim() || this.profileDraftName;
      try {
        const updated = await net.updateProfile(nameVal || profile.displayName, this.profileDraftSkin);
        this.handlers.onSkinChange?.(updated.selectedSkin);
        this.profileModalOpen = false;
        sfx.playSuccess();
        this.showToast("✅ تم حفظ الاسم والسكين!", "success");
        this.renderLobby();
      } catch (err) {
        this.profileModalError = (err as Error).message;
        this.renderLobby();
      }
    });
    document.getElementById("btn-link-guest-submit")?.addEventListener("click", async () => {
      const email = (document.getElementById("link-guest-email") as HTMLInputElement | null)?.value.trim() || "";
      const pass = (document.getElementById("link-guest-pass") as HTMLInputElement | null)?.value || "";
      try {
        await net.linkGuestAccount(email, pass);
        sfx.playSuccess();
        this.showToast("🔒 تم ربط الحساب بنجاح!", "success");
        this.renderLobby();
      } catch (err) {
        this.profileModalError = (err as Error).message;
        sfx.playAlert();
        this.renderLobby();
      }
    });
  }

  public openAuthOrHub(preferHub = true, joinCode?: string) {
    if (joinCode) {
      const clean = normalizeInviteCode(joinCode);
      if (clean.length >= 4) {
        this.urlJoinCode = clean;
        this.lobbyInviteCode = clean;
        this.joinCodeDraft = clean;
      }
    }
    this.joined = false;
    this.lobbyDioramaPreview = false;
    this.lobbyScreen = preferHub && net.profile ? "hub" : "onboarding";
    this.gateMode = "choose";
    this.gateError = "";
    this.gateInfo = "";
    this.authError = "";
    this.hubError = "";
    this.renderLobby();
  }

  private renderOnboardingGateLobby() {
    const html = renderOnboardingGateUI({
      mode: this.gateMode,
      displayName: net.playerName && net.playerName !== "يوسف" ? net.playerName : "",
      selectedSkin: this.authSkin,
      emailDraft: this.gateEmailDraft,
      pendingJoinCode: this.urlJoinCode,
      loading: this.gateLoading,
      errorMsg: this.gateError,
      infoMsg: this.gateInfo,
    });
    if (!this.setRootHtml(html)) return;

    document.getElementById("btn-gate-back")?.addEventListener("click", () => {
      sfx.playPop();
      if (this.gateMode === "forgot" || this.gateMode === "reset") {
        this.gateMode = "login";
        this.resetToken = "";
        this.gateInfo = "";
      } else {
        this.gateMode = "choose";
      }
      this.gateError = "";
      this.renderLobby();
    });

    document.getElementById("btn-gate-forgot")?.addEventListener("click", () => {
      sfx.playPop();
      const typedEmail =
        (document.getElementById("gate-login-email") as HTMLInputElement | null)?.value.trim() || "";
      this.gateEmailDraft = typedEmail || this.gateEmailDraft;
      this.gateMode = "forgot";
      this.gateError = "";
      this.gateInfo = "";
      this.renderLobby();
    });

    document.getElementById("btn-gate-forgot-submit")?.addEventListener("click", async () => {
      const email = (document.getElementById("gate-forgot-email") as HTMLInputElement | null)?.value.trim() || "";
      this.gateEmailDraft = email;
      if (!email || !email.includes("@")) {
        this.gateError = "برجاء إدخال بريد إلكتروني صحيح";
        sfx.playAlert();
        this.renderLobby();
        return;
      }
      this.gateLoading = true;
      this.gateError = "";
      this.gateInfo = "";
      this.renderLobby();
      try {
        const res = await net.requestPasswordReset(email);
        this.gateLoading = false;
        sfx.playSuccess();
        let devToken = "";
        if (res.devResetUrl) {
          try {
            devToken = new URL(res.devResetUrl).searchParams.get("reset_token") || "";
          } catch {
            devToken = "";
          }
        }
        if (devToken) {
          this.resetToken = devToken;
          this.gateMode = "reset";
          this.gateInfo = res.message || "وضع التجربة: اكتب كلمة المرور الجديدة دلوقتي.";
        } else {
          this.gateInfo = res.message || "لو البريد ده مسجل عندنا، هيوصلك رابط إعادة التعيين خلال دقيقة.";
        }
        this.renderLobby();
      } catch (err) {
        this.gateLoading = false;
        this.gateError = (err as Error).message || "تعذر إرسال رابط إعادة التعيين";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    document.getElementById("btn-gate-reset-submit")?.addEventListener("click", async () => {
      const pass = (document.getElementById("gate-reset-pass") as HTMLInputElement | null)?.value || "";
      const pass2 = (document.getElementById("gate-reset-pass2") as HTMLInputElement | null)?.value || "";
      if (!this.resetToken) {
        this.gateError = "رابط إعادة التعيين غير صالح — اطلب رابطاً جديداً.";
        this.gateMode = "forgot";
        sfx.playAlert();
        this.renderLobby();
        return;
      }
      if (pass.length < 4) {
        this.gateError = "كلمة المرور يجب أن تكون 4 حروف على الأقل.";
        sfx.playAlert();
        this.renderLobby();
        return;
      }
      if (pass !== pass2) {
        this.gateError = "كلمتا المرور غير متطابقتين.";
        sfx.playAlert();
        this.renderLobby();
        return;
      }
      this.gateLoading = true;
      this.gateError = "";
      this.gateInfo = "";
      this.renderLobby();
      try {
        await net.resetPassword(this.resetToken, pass);
        this.gateLoading = false;
        this.resetToken = "";
        this.gateMode = "login";
        this.gateInfo = "تم تغيير كلمة المرور بنجاح — سجّل الدخول بكلمة المرور الجديدة.";
        sfx.playSuccess();
        this.renderLobby();
      } catch (err) {
        this.gateLoading = false;
        this.gateError = (err as Error).message || "تعذر تغيير كلمة المرور";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    document.getElementById("btn-gate-pick-new")?.addEventListener("click", () => {
      sfx.playPop();
      this.gateMode = "register";
      this.gateError = "";
      this.renderLobby();
    });

    document.getElementById("btn-gate-pick-login")?.addEventListener("click", () => {
      sfx.playPop();
      this.gateMode = "login";
      this.gateError = "";
      this.renderLobby();
    });

    this.root.querySelectorAll<HTMLElement>("[data-gate-skin]").forEach((btn) => {
      btn.onclick = () => {
        this.authSkin = (btn.dataset.gateSkin as CharacterSkinId) || "mr_hazem";
        net.selectedSkin = this.authSkin;
        sfx.playPop();
        this.renderLobby();
      };
    });

    document.getElementById("btn-gate-guest-instant")?.addEventListener("click", async () => {
      this.gateLoading = true;
      this.gateError = "";
      this.renderLobby();
      try {
        const session = await net.loginGuest(undefined, this.authSkin);
        sfx.playSuccess();
        this.handlers.onSkinChange?.(session.profile.selectedSkin);
        this.gateLoading = false;
        this.lobbyScreen = "main";
        await this.refreshMainMenuSocialData(true);
        this.renderLobby();
        if (this.lobbyInviteCode) {
          void this.openCityJoinModeSelector(this.lobbyInviteCode, "main");
        }
      } catch (err) {
        this.gateLoading = false;
        this.gateError = (err as Error).message || "تعذر الدخول كزائر — تأكد من تشغيل السيرفر";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    document.getElementById("btn-gate-reg-submit")?.addEventListener("click", async () => {
      const displayName = (document.getElementById("gate-reg-name") as HTMLInputElement | null)?.value.trim() || "";
      const email = (document.getElementById("gate-reg-email") as HTMLInputElement | null)?.value.trim() || "";
      const password = (document.getElementById("gate-reg-pass") as HTMLInputElement | null)?.value || "";
      this.gateEmailDraft = email;
      if (!displayName) {
        this.gateError = "برجاء كتابة اسم اللاعب";
        sfx.playAlert();
        this.renderLobby();
        return;
      }
      this.gateLoading = true;
      this.gateError = "";
      this.renderLobby();
      try {
        const session = await net.loginWithEmail({
          email,
          password,
          mode: "register",
          displayName,
          selectedSkin: this.authSkin,
        });
        sfx.playSuccess();
        this.handlers.onSkinChange?.(session.profile.selectedSkin);
        this.gateLoading = false;
        this.gateMode = "choose";
        this.lobbyScreen = "main";
        await this.refreshMainMenuSocialData(true);
        this.renderLobby();
        if (this.lobbyInviteCode) {
          void this.openCityJoinModeSelector(this.lobbyInviteCode, "main");
        }
      } catch (err) {
        this.gateLoading = false;
        this.gateError = (err as Error).message || "تعذر إنشاء الحساب";
        sfx.playAlert();
        this.renderLobby();
      }
    });

    document.getElementById("btn-gate-login-submit")?.addEventListener("click", async () => {
      const email = (document.getElementById("gate-login-email") as HTMLInputElement | null)?.value.trim() || "";
      const password = (document.getElementById("gate-login-pass") as HTMLInputElement | null)?.value || "";
      this.gateEmailDraft = email;
      this.gateLoading = true;
      this.gateError = "";
      this.renderLobby();
      try {
        const session = await net.loginWithEmail({
          email,
          password,
          mode: "login",
        });
        sfx.playSuccess();
        this.handlers.onSkinChange?.(session.profile.selectedSkin);
        this.gateLoading = false;
        this.gateMode = "choose";
        this.lobbyScreen = "main";
        await this.refreshMainMenuSocialData(true);
        this.renderLobby();
        if (this.lobbyInviteCode) {
          void this.openCityJoinModeSelector(this.lobbyInviteCode, "main");
        }
      } catch (err) {
        this.gateLoading = false;
        this.gateError = (err as Error).message || "فشل تسجيل الدخول";
        sfx.playAlert();
        this.renderLobby();
      }
    });
  }

  private renderLobby() {
    document.body.classList.remove("has-context-banner");
    hudModalManager.setOpen(
      "panel_modal",
      this.authRestoring || this.lobbyScreen !== "main" || this.lobbyDrawer !== "none" || this.profileModalOpen,
    );
    if (this.authRestoring && !net.profile) {
      this.setRootHtml(`
        <div class="gate-backdrop" id="session-restore-splash" style="position:fixed;inset:0;z-index:5200;background:radial-gradient(circle at 50% 25%, rgba(242,228,203,0.95), rgba(214,186,148,0.97));display:flex;align-items:center;justify-content:center;direction:rtl;font-family:'Cairo',sans-serif;">
          <div style="background:#FFF8EB;border:3px solid #1F4B4F;border-radius:24px;padding:24px 32px;text-align:center;color:#1F4B4F;box-shadow:0 20px 44px rgba(20,42,44,0.28);">
            <div style="font-size:34px;margin-bottom:6px;">🏪</div>
            <div style="font-size:18px;font-weight:900;">جاري استعادة جلستك...</div>
            <div style="font-size:12px;font-weight:800;color:#6a4b32;margin-top:4px;">تحميل حسابك ومشاريعك من السحابة</div>
          </div>
        </div>
      `);
      return;
    }
    if (this.lobbyScreen === "onboarding") {
      this.renderOnboardingGateLobby();
      return;
    }
    if (this.lobbyScreen === "auth") {
      this.renderAuthLobby();
      return;
    }
    if (this.lobbyScreen === "hub") {
      this.renderProjectHubLobby();
      return;
    }
    if (this.lobbyScreen === "join_friends") {
      this.renderJoinFriendsScreen();
      return;
    }
    if (this.lobbyScreen === "choose_project") {
      this.renderChooseProjectScreen();
      return;
    }
    if (this.lobbyScreen === "choose_roles") {
      this.renderChooseRolesScreen();
      return;
    }
    if (this.lobbyScreen === "rent_place") {
      this.renderRentPlaceScreen();
      return;
    }

    const drawerHtml =
      this.lobbyDrawer !== "none"
        ? `
          <div class="modal-backdrop" id="menu-drawer-backdrop">
            <div class="menu-drawer-card">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                <h2 style="font-size:19px; font-weight:900; color:#6a3d20;">
                  ${this.lobbyDrawer === "profile" ? "👤 بطاقتك في الحي" : this.lobbyDrawer === "coop" ? "👥 اللعب الجماعي مع صحابك" : "⚙️ إعدادات المشروع"}
                </h2>
                <button class="clay-btn btn-ghost" id="btn-drawer-close">إغلاق ✕</button>
              </div>

              <div style="display:flex; flex-direction:column; gap:12px;">
                <div>
                  <label style="font-size:12px; font-weight:900; color:#6a3d20; display:block; margin-bottom:4px;">اسمك في الحي</label>
                  <input class="clay-input" id="lobby-name" value="${net.playerName}" placeholder="مثلاً: يوسف" />
                </div>

                <div>
                  <label style="font-size:12px; font-weight:900; color:#6a3d20; display:block; margin-bottom:6px;">اختار دورك في الفريق</label>
                  <div class="role-grid">
                    ${(Object.keys(ROLES) as RoleId[])
                      .map((r) => {
                        const role = ROLES[r];
                        return `
                          <button class="role-card ${net.role === r ? "active" : ""}" data-pick-role="${r}">
                            <div class="title">${role.emoji} ${role.titleAr}</div>
                            <div class="desc">${role.shortDescAr}</div>
                          </button>
                        `;
                      })
                      .join("")}
                  </div>
                </div>

                <div style="border-top:2px dashed rgba(119,63,32,0.18); padding-top:10px; display:flex; flex-direction:column; gap:8px;">
                  <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
                    <input class="clay-input" id="lobby-code" value="${this.joinCodeDraft}" placeholder="كود الدعوة (6 حروف)" style="text-transform:uppercase; text-align:center;" />
                    <button class="clay-btn btn-primary" id="btn-join-code">ادخل بالكود 🚀</button>
                  </div>
                  <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
                    <input class="clay-input" id="lobby-new-group" value="${this.lobbyGroupName}" placeholder="أو افتح مشروع جديد (مثلاً: كافيه السعادة)" />
                    <button class="clay-btn btn-mint" id="btn-create-group">افتح جديد ✨</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `
        : "";

    const html = `
      ${
        this.lobbyDioramaPreview
          ? `
            <div class="menu-stage diorama-mode">
              <div class="diorama-bar">
                <span style="font-weight:900; color:#6a3d20; font-size:13px; padding:0 6px;">🏙️ اسحب لتدوير مجسم حي المشاريع</span>
                <button class="clay-btn btn-coral" id="btn-diorama-play">ابدأ اللعب الآن ▶️</button>
                <button class="clay-btn btn-ghost" id="btn-diorama-back">رجوع للقائمة ↩️</button>
              </div>
            </div>
          `
          : renderMainMenuUI({
              currentUserId: net.profile?.userId || "",
              playerName: net.profile?.displayName || net.playerName || "يوسف",
              selectedSkin: net.profile?.selectedSkin || net.selectedSkin || "manager",
              friendCode: net.myFriendCode || net.profile?.friendCode || "FR1001",
              isGuest: net.profile ? net.profile.isGuest : true,
              projects: net.projects,
              friends: net.friends,
              leaderboard: net.globalLeaderboard,
              leaderboardSort: this.mmLeaderboardSort,
              sideTab: this.mmSideTab,
              activeMobileTab: this.mmMobileTab,
              creatingNew: this.startCreatingNew,
              newShopNameDraft: this.hubNewShopName,
              selectedRole: net.role,
              joinCodeDraft: this.joinCodeDraft,
              friendSearchDraft: this.mmFriendSearchDraft,
              confirmDeleteId: this.hubConfirmDeleteId,
              sfxMuted: sfx.muted,
              thiefModeEnabled: net.hostThiefMode,
              autoRestoredName: net.autoRestoredName,
              errorMsg: this.startError,
              friendMsg: this.mmFriendMsg,
            })
      }

      ${drawerHtml}
      ${
        this.profileModalOpen && net.profile
          ? renderProfileSetupModal({
              profile: net.profile,
              draftName: this.profileDraftName || net.profile.displayName,
              draftSkin: this.profileDraftSkin || net.profile.selectedSkin,
              errorMsg: this.profileModalError,
            })
          : ""
      }
      ${
        this.lobbyModeModal.open
          ? renderJoinModeSelectorModal({
              inviteCode: this.lobbyModeModal.inviteCode,
              cityName: this.lobbyModeModal.cityName,
              stores: this.lobbyModeModal.stores,
              availableLots: this.lobbyModeModal.availableLots,
              savedProjects: net.projects,
              joinMode: this.lobbyModeModal.joinMode,
              selectedRole: net.role,
              targetStoreId: this.lobbyModeModal.targetStoreId,
              selectedLotId: this.lobbyModeModal.selectedLotId,
              lockedRivalLotId: this.lobbyModeModal.lockedRivalLotId,
              competitiveProjectId: this.lobbyModeModal.competitiveProjectId,
              competitiveShopName: this.lobbyModeModal.competitiveShopName,
              thiefModeEnabled: this.lobbyModeModal.thiefModeEnabled,
              loading: this.lobbyModeModal.loading,
              errorMsg: this.lobbyModeModal.errorMsg,
              joinAlternatives: this.lobbyModeModal.joinAlternatives,
            })
          : ""
      }
    `;

    if (!this.setRootHtml(html)) return;
    if (this.lobbyModeModal.open) {
      this.bindLobbyModeModalEvents();
    }

    document.getElementById("btn-hub-toggle-thief")?.addEventListener("click", () => {
      net.hostThiefMode = !net.hostThiefMode;
      sfx.playPop();
      this.showToast(
        net.hostThiefMode
          ? "🕵️ تم تفعيل مود الحرامي للينك الدعوة والمدينة!"
          : "🔒 تم إيقاف مود الحرامي.",
        "info",
      );
      this.renderLobby();
    });

    document.getElementById("btn-toggle-host-thief")?.addEventListener("click", () => {
      net.hostThiefMode = !net.hostThiefMode;
      sfx.playPop();
      this.showToast(
        net.hostThiefMode
          ? "🕵️ تم تفعيل مود الحرامي للينك الدعوة والمدينة!"
          : "🔒 تم إيقاف مود الحرامي.",
        "info",
      );
      this.renderLobby();
    });

    this.root.querySelectorAll<HTMLElement>("[data-mm-tab]").forEach((btn) => {
      btn.onclick = () => {
        const tab = (btn.dataset.mmTab as "projects" | "friends" | "leaderboard") || "projects";
        this.mmMobileTab = tab;
        if (tab === "friends" || tab === "leaderboard") {
          this.mmSideTab = tab;
        }
        sfx.playPop();
        this.renderLobby();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-mm-side-tab]").forEach((btn) => {
      btn.onclick = () => {
        this.mmSideTab = (btn.dataset.mmSideTab as "friends" | "leaderboard") || "friends";
        sfx.playPop();
        this.renderLobby();
      };
    });
    document.getElementById("btn-mm-link-account")?.addEventListener("click", () => {
      sfx.playPop();
      this.openAuthOrHub(true);
    });
    const openProfileEditor = async () => {
      sfx.playPop();
      const prof = await net.ensureAuthenticated();
      this.profileModalOpen = true;
      this.profileDraftName = prof.displayName;
      this.profileDraftSkin = prof.selectedSkin;
      this.profileModalError = "";
      this.renderLobby();
    };
    document.getElementById("btn-mm-profile")?.addEventListener("click", () => void openProfileEditor());
    document.getElementById("btn-mm-edit-profile")?.addEventListener("click", () => void openProfileEditor());
    document.getElementById("btn-mm-switch-logout")?.addEventListener("click", () => {
      sfx.playPop();
      this.logoutAndOpenGate();
    });
    document.getElementById("btn-profile-logout")?.addEventListener("click", () => {
      sfx.playPop();
      this.logoutAndOpenGate();
    });
    document.getElementById("btn-profile-modal-close")?.addEventListener("click", () => {
      this.profileModalOpen = false;
      this.renderLobby();
    });
    document.getElementById("profile-edit-name")?.addEventListener("input", (e) => {
      this.profileDraftName = (e.target as HTMLInputElement).value;
    });
    this.root.querySelectorAll<HTMLElement>("[data-profile-skin]").forEach((btn) => {
      btn.onclick = () => {
        this.profileDraftSkin = (btn.dataset.profileSkin as CharacterSkinId) || "manager";
        sfx.playPop();
        this.renderLobby();
      };
    });
    document.getElementById("btn-profile-save")?.addEventListener("click", async () => {
      const nameVal = (document.getElementById("profile-edit-name") as HTMLInputElement | null)?.value.trim() || this.profileDraftName;
      try {
        const updated = await net.updateProfile(nameVal || net.playerName || "يوسف", this.profileDraftSkin);
        this.handlers.onSkinChange?.(updated.selectedSkin);
        this.profileModalOpen = false;
        sfx.playSuccess();
        this.showToast("✅ تم حفظ الاسم والسكين!", "success");
        this.renderLobby();
      } catch (err) {
        this.profileModalError = (err as Error).message;
        this.renderLobby();
      }
    });
    document.getElementById("btn-link-guest-submit")?.addEventListener("click", async () => {
      const email = (document.getElementById("link-guest-email") as HTMLInputElement | null)?.value.trim() || "";
      const pass = (document.getElementById("link-guest-pass") as HTMLInputElement | null)?.value || "";
      try {
        await net.linkGuestAccount(email, pass);
        sfx.playSuccess();
        this.showToast("🔒 تم ربط الحساب بنجاح!", "success");
        this.renderLobby();
      } catch (err) {
        this.profileModalError = (err as Error).message;
        sfx.playAlert();
        this.renderLobby();
      }
    });
    document.getElementById("btn-mm-copy-friend-code")?.addEventListener("click", async () => {
      await net.ensureAuthenticated();
      const code = net.myFriendCode || net.profile?.friendCode || "FR1001";
      navigator.clipboard?.writeText(code).catch(() => {});
      sfx.playSuccess();
      this.showToast(`🪪 تم نسخ كود الصداقة الخاص بك: ${code}`, "success");
    });
    document.getElementById("mm-friend-input")?.addEventListener("input", (e) => {
      this.mmFriendSearchDraft = (e.target as HTMLInputElement).value;
    });
    document.getElementById("btn-mm-add-friend")?.addEventListener("click", async () => {
      const q = (document.getElementById("mm-friend-input") as HTMLInputElement | null)?.value.trim() || this.mmFriendSearchDraft.trim();
      if (!q) {
        this.mmFriendMsg = "اكتب كود الصديق أو اسمه الأول!";
        sfx.playAlert();
        this.renderLobby();
        return;
      }
      try {
        const res = await net.sendFriendRequest(q);
        this.mmFriendSearchDraft = "";
        this.mmFriendMsg =
          res.status === "accepted"
            ? `🤝 بقيتوا أصدقاء أنت و ${res.friend.displayName}!`
            : `📩 تم إرسال طلب صداقة إلى ${res.friend.displayName}`;
        sfx.playSuccess();
        this.renderLobby();
      } catch (err) {
        this.mmFriendMsg = (err as Error).message || "تعذر إرسال طلب الصداقة";
        sfx.playAlert();
        this.renderLobby();
      }
    });
    this.root.querySelectorAll<HTMLElement>("[data-friend-respond]").forEach((btn) => {
      btn.onclick = async () => {
        const [action, friendId] = (btn.dataset.friendRespond || "").split(":");
        if (!action || !friendId) return;
        sfx.playPop();
        await net.respondFriendRequest(friendId, action as "accept" | "reject" | "remove");
        this.mmFriendMsg = action === "accept" ? "✅ تم قبول طلب الصداقة!" : "";
        this.renderLobby();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-friend-join]").forEach((btn) => {
      btn.onclick = async () => {
        const code = btn.dataset.friendJoin;
        if (!code) return;
        await this.openCityJoinModeSelector(code, "main");
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-friend-invite]").forEach((btn) => {
      btn.onclick = () => {
        const firstProj = net.projects[0];
        const code = firstProj?.inviteCode || net.group?.inviteCode || "";
        if (!code) {
          this.showToast("أنشئ مشروعاً أولاً عشان تبعت كود الدعوة لصاحبك!", "info");
          return;
        }
        const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}`;
        navigator.clipboard?.writeText(url).catch(() => {});
        sfx.playSuccess();
        this.showToast(`📩 تم نسخ رابط دعوة «${firstProj?.shopName || "المشروع"}» (${code}) لـ ${btn.dataset.friendInvite}!`, "success");
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-lb-sort]").forEach((btn) => {
      btn.onclick = async () => {
        this.mmLeaderboardSort = (btn.dataset.lbSort as GlobalLeaderboardSort) || "cash";
        sfx.playPop();
        await net.fetchGlobalLeaderboard(this.mmLeaderboardSort);
        this.renderLobby();
      };
    });
    document.getElementById("btn-mm-refresh-lb")?.addEventListener("click", async () => {
      sfx.playPop();
      await net.fetchGlobalLeaderboard(this.mmLeaderboardSort);
      await net.fetchFriends();
      this.renderLobby();
    });

    // Top bar actions
    document.getElementById("btn-menu-profile")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyDrawer = "profile";
      this.renderLobby();
    });
    document.getElementById("btn-menu-settings")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyDrawer = "settings";
      this.renderLobby();
    });
    document.getElementById("btn-menu-mute")?.addEventListener("click", () => {
      sfx.muted = !sfx.muted;
      this.renderLobby();
    });

    // Start Menu Launcher controls (Continue Saved Project vs. New Project vs. Join Friend)
    document.getElementById("start-new-shop-name")?.addEventListener("input", (e) => {
      this.hubNewShopName = (e.target as HTMLInputElement).value;
    });
    document.getElementById("start-join-code")?.addEventListener("input", (e) => {
      const code = normalizeInviteCode((e.target as HTMLInputElement).value);
      this.joinCodeDraft = code;
      this.lobbyInviteCode = code;
    });
    document.getElementById("btn-start-open-new")?.addEventListener("click", () => {
      sfx.playPop();
      this.startCreatingNew = true;
      this.hubNewShopName = "";
      this.startError = "";
      this.renderLobby();
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-new-slot]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.startCreatingNew = true;
        this.hubNewShopName = "";
        this.startError = "";
        this.renderLobby();
      };
    });
    document.getElementById("btn-start-cancel-new")?.addEventListener("click", () => {
      sfx.playPop();
      this.startCreatingNew = false;
      this.startError = "";
      this.renderLobby();
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-role]").forEach((btn) => {
      btn.onclick = () => {
        net.role = (btn.dataset.startRole as RoleId) || "manager";
        sfx.playPop();
        this.renderLobby();
      };
    });
    document.getElementById("btn-start-confirm-new")?.addEventListener("click", async () => {
      const name =
        (document.getElementById("start-new-shop-name") as HTMLInputElement | null)?.value.trim() ||
        this.hubNewShopName.trim() ||
        `سوبر ماركت ${net.playerName || "الصحاب"}`;
      this.startError = "";
      try {
        await net.ensureAuthenticated();
        const proj = await net.createProject(name, net.role, "supermarket");
        this.startCreatingNew = false;
        this.hubNewShopName = "";
        sfx.playSuccess();
        await this.handlers.onLaunchProject?.(proj, true);
      } catch (err) {
        this.startError = (err as Error).message || "تعذر إنشاء المشروع الجديد";
        sfx.playAlert();
        this.renderLobby();
      }
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-continue]").forEach((btn) => {
      const b = btn as HTMLButtonElement;
      b.onclick = async () => {
        const pid = b.dataset.startContinue;
        const proj = net.projects.find((p) => p.id === pid);
        if (!proj) return;
        b.disabled = true;
        b.textContent = "جاري الدخول...";
        this.startError = "";
        try {
          await net.ensureAuthenticated();
          await net.fetchProjects();
          const serverProj = net.projects.find((p) => p.id === proj.id);
          if (!serverProj) {
            throw new Error("المشروع غير موجود في قاعدة البيانات.");
          }
          sfx.playSuccess();
          await this.handlers.onLaunchProject?.(serverProj, false);
        } catch (err) {
          b.disabled = false;
          b.textContent = "▶️ استكمال اللعب";
          this.startError = (err as Error).message || "تعذر استكمال المشروع";
          sfx.playAlert();
          this.renderLobby();
        }
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-copy-invite]").forEach((btn) => {
      btn.onclick = () => {
        const code = btn.dataset.copyInvite || "";
        const thiefSuffix = net.hostThiefMode ? "&thief=1" : "";
        const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}${thiefSuffix}`;
        navigator.clipboard?.writeText(url).catch(() => {});
        sfx.playSuccess();
        this.showToast(
          net.hostThiefMode
            ? `📋 تم نسخ رابط الدعوة بمود الحرامي 🕵️ (${code})`
            : `📋 تم نسخ كود الدعوة: ${code}`,
          "success",
        );
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-ask-del]").forEach((btn) => {
      btn.onclick = () => {
        this.hubConfirmDeleteId = btn.dataset.startAskDel || null;
        sfx.playPop();
        this.renderLobby();
      };
    });
    document.getElementById("btn-start-cancel-del")?.addEventListener("click", () => {
      this.hubConfirmDeleteId = null;
      this.renderLobby();
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-confirm-del]").forEach((btn) => {
      btn.onclick = async () => {
        const pid = btn.dataset.startConfirmDel;
        if (!pid) return;
        await net.deleteProject(pid);
        this.hubConfirmDeleteId = null;
        sfx.playPop();
        this.showToast("🗑️ تم حذف المشروع وتفريغ الخانة!", "info");
        this.renderLobby();
      };
    });
    this.bindTeamMembershipActions();
    document.getElementById("btn-start-join-code")?.addEventListener("click", async () => {
      const typed = normalizeInviteCode(
        (document.getElementById("start-join-code") as HTMLInputElement | null)?.value || this.joinCodeDraft || "",
      );
      this.startError = "";
      await this.openCityJoinModeSelector(typed, "main");
    });

    // Main 3 tactile clay buttons (kept as fallback hooks)
    document.getElementById("btn-menu-play")?.addEventListener("click", () => {
      sfx.playPop();
      this.openAuthOrHub(true);
    });

    document.getElementById("btn-menu-coop")?.addEventListener("click", () => {
      sfx.playPop();
      this.logoutAndOpenGate();
    });

    document.getElementById("btn-menu-explore")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyDioramaPreview = true;
      this.handlers.onMenuViewChange?.("diorama");
      this.renderLobby();
    });

    // Diorama preview bar actions
    document.getElementById("btn-diorama-play")?.addEventListener("click", () => {
      sfx.playPop();
      this.openAuthOrHub(true);
    });
    document.getElementById("btn-diorama-back")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyDioramaPreview = false;
      this.handlers.onMenuViewChange?.("cafe");
      this.renderLobby();
    });

    // Drawer events
    document.getElementById("btn-drawer-close")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyDrawer = "none";
      this.renderLobby();
    });
    document.getElementById("menu-drawer-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.lobbyDrawer = "none";
        this.renderLobby();
      }
    });

    const syncInputs = () => {
      const nameVal = (document.getElementById("lobby-name") as HTMLInputElement | null)?.value.trim();
      if (nameVal) net.playerName = nameVal;
      const codeInput = document.getElementById("lobby-code") as HTMLInputElement | null;
      if (codeInput) {
        this.joinCodeDraft = normalizeInviteCode(codeInput.value);
        this.lobbyInviteCode = this.joinCodeDraft;
      }
      const grpVal = (document.getElementById("lobby-new-group") as HTMLInputElement | null)?.value;
      if (grpVal !== undefined) this.lobbyGroupName = grpVal;
    };

    document.getElementById("lobby-name")?.addEventListener("input", syncInputs);
    document.getElementById("lobby-code")?.addEventListener("input", syncInputs);
    document.getElementById("lobby-new-group")?.addEventListener("input", syncInputs);

    this.root.querySelectorAll<HTMLElement>("[data-pick-role]").forEach((btn) => {
      btn.onclick = () => {
        syncInputs();
        net.role = btn.dataset.pickRole as RoleId;
        sfx.playPop();
        this.renderLobby();
      };
    });

    document.getElementById("btn-join-code")?.addEventListener("click", async () => {
      syncInputs();
      sfx.playPop();
      this.lobbyDrawer = "none";
      await this.handlers.onJoinGame({
        playerName: net.playerName || "يوسف",
        role: net.role,
        inviteCode: this.joinCodeDraft || this.lobbyInviteCode || "MASH33",
      });
    });

    document.getElementById("btn-create-group")?.addEventListener("click", async () => {
      syncInputs();
      sfx.playPop();
      this.lobbyDrawer = "none";
      await this.handlers.onJoinGame({
        playerName: net.playerName || "يوسف",
        role: net.role,
        createGroupName: this.lobbyGroupName.trim() || "مشروع الصحاب",
      });
    });
  }

  /* =========================================================
     SCREEN 1: JOIN LOBBY WITH FRIENDS (6-Slot Code + Pedestals)
     ========================================================= */
  private renderJoinFriendsScreen() {
    const code = (this.group?.inviteCode || this.lobbyInviteCode || "MASH33").padEnd(6, " ").slice(0, 6);
    const myGroupId = this.group?.id;
    const groupTeammates = myGroupId
      ? this.streetPlayers.filter((p) => p.groupId === myGroupId)
      : [];

    const slots: Array<{ name: string; role: RoleId; isSelf?: boolean } | null> = [null, null, null, null];
    if (groupTeammates.length > 0) {
      groupTeammates.slice(0, 4).forEach((p, idx) => {
        slots[idx] = { name: p.name, role: p.role, isSelf: p.sessionId === this.selfSessionId };
      });
    } else {
      slots[0] = { name: net.playerName || "يوسف", role: net.role, isSelf: true };
    }

    const linkSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fbf2e1" stroke-width="2.5" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;

    const html = `
      <div class="clay-screen-canvas">
        <div style="display:flex; flex-direction:column; align-items:center; gap:10px; width:100%;">
          <div class="code-board-mustard">
            <div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:8px;">
              <div class="clay-cream-pill" style="padding:4px 14px; font-size:13px;">🔑 كود غرفة الأصحاب</div>
              <div style="display:flex; gap:6px;">
                <button class="clay-btn btn-ghost" style="padding:5px 11px; font-size:12px;" id="jf-join-btn">دخول الكود</button>
                <button class="clay-btn btn-mint" style="padding:5px 11px; font-size:12px;" id="jf-new-room">غرفة جديدة ✨</button>
              </div>
            </div>
            <div class="code-slots-row">
              ${Array.from({ length: 6 })
                .map(
                  (_, i) =>
                    `<input class="code-slot-input" maxlength="1" data-code-idx="${i}" value="${code[i] === " " ? "" : code[i]}" />`,
                )
                .join("")}
              <button class="copy-link-btn" id="jf-copy-link" title="نسخ كود ورابط الدعوة">${linkSvg}</button>
            </div>
          </div>
          <div style="font-size:12.5px; font-weight:800; color:#7e5232;">
            ابعت الكود لأصحابك عشان يظهروا معاك على المنصات قبل اختيار المشروع!
          </div>
        </div>

        <div class="pedestals-row">
          ${slots
            .map((slot, idx) =>
              slot
                ? `
                  <div class="pedestal-slot">
                    <div class="pedestal-check">✓</div>
                    <img src="${characterSpriteUrl(slot.role)}" alt="${slot.name}" style="height:126px; width:auto; object-fit:contain; filter:drop-shadow(0 8px 12px rgba(90,46,18,0.28)); margin-bottom:-6px;" />
                    <div class="pedestal-disc"></div>
                    <div class="clay-cream-pill" style="padding:4px 12px; font-size:12px;">
                      ${ROLES[slot.role].emoji} ${slot.name}${slot.isSelf ? " (أنت)" : ""}
                    </div>
                  </div>
                `
                : `
                  <div class="pedestal-slot">
                    <button class="pedestal-plus-btn" data-invite-slot="${idx}" title="دعوة صديق">+</button>
                    <div class="pedestal-disc"></div>
                    <div style="font-size:11.5px; font-weight:800; color:#966b47;">في انتظار صديق</div>
                  </div>
                `,
            )
            .join("")}
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; width:100%; max-width:920px; gap:12px; flex-wrap:wrap;">
          <button class="clay-cream-pill" id="jf-back" style="cursor:pointer; border:none;">
            ↩️ القائمة الرئيسية
          </button>
          <button class="clay-cta-coral" id="jf-next">
            التالي: اختار المشروع ▶
          </button>
          <div class="clay-cream-pill" style="padding:5px 12px;">
            <span>👤</span>
            <input id="jf-player-name" value="${net.playerName}" placeholder="اسمك" style="border:none; background:transparent; font-family:inherit; font-weight:900; color:#6c3e20; width:96px; outline:none;" />
          </div>
        </div>
      </div>
    `;

    if (!this.setRootHtml(html)) return;

    const slotInputs = Array.from(this.root.querySelectorAll<HTMLInputElement>("[data-code-idx]"));
    const readCode = () => slotInputs.map((el) => el.value.toUpperCase()).join("").trim();

    slotInputs.forEach((inp, idx) => {
      inp.addEventListener("input", () => {
        inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (inp.value && idx < 5) slotInputs[idx + 1]?.focus();
        const combined = readCode();
        if (combined) this.lobbyInviteCode = combined;
      });
      inp.addEventListener("keydown", (ev) => {
        if (ev.key === "Backspace" && !inp.value && idx > 0) {
          slotInputs[idx - 1]?.focus();
        } else if (ev.key === "Enter") {
          document.getElementById("jf-join-btn")?.click();
        }
      });
      inp.addEventListener("paste", (ev) => {
        const text = ev.clipboardData?.getData("text")?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
        if (!text) return;
        ev.preventDefault();
        text.split("").forEach((ch, j) => {
          if (slotInputs[j]) slotInputs[j].value = ch;
        });
        this.lobbyInviteCode = text;
      });
    });

    document.getElementById("jf-player-name")?.addEventListener("input", (e) => {
      const val = (e.target as HTMLInputElement).value.trim();
      if (val) net.playerName = val;
    });

    document.getElementById("jf-copy-link")?.addEventListener("click", () => {
      const invite = this.group?.inviteCode || this.lobbyInviteCode || "MASH33";
      const shareUrl = `${window.location.origin}/?code=${invite}`;
      navigator.clipboard?.writeText(shareUrl).catch(() => {});
      sfx.playSuccess();
      this.showToast(`🔗 تم نسخ رابط الدعوة (${invite})!`, "success");
    });

    this.root.querySelectorAll("[data-invite-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("jf-copy-link")?.click();
      });
    });

    document.getElementById("jf-join-btn")?.addEventListener("click", async () => {
      const entered = readCode() || "MASH33";
      this.lobbyInviteCode = entered;
      sfx.playPop();
      await this.ensureLobbyConnected();
      this.showToast(`🔑 تم الاتصال بالغرفة ${entered}`, "success");
    });

    document.getElementById("jf-new-room")?.addEventListener("click", async () => {
      sfx.playPop();
      const gName = `مشروع ${net.playerName || "الصحاب"}`;
      await this.ensureLobbyConnected(gName);
      this.showToast("✨ تم فتح غرفة جديدة! ابعت الكود لأصحابك", "success");
    });

    document.getElementById("jf-back")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "main";
      this.handlers.onMenuViewChange?.("cafe");
      this.renderLobby();
    });

    document.getElementById("jf-next")?.addEventListener("click", async () => {
      sfx.playPop();
      if (!net.streetRoom) await this.ensureLobbyConnected();
      this.lobbyScreen = "choose_project";
      this.renderLobby();
    });
  }

  /* =========================================================
     SCREEN 2: CHOOSE PROJECT TO START WITH (3+ Clay Cards)
     ========================================================= */
  private renderChooseProjectScreen() {
    const featuredIds: Array<Exclude<BusinessType, "empty">> = ["cafe", "supermarket", "gaming"];
    const extraIds: Array<Exclude<BusinessType, "empty">> = ["bakery", "bookstore"];
    const bgByBiz: Record<string, string> = {
      cafe: "#f7e0d2",
      supermarket: "#bfe6e1",
      gaming: "#f7b5a4",
    };

    const cash = this.group?.cash ?? 5000;
    const hype = this.group?.hype ?? 15;

    const html = `
      <div class="clay-screen-canvas">
        <div class="clay-cream-pill" style="padding:8px 22px; font-size:14px;">
          <span>👤 ${net.playerName}</span>
          <span style="opacity:0.35;">|</span>
          <span>🏪 اختار نوع مشروعكم</span>
          <span style="opacity:0.35;">|</span>
          <span>💰 ${cash.toLocaleString("en-US")} ج.م</span>
          <span style="opacity:0.35;">|</span>
          <span>⚡ ${hype}</span>
        </div>

        <div style="display:flex; flex-direction:column; align-items:center; gap:14px; width:100%;">
          <div class="project-cards-row">
            ${featuredIds
              .map((id) => {
                const b = BUSINESSES[id];
                const isSel = this.rentBizType === id;
                const popScore = id === "cafe" ? 85 : id === "supermarket" ? 90 : 88;
                const hypeScore = id === "gaming" ? 95 : id === "cafe" ? 82 : 76;
                return `
                  <div class="project-clay-card ${isSel ? "selected" : ""}" data-choose-biz="${id}">
                    <div class="project-art-box" style="background:${bgByBiz[id]};">
                      ${renderShopPreviewSvg(id)}
                    </div>
                    <div class="clay-cream-pill" style="padding:5px 16px; font-size:15px;">
                      ${b.emoji} ${b.titleAr}
                    </div>
                    <div style="font-size:11.5px; color:#7b5234; text-align:center; line-height:1.45; min-height:34px;">
                      ${b.descAr}
                    </div>
                    <div class="gauge-trio">
                      <div class="clay-gauge">
                        <div class="clay-gauge-ring" style="border:4px solid #e6b048;">🪙</div>
                        <span class="clay-gauge-val">${b.setupCost} ج.م</span>
                      </div>
                      <div class="clay-gauge">
                        <div class="clay-gauge-ring" style="border:4px solid #f0be53;">⭐</div>
                        <span class="clay-gauge-val">طلب ${popScore}%</span>
                      </div>
                      <div class="clay-gauge">
                        <div class="clay-gauge-ring" style="border:4px solid #5bc5d4;">⚡</div>
                        <span class="clay-gauge-val">هايب ${hypeScore}%</span>
                      </div>
                    </div>
                    <button class="mustard-check-btn">${isSel ? "✓ تم الاختيار" : "✓"}</button>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
            ${extraIds
              .map((id) => {
                const b = BUSINESSES[id];
                const isSel = this.rentBizType === id;
                return `
                  <button class="clay-cream-pill" data-choose-biz="${id}" style="cursor:pointer; border:3px solid ${isSel ? "#e47052" : "rgba(173,134,92,0.35)"};">
                    ${b.emoji} ${b.titleAr} (${b.setupCost} ج.م) ${isSel ? "✓" : ""}
                  </button>
                `;
              })
              .join("")}
          </div>
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; width:100%; max-width:920px; gap:12px;">
          <button class="clay-cream-pill" id="cp-back" style="cursor:pointer; border:none;">◀ رجوع للأصدقاء</button>
          <button class="clay-cta-coral" id="cp-next">التالي: توزيع الأدوار ▶</button>
        </div>
      </div>
    `;

    if (!this.setRootHtml(html)) return;

    this.root.querySelectorAll<HTMLElement>("[data-choose-biz]").forEach((el) => {
      el.addEventListener("click", () => {
        this.rentBizType = el.dataset.chooseBiz as Exclude<BusinessType, "empty">;
        sfx.playPop();
        this.renderChooseProjectScreen();
      });
    });

    document.getElementById("cp-back")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "join_friends";
      this.renderLobby();
    });

    document.getElementById("cp-next")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "choose_roles";
      this.renderLobby();
    });
  }

  /* =========================================================
     SCREEN 3: ROLES FOR EACH USER (4 Vertical Colored Cards)
     ========================================================= */
  private renderChooseRolesScreen() {
    const roleOrder: RoleId[] = ["manager", "marketing", "ops", "finance"];
    const myGroupId = this.group?.id;
    const teammates = myGroupId ? this.streetPlayers.filter((p) => p.groupId === myGroupId) : [];

    const html = `
      <div class="clay-screen-canvas">
        <div class="clay-cream-pill" style="padding:8px 26px; gap:20px; font-size:14px;">
          <span>⭐ اختيار الأدوار</span>
          <span style="opacity:0.35;">|</span>
          <span>🏆 فريق ${this.group?.name || "المشروع"}</span>
          <span style="opacity:0.35;">|</span>
          <span>🎮 ${BUSINESSES[this.rentBizType].titleAr}</span>
        </div>

        <div class="roles-clay-grid">
          ${roleOrder
            .map((r) => {
              const role = ROLES[r];
              const isSelected = net.role === r;
              const claimants = teammates.filter((t) => t.role === r);
              const badgeText =
                claimants.length > 0
                  ? claimants.map((c) => (c.sessionId === this.selfSessionId ? "أنت" : c.name)).join("، ")
                  : isSelected
                    ? "أنت"
                    : "";
              return `
                <div class="role-clay-pillar r-${r} ${isSelected ? "selected" : ""}" data-pick-role-card="${r}">
                  ${badgeText ? `<div class="role-avatar-medal">🏅 ${badgeText}</div>` : ""}
                  <img src="${characterSpriteUrl(r)}" alt="${role.titleAr}" style="height:98px; width:auto; object-fit:contain; filter:drop-shadow(0 6px 10px rgba(0,0,0,0.24)); margin:2px 0;" />
                  <div class="role-title-slot">${role.titleAr}</div>
                  <div class="role-desc-text">${role.shortDescAr}</div>
                  <div style="font-size:11px; opacity:0.9; font-weight:800;">🎯 ${role.miniGameNameAr}</div>
                  <div class="role-pick-pill">${isSelected ? "✓ دورك الحالي" : "اختر هذا الدور"}</div>
                </div>
              `;
            })
            .join("")}
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; width:100%; max-width:920px; gap:12px;">
          <button class="clay-cream-pill" id="cr-back" style="cursor:pointer; border:none;">◀ رجوع للمشروع</button>
          <button class="clay-cta-coral" id="cr-next">التالي: استئجار مكان المحل ▶</button>
        </div>
      </div>
    `;

    if (!this.setRootHtml(html)) return;

    this.root.querySelectorAll<HTMLElement>("[data-pick-role-card]").forEach((card) => {
      card.addEventListener("click", () => {
        const picked = card.dataset.pickRoleCard as RoleId;
        net.role = picked;
        this.handlers.onRoleChange?.(picked);
        sfx.playPop();
        this.renderChooseRolesScreen();
      });
    });

    document.getElementById("cr-back")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "choose_project";
      this.renderLobby();
    });

    document.getElementById("cr-next")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "rent_place";
      this.handlers.onMenuViewChange?.("rent");
      if (this.selectedRentPlotId) {
        this.handlers.onRentFocusPlot?.(this.selectedRentPlotId);
      }
      this.renderLobby();
    });
  }

  /* =========================================================
     SCREEN 4: RENT THE PLACE FOR THE SHOP (Over Live 3D Map)
     ========================================================= */
  private renderRentPlaceScreen() {
    const emptyPlots = Object.values(this.plots).filter((p) => p.businessType === "empty");
    const chosenPlot =
      emptyPlots.find((p) => p.id === this.selectedRentPlotId) ||
      emptyPlots[0] ||
      Object.values(this.plots)[0];

    if (chosenPlot && this.selectedRentPlotId !== chosenPlot.id) {
      this.selectedRentPlotId = chosenPlot.id;
    }

    const biz = BUSINESSES[this.rentBizType];
    const cash = this.group?.cash ?? 5000;
    const rep = this.group?.reputation ?? 25;
    const hype = this.group?.hype ?? 15;
    const rentDay = chosenPlot?.rentPerDay ?? 200;
    const totalCost = biz.setupCost + rentDay;
    const posLabel =
      chosenPlot?.position === "corner"
        ? "ناصية (×1.30 زحمة)"
        : chosenPlot?.position === "mid"
          ? "شارع رئيسي (×1.00)"
          : chosenPlot?.position === "end"
            ? "آخر الشارع (×0.85)"
            : "داخل الحارة (×0.70)";
    const myExistingShop = Object.values(this.plots).find((p) => p.groupId && p.groupId === this.group?.id);

    const html = `
      <div class="rent-overlay-stage">
        <div class="rent-top-bar">
          <div style="display:flex; align-items:center; gap:10px;">
            <button class="clay-cream-pill" id="rp-back" style="cursor:pointer; border:none; padding:8px 14px;">◀ رجوع</button>
            <span class="rent-stat-chip">🪙 ${cash.toLocaleString("en-US")} ج.م</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="rent-stat-chip">⚡ هايب ${hype}</span>
            <span class="rent-stat-chip" style="background:#eab349; color:#3d240b;">⭐ سمعة ${rep}</span>
          </div>
        </div>

        <div class="rent-bottom-row">
          <div style="display:flex; gap:8px; align-items:center; pointer-events:auto;">
            <button class="clay-cream-pill" id="rp-prev-plot" style="cursor:pointer; border:none; padding:9px 14px;">◀ قطعة سابقة</button>
            <button class="clay-cream-pill" id="rp-next-plot" style="cursor:pointer; border:none; padding:9px 14px;">قطعة تالية ▶</button>
            ${
              myExistingShop
                ? `<button class="clay-btn btn-mint" id="rp-enter-existing">🚶 دخول الشارع (${myExistingShop.shopName})</button>`
                : ""
            }
          </div>

          <div class="rent-drawer-card">
            <div class="rent-plot-preview">
              ${renderEmptyPlotPreviewSvg()}
              <div style="text-align:left; flex:1;">
                <div style="font-size:15px; font-weight:900; color:#6a3d20;">
                  📍 ${chosenPlot?.nameAr || "قطعة متاحة"}
                </div>
                <div style="font-size:11.5px; font-weight:800; color:#9a673f; margin-top:2px;">
                  ${posLabel}
                </div>
                <div style="font-size:11px; color:#508c81; font-weight:800; margin-top:3px;">
                  اضغط على أي دبوس 3D في الخريطة للاختيار
                </div>
              </div>
            </div>

            <div class="gauge-trio">
              <div class="clay-gauge">
                <div class="clay-gauge-ring" style="border:4px solid #5ac4b7;">👣</div>
                <span class="clay-gauge-val">زحمة ${chosenPlot?.baseTraffic ?? 90}</span>
              </div>
              <div class="clay-gauge">
                <div class="clay-gauge-ring" style="border:4px solid #e8b04b;">🪙</div>
                <span class="clay-gauge-val">${rentDay} ج.م/يوم</span>
              </div>
              <div class="clay-gauge">
                <div class="clay-gauge-ring" style="border:4px solid #ee7959;">🔑</div>
                <span class="clay-gauge-val">${biz.setupCost} تجهيز</span>
              </div>
            </div>

            <div>
              <label style="font-size:11.5px; font-weight:900; color:#6a3d20; display:block; margin-bottom:4px;">
                اسم ${biz.titleAr}
              </label>
              <input class="clay-input" id="rp-shop-name" value="${this.rentShopName}" placeholder="${biz.titleAr} - ${this.group?.name || "الصحاب"}" />
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; font-size:13px; font-weight:900; color:#6a3d20; padding:0 4px;">
              <span>إجمالي الافتتاح:</span>
              <span>🪙 ${totalCost.toLocaleString("en-US")} ج.م</span>
            </div>

            <button class="clay-cta-coral" id="rp-confirm-rent" style="width:100%; padding:12px 18px;">
              استئجار وفتح المحل 🚀
            </button>
          </div>
        </div>
      </div>
    `;

    if (!this.setRootHtml(html)) return;

    document.getElementById("rp-shop-name")?.addEventListener("input", (e) => {
      this.rentShopName = (e.target as HTMLInputElement).value;
    });

    const cyclePlot = (delta: number) => {
      if (emptyPlots.length === 0) return;
      const curIdx = Math.max(0, emptyPlots.findIndex((p) => p.id === chosenPlot?.id));
      const next = emptyPlots[(curIdx + delta + emptyPlots.length) % emptyPlots.length];
      this.selectedRentPlotId = next.id;
      this.handlers.onRentFocusPlot?.(next.id);
      sfx.playPop();
      this.renderRentPlaceScreen();
    };

    document.getElementById("rp-prev-plot")?.addEventListener("click", () => cyclePlot(-1));
    document.getElementById("rp-next-plot")?.addEventListener("click", () => cyclePlot(1));

    document.getElementById("rp-back")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyScreen = "choose_roles";
      this.handlers.onMenuViewChange?.("cafe");
      this.renderLobby();
    });

    document.getElementById("rp-enter-existing")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onEnterWorld?.(net.role);
    });

    document.getElementById("rp-confirm-rent")?.addEventListener("click", () => {
      if (!chosenPlot) {
        this.handlers.onEnterWorld?.(net.role);
        return;
      }
      sfx.playSuccess();
      const finalName = this.rentShopName.trim() || `${biz.titleAr} - ${this.group?.name || "الصحاب"}`;
      net.rentPlot(chosenPlot.id, this.rentBizType, finalName);
      this.handlers.onEnterWorld?.(net.role);
    });
  }

  private renderStreetPanel(myOwnedPlot?: PlotSnapshot): string {
    if (!this.selectedPlot) {
      return `
        <h3 style="font-size:16px; font-weight:900; color:var(--teal); margin-bottom:6px;">🗺️ مرحبًا في حي المشاريع!</h3>
        <p style="font-size:13px; color:var(--muted); line-height:1.6; margin-bottom:10px;">
          اسحب الخريطة، واضغط على أي <b>أرض فاضية (للإيجار)</b> عشان تبدأ مشروعك، أو اضغط على <b>محل جارك</b> تزوره وتقيّمه!
        </p>
        ${
          myOwnedPlot
            ? `<div style="background:#e9f6f3; border-radius:12px; padding:10px; margin-bottom:10px;">
                 <div style="font-weight:900; color:var(--teal);">🏪 محلكم: ${myOwnedPlot.shopName}</div>
                 <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">${myOwnedPlot.nameAr} · مستوى ${myOwnedPlot.level}</div>
                 <button class="clay-btn btn-primary" style="width:100%;" id="btn-enter-own">🚪 ادخل المحل وابدأ الشيفت</button>
               </div>`
            : `<div class="saber-tip">💡 نصيحة: اختار قطعة "حارة" رخيصة في البداية، أو راهن على "الناصية" عشان زحمة ×1.30!</div>`
        }
        <div style="margin-top:10px; display:flex; gap:6px;">
          <input class="clay-input" id="street-chat-input" placeholder="ابعت كلمة في الشارع..." />
          <button class="clay-btn btn-teal" id="btn-street-chat">قول 💬</button>
        </div>
      `;
    }

    const p = this.selectedPlot;
    const def = district.plots.find((d) => d.id === p.id);
    const neighbors = (def?.neighbors ?? []).map((nid) => this.plots[nid]).filter(Boolean);
    const posLabel =
      p.position === "corner" ? "ناصية (×1.30 زحمة)" : p.position === "mid" ? "نص الشارع (×1.00)" : p.position === "end" ? "آخر الشارع (×0.85)" : "داخل الحارة (×0.70)";

    if (p.businessType === "empty") {
      const selectedBiz = BUSINESSES[this.rentBizType];
      const synergyPreview = calcNeighborModifier(
        this.rentBizType,
        neighbors.map((n) => ({ businessType: n.businessType, reputation: n.reputation })),
        district.synergy,
      );
      const totalNeeded = selectedBiz.setupCost + p.rentPerDay;

      return `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <h3 style="font-size:16px; font-weight:900; color:var(--teal);">🏷️ ${p.nameAr}</h3>
          <span class="badge">${posLabel}</span>
        </div>
        <div style="font-size:12px; color:var(--muted); margin-bottom:10px;">
          زحمة أساسية: <b>${p.baseTraffic}</b> · إيجار اليوم: <b>${p.rentPerDay} ج.م</b>
        </div>

        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">اختار نوع المشروع:</label>
        <select class="clay-select" id="rent-biz-select" style="margin-bottom:8px;">
          ${Object.values(BUSINESSES)
            .map(
              (b) =>
                `<option value="${b.id}" ${this.rentBizType === b.id ? "selected" : ""}>${b.emoji} ${b.titleAr} (تجهيز ${b.setupCost} ج.م)</option>`,
            )
            .join("")}
        </select>

        <div style="background:#fff; border-radius:12px; padding:8px 10px; font-size:12px; margin-bottom:8px; border:1.5px solid rgba(31,75,79,0.1);">
          <div>${selectedBiz.descAr}</div>
          <div style="margin-top:4px; font-weight:800; color:${synergyPreview >= 1 ? "#2f7a68" : "#b53d2a"};">
            🤝 معامل توافق الجيران: ×${synergyPreview} ${synergyPreview > 1 ? "(مكمّل ممتاز!)" : synergyPreview < 0.9 ? "(منافسة نفس النشاط!)" : ""}
          </div>
        </div>

        <input class="clay-input" id="rent-shop-name" value="${this.rentShopName}" placeholder="اسم المحل (مثلاً: قهوة النصر)" style="margin-bottom:8px;" />
        <button class="clay-btn btn-primary" style="width:100%;" id="btn-rent-plot">
          استئجر وافتح المحل (${totalNeeded} ج.م) 🚀
        </button>
      `;
    }

    const isMine = p.groupId === this.group?.id;
    const biz = BUSINESSES[p.businessType as Exclude<BusinessType, "empty">];
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <h3 style="font-size:16px; font-weight:900; color:var(--teal);">${p.isRival ? "😈" : biz?.emoji || "🏪"} ${p.shopName}</h3>
        <span class="badge">مستوى ${p.level}</span>
      </div>
      <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">
        ${p.nameAr} · ${posLabel}<br/>
        المالك: <b>${p.groupName}</b> · التقييم: ⭐ ${p.avgRating || "-"} (${p.reviewsCount} ريفيو)
      </div>
      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <span class="stat-pill rep">⭐ ${p.reputation}</span>
        <span class="stat-pill hype">⚡ ${p.hype}</span>
      </div>

      ${
        isMine
          ? `<button class="clay-btn btn-primary" style="width:100%; margin-bottom:8px;" id="btn-enter-selected">🚪 ادخل المحل وابدأ الشيفت</button>`
          : `<div style="background:#fff; border-radius:12px; padding:10px; border:1.5px solid rgba(31,75,79,0.1);">
               <div style="font-size:12px; font-weight:800; margin-bottom:6px;">زور المحل واشتري بـ 30 ج.م (+15 XP) وسيب ريفيو:</div>
               <div style="display:flex; gap:6px; justify-content:space-between;">
                 <button class="clay-btn btn-mint" style="flex:1;" data-rate="5">😍 5★</button>
                 <button class="clay-btn btn-mustard" style="flex:1;" data-rate="4">👍 4★</button>
                 <button class="clay-btn btn-coral" style="flex:1;" data-rate="2">😒 2★</button>
               </div>
             </div>`
      }
    `;
  }

  private renderStreetRightWidgets(): string {
    const activeShops = Object.values(this.plots)
      .filter((p) => p.businessType !== "empty")
      .sort((a, b) => b.reputation + b.hype * 0.5 - (a.reputation + a.hype * 0.5))
      .slice(0, 5);

    return `
      <div class="clay-card" style="padding:10px 12px;">
        <div style="font-weight:900; font-size:12.5px; color:var(--teal); margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
          <span>🏆 أشهر محلات الحي</span>
          <span style="font-size:10px; color:var(--muted); font-weight:700;">أعلى 4</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:4px;">
          ${activeShops
            .slice(0, 3)
            .map(
              (s, idx) => `
              <button class="clay-btn btn-ghost" style="justify-content:space-between; width:100%; padding:4px 6px; font-size:10px; border-radius:10px;" data-focus-plot="${s.id}">
                <span style="max-width:94px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">#${idx + 1} ${s.isRival ? "😈" : "🏪"} ${s.shopName}</span>
                <span style="white-space:nowrap; font-size:9.5px;">⭐${s.reputation}</span>
              </button>
            `,
            )
            .join("")}
        </div>
        <div class="saber-tip" id="saber-box" style="cursor:pointer; margin-top:5px; padding:5px 7px; font-size:10px; border-radius:10px; line-height:1.35;">
          ${SABER_QUOTES[this.saberIdx % SABER_QUOTES.length]}
        </div>
      </div>
    `;
  }

  private renderShopBanners(): string {
    const banners: string[] = [];
    const activeEventId = String(this.shopState.activeEventId || "");
    const eventResolved = Boolean(this.shopState.eventResolved);
    if (activeEventId && !eventResolved && activeEventId !== "shoplifter" && activeEventId !== "power_outage") {
      const evt = CHAOS_EVENTS.find((e) => e.id === activeEventId);
      if (evt) {
        banners.push(`
          <div class="chaos-banner" style="margin-top:8px;">
            <div>
              <div style="font-weight:900; font-size:15px;">${evt.titleAr} (${Number(this.shopState.eventTimer || 0)}ث)</div>
              <div style="font-size:12px; opacity:0.95;">${evt.descAr}</div>
            </div>
            <button class="clay-btn btn-mustard" id="btn-resolve-event">${evt.actionLabelAr} ⚡</button>
          </div>
        `);
      }
    }

    const voteId = String(this.shopState.voteId || "");
    if (voteId) {
      const secs = Math.max(0, Math.ceil((Number(this.shopState.voteEndsAt || 0) - Date.now()) / 1000));
      banners.push(`
        <div class="vote-banner" style="margin-top:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
            <div>
              <div style="font-weight:900; font-size:14px;">🗳️ تصويت جماعي (${secs}ث): ${this.shopState.voteTitleAr}</div>
              <div style="font-size:11.5px; opacity:0.85;">
                الأصوات: ${this.votes.map((v) => `${v.playerName}: ${v.choice === "yes" ? "👍" : "👎"}`).join(" · ") || "في الانتظار"}
              </div>
            </div>
            <div style="display:flex; gap:6px;">
              <button class="clay-btn btn-mint" id="btn-vote-yes">موافق 👍</button>
              <button class="clay-btn btn-coral" id="btn-vote-no">رافض 👎</button>
            </div>
          </div>
        </div>
      `);
    }

    return banners.join("");
  }

  private renderShopPanel(): string {
    const shiftActive = Boolean(this.shopState.shiftActive);
    const timeLeft = Number(this.shopState.shiftTimeLeft || 0);
    const stock = Number(this.shopState.stock || 0);
    const clean = Number(this.shopState.cleanliness || 80);
    const quality = Number(this.shopState.stockQuality || 75);
    const served = Number(this.shopState.customersServed || 0);
    const lost = Number(this.shopState.customersLost || 0);

    return `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:6px;">
        <div>
          <div style="font-weight:900; font-size:14.5px; color:var(--teal);">
            ${this.shopState.shopName || "المحل"}
          </div>
          <div style="font-size:11px; color:var(--muted); font-weight:800;">
            📦 <b style="color:${stock < 8 ? "#b53d2a" : "inherit"}">${stock}</b> · ✨ ${quality}% · 🧹 ${clean}%
          </div>
        </div>
        ${
          shiftActive
            ? `<span class="badge" style="background:var(--coral); color:#fff; font-size:12.5px; white-space:nowrap;">⏱️ ${timeLeft}ث</span>`
            : `<button class="clay-btn btn-primary" style="padding:7px 11px; font-size:12px; white-space:nowrap; flex-shrink:0;" id="btn-start-shift">▶️ ابدأ</button>`
        }
      </div>

      ${
        shiftActive
          ? `<div style="display:flex; justify-content:space-between; font-size:12px; background:#fff; padding:6px 10px; border-radius:10px; margin-bottom:8px;">
               <span>✅ اتخدموا: <b>${served}</b></span>
               <span>😠 مشيوا: <b>${lost}</b></span>
               <span>💵 إيراد: <b>${this.shopState.shiftRevenue || 0} ج.م</b></span>
             </div>`
          : ""
      }

      <div class="role-tabs">
        ${(Object.keys(ROLES) as RoleId[])
          .map(
            (r) => `<button class="role-tab ${this.activeTab === r ? "active" : ""}" data-tab="${r}">
              ${ROLES[r].emoji} ${ROLES[r].titleAr.split(" ")[0]}
            </button>`,
          )
          .join("")}
      </div>

      ${this.renderRoleTabContent()}
    `;
  }

  private renderRoleTabContent(): string {
    if (this.activeTab === "finance") {
      const debt = Number(this.shopState.debt || 0);
      const cam = Boolean(this.shopState.cameraInstalled);
      const waitingCusts = this.simCustomers.filter((c) => c.state === "queued" || c.state === "checking_out");

      return `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-weight:800; font-size:13px;">🧾 طابور الكاشير (${waitingCusts.length}):</span>
          <button class="clay-btn btn-primary" style="padding:5px 10px; font-size:12px;" id="btn-panel-cashier">افتح الكاشير 💳</button>
        </div>
        ${
          waitingCusts.length === 0
            ? `<div style="text-align:center; padding:12px; color:var(--muted); font-size:12px; background:#fff; border-radius:12px;">
                 ${this.shopState.shopOpen ? "الزباين بيتسوقوا على الرفوف حاليًا..." : "افتح المحل 🟢 عشان الزباين تبدأ تتسوق!"}
               </div>`
            : waitingCusts
                .map((c) => {
                  const pct = Math.max(0, Math.min(100, Math.round((c.patience / Math.max(1, c.maxPatience)) * 100)));
                  return `
                    <div class="order-card">
                      <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:800;">
                        <span>${c.avatarEmoji} ${c.nameAr} ${c.isVip ? "🌟VIP" : ""}</span>
                        <span>${c.paymentMethod === "cash" ? "💵 كاش" : "💳 فيزا"} · ${c.totalPrice} ج.م</span>
                      </div>
                      <div class="patience-bar"><div class="patience-fill ${pct < 35 ? "low" : ""}" style="width:${pct}%"></div></div>
                      <button class="clay-btn btn-mustard" style="width:100%; font-size:12px;" data-open-cust-cashier="${c.id}">
                        🧾 امسح المنتجات واحسب (${c.cartItems.length} أصناف)
                      </button>
                    </div>
                  `;
                })
                .join("")
        }

        <div style="border-top:1.5px dashed rgba(31,75,79,0.15); margin-top:10px; padding-top:8px; display:flex; flex-direction:column; gap:6px;">
          <div style="font-size:12px; font-weight:800;">🏦 إدارة المالية (الديون: ${debt} ج.م):</div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="clay-btn btn-teal" style="flex:1; font-size:12px;" id="btn-cam" ${cam ? "disabled" : ""}>
              ${cam ? "📹 الكاميرا شغالة ✅" : "📹 كاميرا مراقبة (400 ج.م)"}
            </button>
            <button class="clay-btn btn-mustard" style="font-size:12px;" id="btn-loan">قرض +1500</button>
            ${debt > 0 ? `<button class="clay-btn btn-mint" style="font-size:12px;" id="btn-repay">سداد 600</button>` : ""}
          </div>
        </div>
      `;
    }

    if (this.activeTab === "marketing") {
      return `
        <div style="font-weight:800; font-size:13px; margin-bottom:6px;">📱 ميني-جيم البوست الفيروسي:</div>
        <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:8px;">
          <select class="clay-select" id="mkt-platform">
            ${MARKETING_POST_PARTS.platforms
              .map((p) => `<option value="${p.id}" ${this.mktPlatform === p.id ? "selected" : ""}>${p.labelAr} (${p.cost} ج.م)</option>`)
              .join("")}
          </select>
          <select class="clay-select" id="mkt-content">
            ${MARKETING_POST_PARTS.contents
              .map((c) => `<option value="${c.id}" ${this.mktContent === c.id ? "selected" : ""}>${c.labelAr}</option>`)
              .join("")}
          </select>
          <select class="clay-select" id="mkt-hashtag">
            ${MARKETING_POST_PARTS.hashtags
              .map((h) => `<option value="${h.id}" ${this.mktHashtag === h.id ? "selected" : ""}>${h.labelAr}</option>`)
              .join("")}
          </select>
          <button class="clay-btn btn-coral" id="btn-run-post">🚀 انشر البوست وارفع الهايب</button>
          ${this.postFeedback ? `<div class="saber-tip">${this.postFeedback}</div>` : ""}
        </div>

        <div style="border-top:1.5px dashed rgba(31,75,79,0.15); padding-top:8px;">
          <div style="font-weight:800; font-size:13px; margin-bottom:6px;">🎥 ميني-جيم DM ملك المؤثرة:</div>
          <div style="display:flex; gap:5px;">
            <button class="clay-btn btn-ghost" style="flex:1; font-size:11.5px;" data-dm="formal">رسمي 📩</button>
            <button class="clay-btn btn-mint" style="flex:1; font-size:11.5px;" data-dm="funny">هزار 😂 (مجاني)</button>
            <button class="clay-btn btn-mustard" style="flex:1; font-size:11.5px;" data-dm="cash">عرض 250 ج.م 💰</button>
          </div>
          ${this.dmReply ? `<div class="log-line" style="margin-top:6px; font-weight:700;">${this.dmReply}</div>` : ""}
        </div>
      `;
    }

    if (this.activeTab === "ops") {
      const sup = SUPPLIERS.find((s) => s.id === this.selectedSupplierId) ?? SUPPLIERS[0];
      const previewCost = calcSafePurchaseCost(sup.unitPrice, 20, this.haggleDiscount);
      return `
        <div style="font-weight:800; font-size:13px; margin-bottom:6px;">🤝 ميني-جيم المفاوضة مع المورد (+20 قطعة):</div>
        <select class="clay-select" id="ops-supplier" style="margin-bottom:6px;">
          ${SUPPLIERS.map(
            (s) =>
              `<option value="${s.id}" ${s.id === this.selectedSupplierId ? "selected" : ""}>${s.nameAr} (${s.unitPrice} ج.م/قطعة · جودة ${s.quality}%)</option>`,
          ).join("")}
        </select>
        <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">${sup.descAr}</div>

        <div style="background:#fff; padding:10px; border-radius:12px; margin-bottom:8px; border:1.5px solid rgba(31,75,79,0.12);">
          <div style="font-size:13px; font-weight:800;">
            السعر الحالي: <span style="color:var(--terracotta);">${previewCost} ج.م</span>
            ${this.haggleDiscount > 0 ? `<span class="badge">خصم ${Math.round(this.haggleDiscount * 100)}%</span>` : ""}
          </div>
          <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">
            محاولات الفصال: ${this.haggleTries}/${sup.patience} ${this.haggleWalkedOut ? "— المورد زعل ومشي! 😅" : ""}
          </div>
        </div>

        <div style="display:flex; gap:6px; margin-bottom:10px;">
          <button class="clay-btn btn-mustard" style="flex:1;" id="btn-haggle" ${this.haggleWalkedOut || this.haggleTries >= sup.patience ? "disabled" : ""}>
            💬 فاصل (-12% سعر)
          </button>
          <button class="clay-btn btn-mint" style="flex:1;" id="btn-buy-stock" ${this.haggleWalkedOut ? "disabled" : ""}>
            📦 اشتري الآن
          </button>
        </div>

        <button class="clay-btn btn-ghost" style="width:100%;" id="btn-clean-shop">🧹 نضّف المحل (+20% نظافة)</button>
      `;
    }

    // Manager tab
    const mult = Number(this.shopState.priceMultiplier || 1.0);
    const activeDispute = MANAGER_DISPUTES.find((d) => d.id === this.shopState.activeDisputeId);

    return `
      <div style="font-weight:800; font-size:12.5px; margin-bottom:4px;">🏷️ الأسعار العامة (×${mult})</div>
      <input type="range" min="0.6" max="1.8" step="0.1" value="${mult}" id="mgr-price-slider" style="width:100%; accent-color:var(--terracotta); margin-bottom:4px;" />
      <div style="font-size:11px; font-weight:800; color:${mult > 1.35 ? "#b53d2a" : "var(--muted)"}; margin-bottom:10px;">
        ${mult > 1.35 ? "🔴 غالي" : mult < 0.85 ? "💚 رخيص" : "✅ متوازن"}
      </div>

      ${
        activeDispute
          ? `<div style="background:#fff0eb; border:2px solid var(--coral); border-radius:12px; padding:9px; margin-bottom:9px;">
               <div style="font-weight:900; font-size:12.5px; color:#b53d2a;">⚡ ${activeDispute.titleAr}</div>
               <div style="display:flex; flex-direction:column; gap:5px; margin-top:6px;">
                 ${activeDispute.choices
                   .map(
                     (ch, idx) =>
                       `<button class="clay-btn btn-ghost" style="font-size:11px; justify-content:flex-start;" data-dispute-choice="${idx}">${ch.labelAr}</button>`,
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }

      <div style="font-weight:800; font-size:12px; margin-bottom:6px;">🗳️ تصويت سريع:</div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        <button class="clay-btn btn-teal" style="font-size:12px;" data-start-vote="upgrade_shop" data-vote-title="ترقية المحل (900 ج.م)">🏗️ ترقية المحل (900 ج)</button>
        <button class="clay-btn btn-coral" style="font-size:12px;" data-start-vote="marketing_blitz" data-vote-title="حملة تسويق (350 ج.م)">📣 حملة تسويق (350 ج)</button>
        <button class="clay-btn btn-mint" style="font-size:12px;" data-start-vote="hire_staff" data-vote-title="تعيين موظف (500 ج.م)">👥 موظف جديد (500 ج)</button>
        <button class="clay-btn btn-ghost" style="font-size:11.5px; margin-top:4px; color:#b53d2a; border-color:rgba(181,61,42,0.28);" id="btn-reset-project">🔄 تصفير وبدء مشروع جديد</button>
      </div>
    `;
  }

  private renderOnboardingCard(): string {
    if (this.onboardingSkipped || Boolean(this.shopState.onboardingClaimed)) return "";
    const steps = [
      { key: "order", label: "📦 اطلب بضاعة" },
      { key: "pickup", label: "🚚 خُد كرتونة" },
      { key: "stock", label: "🏷️ رُص الرف" },
      { key: "open", label: "🟢 افتح المحل" },
      { key: "checkout", label: "🧾 حاسب زبون" },
    ];
    const doneCount = steps.filter((s) => this.onboardingSteps[s.key]).length;
    const allDone = doneCount === steps.length;
    return `
      <div class="clay-card" style="padding:6px 8px; background:rgba(251,244,229,0.96); border:2px solid #7FBFB0; border-radius:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
          <div style="font-weight:900; font-size:10.5px; color:var(--teal);">🧭 البداية (${doneCount}/${steps.length})</div>
          <div style="display:flex; gap:3px;">
            <button class="clay-btn btn-ghost" id="btn-onboard-toggle" style="padding:1px 5px; font-size:9.5px;">${this.onboardingCollapsed ? "+" : "−"}</button>
            <button class="clay-btn btn-ghost" id="btn-onboard-skip" style="padding:1px 5px; font-size:9.5px;">تخطي</button>
          </div>
        </div>
        ${
          this.onboardingCollapsed
            ? ""
            : `<div style="display:grid; gap:2px; margin-top:4px; font-size:10px; font-weight:800;">
                 ${steps
                   .map((s) => {
                     const ok = Boolean(this.onboardingSteps[s.key]);
                     return `<div style="display:flex; align-items:center; gap:5px; color:${ok ? "#1F6E5C" : "#4E3A2C"}; text-decoration:${ok ? "line-through" : "none"}; opacity:${ok ? "0.7" : "1"};">
                               <span>${ok ? "✅" : "⬜"}</span>
                               <span>${s.label}</span>
                             </div>`;
                   })
                   .join("")}
               </div>
               ${
                 allDone
                   ? `<button class="clay-btn btn-mint" id="btn-onboard-claim" style="width:100%; margin-top:6px; padding:5px; font-size:11px;">🎁 +200 ج.م • ⚡ +150 XP</button>`
                   : ""
               }`
        }
      </div>
    `;
  }

  private renderLiveTasksCard(): string {
    const liveTasks = (this.shopState.liveTasks as LiveTaskRecord[] | undefined) || [];
    if (liveTasks.length === 0) return "";
    const dayNumber = Math.max(1, Math.round(Number(this.shopState.currentDay || 1)));
    const hasDaily = liveTasks.some((t) => t.daily);
    const allClaimed = liveTasks.every((t) => t.claimed);
    return `
      <div class="clay-card" style="padding:8px 9px; background:rgba(251,244,229,0.96); border:2.5px solid rgba(178,134,92,0.28); border-radius:18px; width:100%; box-sizing:border-box; overflow:hidden;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span style="font-weight:900; font-size:11.5px; color:#1F4B4F; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
            <span>🎯 مهام الفريق</span>
            <span style="font-size:8.5px; font-weight:900; color:#1F6F8B; background:#E3F2F8; border-radius:99px; padding:1px 6px; white-space:nowrap;">اليوم #${dayNumber}</span>
          </span>
          <button class="clay-btn btn-ghost" id="btn-tasks-toggle" style="width:22px; height:22px; padding:0; border-radius:50%; font-size:12px; flex-shrink:0;">${this.tasksCollapsed ? "+" : "−"}</button>
        </div>
        ${
          this.tasksCollapsed
            ? ""
            : `<div style="font-size:8.8px; font-weight:800; color:#6b7f7f; margin-top:3px; line-height:1.4;">
                 🔁 ${hasDaily ? "مهام يومية متجددة" : "مهام يومية"} — بتتغير تلقائيًا مع كل يوم جديد (بعد إنهاء الشيفت) وتكافئك كاش + XP
               </div>
               ${
                 allClaimed
                   ? `<div style="margin-top:6px; padding:5px 8px; border-radius:10px; background:#e6f7ee; color:#1d7a4a; font-size:9.5px; font-weight:900; text-align:center;">✅ استلمت كل مهام النهاردة — مهام جديدة بعد إنهاء الشيفت!</div>`
                   : ""
               }
               <div style="display:grid; grid-template-columns:minmax(0, 1fr); gap:6px; margin-top:7px;">
                 ${liveTasks
                   .map((t) => {
                     const pct = Math.min(100, Math.round((t.progress / Math.max(1, t.target)) * 100));
                     return `
                       <div style="min-width:0; overflow:hidden; background:#FFFDF8; border-radius:12px; padding:6px 7px; border:1.5px solid ${t.completed ? "#2f8a74" : "rgba(178,134,92,0.22)"};">
                         <div style="display:flex; align-items:flex-start; gap:5px; min-width:0;">
                           <span style="font-size:13px; line-height:1.2; flex-shrink:0;">${t.emoji}</span>
                           <div style="flex:1; min-width:0;">
                             <div style="font-size:10px; font-weight:800; color:#1F4B4F; line-height:1.35; white-space:normal; word-break:break-word;">${t.titleAr}</div>
                             ${t.daily ? `<span style="display:inline-block; margin-top:2px; font-size:7.5px; font-weight:900; color:#1F6F8B; background:#E3F2F8; border-radius:99px; padding:1px 5px;">🔁 يومية</span>` : ""}
                           </div>
                           <b style="color:#C4623F; font-size:9.5px; flex-shrink:0; white-space:nowrap;">${t.progress}/${t.target}</b>
                         </div>
                         <div style="display:flex; align-items:center; gap:5px; margin-top:5px; min-width:0;">
                           <div style="flex:1; min-width:0; height:5px; background:rgba(31,75,79,0.12); border-radius:99px; overflow:hidden;">
                             <div style="width:${pct}%; height:100%; background:${t.completed ? "#2f8a74" : "linear-gradient(90deg,#7FBFB0,#E8B04B)"}; border-radius:99px;"></div>
                           </div>
                           ${
                             t.claimed
                               ? `<button type="button" class="clay-btn btn-ghost" style="padding:2px 7px; font-size:9.5px; opacity:0.8; flex-shrink:0; white-space:nowrap;" disabled>✅ تم استلام الجائزة</button>`
                               : t.completed
                                 ? `<button type="button" class="clay-btn btn-coral" style="padding:2px 7px; font-size:9.5px; flex-shrink:0; white-space:nowrap;" data-claim-live-task="${t.id}">🎁 +${t.rewardCash}ج • ⚡+${t.rewardXp}XP</button>`
                                 : `<span style="font-size:8.8px; font-weight:900; color:#9c660c; flex-shrink:0; white-space:nowrap;">+${t.rewardCash}ج • ⚡+${t.rewardXp}XP</span>`
                           }
                         </div>
                       </div>
                     `;
                   })
                   .join("")}
               </div>`
        }
      </div>
    `;
  }

  private renderLevelUnlocksModal(shopLevel: number, xp: number): string {
    const info = getShopLevelInfo(xp);
    return `
      <div class="modal-backdrop" id="level-backdrop">
        <div class="clay-card clay-modal-shell" style="width:min(940px, 96vw); background:#F2E4CB; border:3px solid #E8B04B; padding:14px 18px;">
          <div class="clay-modal-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <img src="${spriteUrl("emote_crown")}" alt="Level Crown" style="width:44px; height:44px;" />
              <div>
                <h2 style="margin:0; font-size:18px; font-weight:900; color:#1F4B4F;">👑 مستوى السوبر ماركت: ${shopLevel}</h2>
                <div style="font-size:12px; color:#5a7577; font-weight:800;">
                  الخبرة الحالية: <b>${xp} XP</b> ${info.isMax ? "· وصلت لأعلى مستوى 🏆" : `· متبقي <b>${info.nextLevelXp - xp} XP</b> للمستوى التالي`}
                </div>
              </div>
            </div>
            <button class="clay-btn btn-ghost" id="btn-level-close">إغلاق ✕</button>
          </div>
          <div class="clay-modal-scroll">
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:9px;">
            ${SHOP_LEVEL_UNLOCKS.map((lv) => {
              const unlocked = shopLevel >= lv.level;
              return `
                <div class="mos-card" style="padding:10px 12px; background:${unlocked ? "#eefaf6" : "#FFF9EE"}; border:2px solid ${unlocked ? "#7FBFB0" : "rgba(31,75,79,0.14)"}; opacity:${unlocked ? 1 : 0.78};">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                    <b style="font-size:14px; color:#1F4B4F;">${lv.emoji} مستوى ${lv.level}: ${lv.titleAr}</b>
                    <span class="badge" style="background:${unlocked ? "#dff7eb" : "#f1e4cb"}; color:${unlocked ? "#1d7a4a" : "#7c4324"};">${unlocked ? "✅ مفتوح" : `${lv.xpRequired} XP`}</span>
                  </div>
                  <div style="font-size:11.5px; color:#5a7577; font-weight:700; line-height:1.45;">${lv.unlockTextAr}</div>
                </div>
              `;
            }).join("")}
          </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderShopLogWidget(): string {
    const latest = this.logs[0];
    return `
      ${this.renderOnboardingCard()}
      ${this.renderLiveTasksCard()}
      ${
        latest
          ? `<div class="clay-card" style="padding:5px 8px; border-radius:12px; font-size:10px; font-weight:800; color:#1F4B4F; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${latest}">
               📜 ${latest}
             </div>`
          : ""
      }
    `;
  }

  private renderHelpModal(): string {
    const shopRows =
      this.mode === "shop"
        ? `
          <div class="help-row"><kbd>E</kbd><span>التفاعل مع الأقرب: الرفوف، الكاشير، الأضواء، البقع، الصناديق...</span></div>
          <div class="help-row"><kbd>F</kbd><span>إتمام الكاشير للزبون الجالس دلوقتي</span></div>
          <div class="help-row"><kbd>كاشير</kbd><span>وصّل طلب الزبون للكاشير وامسح/اضغط عشان تدفع</span></div>
          <div class="help-row"><kbd>خروج</kbd><span>امشِ لباب المحل الأمامي للخروج للشارع</span></div>
        `
        : `
          <div class="help-row"><kbd>E</kbd><span>التفاعل: ادخل محلك، اختار قطعة للإيجار، زور جيرانك، خذ صناديق...</span></div>
          <div class="help-row"><kbd>باب المحل</kbd><span>امشِ لباب السوبر ماركت (الأمامي) — أو الزر «ادخل السوبر ماركت»</span></div>
          <div class="help-row"><kbd>الخريطة</kbd><span>المحلات الفاضية للإيجار، محلك الذهبي، محلات جيرانك، أنت وزمايلك</span></div>
        `;

    return `
      <div class="modal-backdrop" id="help-backdrop">
        <div class="clay-card help-modal clay-modal-shell" style="max-width:560px; width:100%;">
          <div class="clay-modal-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <h2 style="font-weight:900; color:var(--teal); margin:0;">❔ دليل التحكم</h2>
            <button class="clay-btn btn-ghost" id="btn-help-close">إغلاق ✕</button>
          </div>
          <div class="clay-modal-scroll">
          <h4 style="color:var(--terracotta); margin:6px 0 6px;">🚶 الحركة والكاميرا</h4>
          <div class="help-row"><kbd>W A S D</kbd><span>مشي · أو مفاتيح الأسهم</span></div>
          <div class="help-row"><kbd>Shift</kbd><span>جري</span></div>
          <div class="help-row"><kbd>سحب بالماوس</kbd><span>تدوير الكاميرا حواليك</span></div>
          <div class="help-row"><kbd>عجلة الماوس</kbd><span>قرّب / البعد</span></div>
          <div class="help-row"><kbd>V</kbd><span>تبديل منظور أول شخص / شخص ثالث</span></div>
          <div class="help-row"><kbd>مؤشر الماوس</kbd><span>ركّز بالسحب؛ أو كليك يمين على الأشياء</span></div>

          <h4 style="color:var(--terracotta); margin:12px 0 6px;">💬 التفاعل والواجهة</h4>
          ${shopRows}
          <div class="help-row"><kbd>H</kbd><span>إخفاء / إظهار القائمة الجانبية</span></div>
          <div class="help-row"><kbd>Tab</kbd><span>خريطة حي المشاريع الكاملة</span></div>
          <div class="help-row"><kbd>F1</kbd><span>هذه المساعدة · Esc للإغلاق</span></div>

          <h4 style="color:var(--terracotta); margin:12px 0 6px;">👤 ماذا تعرف؟</h4>
          <p style="font-size:12.5px; color:var(--muted); line-height:1.7;">
            شخصيتك مكتوب عليها <b>«أنت»</b> وحلقة بلون دورك، واسمك ظاهر فوق رؤوس اللاعبين التانيين.
            <b>محلك</b> الذهبي في الشارع، و<b>القطع الفاضية</b> المكتوب عليها «للإيجار» مقصورة،
            والمحلات الخضرا/الحمرا دي محلات الجيران. الهيدر العلوي فيه كاشك وسمعتك ودورك،
            واللوحة الجانبية فيها أدوات دورك.
          </p>
          </div>
        </div>
      </div>
    `;
  }

  private renderStarRatingModal(): string {
    const rating = Number(this.shopState.starRating || 3.2);
    const bd = (this.shopState.ratingBreakdown as StoreRatingBreakdown | null | undefined) ?? {
      starRating: rating,
      totalPercent: 55,
      decorScore: 45,
      layoutScore: 70,
      cleanlinessScore: 80,
      stockScore: 35,
      tipsAr: ["أضف ديكور ونباتات، ونوّع البضاعة على الرفوف للوصول لـ 5 نجوم ⭐"],
    };
    const rows = [
      { label: "🎨 الديكور والأرضيات والدهان (30%)", val: bd.decorScore, color: "#E8B04B" },
      { label: "📐 تنسيق الممرات والإضاءة (25%)", val: bd.layoutScore, color: "#7FBFB0" },
      { label: "✨ النظافة وخلو الأرضية (25%)", val: bd.cleanlinessScore, color: "#4CAF82" },
      { label: "📦 تنوع البضاعة والأقسام (20%)", val: bd.stockScore, color: "#F07A5B" },
    ];
    const starsBar = "⭐".repeat(Math.max(1, Math.min(5, Math.round(bd.starRating))));
    return `
      <div class="modal-backdrop" id="rating-backdrop">
        <div class="clay-card clay-modal-shell" style="width:min(460px, 94vw);">
          <div class="clay-modal-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h2 style="font-weight:900; font-size:16.5px; color:#1F4B4F; margin:0;">🌟 تقييم تنسيق وديكور المحل</h2>
            <button class="clay-btn btn-ghost" id="btn-rating-close" style="padding:4px 10px;">✕</button>
          </div>
          <div class="clay-modal-scroll">
          <div style="text-align:center; background:#FFF8E3; border:2px solid #E8B04B; border-radius:14px; padding:10px; margin-bottom:10px;">
            <div style="font-size:20px;">${starsBar}</div>
            <div style="font-size:22px; font-weight:900; color:#8a5209;">${bd.starRating.toFixed(1)} / 5.0</div>
            <div style="font-size:11.5px; font-weight:800; color:#1F6E5C;">
              زيادة حركة الزبائن: +${Math.round(Math.max(0, bd.starRating - 1) * 12)}% · مكافأة البقشيش: +${Math.round(Math.max(0, bd.starRating - 1) * 10)}%
            </div>
          </div>
          <div style="display:grid; gap:7px; margin-bottom:10px;">
            ${rows
              .map(
                (r) => `
                  <div style="background:#FFF9EE; border-radius:11px; padding:6px 10px; border:1.5px solid rgba(31,75,79,0.12);">
                    <div style="display:flex; justify-content:space-between; font-size:12px; font-weight:800; color:#1F4B4F; margin-bottom:3px;">
                      <span>${r.label}</span>
                      <span>${r.val}%</span>
                    </div>
                    <div style="height:7px; border-radius:99px; background:rgba(31,75,79,0.12); overflow:hidden;">
                      <div style="width:${r.val}%; height:100%; background:${r.color}; border-radius:99px;"></div>
                    </div>
                  </div>
                `,
              )
              .join("")}
          </div>
          <div style="background:#eef8f6; border:1.5px dashed #7FBFB0; border-radius:12px; padding:8px 10px;">
            <div style="font-weight:900; font-size:12px; color:#1F4B4F; margin-bottom:4px;">💡 نصائح للوصول إلى 5 نجوم:</div>
            <ul style="margin:0; padding-right:18px; font-size:11.5px; font-weight:700; color:#2b5356; line-height:1.6;">
              ${bd.tipsAr.map((t) => `<li>${t}</li>`).join("")}
            </ul>
          </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderShiftSummaryModal(s: ShiftSummary): string {
    const netColor = s.netProfit >= 0 ? "#1F6E5C" : "#b53d2a";
    const cogs = s.cogsCost ?? s.stockCost;
    const totalOps = cogs + s.rentCost + s.wagesCost + (s.electricityBill ?? 0);
    return `
      <div class="modal-backdrop">
        <div class="clay-card clay-modal-shell" style="width:min(620px, 95vw);">
          <h2 class="clay-modal-head" style="font-weight:900; color:var(--teal); margin-bottom:10px;">📊 تقرير شيفت #${s.shiftNumber}</h2>
          <div class="clay-modal-scroll">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:12.5px; margin-bottom:10px;">
            <div style="background:#e9f8f2; border:1.5px solid #7FBFB0; border-radius:12px; padding:9px;">
              <div style="font-weight:900; color:#1F6E5C; margin-bottom:5px;">💚 الإيرادات</div>
              <div style="display:flex; justify-content:space-between;"><span>المبيعات (${s.customersServed} زبون):</span><b>+${Math.max(0, s.revenue - (s.tipsEarned ?? 0))} ج</b></div>
              <div style="display:flex; justify-content:space-between;"><span>البقشيش:</span><b>+${s.tipsEarned ?? 0} ج</b></div>
              <div style="border-top:1px dashed #7FBFB0; margin-top:4px; padding-top:4px; display:flex; justify-content:space-between; font-weight:900;"><span>إجمالي الدخل:</span><span>+${s.revenue} ج</span></div>
            </div>
            <div style="background:#fff0eb; border:1.5px solid #F07A5B; border-radius:12px; padding:9px;">
              <div style="font-weight:900; color:#b53d2a; margin-bottom:5px;">❤️ المصروفات</div>
              <div style="display:flex; justify-content:space-between;"><span>تكلفة البضاعة:</span><b>-${cogs} ج</b></div>
              <div style="display:flex; justify-content:space-between;"><span>إيجار وكهرباء:</span><b>-${s.rentCost + (s.electricityBill ?? 0)} ج</b></div>
              <div style="display:flex; justify-content:space-between;"><span>مرتبات${(s.cleanerWageCost ?? 0) > 0 ? " (شاملة النظافة)" : ""}:</span><b>-${s.wagesCost} ج</b></div>
              <div style="border-top:1px dashed #F07A5B; margin-top:4px; padding-top:4px; display:flex; justify-content:space-between; font-weight:900;"><span>إجمالي الخصم:</span><span>-${totalOps} ج</span></div>
            </div>
          </div>
          ${
            (s.spoiledUnits ?? 0) > 0 && s.spoilageWarningAr
              ? `<div style="background:#fff0eb; border:1.5px solid #F07A5B; border-radius:11px; padding:7px 10px; margin-bottom:8px; font-size:12px; font-weight:800; color:#b53d2a;">${s.spoilageWarningAr}</div>`
              : ""
          }
          ${
            (s.wholesaleSpent ?? 0) > 0
              ? `<div class="log-line" style="margin-bottom:8px;">📦 مشتريات بضائع للمخزن هذا الشيفت: <b>${s.wholesaleSpent} ج.م</b></div>`
              : ""
          }
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:8px; padding:6px 10px; background:#fff; border-radius:10px;">
            <span>⭐ سمعة: <b>${s.reputationBefore} ← ${s.reputationAfter}</b></span>
            <span>⚡ هايب: <b>${s.hypeBefore} ← ${s.hypeAfter}</b></span>
            <span>⏱️ كاشير: <b>${s.averageCheckoutSeconds ?? 0}ث</b></span>
          </div>
          <div style="text-align:center; padding:10px; border-radius:12px; background:#fff; border:2px solid ${netColor}; margin-bottom:10px;">
            <div style="font-size:12px; color:var(--muted);">صافي ربح الشيفت</div>
            <div style="font-size:23px; font-weight:900; color:${netColor};">${s.netProfit >= 0 ? "+" : ""}${s.netProfit} ج.م</div>
            <div style="font-size:12px; font-weight:800; color:var(--terracotta);">+${s.xpEarned} XP</div>
          </div>
          </div>
          <div class="clay-modal-footer" style="display:flex; gap:8px; padding-top:8px;">
            <button class="clay-btn btn-primary" style="flex:1;" id="btn-summary-close">كمل لعب 🚀</button>
            <button class="clay-btn btn-teal" style="flex:1;" id="btn-summary-analytics">📊 كل التحليلات</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(myOwnedPlot?: PlotSnapshot) {
    document.getElementById("btn-help")?.addEventListener("click", () => {
      this.helpOpen = !this.helpOpen;
      sfx.playPop();
      this.render();
    });
    document.getElementById("btn-level-unlocks")?.addEventListener("click", () => {
      this.levelUnlocksOpen = !this.levelUnlocksOpen;
      sfx.playPop();
      this.render();
    });
    document.getElementById("btn-star-rating")?.addEventListener("click", () => {
      this.ratingPopoverOpen = !this.ratingPopoverOpen;
      sfx.playPop();
      this.render();
    });
    document.getElementById("btn-toggle-competition")?.addEventListener("click", () => {
      this.competitionBoardOpen = !this.competitionBoardOpen;
      sfx.playPop();
      this.render();
    });
    document.getElementById("btn-close-competition")?.addEventListener("click", () => {
      this.competitionBoardOpen = false;
      this.render();
    });
    document.getElementById("competition-board-modal")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.competitionBoardOpen = false;
        this.render();
      }
    });
    this.root.querySelectorAll<HTMLElement>("[data-visit-store]").forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.dataset.visitStore || "";
        if (!sid) return;
        this.competitionBoardOpen = false;
        sfx.playPop();
        this.handlers.onVisitStore?.(sid);
      };
    });
    document.getElementById("btn-toggle-public-chat")?.addEventListener("click", () => {
      this.publicChatOpen = true;
      sfx.playPop();
      this.render();
      window.setTimeout(() => {
        const listEl = document.getElementById("public-chat-list");
        if (listEl) listEl.scrollTop = listEl.scrollHeight;
        document.getElementById("public-chat-input")?.focus();
      }, 0);
    });
    document.getElementById("btn-close-public-chat")?.addEventListener("click", () => {
      this.publicChatOpen = false;
      sfx.playPop();
      this.render();
    });
    document.getElementById("public-chat-input")?.addEventListener("input", (ev) => {
      this.publicChatDraft = (ev.target as HTMLInputElement | null)?.value || "";
    });
    document.getElementById("public-chat-form")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const input = document.getElementById("public-chat-input") as HTMLInputElement | null;
      const text = String(input?.value ?? this.publicChatDraft ?? "").trim().slice(0, 180);
      if (!text) return;
      this.publicChatDraft = "";
      if (input) input.value = "";
      sfx.playPop();
      this.handlers.onSendShopMsg("public_chat", { text });
    });
    this.root.querySelectorAll<HTMLElement>("[data-claim-weekly-quest]").forEach((btn) => {
      btn.onclick = () => {
        const questId = btn.dataset.claimWeeklyQuest || "";
        if (!questId || btn.hasAttribute("disabled")) return;
        btn.setAttribute("disabled", "disabled");
        sfx.playCash();
        this.handlers.onSendShopMsg("claim_weekly_quest", { questId });
      };
    });
    document.getElementById("btn-return-my-store")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onVisitStore?.(this.myStoreId);
    });
    document.getElementById("btn-dock-return-own")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onVisitStore?.(this.myStoreId);
    });
    document.getElementById("btn-rating-close")?.addEventListener("click", () => {
      this.ratingPopoverOpen = false;
      this.render();
    });
    document.getElementById("rating-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.ratingPopoverOpen = false;
        this.render();
      }
    });
    document.getElementById("btn-level-close")?.addEventListener("click", () => {
      this.levelUnlocksOpen = false;
      this.render();
    });
    document.getElementById("level-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.levelUnlocksOpen = false;
        this.render();
      }
    });
    this.root.querySelectorAll<HTMLElement>("[data-claim-live-task]").forEach((btn) => {
      btn.onclick = () => {
        const liveTasks = (this.shopState.liveTasks as LiveTaskRecord[] | undefined) || [];
        const t = liveTasks.find((q) => q.id === btn.dataset.claimLiveTask);
        if (!t || t.claimed || !t.completed) return;
        sfx.playCash();
        this.handlers.onSendShopMsg("claim_live_task", { taskId: btn.dataset.claimLiveTask });
      };
    });
    document.getElementById("btn-help-close")?.addEventListener("click", () => {
      this.helpOpen = false;
      this.render();
    });
    document.getElementById("help-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.helpOpen = false;
        this.render();
      }
    });
    document.getElementById("btn-copy-code")?.addEventListener("click", () => {
      const code =
        this.activeCityCode ||
        net.activeProject?.cityRoomKey ||
        net.activeProject?.inviteCode ||
        this.group?.inviteCode ||
        "MASH33";
      navigator.clipboard?.writeText(code).catch(() => {});
      this.showToast(`تم نسخ كود المدينة: ${code}`, "success");
    });
    document.getElementById("btn-copy-invite-url")?.addEventListener("click", () => {
      const code =
        this.activeCityCode ||
        net.activeProject?.cityRoomKey ||
        net.activeProject?.inviteCode ||
        this.group?.inviteCode ||
        "MASH33";
      const thiefActive = Boolean(this.shopState.thiefModeEnabled || net.hostThiefMode);
      const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}${thiefActive ? "&thief=1" : ""}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      sfx.playSuccess();
      this.showToast(
        thiefActive
          ? `🔗 تم نسخ رابط الدعوة + مود الحرامي 🕵️ (${code})`
          : `🔗 تم نسخ كود المدينة ورابط الدعوة! (${code})`,
        "success",
      );
    });
    document.getElementById("btn-hud-toggle-thief")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("toggle_thief_mode", {
        enabled: !Boolean(this.shopState.thiefModeEnabled),
      });
    });
    document.getElementById("btn-hud-fakka")?.addEventListener("click", () => {
      sfx.playPop();
      if (this.shopState.requestingFakka) {
        this.handlers.onSendShopMsg("cancel_fakka", {});
        this.showToast("تم إلغاء طلب الفكة.", "info");
      } else {
        this.handlers.onSendShopMsg("request_fakka", { amount: 100 });
      }
    });
    document.getElementById("btn-hud-fullscreen")?.addEventListener("click", async () => {
      sfx.playPop();
      await toggleAppFullscreen();
      this.render();
    });
    const openHub = async () => {
      sfx.playPop();
      await net.leaveShop();
      await net.fetchProjects().catch(() => []);
      this.handlers.onMenuViewChange?.("cafe");
      this.openAuthOrHub(true);
    };
    document.getElementById("btn-open-hub")?.addEventListener("click", () => void openHub());
    document.getElementById("btn-open-hub-dock")?.addEventListener("click", () => void openHub());
    document.getElementById("btn-hud-settings")?.addEventListener("click", () => {
      sfx.playPop();
      this.hudSettingsOpen = !this.hudSettingsOpen;
      this.render();
    });
    document.getElementById("btn-tasks-toggle")?.addEventListener("click", () => {
      sfx.playPop();
      this.tasksCollapsed = !this.tasksCollapsed;
      this.render();
    });

    document.getElementById("btn-toggle-cam")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("toggle_cam");
    });
    document.getElementById("btn-toggle-iso")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("toggle_iso");
    });
    document.getElementById("btn-toggle-panel")?.addEventListener("click", () => {
      sfx.playPop();
      this.panelCollapsed = !this.panelCollapsed;
      this.render();
    });
    document.getElementById("btn-mute")?.addEventListener("click", () => {
      audioManager.setSfxMuted(!audioManager.sfxMuted);
      this.render();
    });
    document.getElementById("btn-mute-music")?.addEventListener("click", () => {
      audioManager.setMusicMuted(!audioManager.musicMuted);
      this.render();
    });
    document.getElementById("btn-quick-sfx")?.addEventListener("click", () => {
      audioManager.setSfxMuted(!audioManager.sfxMuted);
      if (!audioManager.sfxMuted) audioManager.playClick();
      this.render();
    });
    document.getElementById("btn-quick-music")?.addEventListener("click", () => {
      audioManager.setMusicMuted(!audioManager.musicMuted);
      if (!audioManager.sfxMuted) audioManager.playClick();
      this.render();
    });
    document.getElementById("btn-toggle-boombox-hud")?.addEventListener("click", () => {
      audioManager.playClick();
      this.handlers.onSendShopMsg("toggle_boombox");
    });
    this.root.querySelectorAll<HTMLElement>("[data-emote-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const emoteId = btn.dataset.emoteId;
        if (emoteId) {
          audioManager.playEmotePop();
          net.shopRoom?.send("player_emote", { emoteId });
        }
      });
    });
    document.getElementById("range-sfx-vol")?.addEventListener("input", (e) => {
      const val = Number((e.target as HTMLInputElement).value || 75);
      audioManager.sfxVolume = val / 100;
    });
    document.getElementById("range-music-vol")?.addEventListener("input", (e) => {
      const val = Number((e.target as HTMLInputElement).value || 35);
      audioManager.musicVolume = val / 100;
    });

    document.getElementById("btn-quick-enter")?.addEventListener("click", () => {
      const targetPlot = myOwnedPlot || this.plots["p_006"] || Object.values(this.plots)[0];
      if (targetPlot) this.handlers.onEnterShop(targetPlot);
    });
    document.getElementById("btn-cam-checkout")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("checkout");
    });
    document.getElementById("btn-cam-shelves")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("shelves");
    });
    document.getElementById("btn-fps-lock")?.addEventListener("click", () => {
      this.handlers.onCameraPreset?.("fps");
    });
    document.getElementById("btn-enter-own")?.addEventListener("click", () => {
      if (myOwnedPlot) this.handlers.onEnterShop(myOwnedPlot);
    });
    document.getElementById("btn-enter-selected")?.addEventListener("click", () => {
      if (this.selectedPlot) this.handlers.onEnterShop(this.selectedPlot);
    });
    document.getElementById("btn-back-street")?.addEventListener("click", () => {
      this.handlers.onExitShop();
    });

    // Street chat
    document.getElementById("btn-street-chat")?.addEventListener("click", () => {
      const input = document.getElementById("street-chat-input") as HTMLInputElement;
      if (input?.value.trim()) {
        net.sendChat(input.value.trim());
        input.value = "";
        sfx.playPop();
      }
    });

    // Rent plot controls
    document.getElementById("rent-biz-select")?.addEventListener("change", (e) => {
      this.rentBizType = (e.target as HTMLSelectElement).value as Exclude<BusinessType, "empty">;
      this.render();
    });
    document.getElementById("rent-shop-name")?.addEventListener("input", (e) => {
      this.rentShopName = (e.target as HTMLInputElement).value;
    });
    document.getElementById("btn-rent-plot")?.addEventListener("click", () => {
      if (!this.selectedPlot) return;
      sfx.playCash();
      net.rentPlot(this.selectedPlot.id, this.rentBizType, this.rentShopName || undefined);
      this.rentShopName = "";
    });

    // Review neighbor
    this.root.querySelectorAll<HTMLElement>("[data-rate]").forEach((btn) => {
      btn.onclick = () => {
        if (!this.selectedPlot) return;
        sfx.playCash();
        net.visitReview(this.selectedPlot.id, Number(btn.dataset.rate || 5));
      };
    });

    // Leaderboard focus
    this.root.querySelectorAll<HTMLElement>("[data-focus-plot]").forEach((btn) => {
      btn.onclick = () => {
        window.dispatchEvent(new CustomEvent("mashro3:focus-plot", { detail: btn.dataset.focusPlot }));
      };
    });

    // Saber quote cycle
    document.getElementById("saber-box")?.addEventListener("click", () => {
      this.saberIdx += 1;
      sfx.playPop();
      this.render();
    });

    // Shop controls
    document.getElementById("btn-start-shift")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("start_shift");
    });

    this.root.querySelectorAll<HTMLElement>("[data-tab]").forEach((btn) => {
      btn.onclick = () => {
        this.activeTab = btn.dataset.tab as RoleId;
        sfx.playPop();
        this.render();
      };
    });

    // Finance Cashier
    this.root.querySelectorAll<HTMLElement>("[data-serve-order]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playCash();
        this.handlers.onSendShopMsg("serve_order", {
          orderId: btn.dataset.serveOrder,
          itemId: btn.dataset.itemId,
        });
      };
    });
    document.getElementById("btn-cam")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("finance_action", { action: "camera" });
    });
    document.getElementById("btn-loan")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("finance_action", { action: "loan" });
    });
    document.getElementById("btn-repay")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("finance_action", { action: "repay" });
    });

    // Marketing
    document.getElementById("mkt-platform")?.addEventListener("change", (e) => {
      this.mktPlatform = (e.target as HTMLSelectElement).value;
    });
    document.getElementById("mkt-content")?.addEventListener("change", (e) => {
      this.mktContent = (e.target as HTMLSelectElement).value;
    });
    document.getElementById("mkt-hashtag")?.addEventListener("change", (e) => {
      this.mktHashtag = (e.target as HTMLSelectElement).value;
    });
    document.getElementById("btn-run-post")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("run_post", {
        platformId: this.mktPlatform,
        contentId: this.mktContent,
        hashtagId: this.mktHashtag,
      });
    });
    this.root.querySelectorAll<HTMLElement>("[data-dm]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.handlers.onSendShopMsg("dm_influencer", { style: btn.dataset.dm });
      };
    });

    // Ops haggle & restock
    document.getElementById("ops-supplier")?.addEventListener("change", (e) => {
      this.selectedSupplierId = (e.target as HTMLSelectElement).value;
      this.haggleTries = 0;
      this.haggleDiscount = 0;
      this.haggleWalkedOut = false;
      this.render();
    });
    document.getElementById("btn-haggle")?.addEventListener("click", () => {
      this.haggleTries += 1;
      if (Math.random() < 0.25 * this.haggleTries) {
        this.haggleWalkedOut = true;
        this.showToast("المورد زعل ومشي من الفصال! اختار مورد تاني.", "error");
      } else {
        this.haggleDiscount = Math.min(0.36, this.haggleDiscount + 0.12);
        sfx.playSuccess();
      }
      this.render();
    });
    document.getElementById("btn-buy-stock")?.addEventListener("click", () => {
      sfx.playRestock();
      this.handlers.onSendShopMsg("buy_stock", {
        supplierId: this.selectedSupplierId,
        quantity: 20,
        discountRatio: this.haggleDiscount,
      });
      this.handlers.onSpawnDeliveryBox?.();
      this.haggleTries = 0;
      this.haggleDiscount = 0;
      this.haggleWalkedOut = false;
      this.render();
    });
    document.getElementById("btn-clean-shop")?.addEventListener("click", () => {
      sfx.playSuccess();
      this.handlers.onSendShopMsg("clean_shop");
    });

    // Manager
    document.getElementById("mgr-price-slider")?.addEventListener("change", (e) => {
      sfx.playPop();
      this.handlers.onSendShopMsg("set_price", { multiplier: Number((e.target as HTMLInputElement).value) });
    });
    this.root.querySelectorAll<HTMLElement>("[data-dispute-choice]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playGavel();
        this.handlers.onSendShopMsg("resolve_dispute", { choiceIndex: Number(btn.dataset.disputeChoice) });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-vote]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playGavel();
        this.handlers.onSendShopMsg("start_vote", {
          actionType: btn.dataset.startVote,
          titleAr: btn.dataset.voteTitle,
          playerName: net.playerName,
          role: net.role,
        });
      };
    });

    // Chaos & Vote banners
    document.getElementById("btn-resolve-event")?.addEventListener("click", () => {
      sfx.playSuccess();
      this.handlers.onSendShopMsg("resolve_event");
    });
    document.getElementById("btn-vote-yes")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("cast_vote", { choice: "yes", playerName: net.playerName, role: net.role });
    });
    document.getElementById("btn-vote-no")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("cast_vote", { choice: "no", playerName: net.playerName, role: net.role });
    });

    // Summary modal
    document.getElementById("btn-summary-close")?.addEventListener("click", () => {
      this.shiftSummary = null;
      this.render();
    });
    document.getElementById("btn-summary-street")?.addEventListener("click", () => {
      this.shiftSummary = null;
      this.handlers.onExitShop();
    });

    // Supermarket Simulator HUD & Modals
    document.getElementById("btn-toggle-open")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("toggle_open");
    });
    document.getElementById("btn-open-pc")?.addEventListener("click", () => {
      sfx.playPop();
      this.openMarketOs("orders");
    });
    document.getElementById("btn-open-cashier")?.addEventListener("click", () => {
      sfx.playPop();
      this.openCashier();
    });
    document.getElementById("btn-toggle-build")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onToggleBuildMode?.();
    });
    document.getElementById("btn-panel-cashier")?.addEventListener("click", () => {
      sfx.playPop();
      this.openCashier();
    });
    this.root.querySelectorAll<HTMLElement>("[data-open-cust-cashier]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.openCashier(btn.dataset.openCustCashier);
      };
    });
    document.getElementById("btn-dump-floor")?.addEventListener("click", () => {
      sfx.playAlert();
      this.handlers.onSendShopMsg("dispose_empty_box", { method: "floor" });
    });
    document.getElementById("btn-logout-menu")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onLogoutToMenu?.();
    });

    // MarketOS PC Modal events
    document.getElementById("btn-pc-close")?.addEventListener("click", () => {
      this.marketOsOpen = false;
      this.render();
    });
    document.getElementById("marketos-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.marketOsOpen = false;
        this.render();
      }
    });
    document.getElementById("btn-pc-toggle-open")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("toggle_open");
    });
    document.getElementById("btn-pc-build-mode")?.addEventListener("click", () => {
      sfx.playPop();
      this.marketOsOpen = false;
      this.handlers.onToggleBuildMode?.();
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>("[data-pc-tab]").forEach((btn) => {
      btn.onclick = () => {
        this.marketOsTab = btn.dataset.pcTab as "orders" | "pricing" | "insights" | "furniture" | "decor" | "finance";
        sfx.playPop();
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-insight-order]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.insightOrder;
        if (!pid) return;
        sfx.playCash();
        this.handlers.onSendShopMsg("pc_place_order", { items: [{ productId: pid, boxes: 1 }] });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-insight-apply-price]").forEach((btn) => {
      btn.onclick = () => {
        const [pid, priceStr] = (btn.dataset.insightApplyPrice || "").split(":");
        const nextPrice = Math.max(2, Math.round(Number(priceStr) || 0));
        if (!pid || !nextPrice) return;
        delete this.draftPrices[pid];
        sfx.playSuccess();
        this.handlers.onSendShopMsg("set_product_price", { productId: pid, price: nextPrice });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-cat-filter]").forEach((btn) => {
      btn.onclick = () => {
        this.marketOsCategoryFilter = btn.dataset.catFilter || "all";
        sfx.playPop();
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-unlock-category]").forEach((btn) => {
      btn.onclick = () => {
        const categoryId = btn.dataset.unlockCategory;
        if (!categoryId) return;
        sfx.playSuccess();
        this.handlers.onSendShopMsg("unlock_category", { categoryId });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-goto-furniture]").forEach((btn) => {
      btn.onclick = () => {
        this.marketOsTab = "furniture";
        this.marketOsHighlightFurniture = btn.dataset.gotoFurniture || null;
        sfx.playPop();
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-dept-filter]").forEach((btn) => {
      btn.onclick = () => {
        this.marketOsDeptFilter = btn.dataset.deptFilter as DepartmentId;
        sfx.playPop();
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-unlock-dept]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playSuccess();
        this.handlers.onSendShopMsg("unlock_department", { departmentId: btn.dataset.unlockDept });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-upgrade-dept]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playSuccess();
        this.handlers.onSendShopMsg("upgrade_department", { departmentId: btn.dataset.upgradeDept });
      };
    });
    document.getElementById("btn-reset-project")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("reset_project");
    });
    document.getElementById("btn-summary-analytics")?.addEventListener("click", () => {
      this.shiftSummary = null;
      this.openMarketOs("finance");
    });
    this.root.querySelectorAll<HTMLElement>("[data-buy-floor]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playSuccess();
        this.handlers.onSendShopMsg("buy_decor_theme", { kind: "floor", themeId: btn.dataset.buyFloor });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-buy-wall]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playSuccess();
        this.handlers.onSendShopMsg("buy_decor_theme", { kind: "wall", themeId: btn.dataset.buyWall });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-buy-decor]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playSuccess();
        this.handlers.onSendShopMsg("buy_decor_prop", { propId: btn.dataset.buyDecor });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-buy-place-decor]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.buyPlaceDecor;
        if (!pid) return;
        sfx.playPop();
        this.marketOsOpen = false;
        this.handlers.onStartDecorPlacement?.(pid);
        this.render();
      };
    });
    document.getElementById("btn-save-shop-name")?.addEventListener("click", () => {
      const inp = document.getElementById("input-shop-sign-name") as HTMLInputElement | null;
      const val = (inp?.value || "").trim();
      if (!val) return;
      sfx.playSuccess();
      this.handlers.onSendShopMsg("rename_shop", { shopName: val });
    });
    this.root.querySelectorAll<HTMLElement>("[data-cart-delta]").forEach((btn) => {
      btn.onclick = () => {
        const [pid, deltaStr] = (btn.dataset.cartDelta || "").split(":");
        const next = Math.max(0, Math.min(10, (this.pcCart[pid] || 0) + Number(deltaStr)));
        this.pcCart[pid] = next;
        sfx.playPop();
        this.render();
      };
    });
    document.getElementById("btn-pc-place-order")?.addEventListener("click", () => {
      const items = Object.entries(this.pcCart)
        .filter(([, boxes]) => boxes > 0)
        .map(([productId, boxes]) => ({ productId, boxes }));
      if (items.length === 0) return;
      sfx.playCash();
      this.handlers.onSendShopMsg("pc_place_order", { items });
      this.pcCart = {};
      this.marketOsOpen = false;
      this.render();
    });
    this.root.querySelectorAll<HTMLInputElement>("[data-price-slider]").forEach((slider) => {
      slider.oninput = () => {
        const pid = slider.dataset.priceSlider || "";
        this.draftPrices[pid] = Number(slider.value);
        const numInput = document.getElementById(`price-input-${pid}`) as HTMLInputElement | null;
        if (numInput) numInput.value = slider.value;
      };
    });
    this.root.querySelectorAll<HTMLInputElement>("[id^='price-input-']").forEach((inp) => {
      const pid = inp.id.replace("price-input-", "");
      inp.oninput = () => {
        const v = Math.round(Number(inp.value) || 0);
        if (v > 0) this.draftPrices[pid] = v;
      };
      inp.onkeydown = (ev) => {
        if (ev.key === "Enter") {
          const btn = this.root.querySelector<HTMLElement>(`[data-price-save="${pid}"]`);
          btn?.click();
        }
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-price-save]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.priceSave || "";
        const numInput = document.getElementById(`price-input-${pid}`) as HTMLInputElement | null;
        const val = Math.max(2, Math.round(Number(numInput?.value || 0)));
        if (!pid || !val) return;
        delete this.draftPrices[pid];
        sfx.playSuccess();
        this.handlers.onSendShopMsg("set_product_price", { productId: pid, price: val });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-price-step]").forEach((btn) => {
      btn.onclick = () => {
        const [pid, stepStr] = (btn.dataset.priceStep || "").split(":");
        const p = this.products.find((x) => x.id === pid);
        if (!p) return;
        sfx.playPop();
        this.handlers.onSendShopMsg("set_product_price", {
          productId: pid,
          price: Math.max(2, p.retailPrice + Number(stepStr)),
        });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-buy-place]").forEach((btn) => {
      btn.onclick = () => {
        const kind = btn.dataset.buyPlace as FurnitureKind;
        this.marketOsOpen = false;
        this.handlers.onStartPlacement?.(kind);
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-buy-instant]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playCash();
        this.handlers.onSendShopMsg("buy_furniture", { kind: btn.dataset.buyInstant });
      };
    });
    document.getElementById("btn-pc-expand")?.addEventListener("click", () => {
      sfx.playSuccess();
      this.handlers.onSendShopMsg("expand_shop");
    });
    document.getElementById("btn-pc-pay-power")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("pay_electricity_bill");
    });
    document.getElementById("btn-pc-toggle-power")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("toggle_non_essential_power");
    });

    // Cashier Station Modal events
    document.getElementById("btn-cashier-close")?.addEventListener("click", () => {
      this.cashierCustomerId = null;
      this.handlers.onSendShopMsg("claim_cashier_customer", { customerId: "" });
      this.handlers.onFocusCheckout?.(false);
      this.render();
    });
    document.getElementById("cashier-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.cashierCustomerId = null;
        this.handlers.onSendShopMsg("claim_cashier_customer", { customerId: "" });
        this.handlers.onFocusCheckout?.(false);
        this.render();
      }
    });
    const scanUnitAt = (unitIdx?: number) => {
      const cust = this.simCustomers.find((c) => c.id === this.cashierCustomerId);
      const totalUnits = (cust?.cartItems || []).reduce((s, x) => s + Math.max(1, x.qty || 1), 0);
      if (!cust || totalUnits <= 0) return;

      let chosen = typeof unitIdx === "number" ? unitIdx : -1;
      if (chosen < 0 || chosen >= totalUnits || this.cashierScannedIndices.includes(chosen)) {
        for (let i = 0; i < totalUnits; i++) {
          if (!this.cashierScannedIndices.includes(i)) {
            chosen = i;
            break;
          }
        }
      }
      if (chosen < 0) return;

      const now = performance.now();
      if (this.cashierLastScanAt > 0 && now - this.cashierLastScanAt <= 1250) {
        this.cashierCombo += 1;
      } else {
        this.cashierCombo = 1;
      }
      this.cashierComboPeak = Math.max(this.cashierComboPeak, this.cashierCombo);
      this.cashierLastScanAt = now;
      sfx.playBeep();
      this.cashierScannedIndices.push(chosen);
      this.cashierScannedCount = this.cashierScannedIndices.length;
      this.cashierBagsPacked = Math.max(this.cashierBagsPacked, Math.ceil(this.cashierScannedCount / 4));
      this.handlers.onCashierScanEffect?.([...this.cashierScannedIndices]);
      this.render();
    };
    document.getElementById("btn-scan-next")?.addEventListener("click", () => scanUnitAt());
    document.getElementById("btn-new-bag")?.addEventListener("click", () => {
      sfx.playPop();
      this.cashierBagsPacked += 1;
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>("[data-switch-cust]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.openCashier(btn.dataset.switchCust);
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-scan-coupon]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playBeep();
        this.handlers.onSendShopMsg("scan_customer_coupon", { customerId: btn.dataset.scanCoupon });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-scan-unit]").forEach((btn) => {
      btn.onclick = () => {
        scanUnitAt(Number(btn.dataset.scanUnit));
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-add-bill]").forEach((btn) => {
      btn.onclick = () => {
        const val = Number(btn.dataset.addBill || 0);
        if (val <= 1) sfx.playCoinClink();
        else sfx.playPaperRustle();
        this.cashierCashStack.push(val);
        this.render();
      };
      btn.oncontextmenu = (ev) => {
        ev.preventDefault();
        if (this.cashierCashStack.length > 0) {
          sfx.playPop();
          this.cashierCashStack.pop();
          this.render();
        }
      };
    });
    document.getElementById("cash-drawer-box")?.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      if (this.cashierCashStack.length > 0) {
        sfx.playPop();
        this.cashierCashStack.pop();
        this.render();
      }
    });
    document.getElementById("btn-undo-cash")?.addEventListener("click", () => {
      if (this.cashierCashStack.length > 0) {
        sfx.playPop();
        this.cashierCashStack.pop();
        this.render();
      }
    });
    document.getElementById("btn-clear-cash")?.addEventListener("click", () => {
      sfx.playPop();
      this.cashierCashStack = [];
      this.render();
    });
    const advanceCashierQueue = (completedId: string) => {
      const next = this.simCustomers.find(
        (cust) =>
          cust.id !== completedId &&
          cust.cartItems.length > 0 &&
          (cust.state === "checking_out" || cust.state === "queued"),
      );
      this.cashierCustomerId = next ? next.id : null;
      this.cashierScannedIndices = [];
      this.cashierScannedCount = 0;
      this.cashierCombo = 0;
      this.cashierComboPeak = 1;
      this.cashierLastScanAt = 0;
      this.cashierOpenedAt = performance.now();
      this.cashierBagsPacked = 1;
      this.cashierCashStack = [];
      this.cashierCardStr = "";
      this.cashierShake = false;
      if (!next) {
        this.handlers.onFocusCheckout?.(false);
      }
      this.render();
    };
    document.getElementById("btn-confirm-cash")?.addEventListener("click", () => {
      if (!this.cashierCustomerId) return;
      const cust = this.simCustomers.find((c) => c.id === this.cashierCustomerId);
      if (!cust) return;
      const effectiveTotal = applyCouponTotal(cust.totalPrice, Number(cust.couponDiscount || 0), Boolean(cust.couponApplied));
      const dueChange = Math.max(0, Math.round((cust.cashTendered - effectiveTotal) * 2) / 2);
      const cashSum = Math.round(this.cashierCashStack.reduce((s, v) => s + v, 0) * 2) / 2;
      if (Math.abs(cashSum - dueChange) >= 0.01) {
        this.triggerCashierError();
        this.showToast(`❌ الحساب مش مظبوط! المطلوب ترجع ${dueChange} ج.م (المُدخل ${cashSum} ج.م)`, "error");
        return;
      }
      const doneId = cust.id;
      const elapsedSeconds = Math.max(2, Math.round((performance.now() - this.cashierOpenedAt) / 1000));
      sfx.playCash();
      this.handlers.onSendShopMsg("complete_checkout", {
        customerId: doneId,
        scannedCount: this.cashierScannedCount,
        tenderedValue: cashSum,
        comboPeak: this.cashierComboPeak,
        bagsUsed: this.cashierBagsPacked,
        couponApplied: Boolean(cust.couponApplied),
        elapsedSeconds,
      });
      advanceCashierQueue(doneId);
    });
    this.root.querySelectorAll<HTMLElement>("[data-pos-key]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playBeep();
        const k = btn.dataset.posKey || "";
        if (k === "C") this.cashierCardStr = "";
        else if (k === "⌫") this.cashierCardStr = this.cashierCardStr.slice(0, -1);
        else if (k === ".") {
          if (!this.cashierCardStr.includes(".")) this.cashierCardStr = (this.cashierCardStr || "0") + ".";
        } else if (this.cashierCardStr.length < 7) this.cashierCardStr += k;
        this.render();
      };
    });
    document.getElementById("btn-confirm-card")?.addEventListener("click", () => {
      if (!this.cashierCustomerId) return;
      const cust = this.simCustomers.find((c) => c.id === this.cashierCustomerId);
      if (!cust) return;
      const effectiveTotal = applyCouponTotal(cust.totalPrice, Number(cust.couponDiscount || 0), Boolean(cust.couponApplied));
      const entered = Number(this.cashierCardStr || 0);
      if (Math.abs(entered - effectiveTotal) >= 0.01) {
        this.triggerCashierError();
        this.showToast(`❌ مبلغ الفيزا غلط! اكتب ${effectiveTotal} ج.م بالظبط`, "error");
        return;
      }
      const doneId = cust.id;
      const elapsedSeconds = Math.max(2, Math.round((performance.now() - this.cashierOpenedAt) / 1000));
      sfx.playCash();
      this.handlers.onSendShopMsg("complete_checkout", {
        customerId: doneId,
        scannedCount: this.cashierScannedCount,
        tenderedValue: entered,
        comboPeak: this.cashierComboPeak,
        bagsUsed: this.cashierBagsPacked,
        couponApplied: Boolean(cust.couponApplied),
        elapsedSeconds,
      });
      advanceCashierQueue(doneId);
    });

    // Shelf Inspect / Stocking Modal events
    document.getElementById("btn-shelf-close")?.addEventListener("click", () => {
      this.activeFurnitureId = null;
      this.render();
    });
    document.getElementById("shelf-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.activeFurnitureId = null;
        this.render();
      }
    });
    document.getElementById("btn-store-held-box")?.addEventListener("click", () => {
      if (!this.activeFurnitureId) return;
      sfx.playRestock();
      this.handlers.onSendShopMsg("stock_shelf_slot", { furnitureId: this.activeFurnitureId });
      this.activeFurnitureId = null;
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>("[data-take-rack]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.handlers.onSendShopMsg("take_box_from_rack", { productId: btn.dataset.takeRack });
        this.activeFurnitureId = null;
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-stock-slot]").forEach((btn) => {
      btn.onclick = () => {
        if (!this.activeFurnitureId) return;
        const activeFurn = this.furniture.find((item) => item.id === this.activeFurnitureId);
        if (activeFurn && this.heldBox && this.heldBox.units > 0) {
          const compat = checkProductRestockCompatibility(
            this.heldBox.productId,
            activeFurn.kind,
            this.heldBox.labelAr,
          );
          if (!compat.allowed) {
            sfx.playAlert();
            this.showToast(compat.reasonAr || "❌ لا يمكن وضع هذا المنتج هنا!", "error");
            return;
          }
        }
        const [slotStr, amtStr] = (btn.dataset.stockSlot || "").split(":");
        sfx.playRestock();
        this.handlers.onSendShopMsg("stock_shelf_slot", {
          furnitureId: this.activeFurnitureId,
          slotIndex: Number(slotStr),
          amount: Number(amtStr),
        });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-take-slot]").forEach((btn) => {
      btn.onclick = () => {
        if (!this.activeFurnitureId) return;
        sfx.playPop();
        this.handlers.onSendShopMsg("take_from_shelf_slot", {
          furnitureId: this.activeFurnitureId,
          slotIndex: Number(btn.dataset.takeSlot || 0),
        });
      };
    });
    document.getElementById("btn-build-rot-left")?.addEventListener("click", () => {
      this.handlers.onRotatePlacement?.(-1);
    });
    document.getElementById("btn-build-rot-right")?.addEventListener("click", () => {
      this.handlers.onRotatePlacement?.(1);
    });
    document.getElementById("btn-build-grid-snap")?.addEventListener("click", () => {
      this.handlers.onToggleDecorGridSnap?.();
    });
    document.getElementById("btn-build-sell")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSellHeldFurniture?.();
    });
    document.getElementById("btn-build-cancel-piece")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCancelPlacement?.();
    });
    document.getElementById("btn-build-exit")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onToggleBuildMode?.();
    });
    this.root.querySelectorAll<HTMLElement>("[data-upgrade-furniture]").forEach((btn) => {
      btn.onclick = () => {
        const fid = btn.dataset.upgradeFurniture;
        if (!fid) return;
        sfx.playPop();
        this.handlers.onSendShopMsg("upgrade_furniture", { furnitureId: fid });
      };
    });
    document.getElementById("btn-close-upgrade-card")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSelectBuildFurniture?.(null);
    });
    document.getElementById("btn-card-rot-furniture")?.addEventListener("click", () => {
      const btn = document.getElementById("btn-card-rot-furniture") as HTMLElement | null;
      const fid = btn?.dataset.cardRot;
      if (!fid) return;
      sfx.playPop();
      this.handlers.onSendShopMsg("rotate_furniture", { furnitureId: fid, delta: 1 });
    });
    document.getElementById("btn-card-sell-furniture")?.addEventListener("click", () => {
      const btn = document.getElementById("btn-card-sell-furniture") as HTMLElement | null;
      const fid = btn?.dataset.cardSell;
      if (!fid) return;
      sfx.playPop();
      this.handlers.onSendShopMsg("sell_furniture", { furnitureId: fid });
      this.handlers.onSelectBuildFurniture?.(null);
    });
    document.getElementById("btn-onboard-toggle")?.addEventListener("click", () => {
      sfx.playPop();
      this.onboardingCollapsed = !this.onboardingCollapsed;
      this.render();
    });
    document.getElementById("btn-onboard-skip")?.addEventListener("click", () => {
      sfx.playPop();
      this.onboardingSkipped = true;
      this.handlers.onSendShopMsg("skip_onboarding");
      this.render();
    });
    document.getElementById("btn-onboard-claim")?.addEventListener("click", () => {
      sfx.playSuccess();
      this.handlers.onSendShopMsg("claim_onboarding_bonus");
    });
    document.getElementById("btn-park-trolley")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("toggle_hand_trolley");
    });

    this.root.querySelectorAll<HTMLElement>("[data-quick-pickup]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.handlers.onSendShopMsg("pickup_sidewalk_box", { boxId: btn.dataset.quickPickup });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-quick-stock]").forEach((btn) => {
      btn.onclick = () => {
        if (!this.activeFurnitureId) return;
        const [slotStr, pid] = (btn.dataset.quickStock || "").split(":");
        sfx.playRestock();
        this.handlers.onSendShopMsg("quick_stock_from_storage", {
          furnitureId: this.activeFurnitureId,
          slotIndex: Number(slotStr),
          productId: pid,
        });
      };
    });
    document.getElementById("btn-shelf-open-pc")?.addEventListener("click", () => {
      sfx.playPop();
      this.activeFurnitureId = null;
      this.openMarketOs("orders");
    });

    this.root.querySelectorAll<HTMLElement>("[data-slot-card]").forEach((card) => {
      card.oncontextmenu = (ev) => {
        ev.preventDefault();
        if (!this.activeFurnitureId) return;
        sfx.playPop();
        this.handlers.onSendShopMsg("take_from_shelf_slot", {
          furnitureId: this.activeFurnitureId,
          slotIndex: Number(card.dataset.slotCard || 0),
        });
      };
    });
  }

  private async openCityJoinModeSelector(code: string, source: "hub" | "main") {
    const normalized = normalizeInviteCode(code);
    if (!normalized || normalized.length < 4) {
      if (source === "hub") this.hubError = "اكتب كود الدعوة الصحيح الأول";
      else this.startError = "اكتب كود الدعوة الصحيح الأول";
      sfx.playAlert();
      this.renderLobby();
      return;
    }
    try {
      await net.ensureAuthenticated();
      const info = await net.fetchCityRoom(normalized);
      const myUserId = net.profile?.userId || "";
      const myProjectIds = new Set(net.projects.map((p) => p.id));
      const existingRivalStore = (info.stores || []).find(
        (st) =>
          isRivalLotId(st.lotId) &&
          ((myUserId && st.ownerId === myUserId) || myProjectIds.has(st.projectId)),
      );
      const lockedLot = existingRivalStore?.lotId;
      const freeRivalLots = (info.availableLots || []).filter((id) => isRivalLotId(id));
      sfx.playPop();
      this.lobbyModeModal = {
        open: true,
        roomId: info.roomId,
        inviteCode: info.cityCode || info.inviteCode || normalized,
        cityRoomKey: info.cityCode || info.cityRoomKey || normalized,
        cityName: info.cityName || "الحي التجاري الكبير",
        stores: info.stores || [],
        availableLots: freeRivalLots,
        joinMode: lockedLot ? "competitive" : "coop",
        targetStoreId: info.stores?.[0]?.storeId || "",
        selectedLotId: lockedLot || freeRivalLots[0] || "lot_B",
        lockedRivalLotId: lockedLot,
        competitiveProjectId: existingRivalStore?.projectId || "__new__",
        competitiveShopName: "",
        thiefModeEnabled: Boolean(info.thiefModeEnabled),
        loading: false,
        errorMsg: "",
        joinAlternatives: [],
      };
      this.renderLobby();
    } catch (err) {
      const msg = (err as Error).message || "كود المدينة غير صحيح أو غير نشط";
      if (source === "hub") this.hubError = msg;
      else this.startError = msg;
      this.showToast(msg, "error");
      this.renderLobby();
    }
  }

  private bindLobbyModeModalEvents() {
    document.getElementById("btn-mode-cancel")?.addEventListener("click", () => {
      sfx.playPop();
      this.lobbyModeModal.open = false;
      this.renderLobby();
    });

    this.root.querySelectorAll<HTMLElement>("[data-pick-join-mode]").forEach((card) => {
      card.onclick = (ev) => {
        const target = ev.target as HTMLElement;
        if (target.closest("button, select, input")) return;
        const mode = card.dataset.pickJoinMode as MultiplayerJoinMode;
        if (mode === "competitive" && this.lobbyModeModal.availableLots.length === 0 && !this.lobbyModeModal.lockedRivalLotId) {
          return;
        }
        this.lobbyModeModal.joinMode = mode;
        sfx.playPop();
        this.renderLobby();
      };
    });

    this.root.querySelectorAll<HTMLElement>("[data-mode-role]").forEach((btn) => {
      btn.onclick = () => {
        net.role = (btn.dataset.modeRole as RoleId) || "manager";
        this.lobbyModeModal.joinMode = "coop";
        sfx.playPop();
        this.renderLobby();
      };
    });

    this.root.querySelectorAll<HTMLElement>("[data-target-store]").forEach((btn) => {
      btn.onclick = () => {
        this.lobbyModeModal.targetStoreId = btn.dataset.targetStore || "";
        this.lobbyModeModal.joinMode = "coop";
        sfx.playPop();
        this.renderLobby();
      };
    });

    this.root.querySelectorAll<HTMLElement>("[data-pick-lot]").forEach((btn) => {
      btn.onclick = () => {
        const lot = btn.dataset.pickLot as SupermarketLotId;
        if (this.lobbyModeModal.lockedRivalLotId) {
          if (lot !== this.lobbyModeModal.lockedRivalLotId) return;
        } else if (!this.lobbyModeModal.availableLots.includes(lot)) {
          return;
        }
        this.lobbyModeModal.selectedLotId = lot;
        this.lobbyModeModal.joinMode = "competitive";
        sfx.playPop();
        this.renderLobby();
      };
    });

    document.getElementById("select-competitive-project")?.addEventListener("change", (ev) => {
      this.lobbyModeModal.competitiveProjectId = (ev.target as HTMLSelectElement).value || "__new__";
      this.lobbyModeModal.joinMode = "competitive";
      sfx.playPop();
      this.renderLobby();
    });

    document.getElementById("input-competitive-shop-name")?.addEventListener("input", (ev) => {
      this.lobbyModeModal.competitiveShopName = (ev.target as HTMLInputElement).value;
    });

    this.root.querySelectorAll<HTMLElement>("[data-join-alt-code]").forEach((btn) => {
      btn.onclick = async () => {
        if (this.lobbyModeModal.loading) return;
        const altCode = btn.dataset.joinAltCode || "";
        if (!altCode) return;
        this.lobbyModeModal.loading = true;
        this.lobbyModeModal.errorMsg = "";
        this.renderLobby();
        try {
          const proj = await net.joinProjectByCode(altCode, net.role);
          this.lobbyModeModal.open = false;
          this.lobbyModeModal.loading = false;
          this.lobbyModeModal.joinAlternatives = [];
          sfx.playSuccess();
          if (this.handlers.onLaunchCityJoin) {
            await this.handlers.onLaunchCityJoin({
              roomId: this.lobbyModeModal.roomId,
              cityRoomKey: this.lobbyModeModal.cityRoomKey || this.lobbyModeModal.inviteCode,
              joinMode: "coop",
              role: net.role,
              targetStoreId: this.lobbyModeModal.targetStoreId || undefined,
              project: proj,
              isNewProject: false,
            });
          } else {
            await this.handlers.onLaunchProject?.(proj, false);
          }
        } catch (err) {
          const joinErr = err as Error & { code?: string; alternatives?: ProjectJoinAlternative[] };
          this.lobbyModeModal.loading = false;
          this.lobbyModeModal.errorMsg = (joinErr.message || "تعذر الانضمام للفريق").replace(
            /^[A-Z][A-Z0-9_]+:\s*/,
            "",
          );
          this.lobbyModeModal.joinAlternatives =
            joinErr.code === "PROJECT_FULL" ? joinErr.alternatives || [] : [];
          sfx.playAlert();
          this.renderLobby();
        }
      };
    });

    document.getElementById("btn-confirm-join-city")?.addEventListener("click", async () => {
      if (this.lobbyModeModal.loading) return;
      this.lobbyModeModal.loading = true;
      this.lobbyModeModal.errorMsg = "";
      this.lobbyModeModal.joinAlternatives = [];
      this.renderLobby();

      try {
        if (this.lobbyModeModal.joinMode === "coop") {
          const proj = await net.joinProjectByCode(this.lobbyModeModal.inviteCode, net.role);
          this.lobbyModeModal.open = false;
          this.lobbyModeModal.loading = false;
          sfx.playSuccess();
          if (this.handlers.onLaunchCityJoin) {
            await this.handlers.onLaunchCityJoin({
              roomId: this.lobbyModeModal.roomId,
              cityRoomKey: this.lobbyModeModal.cityRoomKey || this.lobbyModeModal.inviteCode,
              joinMode: "coop",
              role: net.role,
              targetStoreId: this.lobbyModeModal.targetStoreId || undefined,
              project: proj,
              isNewProject: false,
            });
          } else {
            await this.handlers.onLaunchProject?.(proj, false);
          }
          return;
        }

        // Competitive rival store inside the same city room
        let proj: ProjectSummary | undefined;
        let isNew = false;
        if (this.lobbyModeModal.competitiveProjectId !== "__new__") {
          proj = net.projects.find((p) => p.id === this.lobbyModeModal.competitiveProjectId);
        }
        if (!proj) {
          const shopName =
            this.lobbyModeModal.competitiveShopName.trim() ||
            `سوبر ماركت ${net.playerName || "المنافس"}`;
          proj = await net.createProject(shopName, net.role, "supermarket");
          isNew = true;
        }

        this.lobbyModeModal.open = false;
        this.lobbyModeModal.loading = false;
        sfx.playSuccess();
        if (this.handlers.onLaunchCityJoin) {
          await this.handlers.onLaunchCityJoin({
            roomId: this.lobbyModeModal.roomId,
            cityRoomKey: this.lobbyModeModal.cityRoomKey || this.lobbyModeModal.inviteCode,
            joinMode: "competitive",
            role: net.role,
            lotId: this.lobbyModeModal.lockedRivalLotId || this.lobbyModeModal.selectedLotId,
            project: proj,
            isNewProject: isNew,
          });
        } else {
          await this.handlers.onLaunchProject?.(proj, isNew);
        }
      } catch (err) {
        const joinErr = err as Error & { code?: string; alternatives?: ProjectJoinAlternative[] };
        this.lobbyModeModal.loading = false;
        this.lobbyModeModal.errorMsg = (joinErr.message || "تعذر دخول المدينة الآن").replace(
          /^[A-Z][A-Z0-9_]+:\s*/,
          "",
        );
        this.lobbyModeModal.joinAlternatives =
          joinErr.code === "PROJECT_FULL" ? joinErr.alternatives || [] : [];
        sfx.playAlert();
        this.renderLobby();
      }
    });
  }

  private bindTeamMembershipActions() {
    this.root.querySelectorAll<HTMLElement>("[data-leave-project]").forEach((btn) => {
      btn.onclick = async () => {
        const pid = btn.dataset.leaveProject;
        if (!pid) return;
        if (!window.confirm("متأكد إنك عايز تسيب الفريق وتفريغ مكانك؟")) return;
        try {
          await net.leaveProject(pid);
          sfx.playPop();
          this.hubError = "";
          this.startError = "";
          this.showToast("🚪 خرجت من الفريق ومكانك بقى فاضي!", "info");
          this.renderLobby();
        } catch (err) {
          const msg = (err as Error).message || "تعذر الخروج من الفريق";
          this.showToast(msg, "error");
        }
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-kick-member]").forEach((btn) => {
      btn.onclick = async () => {
        const [pid, targetUserId] = (btn.dataset.kickMember || "").split(":");
        if (!pid || !targetUserId) return;
        if (!window.confirm("متأكد إنك عايز تطرد العضو ده من الفريق؟")) return;
        try {
          await net.kickProjectMember(pid, targetUserId);
          sfx.playPop();
          this.hubError = "";
          this.startError = "";
          this.showToast("🥾 تم طرد العضو وتفريغ مكان في الفريق!", "info");
          this.renderLobby();
        } catch (err) {
          const msg = (err as Error).message || "تعذر طرد العضو";
          this.showToast(msg, "error");
        }
      };
    });
  }
}
