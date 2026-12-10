# مشاريع مفتوحة المصدر — اقرأ الكود، متخترعش العجلة

> القاعدة: **متنسخش كود، اقرأ الفكرة.** وأهم حاجة: **اقرا الترخيص قبل أي سطر.**

---

## ⚠️ 0) الترخيص — اقرا ده الأول (مهم قانونيًا)

| الترخيص | تقدر تاخد كود في لعبة تجارية مقفولة؟ | ملاحظات |
|---|---|---|
| **MIT / Apache-2.0 / BSD** | ✅ آه | بس لازم تحتفظ بنص الترخيص |
| **CC0** | ✅ آه | أصول مجانية تمامًا (Kenney) |
| **CC-BY** | ✅ آه | لازم تنسب للمؤلف |
| **GPL / AGPL** | ⚠️ خطر | لو خدت كود، ممكن **يُلزمك** تفتح سورس لعبتك |
| **Non-Commercial** | ❌ لا | للتعلم فقط |

**الخلاصة العملية:**
- **الكود:** خد من **MIT/Apache** بس (Phaser, Colyseus, Nakama).
- **الأصول:** خد من **CC0/CC-BY** بس (Kenney, KayKit, Quaternius).
- **GPL (CorsixTH, OpenRCT2, OpenTTD, Arcturus, rAthena):** اقرأهم للتعلم، **متنقلش كود**.
- **Habbo emulators:** خد **المعمارية** بس. **الأصول والـ client محمية حقوق** — سيبك منها تمامًا.

---

## 1) أقرب مشروع ليك معماريًا — اقرأه بالترتيب

| الترتيب | المشروع | الترخيص | ليه هو مهم ليك |
|---|---|---|---|
| 🥇 1 | **mozilla/BrowserQuest** | MPL-2.0 | لعبة MMO في المتصفح: HTML5 canvas + Node + WebSocket. **نفس معماريتك بالحرف** |
| 🥈 2 | **colyseus/colyseus-examples** | MIT | 10+ أمثلة rooms جاهزة: turn-based، real-time، chat. **ابدأ من هنا** |
| 🥉 3 | **heroiclabs/nakama** | Apache-2.0 | لو فكرت تسيب Colyseus: أصدقاء، Leaderboards، Storage، Chat جاهزين |
| 4 | **Quackster/Arcturus** (Habbo) | GPL | **نموذج "غرفة تملكها وتزورها"** — rooms, rights, catalog, furniture. خد المعمارية بس |
| 5 | **photonstorm/phaser** + `phaser3-plugin-*` | MIT | المحرك نفسه + إضافات |
| 6 | **boardgameio/boardgame.io** | MIT | لو خليت اللعبة turn-based (شيفتات) بدل real-time — بيوفر عليك سيرفر كامل |

### إيه اللي تاخده من كل واحد

**BrowserQuest** ←
- إزاي بيعملوا world map + spawning + collision
- إزاي بيبعتوا حركة اللاعبين من غير لاج
- إزاي بيعملوا chat و presence
- 📁 `server/js/` و `client/js/`

**Colyseus Examples** ←
- `@colyseus/schema` (state sync تلقائي — ده اللي هيوفر عليك 70% من الشغل)
- room lifecycle: `onCreate/onJoin/onLeave`
- reconnection
- matchmaking + custom filters

**Arcturus (Habbo)** ←
- **أهم فكرة:** "Room" كوحدة ملكية (واحد يملك غرفة، التاني يزورها)
- حقوق الزوار (مين يقدر يبني/يمشي)
- الكتالوج (تشحن ديكور)
- ⚠️ خد الأفكار فقط، **مش الكود**

---

## 2) ألعاب تايكون/بزنس — عشان الاقتصاد والـ AI

| المشروع | الترخيص | تاخد منه إيه |
|---|---|---|
| **CorsixTH/CorsixTH** | GPL-3 | **Theme Hospital** — مرضى، احتياجات، موظفين، غرف، طوابير، تقييم. **أقرب حاجة لـ "محل فيه عملاء"** |
| **OpenRCT2/OpenRCT2** | GPL-3 | RollerCoaster Tycoon 2 — تسعير، رضا الزوار، سمعة، تحليل الأرباح |
| **OpenTTD/OpenTTD** | GPL-2 | اقتصاد شركة، عقود، صيانة، سوق |
| **OpenLoco/OpenLoco** | MIT | Chris Sawyer's Locomotion — إدارة نقل وأسعار |
| **freeciv/freeciv** | GPL | اقتصاد مدن (بسيط ومقروء) |
| **Simutrans** | Artistic | اقتصاد نقل عميق |

### اللي تاخده من CorsixTH بالتحديد (اقرا `src/` بس)
- **نظام الاحتياجات:** Patient له `needs[]` (علاج، تواليت، أكل) → كل حاجة لها **درجة إلحاح**.
  → في لعبتك: عميل له `needs[]` (قهوة، مكان، واي فاي) و`patience`.
- **الطوابير:** كل غرفة لها queue، والـ AI بيختار أقصر طابور → **ده اللي هيخلي ميني-جيم الكاشير يبقى منطقي**.
- **تقييم السمعة:** بيتحدد من: وقت الانتظار، النظافة، السعر، الجودة. **انسخ المعادلة دي، هي مثبتة علميًا على ملايين اللاعبين.**
- **الموظفين:** كل موظف له طاقة وتعب وراتب ومهارة → **نظام الموظفين كله**.

---

## 3) الموبايل/السوشيال — "عالم فيه ناس"

| المشروع | تاخد منه إيه |
|---|---|
| **Habbo Hotel clones** (Arcturus / Morningstar) | غرف + ديكور + كتالوج + حقوق |
| **rathena/rathena** | سيرفر MMO: tick loop، interest management (متبعتش كل حاجة لكل الناس)، anti-cheat |
| **Terasology** (voxel) | إدارة chunks (مش محتاجها دلوقتي) |
| **melojs/melonJS** | محرك 2D بديل أخف من Phaser |
| **excaliburjs/Excalibur** | محرك TypeScript نضيف |

---

## 4) أمثلة أيزومترك جاهزة

| المصدر | إيه ده |
|---|---|
| `clintbellanger.net/articles/isometric_math/` | **شرح رياضيات الأيزومترك** — اقرأه مرة واحدة، هتوفر أسبوع |
| **redblobgames.com** | خرائط، مسارات، visibility — أفضل مرجع في الدنيا ومجاني |
| `gameprogrammingpatterns.com` | **Game Programming Patterns** — كتاب كامل مجاني |
| **Phaser examples** (`phaser.io/examples`) | 2000+ مثال شغال |
| **Tiled** (`mapeditor.org`) | خرائط أيزومترك + تصدير JSON |
| **LDtk** (`ldtk.io`) | محرر مستويات حديث من Dead Cells team |

> 🔑 **نصيحة تقنية مهمة:** Phaser مفيهوش أيزومترك جاهز. أسهل حل:
> ارسم كل حاجة كـ **sprites عادية** واستخدم `isoToScreen()` بس لتحديد `x, y`، و`depth = tx+ty`.
> **متستخدمش tilemap** في الأول — هيتعبك.

---

## 5) الأصول المجانية (Assets) — CC0

| المصدر | إيه فيه | الترخيص |
|---|---|---|
| **kenney.nl** | 40,000+ أصل: أيزومترك، UI، شخصيات، صوت | **CC0** |
| **KayKit** (kaylousberg.itch.io) | حزم 3D low-poly خرافية (Adventurers, City) | CC0 |
| **Quaternius** | 3D low-poly مجاني | CC0 |
| **Poly Pizza** | بحث عن موديلات 3D مجانية | CC0/CC-BY |
| **Freesound.org** | مؤثرات صوتية | CC0/CC-BY |
| **OpenGameArt.org** | كل حاجة | حسب الحالة |
| **Mixamo** | أنيميشن شخصيات | مجاني |
| **Google Fonts** | خطوط عربي (Cairo, Tajawal, Rubik) | OFL |
| **game-icons.net** | 4000 أيقونة | CC-BY |

**للخط العربي:** استخدم **Cairo** أو **Tajawal** — مجانيين وبيشتغلوا في الويب.

---

## 6) خريطة: محتاج كذا → اقرأ كذا

| عايز تعمل | اروح فين |
|---|---|
| لاعيبة تشوف بعض في الشارع | BrowserQuest |
| Room sync بدون كود كتير | Colyseus examples |
| عميل عنده احتياجات ويقف طابور | CorsixTH (`src/` → patients) |
| سمعة وتقييم | CorsixTH + OpenRCT2 |
| تسعير وربح | OpenTTD |
| غرفة بتملكها وتزورها | Arcturus (Habbo) |
| Leaderboard / أصدقاء / Chat | Nakama |
| رياضيات أيزومترك | Clint Bellanger + Red Blob |
| تنظيم كود لعبة | Game Programming Patterns |

---

## 7) إزاي تقرا مشروع كبير من غير ما تتوه

```
1. ابدأ من package.json / *.sln   → إيه التقنيات
2. دوّر على "main" أو "index"     → نقطة البداية
3. اتبع الـ loop الواحد           → update/tick
4. اقرأ الملف اللي بتحتاجه بس     → ماتقراش المشروع كله
5. استخدم AI: "اشرح الملف ده"     → أسرع طريقة
```

**برومبت جاهز للـ AI:**
```
Here is a file from an open-source game. Explain its architecture in Arabic:
(1) what it does, (2) the data structures, (3) the main loop, (4) what I can
safely reimplement in my own Phaser+Colyseus project without copying code.
[paste file]
```
