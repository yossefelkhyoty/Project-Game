# دليل النشر — الوضع الحالي (Render للباك اند + Vercel للواجهة)

> **مهم:** Vercel تستضيف الواجهة الثابتة (Vite) فقط. لا تشغّل سيرفر Colyseus طويل العمر ولا WebSocket. الباك اند لازم يكون على منصة تدعم WebSocket وعملية Node مستمرة (Render).

## 1) الوضع الحالي (Live)

```
المتصفح
  ├── https://mashro3-client.vercel.app     ← الواجهة (Vite/Three.js) — Vercel Hobby
  └── wss://mashro3-server.onrender.com     ← Colyseus WebSocket + REST API — Render Free (Docker)
                └── Supabase (Postgres)      ← الحسابات/المشاريع/الحفظ
```

| الخدمة | المنصة | الرابط | ملاحظات |
|---|---|---|---|
| الواجهة | Vercel (Hobby) | https://mashro3-client.vercel.app | 100 GB باندويث/شهر، CDN عالمي |
| الباك اند | Render (Free Web Service — Docker) | https://mashro3-server.onrender.com | 512MB RAM، بينام بعد 15 دقيقة خمول |
| قاعدة البيانات | Supabase | — | الحفظ الدائم للحسابات والمشاريع |

- `VITE_SERVER_URL` يُدمج داخل ملفات الواجهة وقت البناء. أي تغيير فيه يحتاج إعادة نشر على Vercel.
- الباك اند يقرأ `PORT` تلقائيًا من المنصة.
- الحفظ عبر Supabase، لذلك لا تحتاج Volume على الباك اند.
- **Render Free:** الخدمة بتنام بعد 15 دقيقة بدون ترافيك (بما في ذلك رسائل WebSocket)، وأول اتصال بعد النوم بياخد لحد ~دقيقة. خطة Render المجانية للاستخدام التجريبي/الشخصي.
- **جلسات الدخول في ذاكرة السيرفر:** إعادة تشغيل الباك اند (أو نومه) بتعمل logout للاعبين، لكن الحسابات والمشاريع محفوظة في Supabase.

---

## 2) تشغيل محلي

```bash
pnpm install --config.strict-dep-builds=false
pnpm dev
```

- الواجهة: `http://localhost:5173`
- السيرفر: `http://localhost:2567`
- الواجهة المحلية بتتصل بـ`ws://localhost:2567` افتراضيًا (أو `VITE_SERVER_URL` لو مضبوط في `apps/client/.env`).
- `apps/server/.env` لازم يحتوي متغيرات Supabase (انسخه من `.env.example`).

---

## 3) الباك اند على Render

- الخدمة: `mashro3-server` — Web Service بـDocker من ريبو GitHub، branch `main`، Dockerfile `./Dockerfile`، Health Check `/health`.
- **Auto-Deploy:** أي push على `main` بينشر تلقائيًا (GitHub مربوط بحساب Render).
- متغيرات البيئة المطلوبة على Render:
  - `SUPABASE_URL`
  - `SUPABASE_SECRET_KEY`
  - `SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_JWKS_URL` (مستحسن)
  - `NODE_ENV=production`
- التحقق بعد النشر:
  ```bash
  curl https://mashro3-server.onrender.com/health
  ```
  لازم يرجع `"ok": true` و`"supabase": { ..., "ready": true }`.
- ملفات ذات صلة: `Dockerfile`، `.dockerignore`، `render.yaml`، `railway.json`.

> في Dockerfile السيرفر بيشتغل عبر `tsx` لأن `@mashro3/shared` يصدّر ملفات TypeScript داخل الـmonorepo.

---

## 4) الواجهة على Vercel

- المشروع: `mashro3-client` (تحت حساب Vercel الشخصي).
- الإعدادات في `vercel.json`:
  - install: `pnpm install --frozen-lockfile --config.strict-dep-builds=false`
  - build: `pnpm --filter @mashro3/client build`
  - output: `apps/client/dist`
- متغير البيئة على Vercel (Production):
  - `VITE_SERVER_URL=wss://mashro3-server.onrender.com`

### النشر عبر CLI

```bash
# من جذر الريبو (مهم: لا تضع Root Directory = apps/client)
vercel link --project mashro3-client
vercel env add VITE_SERVER_URL production --value "wss://mashro3-server.onrender.com" --yes
vercel deploy --prod --yes
```

> استخدم `--value` بدل الـpiping في PowerShell، لأن الـpiping بيضيف newline للقيمة.

### تفعيل Auto-Deploy من GitHub على Vercel (لسه محتاج خطوة يدوية)

محاولة ربط الريبو من الـCLI فشلت لأن تطبيق Vercel GitHub محتاج صلاحية على الريبو. من Dashboard:

1. Vercel → مشروع `mashro3-client` → **Settings → Git**.
2. **Connect Git Repository** → GitHub → اعمل Authorize لتطبيق Vercel على ريبو `yossefelkhyoty/Project-Game`.
3. بعد الربط، أي push على `main` هينشر الواجهة تلقائيًا.

لو حبيت تنشر بدون ربط GitHub، استخدم `vercel deploy --prod --yes` من جذر الريبو.

### ملاحظات Vercel

- خطة Hobby مجانية للاستخدام الشخصي/غير التجاري فقط (حسب شروط Vercel).
- لو غيّرت دومين الباك اند: غيّر `VITE_SERVER_URL` وأعد النشر — القيمة مدموجة في الـbundle.
- المشروع متضبط على `root = جذر الريبو` (مش `apps/client`).

---

## 5) تنظيف Render (بعد التأكد من Vercel)

الواجهة القديمة كانت منشورة على Render Static Site: `https://mashro3-client.onrender.com`. بعد نجاح Vercel:

1. Render Dashboard → خدمة `mashro3-client` (Static Site) → **Delete** (أو Suspend).
   - ده مهم لأن باندويث Render Free (5 GB/شهر) مشترك بين كل خدمات الـworkspace، ومحتاجينه للباك اند.
2. لو مش هتحذفها فورًا: شيل متغيرات Supabase من Environment بتاعتها (`SUPABASE_URL`، `SUPABASE_SECRET_KEY`، `SUPABASE_PUBLISHABLE_KEY`، `SUPABASE_JWKS_URL`) وسيب `VITE_SERVER_URL` بس.
3. متلمسش خدمة `mashro3-server` ولا متغيرات Supabase بتاعتها.

---

## 6) اختبار ما بعد النشر

1. افتح `https://mashro3-client.vercel.app`.
2. Console المتصفح: لازم يفتح اتصال `wss://mashro3-server.onrender.com` بدون أخطاء CORS/WebSocket.
3. Network: لازم تشوف `POST https://mashro3-server.onrender.com/api/auth/guest` بيرجع 200/201.
4. أنشئ مشروعًا جديدًا وادخل المحل.
5. اعمل Refresh — لازم الحفظ يفضل موجودًا (Supabase).
6. من الباك اند: `GET /health` لازم يرجع `ready: true`.
7. جرّب اللعب من جهازين/تبويبين للتأكد من الـco-op.

---

## 7) متغيرات البيئة

| المتغير | المكان | إلزامي | ملاحظات |
|---|---|---|---|
| `VITE_SERVER_URL` | Vercel | نعم | `wss://mashro3-server.onrender.com` |
| `SUPABASE_URL` | Render (الباك اند) | نعم | `https://xxx.supabase.co` |
| `SUPABASE_SECRET_KEY` | Render (الباك اند) | نعم | سري — لا يوضع في Vercel ولا في أي متغير `VITE_` |
| `SUPABASE_PUBLISHABLE_KEY` | Render (الباك اند) | مستحسن | للـRLS/العميل لو احتاجه لاحقًا |
| `SUPABASE_JWKS_URL` | Render (الباك اند) | مستحسن | لتحقق JWT |
| `PORT` | Render (الباك اند) | لا | المنصة تحددها تلقائيًا |

---

## 8) مشاكل شائعة

| المشكلة | السبب / الحل |
|---|---|
| Vercel build يفشل `ERR_PNPM_IGNORED_BUILDS` | `vercel.json` فيه `--config.strict-dep-builds=false` |
| الواجهة تفتح لكن لا يوجد اتصال | `VITE_SERVER_URL` غلط أو نسيت إعادة النشر بعد تغييره |
| `wss://` يفشل | الباك اند لا يدعم WebSocket أو الـproxy لا يمرر `Upgrade` |
| `ready: false` في `/health` | `SUPABASE_URL`/`SUPABASE_SECRET_KEY` غير مضبوطين أو migration لم تُنفّذ |
| البيانات تختفي بعد إعادة تشغيل الباك اند | Supabase غير مفعّل أو migration لم تُنفّذ |
| Render free ينام وأول اتصال بطيء | طبيعي — أول طلب بعد 15 دقيقة خمول ياخد لحد ~دقيقة |
| اللاعبين بيتعملهم logout بعد restart | التوكن في ذاكرة السيرفر — الحسابات والمشاريع نفسها محفوظة |
| `vercel git connect` يفشل | لازم Authorize لتطبيق Vercel GitHub من Dashboard (Settings → Git) |
| CORS | السيرفر يستخدم `cors()` مفتوح حاليًا؛ لو قيّدته أضف `https://mashro3-client.vercel.app` |

---

## 9) ملاحظات أمان قبل الإنتاج

- **لا ترفع `.env`** ولا مفاتيح Supabase إلى GitHub.
- السيرفر الحالي فيه ثغرات P0 موثقة في `docs/PLAN_V2.md` (عدم تحقق الأدوار/العضوية، `reset_project` يمسح كل المشاريع، إلخ). لا تفتح اللعبة للعامة قبل تنفيذ `fix/p0-security`.
- فعّل RLS في Supabase ولا تستخدم `service_role` في العميل.
- قيّد CORS على دومين Vercel قبل الإطلاق العام.
- خطط Vercel Hobby وRender Free للاستخدام الشخصي/التجريبي؛ للاستخدام التجاري تحتاج خطط مدفوعة.
