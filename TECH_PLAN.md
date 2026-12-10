# المشروع — خطة السوفتوير والعالم الافتراضي (نسخة الحي)

> كل حاجة في الملف ده **مجانية 100%** ومفتوحة المصدر. مفيش اشتراك، مفيش كلود.

---

## 0) تحديث الفكرة: من "محل" لـ "حي"

### العالم
**حي المشاريع (Masharee District)** — منطقة فيها 4 شوارع و32 قطعة أرض.
- أنت **بتستأجر** قطعة أرض (مش بتشتريها بالفلوس الحقيقية).
- تبني عليها محلك (كافيه / سوبر ماركت / بلايستيشن / أي حاجة).
- **الجيران لاعبين حقيقيين** — اللي قدامك، اللي جنبك، اللي على الناصية.
- كل محل ليه **واجهة** في الشارع، و**داخل** بتدخله وتعيش الشيفت.

### الشعارات (اختار واحد)

| # | الشعار | ليه حلو |
|---|---|---|
| 1 ⭐ | **"مشاريع؟ على القهوة ☕ — تعال افتح مشروعك مع صحابك عندنا"** | أقرب لجملتك، ودافية |
| 2 | **"القهوة علينا… والمشروع عليك 😄"** | قصيرة، كوميدية، قابلة للطباعة على تيشيرت |
| 3 | **"بلاش تحلم بمشروع… اجرِ محلك في شارعنا"** | بتحوّل الحلم لـ فعل |
| 4 | **"من عربية على الرصيف… لسلسلة في الشارع"** | بتحكي التقدم |
| 5 | **"افتح مشروعك… وشوف مين فيكم هيخربه الأول"** | الترافيك/الفيروسية |
| 6 | EN | **"Coffee's on us. The project is on you."** |

> **توصيتي:** رقم 1 للبراندنج، ورقم 5 للتسويق والإعلانات.

---

## 1) المبدأ المعماري — 4 طبقات

```
┌─────────────────────────────────────────────┐
│  المتصفح (Phaser 3 + TypeScript)            │
│  StreetScene · InteriorScene · UI (HTML)     │
└───────────────┬─────────────────────────────┘
                │ WebSocket (Colyseus)
┌───────────────▼─────────────────────────────┐
│  Room Server (Node.js + Colyseus)           │  ← الحكم في الاقتصاد
│  StreetRoom · ShopRoom · ShiftRoom           │
└───────────────┬─────────────────────────────┘
                │ SQL
┌───────────────▼─────────────────────────────┐
│  PostgreSQL (Supabase / Neon)                │  ← الحفظ الدائم
│  groups · players · plots · businesses ...   │
└───────────────┬─────────────────────────────┘
                │ cache / presence
┌───────────────▼─────────────────────────────┐
│  Redis (Upstash)  +  R2 (أصول اللعبة)        │
└─────────────────────────────────────────────┘
```

**ليه؟**
- **السيرفر هو اللي بيحسب الفلوس.** لو الكلاينت هو اللي بيحسب، أي حد يفتح DevTools ويغتني.
- **الـ Rooms بتنام** لما مفيش حد. توفير سيرفرات.
- **الدنيا بتتحفظ في Postgres** كل شيفت.

---

## 2) الـ Stack — كله مجاني ومفتوح المصدر

| الطبقة | الأداة | الترخيص | ليه |
|---|---|---|---|
| المحرك | **Phaser 3** | MIT | أخف محرك ويب 2D، مثالي للأيزومترك |
| اللغة | **TypeScript** | Apache-2.0 | لو غلطت، الـ AI بيصلح أسرع |
| البيلد | **Vite** | MIT | HMR فوري |
| السيرفر | **Colyseus** | MIT | مصمم للـ rooms، state sync تلقائي |
| DB | **PostgreSQL** على **Supabase** | مفتوح | 500MB مجانًا + Auth + Realtime |
| كاش | **Redis** على **Upstash** | مفتوح | 10k command/يوم مجانًا |
| أصول | **Cloudflare R2** | — | 10GB مجانًا، **بدون رسوم egress** |
| استضافة الكلاينت | **Cloudflare Pages** | — | مجاني غير محدود |
| استضافة السيرفر | **Fly.io / Render** | — | مجاني بحدود |
| خرائط | **Tiled** أو **LDtk** | مفتوح | أيزومترك جاهز |
| مونو ريبو | **pnpm + Turborepo** | مفتوح | تنظيم |
| فورمات | **Biome** | مفتوح | أسرع من ESLint+Prettier |
| تحليلات | **PostHog** (self-host أو free) | مفتوح | تتبع الـ retention |
| أخطاء | **Sentry** (free tier) | — | 5k error/شهر |

**البديل لو مش عايز Node:** **Nakama** (مفتوح، Apache-2.0) — فيه أصدقاء، Leaderboards، Chat، Storage جاهزين. أثقل شوية بس بيوفر عليك شغل كتير. **توصيتي: Colyseus** لأنك هتكتب economy بنفسك.

---

## 3) هيكل المشروع

```
mashro3/
├─ package.json                 # pnpm workspaces
├─ turbo.json
├─ tsconfig.base.json
├─ packages/
│  └─ shared/                   # الكود المشترك client+server
│     ├─ src/iso.ts             # رياضيات الأيزومترك
│     ├─ src/types.ts           # الأنواع
│     ├─ src/economy.ts         # معادلات الفلوس (مهم: في مكان واحد بس)
│     └─ src/world/district.json # خريطة الحي
├─ apps/
│  ├─ client/
│  │  ├─ index.html
│  │  ├─ vite.config.ts
│  │  ├─ public/assets/         # سبرايت شيتس
│  │  └─ src/
│  │     ├─ main.ts
│  │     ├─ net.ts              # Colyseus client
│  │     ├─ scenes/BootScene.ts
│  │     ├─ scenes/StreetScene.ts
│  │     ├─ scenes/InteriorScene.ts
│  │     └─ ui/panel.ts         # HTML overlay (أسرع من رسم UI في الكانفس)
│  └─ server/
│     ├─ src/index.ts
│     ├─ src/rooms/StreetRoom.ts
│     ├─ src/rooms/ShopRoom.ts
│     ├─ src/db.ts              # Postgres
│     └─ src/economy.ts         # نفس ملف shared
└─ supabase/schema.sql
```

---

## 4) العالم كبيانات — `district.json`

> **القاعدة:** العالم كله **داتا**، مش كود. تعدّل JSON = تعدّل اللعبة.

```json
{
  "id": "masharee_01",
  "name": "حي المشاريع",
  "tileSize": { "w": 64, "h": 32 },
  "grid": { "cols": 40, "rows": 40 },
  "plots": [
    {
      "id": "p_001",
      "x": 10, "y": 12, "w": 3, "h": 3,
      "zone": "plaza",
      "position": "corner",
      "baseTraffic": 120,
      "rentPerDay": 350,
      "tier": 1,
      "door": { "x": 11, "y": 15 }
    },
    {
      "id": "p_002",
      "x": 14, "y": 12, "w": 3, "h": 3,
      "zone": "main_street",
      "position": "mid",
      "baseTraffic": 90,
      "rentPerDay": 220,
      "tier": 1,
      "door": { "x": 15, "y": 15 }
    }
  ],
  "synergy": {
    "cafe|bookstore": 1.15,
    "cafe|cafe": 0.80,
    "cafe|bakery": 1.20,
    "supermarket|cafe": 1.10,
    "gaming|snacks": 1.25,
    "*|empty": 0.95
  }
}
```

### أنواع قطع الأرض
| النوع | معامل الزحمة | الإيجار |
|---|---|---|
| ناصية (corner) | **×1.30** | أغلى |
| نص الشارع (mid) | ×1.00 | متوسط |
| آخر الشارع (end) | ×0.85 | رخيص |
| داخل الحارة (alley) | ×0.70 | أرخص (بداية اللعبة) |

---

## 5) الكود 1 — رياضيات الأيزومترك

`packages/shared/src/iso.ts`

```ts
export const TILE_W = 64;
export const TILE_H = 32;

/** شبكة → شاشة */
export function isoToScreen(tx: number, ty: number) {
  return {
    x: (tx - ty) * (TILE_W / 2),
    y: (tx + ty) * (TILE_H / 2),
  };
}

/** شاشة → شبكة */
export function screenToIso(sx: number, sy: number) {
  const a = sx / (TILE_W / 2);
  const b = sy / (TILE_H / 2);
  return {
    x: Math.round((a + b) / 2),
    y: Math.round((b - a) / 2),
  };
}

/** ترتيب الرسم: اللي تحت يترسم فوق */
export const depthOf = (tx: number, ty: number) => tx + ty;
```

> الحاجة دي هي **قلب** أي لعبة أيزومترك. احفظها.

---

## 6) الكود 2 — الشارع في Phaser

`apps/client/src/scenes/StreetScene.ts`

```ts
import Phaser from "phaser";
import { isoToScreen, screenToIso, depthOf, TILE_W, TILE_H } from "@mashro3/shared/iso";

export class StreetScene extends Phaser.Scene {
  private grid = 40;
  private marker?: Phaser.GameObjects.Image;

  constructor() {
    super("street");
  }

  create() {
    this.cameras.main.setBackgroundColor("#F2E4CB");

    // أرضية الحي (مربعات أيزومترك)
    const g = this.add.graphics();
    for (let x = 0; x < this.grid; x++) {
      for (let y = 0; y < this.grid; y++) {
        const p = isoToScreen(x, y);
        g.fillStyle((x + y) % 2 ? "#EDDCC0" : "#F2E4CB", 1);
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
        g.lineTo(p.x, p.y + TILE_H);
        g.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
        g.closePath();
        g.fillPath();
      }
    }
    g.setDepth(-1000);

    // كاميرا
    const cam = this.cameras.main;
    cam.centerOn(0, 0);
    cam.setZoom(0.9);

    // سحب للتنقل
    let dragging = false;
    let sx = 0, sy = 0;
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      dragging = true; sx = p.x; sy = p.y;
    });
    this.input.on("pointerup", () => (dragging = false));
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!dragging) return;
      cam.scrollX -= (p.x - sx) / cam.zoom;
      cam.scrollY -= (p.y - sy) / cam.zoom;
      sx = p.x; sy = p.y;
    });

    // زوم
    this.input.on("wheel", (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      cam.zoom = Phaser.Math.Clamp(cam.zoom - dy * 0.001, 0.4, 2.5);
    });

    // اختيار قطعة أرض
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      const w = cam.getWorldPoint(p.x, p.y);
      const { x, y } = screenToIso(w.x, w.y);
      if (x < 0 || y < 0 || x >= this.grid || y >= this.grid) return;
      this.pickPlot(x, y);
    });
  }

  private pickPlot(tx: number, ty: number) {
    const p = isoToScreen(tx, ty);
    this.marker?.destroy();
    this.marker = this.add
      .rectangle(p.x, p.y + TILE_H / 2, TILE_W, TILE_H, 0xf07a5b, 0.45)
      .setDepth(depthOf(tx, ty) + 0.5);
    this.game.events.emit("plot:selected", { tx, ty });
  }
}
```

---

## 7) الكود 3 — سيرفر الغرفة (Colyseus)

`apps/server/src/rooms/StreetRoom.ts`

```ts
import { Room, Client } from "colyseus";
import { Schema, type, MapSchema } from "@colyseus/schema";

export class PlotState extends Schema {
  @type("string") ownerId = "";
  @type("string") groupId = "";
  @type("string") businessType = "empty"; // cafe | market | gaming | empty
  @type("number") level = 0;
  @type("number") rentPerDay = 0;
  @type("string") name = "";
  @type("number") reputation = 0;
  @type("number") hype = 0;
}

export class PlayerState extends Schema {
  @type("string") name = "";
  @type("string") outfit = "";
  @type("number") x = 0;
  @type("number") y = 0;
}

export class StreetState extends Schema {
  @type({ map: PlotState }) plots = new MapSchema<PlotState>();
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type("string") districtId = "masharee_01";
}

export class StreetRoom extends Room<StreetState> {
  maxClients = 40;

  onCreate(options: { districtId?: string }) {
    const state = new StreetState();
    if (options.districtId) state.districtId = options.districtId;
    this.setState(state);

    // (في الحقيقة: تحميل من Postgres)
    for (let i = 0; i < 32; i++) {
      const plot = new PlotState();
      plot.rentPerDay = 150 + i * 10;
      state.plots.set(`p_${i}`, plot);
    }

    this.onMessage("move", (client, msg: { x: number; y: number }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      // تحقق من الحدود والسقف
      p.x = Math.max(0, Math.min(39, Math.round(msg.x)));
      p.y = Math.max(0, Math.min(39, Math.round(msg.y)));
    });

    this.onMessage("rent", async (client, msg: { plotId: string; business: string }) => {
      const plot = this.state.plots.get(msg.plotId);
      if (!plot || plot.ownerId) return;

      const groupId = await this.getGroupId(client.sessionId);
      plot.ownerId = client.sessionId;
      plot.groupId = groupId;
      plot.businessType = msg.business;

      // TODO: خصم الإيجار + حفظ في Postgres
    });

    this.setSimulationInterval((dt) => this.tick(dt), 100);
  }

  private lastPay = 0;
  private tick(dt: number) {
    // يوم اللعبة = 6 دقايق حقيقية
    this.lastPay += dt;
    if (this.lastPay >= 6 * 60 * 1000) {
      this.lastPay = 0;
      this.collectRent();
    }
  }

  private collectRent() {
    this.state.plots.forEach((plot) => {
      if (!plot.groupId) return;
      // TODO: خصم plot.rentPerDay من خزنة المجموعة
    });
  }

  private async getGroupId(sessionId: string): Promise<string> {
    // TODO: من DB
    return "group_" + sessionId;
  }

  onJoin(client: Client) {
    const p = new PlayerState();
    p.name = client.sessionId.slice(0, 4);
    p.x = 20; p.y = 20;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
  }
}
```

`apps/server/src/index.ts`

```ts
import { Server } from "colyseus";
import { createServer } from "http";
import { StreetRoom } from "./rooms/StreetRoom";

const port = Number(process.env.PORT) || 2567;
const httpServer = createServer();

const gameServer = new Server({ server: httpServer });
gameServer.define("street", StreetRoom);
gameServer.listen(port).then(() => console.log(`listening on :${port}`));
```

---

## 8) الكود 4 — قاعدة البيانات

`supabase/schema.sql`

```sql
-- المجموعة (الأصحاب)
create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code char(6) unique not null,
  cash bigint not null default 5000,
  reputation int not null default 10,
  hype int not null default 0,
  created_at timestamptz default now()
);

-- اللاعبين
create table players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references groups(id) on delete cascade,
  name text not null,
  role text not null check (role in ('manager','marketing','ops','finance')),
  avatar jsonb default '{}',
  created_at timestamptz default now()
);

-- قطع الأرض
create table plots (
  id text primary key,
  district_id text not null,
  tx int not null, ty int not null,
  w int not null, h int not null,
  zone text not null,
  position text not null check (position in ('corner','mid','end','alley')),
  base_traffic int not null,
  rent_per_day int not null,
  owner_group uuid references groups(id) on delete set null,
  lease_ends_at timestamptz,
  business_type text default 'empty',
  level int default 0
);

-- الشيفتات (سجل كل يوم لعب)
create table shifts (
  id bigserial primary key,
  group_id uuid references groups(id) on delete cascade,
  plot_id text references plots(id),
  started_at timestamptz default now(),
  ended_at timestamptz,
  customers int default 0,
  revenue bigint default 0,
  costs bigint default 0,
  hype_before int default 0,
  hype_after int default 0,
  events jsonb default '[]'
);

create index on shifts (group_id, started_at desc);
create index on plots (district_id);
```

---

## 9) اقتصاد الحي — أهم جزء في التصميم

### معادلة الزحمة
```
traffic = plot.baseTraffic
        × positionBonus          (ناصية 1.30 / نص 1.00 / آخر 0.85 / حارة 0.70)
        × neighborModifier        (من مصفوفة التوافق)
        × reputationFactor        (0.5 + reputation/100)
        × hypeSpike               (1 + hype/100)
```

### معادلة الجيران
```
neighborModifier = √( s1 × s2 × s3 × s4 )   // متوسط هندسي للـ 4 الجيران
```
| الجار | التأثير |
|---|---|
| نفس النشاط (كافيه جنب كافيه) | **×0.80** — منافسة |
| مكمّل (كافيه جنب مكتبة) | **×1.15** |
| محل مشهور (سمعة 80+) | **×1.10** |
| محل مقفول/مهجور | **×0.90** |

> **النتيجة الجيمبلاي:** اللاعب بيقول "أنا هأجر الناصية دي عشان جنب الكافيه المشهور" → **استراتيجية عقارات حقيقية** في لعبة.

### الإيجار
```
rentPerDay = baseTraffic × 2 + (positionBonus - 1) × 400
```
- الإيجار بيتخصم كل **يوم لعبة** (6 دقايق حقيقية).
- كاش مش كفاية → 3 تحذيرات → **طرد** (وبتخسر المحل والديكور، مش الحساب).
- **مزاد أسبوعي** على الناصية: أعلى عرض ياخد 7 أيام.

### مين بياخد الفلوس؟
- الإيجار بيروح للمدينة → **جوايز أسبوعية لأشهر محل**.
- ده **اقتصاد مغلق**: الفلوس بتلف وترجع، مفيش تضخم.

---

## 10) إزاي تبني الجرافيكس — 3 مسارات

### المسار A — Kenney (ابدأ النهاردة، 0 جنيه)
**kenney.nl** — أصول CC0 (مجانية تمامًا، حتى للبيع).
- حزم: `Isometric Miniature`, `Isometric Blocks`, `UI Pack`, `RPG Urban Pack`.
- كفاية تعمل بيه **كل الـ MVP**.
- ⏱️ يوم واحد وانت شغال بجرافيكس مقبول.

### المسار B — AI محلي (الشكل النهائي)
```
Blender Blockout (مكعبات بس)
     ↓  render depth/canny
ComfyUI + SDXL + ControlNet (depth) + Isometric LoRA
     ↓  rembg (شيل الخلفية)
سبرايت PNG → Atlas → Phaser
```
**ليه كده؟** لأن الـ AI لوحده بيطلع **غير متسق** (كل صورة شكل). الحل: **البلوك أوت** من Blender بيحدد الشكل، والـ AI بيحط الخامة والستايل. النتيجة **ثابتة 100%**.

**إعدادات ComfyUI:**
| الإعداد | القيمة |
|---|---|
| Checkpoint | SDXL base 1.0 أو **Flux.1-schnell** |
| LoRA | "isometric game asset" (Civitai) |
| ControlNet | `controlnet-depth-sdxl` |
| Steps | 28 |
| CFG | 6.5 |
| Sampler | `dpmpp_2m` |
| الحجم | 1024×1024 ثم تصغير لـ 512 |
| Seed | **ثابت** لكل مبنى |

### المسار C — 3D حقيقي (بعد الإطلاق)
Blender + **KayKit / Quaternius / Poly Pizza** (CC0) → glTF → **Three.js** أو **Godot**.
ده ضعف الشغل. **متعملهوش في الـ MVP.**

### جدول الأدوات المجانية
| المهمة | الأداة | الترخيص |
|---|---|---|
| صور AI | **ComfyUI** / **Fooocus** | مفتوح |
| موديلات | SDXL / **FLUX.1-schnell** (Apache-2.0) | مفتوح |
| 3D | **Blender** | مفتوح |
| موديلات جاهزة | **Kenney · KayKit · Quaternius · Poly Pizza** | CC0 |
| أنيميشن | **Mixamo** (مجاني) + **Blender** | — |
| شيل خلفية | **rembg** | مفتوح |
| تعديل صور | **Krita** + **Photopea** | مفتوح/مجاني |
| Vector / لوجو | **Inkscape** | مفتوح |
| Pixel | **LibreSprite** · **Piskel** | مفتوح |
| خرايط | **Tiled** · **LDtk** | مفتوح |
| صوت | **Audacity** | مفتوح |
| موسيقى | **LMMS** · **Bosca Ceoil** | مفتوح |
| كلام/NPC | **Piper TTS** | مفتوح |

---

## 11) الأداء على المتصفح (مهم)

| المشكلة | الحل |
|---|---|
| لاج على موبايل | سبرايت أطلس + مفيش Graphics في الـ update loop |
| تحميل بطيء | Lazy load: الشارع الأول، الداخل عند الدخول |
| حجم الصور | WebP + atlas ≤ 2048×2048 |
| حسابات كتير | Colyseus patch rate **20Hz**، والحركة interpolation |
| رسم كتير | Culling: متعملش render للي برا الكاميرا |
| JS كبير | Code splitting، متحملش Phaser كله لو مش محتاج |

**الهدف:** أول تحميل < 3MB، 60fps على موبايل متوسط.

---

## 12) النشر المجاني

| الجزء | الخدمة | الحد المجاني |
|---|---|---|
| الكلاينت | **Cloudflare Pages** | غير محدود |
| السيرفر | **Fly.io** (2 VMs صغيرة) أو **Render** | كافي لـ 500 لاعب |
| DB | **Supabase** | 500MB |
| Redis | **Upstash** | 10k cmd/يوم |
| أصول | **Cloudflare R2** | 10GB + egress مجاني |
| CI/CD | **GitHub Actions** | 2000 دقيقة/شهر |

**التكلفة الكلية للإطلاق:** **$0** لحد ~1000 لاعب متزامن.

---

## 13) خطة التنفيذ — 8 أسابيع

> الافتراض: شخص واحد (أو 2) + AI. 4–6 ساعات/يوم.

| الأسبوع | الهدف | المخرج الملموس |
|---|---|---|
| **1** | الأساس | Monorepo + Phaser أيزومترك شغال + أصول Kenney |
| **2** | الشبكة | Colyseus + كود دعوة + تشوف صاحبك بيتحرك |
| **3** | الأرض | استئجار قطعة + حفظ في Postgres + إيجار يومي |
| **4** | المحل | الداخل + الشيفت + ميني-جيم الكاشير |
| **5** | الاقتصاد | هايب/سمعة + أحداث + شاشة نتائج |
| **6** | الحي | الجيران + ماتريكس التوافق + زيارة محل |
| **7** | التلميع | موبايل + تحليلات + مونيتايزيشن + صوت |
| **8** | بيتا | 20 مجموعة أصحاب + توازن + إصلاح |

### تفصيل الأسبوع 1 (يوم بيوم)
| اليوم | المهمة |
|---|---|
| 1 | `pnpm init` + workspaces + Vite + Phaser |
| 2 | `iso.ts` + شبكة أيزومترك على الشاشة |
| 3 | كاميرا: سحب + زوم + حدود |
| 4 | تحميل أصول Kenney + أول مبنى |
| 5 | `district.json` + تحويله لبلوتات على الشاشة |
| 6 | اختيار بلوت + Panel HTML |
| 7 | Deploy على Cloudflare Pages |

---

## 14) برومبتات جاهزة للـ AI عشان يكتب الكود

> استخدمها مع **OpenCode** (اللي انت فيه) أو **Cline** أو **Aider** + موديل مجاني.

### P1 — إعداد المشروع
```
You are a senior TypeScript game developer. Build a pnpm monorepo named
"mashro3" with: apps/client (Phaser 3 + Vite + TS), apps/server (Colyseus + TS),
packages/shared (iso math + types). Use strict TS. Client must render a 40x40
isometric tile grid with 64x32 tiles, pan by drag, zoom by wheel.
Output every file with its full path. No explanations.
```

### P2 — معادلات الأيزومترك
```
Write packages/shared/src/iso.ts with isoToScreen, screenToIso, depthOf for a
2:1 isometric grid (64x32). Include a function worldToTile that handles camera
offset and zoom. Add unit tests using node:test.
```

### P3 — غرفة Colyseus
```
Create a Colyseus 0.15 room "StreetRoom" with a Schema state containing a map of
32 plots (PlotState: ownerId, groupId, businessType, level, rentPerDay,
reputation, hype) and a map of players (PlayerState: name, x, y). Implement
onMessage "move" with server-side validation (0..39 clamp, max 1 tile per tick).
Implement a 100ms simulation tick. Use TypeScript strict mode.
```

### P4 — قاعدة البيانات
```
Write a PostgreSQL schema for a co-op business sim: groups (invite_code),
players (role enum), plots (rent, owner, lease), businesses, shifts
(revenue, costs, events jsonb). Add indexes for the most common queries and
row-level security policies so a player only sees their own group's finances.
```

### P5 — مراجعة/توازن
```
Here is my economy.ts. Find exploits: infinite money loops, negative prices,
integer overflow, race conditions in rent collection between two clients.
Suggest fixes with code.
```

### P6 — تحسين الأداء
```
My Phaser scene renders 1600 isometric tiles with Graphics. It drops to 30fps on
mobile. Refactor to use a pre-rendered texture or TileSprite chunking, add
culling by camera bounds, and keep 60fps. Show before/after.
```

---

## 15) قواعد الشغل مع AI مجانًا (عشان ميتعبكش)

1. **ملف واحد صغير في كل برومبت.** متقولوش "ابني اللعبة".
2. **دايمًا شغّل `tsc --noEmit`** بعد كل تعديل.
3. **خلّي الموديل يكتب الاختبار قبل الكود** في المنطق المالي.
4. **الاقتصاد في ملف واحد (`economy.ts`) ومستخدم في الكلاينت والسيرفر.** مفيش نسختين.
5. **كل قرار اقتصادي على السيرفر.** متثقش في الكلاينت أبدًا.
6. **احفظ نسخة git كل ساعة.** الـ AI بيبوّظ أحيانًا.
7. **لو الموديل لف في دايرة:** ابدأ شات جديد بنفس الملف + وصف المشكلة.

---

## 16) أول 3 حاجات تعملها دلوقتي (بعد ما تقرا)

```bash
mkdir mashro3 && cd mashro3
pnpm init
git init
```

1. حمّل **Kenney Isometric Miniature** — ابدأ بجرافيكس حقيقي في ساعة.
2. اعمل `iso.ts` والملف اللي فوق — لازم تشوف الشبكة على الشاشة **النهاردة**.
3. اعمل `district.json` فيه 8 بلوتات بس — دي أول نسخة من الحي.
