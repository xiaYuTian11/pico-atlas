/**
 * 为尚未有 .webp 位图的卡片与新分区生成「温暖水彩纸底 (#FFFDF8) + 柔和手绘风」矢量 SVG。
 * 优先级低于 .webp/.png：未来 GPU 跑完 SD1.5 出图后会自动覆盖 SVG，零代码改动。
 *
 * 用法：node tools/gen_svg_illustrations.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const CARDS = [
  ...JSON.parse(fs.readFileSync('src/content/cards-auto.json', 'utf8')),
  ...JSON.parse(fs.readFileSync('src/content/cards.json', 'utf8')),
];
const merged = new Map();
for (const c of CARDS) merged.set(c.id, c);
const allCards = [...merged.values()];

const OUT_DIR = path.resolve(process.cwd(), 'public/media/images');
const SEC_DIR = path.join(OUT_DIR, 'section');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(SEC_DIR, { recursive: true });

const RASTER_EXT = ['.webp', '.png', '.jpg', '.jpeg'];
function hasRaster(basePath) {
  return RASTER_EXT.some((ext) => fs.existsSync(basePath + ext));
}

const SECTION_COLORS = {
  fruits: ['#FFE5D0', '#F5904A', '#FF785A'],
  vegetables: ['#E2F5E9', '#3F9B5F', '#7BC96F'],
  animals: ['#FFF2D6', '#E89B3C', '#D9713A'],
  food: ['#FFF6DA', '#F2A93B', '#E06B50'],
  kitchen: ['#FFEAD8', '#E87D55', '#6BA3BE'],
  daily: ['#F2EFEA', '#7A8C99', '#E6A15C'],
  furniture: ['#F6EBD8', '#B87D4B', '#6FA89C'],
  bath: ['#E3F3FB', '#4895D6', '#69C2C9'],
  appliance: ['#E6F1FA', '#5B8FD6', '#7A8BA6'],
  tech_study: ['#EFE9FA', '#7A68C4', '#4B8CE8'],
  vehicle: ['#E3F2FD', '#3C7DD9', '#F5904A'],
  toys: ['#FFEAF0', '#E86C8D', '#58B4E5'],
  body: ['#FFE9EE', '#F07D95', '#F5A66B'],
  emotion: ['#FFF5D6', '#F59E3E', '#62B6CB'],
  nature: ['#E4F6EC', '#4FA88B', '#F5A623'],
  clothing: ['#F3EBFB', '#9671D4', '#F07D9A'],
  roles: ['#FFF4DC', '#E08A3C', '#5C8ED6'],
  plants: ['#E4F6EA', '#4FA88B', '#F5B041'],
  places: ['#ECEAE6', '#7B8FA1', '#E88B5A'],
  poems: ['#E6F2FB', '#5B8FD6', '#F5A65B'],
  rhymes: ['#FFEAD9', '#F5855A', '#56A8D6'],
  stories: ['#FFEBF0', '#E87D90', '#60A88F'],
};

/** 针对高频日用品/家居/数码/家具/故事/童谣的精致手工矢量画面 */
function customArtwork(card, c1, c2) {
  const id = card.id;
  switch (id) {
    case 'wok':
    case 'frying-pan':
      return `<ellipse cx="148" cy="158" rx="68" ry="44" fill="#464A52" stroke="#2E2A26" stroke-width="5"/>
              <ellipse cx="148" cy="154" rx="52" ry="30" fill="#636872"/>
              <rect x="208" y="144" width="66" height="18" rx="9" transform="rotate(-14 208 144)" fill="#C97B42" stroke="#2E2A26" stroke-width="4"/>
              <circle cx="136" cy="152" r="10" fill="#FFD166"/><circle cx="158" cy="160" r="8" fill="#EF476F"/>`;
    case 'soup-pot':
    case 'rice-cooker':
      return `<rect x="86" cy="128" y="118" width="128" height="92" rx="22" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <path d="M84 128 H216 C210 92 190 84 150 84 C110 84 90 92 84 128Z" fill="${c2}" stroke="#2E2A26" stroke-width="5"/>
              <circle cx="150" cy="76" r="11" fill="#FFFDF8" stroke="#2E2A26" stroke-width="4"/>
              <path d="M68 142 H86 M214 142 H232" stroke="#2E2A26" stroke-width="6" stroke-linecap="round"/>`;
    case 'plate':
    case 'washbasin':
    case 'kitchen-basin':
      return `<ellipse cx="150" cy="156" rx="92" ry="62" fill="#FFFFFF" stroke="#2E2A26" stroke-width="5"/>
              <ellipse cx="150" cy="156" rx="62" ry="38" fill="${c1}" stroke="${c2}" stroke-width="4" stroke-dasharray="8 6"/>`;
    case 'chopsticks':
      return `<line x1="72" y1="212" x2="218" y2="78" stroke="#D18E54" stroke-width="11" stroke-linecap="round"/>
              <line x1="94" y1="224" x2="232" y2="96" stroke="#B8733B" stroke-width="11" stroke-linecap="round"/>`;
    case 'fork':
      return `<rect x="142" y="140" width="16" height="92" rx="8" fill="#A0AAB5" stroke="#2E2A26" stroke-width="4"/>
              <path d="M126 70 V126 C126 142 174 142 174 126 V70 M142 70 V124 M158 70 V124" fill="none" stroke="#8C97A4" stroke-width="7" stroke-linecap="round"/>`;
    case 'kettle':
    case 'thermos':
    case 'water-bottle':
      return `<rect x="108" y="96" width="84" height="128" rx="22" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="122" y="68" width="56" height="28" rx="10" fill="${c2}" stroke="#2E2A26" stroke-width="5"/>
              <circle cx="150" cy="156" r="22" fill="#FFFDF8" opacity="0.85"/>`;
    case 'sofa':
      return `<rect x="54" y="120" width="192" height="72" rx="20" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="44" y="142" width="32" height="66" rx="14" fill="${c2}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="224" y="142" width="32" height="66" rx="14" fill="${c2}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="68" y="164" width="164" height="44" rx="14" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="82" y="128" width="44" height="36" rx="10" fill="#FFFDF8" stroke="#2E2A26" stroke-width="3"/>`;
    case 'desk':
    case 'dining-table':
    case 'coffee-table':
      return `<rect x="48" y="124" width="204" height="24" rx="10" fill="#D89A63" stroke="#2E2A26" stroke-width="5"/>
              <rect x="68" y="148" width="16" height="78" rx="6" fill="#B57945" stroke="#2E2A26" stroke-width="4"/>
              <rect x="216" y="148" width="16" height="78" rx="6" fill="#B57945" stroke="#2E2A26" stroke-width="4"/>`;
    case 'wardrobe':
    case 'bookshelf':
    case 'shoe-cabinet':
      return `<rect x="74" y="64" width="152" height="170" rx="16" fill="#DEB384" stroke="#2E2A26" stroke-width="5"/>
              <line x1="150" y1="64" x2="150" y2="234" stroke="#2E2A26" stroke-width="4"/>
              <circle cx="136" cy="148" r="7" fill="#FFFDF8" stroke="#2E2A26" stroke-width="3"/>
              <circle cx="164" cy="148" r="7" fill="#FFFDF8" stroke="#2E2A26" stroke-width="3"/>`;
    case 'pillow':
    case 'quilt':
    case 'blanket':
      return `<rect x="58" y="102" width="184" height="106" rx="28" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="76" y="118" width="148" height="74" rx="20" fill="#FFFDF8" opacity="0.65" stroke="${c2}" stroke-width="4" stroke-dasharray="8 6"/>`;
    case 'phone':
    case 'tablet':
      return `<rect x="92" y="58" width="116" height="184" rx="24" fill="#3B4252" stroke="#2E2A26" stroke-width="5"/>
              <rect x="104" y="76" width="92" height="142" rx="14" fill="#BFE3F7"/>
              <circle cx="150" cy="230" r="6" fill="#ECEFF4"/>
              <circle cx="134" cy="134" r="14" fill="#FFE066"/><path d="M112 184 Q150 156 188 184" fill="#7BC96F"/>`;
    case 'headphones':
      return `<path d="M84 166 V142 A66 66 0 0 1 216 142 V166" fill="none" stroke="#2E2A26" stroke-width="14" stroke-linecap="round"/>
              <path d="M84 166 V142 A66 66 0 0 1 216 142 V166" fill="none" stroke="${c1}" stroke-width="8" stroke-linecap="round"/>
              <rect x="66" y="148" width="32" height="58" rx="16" fill="${c2}" stroke="#2E2A26" stroke-width="5"/>
              <rect x="202" y="148" width="32" height="58" rx="16" fill="${c2}" stroke="#2E2A26" stroke-width="5"/>`;
    case 'mouse':
      return `<rect x="102" y="76" width="96" height="146" rx="48" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <line x1="150" y1="76" x2="150" y2="138" stroke="#2E2A26" stroke-width="4"/>
              <rect x="142" y="96" width="16" height="26" rx="8" fill="${c2}" stroke="#2E2A26" stroke-width="3"/>`;
    case 'keyboard':
      return `<rect x="42" y="102" width="216" height="102" rx="16" fill="#E5E9F0" stroke="#2E2A26" stroke-width="5"/>
              <g fill="${c1}" stroke="#2E2A26" stroke-width="2">
                <rect x="58" y="118" width="24" height="20" rx="4"/><rect x="88" y="118" width="24" height="20" rx="4"/>
                <rect x="118" y="118" width="24" height="20" rx="4"/><rect x="148" y="118" width="24" height="20" rx="4"/>
                <rect x="178" y="118" width="24" height="20" rx="4"/><rect x="208" y="118" width="34" height="20" rx="4"/>
                <rect x="66" y="146" width="24" height="20" rx="4"/><rect x="96" y="146" width="24" height="20" rx="4"/>
                <rect x="126" y="146" width="24" height="20" rx="4"/><rect x="156" y="146" width="24" height="20" rx="4"/>
                <rect x="186" y="146" width="46" height="20" rx="4"/>
                <rect x="96" y="174" width="108" height="16" rx="6" fill="${c2}"/>
              </g>`;
    case 'toilet':
      return `<rect x="98" y="64" width="84" height="58" rx="14" fill="#FFFFFF" stroke="#2E2A26" stroke-width="5"/>
              <path d="M88 134 H212 C212 184 184 212 150 212 C116 212 88 184 88 134Z" fill="#FFFFFF" stroke="#2E2A26" stroke-width="5"/>
              <rect x="114" y="206" width="72" height="28" rx="10" fill="#E5EEF5" stroke="#2E2A26" stroke-width="4"/>`;
    case 'bathtub':
      return `<path d="M54 136 H246 C246 196 216 218 150 218 C84 218 54 196 54 136Z" fill="#FFFFFF" stroke="#2E2A26" stroke-width="5"/>
              <rect x="44" y="122" width="212" height="20" rx="10" fill="${c1}" stroke="#2E2A26" stroke-width="4"/>
              <circle cx="110" cy="112" r="14" fill="#BFE7FA" stroke="#5BB5E5" stroke-width="3"/>
              <circle cx="144" cy="104" r="18" fill="#BFE7FA" stroke="#5BB5E5" stroke-width="3"/>
              <circle cx="178" cy="112" r="12" fill="#BFE7FA" stroke="#5BB5E5" stroke-width="3"/>`;
    case 'showerhead':
    case 'faucet':
      return `<path d="M90 220 V110 A50 50 0 0 1 190 110 V126" fill="none" stroke="#8C97A4" stroke-width="18" stroke-linecap="round"/>
              <ellipse cx="190" cy="136" rx="28" ry="12" fill="${c1}" stroke="#2E2A26" stroke-width="4"/>
              <path d="M174 156 L166 184 M190 158 L190 190 M206 156 L214 184" stroke="#5BB5E5" stroke-width="6" stroke-linecap="round"/>`;
    case 'traffic-light':
      return `<rect x="110" y="54" width="80" height="176" rx="22" fill="#3B4252" stroke="#2E2A26" stroke-width="5"/>
              <circle cx="150" cy="96" r="20" fill="#FF595E" stroke="#2E2A26" stroke-width="3"/>
              <circle cx="150" cy="142" r="20" fill="#FFCA3A" stroke="#2E2A26" stroke-width="3"/>
              <circle cx="150" cy="188" r="20" fill="#52B788" stroke="#2E2A26" stroke-width="3"/>`;
    case 'towel':
      return `<rect x="84" y="82" width="132" height="142" rx="16" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <line x1="68" y1="82" x2="232" y2="82" stroke="#B57945" stroke-width="10" stroke-linecap="round"/>
              <line x1="84" y1="184" x2="216" y2="184" stroke="#FFFDF8" stroke-width="10"/>`;
    case 'mirror':
      return `<ellipse cx="150" cy="144" rx="68" ry="86" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
              <ellipse cx="150" cy="144" rx="52" ry="70" fill="#DFF2FD" stroke="#FFFFFF" stroke-width="4"/>
              <line x1="124" y1="106" x2="146" y2="86" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/>
              <line x1="120" y1="128" x2="162" y2="90" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>`;
    case 'fan':
      return `<circle cx="150" cy="126" r="64" fill="#FFFFFF" stroke="${c1}" stroke-width="6"/>
              <circle cx="150" cy="126" r="16" fill="${c2}" stroke="#2E2A26" stroke-width="4"/>
              <ellipse cx="150" cy="86" rx="14" ry="26" fill="${c1}" opacity="0.8"/>
              <ellipse cx="185" cy="146" rx="26" ry="14" transform="rotate(30 185 146)" fill="${c1}" opacity="0.8"/>
              <ellipse cx="115" cy="146" rx="26" ry="14" transform="rotate(-30 115 146)" fill="${c1}" opacity="0.8"/>
              <rect x="140" y="190" width="20" height="42" fill="#8C97A4"/><rect x="108" y="226" width="84" height="16" rx="8" fill="${c1}" stroke="#2E2A26" stroke-width="4"/>`;
    case 'pencil':
    case 'crayon':
      return `<g transform="rotate(-32 150 150)">
                <rect x="128" y="64" width="44" height="142" rx="8" fill="${c1}" stroke="#2E2A26" stroke-width="5"/>
                <polygon points="128,206 172,206 150,246" fill="#F4D3A1" stroke="#2E2A26" stroke-width="5"/>
                <polygon points="143,234 157,234 150,246" fill="#2E2A26"/>
                <rect x="128" y="54" width="44" height="22" rx="8" fill="#F28482" stroke="#2E2A26" stroke-width="4"/>
              </g>`;
    default:
      return null;
  }
}

function buildSvg(title, emoji, bgTint, c1, c2, artNode) {
  const safeEmoji = (emoji || '🖼️').replace(/[<>&]/g, '');
  const body =
    artNode ??
    `<circle cx="150" cy="145" r="88" fill="${bgTint}" stroke="${c1}" stroke-width="4" stroke-dasharray="10 8"/>
     <circle cx="96" cy="96" r="16" fill="${c2}" opacity="0.22"/>
     <circle cx="212" cy="196" r="22" fill="${c1}" opacity="0.2"/>
     <text x="150" y="168" font-size="112" text-anchor="middle" dominant-baseline="middle"
       font-family="'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif">${safeEmoji}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">
  <rect width="300" height="300" rx="28" fill="#FFFDF8"/>
  <ellipse cx="150" cy="244" rx="82" ry="14" fill="rgba(120,90,60,0.10)"/>
  ${body}
  <title>${title.replace(/[<>&]/g, '')}</title>
</svg>\n`;
}

let generatedCards = 0;
for (const c of allCards) {
  const needsImg = ['object', 'poem', 'story', 'part_to_whole'].includes(c.type);
  if (!needsImg) continue;
  const base = path.join(OUT_DIR, c.id);
  if (hasRaster(base)) continue;
  const [bgTint, c1, c2] = SECTION_COLORS[c.section] ?? ['#FFF4E8', '#F5904A', '#4FA88B'];
  const custom = customArtwork(c, c1, c2);
  const svg = buildSvg(c.zh, c.emoji, bgTint, c1, c2, custom);
  fs.writeFileSync(base + '.svg', svg, 'utf8');
  generatedCards++;
}

// 补齐缺失的分区图标 SVG
const SECTIONS_FILE = fs.readFileSync('src/content/sections.ts', 'utf8');
const secPairs = [...SECTIONS_FILE.matchAll(/id:\s*'([a-z0-9_]+)'[^}]+zh:\s*'([^']+)'[^}]+icon:\s*'([^']+)'/g)];
let generatedSecs = 0;
for (const [, id, zh, icon] of secPairs) {
  const base = path.join(SEC_DIR, id);
  if (hasRaster(base)) continue;
  const [bgTint, c1, c2] = SECTION_COLORS[id] ?? ['#FFF4E8', '#F5904A', '#4FA88B'];
  const svg = buildSvg(zh, icon, bgTint, c1, c2, null);
  fs.writeFileSync(base + '.svg', svg, 'utf8');
  generatedSecs++;
}

console.log(`已补齐绘本暖纸风 SVG：卡片 ${generatedCards} 张，分区图标 ${generatedSecs} 个`);
