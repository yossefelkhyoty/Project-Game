# نظام الحركة والكاميرا والموبايل

> آخر تحديث: 11 ديسمبر 2026
> الهدف: نفس إحساس اللعب على الموبايل والكمبيوتر، بأولوية لأجهزة أندرويد المتوسطة.

---

## 1) الملفات

| الملف | الدور |
|---|---|
| `apps/client/src/engine/config.ts` | كل أرقام الضبط: الحركة، الكاميرا، اللمس، الجودة، أبعاد الأثاث، `isMobileDevice()`. |
| `apps/client/src/engine/character/KinematicCharacter.ts` | الـcharacter controller: تسريع/تباطؤ، دوران، تصادم، جاذبية، ground snap، sub-steps. |
| `apps/client/src/engine/input/TouchControls.ts` | واجهة اللمس: جويستيك، سحب الكاميرا، أزرار التفاعل/الجري/الكاميرا/الخريطة. |
| `apps/client/src/engine/World3D.ts` | دمج الكيبورد+اللمس، الكاميرا spring-arm، gate الدخول/الخروج، recenter، جودة الرندر. |
| `apps/client/src/engine/HeroCharacter.ts` | أنيميشن المشي (idle → walk → jog → sprint) + backpedal. |
| `apps/client/src/engine/modelLoader.ts` | نفس الـ4 tiers لموديلات GLB (jog بيعيد استخدام clip المشي بسرعة أعلى). |
| `apps/client/src/main.ts` | إنشاء `TouchControls`، ربط زر التفاعل بـ`world.interact()`، إظهار/إخفاء مع الدخول، طيّ لوحة المحل على الموبايل. |
| `apps/client/src/ui/panel.ts` | `setPanelCollapsed()` + class `hud-panel-open` عشان أزرار اللمس تتنحى واللوحة مفتوحة. |
| `apps/client/src/styles/theme.css` | ستايلات اللمس، `safe-area-inset-*`، إخفاء اختصارات الكيبورد في وضع اللمس. |

---

## 2) التحكم

### موبايل
- **الجويستيك (يسار):** حركة نسبة للكاميرا. الميل الخفيف = مشي، الكامل = جوج، وأقصى ميل = sprint تلقائي (مع اهتزاز بسيط).
- **السحب (أي مكان فاضي):** تدوير الكاميرا. السحب لا يبدأ من أزرار الـHUD.
- **زر التفاعل (يمين):** بيظهر بنص العنصر القريب (يفتح/يشتري/يرص/ينظف...).
- **زر الجري 🏃:** بديل/مساعد للـauto-sprint (اضغط واستمر).
- **📷 / 🗺️:** تبديل منظور الشخص الأول/الثالث، وفتح الخريطة الكبيرة.
- **زر 👁 في الـHUD:** يفتح/يقفل لوحة إدارة المحل. وهي مفتوحة، أزرار اللمس بتختفي تلقائيًا.

### كمبيوتر
- `WASD` / الأسهم، `Shift` جري، `E` تفاعل، `V` تبديل الكاميرا، `H` لوحة المحل، `I` نظرة عامة، `F1` مساعدة.
- سحب بالماوس لتدوير الكاميرا، عجلة الماوس للتقريب.

---

## 3) الضبط (config.ts)

### الحركة — `STREET_MOVEMENT` / `SHOP_MOVEMENT`
| الحقل | الشارع | المحل | المعنى |
|---|---|---|---|
| `walkSpeed` | 4.2 | 3.0 | سرعة أقصى ميل للجويستيك |
| `jogSpeed` | 7.2 | 4.6 | السرعة الافتراضية (WASD / ميل كامل) |
| `sprintSpeed` | 11.2 | 7.1 | سرعة الجري |
| `acceleration` / `braking` | 30 / 34 | 26 / 30 | م/ث² (أعلى = استجابة أسرع/توقف أقصر) |
| `turnRate` | 13 | 14 | rad/s أقصى سرعة دوران للجسم |
| `backpedalFactor` | 0.72 | 0.72 | سرعة المشي بالعكس |
| `radius` / `height` | 0.36 / 1.74 | | التصادم |
| `stepOffset` | 0.34 | | أعلى درجة/حافة تتخطاها |
| `slopeLimitDeg` | 46 | | أقصى ميل للمنحدر |
| `gravity` / `groundSnap` | 24 / 0.28 | | جاذبية والتزام الأرض |
| `fixedStep` / `maxSubSteps` | 1/60 / 5 | | محاكاة ثابتة ومحمية من spiral-of-death |
| `slideIterations` | 2 | | مرات حل التصادم في الـsub-step (زوايا نضيفة) |

### الكاميرا — `CAMERA`
- `streetDistance` 6.2 / `shopDistance` 4.1 (تتقصّر تلقائيًا عند الحجب).
- `targetHeight` 1.08، `shoulderStreet` 0.18، `shoulderShop` 0.32.
- `minPitch -1.05` .. `maxPitch 0.40` (clamp عمودي).
- `collisionPadding` 0.18 (مسافة أمان قبل الحيطة).
- `hideAvatarBelow` 0.55 / `hideLabelBelow` 0.95.
- `recenter`: `enabled`, `delayMs 1100`, `rate 1.5`, `minError 0.22`, `maxError 2.2` — بيشتغل فقط وأنت ماشي لقدام ورافع إيدك عن الكاميرا.
- `touchSensitivity` 0.0062، `mouseSensitivity` 0.0045.

### اللمس — `TOUCH`
- `deadzone` 0.14 (تحت كده الجويستيك ساكن).
- `sprintEngage` 0.96 / `sprintRelease` 0.78 (hysteresis لمنع الاهتزاز).
- `lookSensitivity` مربوط بحساسية الكاميرا.

### الجودة — `QUALITY`
- `mobilePixelRatio` 1.6 مقابل 2 على الديسكتوب.
- الظلال متاحة؛ على الموبايل `PCFShadowMap` أخف من `PCFSoftShadowMap`.

---

## 4) إزاي اللمس متوصّل بالمحرك

`World3D.attachTouchInput(source)` بياخد أي كائن فيه:
```ts
{ moveX, moveY, magnitude, sprint, consumeLook(): { x, y } }
```
- الحركة بتتدمج مع الكيبورد في `updateMovement` ثم تتطبّع مرة واحدة، فالحركة القطرية مش أسرع من المستقيم.
- `applyLookInput()` بتتنفذ قبل الحركة كل فريم وبتفضّي deltas السحب.
- `interact()` العامة بتعيد استخدام نفس منطق `E` (raycast من نص الشاشة ثم أقرب عنصر).

---

## 5) Edge cases مغطّاة

| الحالة | المعالجة |
|---|---|
| حركة قطرية | `dir` بيتطبّع في الـcontroller (`hypot`)، مش في الـinput. |
| باب المحل الضيق | الفجوة `|x| < 2` في كولدرز الواجهة؛ تم اختبار المرور والدخول والخروج. |
| حيطة/رف | circle-vs-AABB closest-point slide: دفع على عمود الحائط + إلغاء سرعة الدخول بس، فالمشي القطري بيكمّل ومش بيلزق في الأركان. |
| الأثاث | الكولدرز بتتولد من `SupermarketBuilder.getFurnitureColliders()` بنفس المقاس والدوران والشبكة، فالرفوف المشتراة بتمنع اللاعب والكاميرا. |
| الكاميرا جوه حيطة | spring-arm مبني على Ray/AABB، snap للداخل فورًا وease للخارج. |
| كاميرا قريبة جدًا | إخفاء الأفاتار < 0.55 والليبل < 0.95، مع رفع هدف النظر لو مضغوطة. |
| لمس متزامن | كل إصبع له pointerId مستقل؛ الجويستيك والكاميرا شغالين مع بعض. |
| لمس الـHUD | `#touch-look` z-index 9 تحت `#ui-root` 10، فلن يبدأ سحب كاميرا من زر. |
| iOS Safari | حساب deltas من `clientX/Y` بدل `movementX` (غير موثوق هناك). |
| safe areas | `env(safe-area-inset-*)` على الجويستيك والأزرار وHUD. |
| tab مخفي / blur | `reset()` بيفضّي الجويستيك والكاميرا عشان مفيش حركة معلّقة. |
| placement بالماوس | زر التفاعل بيتخفي لأن النص بيذكر «الماوس». |

---

## 6) الاختبار

1. شغّل: `pnpm dev` ثم افتح `http://localhost:5173/?touch=1`.
2. من الكونسول:
   ```js
   __world.debugSnapshot()   // camera, mode, pos, anim
   __world.setCameraDistance(4)
   ```
3. فحص سريع:
   - دوس الجويستيك لأقصى فوق → auto-sprint وزر الجري يضيء.
   - اسحب على الشاشة أثناء الحركة → الكاميرا تدور والحركة مستمرة.
   - اختبر باب المحل: امشي للمنتصف، والكاميرا متعديش الحيطة.
   - `pnpm typecheck && pnpm test && pnpm build`.

---

## 7) ملاحظات وحدود حالية

- الأرض مستوية حاليًا (street y=0.14، shop y=0.04)؛ دعم المنحدرات جاهز عبر `GroundInfo.normalY` لكن مفيش geometry منحدرة بعد.
- مفيش قفزة (اختيارية ومش مطلوبة للجيم بلاي الحالي).
- مفيش pinch-zoom؛ التقريب من `config` أو عجلة الماوس. ممكن نضيفه لاحقًا.
- على الأجهزة الحقيقية اضبط `touchSensitivity` و`jogSpeed` حسب المتعة؛ الأرقام الحالية متوسطة وآمنة.
