// The two big moments' pictures, drawn for Game Night: a goat (козёл) for the
// player who lost the match and a fish (рыба) for a blocked round.

export const GOAT_SVG = `<svg class="kz-goat-svg" viewBox="0 0 220 220" aria-hidden="true">
  <g stroke="#3a2a1c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M78 62 C60 30 38 22 22 34 C40 34 54 46 62 72" fill="#d8c29a"/>
    <path d="M142 62 C160 30 182 22 198 34 C180 34 166 46 158 72" fill="#d8c29a"/>
    <path d="M70 84 C44 78 22 86 12 100 C30 108 52 106 72 98 Z" fill="#efe8da"/>
    <path d="M150 84 C176 78 198 86 208 100 C190 108 168 106 148 98 Z" fill="#efe8da"/>
    <path d="M24 98 C36 101 50 101 62 97" fill="none" stroke="#e7a9a0" stroke-width="4"/>
    <path d="M196 98 C184 101 170 101 158 97" fill="none" stroke="#e7a9a0" stroke-width="4"/>
    <path d="M110 52 C146 52 162 78 160 108 C158 140 140 164 110 168 C80 164 62 140 60 108 C58 78 74 52 110 52 Z" fill="#f6f1e6"/>
    <path d="M110 168 C96 168 92 182 98 196 C102 206 108 212 110 214 C112 212 118 206 122 196 C128 182 124 168 110 168 Z" fill="#e9e1cf"/>
    <ellipse cx="110" cy="146" rx="30" ry="22" fill="#eac8b6"/>
  </g>
  <path d="M88 64 C96 58 104 56 110 60 C116 56 124 58 132 64 C124 70 116 72 110 70 C104 72 96 70 88 64 Z" fill="#e3d6bd"/>
  <g>
    <ellipse cx="88" cy="104" rx="14" ry="11" fill="#fff" stroke="#3a2a1c" stroke-width="4"/>
    <ellipse cx="132" cy="104" rx="14" ry="11" fill="#fff" stroke="#3a2a1c" stroke-width="4"/>
    <rect x="80" y="101" width="16" height="6" rx="3" fill="#2a1c12"/>
    <rect x="124" y="101" width="16" height="6" rx="3" fill="#2a1c12"/>
    <path d="M74 90 L98 94" stroke="#3a2a1c" stroke-width="4" stroke-linecap="round"/>
    <path d="M146 90 L122 94" stroke="#3a2a1c" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="100" cy="142" rx="4" ry="5" fill="#7a4a3a"/>
    <ellipse cx="120" cy="142" rx="4" ry="5" fill="#7a4a3a"/>
    <path d="M100 156 C106 161 114 161 120 156" fill="none" stroke="#7a4a3a" stroke-width="4" stroke-linecap="round"/>
  </g>
</svg>`;

export const FISH_SVG = `<svg class="kz-fish-svg" viewBox="0 0 260 150" aria-hidden="true">
  <g stroke="#0d2a3a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M196 75 L250 28 C244 52 244 98 250 122 Z" fill="#ff9f43"/>
    <path d="M108 30 C120 8 150 6 166 24 Z" fill="#ffb86b"/>
    <path d="M118 118 C128 138 150 140 160 126 Z" fill="#ffb86b"/>
    <path d="M20 75 C40 26 120 14 168 36 C186 44 200 60 204 75 C200 90 186 106 168 114 C120 136 40 124 20 75 Z" fill="#4cc9f0"/>
  </g>
  <g fill="none" stroke="#2a9fc7" stroke-width="4" stroke-linecap="round">
    <path d="M96 56 C104 64 104 86 96 94"/><path d="M120 50 C130 62 130 88 120 100"/><path d="M144 52 C154 64 154 86 144 98"/>
  </g>
  <circle cx="56" cy="66" r="13" fill="#fff" stroke="#0d2a3a" stroke-width="5"/>
  <circle cx="58" cy="66" r="6" fill="#0d2a3a"/>
  <path d="M28 88 C34 92 40 92 46 88" fill="none" stroke="#0d2a3a" stroke-width="5" stroke-linecap="round"/>
</svg>`;
