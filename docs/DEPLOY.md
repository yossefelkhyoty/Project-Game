# دليل النشر — Vercel (العميل) + سيرفر Colyseus (الباك اند)

> **مهم:** Vercel تستضيف الواجهة الثابتة (Vite) فقط. لا تشغّل سيرفر Colyseus طويل العمر ولا WebSocket. الباك اند لازم يكون على منصة تدعم WebSocket وعملية Node مستمرة: Render / Railway / Fly.io / VPS.

## 1) الشكل النهائي

```
المتصفح
  ├── https://<project>.vercel.app        ← الواجهة (Vite/Three.js)
  └── wss://<backend-host>                ← Colyseus WebSocket + REST API
              └── Supabase (Postgres)     ← الحسابات/المشاريع/الحفظ
```

- `VITE_SERVER_URL` يُدمج داخل ملفات الواجهة وقت البناء. أي تغيير فيه يحتاج إعادة نشر على Vercel.
- الباك اند يقرأ `PORT` تلقائيًا من المنصة.
- الحفظ الآن عبر Supabase، لذلك لا تحتاج Volume على الباك اند، لكن تحتاج Supabase مضبوط.

---

## 2) تجهيز Supabase

1. أنشئ مشروعًا جديدًا على <https://supabase.com>.
2. من **SQL Editor** نفّذ محتوى:
   `supabase/migrations/001_initial_schema.sql`
3. من **Project Settings → API** خُد:
   - `Project URL` → `SUPABASE_URL`
   - `Publishable key` → `SUPABASE_PUBLISHABLE_KEY`
   - `Secret key` (أو `service_role`) → `SUPABASE_SECRET_KEY`
4. **لا تضع الـSecret key في Vercel أو في أي متغير يبدأ بـ`VITE_`.** هو للسيرفر فقط.

> لو ظهر `ready: false` في `/health`، راجع أن `SUPABASE_URL` يبدأ بـ`https://` وأن `SUPABASE_SECRET_KEY` صحيح وطوله > 16.

---

## 3) نشر الباك اند

### الخيار A — Render (الأسهل)

1. ارفع الكود على GitHub (الريبو الحالي).
2. Render → **New → Blueprint** → اختر الريبو. سيقرأ `render.yaml` تلقائيًا.
3. أضف متغيرات البيئة:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `SUPABASE_PUBLISHABLE_KEY`
4. بعد النشر اختبر:
   `https://<service>.onrender.com/health`
   لازم يرجع `{ "ok": true, ... }`.
5. انسخ دومين الخدمة (بدون `https://`) لاستخدامه في Vercel:
   `wss://<service>.onrender.com`

**ملاحظة:** الخطة المجانية على Render تنام بعد فترة خمول، وأول اتصال بعد النوم يكون بطيئًا. لو اللعبة للاستخدام المستمر استخدم خطة Starter أو Railway/VPS.

### الخيار B — Railway

1. Railway → **New Project → Deploy from GitHub repo**.
2. Railway يكتشف `Dockerfile` تلقائيًا (وموجود `railway.json`).
3. أضف نفس متغيرات Supabase.
4. Railway يحدد `PORT` تلقائيًا. اختبر `/health`.
5. استخدم دومين Railway في `VITE_SERVER_URL`.

### الخيار C — VPS / Docker

على السيرفر:

```bash
git clone https://github.com/yossefelkhyoty/Project-Game.git
cd Project-Game
docker build -t mashro3-server .
docker run -d --name mashro3-server --restart unless-stopped \
  -p 2567:2567 \
  -e SUPABASE_URL=... \
  -e SUPABASE_SECRET_KEY=... \
  -e SUPABASE_PUBLISHABLE_KEY=... \
  mashro3-server
```

ثم ضع Nginx/Caddy أمامه لدعم HTTPS وWebSocket:

```nginx
location / {
  proxy_pass http://127.0.0.1:2567;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_read_timeout 3600s;
}
```

استخدم `wss://your-domain.com` في Vercel.

> تشغيل محلي للإنتاج:
> ```bash
> pnpm install
> pnpm --filter @mashro3/server start
> ```
> السيرفر يعمل عبر `tsx` لأن `@mashro3/shared` يصدّر ملفات TypeScript داخل الـmonorepo.

---

## 4) نشر الواجهة على Vercel

### عبر CLI

```bash
# مرة واحدة
vercel login

# من جذر الريبو (مهم: لا تضع Root Directory = apps/client)
vercel link
vercel env add VITE_SERVER_URL production
# اكتب: wss://<backend-host>

vercel --prod
```

`vercel.json` موجود ويضبط:
- install: `pnpm install --frozen-lockfile --config.strict-dep-builds=false`
- build: `pnpm --filter @mashro3/client build`
- output: `apps/client/dist`

### عبر Dashboard

1. **Add New → Project** → اربط GitHub repo.
2. **Root Directory:** اتركه فارغًا (جذر الريبو).
3. **Framework Preset:** Vite.
4. **Build Command:** `pnpm --filter @mashro3/client build`
5. **Output Directory:** `apps/client/dist`
6. **Install Command:** `pnpm install --frozen-lockfile --config.strict-dep-builds=false`
7. أضف Environment Variable:
   - `VITE_SERVER_URL` = `wss://<backend-host>` (Production + Preview لو تحب)
8. Deploy.

> لو غيّرت دومين الباك اند، غيّر `VITE_SERVER_URL` وأعد النشر — القيمة مدموجة في الـbundle.

---

## 5) اختبار ما بعد النشر

1. افتح `https://<project>.vercel.app`.
2. Console المتصفح: لازم يفتح اتصال `wss://<backend-host>` بدون أخطاء CORS/WebSocket.
3. أنشئ مشروعًا جديدًا وادخل المحل.
4. اعمل Refresh — لازم الحفظ يفضل موجودًا (Supabase).
5. من الباك اند: `GET /health` و`GET /api/district` لازم يشتغلوا.
6. جرّب اللعب من جهازين/تبويبين للتأكد من الـco-op.

---

## 6) متغيرات البيئة

| المتغير | المكان | إلزامي | ملاحظات |
|---|---|---|---|
| `VITE_SERVER_URL` | Vercel | نعم | `wss://...` في الإنتاج |
| `SUPABASE_URL` | الباك اند | نعم | `https://xxx.supabase.co` |
| `SUPABASE_SECRET_KEY` | الباك اند | نعم | سري — لا يظهر في العميل |
| `SUPABASE_PUBLISHABLE_KEY` | الباك اند | مستحسن | للـRLS/العميل لو احتاجه لاحقًا |
| `PORT` | الباك اند | لا | المنصة تحددها تلقائيًا |

---

## 7) مشاكل شائعة

| المشكلة | السبب / الحل |
|---|---|
| Vercel build يفشل `ERR_PNPM_IGNORED_BUILDS` | استخدم `--config.strict-dep-builds=false` أو أضف الحزمة إلى `onlyBuiltDependencies` |
| الواجهة تفتح لكن لا يوجد اتصال | `VITE_SERVER_URL` غلط أو نسيت إعادة النشر بعد تغييره |
| `wss://` يفشل | الباك اند لا يدعم WebSocket أو الـproxy لا يمرر `Upgrade` |
| `ready: false` في `/health` | `SUPABASE_URL`/`SUPABASE_SECRET_KEY` غير مضبوطين |
| البيانات تختفي بعد إعادة تشغيل الباك اند | Supabase غير مفعّل أو migration لم تُنفّذ |
| Render free ينام | أول اتصال بطيء — استخدم خطة مدفوعة أو Railway/VPS |
| CORS | السيرفر يستخدم `cors()` مفتوح حاليًا؛ لو قيّدته أضف دومين Vercel |

---

## 8) ملاحظات أمان قبل الإنتاج

- **لا ترفع `.env`** ولا مفاتيح Supabase إلى GitHub.
- السيرفر الحالي فيه ثغرات P0 موثقة في `docs/PLAN_V2.md` (عدم تحقق الأدوار/العضوية، `reset_project` يمسح كل المشاريع، إلخ). لا تفتح اللعبة للعامة قبل تنفيذ `fix/p0-security`.
- فعّل RLS في Supabase ولا تستخدم `service_role` في العميل.
- قيّد CORS على دومين Vercel قبل الإطلاق العام.
