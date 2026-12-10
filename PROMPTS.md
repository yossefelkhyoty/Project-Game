# المشروع — دليل الهوية البصرية وبرومبتات الصور

> الهدف: كل صورة تولّدها تطلع من نفس "العالم" — نفس الألوان، نفس الخامة، نفس الإضاءة.
> البرومبتات بالإنجليزي (أدق للموديلات)، والشرح بالعربي.

---

## 1) الهوية البصرية (Art Bible) — اقرأ ده قبل أي برومبت

### الستايل
**Stylized Low-Poly 3D, isometric diorama, clay/plastic toy materials, cozy warm lighting.**
المزاج: *Two Point Hospital × Overcooked × Animal Crossing* — بس بشارع مصري دافي.

### لوحة الألوان (انسخها في كل برومبت)
| اللون | Hex | الاستخدام |
|---|---|---|
| Terracotta / طوبي | `#C4623F` | مباني، حيطة |
| Mint / نعناعي | `#7FBFB0` | تفاصيل، ديكور |
| Mustard / أصفر خردلي | `#E8B04B` | إضاءة، لافتات |
| Teal غامق | `#1F4B4F` | ظلال، ليل |
| Cream / كريمي | `#F2E4CB` | خلفيات، أرضية |
| Coral / مرجاني | `#F07A5B` | أزرار، highlights |

### قواعد ثابتة
- كاميرا **isometric** أو **top-down 30°**
- **Rounded shapes فقط** — مفيش حواف حادة
- إضاءة **soft global illumination + warm practical lights**
- **مفيش نصوص** في الصور (الموديلات بتكتب حروف غلط) — اطلب "no text, blank signage"
- نسبة **16:9** للعبة، **1:1** للسوشيال، **9:16** للتيك توك

### Negative Prompt (حطه في كل مرة)
```
text, letters, watermark, logo, signature, photorealistic, hyperrealistic,
gritty, dark horror, grunge, sharp edges, low quality, blurry, distorted hands,
extra limbs, cluttered, noisy, oversaturated, cyberpunk, neon nightmare
```

---

## 2) البرومبتات (12 صورة)

### 🎨 P1 — الـ Key Art / الغلاف (أهم صورة)
```
Hero key art for a cozy co-op business simulation game. Four young Egyptian
friends (two men, two women, diverse, casual modern clothes) standing proudly
in front of their tiny street cafe at golden hour dusk. The cafe is a small
warm-lit corner shop with a striped awning, potted plants, a chalkboard menu
(blank, no text), and string lights. Behind them, a charming stylized Egyptian
street with other tiny shops and distant city silhouette. Warm terracotta, mint,
mustard and teal color palette. Stylized low-poly 3D, clay/plastic toy materials,
soft global illumination, rounded shapes, cinematic depth of field, subtle film
grain, joyful and slightly comedic mood.
--ar 16:9 --style raw
```

### 🏪 P2 — داخل الكافيه (Isometric Cutaway)
```
Isometric cutaway diorama of a small cozy cafe interior, viewed from a 30-degree
top-down angle. Includes: espresso machine counter, wooden tables with chairs,
a pastry display case, hanging pendant lamps with warm glow, chalkboard wall
(blank, no text), plants, a small stage corner. A barista character and two
customers standing. Stylized low-poly 3D, clay/plastic materials, soft shadows,
warm terracotta and mint palette, cozy and inviting, game asset render, clean
background, high detail.
--ar 16:9 --style raw
```

### 🛒 P3 — سوبر ماركت (نفس الستايل)
```
Isometric cutaway diorama of a small neighborhood supermarket interior viewed
from 30-degree top-down. Aisles with colorful produce crates, shelves of packaged
goods (blank labels, no text), a checkout counter with a cashier, a shopping cart,
warm overhead lighting, terracotta and cream floor tiles. Stylized low-poly 3D,
clay/plastic toy materials, rounded shapes, soft global illumination, cozy
friendly mood, game asset render.
--ar 16:9 --style raw
```

### 🎮 P4 — بلايستيشن كافيه (نفس الستايل)
```
Isometric cutaway diorama of a small gaming lounge / PlayStation cafe at night.
Four TV stations with consoles and bean bags, neon accent lighting in teal and
coral, snack counter, posters on the wall (blank, no text), a group of friends
playing and cheering. Stylized low-poly 3D, clay/plastic materials, rounded
shapes, moody warm-cool lighting mix, cozy gamer vibe, game asset render.
--ar 16:9 --style raw
```

### 👥 P5 — Character Sheet (الأدوار الأربعة)
```
Character lineup sheet of four stylized low-poly 3D game characters standing in
a neutral A-pose, full body, front view, plain light cream background. Roles:
1) a confident young manager in a rolled-sleeve shirt with a clipboard,
2) a creative marketer with a phone and a ring light,
3) a practical operations worker with a box and a tablet,
4) a friendly cashier with an apron and a calculator. Diverse Egyptian features,
modern casual clothing, chunky rounded proportions (2.5 heads tall), clay/plastic
toy material, soft studio lighting, consistent art style, character design sheet.
--ar 16:9 --style raw
```

### 🌆 P6 — الشارع / العالم (World Hub)
```
Isometric view of a charming stylized street of small businesses, like a toy
city diorama. Six different little shops side by side: a cafe, a bakery, a
supermarket, a gaming lounge, a flower shop, a bookstore. Tiny stylized
characters walking on the sidewalk, a few cars, trees, street lamps, a central
plaza fountain. Warm sunset light, terracotta, mint, mustard and teal palette,
stylized low-poly 3D, clay/plastic materials, rounded shapes, soft global
illumination, playful and cozy, game world map.
--ar 16:9 --style raw
```

### 🎥 P7 — زيارة المؤثرة (Celebrity Visit)
```
A glamorous influencer character with a ring light and phone filming a selfie
video inside a cozy small cafe, surrounded by excited customers and a few
paparazzi-style flashes. The cafe owner character looks stressed but happy.
Stylized low-poly 3D, clay/plastic toy materials, rounded shapes, warm cinematic
lighting with coral and mustard accents, comedic energetic mood, isometric-ish
camera angle, game screenshot render.
--ar 16:9 --style raw
```

### 📊 P8 — واجهة اللعبة (UI Mockup)
```
Clean modern game UI mockup for a cozy business simulation game, desktop and
mobile screens side by side on a soft cream background. Dashboard with cards,
a circular meter, a bar chart, three big rounded buttons, an avatar header.
Style: soft neumorphic clay UI, rounded corners, terracotta, mint, mustard and
cream palette, subtle drop shadows, playful but organized. All text is blank
placeholder bars, no readable text, no letters. UI/UX design presentation.
--ar 16:9 --style raw
```

### 🏷️ P9 — اللوجو / أيقونة التطبيق
```
App icon design, square with rounded corners. A tiny cozy shop storefront
isometric illustration with a warm glowing window and a striped awning, sitting
on a soft cream circle background. Minimal, bold, readable at small size,
stylized low-poly clay 3D, terracotta, mint, mustard palette, soft lighting,
no text, no letters, centered composition.
--ar 1:1
```

### 📱 P10 — صورة تسويقية (Lifestyle)
```
A group of four young Egyptian friends sitting around a laptop and phones,
laughing and pointing at the screen, in a cozy modern living room with warm
lamps and plants. On the laptop screen, a soft blurred glimpse of a stylized
isometric cafe game. Natural warm lighting, candid lifestyle photography style,
friendly and authentic mood, shallow depth of field.
--ar 16:9
```

### 🎞️ P11 — صورة رأسية للتيك توك
```
Vertical social media key art. A stylized low-poly 3D tiny cafe diorama in the
center, with a huge comic "chaos" moment: a customer slipping on a banana peel,
a barista juggling cups, cash flying, an influencer filming. Bright warm
terracotta and mint palette, clay toy materials, exaggerated comedic poses,
dramatic warm lighting, lots of empty space at the top for text overlay.
--ar 9:16 --style raw
```

### 🧩 P12 — Moodboard / لوحة الإلهام
```
A cohesive visual moodboard collage for a cozy Egyptian business simulation
game: warm terracotta walls, mint tiles, mustard signage, string lights, tiny
clay-like shop miniatures, rounded furniture, plants, espresso cups, a neon
"open" sign shape (no text), paper textures, soft shadows. Grid layout,
consistent warm cozy color story, art direction reference board.
--ar 16:9
```

---

## 3) حيل سريعة تخلّي النتائج أفضل

1. **ثبّت "seed"** لو الموديل بيدعم، أو استخدم نفس الـ reference image في Midjourney (`--sref`) — أهم حاجة للاتساق.
2. **انسخ نفس جملة الستايل حرفيًا** في كل برومبت:
   `stylized low-poly 3D, clay/plastic toy materials, rounded shapes, soft global illumination`
3. **متطلبش نصوص.** أي لافتة = "blank signage, no text". أضف النص في Figma/Photoshop بعدين.
4. **للأنيميشن/3D:** استخدم نفس البرومبت في **Meshy / Tripo / Rodin** لتوليد موديل 3D، أو **Blender + Mixamo** للحركة.
5. **للأصوات:** Suno / Udio لموسيقى "لو-fi عربي دافي".
6. **اتساق الشخصيات:** ولّد character sheet مرة واحدة (P5) واستخدمها reference لكل الصور.
7. **الخلفيات الشفافة:** زوّد `--no background, isolated on plain cream background` للأصول.

---

## 4) أول 5 صور تعملها بالترتيب

| # | الصورة | ليه الأول |
|---|---|---|
| 1 | P1 Key Art | دي اللي هتبيع اللعبة في الإعلان |
| 2 | P6 الشارع | بتحدد شكل العالم كله |
| 3 | P2 الكافيه | بتحدد شكل اللعب الفعلي |
| 4 | P5 الشخصيات | بتحدد هوية اللاعبين |
| 5 | P8 الواجهة | بتحدد إحساس اللعب |
