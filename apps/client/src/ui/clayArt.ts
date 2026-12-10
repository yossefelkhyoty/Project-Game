import type { BusinessType, RoleId } from "@mashro3/shared/types";

export function renderCharacterSvg(slotIdx: number, role: RoleId = "manager"): string {
  const hairColors = ["#2d1d16", "#1e1614", "#4a2e1d", "#2c1e16"];
  const skinColors = ["#e8b58b", "#d99d73", "#f0c29a", "#dfaa80"];
  const outfitColors: Record<RoleId, string> = {
    manager: "#c85b35",
    marketing: "#68b5a4",
    ops: "#e4ad3f",
    finance: "#ee7657",
  };
  const accent = outfitColors[role];
  const hair = hairColors[slotIdx % hairColors.length];
  const skin = skinColors[slotIdx % skinColors.length];
  const hasCrown = slotIdx < 2;

  return `
    <svg width="112" height="148" viewBox="0 0 112 148" style="filter:drop-shadow(0 8px 10px rgba(72,34,14,0.22));">
      <!-- Body / Tunic -->
      <rect x="34" y="76" width="44" height="50" rx="16" fill="#fbf3e4" stroke="#d5b892" stroke-width="2"/>
      <rect x="38" y="88" width="36" height="10" rx="5" fill="${accent}"/>
      <!-- Decorative collar -->
      <path d="M40 76 Q56 90 72 76" fill="none" stroke="#e5b04a" stroke-width="6" stroke-linecap="round"/>
      <!-- Arms -->
      <rect x="20" y="78" width="15" height="32" rx="7.5" fill="${skin}" transform="rotate(${slotIdx === 0 ? -24 : 8} 27 84)"/>
      <rect x="77" y="78" width="15" height="32" rx="7.5" fill="${skin}" transform="rotate(${slotIdx === 0 ? 18 : -8} 84 84)"/>
      <!-- Legs -->
      <rect x="40" y="122" width="12" height="20" rx="6" fill="${skin}"/>
      <rect x="60" y="122" width="12" height="20" rx="6" fill="${skin}"/>
      <rect x="38" y="136" width="16" height="8" rx="4" fill="#9a5c38"/>
      <rect x="58" y="136" width="16" height="8" rx="4" fill="#9a5c38"/>
      <!-- Head -->
      <circle cx="56" cy="48" r="28" fill="${skin}"/>
      <!-- Hair -->
      <path d="M26 48 Q26 16 56 16 Q86 16 86 48 L86 64 Q78 64 76 50 Q74 34 56 34 Q38 34 36 50 Q34 64 26 64 Z" fill="${hair}"/>
      ${
        hasCrown
          ? `<rect x="30" y="29" width="52" height="7" rx="3.5" fill="#e6b148"/>
             <circle cx="56" cy="32.5" r="4" fill="#46b8ac"/>`
          : `<path d="M31 32 Q56 18 81 32 Q68 24 56 26 Q42 24 31 32 Z" fill="${hair}"/>`
      }
      <!-- Eyes & Smile -->
      <circle cx="45" cy="51" r="4.2" fill="#231814"/>
      <circle cx="67" cy="51" r="4.2" fill="#231814"/>
      <circle cx="46.4" cy="49.5" r="1.4" fill="#fff"/>
      <circle cx="68.4" cy="49.5" r="1.4" fill="#fff"/>
      <circle cx="38" cy="57" r="4" fill="#f29b82" opacity="0.55"/>
      <circle cx="74" cy="57" r="4" fill="#f29b82" opacity="0.55"/>
      <path d="M47 61 Q56 69 65 61" fill="none" stroke="#85452a" stroke-width="3" stroke-linecap="round"/>
    </svg>
  `;
}

export function renderShopPreviewSvg(biz: Exclude<BusinessType, "empty">): string {
  if (biz === "cafe") {
    return `
      <svg width="160" height="136" viewBox="0 0 160 136">
        <polygon points="80,108 140,84 80,60 20,84" fill="#d9b997"/>
        <polygon points="80,114 140,90 140,84 80,108" fill="#b48a63"/>
        <polygon points="80,114 20,90 20,84 80,108" fill="#c79e76"/>
        <rect x="42" y="34" width="76" height="48" rx="6" fill="#eed0ae" stroke="#c88e64" stroke-width="2"/>
        <rect x="40" y="24" width="80" height="16" rx="6" fill="#d5714c"/>
        <!-- Striped awning -->
        <path d="M36 46 L124 46 L130 58 L30 58 Z" fill="#e66b4f"/>
        <rect x="46" y="46" width="12" height="12" fill="#fbf1df"/>
        <rect x="74" y="46" width="12" height="12" fill="#fbf1df"/>
        <rect x="102" y="46" width="12" height="12" fill="#fbf1df"/>
        <!-- Door & warm windows -->
        <rect x="70" y="58" width="20" height="24" rx="4" fill="#8b5232"/>
        <rect x="48" y="61" width="16" height="15" rx="3" fill="#ffe19c"/>
        <rect x="96" y="61" width="16" height="15" rx="3" fill="#ffe19c"/>
        <!-- Coffee cup badge -->
        <circle cx="80" cy="32" r="10" fill="#fbf1df"/>
        <text x="80" y="36" font-size="11" text-anchor="middle">☕</text>
      </svg>
    `;
  }
  if (biz === "supermarket") {
    return `
      <svg width="160" height="136" viewBox="0 0 160 136">
        <polygon points="80,108 140,84 80,60 20,84" fill="#cbe0da"/>
        <polygon points="80,114 140,90 140,84 80,108" fill="#9bb8b1"/>
        <polygon points="80,114 20,90 20,84 80,108" fill="#b1ccc5"/>
        <rect x="42" y="34" width="76" height="48" rx="6" fill="#84cbbd" stroke="#4f998b" stroke-width="2"/>
        <rect x="40" y="24" width="80" height="14" rx="5" fill="#5da99a"/>
        <path d="M36 46 L124 46 L128 57 L32 57 Z" fill="#469687"/>
        <rect x="46" y="46" width="12" height="11" fill="#fbf1df"/>
        <rect x="74" y="46" width="12" height="11" fill="#fbf1df"/>
        <rect x="102" y="46" width="12" height="11" fill="#fbf1df"/>
        <rect x="46" y="60" width="28" height="20" rx="3" fill="#fff0bc"/>
        <rect x="86" y="59" width="22" height="23" rx="3" fill="#487c73"/>
        <rect x="64" y="26" width="32" height="11" rx="4" fill="#fbf1df"/>
        <!-- Produce crate -->
        <rect x="34" y="75" width="20" height="10" rx="2" fill="#c78349"/>
        <circle cx="39" cy="74" r="3" fill="#e65843"/>
        <circle cx="45" cy="74" r="3" fill="#f0bd3e"/>
        <circle cx="50" cy="74" r="3" fill="#6ab352"/>
      </svg>
    `;
  }
  if (biz === "gaming") {
    return `
      <svg width="160" height="136" viewBox="0 0 160 136">
        <polygon points="80,108 140,84 80,60 20,84" fill="#5d667e"/>
        <polygon points="80,114 140,90 140,84 80,108" fill="#3a4054"/>
        <polygon points="80,114 20,90 20,84 80,108" fill="#495066"/>
        <rect x="42" y="34" width="76" height="48" rx="8" fill="#2b3348" stroke="#4be8ff" stroke-width="2.5"/>
        <rect x="44" y="24" width="72" height="13" rx="5" fill="#1e2436" stroke="#f26b5b" stroke-width="2"/>
        <rect x="48" y="55" width="22" height="24" rx="4" fill="#4d62d9" stroke="#53f3ff" stroke-width="2"/>
        <rect x="90" y="55" width="22" height="24" rx="4" fill="#4d62d9" stroke="#53f3ff" stroke-width="2"/>
        <rect x="73" y="56" width="14" height="26" rx="3" fill="#ff8469"/>
        <text x="80" y="34" font-size="13" text-anchor="middle">🎮</text>
      </svg>
    `;
  }
  const emoji = biz === "bakery" ? "🥐" : "📚";
  const bg = biz === "bakery" ? "#e9ad49" : "#6ca898";
  return `
    <svg width="160" height="136" viewBox="0 0 160 136">
      <polygon points="80,108 140,84 80,60 20,84" fill="#d9b997"/>
      <rect x="42" y="36" width="76" height="46" rx="8" fill="#f3dcc1" stroke="${bg}" stroke-width="3"/>
      <rect x="38" y="45" width="84" height="13" rx="4" fill="${bg}"/>
      <rect x="68" y="60" width="24" height="22" rx="4" fill="#825032"/>
      <circle cx="80" cy="30" r="14" fill="#fbf1df" stroke="${bg}" stroke-width="2.5"/>
      <text x="80" y="35" font-size="16" text-anchor="middle">${emoji}</text>
    </svg>
  `;
}

export function renderRoleCardArtSvg(role: RoleId): string {
  if (role === "manager") {
    return `
      <svg width="96" height="84" viewBox="0 0 96 84" style="filter:drop-shadow(0 5px 8px rgba(60,20,8,0.25));">
        <rect x="20" y="14" width="44" height="58" rx="7" fill="#c78350" stroke="#96562e" stroke-width="2"/>
        <rect x="25" y="21" width="34" height="45" rx="4" fill="#fbf3e3"/>
        <rect x="33" y="9" width="18" height="9" rx="4" fill="#d2b695"/>
        <!-- Tie -->
        <polygon points="70,22 78,22 76,30 82,62 74,72 66,62 72,30" fill="#8b3b22" stroke="#e49464" stroke-width="1.5"/>
        <!-- Pencil -->
        <rect x="10" y="34" width="8" height="34" rx="3" fill="#f2bd48" transform="rotate(-24 14 50)"/>
      </svg>
    `;
  }
  if (role === "marketing") {
    return `
      <svg width="96" height="84" viewBox="0 0 96 84" style="filter:drop-shadow(0 5px 8px rgba(20,56,50,0.22));">
        <rect x="18" y="18" width="32" height="52" rx="7" fill="#3a4c50" stroke="#263437" stroke-width="2" transform="rotate(-8 34 44)"/>
        <rect x="22" y="24" width="24" height="40" rx="4" fill="#cceae3" transform="rotate(-8 34 44)"/>
        <!-- Ring light tripod -->
        <line x1="68" y1="44" x2="58" y2="74" stroke="#2d3e40" stroke-width="4" stroke-linecap="round"/>
        <line x1="68" y1="44" x2="78" y2="74" stroke="#2d3e40" stroke-width="4" stroke-linecap="round"/>
        <circle cx="68" cy="28" r="16" fill="none" stroke="#ffffff" stroke-width="6"/>
        <circle cx="68" cy="28" r="12" fill="none" stroke="#a6ece0" stroke-width="2"/>
      </svg>
    `;
  }
  if (role === "ops") {
    return `
      <svg width="96" height="84" viewBox="0 0 96 84" style="filter:drop-shadow(0 5px 8px rgba(72,48,10,0.22));">
        <polygon points="48,40 78,28 78,60 48,74" fill="#c79158"/>
        <polygon points="48,40 18,28 18,60 48,74" fill="#d9a56b"/>
        <polygon points="48,14 78,28 48,40 18,28" fill="#9a6838"/>
        <polygon points="48,22 68,14 82,24 62,32" fill="#e5b982"/>
        <polygon points="48,22 28,14 14,24 34,32" fill="#e5b982"/>
        <rect x="38" y="18" width="20" height="16" rx="2" fill="#f3d2a2"/>
      </svg>
    `;
  }
  return `
    <svg width="96" height="84" viewBox="0 0 96 84" style="filter:drop-shadow(0 5px 8px rgba(72,24,12,0.24));">
      <!-- Cash Register -->
      <rect x="14" y="42" width="52" height="24" rx="5" fill="#f49d80" stroke="#bf5c3e" stroke-width="2"/>
      <rect x="18" y="24" width="44" height="20" rx="5" fill="#f7b198"/>
      <rect x="26" y="12" width="24" height="14" rx="3" fill="#fbf3e3"/>
      <rect x="22" y="54" width="36" height="12" rx="3" fill="#e17c5e"/>
      <!-- Calculator -->
      <rect x="64" y="44" width="22" height="28" rx="4" fill="#fbd2b8" stroke="#c87453" stroke-width="1.5"/>
      <rect x="68" y="48" width="14" height="6" rx="2" fill="#688d86"/>
    </svg>
  `;
}

export function renderEmptyPlotPreviewSvg(): string {
  return `
    <svg width="110" height="72" viewBox="0 0 110 72">
      <polygon points="55,62 98,42 55,22 12,42" fill="#e8c395" stroke="#c78e59" stroke-width="2"/>
      <polyline points="14,42 55,60 96,42 55,24 14,42" fill="none" stroke="#996136" stroke-width="2.5" stroke-dasharray="6 4"/>
      <circle cx="84" cy="24" r="9" fill="#69a84f"/>
      <rect x="82" y="29" width="4" height="14" fill="#8b5938"/>
    </svg>
  `;
}
