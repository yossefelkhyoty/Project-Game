# المشروع (EL-MASHRO3) — حي المشاريع

لعبة ويب كو-أوب عربية (Three.js 3D + Colyseus + TypeScript) تدير فيها **سوبر ماركت** وتنافس في **حي المشاريع** مع أصحابك.

## التقنيات والأصول المفتوحة
- **المحرك 3D:** Three.js + خامات PBR إجرائية
- **السيرفر الجماعي:** Node.js + Colyseus (`StreetRoom` & `ShopRoom`)
- **الأصول (CC0 1.0):** نماذج 3D GLB وأطالس من Kenney (`mini-shop`, `city-kit-commercial`, `city-kit-roads`, `car-kit`, `nature-kit`, `mini-characters`)
- **قاعدة البيانات:** مخطط PostgreSQL/Supabase مع RLS في `supabase/schema.sql`

## التشغيل المحلي

```bash
pnpm install
pnpm test
pnpm dev
```

- الواجهة: `http://localhost:5173`
- السيرفر: `http://localhost:2567`
- كود الدخول السريع: `MASH33`
