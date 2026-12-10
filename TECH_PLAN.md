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
│  المتصفح (Three.js + TypeScript)             │
│  World3D · StreetBuilder · Supermarket + UI  │
│  (panel.ts HTML overlay + HudLayer canvas)   │
└───────────────┬─────────────────────────────┘
                │ WebSocket (Colyseus)
┌───────────────▼─────────────────────────────┐
│  Room Server (Node.js + Colyseus)           │  ← الحكم في الاقتصاد
│  StreetRoom · ShopRoom                       │
└───────────────┬─────────────────────────────┘
                │ SQL / Json store
┌───────────────▼─────────────────────────────┐
│  PostgreSQL (Supabase / Neon)                │  ← الحفظ الدائم
│  groups · players · plots · businesses ...   │
│  (النسخة الحالية: apps/data + GameStore)     │
└───────────────┬─────────────────────────────┘
                │ cache / presence
┌───────────────▼─────────────────────────────┐
│  Redis (Upstash)  +  R2 (أصول اللعبة)        │
│  (النسخة الحالية: أصول CC0 محلية Kenney)     │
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
| المحرك | **Three.js** (r172) — **3D منظور أول/ثالث** | MIT | أشبه بـ Supermarket Simulator في الإحساس، مجاني ومفتوح |
| اللغة | **TypeScript** | Apache-2.0 | لو غلطت، الـ AI بيصلح أسرع |
| البيلد | **Vite** | MIT | HMR فوري |
| السيرفر | **Colyseus** | MIT | مصمم للـ rooms، state sync تلقائي |
| DB | **PostgreSQL** على **Supabase** | مفتوح | 500MB مجانًا + Auth + Realtime |
| كاش | **Redis** على **Upstash** | مفتوح | 10k command/يوم مجانًا |
| أصول | **Cloudflare R2** | — | 10GB مجانًا، **بدون رسوم egress** |
| استضافة الكلاينت | **Cloudflare Pages** | — | مجاني غير محدود |
| استضافة السيرفر | **Fly.io / Render** | — | مجاني بحدود |
| مونو ريبو | **pnpm + Turborepo** | مفتوح | تنظيم |
| أصول 3D | **Kenney CC0** (mini-shop, mini-characters, city-kit, car-kit, nature-kit) | CC0 | كل حاجة مجانية، تقدر تبيع |
| فورمات | **Biome** | مفتوح | أسرع من ESLint+Prettier |
| تحليلات | **PostHog** (self-host أو free) | مفتوح | تتبع الـ retention |
| أخطاء | **Sentry** (free tier) | — | 5k error/شهر |

**البديل لو مش عايز Node:** **Nakama** (مفتوح، Apache-2.0) — فيه أصدقاء، Leaderboards، Chat، Storage جاهزين. أثقل شوية بس بيوفر عليك شغل كتير. **توصيتي: Colyseus** لأنك هتكتب economy بنفسك.

---

## 3) هيكل المشروع

```
mashro3/
├─ package.json                 # pnpm workspaces
├─ tsconfig.base.json
├─ packages/
│  └─ shared/                   # الكود المشترك client+server
│     ├─ src/types.ts           # الأنواع (PlotSnapshot, RoleId, CustomerOrder...)
│     ├─ src/economy.ts         # معادلات الفلوس (مهم: في مكان واحد بس)
│     ├─ src/roles.ts           # الأدوار: مدير/تسويق/عمليات/مالية + أدوات كل دور
│     ├─ src/content.ts         # المحتوى: الموردين، الأحداث، التسويق، الفصول
│     └─ src/world/district.json # خريطة الحي + قطع الأرض (16 قطعة داتا، 8 مبنية بالـ 3D)
├─ apps/
│  ├─ client/
│  │  ├─ index.html
│  │  ├─ vite.config.ts
│  │  ├─ public/assets/         # أصول Kenney CC0 + GLB + لوجو
│  │  └─ src/
│  │     ├─ main.ts             # الربط: شبكة + 3D + واجهة
│  │     ├─ net.ts              # Colyseus client
│  │     ├─ audio/sfx.ts        # مؤثرات صوتية
│  │     ├─ engine/
│  │     │  ├─ World3D.ts       # الكاميرا + الحركة + الاصطدام + التفاعل + الأنيميشن
│  │     │  ├─ StreetBuilder.ts # الشارع + المباني + قطع الأرض + لافتات + خريطة
│  │     │  ├─ SupermarketBuilder.ts # السوبر ماركت + رفوف + كاشير + زباين + أحداث
│  │     │  ├─ modelLoader.ts   # تحميل GLB + كاش + SkeletonUtils + AnimationMixer
│  │     │  └─ textures.ts      # تكستشر Canvas + لافتات عربية + Sprite
│  │     ├─ ui/
│  │     │  ├─ panel.ts         # HTML overlay: لوبي + لوحات الأدوار + مساعدة + مودالات
│  │     │  └─ HudLayer.ts      # HUD: ميني ماب + خريطة كبيرة + كيكاب + نصائح
│  │     └─ styles/theme.css    # الثيم العام + HUD + خريطة + مودالات
│  └─ server/
│     ├─ src/index.ts
│     ├─ src/rooms/StreetRoom.ts # الشارع + اللاعبين + الأراضي + الإيجار
│     ├─ src/rooms/ShopRoom.ts   # الشيفتات + المخزون + الأحداث + التصويت + التوزيعات
│     ├─ src/store.ts           # حفظ الحالة (JSON) + تحميل/حفظ
│     └─ src/*.test.ts
└─ supabase/schema.sql           # (مستقبلًا: Postgres بدل JSON store)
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

## 5) نظام الإحداثيات والكاميرا (3D)

**مش أيزومترك.** اللعبة **Three.js 3D** بمنظور أول/ثالث شخص، مش سكرين 2D.

### الأرض والعالم
- وحدة المسافة: **متر**. الشخصية طولها **1.72m**، خطوة سرعتها ~4.4m/s داخل المحل و~6.4m/s بالشارع، وجري `Shift` ×1.55.
- اللاعب يتحرك بـ `WASD` / الأسهم؛ الاتجاهات بتُحسب بالـ `yaw` الكاميرا:
  ```ts
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right   = new THREE.Vector3( Math.cos(yaw), 0, -Math.sin(yaw));
  ```
- **الشارع**: `x` ±34، `z` -20..22؛ طريق عند `z≈2`، أرصفة عند `z≈-4.8` و`z≈6`؛ المحل الرئيسي عند `(0, z≈-12.2)`؛ باب الدخول `z≈-6.2`، `|x| < 2`.
- **المحل**: أرضية `14.2 × 11.8m` مركزها `z=-12.2`؛ باب أمامي `z≈-6.2`، `|x| < 2`؛ الخروج تلقائي عند `z > -5.3`.
- **الدخول من الشارع**: `E` عند الباب + الزر، أو امشي للباب. الدخول لقطعة مؤجَرة عبر `E` / الكليك.

### الكاميرا
- **منظور ثالث (Third-person)** افتراضي: over-the-shoulder smoothing (`lerp`, `k = 1 - e^(-dt·16)`)، الشخصية **ظاهرة** دايمًا وعليها **«أنت»** فوق راسها و**حلقة بلون الدور** تحتها.
- **منظور أول (FPS)** بـ `V`؛ `pointer-lock` أو سحب بالماوس أو الأسهم للنظر؛ عجلة الماوس زوم؛ `Esc` لخروج Pointer Lock.
- `pitch` مقيد `[-0.85, 0.28]`؛ `pitch`/`yaw` الكاميرا منفصلين عن `playerFacingYaw` (اتجاه الشخصية يلحق اتجاه الحركة).
- الكاميرا في الشارع `streetCamDist 3.2..12`؛ داخل المحل `shopCamDist 2.6..6.0`؛ داخل المحل الكاميرا مقيدة داخل الحدود.

### الشخصيات (Animated GLB)
- Kenney **mini-characters** (CC0): `male-a/b`, `female-a/b`, `worker`. نموذج اللاعب بيتختار بالدور.
- الارتفاع يُطبّع `fitToHeight(1.72)`: feet `y=0`, مركز `x/z=0`. **كل شخصية تأخذ Skeleton منفصل** (`SkeletonUtils.clone`, مش `.clone()`).
- أنيميشن حقيقي من `AnimationMixer`: **idle / walk / sprint** بتُختار من سرعة الحركة؛ `pick-up`, `holding-right`, ... متاحة. **كل شخصية تحمل Mixer خاص بيها.**
- **الشخصيات المسماة**: «أنت» للاعب، **اسم اللاعب** للاعبين التانيين، «جار» للمشاة، «زبون»/«VIP زبون» للزباين.
- زباين السوبر ماركت ومشاة الشارع ولاعبين الشبكة كلهم **Animated rigs** (`CharacterRig`).

### الاصطدام (Collision)
- داخل المحل: `shopObstacles` (رفوف، كاشير، تجهيزات) + `resolveShopCollisions` (axis-separation) + حدود الحائط + باب خروج `|x| < 2.1`.
- شارع المحلات: الحوائط الأمامية `x ±7.3`, `z -5.8..-18.5`, دخول `|x| < 2.0`. (ملاحظة: الاصطدام مع مباني الجيران بره المحل الرئيسي لسه مش مضاف — متاح للتطوير.)

### التفاعل (Interaction)
- `E` أو كليك: أقرب عنصر `interactables` بحد 2.9m أو Raycast بحد 8m؛ `F` إتمام الكاشير (داخل المحل).
- `actions`: `select_plot`, `enter_shop`, `pickup_box`, `interact_shelf`, `scan_item`, `finish_checkout`, `clean_spill`, `fix_power`.
- تلميح دائم أسفل الشاشة `[E] ...` + hover `Raycast` + **كيكاب + خريطة + مساعدة F1**.

### الخريطة
- **ميني ماب** أعلى يسار + **خريطة كبيرة** (`Tab`): شارع، أرصفة، محلك، **قطع فاضية للإيجار**، **محلات جيران** (لاعب/منافس)، **أنت** + زمايلك + NPCs + اتجاهك.
- **3D markers** في الشارع: «للإيجار» + أسعار، «محلك — ادخل»، «منافسك»، «زور» + لافتات المحلات.
- **الحدود**: المحل vs الشارع موضحين في الماب والعالم؛ **المدخل** محدد بباب + marker؛ المدخل لمحلك/القطعة محدد.

---

## 6) الكود 2 — الشارع والمحل في Three.js

`apps/client/src/engine/World3D.ts`

```ts
import * as THREE from "three";

export class World3D {
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;

  // الحركة المستقرة + الكاميرا
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = -0.22;
  private playerPos = new THREE.Vector3(0, 0.04, -4);
  private playerFacingYaw = Math.PI;
  private mode: "street" | "shop" = "street";
  private cameraMode: "first" | "third" = "third";
  private streetCamDist = 6.2;
  private shopCamDist = 4.1;
  // ... renderer + lights + builders ...

  setMode(mode: "street" | "shop") { /* reset pos + camera */ }

  updateMovement(dt: number, _elapsed: number) {
    const baseSpeed = this.mode === "shop" ? 4.4 : 6.4;
    const isRunning = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const speed = isRunning ? baseSpeed * 1.55 : baseSpeed;

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right   = new THREE.Vector3( Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const move = new THREE.Vector3();

    if (this.keys.has("KeyW") || this.keys.has("ArrowUp"))    move.add(forward);
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown"))  move.sub(forward);
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) move.add(right);
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft"))  move.sub(right);

    const isMoving = move.lengthSq() > 0;
    if (isMoving) {
      move.normalize().multiplyScalar(speed * dt);
      this.playerPos.add(move);

      // Rotate character smoothly toward movement direction
      const targetAngle = Math.atan2(move.x, move.z);
      let diff = targetAngle - this.playerFacingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacingYaw += diff * Math.min(1, dt * 12);
      // + bounds + collisions + door logic ...
    }

    // Player + real animation
    // playerGroup.position.copy(this.playerPos);
    // playerModelHolder.rotation.y = this.playerFacingYaw;
    // playerRig.playLocomotion(isMoving ? speed : 0, baseSpeed * 1.4);
  }

  // كاميرا third-person ناعمة
  updateCameraTransform(dt = 0, immediate = false) {
    const dist = this.mode === "street" ? this.streetCamDist : this.shopCamDist;
    const shoulder = this.mode === "shop" ? 0.32 : 0.18;
    const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);

    const cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const desired = target.clone().addScaledVector(dir, dist).addScaledVector(right, shoulder);
    desired.y = Math.max(0.6, desired.y);
    // smoothing... this.camera.position.lerp(desired, immediate ? 1 : 1 - Math.exp(-dt * 16));
    // this.camera.lookAt(target.clone().addScaledVector(right, shoulder * 0.3));
  }
}
```

**مبني بالكامل من موديلات Kenney CC0 + نسيج Canvas.** `StreetBuilder` يبني الحي وقطع الأرض واللافتات،
و`SupermarketBuilder` يبني داخل المحل + طابور الزباين + بلوك الكاشير + أحداث + توزيعات،
و`modelLoader` يحمّل GLB + يطبّع الارتفاع + **يستنسخ الهياكل العظمية صح** + يشغّل الأنيميشن.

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
- حزم مستخدمة: `Mini Shop`, `Mini Characters`, `City Kit (Commercial + Roads)`, `Car Kit`, `Nature Kit`, `UI Pack`.
- **كل الـ MVP مبني بيها** + نسيج Canvas + لافتات عربية.
- ⏱️ يوم واحد وانت شغال بجرافيكس مقبول.

### المسار B — AI محلي (الشكل النهائي)
```
Blender Blockout (مكعبات بس)
     ↓  render depth/canny
ComfyUI + SDXL + ControlNet (depth)
     ↓  rembg (شيل الخلفية)
سبرايت / Texture / GLB → Three.js
```
**ليه كده؟** لأن الـ AI لوحده بيطلع **غير متسق** (كل صورة شكل). الحل: **البلوك أوت** من Blender بيحدد الشكل، والـ AI بيحط الخامة والستايل. النتيجة **ثابتة 100%**.

**إعدادات ComfyUI:**
| الإعداد | القيمة |
|---|---|
| Checkpoint | SDXL base 1.0 أو **Flux.1-schnell** |
| ControlNet | `controlnet-depth-sdxl` |
| Steps | 28 |
| CFG | 6.5 |
| Sampler | `dpmpp_2m` |
| الحجم | 1024×1024 ثم تصغير لـ 512 |
| Seed | **ثابت** لكل مبنى |

### المسار C — 3D حقيقي (اللي مستخدمينه دلوقتي!) ✅
**Three.js + Kenney / KayKit / Quaternius / Poly Pizza** (CC0) → GLB/glTF. **اللعبة دي 3D.**
(لو عايز تنقلها لمحرك لعبة أقوى بعدين: **Godot** أو **PlayCanvas**.)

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
| رسم كتير | Frustum culling + shadow maps صغيرة + merged geometry + meshopt |
| JS كبير | Code splitting، tree-shaking، lazy-load المحل + الشخصيات |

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
| **1** | الأساس | Monorepo + Three.js شارع+محل شغال + أصول Kenney + شخصيات animated |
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
| 1 | `pnpm init` + workspaces + Vite + Three.js + Scene + Camera + Lights |
| 2 | `StreetBuilder` + أول مبنى + أصول Kenney + Scale/Center |
| 3 | الحركة WASD + `Shift` + الكاميرا smoothing + collision |
| 4 | `district.json` + قطع أرض + Panel HTML |
| 5 | التفاعل E + labels + minimap + help |

---

## 14) برومبتات جاهزة للـ AI عشان يكتب الكود

> استخدمها مع **OpenCode** (اللي انت فيه) أو **Cline** أو **Aider** + موديل مجاني.

### P1 — إعداد المشروع
```
You are a senior TypeScript game developer. Build a pnpm monorepo named
"mashro3" with: apps/client (Three.js + Vite + TS), apps/server (Colyseus + TS),
packages/shared (types + economy + world data). Use strict TS. Client renders a
3D district with WASD movement, smooth third-person camera, basic collisions,
Kenney CC0 GLB assets, Arabic HTML UI overlay.
Output every file with its full path. No explanations.
```

### P2 — الكاميرا والحركة
```
In a Three.js scene, implement WASD + arrow movement relative to camera yaw,
Shift sprint, smooth third-person over-the-shoulder camera with lerp, first-person
toggle, pointer-lock + drag mouse look, pitch clamping, and simple AABB collision
against obstacle rectangles. Add a named animated character (idle/walk/sprint
from GLB AnimationMixer) that faces movement direction.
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
My Three.js scene renders hundreds of meshes + skinned characters and drops to
30fps on mobile. Find what's rendered per frame, reduce draw calls (merge static
geometry, reuse materials, shrink shadow maps, disable frustum-culled-off
meshes, cap pixel ratio), batch updates, cache model clones, and keep 60fps.
Show before/after renderer.info stats.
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

1. حمّل **Kenney Mini Shop** + **Mini Characters** + **City Kit** — ابدأ بجرافيكس حقيقي في ساعة.
2. ابدأ `World3D` + `StreetBuilder` + scene + camera + lights — لازم تشوف الشارع على الشاشة **النهاردة**.
3. اعمل `district.json` فيه 8 بلوتات بس — دي أول نسخة من الحي.

---

## 17) مراجعة التغييرات (Change Review) — جلسة المراجعة والإصلاحات

> الملفات المعدّلة والمضافة في الجلسة دي، ولماذا. كل تعديل تم التحقق منه بـ `pnpm typecheck` + `pnpm test` + تشغيل اللعبة.

### إصلاحات حرجة
1. **`apps/client/src/engine/modelLoader.ts` (إعادة كتابة)**
   - **الشخصيات كانت غير ظاهرة!** السبب: `scene.clone(true)` **ما يستنسخش الـ Skeleton** في الـ `SkinnedMesh`. الحل: `SkeletonUtils.clone()`.
   - **نموذج الشخصية كان غارقاً في الأرض / حجمه غلط.** الحل: `fitToHeight()` يطبّع: feet `y=0`, مركز `x/z=0`, الارتفاع `1.72m`، تعويض `box.min` بعد التصحيح.
   - **حركة مشي غير حقيقية (نطة رأس + roll).** الحل: `CharacterRig` + `AnimationMixer` حقيقي يشغّل `idle/walk/sprint`، `playLocomotion(speed)`. `walkPhase` اليدوي أُزيل.
   - `spawnInto()` بقي للأصول الثابتة؛ `spawnCharacter()` للشخصيات animated. نماذج مخزنة cached. `MeshoptDecoder`.
   - سابقًا كان `loaded.scale.setScalar(1.5)` / `scale:1.5` / `scale:1.45` / `fitHeight:1.5` — الكل اتشال واستُبدل بـ `fitHeight:1.72` / `height:1.72`.
2. **`apps/client/src/engine/World3D.ts`**
   - **ميني ماب + خريطة كبيرة**: `HudState` streaming من render loop + `getHudState()`, `getMapRects()`. **«أنت» billboard** فوق شخصية اللاعب + **حلقة بلون الدور** + **smooth ring**. **اسم فوق كل لاعب شبكة** + **شخصيات NPC مسماة**.
   - **الشخصيات البعيدة**: أصبحت `CharacterRig` animated + تحرك + اتجاه + name tag + `playLocomotion`. أنيميشن idle/walk/sprint للشخصية + customers + walkers + remotes.
   - **تحكم واضح**: **Shift sprint** (كان معروضاً ولم يكن موجوداً!)، speed scaling، `isMoving`, `isRunning`. `forward/right` بالـ `yaw`. `playerFacingYaw`.
   - **الكاميرا**: third-person smooth `lerp`, `k = 1 - e^(-dt*16)`, pitch clamp `[-0.85,0.28]`, shoulder, `lookAt`. `camInitialized`, `immediate` reset on `setMode/focusCheckout/focusShelves`. `streetCamDist 3.2..12`, `shopCamDist 2.6..6`. `updateCameraTransform(dt)` يتغذى من render loop. `fov`, `pitch`, `yaw`. Pointer lock + drag + wheel + `mousemove` no longer hard `updateCameraTransform` per event (render loop handles it).
   - **الحركة الحقيقية**: `playerModelHolder` bob/roll المزيف أُزيل؛ الـ mixer يتحرك. **Spawn** `z=-4`, `playerFacingYaw=π`, `yaw=0`, `pitch=-0.22`. Shop spawn. `setHoldingBox`.
   - **Scene traversal**: `scene.traverse(o => rig.update(dt))`.
3. **`apps/client/src/engine/StreetBuilder.ts`**
   - `makeLabelSprite` **markers 3D عربية**: «للإيجار — اضغط», «محلك — ادخل», «منافسك», «زور»; **«🏠 محلك — ادخل»** + entrance marker محدّد؛ لوحات + شوارع + نور المحلات المفتوحة. **السيارات** تتحرك على الطريق + `city-kit` + `car-kit`.
   - **محلات الجيران** `syncPlots` + فاضي/مؤجر/منافس + names + rent signs + `myGroupId`. قطع فاضية للإيجار + حدود.
   - **`getMapRects()`**: مستطيلات المحل الرئيسي + القطع للخريطة. **علامة المدخل**.
   - **Street collision TODO**: التحقق من اصطدام مباني الجيران متاح للتطوير (الآن المحل الرئيسي فقط).
4. **`apps/client/src/engine/SupermarketBuilder.ts`**
   - شخصيات customers `CharacterRig` + name tag + `VIP زبون` + animation + اتجاه. سيناريو **customer queue + checkout** + `syncCounterBelt` + scan. 
   - Shelves/fridge/spills/power outage/chaos events + delivery boxes + camera + register screen تبقى.
   - **fallback Fallback** للشخصيات: `models.spawnCharacter` returns null → tag still. (و fallback capsule في اللاعب.)
5. **`apps/client/src/ui/panel.ts`**
   - **مساعدة F1 + زر «❔ مساعدة»** `renderHelpModal`: الحركة، Shift، الكاميرا، E/F، H، Tab، F1، الأشخاصيات، المحل، الخريطة، **من يكتب «أنت» والأسماء والألوان**. `Esc` close. 
   - الشعار + فحوى الدعوة + الأدوار + الكو-أوب سليم. `renderShopPanel` + `renderStreetPanel`. **الشاشة القديمة `.controls-hint` شيل** لصالح **كيكاب + hover + help**.
6. **`apps/client/src/ui/HudLayer.ts` (جديد)**
   - `HudLayer`: **Minimap** + **Big map** (`Tab`) + legend + keycap bar + crosshair + player arrow + others + NPCs + shop + rent + rival + owned + map rects + bounds. `paint()`, `roundRect`. `C` colors.
   - **Mini place** text. FPS crosshair `body.fps-mode`.
7. **`apps/client/src/styles/theme.css`**
   - `#hud3d`, `#mini-wrap`, `.keycap-row`, `.kc`, `.bigmap`, `.bigmap-card`, `.bigmap-legend`, `.xhair`, `.help-*`, `.hover-prompt` tuning. `.controls-hint`. RTL + Cairo/Tajawal.
8. **`apps/client/src/main.ts`**
   - ربط `HudLayer` + `hud.setPlots(...)` + `hud.setVisible(joined)` + `onHud`. `cachedPlots`. `window.__world` dev hook.
9. **`apps/client/src/engine/textures.ts`**
   - `makeLabelSprite(text, bg, fg, width)` — Sprite always-face-camera Arabic label + rounded rect + border.
10. **`apps/client/src/engine/StreetBuilder.ts` / `World3D.ts` NPC placement** — تحويل walkers + shop + remote NPCs للموديلات animated الصحيحة + `fitHeight`.

### التحقق (Verification)
- `pnpm typecheck`: shared + client + server **Done**.
- `pnpm test`: shared (12) + server (2) + client tsc **pass**.
- Browser checks: اللوبي + الدخول + shop + street + HMR. **تأكيد الشخصية مرسومة** عن طريق `renderer.info.render.calls` + **pixel readback** (رأس/شعر/هدوم/سراويل) + **عظام `leg-left` تتحرك** + idle→walk. **Minimap/Bigmap** + keycaps + help. **Screen projections** `screenHead/screenFeet/screenLabel`.
- Console errors: **none**.
- تعذر عرض السكرين شوت للعين البشرية في هذه البيئة؛ التحقق اتم بإحداثيات ورسومات + DOM + pixel checks.

### مصادر مفتوحة
- **Three.js** (MIT), **Kenney** CC0 packs, **Colyseus** (MIT), **Vite** (MIT), **TypeScript** (Apache-2.0).
- مرجع الفكرة/الأسلوب: **Supermarket Simulator** + open-source co-op sims (مراجع في `OPEN_SOURCE_REFS.md`, `FREE_AI_STACK.md`) — مش كود مسروق.
