import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import {
  OWNER_LOT_ID,
  RIVAL_LOT_IDS,
  THIEF_CATCH_DISTANCE,
  THIEF_CHASE_DURATION_MS,
  FAKKA_REWARDS,
  calcTheftCatchPenalty,
  clamp,
  computeStoreBuildingFootprint,
  computeStorePedestrianWeight,
  getFurnitureWorldCenter,
  isRivalLotId,
  normalizeFakkaAmount,
  normalizeInviteCode,
  pickBestStoreForPedestrian,
  rankCityStoresLeaderboard,
  resolveLotDef,
  stepTrafficCyclePhase,
  storeLocalToWorld,
  type CityStoreSummary,
  type MultiplayerJoinMode,
  type SupermarketLotId,
} from "@mashro3/shared";
import type {
  FakkaRequestRecord,
  PublicChatMessage,
  RoleId,
  ThiefAlertRecord,
} from "@mashro3/shared/types";
import { gameStore } from "../store";
import { projectService } from "../services/ProjectService";
import { ShopPlayerState, ShopRoomState, StoreState } from "./StoreSchemas";
import { StoreController, type StoreRoomBridge } from "./StoreController";
import { STORE_MESSAGE_TYPES } from "./shopMessageTypes";
import { normalizeSelectedSkin } from "./playerPresence";
import { processPublicChatMessage } from "./publicChatHelper";

export * from "./StoreSchemas";

export interface CityDirectoryEntry {
  roomId: string;
  cityCode: string;
  cityRoomKey: string;
  inviteCode: string;
  cityName: string;
  thiefModeEnabled: boolean;
  stores: CityStoreSummary[];
  availableLots: SupermarketLotId[];
}

const activeCityDirectory = new Map<string, CityDirectoryEntry>();

export function lookupCityRoomByCode(codeOrKey: string): CityDirectoryEntry | null {
  const clean = normalizeInviteCode(codeOrKey);
  if (clean && activeCityDirectory.has(clean)) {
    return activeCityDirectory.get(clean) || null;
  }
  const byDirect = activeCityDirectory.get(codeOrKey);
  if (byDirect) return byDirect;
  for (const entry of activeCityDirectory.values()) {
    if (normalizeInviteCode(entry.inviteCode) === clean || entry.cityRoomKey === codeOrKey) {
      return entry;
    }
  }
  return null;
}

interface JoinCityOptions {
  cityCode?: string;
  cityRoomKey?: string;
  inviteCode?: string;
  projectId?: string;
  groupId?: string;
  plotId?: string;
  playerName?: string;
  role?: RoleId;
  userId?: string;
  selectedSkin?: string;
  joinMode?: MultiplayerJoinMode;
  lotId?: SupermarketLotId;
  targetStoreId?: string;
  shopName?: string;
  inStreet?: boolean;
  thiefModeEnabled?: boolean;
}

interface CityPedestrianSim {
  id: string;
  labelAr: string;
  targetStoreId: string;
  targetLotId: SupermarketLotId;
  x: number;
  z: number;
  vx: number;
}

export class ShopRoom extends Room<ShopRoomState> {
  maxClients = 16;
  private storeControllers = new Map<string, StoreController>();
  private leaderboardAccum = 0;
  private cityPedAccum = 0;
  private trafficElapsedMs = 0;
  private cityPeds: CityPedestrianSim[] = [];
  private pedSeq = 0;
  private publicChatHistory: PublicChatMessage[] = [];
  private lastChatSentBySession = new Map<string, number>();
  private activeThefts = new Map<
    string,
    ThiefAlertRecord & {
      box: { productId: string; labelAr: string; emoji: string; units: number; maxUnits: number };
    }
  >();
  private fakkaRequests: FakkaRequestRecord[] = [];
  private fakkaSeq = 0;
  private npcFakkaAccum = 16_000;

  async onCreate(options: JoinCityOptions) {
    const state = new ShopRoomState();
    state.thiefModeEnabled = Boolean(options.thiefModeEnabled);
    const rawCityKey = normalizeInviteCode(options.cityCode || options.cityRoomKey || "");
    if (rawCityKey) {
      await projectService.warmupCityFromDb(rawCityKey);
    }
    const host = projectService.resolveCityHostProject(
      rawCityKey || options.projectId || "",
      options.projectId,
      options.groupId,
    );
    await projectService.hydrateProjectSnapshot(host.projectId, host.group);

    const invite = normalizeInviteCode(rawCityKey || host.inviteCode || "MASH33") || "MASH33";
    state.cityRoomKey = invite;
    state.primaryStoreId = `store_${OWNER_LOT_ID}`;
    this.setState(state);

    // Server / city owner ALWAYS resides in the center lot (lot_A)
    const primaryLot = resolveLotDef(OWNER_LOT_ID);
    const hostCtrl = await this.createOrAttachStore({
      lotId: primaryLot.id,
      projectId: host.projectId,
      groupId: host.group.id,
      plotId: primaryLot.plotId,
      ownerId: host.ownerId || (options.joinMode !== "competitive" ? options.userId || "" : ""),
      ownerName: host.ownerName || options.playerName || host.group.name,
      shopName: host.shopName || (options.joinMode !== "competitive" ? options.shopName : undefined),
      teamTag: "أ",
    });
    projectService.bindProjectToCityLot({
      cityRoomKey: state.cityRoomKey,
      lotId: OWNER_LOT_ID,
      projectId: host.projectId,
      groupId: host.group.id,
      ownerId: hostCtrl.state.meta.ownerId,
      ownerName: hostCtrl.state.meta.ownerName,
      shopName: hostCtrl.state.shopName,
    });

    // Restore all previously claimed rival stores (lot_B / lot_C / lot_D) so every player keeps their zone
    for (const binding of projectService.getCityLotBindings(state.cityRoomKey)) {
      if (binding.lotId === OWNER_LOT_ID) continue;
      if (!isRivalLotId(binding.lotId)) continue;
      await this.spawnCompetitiveStoreForPlayer({
        lotId: binding.lotId,
        projectId: binding.projectId,
        groupId: binding.groupId,
        ownerId: binding.ownerId,
        ownerName: binding.ownerName,
        shopName: binding.shopName,
        cityRoomKey: state.cityRoomKey,
      });
    }

    this.onMessage("move", (client, msg: { x: number; z: number; yaw?: number; inStreet?: boolean }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      if (typeof msg?.inStreet === "boolean") {
        p.inStreet = msg.inStreet;
      }
      if (typeof msg?.yaw === "number" && Number.isFinite(msg.yaw)) {
        p.yaw = msg.yaw;
      }
      if (p.inStreet) {
        p.x = clamp(Number(msg?.x) || 0, -70, 70);
        p.z = clamp(Number(msg?.z) || 0, -42, 70);
      } else {
        // Players may be inside any of the 4 city lots (lot_A..lot_D)
        p.x = clamp(Number(msg?.x) || 0, -70, 70);
        p.z = clamp(Number(msg?.z) || 0, -42, 70);
      }
    });

    this.onMessage("ping", (client, msg: { clientTime?: number }) => {
      client.send("pong", {
        clientTime: Number(msg?.clientTime) || 0,
        serverTime: Date.now(),
      });
    });

    this.onMessage("public_chat", (client, msg: { text?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const result = processPublicChatMessage({
        sessionId: client.sessionId,
        senderName: p.name,
        role: p.role,
        rawText: msg?.text,
        lastSentBySession: this.lastChatSentBySession,
        history: this.publicChatHistory,
      });
      if (!result.ok) {
        client.send("toast", { type: "info", text: result.reasonAr });
        return;
      }
      this.publicChatHistory = result.history;
      this.state.publicChatJson = JSON.stringify(this.publicChatHistory);
      this.broadcast("public_chat_message", result.entry);
    });

    this.onMessage("player_emote", (client, msg: { emoteId?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const allowed = new Set(["bravo", "laugh", "hustle", "box"]);
      const emoteId = allowed.has(String(msg?.emoteId || "")) ? String(msg.emoteId) : "bravo";
      this.broadcast("player_emote", {
        sessionId: client.sessionId,
        storeId: p.storeId,
        name: p.name,
        emoteId,
        x: p.x,
        z: p.z,
      });
    });

    this.onMessage(
      "set_location_mode",
      (client, msg: { mode?: "street" | "shop"; storeId?: string; x?: number; z?: number; yaw?: number }) => {
        const p = this.state.players.get(client.sessionId);
        if (!p || !msg) return;
        if (msg.mode === "street") {
          p.inStreet = true;
          if (typeof msg.x === "number" && Number.isFinite(msg.x)) {
            p.x = clamp(msg.x, -70, 70);
          }
          if (typeof msg.z === "number" && Number.isFinite(msg.z)) {
            p.z = clamp(msg.z, -42, 70);
          }
          if (typeof msg.yaw === "number" && Number.isFinite(msg.yaw)) {
            p.yaw = msg.yaw;
          }
          return;
        }
        if (msg.mode !== "shop") return;
        const requestedStoreId = String(msg.storeId || "");
        const targetStoreId =
          requestedStoreId && this.state.stores.has(requestedStoreId)
            ? requestedStoreId
            : this.state.stores.has(p.viewingStoreId)
              ? p.viewingStoreId
              : p.storeId;
        this.placePlayerAtStoreSpawn(p, targetStoreId);
      },
    );

    this.onMessage("switch_viewing_store", (client, msg: { storeId: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const targetId = String(msg?.storeId || p.storeId);
      if (!this.state.stores.has(targetId)) {
        client.send("toast", { type: "error", text: "المحل ده غير متاح حالياً!" });
        return;
      }
      this.placePlayerAtStoreSpawn(p, targetId);
      const targetStore = this.state.stores.get(targetId);
      if (targetStore) {
        const isOwn = p.storeId === targetId;
        client.send("toast", {
          type: "info",
          text: isOwn
            ? `🏠 دخلت محلك «${targetStore.shopName}»`
            : `👀 تزور الآن «${targetStore.shopName}» (${targetStore.meta.ownerName})`,
        });
      }
    });

    this.onMessage(
      "claim_competitive_lot",
      async (client, msg: { lotId?: SupermarketLotId; projectId?: string; shopName?: string }) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        const lotAStore = this.state.stores.get(this.state.primaryStoreId);
        if (p.userId && lotAStore?.meta.ownerId === p.userId) {
          p.storeId = lotAStore.storeId;
          p.viewingStoreId = lotAStore.storeId;
          p.lotId = OWNER_LOT_ID;
          if (p.userId) {
            projectService.recordPresence(p.userId, {
              online: true,
              inRoom: true,
              shopName: lotAStore.shopName,
              inviteCode: lotAStore.inviteCode,
              cityRoomKey: this.state.cityRoomKey,
            });
          }
          client.send("toast", {
            type: "info",
            text: "👑 أنت صاحب السيرفر — مشروعك ثابت في الموقع المركزي (موقع أ)!",
          });
          return;
        }
        const existingRival = Array.from(this.state.stores.values()).find(
          (st) =>
            isRivalLotId(st.lotId) &&
            (Boolean(msg?.projectId && st.projectId === msg.projectId) ||
              Boolean(p.userId && st.meta.ownerId === p.userId)),
        );
        const boundInCity = projectService.findBoundLotInCity(this.state.cityRoomKey, p.userId, msg?.projectId);
        const lockedLot =
          (existingRival?.lotId as SupermarketLotId | undefined) ||
          (boundInCity && isRivalLotId(boundInCity.lotId) ? boundInCity.lotId : undefined);
        const chosenLot = lockedLot || this.pickAvailableRivalLot(msg?.lotId);
        if (!chosenLot) {
          client.send("toast", { type: "error", text: "كل مواقع السوبر ماركت في المدينة مشغولة حالياً (4/4)!" });
          return;
        }
        const ctrl = existingRival
          ? this.storeControllers.get(existingRival.storeId)!
          : await this.spawnCompetitiveStoreForPlayer({
              lotId: chosenLot,
              projectId: msg?.projectId || boundInCity?.projectId,
              groupId: boundInCity?.groupId,
              ownerId: p.userId,
              ownerName: p.name,
              shopName: msg?.shopName || boundInCity?.shopName,
              cityRoomKey: this.state.cityRoomKey,
            });
        p.storeId = ctrl.state.storeId;
        p.viewingStoreId = ctrl.state.storeId;
        p.lotId = chosenLot;
        p.joinMode = "competitive";
        p.inStreet = false;
        const fpClaim = computeStoreBuildingFootprint(ctrl.state.gridSize || 10);
        const claimSpawn = storeLocalToWorld(fpClaim.spawnLocalX, fpClaim.spawnLocalZ, resolveLotDef(chosenLot));
        p.x = claimSpawn.x;
        p.z = claimSpawn.z;
        if (p.userId) {
          projectService.recordPresence(p.userId, {
            online: true,
            inRoom: true,
            shopName: ctrl.state.shopName,
            inviteCode: ctrl.state.inviteCode,
            cityRoomKey: this.state.cityRoomKey,
          });
        }
        this.refreshLeaderboardAndDirectory();
        client.send("lot_assigned", {
          storeId: ctrl.state.storeId,
          lotId: chosenLot,
          cityRoomKey: this.state.cityRoomKey,
          joinMode: "competitive",
        });
        client.send("toast", {
          type: "success",
          text: lockedLot
            ? `📍 تم إرجاعك لموقعك المحفوظ (${resolveLotDef(chosenLot).shortLabelAr}) — «${ctrl.state.shopName}»!`
            : `🏆 تم حجز ${resolveLotDef(chosenLot).labelAr} لـ «${ctrl.state.shopName}»!`,
        });
      },
    );

    this.onMessage("set_role", (client, msg: { role: RoleId }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      if (["manager", "marketing", "ops", "finance"].includes(msg?.role)) {
        p.role = msg.role;
        this.broadcast("player_role_changed", {
          sessionId: client.sessionId,
          name: p.name,
          role: p.role,
          storeId: p.storeId,
        });
      }
    });

    this.onMessage("toggle_thief_mode", (client, msg: { enabled?: boolean }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const primary = this.state.stores.get(this.state.primaryStoreId);
      const isHost =
        p.storeId === this.state.primaryStoreId ||
        Boolean(p.userId && primary?.meta.ownerId && primary.meta.ownerId === p.userId);
      if (!isHost) {
        client.send("toast", { type: "error", text: "👑 صاحب السيرفر (الهوست) فقط يقدر يشغّل أو يوقف مود الحرامي!" });
        return;
      }
      const next = typeof msg?.enabled === "boolean" ? msg.enabled : !this.state.thiefModeEnabled;
      this.state.thiefModeEnabled = next;
      this.refreshLeaderboardAndDirectory();
      this.broadcast("toast", {
        type: next ? "info" : "success",
        text: next
          ? "🕵️ الهوست فعّل مود الحرامي! تقدر تسرق كراتين المحلات المنافسة واحمِ بضاعتك!"
          : "🔒 الهوست أوقف مود الحرامي — المدينة في أمان!",
      });
    });

    this.onMessage("steal_sidewalk_box", (client, msg: { targetStoreId?: string; boxId?: string }) => {
      this.handlePlayerSteal(client, String(msg?.targetStoreId || ""), "outside", String(msg?.boxId || ""));
    });

    this.onMessage("steal_shop_box", (client, msg: { targetStoreId?: string; furnitureId?: string }) => {
      this.handlePlayerSteal(
        client,
        String(msg?.targetStoreId || ""),
        "inside",
        String(msg?.furnitureId || ""),
      );
    });

    this.onMessage("catch_player_thief", (client, msg: { thiefSessionId?: string }) => {
      const catcher = this.state.players.get(client.sessionId);
      if (!catcher) return;
      const thiefSid = String(msg?.thiefSessionId || "");
      const thief = this.state.players.get(thiefSid);
      if (!thief || !thief.isThief || thiefSid === client.sessionId) {
        client.send("toast", { type: "info", text: "الحرامي مش موجود أو هرب بالفعل!" });
        return;
      }
      if (Boolean(catcher.inStreet) !== Boolean(thief.inStreet)) {
        client.send("toast", {
          type: "info",
          text: "🏃 الحرامي في مكان تاني (جوا أو برا المحل) — اطلعه وامسكه!",
        });
        return;
      }
      const dist = Math.hypot(catcher.x - thief.x, catcher.z - thief.z);
      if (dist > THIEF_CATCH_DISTANCE + 1.8) {
        client.send("toast", { type: "info", text: "🏃 قرّب أكتر من الحرامي عشان تمسكه!" });
        return;
      }

      const alert = this.activeThefts.get(thiefSid);
      const thiefCtrl = this.storeControllers.get(thief.storeId) || this.storeControllers.get(this.state.primaryStoreId);
      const victimCtrl =
        this.storeControllers.get(alert?.victimStoreId || thief.thiefTargetStoreId) ||
        this.storeControllers.get(catcher.storeId);

      thief.isThief = false;
      thief.thiefTargetStoreId = "";
      thief.thiefExpiresAt = 0;
      this.activeThefts.delete(thiefSid);
      this.syncActiveThiefAlertsJson();

      thiefCtrl?.confiscateHeldBox(thiefSid);
      if (alert && victimCtrl) {
        victimCtrl.restoreStolenBox(alert.box);
      }

      const prevOffenses = Number(thiefCtrl?.state.meta.theftOffenseCount || 0);
      const penalty = calcTheftCatchPenalty(prevOffenses, alert?.stolenValue ?? 120);
      const actualFine = thiefCtrl
        ? thiefCtrl.applyTheftCatchPenalty(
            penalty.fineCash,
            penalty.banShifts,
            victimCtrl?.state.shopName || "المنافس",
          )
        : penalty.fineCash;
      if (victimCtrl && victimCtrl.state.storeId !== thiefCtrl?.state.storeId) {
        victimCtrl.receiveTheftCompensation(actualFine, thief.name);
      }

      this.broadcast("thief_caught", {
        thiefSessionId: thiefSid,
        thiefName: thief.name,
        catcherName: catcher.name,
        fine: actualFine,
        banShifts: penalty.banShifts,
      });

      const thiefClient = this.clients.find((c) => c.sessionId === thiefSid);
      thiefClient?.send("toast", {
        type: "error",
        text:
          penalty.banShifts > 0
            ? `🚓 اتقبض عليك في سرقة متكررة! غرامة -${actualFine} ج.م + حظر طلب بضاعة لمدة ${penalty.banShifts} شيفت!`
            : `🚓 ${catcher.name} مسكك! اتغرمت -${actualFine} ج.م ورجّعت الكرتونة!`,
      });
      client.send("toast", {
        type: "success",
        text: `🚓 بطل! مسكت الحرامي ${thief.name} واسترديت البضاعة (+${actualFine} ج.م تعويض)!`,
      });
    });

    this.onMessage("request_fakka", (client, msg: { amount?: number }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const amount = normalizeFakkaAmount(msg?.amount);
      const store = this.storeControllers.get(p.storeId)?.state;
      const lot = resolveLotDef(store?.lotId || p.lotId);
      const rx = p.inStreet ? p.x : lot.doorX;
      const rz = p.inStreet ? p.z : lot.doorZ;
      this.fakkaRequests = this.fakkaRequests.filter((r) => r.requesterSessionId !== client.sessionId);
      this.fakkaSeq += 1;
      const rewards = FAKKA_REWARDS[amount];
      const rec: FakkaRequestRecord = {
        id: `fak_${this.fakkaSeq}`,
        requesterSessionId: client.sessionId,
        requesterName: p.name,
        storeId: p.storeId,
        shopName: store?.shopName || "سوبر ماركت",
        amount,
        rewardCash: rewards.helperBonus,
        x: Number(rx.toFixed(2)),
        z: Number(rz.toFixed(2)),
        createdAt: Date.now(),
      };
      this.fakkaRequests.push(rec);
      p.requestingFakka = true;
      p.fakkaAmount = amount;
      this.syncFakkaRequestsJson();
      this.broadcast("fakka_requested", rec);
      this.broadcast("toast", {
        type: "info",
        text: `🪙 ${p.name} محتاج فكة ${amount} ج.م! اطلع الشارع فكّ له واكسب +${rewards.helperBonus} ج.م!`,
      });
    });

    this.onMessage("cancel_fakka", (client) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      p.requestingFakka = false;
      p.fakkaAmount = 0;
      this.fakkaRequests = this.fakkaRequests.filter((r) => r.requesterSessionId !== client.sessionId);
      this.syncFakkaRequestsJson();
    });

    this.onMessage("fulfill_fakka", (client, msg: { requestId?: string }) => {
      const helper = this.state.players.get(client.sessionId);
      if (!helper) return;
      const reqId = String(msg?.requestId || "");
      const idx = reqId
        ? this.fakkaRequests.findIndex((r) => r.id === reqId)
        : this.fakkaRequests.findIndex(
            (r) => r.requesterSessionId !== client.sessionId && Math.hypot(helper.x - r.x, helper.z - r.z) <= 5.5,
          );
      if (idx < 0) {
        client.send("toast", { type: "info", text: "طلب الفكة ده خلص بالفعل!" });
        return;
      }
      const req = this.fakkaRequests[idx];
      if (req.requesterSessionId === client.sessionId || (req.storeId && req.storeId === helper.storeId)) {
        client.send("toast", { type: "info", text: "روح فكّ عند محل أو لاعب من الفريق التاني!" });
        return;
      }
      const reqPlayer = !req.isNpc ? this.state.players.get(req.requesterSessionId) : undefined;
      const targetX = reqPlayer ? (reqPlayer.inStreet ? reqPlayer.x : req.x) : req.x;
      const targetZ = reqPlayer ? (reqPlayer.inStreet ? reqPlayer.z : req.z) : req.z;
      if (Math.hypot(helper.x - targetX, helper.z - targetZ) > 5.8) {
        client.send("toast", { type: "info", text: "🏃 اطلع الشارع وقرّب من اللي محتاج فكة عشان تفكّ له!" });
        return;
      }

      this.fakkaRequests.splice(idx, 1);
      if (reqPlayer) {
        reqPlayer.requestingFakka = false;
        reqPlayer.fakkaAmount = 0;
      }
      this.syncFakkaRequestsJson();

      const rewards = FAKKA_REWARDS[req.amount];
      const helperCtrl = this.storeControllers.get(helper.storeId);
      helperCtrl?.grantFakkaReward(
        rewards.helperBonus,
        rewards.repBonus,
        rewards.xpBonus,
        `🪙 فكّ فكة ${req.amount} ج.م مع ${req.shopName || req.requesterName}`,
      );
      if (req.storeId && req.storeId !== helper.storeId) {
        const reqCtrl = this.storeControllers.get(req.storeId);
        reqCtrl?.grantFakkaReward(
          rewards.requesterBonus,
          1,
          10,
          `🪙 تم توفير فكة ${req.amount} ج.م عن طريق ${helper.name}`,
        );
      }

      this.broadcast("fakka_fulfilled", {
        helperName: helper.name,
        requesterName: req.requesterName,
        amount: req.amount,
        reward: rewards.helperBonus,
      });
      client.send("toast", {
        type: "success",
        text: `🪙 فكّيت ${req.amount} ج.م لـ ${req.requesterName}! (+${rewards.helperBonus} ج.م عمولة و +${rewards.repBonus} سمعة)`,
      });
      if (reqPlayer) {
        const reqClient = this.clients.find((c) => c.sessionId === req.requesterSessionId);
        reqClient?.send("toast", {
          type: "success",
          text: `🪙 ${helper.name} فكّلك ${req.amount} ج.م! (+${rewards.requesterBonus} ج.م)`,
        });
      }
    });

    this.onMessage("set_skin", (client, msg: { selectedSkin?: string; skin?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      p.selectedSkin = normalizeSelectedSkin(msg?.selectedSkin ?? msg?.skin, p.selectedSkin);
    });

    // Forward all store-scoped gameplay messages cleanly to the player's own StoreController
    for (const msgType of STORE_MESSAGE_TYPES) {
      this.onMessage(msgType, (client, payload) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        if (p.viewingStoreId && p.viewingStoreId !== p.storeId) {
          client.send("toast", {
            type: "error",
            text: "👀 أنت داخل محل منافس للمشاهدة فقط! ارجع لمحلك عشان تعدّل أو تبيع.",
          });
          return;
        }
        const ctrl = this.storeControllers.get(p.storeId) || this.storeControllers.get(this.state.primaryStoreId);
        ctrl?.handleMessage(msgType, client, payload);
      });
    }

    this.refreshLeaderboardAndDirectory();
    this.setSimulationInterval((dt) => this.tickCity(dt), 250);
  }

  async onJoin(client: Client, options: JoinCityOptions) {
    const profile = (await projectService.getProfileAsync(options?.userId)) || projectService.getProfile(options?.userId);
    const playerName = String(options?.playerName || profile?.displayName || "شريك").slice(0, 20);
    const userId = String(options?.userId || profile?.userId || "");
    let joinMode: MultiplayerJoinMode = options?.joinMode === "competitive" ? "competitive" : "coop";

    let assignedStoreId = this.state.primaryStoreId;
    let assignedLotId: SupermarketLotId = OWNER_LOT_ID;

    const lotAStore = this.state.stores.get(this.state.primaryStoreId);
    const isCityOwner = Boolean(
      lotAStore &&
        ((userId && lotAStore.meta.ownerId === userId) ||
          (options?.projectId && lotAStore.projectId === options.projectId)),
    );

    // Check if this user/project already owns a permanently bound rival zone in this city
    const existingRivalInMemory = Array.from(this.state.stores.values()).find(
      (st) =>
        isRivalLotId(st.lotId) &&
        ((options?.projectId && st.projectId === options.projectId) ||
          Boolean(userId && st.meta.ownerId === userId)),
    );
    const persistedBinding = projectService.findBoundLotInCity(
      this.state.cityRoomKey,
      userId,
      options?.projectId,
    );

    if (isCityOwner && joinMode === "competitive") {
      // City owner ALWAYS keeps the central lot (lot_A)
      assignedStoreId = lotAStore!.storeId;
      assignedLotId = OWNER_LOT_ID;
      joinMode = "coop";
    } else if (joinMode === "competitive") {
      if (existingRivalInMemory) {
        assignedStoreId = existingRivalInMemory.storeId;
        assignedLotId = existingRivalInMemory.lotId as SupermarketLotId;
      } else if (persistedBinding && isRivalLotId(persistedBinding.lotId)) {
        const ctrl = await this.spawnCompetitiveStoreForPlayer({
          lotId: persistedBinding.lotId,
          projectId: persistedBinding.projectId,
          groupId: persistedBinding.groupId,
          ownerId: persistedBinding.ownerId || userId,
          ownerName: persistedBinding.ownerName || playerName,
          shopName: persistedBinding.shopName || options?.shopName,
          cityRoomKey: this.state.cityRoomKey,
        });
        assignedStoreId = ctrl.state.storeId;
        assignedLotId = persistedBinding.lotId;
      } else {
        const freeLot = this.pickAvailableRivalLot(options?.lotId);
        if (freeLot) {
          const ctrl = await this.spawnCompetitiveStoreForPlayer({
            lotId: freeLot,
            projectId: options?.projectId,
            groupId: options?.groupId,
            ownerId: userId,
            ownerName: playerName,
            shopName: options?.shopName,
            cityRoomKey: this.state.cityRoomKey,
          });
          assignedStoreId = ctrl.state.storeId;
          assignedLotId = freeLot;
        } else {
          client.send("toast", {
            type: "info",
            text: "كل قطع المحلات المنافسة مشغولة (ب / ج / د) — تم ضمك كشريك تعاون مؤقتاً!",
          });
        }
      }
    } else if (options?.targetStoreId && this.state.stores.has(options.targetStoreId)) {
      assignedStoreId = options.targetStoreId;
      assignedLotId = (this.state.stores.get(assignedStoreId)?.lotId as SupermarketLotId) || OWNER_LOT_ID;
    } else {
      // Match an existing store by projectId / groupId / inviteCode so Co-op partners always share one StoreState!
      const reqInvite = normalizeInviteCode(options?.inviteCode || options?.cityCode || "");
      const matchedCoopStore = Array.from(this.state.stores.values()).find(
        (st) =>
          (options?.projectId && st.projectId === options.projectId) ||
          (options?.groupId && st.groupId === options.groupId) ||
          (reqInvite && st.inviteCode && normalizeInviteCode(st.inviteCode) === reqInvite),
      );
      if (matchedCoopStore) {
        assignedStoreId = matchedCoopStore.storeId;
        assignedLotId = (matchedCoopStore.lotId as SupermarketLotId) || OWNER_LOT_ID;
        if (isRivalLotId(matchedCoopStore.lotId) && existingRivalInMemory?.storeId === matchedCoopStore.storeId) {
          joinMode = "competitive";
        }
      } else if (
        options?.projectId &&
        existingRivalInMemory &&
        existingRivalInMemory.projectId === options.projectId
      ) {
        assignedStoreId = existingRivalInMemory.storeId;
        assignedLotId = existingRivalInMemory.lotId as SupermarketLotId;
        joinMode = "competitive";
      }
    }

    const assignedStore = this.state.stores.get(assignedStoreId);
    const assignedLot = resolveLotDef(assignedLotId);
    const fpSpawn = computeStoreBuildingFootprint(assignedStore?.gridSize || 10);
    const worldSpawn = storeLocalToWorld(
      fpSpawn.spawnLocalX + (Math.random() - 0.5) * 1.4,
      fpSpawn.spawnLocalZ,
      assignedLot,
    );

    // Prevent ghost/duplicate player entries if the same userId reconnects rapidly
    if (userId) {
      for (const [oldSid, oldPl] of Array.from(this.state.players.entries())) {
        if (oldSid !== client.sessionId && oldPl.userId === userId) {
          this.storeControllers.get(oldPl.storeId)?.dropHeldBoxForSession(oldSid);
          this.state.players.delete(oldSid);
        }
      }
    }

    const p = new ShopPlayerState();
    p.sessionId = client.sessionId;
    p.userId = userId;
    p.name = playerName;
    p.selectedSkin = normalizeSelectedSkin(
      options?.selectedSkin,
      profile?.selectedSkin || options?.role || "manager",
    );
    p.role = (options?.role as RoleId) || "ops";
    p.storeId = assignedStoreId;
    p.viewingStoreId = assignedStoreId;
    p.joinMode = joinMode;
    p.lotId = assignedLotId;
    p.inStreet = options?.inStreet !== false;
    p.yaw = assignedLot.rotY === 0 ? Math.PI : 0;
    if (p.inStreet) {
      p.x = assignedLot.doorX;
      p.z = assignedLot.doorZ;
    } else {
      p.x = worldSpawn.x;
      p.z = worldSpawn.z;
    }
    this.state.players.set(client.sessionId, p);

    this.refreshLeaderboardAndDirectory();
    const storeName = this.state.stores.get(assignedStoreId)?.shopName || "السوبر ماركت";
    const storeInvite = this.state.stores.get(assignedStoreId)?.inviteCode || this.state.cityRoomKey;
    client.send("lot_assigned", {
      storeId: assignedStoreId,
      lotId: assignedLotId,
      cityRoomKey: this.state.cityRoomKey,
      joinMode,
    });
    if (userId) {
      projectService.recordPresence(userId, {
        online: true,
        inRoom: true,
        shopName: storeName,
        inviteCode: storeInvite,
        cityRoomKey: this.state.cityRoomKey,
      });
    }
    this.broadcast(
      "player_joined",
      {
        sessionId: client.sessionId,
        name: p.name,
        role: p.role,
        storeId: assignedStoreId,
        lotId: assignedLotId,
        joinMode,
        shopName: storeName,
      },
      { except: client },
    );
  }

  onLeave(client: Client) {
    this.lastChatSentBySession.delete(client.sessionId);
    const leaving = this.state.players.get(client.sessionId);
    if (leaving) {
      leaving.holdingTrolley = false;
      leaving.isThief = false;
      leaving.requestingFakka = false;
      this.activeThefts.delete(client.sessionId);
      this.syncActiveThiefAlertsJson();
      this.fakkaRequests = this.fakkaRequests.filter((r) => r.requesterSessionId !== client.sessionId);
      this.syncFakkaRequestsJson();
      const ctrl = this.storeControllers.get(leaving.storeId);
      ctrl?.dropHeldBoxForSession(client.sessionId);
      ctrl?.persistGroup(true);
      if (leaving.userId) {
        projectService.recordPresence(leaving.userId, { online: false, inRoom: false });
      }
    }
    this.state.players.delete(client.sessionId);
    this.refreshLeaderboardAndDirectory();
    if (leaving) {
      this.broadcast(
        "player_left",
        { sessionId: client.sessionId, name: leaving.name, storeId: leaving.storeId },
        { except: client },
      );
    }
  }

  onDispose() {
    for (const ctrl of this.storeControllers.values()) {
      ctrl.persistGroup(true);
    }
    activeCityDirectory.delete(this.state.cityRoomKey);
  }

  private placePlayerAtStoreSpawn(p: ShopPlayerState, storeId?: string) {
    const targetId = storeId && this.state.stores.has(storeId) ? storeId : p.storeId;
    const store = this.state.stores.get(targetId);
    const lot = resolveLotDef(store?.lotId);
    const fp = computeStoreBuildingFootprint(store?.gridSize || 10);
    const spawnWorld = storeLocalToWorld(fp.spawnLocalX, fp.spawnLocalZ, lot);
    p.viewingStoreId = targetId;
    p.inStreet = false;
    p.x = spawnWorld.x;
    p.z = spawnWorld.z;
    p.yaw = lot.rotY === 0 ? Math.PI : 0;
  }

  private pickAvailableRivalLot(preferred?: SupermarketLotId): SupermarketLotId | null {
    const used = new Set<string>();
    this.state.stores.forEach((s) => used.add(s.lotId));
    if (preferred && isRivalLotId(preferred) && !used.has(preferred)) return preferred;
    for (const lotId of RIVAL_LOT_IDS) {
      if (!used.has(lotId)) return lotId;
    }
    return null;
  }

  private async spawnCompetitiveStoreForPlayer(opts: {
    lotId: SupermarketLotId;
    projectId?: string;
    groupId?: string;
    ownerId: string;
    ownerName: string;
    shopName?: string;
    cityRoomKey?: string;
  }): Promise<StoreController> {
    let projectId = opts.projectId;
    let group;
    if (projectId) {
      const resolved = projectService.resolveRoomGroup(projectId, opts.groupId);
      projectId = resolved.projectId;
      group = resolved.group;
      await projectService.hydrateProjectSnapshot(projectId, group);
    } else {
      const label = (opts.shopName || `ماركت ${opts.ownerName}`).trim().slice(0, 28);
      group = gameStore.createGroup(label);
      projectId = group.id;
    }
    const cityKey = opts.cityRoomKey || this.state.cityRoomKey;
    const lockedLotId = cityKey
      ? projectService.bindProjectToCityLot({
          cityRoomKey: cityKey,
          lotId: opts.lotId,
          projectId,
          groupId: group.id,
          ownerId: opts.ownerId,
          ownerName: opts.ownerName,
          shopName: opts.shopName || group.name,
        })
      : opts.lotId;
    const lotDef = resolveLotDef(lockedLotId);
    const teamTag =
      lockedLotId === "lot_A" ? "أ" : lockedLotId === "lot_B" ? "ب" : lockedLotId === "lot_C" ? "ج" : "د";
    return this.createOrAttachStore({
      lotId: lockedLotId,
      projectId,
      groupId: group.id,
      plotId: lotDef.plotId,
      ownerId: opts.ownerId,
      ownerName: opts.ownerName,
      shopName: opts.shopName || group.name,
      teamTag,
    });
  }

  private async createOrAttachStore(opts: {
    lotId: SupermarketLotId;
    projectId: string;
    groupId: string;
    plotId: string;
    ownerId: string;
    ownerName: string;
    shopName?: string;
    teamTag: string;
  }): Promise<StoreController> {
    const storeId = `store_${opts.lotId}`;
    const existing = this.storeControllers.get(storeId);
    if (existing) return existing;

    const storeState = new StoreState();
    storeState.storeId = storeId;
    storeState.lotId = opts.lotId;
    storeState.projectId = opts.projectId;
    storeState.meta.ownerId = opts.ownerId;
    storeState.meta.ownerName = opts.ownerName || "فريق الصحاب";
    storeState.meta.teamTag = opts.teamTag;

    const bridge: StoreRoomBridge = {
      getPlayer: (sid) => this.state.players.get(sid),
      getStorePlayerCount: (sid) => {
        let count = 0;
        this.state.players.forEach((pl) => {
          if (pl.storeId === sid) count += 1;
        });
        return count;
      },
      broadcastToStore: (sid, type, data) => {
        for (const c of this.clients) {
          const pl = this.state.players.get(c.sessionId);
          if (pl && (pl.storeId === sid || pl.viewingStoreId === sid)) {
            c.send(type, data);
          }
        }
      },
      onStoreMetricsUpdated: () => this.refreshLeaderboardAndDirectory(),
    };

    const ctrl = new StoreController(storeState, bridge);
    const group = gameStore.getGroup(opts.groupId) || projectService.resolveRoomGroup(opts.projectId, opts.groupId).group;
    const plots = gameStore.getPlots();
    const plot = plots[opts.plotId] || Object.values(plots).find((p) => p.groupId === group.id);
    ctrl.initFromGroupAndPlot(group, plot, opts.shopName);

    this.state.stores.set(storeId, storeState);
    this.storeControllers.set(storeId, ctrl);
    return ctrl;
  }

  private tickCity(dt: number) {
    const summaries: CityStoreSummary[] = [];
    for (const ctrl of this.storeControllers.values()) {
      summaries.push(ctrl.toCityStoreSummary());
    }

    // Competitive traffic weighting across all open supermarkets in the city
    const openSummaries = summaries.filter((s) => s.shopOpen);
    const weights = new Map<string, number>();
    if (openSummaries.length > 0) {
      const rawWeights = openSummaries.map((s) => ({
        storeId: s.storeId,
        w: computeStorePedestrianWeight(s),
      }));
      const avg = rawWeights.reduce((acc, x) => acc + x.w, 0) / rawWeights.length;
      for (const rw of rawWeights) {
        weights.set(rw.storeId, avg > 0 ? clamp(rw.w / avg, 0.55, 1.85) : 1.0);
      }
    }

    for (const [storeId, ctrl] of this.storeControllers.entries()) {
      ctrl.tick(dt, weights.get(storeId) ?? 1.0);
    }

    // Track active thief chase expirations & safe return to own store
    const nowMs = Date.now();
    let theftsChanged = false;
    for (const [thiefSid, alert] of Array.from(this.activeThefts.entries())) {
      const thief = this.state.players.get(thiefSid);
      const returnedHome = Boolean(thief && !thief.inStreet && thief.viewingStoreId === thief.storeId);
      if (!thief || nowMs >= alert.expiresAt || returnedHome) {
        this.activeThefts.delete(thiefSid);
        theftsChanged = true;
        if (thief) {
          thief.isThief = false;
          thief.thiefTargetStoreId = "";
          thief.thiefExpiresAt = 0;
          const thiefClient = this.clients.find((c) => c.sessionId === thiefSid);
          thiefClient?.send("toast", {
            type: "success",
            text: `😈 هربت بالكرتونة المسروقة (${alert.productLabelAr})! تقدر ترصها في محلك دلوقتي!`,
          });
        }
        for (const c of this.clients) {
          const pl = this.state.players.get(c.sessionId);
          if (pl && pl.storeId === alert.victimStoreId) {
            c.send("toast", {
              type: "error",
              text: `💨 الحرامي ${alert.thiefName} هرب بكرتونة ${alert.productLabelAr}!`,
            });
          }
        }
      }
    }
    if (theftsChanged) {
      this.syncActiveThiefAlertsJson();
    }

    // Team-vs-team / street Fakka requests:
    // If rival teams exist in the city, automatically advertise Fakka windows at rival storefronts
    // so teams can walk over to each other and break change ("تروح تفك منهم").
    // If playing solo (1 store), spawn a friendly street NPC Fakka request periodically.
    this.npcFakkaAccum += dt;
    if (this.npcFakkaAccum >= 22_000) {
      this.npcFakkaAccum = 0;
      const allStores = Array.from(this.storeControllers.values());
      if (allStores.length >= 2 && this.fakkaRequests.length < 3) {
        for (const stCtrl of allStores) {
          const alreadyHas = this.fakkaRequests.some((r) => r.storeId === stCtrl.state.storeId);
          if (alreadyHas) continue;
          const lot = resolveLotDef(stCtrl.state.lotId);
          const sideX = lot.doorX + (lot.rotY === 0 ? 2.1 : -2.1);
          const sideZ = lot.doorZ + (lot.rotY === 0 ? 0.9 : -0.9);
          const amounts = [50, 100, 200] as const;
          const amt = amounts[Math.floor(Math.random() * amounts.length)];
          const rewards = FAKKA_REWARDS[amt];
          this.fakkaSeq += 1;
          const storeReq: FakkaRequestRecord = {
            id: `fak_${this.fakkaSeq}`,
            requesterSessionId: `__store_${stCtrl.state.storeId}`,
            requesterName: `كاشير ${stCtrl.state.shopName}`,
            storeId: stCtrl.state.storeId,
            shopName: stCtrl.state.shopName,
            amount: amt,
            rewardCash: rewards.helperBonus,
            x: Number(sideX.toFixed(2)),
            z: Number(sideZ.toFixed(2)),
            isNpc: false,
            createdAt: Date.now(),
          };
          this.fakkaRequests.push(storeReq);
          this.syncFakkaRequestsJson();
          this.broadcast("fakka_requested", storeReq);
          break;
        }
      } else if (openSummaries.length > 0 && this.fakkaRequests.length === 0) {
        this.fakkaSeq += 1;
        const amounts = [50, 100, 200] as const;
        const amt = amounts[Math.floor(Math.random() * amounts.length)];
        const rewards = FAKKA_REWARDS[amt];
        const spots: Array<[number, number, string]> = [
          [-3.2, 2.2, "عمّ صابر (عايز فكة)"],
          [3.6, 2.4, "مدام سعاد (عايزة فكة)"],
          [0, 5.2, "الأسطى كريم (عايز فكة)"],
        ];
        const [sx, sz, sname] = spots[Math.floor(Math.random() * spots.length)];
        const npcReq: FakkaRequestRecord = {
          id: `fak_${this.fakkaSeq}`,
          requesterSessionId: "__npc__",
          requesterName: sname,
          storeId: "",
          shopName: "شارع النصر",
          amount: amt,
          rewardCash: rewards.helperBonus,
          x: sx,
          z: sz,
          isNpc: true,
          createdAt: Date.now(),
        };
        this.fakkaRequests.push(npcReq);
        this.syncFakkaRequestsJson();
        this.broadcast("fakka_requested", npcReq);
      }
    }

    // Deterministic synchronized city traffic light cycle
    this.trafficElapsedMs += dt;
    const nextLight = stepTrafficCyclePhase(this.trafficElapsedMs);
    if (this.state.trafficLightPhase !== nextLight) {
      this.state.trafficLightPhase = nextLight;
    }

    // Shared city pedestrian simulation routing walkers toward open stores dynamically
    this.cityPedAccum += dt;
    if (this.cityPedAccum >= 500) {
      this.cityPedAccum = 0;
      this.stepCityPedestrians(summaries);
    }

    this.leaderboardAccum += dt;
    if (this.leaderboardAccum >= 1000) {
      this.leaderboardAccum = 0;
      this.refreshLeaderboardAndDirectory();
    }
  }

  private stepCityPedestrians(summaries: CityStoreSummary[]) {
    const openStores = summaries.filter((s) => s.shopOpen);
    while (this.cityPeds.length < 8 && openStores.length > 0) {
      const picked = pickBestStoreForPedestrian(openStores, Math.random());
      if (!picked) break;
      const lot = resolveLotDef(picked.lotId);
      this.pedSeq += 1;
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.cityPeds.push({
        id: `ped_${this.pedSeq}`,
        labelAr: `🚶 متسوق -> ${picked.shopName.slice(0, 14)}`,
        targetStoreId: picked.storeId,
        targetLotId: picked.lotId,
        x: lot.doorX - dir * (12 + Math.random() * 14),
        z: lot.doorZ + (picked.lotId === "lot_D" ? -1.4 : 1.4),
        vx: dir * (1.2 + Math.random() * 0.5),
      });
    }

    const nextPeds: CityPedestrianSim[] = [];
    for (const ped of this.cityPeds) {
      ped.x += ped.vx * 0.5;
      const lot = resolveLotDef(ped.targetLotId);
      const arrived = Math.abs(ped.x - lot.doorX) < 1.2 || Math.abs(ped.x) > 66;
      if (!arrived) nextPeds.push(ped);
    }
    this.cityPeds = nextPeds;
    this.state.cityPedestriansJson = JSON.stringify(this.cityPeds);
  }

  private handlePlayerSteal(
    client: Client,
    targetStoreId: string,
    source: "outside" | "inside",
    boxOrFurnId?: string,
  ) {
    if (!this.state.thiefModeEnabled) {
      client.send("toast", { type: "info", text: "🔒 مود الحرامي غير مفعّل في الغرفة دي — الهوست يقدر يشغله!" });
      return;
    }
    const thief = this.state.players.get(client.sessionId);
    if (!thief) return;
    const victimCtrl = this.storeControllers.get(targetStoreId);
    const thiefCtrl = this.storeControllers.get(thief.storeId);
    if (!victimCtrl || !thiefCtrl) return;
    if (victimCtrl.state.storeId === thiefCtrl.state.storeId) {
      client.send("toast", {
        type: "info",
        text: "🕵️ السرقة متاحة من محلات المنافسين التانية فقط! (ادخل بمحل منافس عشان تسرق وتحتفظ بالبضاعة)",
      });
      return;
    }
    if (thief.isThief || thiefCtrl.state.heldBoxes.has(client.sessionId)) {
      client.send("toast", { type: "error", text: "📦 في إيدك كرتونة بالفعل! فضّي إيدك أو اهرب لمحلك الأول!" });
      return;
    }

    const victimLot = resolveLotDef(victimCtrl.state.lotId);
    if (source === "outside") {
      if (!thief.inStreet) {
        client.send("toast", { type: "info", text: "🏃 اطلع الشارع عند رصيف المحل الأول!" });
        return;
      }
      const fpBoxes = computeStoreBuildingFootprint(10);
      const boxZone = storeLocalToWorld(4.95, fpBoxes.frontWallZ + 1.35, victimLot);
      if (Math.hypot(thief.x - boxZone.x, thief.z - boxZone.z) > 7.5) {
        client.send("toast", { type: "info", text: "🏃 قرّب من كراتين الرصيف الأول عشان تسرقها!" });
        return;
      }
    } else {
      if (thief.inStreet || thief.viewingStoreId !== victimCtrl.state.storeId) {
        client.send("toast", { type: "info", text: "🏃 ادخل جوا محل المنافس الأول عشان تسرق من الرفوف!" });
        return;
      }
      const targetFurn =
        boxOrFurnId && boxOrFurnId !== "__backroom__"
          ? victimCtrl.state.furniture.get(boxOrFurnId)
          : undefined;
      if (targetFurn) {
        const localPt = getFurnitureWorldCenter(targetFurn, victimCtrl.state.gridSize);
        const worldPt = storeLocalToWorld(localPt.x, localPt.z, victimLot);
        if (Math.hypot(thief.x - worldPt.x, thief.z - worldPt.z) > 6.5) {
          client.send("toast", { type: "info", text: "🏃 قرّب من الرف أو الثلاجة الأول عشان تسرق!" });
          return;
        }
      } else {
        const maxRadius = victimCtrl.state.gridSize * 0.9 + 6;
        if (Math.hypot(thief.x - victimLot.originX, thief.z - victimLot.originZ) > maxRadius) {
          client.send("toast", { type: "info", text: "🏃 قرّب من بضاعة المحل الأول عشان تسرق!" });
          return;
        }
      }
    }

    const stolen =
      source === "outside"
        ? victimCtrl.stealSidewalkBox(boxOrFurnId)
        : victimCtrl.stealInteriorBox(boxOrFurnId);
    if (!stolen) {
      client.send("toast", { type: "info", text: "📦 مفيش كراتين أو بضاعة متاحة للسرقة هنا دلوقتي!" });
      return;
    }

    thiefCtrl.grantStolenHeldBox(client.sessionId, stolen);
    const now = Date.now();
    const expiresAt = now + THIEF_CHASE_DURATION_MS;
    thief.isThief = true;
    thief.thiefTargetStoreId = victimCtrl.state.storeId;
    thief.thiefExpiresAt = expiresAt;

    const alert: ThiefAlertRecord & {
      box: { productId: string; labelAr: string; emoji: string; units: number; maxUnits: number };
    } = {
      thiefSessionId: client.sessionId,
      thiefName: thief.name,
      thiefStoreId: thiefCtrl.state.storeId,
      victimStoreId: victimCtrl.state.storeId,
      victimShopName: victimCtrl.state.shopName,
      productLabelAr: stolen.labelAr,
      stolenValue: stolen.value,
      source,
      startedAt: now,
      expiresAt,
      box: stolen,
    };
    this.activeThefts.set(client.sessionId, alert);
    this.syncActiveThiefAlertsJson();

    this.broadcast("thief_alert", {
      thiefSessionId: alert.thiefSessionId,
      thiefName: alert.thiefName,
      thiefStoreId: alert.thiefStoreId,
      victimStoreId: alert.victimStoreId,
      victimShopName: alert.victimShopName,
      productLabelAr: alert.productLabelAr,
      stolenValue: alert.stolenValue,
      source: alert.source,
      startedAt: alert.startedAt,
      expiresAt: alert.expiresAt,
    });

    client.send("toast", {
      type: "success",
      text: `🕵️ سرقت كرتونة ${stolen.emoji} ${stolen.labelAr} من «${victimCtrl.state.shopName}»! اهرب لمحلك بسرعة!`,
    });
  }

  private syncActiveThiefAlertsJson() {
    const list: ThiefAlertRecord[] = Array.from(this.activeThefts.values()).map(({ box: _b, ...rest }) => rest);
    this.state.activeThiefAlertsJson = JSON.stringify(list);
  }

  private syncFakkaRequestsJson() {
    this.state.fakkaRequestsJson = JSON.stringify(this.fakkaRequests);
  }

  private refreshLeaderboardAndDirectory() {
    const summaries: CityStoreSummary[] = [];
    const usedLots = new Set<string>();
    for (const ctrl of this.storeControllers.values()) {
      const s = ctrl.toCityStoreSummary();
      summaries.push(s);
      usedLots.add(s.lotId);
    }
    const leaderboard = rankCityStoresLeaderboard(summaries);
    const json = JSON.stringify(leaderboard);
    const changed = json !== this.state.leaderboardJson;
    this.state.leaderboardJson = json;
    if (changed) {
      this.broadcast("leaderboard_update", leaderboard);
    }

    const primary = this.state.stores.get(this.state.primaryStoreId);
    const availableLots = RIVAL_LOT_IDS.filter((id) => !usedLots.has(id));
    activeCityDirectory.set(this.state.cityRoomKey, {
      roomId: this.roomId,
      cityCode: this.state.cityRoomKey,
      cityRoomKey: this.state.cityRoomKey,
      inviteCode: primary?.inviteCode || this.state.cityRoomKey,
      cityName: this.state.cityName,
      thiefModeEnabled: Boolean(this.state.thiefModeEnabled),
      stores: summaries,
      availableLots,
    });
  }
}
