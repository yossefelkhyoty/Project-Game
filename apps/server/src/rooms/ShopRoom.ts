import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { Schema, type, MapSchema, ArraySchema } from "@colyseus/schema";
import {
  BUSINESSES,
  CHAOS_EVENTS,
  MANAGER_DISPUTES,
  MARKETING_POST_PARTS,
  SABER_QUOTES,
  SUPPLIERS,
  calcConversionRate,
  calcHypeAfterShift,
  calcNeighborModifier,
  calcOrderSale,
  calcPostTrendScore,
  calcReputationDelta,
  calcSafePurchaseCost,
  calcTraffic,
  clamp,
  getChapterForXp,
} from "@mashro3/shared";
import type { BusinessType, RoleId, ShiftSummary } from "@mashro3/shared/types";
import { gameStore, type GroupRecord } from "../store";

export class OrderState extends Schema {
  @type("string") id = "";
  @type("string") nameAr = "";
  @type("string") avatarEmoji = "🧑";
  @type("string") itemId = "";
  @type("string") itemLabelAr = "";
  @type("string") itemEmoji = "☕";
  @type("number") price = 45;
  @type("number") patience = 18;
  @type("number") maxPatience = 18;
  @type("boolean") isVip = false;
}

export class VoteEntryState extends Schema {
  @type("string") playerName = "";
  @type("string") role: RoleId = "manager";
  @type("string") choice = "";
}

export class ShopRoomState extends Schema {
  @type("string") groupId = "";
  @type("string") groupName = "";
  @type("string") inviteCode = "";
  @type("string") plotId = "";
  @type("string") shopName = "";
  @type("string") businessType: BusinessType = "cafe";
  @type("number") level = 1;
  @type("number") cash = 5000;
  @type("number") debt = 0;
  @type("number") reputation = 25;
  @type("number") hype = 15;
  @type("number") xp = 0;
  @type("number") chapter = 1;
  @type("number") stock = 40;
  @type("number") stockQuality = 78;
  @type("number") cleanliness = 82;
  @type("number") priceMultiplier = 1.0;
  @type("number") staffCount = 1;
  @type("boolean") cameraInstalled = false;

  @type("number") shiftNumber = 1;
  @type("boolean") shiftActive = false;
  @type("number") shiftTimeLeft = 75;
  @type("number") customersServed = 0;
  @type("number") customersLost = 0;
  @type("number") shiftRevenue = 0;
  @type("number") shiftCosts = 0;
  @type("number") rentPerDay = 200;

  @type("string") activeEventId = "";
  @type("boolean") eventResolved = true;
  @type("number") eventTimer = 0;

  @type("string") activeDisputeId = "";

  @type("string") voteId = "";
  @type("string") voteTitleAr = "";
  @type("string") voteActionType = "";
  @type("number") voteEndsAt = 0;
  @type({ map: VoteEntryState }) votes = new MapSchema<VoteEntryState>();

  @type({ map: OrderState }) orders = new MapSchema<OrderState>();
  @type(["string"]) logFeed = new ArraySchema<string>();
}

const CUSTOMER_NAMES = ["كريم", "سلمى", "محمود", "ندي", "يوسف", "مريم", "طارق", "رنا", "زياد", "هاجر"];
const CUSTOMER_EMOJIS = ["🧑", "👩", "🧔", "🧕", "👨‍🎓", "👩‍💻", "🧢"];

export class ShopRoom extends Room<ShopRoomState> {
  maxClients = 8;
  private spawnAccum = 0;
  private secondAccum = 0;
  private eventTriggeredThisShift = false;
  private disputeTriggeredThisShift = false;
  private hypeBeforeShift = 15;
  private repBeforeShift = 25;
  private shiftEvents: string[] = [];
  private trafficMult = 1.0;
  private orderSeq = 0;

  onCreate(options: { groupId?: string; plotId?: string }) {
    const state = new ShopRoomState();
    const group =
      (options.groupId && gameStore.getGroup(options.groupId)) ||
      gameStore.getGroupByInvite("MASH33") ||
      gameStore.createGroup("قهوة الصحاب");

    const plots = gameStore.getPlots();
    const ownedPlot =
      (options.plotId && plots[options.plotId]) ||
      Object.values(plots).find((p) => p.groupId === group.id) ||
      plots["p_006"];

    this.syncFromGroupAndPlot(state, group, ownedPlot);
    this.setState(state);

    this.onMessage("start_shift", (client) => {
      if (this.state.shiftActive) return;
      this.startShift(client);
    });

    this.onMessage("end_shift_early", () => {
      if (!this.state.shiftActive) return;
      this.finishShift();
    });

    this.onMessage("serve_order", (client, msg: { orderId: string; itemId: string }) => {
      if (!this.state.shiftActive) return;
      const order = this.state.orders.get(msg.orderId);
      if (!order) return;

      if (this.state.stock <= 0) {
        client.send("toast", { type: "error", text: "المخزون خلص! لاعب العمليات لازم يطلب بضاعة فورًا!" });
        return;
      }

      if (msg.itemId !== order.itemId) {
        order.patience = Math.max(1, order.patience - 4);
        client.send("toast", { type: "error", text: `أوردر غلط! الزبون عايز ${order.itemLabelAr}` });
        return;
      }

      this.state.stock -= 1;
      const tip = order.patience > order.maxPatience * 0.6 ? 8 : 0;
      const sale = calcOrderSale(order.price, this.state.priceMultiplier, tip);
      this.state.cash += sale;
      this.state.shiftRevenue += sale;
      this.state.customersServed += 1;
      this.state.cleanliness = clamp(this.state.cleanliness - 2, 10, 100);
      this.state.orders.delete(msg.orderId);

      this.pushLog(`💰 اتخدم ${order.nameAr} (${order.itemLabelAr}) +${sale} ج.م`);
      this.persistGroup();
    });

    this.onMessage("set_price", (_client, msg: { multiplier: number }) => {
      const m = Number(clamp(Number(msg.multiplier) || 1, 0.5, 2.0).toFixed(2));
      this.state.priceMultiplier = m;
      this.pushLog(`👔 المدير ظبط الأسعار على ×${m}`);
      this.persistGroup();
    });

    this.onMessage("clean_shop", () => {
      this.state.cleanliness = clamp(this.state.cleanliness + 20, 0, 100);
      this.pushLog("🧹 المحل اتنضف وبقى يلمع!");
      this.persistGroup();
    });

    this.onMessage("resolve_dispute", (_client, msg: { choiceIndex: number }) => {
      if (!this.state.activeDisputeId) return;
      const d = MANAGER_DISPUTES.find((x) => x.id === this.state.activeDisputeId);
      if (!d) return;
      const choice = d.choices[Math.max(0, Math.min(d.choices.length - 1, msg.choiceIndex || 0))];
      this.state.reputation = clamp(this.state.reputation + choice.rep, 0, 100);
      this.state.cash = Math.max(0, this.state.cash + choice.cash);
      this.state.cleanliness = clamp(this.state.cleanliness + choice.clean, 0, 100);
      this.state.activeDisputeId = "";
      this.pushLog(`👔 المدير حل الخناقة: ${choice.labelAr}`);
      this.persistGroup();
    });

    this.onMessage(
      "run_post",
      (client, msg: { platformId: string; contentId: string; hashtagId: string }) => {
        const p = MARKETING_POST_PARTS.platforms.find((x) => x.id === msg.platformId) ?? MARKETING_POST_PARTS.platforms[0];
        const c = MARKETING_POST_PARTS.contents.find((x) => x.id === msg.contentId) ?? MARKETING_POST_PARTS.contents[0];
        const h = MARKETING_POST_PARTS.hashtags.find((x) => x.id === msg.hashtagId) ?? MARKETING_POST_PARTS.hashtags[0];

        if (this.state.cash < p.cost) {
          client.send("toast", { type: "error", text: `محتاج ${p.cost} ج.م للحملة!` });
          return;
        }
        this.state.cash -= p.cost;
        this.state.shiftCosts += p.cost;
        const score = calcPostTrendScore(p.weight, c.weight, h.synergy, Math.floor(Math.random() * 14) - 4);
        const hypeGain = Math.round(score * 0.45);
        this.state.hype = clamp(this.state.hype + hypeGain, 0, 200);
        this.pushLog(`📣 بوست ${p.labelAr} جاب سكور ${score}/100 (+${hypeGain} هايب ⚡)`);
        client.send("post_result", { score, hypeGain });
        this.persistGroup();
      },
    );

    this.onMessage("dm_influencer", (client, msg: { style: "formal" | "funny" | "cash" }) => {
      if (msg.style === "cash") {
        if (this.state.cash < 250) {
          client.send("toast", { type: "error", text: "مفيش 250 ج.م لعرض المؤثرة!" });
          return;
        }
        this.state.cash -= 250;
        this.state.shiftCosts += 250;
        this.state.hype = clamp(this.state.hype + 35, 0, 200);
        this.pushLog("🎥 ملك المؤثرة وافقت على الإعلان المدفوع! (+35 هايب)");
        client.send("dm_result", { ok: true, replyAr: "ملك: تم يا جماعة، جاية أصور عندكم حالًا! 📸✨" });
      } else if (msg.style === "funny") {
        const success = Math.random() < 0.7;
        if (success) {
          this.state.hype = clamp(this.state.hype + 25, 0, 200);
          this.pushLog("😂 ملك ضحكت على الكومنت وعملت شير ببلاش! (+25 هايب)");
          client.send("dm_result", { ok: true, replyAr: "ملك: هههه دمكم خفيف أوي، هعملكم منشن! 🔥" });
        } else {
          this.pushLog("😅 ملك قرأت الرسالة ومردتش...");
          client.send("dm_result", { ok: false, replyAr: "ملك: Seen ✓✓ (حاول بستايل تاني)" });
        }
      } else {
        this.state.hype = clamp(this.state.hype + 12, 0, 200);
        this.pushLog("📩 ملك شكرتكم على الدعوة الرسمية (+12 هايب)");
        client.send("dm_result", { ok: true, replyAr: "ملك: شكرًا لذوقكم، هعدّي عليكم قريب ☕" });
      }
      this.persistGroup();
    });

    this.onMessage(
      "buy_stock",
      (client, msg: { supplierId: string; quantity: number; discountRatio?: number }) => {
        const supplier = SUPPLIERS.find((s) => s.id === msg.supplierId) ?? SUPPLIERS[0];
        const qty = Math.max(5, Math.min(60, Math.round(msg.quantity || 15)));
        const cost = calcSafePurchaseCost(supplier.unitPrice, qty, msg.discountRatio ?? 0);
        if (this.state.cash < cost) {
          client.send("toast", { type: "error", text: `الكاش مش كفاية! التكلفة ${cost} ج.م` });
          return;
        }
        this.state.cash -= cost;
        this.state.shiftCosts += cost;
        this.state.stock += qty;
        // Blend quality weighted by quantity
        this.state.stockQuality = Math.round((this.state.stockQuality + supplier.quality) / 2);
        this.pushLog(`📦 توريد +${qty} قطعة من ${supplier.nameAr} (-${cost} ج.م)`);
        this.persistGroup();
      },
    );

    this.onMessage("finance_action", (client, msg: { action: "camera" | "loan" | "repay" }) => {
      if (msg.action === "camera") {
        if (this.state.cameraInstalled) return;
        if (this.state.cash < 400) {
          client.send("toast", { type: "error", text: "الكاميرا بـ 400 ج.م!" });
          return;
        }
        this.state.cash -= 400;
        this.state.cameraInstalled = true;
        this.pushLog("📹 تم تركيب كاميرات مراقبة! وداعًا للسرقات.");
      } else if (msg.action === "loan") {
        if (this.state.debt >= 5000) {
          client.send("toast", { type: "error", text: "وصلت للحد الأقصى للقروض!" });
          return;
        }
        this.state.cash += 1500;
        this.state.debt += 1800; // 20% فايدة
        this.pushLog("🏦 أستاذ رأفت موّلكم بـ 1500 ج.م (السداد 1800 ج.م).");
      } else if (msg.action === "repay") {
        if (this.state.debt <= 0) return;
        const pay = Math.min(this.state.debt, Math.min(600, this.state.cash));
        if (pay <= 0) return;
        this.state.cash -= pay;
        this.state.debt -= pay;
        this.pushLog(`💸 سداد جزء من القرض: -${pay} ج.م`);
      }
      this.persistGroup();
    });

    this.onMessage("resolve_event", (_client) => {
      if (!this.state.activeEventId || this.state.eventResolved) return;
      const evt = CHAOS_EVENTS.find((e) => e.id === this.state.activeEventId);
      if (!evt) return;

      this.state.eventResolved = true;
      if (evt.id === "shoplifter" && this.state.cameraInstalled) {
        this.pushLog("📹 الكاميرا قفشت الحرامي أوتوماتيك!");
      } else {
        this.state.reputation = clamp(this.state.reputation + Math.max(1, evt.reputationDelta), 0, 100);
        this.state.cash = Math.max(0, this.state.cash + evt.cashDelta);
        this.pushLog(`✅ تم التعامل مع الحدث: ${evt.titleAr}`);
      }
      this.persistGroup();
    });

    this.onMessage(
      "start_vote",
      (client, msg: { titleAr: string; actionType: string; playerName: string; role: RoleId }) => {
        if (this.state.voteId) {
          client.send("toast", { type: "error", text: "في تصويت شغال دلوقتي!" });
          return;
        }
        this.state.voteId = `v_${Date.now()}`;
        this.state.voteTitleAr = String(msg.titleAr || "قرار مصيري").slice(0, 64);
        this.state.voteActionType = String(msg.actionType || "upgrade_shop");
        this.state.voteEndsAt = Date.now() + 15000;
        this.state.votes.clear();

        const v = new VoteEntryState();
        v.playerName = msg.playerName || "المدير";
        v.role = msg.role || "manager";
        v.choice = "yes";
        this.state.votes.set(client.sessionId, v);
        this.pushLog(`🗳️ بدأ تصويت (15 ثانية): ${this.state.voteTitleAr}`);
      },
    );

    this.onMessage("cast_vote", (client, msg: { choice: "yes" | "no"; playerName: string; role: RoleId }) => {
      if (!this.state.voteId) return;
      const v = new VoteEntryState();
      v.playerName = String(msg.playerName || "لاعب").slice(0, 20);
      v.role = msg.role || "ops";
      v.choice = msg.choice === "no" ? "no" : "yes";
      this.state.votes.set(client.sessionId, v);
    });

    this.setSimulationInterval((dt) => this.tick(dt), 250);
  }

  private syncFromGroupAndPlot(state: ShopRoomState, group: GroupRecord, plot?: ReturnType<typeof gameStore.getPlots>[string]) {
    state.groupId = group.id;
    state.groupName = group.name;
    state.inviteCode = group.inviteCode;
    state.cash = group.cash;
    state.debt = group.debt;
    state.reputation = group.reputation;
    state.hype = group.hype;
    state.xp = group.xp;
    state.chapter = group.chapter;
    state.stock = group.stock;
    state.stockQuality = group.stockQuality;
    state.cleanliness = group.cleanliness;
    state.priceMultiplier = group.priceMultiplier;
    state.staffCount = group.staffCount;
    state.cameraInstalled = group.cameraInstalled;
    state.shiftNumber = group.shiftsCompleted + 1;

    if (plot) {
      state.plotId = plot.id;
      state.shopName = plot.shopName || group.name;
      state.businessType = plot.businessType === "empty" ? "cafe" : plot.businessType;
      state.level = Math.max(1, plot.level);
      state.rentPerDay = plot.rentPerDay;
    }
  }

  private startShift(client: Client) {
    this.state.shiftActive = true;
    this.state.shiftTimeLeft = 60;
    this.state.customersServed = 0;
    this.state.customersLost = 0;
    this.state.shiftRevenue = 0;
    this.state.shiftCosts = 0;
    this.state.orders.clear();
    this.state.activeEventId = "";
    this.state.eventResolved = true;
    this.state.activeDisputeId = "";
    this.eventTriggeredThisShift = false;
    this.disputeTriggeredThisShift = false;
    this.hypeBeforeShift = this.state.hype;
    this.repBeforeShift = this.state.reputation;
    this.shiftEvents = [];
    this.trafficMult = 1.0;

    this.pushLog(`🚀 بدأ الشيفت رقم #${this.state.shiftNumber} في ${this.state.shopName}!`);
    this.spawnOrder();
    this.spawnOrder();
    client.send("toast", { type: "success", text: "الشيفت بدأ! استعدوا للزباين ☕" });
  }

  private spawnOrder() {
    if (this.state.orders.size >= 5) return;
    const bizId = (this.state.businessType === "empty" ? "cafe" : this.state.businessType) as Exclude<BusinessType, "empty">;
    const biz = BUSINESSES[bizId] ?? BUSINESSES.cafe;
    const item = biz.items[Math.floor(Math.random() * biz.items.length)];
    const conv = calcConversionRate(this.state.priceMultiplier, this.state.stockQuality, 0.1);
    if (Math.random() > conv + 0.25) return;

    this.orderSeq += 1;
    const id = `ord_${this.orderSeq}`;
    const o = new OrderState();
    o.id = id;
    o.nameAr = CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)];
    o.avatarEmoji = CUSTOMER_EMOJIS[Math.floor(Math.random() * CUSTOMER_EMOJIS.length)];
    o.itemId = item.id;
    o.itemLabelAr = item.labelAr;
    o.itemEmoji = item.emoji;
    o.price = item.basePrice;
    o.maxPatience = this.state.hype > 70 ? 15 : 20;
    o.patience = o.maxPatience;
    o.isVip = Math.random() < 0.15;
    this.state.orders.set(id, o);
  }

  private tick(dt: number) {
    // Handle active vote expiration
    if (this.state.voteId && Date.now() >= this.state.voteEndsAt) {
      this.finalizeVote();
    }

    if (!this.state.shiftActive) return;

    this.secondAccum += dt;
    this.spawnAccum += dt;

    // Customer spawning rate depends on Masharee District traffic formula!
    const district = gameStore.getDistrict();
    const plotDef = district.plots.find((p) => p.id === this.state.plotId);
    const allPlots = gameStore.getPlots();
    const neighborMod = plotDef
      ? calcNeighborModifier(
          this.state.businessType,
          plotDef.neighbors.map((nid) => ({
            businessType: allPlots[nid]?.businessType ?? "empty",
            reputation: allPlots[nid]?.reputation ?? 0,
          })),
          district.synergy,
        )
      : 1.0;

    const traffic = calcTraffic({
      baseTraffic: plotDef?.baseTraffic ?? 95,
      position: plotDef?.position ?? "mid",
      neighborModifier: neighborMod,
      reputation: this.state.reputation,
      hype: this.state.hype,
      eventMultiplier: this.trafficMult,
    });

    const spawnIntervalMs = clamp(Math.round(450000 / Math.max(40, traffic)), 1800, 6000);
    if (this.spawnAccum >= spawnIntervalMs) {
      this.spawnAccum = 0;
      this.spawnOrder();
    }

    if (this.secondAccum >= 1000) {
      this.secondAccum = 0;
      this.state.shiftTimeLeft = Math.max(0, this.state.shiftTimeLeft - 1);

      // Tick order patience
      const expired: string[] = [];
      this.state.orders.forEach((order, id) => {
        order.patience -= 1;
        if (order.patience <= 0) {
          expired.push(id);
        }
      });
      for (const id of expired) {
        this.state.orders.delete(id);
        this.state.customersLost += 1;
        this.pushLog("😠 زبون زهق ومشي من الطابور!");
      }

      // Trigger Chaos Event around 38s left
      if (!this.eventTriggeredThisShift && this.state.shiftTimeLeft <= 38) {
        this.eventTriggeredThisShift = true;
        this.triggerChaosEvent();
      }

      // Tick event timeout
      if (this.state.activeEventId && !this.state.eventResolved) {
        this.state.eventTimer -= 1;
        if (this.state.eventTimer <= 0) {
          const evt = CHAOS_EVENTS.find((e) => e.id === this.state.activeEventId);
          if (evt) {
            const penaltyCash =
              evt.id === "shoplifter" && this.state.cameraInstalled ? 0 : evt.failPenaltyCash;
            this.state.cash = Math.max(0, this.state.cash + penaltyCash);
            this.state.reputation = clamp(this.state.reputation + evt.failPenaltyRep, 0, 100);
            this.pushLog(`⚠️ محدش لحق الحدث (${evt.titleAr})!`);
          }
          this.state.eventResolved = true;
        }
      }

      // Trigger Manager dispute around 22s left
      if (!this.disputeTriggeredThisShift && this.state.shiftTimeLeft <= 22) {
        this.disputeTriggeredThisShift = true;
        const d = MANAGER_DISPUTES[Math.floor(Math.random() * MANAGER_DISPUTES.length)];
        this.state.activeDisputeId = d.id;
        this.pushLog(`⚡ خناقة موظفين: ${d.titleAr}`);
      }

      if (this.state.shiftTimeLeft <= 0) {
        this.finishShift();
      }
    }
  }

  private triggerChaosEvent() {
    const evt = CHAOS_EVENTS[Math.floor(Math.random() * CHAOS_EVENTS.length)];
    this.state.activeEventId = evt.id;
    this.state.eventResolved = !evt.requiresAction;
    this.state.eventTimer = 14;
    this.state.hype = clamp(this.state.hype + evt.hypeDelta, 0, 200);
    this.trafficMult = evt.trafficMultiplier;
    this.shiftEvents.push(evt.titleAr);
    this.pushLog(`⚠️ حدث مفاجئ: ${evt.titleAr}`);
  }

  private finalizeVote() {
    let yes = 0;
    let no = 0;
    let managerChoice: string | null = null;
    const breakdown: Array<{ playerName: string; choiceLabelAr: string }> = [];

    this.state.votes.forEach((v) => {
      if (v.choice === "yes") yes += 1;
      else no += 1;
      if (v.role === "manager") managerChoice = v.choice;
      breakdown.push({
        playerName: v.playerName,
        choiceLabelAr: v.choice === "yes" ? "موافق 👍" : "رافض 👎",
      });
    });

    const approved = yes > no || (yes === no && managerChoice !== "no");
    const winnerLabelAr = approved ? "تمت الموافقة ✅" : "تم الرفض ❌";

    if (approved) {
      if (this.state.voteActionType === "upgrade_shop" && this.state.cash >= 900) {
        this.state.cash -= 900;
        this.state.level += 1;
        this.state.reputation = clamp(this.state.reputation + 5, 0, 100);
        const plot = gameStore.getPlots()[this.state.plotId];
        if (plot) plot.level = this.state.level;
        this.pushLog(`🏗️ التصويت نجح! المحل اترقى لمستوى ${this.state.level}`);
      } else if (this.state.voteActionType === "marketing_blitz" && this.state.cash >= 350) {
        this.state.cash -= 350;
        this.state.hype = clamp(this.state.hype + 40, 0, 200);
        this.pushLog("📣 التصويت نجح! حملة تسويق كبيرة (+40 هايب)");
      } else if (this.state.voteActionType === "hire_staff" && this.state.cash >= 500) {
        this.state.cash -= 500;
        this.state.staffCount += 1;
        this.pushLog("👥 التصويت نجح! اتعيّن موظف جديد في المحل");
      }
    } else {
      this.pushLog("❌ التصويت اترفض! شوفتوا مين صوّت لأ...");
    }

    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.voteHistory.unshift({
        titleAr: this.state.voteTitleAr,
        winnerLabelAr,
        breakdown,
        timestamp: Date.now(),
      });
      group.voteHistory = group.voteHistory.slice(0, 8);
    }

    this.broadcast("vote_result", {
      titleAr: this.state.voteTitleAr,
      winnerLabelAr,
      breakdown,
    });

    this.state.voteId = "";
    this.state.voteTitleAr = "";
    this.state.votes.clear();
    this.persistGroup();
  }

  private finishShift() {
    this.state.shiftActive = false;
    this.state.orders.clear();

    const wagesCost = this.state.staffCount * 110;
    const rentCost = this.state.rentPerDay;
    const totalEndDeduction = wagesCost + rentCost;
    this.state.cash = Math.max(0, this.state.cash - totalEndDeduction);
    this.state.shiftCosts += totalEndDeduction;

    const repDelta = calcReputationDelta({
      customersServed: this.state.customersServed,
      customersLost: this.state.customersLost,
      qualityScore: this.state.stockQuality,
      cleanliness: this.state.cleanliness,
      priceMultiplier: this.state.priceMultiplier,
    });

    const hypeAfter = calcHypeAfterShift(this.state.hype);
    const repAfter = clamp(this.state.reputation + repDelta, 0, 100);
    const xpEarned = 25 + this.state.customersServed * 5;

    this.state.reputation = repAfter;
    this.state.hype = hypeAfter;
    this.state.xp += xpEarned;
    this.state.chapter = getChapterForXp(this.state.xp).level;

    const summary: ShiftSummary = {
      shiftNumber: this.state.shiftNumber,
      customersServed: this.state.customersServed,
      customersLost: this.state.customersLost,
      revenue: this.state.shiftRevenue,
      stockCost: Math.max(0, this.state.shiftCosts - totalEndDeduction),
      wagesCost,
      rentCost,
      eventDelta: 0,
      netProfit: this.state.shiftRevenue - this.state.shiftCosts,
      reputationBefore: this.repBeforeShift,
      reputationAfter: repAfter,
      hypeBefore: this.hypeBeforeShift,
      hypeAfter,
      xpEarned,
      chapterLevel: this.state.chapter,
      sabersNoteAr: SABER_QUOTES[Math.floor(Math.random() * SABER_QUOTES.length)],
      eventsTriggered: this.shiftEvents,
    };

    this.state.shiftNumber += 1;
    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.shiftsCompleted += 1;
    }
    this.persistGroup();

    this.broadcast("shift_summary", summary);
  }

  private persistGroup() {
    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.cash = this.state.cash;
      group.debt = this.state.debt;
      group.reputation = this.state.reputation;
      group.hype = this.state.hype;
      group.xp = this.state.xp;
      group.chapter = this.state.chapter;
      group.stock = this.state.stock;
      group.stockQuality = this.state.stockQuality;
      group.cleanliness = this.state.cleanliness;
      group.priceMultiplier = this.state.priceMultiplier;
      group.staffCount = this.state.staffCount;
      group.cameraInstalled = this.state.cameraInstalled;

      const plot = gameStore.getPlots()[this.state.plotId];
      if (plot) {
        plot.reputation = group.reputation;
        plot.hype = group.hype;
        plot.level = this.state.level;
      }
      gameStore.updateGroupProgress(group);
    }
  }

  private pushLog(msg: string) {
    this.state.logFeed.unshift(msg);
    while (this.state.logFeed.length > 12) {
      this.state.logFeed.pop();
    }
  }
}
