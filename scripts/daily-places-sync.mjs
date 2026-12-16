import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = process.env.HOMNAYANGI_REPO_DIR
  ? path.resolve(process.env.HOMNAYANGI_REPO_DIR)
  : path.resolve(SCRIPT_DIR, '..');
const DATA_JS_PATH = path.join(REPO_DIR, 'data.js');
const DETAILS_DIR = path.join(REPO_DIR, 'details');
const STATE_PATH = path.join(REPO_DIR, 'data', 'sync-state.json');
const REPORT_PATH = path.join(REPO_DIR, 'data', 'last-sync-report.md');

const PLACES_API_BASE = (process.env.GOOGLE_PLACES_API_BASE || 'https://places.googleapis.com/v1').replace(/\/$/, '');
const PHOTON_API_BASE = (process.env.OSM_PHOTON_BASE || 'https://photon.komoot.io').replace(/\/$/, '');
const NOMINATIM_API_BASE = (process.env.OSM_NOMINATIM_BASE || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
const OSM_USER_AGENT = 'homnayangi-saigon-sync/2.0 (https://github.com/ngoctam169/homnayangi)';
const NOMINATIM_DELAY_MS = Math.max(0, Number(process.env.OSM_DELAY_MS ?? 1100));

const API_KEY = (process.env.GOOGLE_PLACES_API_KEY || '').trim();
const SYNC_ENGINE = (process.env.SYNC_ENGINE || (API_KEY ? 'google-places' : 'osm-free')).trim();
const BATCH_SIZE = Math.max(1, Math.min(50, Number(process.env.SYNC_BATCH_SIZE) || (SYNC_ENGINE === 'osm-free' ? 20 : 15)));
const MAX_NEW_PER_RUN = Math.max(0, Math.min(15, Number(process.env.SYNC_MAX_NEW) || (SYNC_ENGINE === 'osm-free' ? 8 : 2)));
const MAX_BILLABLE_CALLS = Math.max(1, Math.min(50, Number(process.env.SYNC_MAX_CALLS) || 20));
const DRY_RUN = process.env.SYNC_DRY_RUN === 'true' || process.argv.includes('--dry-run');
const FORCED_DISTRICT = (process.env.SYNC_DISCOVER_DISTRICT || '').trim();

export const ROTATING_DISTRICTS = [
  { name: 'Quận 1', slug: 'quan-1', lat: 10.7757, lng: 106.7004, query: 'nhà hàng hẹn hò bistro steak ốc ngon Quận 1 TP.HCM' },
  { name: 'Quận 3', slug: 'quan-3', lat: 10.7812, lng: 106.6889, query: 'nhà hàng hẹn hò bistro beefsteak pasta hủ tiếu Quận 3 TP.HCM' },
  { name: 'Quận 4', slug: 'quan-4', lat: 10.7615, lng: 106.7025, query: 'quán ốc ngon nướng sushi bistro hẹn hò Quận 4 TP.HCM' },
  { name: 'Quận 5', slug: 'quan-5', lat: 10.7545, lng: 106.6665, query: 'nhà hàng dimsum lẩu hủ tiếu cơm gà hẹn hò Quận 5 TP.HCM' },
  { name: 'Quận 6', slug: 'quan-6', lat: 10.7478, lng: 106.6388, query: 'nhà hàng dimsum sushi nướng chay hẹn hò Quận 6 TP.HCM' },
  { name: 'Quận 7', slug: 'quan-7', lat: 10.7315, lng: 106.7155, query: 'nhà hàng hẹn hò Phú Mỹ Hưng steak bistro nướng hàn Quận 7 TP.HCM' },
  { name: 'Quận 8', slug: 'quan-8', lat: 10.7365, lng: 106.6625, query: 'quán ăn ngon lẩu nướng ốc hủ tiếu Quận 8 TP.HCM' },
  { name: 'Quận 10', slug: 'quan-10', lat: 10.7712, lng: 106.6695, query: 'nhà hàng hẹn hò gà rán hàn quốc steak lẩu ốc nướng Quận 10 TP.HCM' },
  { name: 'Quận 11', slug: 'quan-11', lat: 10.7635, lng: 106.6525, query: 'nhà hàng dimsum sủi cảo lẩu nướng hẹn hò Quận 11 TP.HCM' },
  { name: 'Quận 12', slug: 'quan-12', lat: 10.8635, lng: 106.6455, query: 'quán ăn ngon gà nướng lẩu nướng ốc cafe Quận 12 TP.HCM' },
  { name: 'Bình Thạnh', slug: 'binh-thanh', lat: 10.8032, lng: 106.7128, query: 'nhà hàng hẹn hò sushi nướng đồ hàn rooftop Quận Bình Thạnh TP.HCM' },
  { name: 'Phú Nhuận', slug: 'phu-nhuan', lat: 10.7992, lng: 106.6845, query: 'nhà hàng hẹn hò steak sushi dimsum rooftop Quận Phú Nhuận TP.HCM' },
  { name: 'Gò Vấp', slug: 'go-vap', lat: 10.8315, lng: 106.6712, query: 'nhà hàng hẹn hò steak tiệm nướng chill bánh mì chảo Quận Gò Vấp TP.HCM' },
  { name: 'Tân Bình', slug: 'tan-binh', lat: 10.7995, lng: 106.6535, query: 'nhà hàng hẹn hò sushi nướng lẩu bún bò mì quảng Quận Tân Bình TP.HCM' },
  { name: 'Tân Phú', slug: 'tan-phu', lat: 10.7935, lng: 106.6255, query: 'nhà hàng hẹn hò nướng lẩu steak Quận Tân Phú TP.HCM' },
  { name: 'Bình Tân', slug: 'binh-tan', lat: 10.7475, lng: 106.6125, query: 'nhà hàng hẹn hò khu Tên Lửa sushi lẩu nướng Quận Bình Tân TP.HCM' },
  { name: 'Thảo Điền', slug: 'thao-dien', lat: 10.8045, lng: 106.7345, query: 'nhà hàng hẹn hò lãng mạn bistro wine bar ven sông Thảo Điền TP.HCM' },
  { name: 'Thủ Đức', slug: 'thu-duc', lat: 10.8295, lng: 106.7425, query: 'nhà hàng hẹn hò Gigamall Estella Place lẩu nướng cafe TP. Thủ Đức TP.HCM' },
  { name: 'Trung Sơn', slug: 'trung-son', lat: 10.7335, lng: 106.6895, query: 'quán ăn ngon steak lẩu nướng ốc cafe KDC Trung Sơn TP.HCM' },
];

const OSM_DISCOVERY_KEYWORDS = [
  'phở', 'bún bò', 'hủ tiếu', 'cơm tấm', 'bánh mì', 'bánh xèo', 'bánh cuốn', 'bánh canh',
  'bún đậu', 'bún chả', 'bún riêu', 'mì quảng', 'ốc', 'hải sản', 'lẩu', 'nướng',
  'tiệm nướng', 'bò né', 'bbq', 'steak', 'bistro', 'pizza', 'pasta', 'burger',
  'sushi', 'ramen', 'dimsum', 'thai', 'korean', 'chay', 'chè', 'bakery', 'rooftop', 'cocktail',
];

export const BUCKET_SLUGS = Object.fromEntries(ROTATING_DISTRICTS.map((d) => [d.name, d.slug]));

const NON_DATE_BLOCKLIST =
  /\b(cơm bình dân|cơm văn phòng|cơm tấm bình dân|cơm trưa|căn tin|canteen|quán nhậu|bia hơi|lẩu dê|vú dê|kfc|lotteria|jollibee|mcdonald|burger king|domino|pizza hut|popeyes|texas chicken|trà sữa mang đi|cà phê mang đi|highlands|phúc long|trung nguyên|passio|circle k|gs25|familymart|7-eleven|winmart|bách hóa xanh|79k)\b/i;

const GENERIC_NAME_RE = /^(restaurant|cafe|café|coffee|quán ăn|nhà hàng|quán cafe|quán cà phê|cà phê|tiệm ăn|bar|pub|kitchen|food|bánh canh cua|bánh canh|hủ tiếu|hủ tiếu nam vang|phở|phở bò|bún bò|bún bò huế|cơm tấm|bánh mì|bún riêu|lẩu|quán nướng|quán ốc)$/i;

const CUISINE_IMG_POOLS = {
  steak: [
    'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1558030006-450675393462?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=720&q=80',
  ],
  pastaBurger: [
    'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=720&q=80',
  ],
  seafoodStreet: [
    'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=720&q=80',
  ],
  sushi: [
    'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=720&q=80',
  ],
  bbq: [
    'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=720&q=80',
  ],
  hotpot: [
    'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=720&q=80',
  ],
  dimsum: [
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=720&q=80',
  ],
  thaiViet: [
    'https://images.unsplash.com/photo-1559314809-0d155014e29e?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=720&q=80',
  ],
  cafeDessert: [
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=720&q=80',
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=720&q=80',
  ],
};

function pickCuisinePhoto(name, category, seed = 0) {
  const hay = `${name} ${category}`.toLowerCase();
  let pool = CUISINE_IMG_POOLS.thaiViet;
  if (/ốc|hải sản vỉa hè/i.test(hay)) pool = CUISINE_IMG_POOLS.seafoodStreet;
  else if (/bánh|dessert|bingsu|bakery|cafe|café|coffee|rooftop|lounge|trà sữa|tiệm trà/i.test(hay)) pool = CUISINE_IMG_POOLS.cafeDessert;
  else if (/ramen|udon|lẩu|hotpot|shabu/i.test(hay)) pool = CUISINE_IMG_POOLS.hotpot;
  else if (/sushi|sashimi|izakaya|nhật/i.test(hay)) pool = CUISINE_IMG_POOLS.sushi;
  else if (/burger|mì ý|pasta|pizza|brunch|italian/i.test(hay)) pool = CUISINE_IMG_POOLS.pastaBurger;
  else if (/steak|bít tết|bánh mì chảo|wine|bistro|âu|french/i.test(hay)) pool = CUISINE_IMG_POOLS.steak;
  else if (/dimsum|trung hoa|quảng đông|chinese/i.test(hay)) pool = CUISINE_IMG_POOLS.dimsum;
  else if (/nướng|bbq|yakiniku|hàn quốc|korean/i.test(hay)) pool = CUISINE_IMG_POOLS.bbq;
  return pool[Math.abs(seed) % pool.length];
}

const DETAIL_FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'rating',
  'userRatingCount',
  'businessStatus',
  'regularOpeningHours.weekdayDescriptions',
  'priceRange',
  'priceLevel',
  'googleMapsUri',
  'reviews',
].join(',');

const DISCOVERY_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.businessStatus',
  'places.regularOpeningHours.weekdayDescriptions',
  'places.priceRange',
  'places.priceLevel',
  'places.googleMapsUri',
  'places.reviews',
].join(',');

const sleep = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

export function extractPlaceIdFromUrl(url) {
  const m = String(url || '').match(/!19s(ChIJ[A-Za-z0-9_-]+)/);
  return m ? m[1] : '';
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeText(s) {
  return String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function stripVenuePrefix(name) {
  return normalizeText(name)
    .replace(/^(nhà hàng|quán ăn|quán|tiệm|cửa hàng|the)\s+/i, '')
    .replace(/[-–—|,].*$/, '')
    .trim();
}

export function cleanFormattedAddress(addr) {
  return String(addr || '')
    .replace(/\u00D0/g, 'Đ')
    .replace(/\u00F0/g, 'đ')
    .replace(/,\s*(?:Việt Nam|Vietnam)$/i, '')
    .replace(/,\s*\d{5,6}(?=,|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectDistrictFromAddress(address) {
  const s = normalizeText(address);
  if (/thảo điền/i.test(s)) return 'Thảo Điền';
  if (/trung sơn/i.test(s)) return 'Trung Sơn';
  const explicit = [
    ['Quận 1', /quận 1\b|q\.?\s*1\b|district 1\b/i],
    ['Quận 3', /quận 3\b|q\.?\s*3\b|district 3\b/i],
    ['Quận 4', /quận 4\b|q\.?\s*4\b|district 4\b/i],
    ['Quận 5', /quận 5\b|q\.?\s*5\b|district 5\b/i],
    ['Quận 6', /quận 6\b|q\.?\s*6\b|district 6\b/i],
    ['Quận 7', /quận 7\b|q\.?\s*7\b|district 7\b/i],
    ['Quận 8', /quận 8\b|q\.?\s*8\b|district 8\b/i],
    ['Quận 10', /quận 10\b|q\.?\s*10\b|district 10\b/i],
    ['Quận 11', /quận 11\b|q\.?\s*11\b|district 11\b/i],
    ['Quận 12', /quận 12\b|q\.?\s*12\b|district 12\b/i],
    ['Bình Thạnh', /bình thạnh/i],
    ['Phú Nhuận', /phú nhuận/i],
    ['Gò Vấp', /gò vấp/i],
    ['Tân Bình', /tân bình/i],
    ['Tân Phú', /tân phú/i],
    ['Bình Tân', /bình tân/i],
    ['Thủ Đức', /thủ đức/i],
  ].find(([, re]) => re.test(s));
  if (explicit) return explicit[0];

  // Fallback mapping for 2025-2026 merged HCMC ward names used in OpenStreetMap
  const byWard = [
    ['Quận 1', /phường sài gòn|phường tân định|phường bến thành|phường bến nghé|phường đa kao|phường cầu ông lãnh|phường nguyễn thái bình|phường nguyễn cư trinh|phường phạm ngũ lão/i],
    ['Quận 3', /phường xuân hòa|phường bàn cờ|phường nhiêu lộc|phường võ thị sáu/i],
    ['Quận 4', /phường xóm chiếu|phường khánh hội|phường vĩnh hội/i],
    ['Quận 5', /phường chợ quán|phường an đông|phường chợ lớn/i],
    ['Quận 6', /phường bình tây|phường bình tiên|phường bình phú|phường phú lâm/i],
    ['Quận 7', /phường tân thuận|phường phú thuận|phường tân mỹ|phường tân hưng|phường tân phong|phường tân kiểng/i],
    ['Quận 8', /phường chánh hưng|phường bình đông|phường phú định/i],
    ['Quận 10', /phường diên hồng|phường vườn lài|phường hòa hưng/i],
    ['Quận 11', /phường minh phụng|phường bình thới|phường hòa bình|phường phú thọ\b/i],
    ['Quận 12', /phường đông hưng thuận|phường trung mỹ tây|phường tân thới hiệp|phường thới an|phường an phú đông|phường hiệp thành|phường thạnh lộc|phường tân chánh hiệp/i],
    ['Bình Thạnh', /phường gia định|phường bình lợi trung|phường thạnh mỹ tây|phường bình quới/i],
    ['Phú Nhuận', /phường đức nhuận|phường cầu kiệu/i],
    ['Gò Vấp', /phường hạnh thông|phường an nhơn|phường thông tây hội|phường an hội/i],
    ['Tân Bình', /phường tân sơn hòa|phường tân sơn nhất|phường tân hòa|phường bảy hiền|phường tân sơn\b/i],
    ['Tân Phú', /phường tây thạnh|phường tân sơn nhì|phường phú thọ hòa|phường phú thạnh/i],
    ['Bình Tân', /phường an lạc|phường tân tạo|phường bình trị đông|phường bình hưng hòa/i],
    ['Thủ Đức', /phường an khánh|phường an phú|phường hiệp bình|phường tam bình|phường linh xuân|phường bình trưng|phường cát lái|phường bình thọ|phường linh đông/i],
  ].find(([, re]) => re.test(s));
  return byWard ? byWard[0] : '';
}

function extractHouseToken(address) {
  const first = String(address || '').split(',')[0] || '';
  const m = first.match(/\b(\d+[A-Za-z]?(?:\/\d+[A-Za-z]?)*)\b/);
  return m ? m[1].toLowerCase() : '';
}

export function hasAddressMoved(oldAddr, newAddr, driftKm) {
  const cleanNew = cleanFormattedAddress(newAddr);
  if (!cleanNew || /\d+[,.]\d+\(\d+\)|°|[A-Z0-9]{4}\+[A-Z0-9]{2,3}/i.test(cleanNew)) return false;
  if (driftKm > 0.15) return true;
  const oldStreet = normalizeText(inferStreetFromAddress(oldAddr));
  const newStreet = normalizeText(inferStreetFromAddress(cleanNew));
  if (oldStreet && newStreet && oldStreet !== newStreet && !oldStreet.includes(newStreet) && !newStreet.includes(oldStreet)) {
    return true;
  }
  const oldHouse = extractHouseToken(oldAddr);
  const newHouse = extractHouseToken(cleanNew);
  if (oldHouse && newHouse && oldHouse !== newHouse && driftKm > 0.04) {
    return true;
  }
  return false;
}

export function isDateWorthyCandidate(name, address) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 4 || GENERIC_NAME_RE.test(cleanName)) return false;
  const hay = `${cleanName} ${address}`;
  if (NON_DATE_BLOCKLIST.test(hay)) return false;
  if (/^\d+[,.]\d+\(\d+\)|°|[A-Z0-9]{4}\+[A-Z0-9]{2,3}/i.test(address)) return false;
  return true;
}

export function inferDateVibe(name, cuisineHint = '') {
  const n = normalizeText(`${name} ${cuisineHint}`);
  if (/ốc |hủ tiếu|phở|bún bò|bún riêu|bún mắm|bún chả|bún thịt nướng|bún mọc|cơm tấm|bánh mì|bánh cuốn|bánh ướt|bánh canh|bánh xèo|bột chiên|phá lấu|bò kho|súp cua|sủi cảo|bò né|bít tết 100g|beefsteak 100g|nướng ngói|tiệm nướng|xiên nướng|bò nướng|gà nướng|chè |vỉa hè|hẻm/i.test(n)) {
    return 'via-he';
  }
  if (/wine|bistro|steak|beefsteak|pasta|mì ý|italian|pizza|french|pháp|rooftop|lounge|cocktail|speakeasy|bar|burger|fine_dining|fine dining|buffet hải sản|premier|brunch/i.test(n)) {
    return 'lang-man';
  }
  if (/cafe|café|coffee|cà phê|bakery|bakeshop|bingsu|matcha|dessert|patisserie|bánh ngọt|bánh kem|tiệm trà|kem bơ|tàu hũ/i.test(n)) {
    return 'cafe-banh';
  }
  if (/sushi|sashimi|izakaya|yakiniku|omakase|ramen|udon|japanese|shabu|bbq|nướng|korea|korean|hàn quốc|gogi|king bbq|yakimono|tasaki|kichi/i.test(n)) {
    return 'nhat-han';
  }
  return 'am-cung';
}

export function inferDateCategory(name, vibe, cuisineHint = '') {
  const n = normalizeText(`${name} ${cuisineHint}`);
  if (/ốc /i.test(n)) return 'Ốc Ngon Sài Gòn';
  if (/hủ tiếu/i.test(n)) return 'Hủ Tiếu Ngon Sài Gòn';
  if (/phở/i.test(n)) return 'Phở Ngon Sài Gòn';
  if (/bún bò/i.test(n)) return 'Bún Bò Huế';
  if (/bún đậu/i.test(n)) return 'Bún Đậu Mắm Tôm';
  if (/bún chả/i.test(n)) return 'Bún Chả Hà Nội';
  if (/bún riêu|bún mắm|bún mọc|bún thịt nướng|bún quậy/i.test(n)) return 'Bún Ngon Sài Gòn';
  if (/mì quảng/i.test(n)) return 'Mì Quảng Miền Trung';
  if (/bánh canh/i.test(n)) return 'Bánh Canh Cua · Ghẹ';
  if (/cơm tấm/i.test(n)) return 'Cơm Tấm Sườn Nướng';
  if (/bánh cuốn|bánh ướt/i.test(n)) return 'Bánh Cuốn · Bánh Ướt';
  if (/bánh xèo|bánh khọt/i.test(n)) return 'Bánh Xèo · Bánh Khọt';
  if (/bánh mì chảo|bò né/i.test(n)) return 'Bánh Mì Chảo & Bò Né';
  if (/bánh mì/i.test(n)) return 'Bánh Mì Sài Gòn';
  if (/phá lấu|bò kho|bột chiên|súp cua/i.test(n)) return 'Ăn Vặt & Món Nóng Sài Gòn';
  if (/nướng ngói|tiệm nướng|xiên nướng|bò nướng|gà nướng/i.test(n)) return 'Quán Nướng Sài Gòn';
  if (/steak|beefsteak|bít tết/i.test(n)) return 'Steak & Món Âu';
  if (/cocktail|speakeasy/i.test(n)) return 'Cocktail Bar Hẹn Hò';
  if (/wine|bistro/i.test(n)) return 'Wine Bar & Bistro';
  if (/pizza/i.test(n)) return 'Pizza & Ẩm thực Ý';
  if (/pasta|mì ý|italian/i.test(n)) return 'Ẩm thực Ý & Pasta';
  if (/french|pháp/i.test(n)) return 'Ẩm thực Pháp hẹn hò';
  if (/sushi|sashimi|omakase/i.test(n)) return 'Sushi & Sashimi Nhật Bản';
  if (/ramen|udon/i.test(n)) return 'Ramen & Mì Nhật Bản';
  if (/izakaya/i.test(n)) return 'Izakaya Nhật Bản';
  if (/bbq|nướng|yakiniku/i.test(n)) return 'Nướng BBQ & Lẩu';
  if (/korean|hàn quốc/i.test(n)) return 'Ẩm thực Hàn Quốc';
  if (/dimsum|sủi cảo|quảng đông|trung hoa|chinese/i.test(n)) return 'Dimsum & Ẩm thực Hoa';
  if (/thái|thai/i.test(n)) return 'Ẩm thực Thái hiện đại';
  if (/ấn độ|indian|tandoor/i.test(n)) return 'Ẩm thực Ấn Độ';
  if (/chay|vegetarian|vegan/i.test(n)) return 'Ẩm thực Chay tinh tế';
  if (/lẩu|hotpot|shabu/i.test(n)) return 'Nhà hàng Lẩu';
  if (/chè |kem |tàu hũ|bakery|bakeshop|bánh|dessert|bingsu/i.test(n)) return 'Tráng miệng & Tiệm bánh';
  if (/cafe|café|coffee|cà phê|matcha|trà/i.test(n)) return 'Cafe & Trà hẹn hò';
  if (vibe === 'lang-man') return 'Nhà hàng Âu & Hẹn hò';
  if (vibe === 'via-he') return 'Quán ngon vỉa hè';
  return 'Nhà hàng ẩm thực hẹn hò';
}

export function inferBudgetTier(minPrice, maxPrice) {
  const mid = (Number(minPrice) + Number(maxPrice)) / 2;
  if (mid <= 200000) return 'duoi-200k';
  if (mid <= 400000) return '200k-400k';
  return 'tren-400k';
}

export function formatOpeningHours(weekdayDescriptions) {
  if (!Array.isArray(weekdayDescriptions) || weekdayDescriptions.length === 0) return '';
  const times = weekdayDescriptions
    .map((line) => {
      const idx = line.indexOf(':');
      return idx >= 0 ? line.slice(idx + 1).trim() : line.trim();
    })
    .filter(Boolean);
  if (!times.length) return '';
  const unique = [...new Set(times)];
  return unique.length === 1 ? unique[0] : times[0];
}

export function formatOsmOpeningHours(raw) {
  const s = String(raw || '').trim();
  if (!s || /Đang mở cửa|Sắp mở cửa|Đang đóng cửa|Đóng cửa vào/i.test(s)) return '';
  if (/^24\/7$/i.test(s)) return '00:00 - 24:00';
  const m = s.match(/(\d{1,2}[:h]\d{2})\s*[-–]\s*(\d{1,2}[:h]\d{2})/i);
  if (!m) return '';
  const norm = (t) => {
    const [hh, mm] = t.toLowerCase().replace('h', ':').split(':');
    return `${hh.padStart(2, '0')}:${mm}`;
  };
  return `${norm(m[1])} - ${norm(m[2])}`;
}

export function parsePriceInfo(place) {
  const startUnits = Number(place?.priceRange?.startPrice?.units || 0);
  const endUnits = Number(place?.priceRange?.endPrice?.units || 0);
  if (startUnits > 0 && endUnits >= startUnits) {
    const fmt = (n) => n.toLocaleString('vi-VN');
    return {
      minPrice: startUnits,
      maxPrice: endUnits,
      priceRange: `${fmt(startUnits)} - ${fmt(endUnits)} đ/người`,
      budgetTier: inferBudgetTier(startUnits, endUnits),
    };
  }
  const mapLevel = {
    PRICE_LEVEL_INEXPENSIVE: { minPrice: 60000, maxPrice: 150000, priceRange: '60.000 - 150.000 đ/người', budgetTier: 'duoi-200k' },
    PRICE_LEVEL_MODERATE: { minPrice: 180000, maxPrice: 320000, priceRange: '180.000 - 320.000 đ/người', budgetTier: '200k-400k' },
    PRICE_LEVEL_EXPENSIVE: { minPrice: 350000, maxPrice: 550000, priceRange: '350.000 - 550.000 đ/người', budgetTier: 'tren-400k' },
    PRICE_LEVEL_VERY_EXPENSIVE: { minPrice: 500000, maxPrice: 900000, priceRange: '500.000 - 900.000 đ/người', budgetTier: 'tren-400k' },
  };
  return mapLevel[place?.priceLevel] || null;
}

function defaultPriceForVibe(vibe) {
  if (vibe === 'cafe-banh') return { minPrice: 60000, maxPrice: 140000, priceRange: '60.000 - 140.000 đ/người', budgetTier: 'duoi-200k' };
  if (vibe === 'via-he') return { minPrice: 70000, maxPrice: 160000, priceRange: '70.000 - 160.000 đ/người', budgetTier: 'duoi-200k' };
  if (vibe === 'lang-man') return { minPrice: 250000, maxPrice: 500000, priceRange: '250.000 - 500.000 đ/người', budgetTier: '200k-400k' };
  return { minPrice: 150000, maxPrice: 320000, priceRange: '150.000 - 320.000 đ/người', budgetTier: '200k-400k' };
}

export function inferStreetFromAddress(address) {
  const firstSegment = String(address || '').split(',')[0] || '';
  const cleaned = firstSegment
    .replace(/^(?:Tầng\s+[^,]+,\s*)?(?:Số\s+)?\d+[A-Za-z0-9/\\-]*\s+/i, '')
    .replace(/^(?:Đường|Đ\.)\s+/i, '')
    .trim();
  return cleaned && cleaned.length >= 3 ? cleaned : 'Trung Tâm';
}

export function mapPlacesReviews(rawReviews) {
  if (!Array.isArray(rawReviews)) return [];
  const mapped = [];
  for (const rv of rawReviews) {
    const text = (rv?.text?.text || rv?.originalText?.text || '').trim();
    const rating = Number(rv?.rating || 0);
    if (!text || text.length < 15 || !rating) continue;
    const author = (rv?.authorAttribution?.displayName || 'Thực khách Google Maps').trim();
    const timeNote = rv?.relativePublishTimeDescription ? ` (${rv.relativePublishTimeDescription})` : '';
    mapped.push({
      type: rating >= 4 ? 'good' : 'bad',
      author,
      rating,
      platform: `Google Maps${timeNote}`,
      text: text.slice(0, 420),
    });
  }
  return mapped;
}

function loadRestaurants() {
  const raw = fs.readFileSync(DATA_JS_PATH, 'utf8');
  const ctx = {};
  vm.runInNewContext(`${raw}\nthis._R = RESTAURANTS;`, ctx);
  if (!Array.isArray(ctx._R)) throw new Error('Invalid data.js: RESTAURANTS is not an array');
  return ctx._R;
}

function loadAllBuckets() {
  const buckets = {};
  for (const file of fs.readdirSync(DETAILS_DIR)) {
    if (!file.endsWith('.json')) continue;
    const slug = file.replace(/\.json$/, '');
    const parsed = JSON.parse(fs.readFileSync(path.join(DETAILS_DIR, file), 'utf8'));
    const expanded = {};
    const revPool = Array.isArray(parsed.reviews) ? parsed.reviews : [];
    const menuPool = Array.isArray(parsed.menus) ? parsed.menus : [];
    for (const [id, entry] of Object.entries(parsed.items || {})) {
      expanded[id] = {
        reviews: (entry.r || []).map((i) => revPool[i]).filter(Boolean),
        menus: (entry.m || []).map((i) => menuPool[i]).filter(Boolean),
        highlights: Array.isArray(entry.h) ? entry.h : [],
        menuSource: entry.ms || '',
      };
    }
    buckets[slug] = expanded;
  }
  return buckets;
}

function saveAllBuckets(buckets) {
  fs.mkdirSync(DETAILS_DIR, { recursive: true });
  for (const [slug, itemsMap] of Object.entries(buckets)) {
    const reviewPool = [];
    const reviewIdx = new Map();
    const menuPool = [];
    const menuIdx = new Map();
    const compactItems = {};

    for (const [id, detail] of Object.entries(itemsMap)) {
      const rRefs = [];
      for (const rv of detail.reviews || []) {
        const key = JSON.stringify(rv);
        let idx = reviewIdx.get(key);
        if (idx === undefined) {
          idx = reviewPool.length;
          reviewPool.push(rv);
          reviewIdx.set(key, idx);
        }
        rRefs.push(idx);
      }

      const mRefs = [];
      for (const m of detail.menus || []) {
        const key = JSON.stringify(m);
        let idx = menuIdx.get(key);
        if (idx === undefined) {
          idx = menuPool.length;
          menuPool.push(m);
          menuIdx.set(key, idx);
        }
        mRefs.push(idx);
      }

      compactItems[id] = {
        r: rRefs,
        m: mRefs,
        h: detail.highlights || [],
        ...(detail.menuSource ? { ms: detail.menuSource } : {}),
      };
    }

    const payload = JSON.stringify({
      reviews: reviewPool,
      menus: menuPool,
      items: compactItems,
    });
    fs.writeFileSync(path.join(DETAILS_DIR, `${slug}.json`), payload, 'utf8');
  }
}

function loadSyncState() {
  if (!fs.existsSync(STATE_PATH)) {
    return { lastRunAt: null, districtCursor: 0, keywordCursor: 0, syncedAtById: {}, placeIdById: {}, osmIdById: {} };
  }
  try {
    const s = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    return {
      lastRunAt: s.lastRunAt || null,
      districtCursor: Number(s.districtCursor) || 0,
      keywordCursor: Number(s.keywordCursor) || 0,
      syncedAtById: s.syncedAtById || {},
      placeIdById: s.placeIdById || {},
      osmIdById: s.osmIdById || {},
    };
  } catch {
    return { lastRunAt: null, districtCursor: 0, keywordCursor: 0, syncedAtById: {}, placeIdById: {}, osmIdById: {} };
  }
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    if (!res.ok) {
      const msg = json?.error?.message || text.slice(0, 180) || `HTTP ${res.status}`;
      const err = new Error(`API ${res.status}: ${msg}`);
      err.status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- GOOGLE PLACES ENGINE ----------
async function lookupPlaceIdFree(queryText, lat, lng) {
  const body = {
    textQuery: queryText,
    languageCode: 'vi',
    maxResultCount: 1,
  };
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    body.locationBias = {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: 1500,
      },
    };
  }
  const data = await fetchJson(`${PLACES_API_BASE}/places:searchText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': API_KEY,
      'X-Goog-FieldMask': 'places.id',
    },
    body: JSON.stringify(body),
  });
  return data?.places?.[0]?.id || '';
}

async function fetchPlaceDetails(placeId) {
  const url = `${PLACES_API_BASE}/places/${encodeURIComponent(placeId)}?languageCode=vi`;
  return fetchJson(url, {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': API_KEY,
      'X-Goog-FieldMask': DETAIL_FIELD_MASK,
    },
  });
}

async function searchDistrictDateSpots(districtConfig) {
  const data = await fetchJson(`${PLACES_API_BASE}/places:searchText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': API_KEY,
      'X-Goog-FieldMask': DISCOVERY_FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery: districtConfig.query,
      languageCode: 'vi',
      minRating: 4.4,
      maxResultCount: 15,
    }),
  });
  return Array.isArray(data?.places) ? data.places : [];
}

// ---------- ZERO-KEY FREE OPENSTREETMAP ENGINE (PHOTON + NOMINATIM) ----------
async function searchNominatimVenue(queryText) {
  const url = `${NOMINATIM_API_BASE}/search?format=jsonv2&addressdetails=1&extratags=1&limit=3&countrycodes=vn&q=${encodeURIComponent(queryText)}`;
  const data = await fetchJson(url, {
    headers: { 'User-Agent': OSM_USER_AGENT, 'Accept-Language': 'vi,en' },
  });
  return Array.isArray(data) ? data : [];
}

async function lookupNominatimOsmId(osmTypedId) {
  const url = `${NOMINATIM_API_BASE}/lookup?format=jsonv2&addressdetails=1&extratags=1&osm_ids=${encodeURIComponent(osmTypedId)}`;
  const data = await fetchJson(url, {
    headers: { 'User-Agent': OSM_USER_AGENT, 'Accept-Language': 'vi,en' },
  });
  return Array.isArray(data) && data[0] ? data[0] : null;
}

async function searchPhotonDistrictSpots(districtConfig, keyword, osmTag) {
  const q = `${keyword} Ho Chi Minh`;
  const url = `${PHOTON_API_BASE}/api/?q=${encodeURIComponent(q)}&lat=${districtConfig.lat}&lon=${districtConfig.lng}&osm_tag=${encodeURIComponent(osmTag)}&limit=15`;
  try {
    const data = await fetchJson(url, {
      headers: { 'User-Agent': OSM_USER_AGENT },
    });
    const feats = Array.isArray(data?.features) ? data.features : [];
    if (feats.length) {
      await sleep(500);
      return feats;
    }
  } catch (_) {}

  // Automatic fallback to Nominatim search if Photon temporarily rate-limits or returns empty
  const nom = await searchNominatimVenue(`${keyword} ${districtConfig.name} Ho Chi Minh`);
  await sleep(NOMINATIM_DELAY_MS);
  return nom
    .filter((x) => x.category === 'amenity' && ['restaurant', 'cafe'].includes(x.type) && x.name)
    .map((x) => ({
      geometry: { coordinates: [Number(x.lon), Number(x.lat)] },
      properties: {
        name: x.name,
        housenumber: x.address?.house_number || '',
        street: x.address?.road || '',
        district: x.address?.city_district || x.address?.suburb || '',
        locality: x.address?.quarter || '',
        osm_type: x.osm_type,
        osm_id: x.osm_id,
      },
    }));
}

function mergeReviewsIntoDetail(detail, incomingReviews) {
  if (!incomingReviews.length) return 0;
  const existing = detail.reviews || [];
  const seen = new Set(existing.map((rv) => normalizeText(rv.text).slice(0, 80)));
  const fresh = [];
  for (const rv of incomingReviews) {
    const sig = normalizeText(rv.text).slice(0, 80);
    if (!sig || seen.has(sig)) continue;
    seen.add(sig);
    fresh.push(rv);
  }
  if (!fresh.length) return 0;
  detail.reviews = [...fresh, ...existing].slice(0, 16);
  return fresh.length;
}

function buildMarkdownReport({ engine, runDate, stats, updatedRows, movedRows, closedRows, addedRows, errorRows, districtName }) {
  const engineLabel = engine === 'google-places'
    ? 'Google Places API (New)'
    : 'OpenStreetMap Free Auto-Sync (Photon + Nominatim · Không cần API Key)';

  const lines = [
    `## Báo cáo đồng bộ quán đi date hằng ngày (${runDate})`,
    '',
    `- **Nguồn đồng bộ:** ${engineLabel}`,
    `- **Đã kiểm tra:** ${stats.checked} quán · **Cập nhật:** ${updatedRows.length} · **Đổi địa chỉ:** ${movedRows.length} · **Quán mới:** ${addedRows.length} · **Đóng cửa:** ${closedRows.length} · **Lỗi bỏ qua:** ${errorRows.length}`,
    `- **Khu vực quét quán mới hôm nay:** ${districtName}`,
  ];

  if (engine === 'google-places') {
    lines.push(`- **Quota API đã dùng:** ${stats.billableCalls} billable calls (Details: ${stats.detailCalls}, Discovery: ${stats.discoveryCalls}) + ${stats.freeIdLookups} free ID-only lookups`);
  } else {
    lines.push(`- **Chi phí API:** 0đ (Miễn phí hoàn toàn qua OpenStreetMap Photon + Nominatim)`);
  }
  lines.push('');

  if (movedRows.length) {
    lines.push('### Cảnh báo quán ĐÃ ĐỔI ĐỊA CHỈ', '');
    lines.push('| Quán | Địa chỉ cũ | Địa chỉ mới |');
    lines.push('| :--- | :--- | :--- |');
    for (const row of movedRows) {
      lines.push(`| ${row.name} | ${row.oldAddress} | ${row.newAddress} |`);
    }
    lines.push('');
  }

  if (closedRows.length) {
    lines.push('### Cảnh báo quán tạm đóng / đóng cửa vĩnh viễn', '');
    lines.push('| Quán | Khu vực | Trạng thái | Ghi chú |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const row of closedRows) {
      lines.push(`| ${row.name} | ${row.district} | \`${row.status}\` | ${row.note || 'Cần kiểm tra chi nhánh khác'} |`);
    }
    lines.push('');
  }

  if (addedRows.length) {
    lines.push('### Quán đi date mới vừa bổ sung tự động', '');
    lines.push('| Tên quán | Khu vực | Nguồn | Địa chỉ |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const row of addedRows) {
      const badge = row.rating > 0 ? `${row.rating}★ (${row.reviewCount})` : 'OSM Verified';
      lines.push(`| ${row.name} | ${row.district} | ${badge} | ${row.address} |`);
    }
    lines.push('');
  }

  if (updatedRows.length) {
    lines.push('### Cập nhật dữ liệu quán hiện có', '');
    lines.push('| Quán | Khu vực | Rating / Trạng thái | Lượt đánh giá | Review mới |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const row of updatedRows.slice(0, 25)) {
      lines.push(`| ${row.name} | ${row.district} | ${row.ratingChange} | ${row.reviewCountChange} | +${row.newReviews} |`);
    }
    lines.push('');
  }

  if (errorRows.length) {
    lines.push('### Lỗi bỏ qua trong lượt chạy', '');
    for (const err of errorRows.slice(0, 10)) {
      lines.push(`- \`${err.id}\` (${err.name}): ${err.message}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function wouldCollideWithOtherVenue(restaurants, currentId, venueName, targetDistrict, targetLat, targetLng) {
  const normName = normalizeText(venueName);
  const coreName = stripVenuePrefix(venueName);
  const targetDistLower = String(targetDistrict || '').toLowerCase();
  return restaurants.some((other) => {
    if (other.id === currentId) return false;
    const sameNameDist =
      normalizeText(other.name) === normName &&
      String(other.district || '').toLowerCase() === targetDistLower;
    if (sameNameDist) return true;
    const sameBrandNear =
      coreName.length >= 3 &&
      stripVenuePrefix(other.name) === coreName &&
      haversineKm(Number(other.lat), Number(other.lng), Number(targetLat), Number(targetLng)) < 0.15;
    return sameBrandNear;
  });
}

function ensureAddressIncludesDistrict(address, district) {
  const clean = cleanFormattedAddress(address);
  if (!district) return clean;
  const token = district === 'Thảo Điền' ? 'thảo điền' : district.toLowerCase();
  if (normalizeText(clean).includes(token)) return clean;
  const withoutCity = clean.replace(/,\s*(?:TP\.?\s*HCM|TP\.?\s*Hồ Chí Minh|Thành phố Hồ Chí Minh|Hồ Chí Minh)$/i, '').trim();
  return `${withoutCity}, ${district}, TP.HCM`;
}

function relocateVenueToDistrict(r, detectedDistrict, buckets) {
  if (!detectedDistrict || !BUCKET_SLUGS[detectedDistrict] || detectedDistrict === r.district) return;
  const oldBucket = r.detailBucket || BUCKET_SLUGS[r.district] || 'binh-thanh';
  const nextBucket = BUCKET_SLUGS[detectedDistrict];
  buckets[nextBucket] ??= {};
  if (buckets[oldBucket]?.[r.id]) {
    buckets[nextBucket][r.id] = buckets[oldBucket][r.id];
    delete buckets[oldBucket][r.id];
  }
  r.district = detectedDistrict;
  r.detailBucket = nextBucket;
}

async function runOsmFreeSync({
  restaurants, buckets, state, districtConfig, runIso, runDate,
  stats, updatedRows, movedRows, closedRows, addedRows, errorRows,
}) {
  // 1. Verify oldest-synced batch of existing restaurants against live OpenStreetMap via Nominatim
  const candidates = restaurants
    .map((r, index) => ({ r, index, syncedAt: state.syncedAtById[r.id] || '' }))
    .sort((a, b) => (a.syncedAt !== b.syncedAt ? a.syncedAt.localeCompare(b.syncedAt) : a.index - b.index))
    .slice(0, BATCH_SIZE);

  for (const item of candidates) {
    const r = item.r;
    try {
      const osmCachedId = state.osmIdById[r.id];
      let hit = null;
      if (osmCachedId) {
        hit = await lookupNominatimOsmId(osmCachedId);
        await sleep(NOMINATIM_DELAY_MS);
      } else {
        const resList = await searchNominatimVenue(`${r.name} ${r.street} Ho Chi Minh`);
        await sleep(NOMINATIM_DELAY_MS);
        hit = resList.find((x) => {
          const lat = Number(x.lat);
          const lng = Number(x.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
          const dKm = haversineKm(Number(r.lat), Number(r.lng), lat, lng);
          const sameCore = stripVenuePrefix(x.name || '') === stripVenuePrefix(r.name) ||
            normalizeText(x.name || '').includes(stripVenuePrefix(r.name).slice(0, 10));
          return (dKm <= 0.6 && ['amenity', 'shop', 'tourism'].includes(x.category)) || (sameCore && dKm <= 2.2);
        }) || null;
      }

      stats.checked += 1;
      state.syncedAtById[r.id] = runIso;
      if (!hit) continue;

      const typedOsmId = hit.osm_type && hit.osm_id ? `${hit.osm_type[0].toUpperCase()}${hit.osm_id}` : '';
      if (typedOsmId) state.osmIdById[r.id] = typedOsmId;

      let changed = false;
      const extratags = hit.extratags || {};
      const freshHours = formatOsmOpeningHours(extratags.opening_hours);
      if (freshHours && freshHours !== r.hours) {
        r.hours = freshHours;
        changed = true;
      }

      const isDisused = String(hit.category || '').startsWith('disused') ||
        Boolean(extratags['disused:amenity']) ||
        Boolean(extratags['was:amenity']);
      if (isDisused && r.closedStatus !== 'CLOSED_PERMANENTLY') {
        r.closedStatus = 'CLOSED_PERMANENTLY';
        closedRows.push({ name: r.name, district: r.district, status: 'CLOSED_PERMANENTLY', note: 'OSM đánh dấu ngừng hoạt động (disused)' });
        changed = true;
      }

      // Detect moved address only on high-confidence exact venue match with valid house number + road + district
      const addrObj = hit.address || {};
      const candLat = Number(hit.lat);
      const candLng = Number(hit.lon);
      if (
        !isDisused &&
        addrObj.house_number &&
        addrObj.road &&
        Number.isFinite(candLat) &&
        Number.isFinite(candLng) &&
        candLat >= 10.6 && candLat <= 10.95 && candLng >= 106.45 && candLng <= 106.9 &&
        stripVenuePrefix(hit.name || '') === stripVenuePrefix(r.name)
      ) {
        const driftKm = haversineKm(Number(r.lat), Number(r.lng), candLat, candLng);
        const resolvedDist = detectDistrictFromAddress(hit.display_name || '') || r.district;
        const formattedNew = ensureAddressIncludesDistrict(
          `${addrObj.house_number} ${addrObj.road}, ${resolvedDist}, TP.HCM`,
          resolvedDist
        );
        // Guard against hijacking a sibling branch of the same chain (max 450m drift + collision check)
        if (
          driftKm <= 0.45 &&
          hasAddressMoved(r.address, formattedNew, driftKm) &&
          !wouldCollideWithOtherVenue(restaurants, r.id, r.name, resolvedDist, candLat, candLng)
        ) {
          const oldAddress = r.address;
          r.addressChangedFrom = oldAddress;
          r.address = formattedNew;
          r.street = inferStreetFromAddress(formattedNew);
          r.lat = Number(candLat.toFixed(6));
          r.lng = Number(candLng.toFixed(6));
          relocateVenueToDistrict(r, resolvedDist, buckets);
          movedRows.push({ name: r.name, oldAddress, newAddress: formattedNew });
          changed = true;
        }
      }

      r.lastVerifiedAt = runDate;
      r.addressVerifiedAt = runDate;

      if (changed) {
        updatedRows.push({
          id: r.id,
          name: r.name,
          district: r.district,
          ratingChange: r.rating > 0 ? `${r.rating}★ (OSM cập nhật giờ/địa chỉ)` : 'OSM cập nhật',
          reviewCountChange: String(r.reviewCount || 0),
          newReviews: 0,
        });
      }
    } catch (err) {
      errorRows.push({ id: r.id, name: r.name, message: err.message });
    }
  }

  // 2. Discover up to MAX_NEW_PER_RUN genuine date spots in rotating district via Photon + Nominatim cross-check
  if (MAX_NEW_PER_RUN > 0) {
    const knownCoreNames = new Set(restaurants.map((r) => stripVenuePrefix(r.name)));
    const knownNameDistrict = new Set(restaurants.map((r) => `${normalizeText(r.name)}|${r.district.toLowerCase()}`));
    const knownOsmIds = new Set(Object.values(state.osmIdById || {}));
    const kwIdx = state.keywordCursor % OSM_DISCOVERY_KEYWORDS.length;
    const keywordsToTry = [0, 1, 2, 3, 4].map(
      (offset) => OSM_DISCOVERY_KEYWORDS[(kwIdx + offset) % OSM_DISCOVERY_KEYWORDS.length]
    );

    for (const kw of keywordsToTry) {
      if (addedRows.length >= MAX_NEW_PER_RUN) break;
      const tag = /cafe|bakery|rooftop|chè|cocktail/i.test(kw) ? 'amenity:cafe' : 'amenity:restaurant';
      let features = [];
      try {
        features = await searchPhotonDistrictSpots(districtConfig, kw, tag);
      } catch (err) {
        errorRows.push({ id: `photon-${districtConfig.slug}-${kw}`, name: `${districtConfig.name} (${kw})`, message: err.message });
        continue;
      }

      for (const f of features) {
        if (addedRows.length >= MAX_NEW_PER_RUN) break;
        const props = f?.properties || {};
        const coords = f?.geometry?.coordinates || [];
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        const name = String(props.name || '').trim();
        const house = String(props.housenumber || '').trim();
        const street = String(props.street || '').trim();
        const osmTypedId = props.osm_type && props.osm_id ? `${String(props.osm_type)[0].toUpperCase()}${props.osm_id}` : '';

        if (!name || !house || !street || !osmTypedId) continue;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        if (lat < 10.6 || lat > 10.95 || lng < 106.45 || lng > 106.9) continue;
        if (haversineKm(districtConfig.lat, districtConfig.lng, lat, lng) > 4.5) continue;
        if (!isDateWorthyCandidate(name, `${house} ${street}`)) continue;
        if (knownOsmIds.has(osmTypedId)) continue;

        const coreName = stripVenuePrefix(name);
        if (coreName.length < 3 || knownCoreNames.has(coreName)) continue;

        const nearDup = restaurants.some(
          (r) =>
            haversineKm(lat, lng, Number(r.lat), Number(r.lng)) < 0.12 &&
            stripVenuePrefix(r.name).slice(0, 8) === coreName.slice(0, 8)
        );
        if (nearDup) continue;

        // Cross-verify live record via Nominatim lookup for active status, rich metadata & exact district
        let detail = null;
        try {
          detail = await lookupNominatimOsmId(osmTypedId);
          await sleep(NOMINATIM_DELAY_MS);
        } catch (err) {
          errorRows.push({ id: osmTypedId, name, message: err.message });
          continue;
        }
        if (!detail) continue;
        if (detail.category !== 'amenity' || !['restaurant', 'cafe'].includes(detail.type)) continue;

        const ext = detail.extratags || {};
        if (ext['disused:amenity'] || ext['was:amenity']) continue;
        const cuisine = String(ext.cuisine || '').trim();
        const hours = formatOsmOpeningHours(ext.opening_hours);
        const website = String(ext.website || ext['contact:website'] || '').trim();
        const phone = String(ext.phone || ext['contact:phone'] || '').trim();
        // Quality gate: must carry at least one real OSM metadata signal beyond bare name+address
        if (!cuisine && !hours && !website && !phone) continue;

        const resolvedDist = detectDistrictFromAddress(
          `${detail.display_name || ''} ${props.district || ''} ${props.locality || ''}`
        );
        if (!resolvedDist || !BUCKET_SLUGS[resolvedDist]) continue;

        const ndKey = `${normalizeText(name)}|${resolvedDist.toLowerCase()}`;
        if (knownNameDistrict.has(ndKey)) continue;

        const targetSlug = BUCKET_SLUGS[resolvedDist];
        const wardRaw = detail.address?.suburb || detail.address?.quarter || '';
        const wardSegment = wardRaw && !normalizeText(wardRaw).includes(resolvedDist.toLowerCase()) ? `${wardRaw}, ` : '';
        const cleanAddress = cleanFormattedAddress(`${house} ${street}, ${wardSegment}${resolvedDist}, TP.HCM`);
        const dateVibe = inferDateVibe(name, cuisine);
        const category = inferDateCategory(name, dateVibe, cuisine);
        const priceInfo = defaultPriceForVibe(dateVibe);
        const newId = `osm-${targetSlug}-${osmTypedId.toLowerCase()}`;
        if (restaurants.some((r) => r.id === newId)) continue;

        const cuisineTags = cuisine
          ? cuisine.split(/[;,]/).map((s) => s.trim().replace(/_/g, ' ')).filter(Boolean).slice(0, 3)
          : [];
        const mapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${cleanAddress}`)}`;

        const record = {
          id: newId,
          name,
          district: resolvedDist,
          street: inferStreetFromAddress(cleanAddress),
          address: cleanAddress,
          category,
          dateVibe,
          ...priceInfo,
          rating: 0,
          reviewCount: 0,
          hours: hours || '10:00 - 22:00',
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          signatureDishes: cuisineTags,
          image: pickCuisinePhoto(name, category, restaurants.length + addedRows.length),
          url: mapsSearchUrl,
          verifiedGmaps: false,
          verifiedOsm: true,
          addressVerifiedAt: runDate,
          firstGood: `Quán ăn ${category.toLowerCase()} tại ${resolvedDist}, tự động phát hiện và xác minh địa chỉ thực tế qua OpenStreetMap.`,
          firstBad: 'Quán mới đồng bộ tự động — nên bấm Mở Google Maps hoặc Xem menu mới nhất trước khi ghé.',
          detailRevCount: 0,
          menuCount: 0,
          detailBucket: targetSlug,
          lastVerifiedAt: runDate,
        };

        restaurants.push(record);
        knownCoreNames.add(coreName);
        knownNameDistrict.add(ndKey);
        knownOsmIds.add(osmTypedId);
        state.syncedAtById[newId] = runIso;
        state.osmIdById[newId] = osmTypedId;

        buckets[targetSlug] ??= {};
        buckets[targetSlug][newId] = {
          reviews: [],
          menus: [],
          highlights: [
            `Tự động đồng bộ & xác minh tọa độ, địa chỉ thật ngày ${runDate} từ OpenStreetMap (${osmTypedId}).`,
            ...(website ? [`Website chính thức: ${website}`] : []),
          ],
          menuSource: 'OpenStreetMap (Auto Sync)',
        };

        addedRows.push({
          id: newId,
          name,
          district: resolvedDist,
          rating: 0,
          reviewCount: 0,
          address: cleanAddress,
        });
      }
    }
    state.keywordCursor = (state.keywordCursor + 5) % OSM_DISCOVERY_KEYWORDS.length;
  }
}

export async function runDailySync() {
  const now = new Date();
  const runIso = now.toISOString();
  const runDate = runIso.slice(0, 10);

  const restaurants = loadRestaurants();
  const buckets = loadAllBuckets();
  const state = loadSyncState();

  const stats = { checked: 0, billableCalls: 0, detailCalls: 0, discoveryCalls: 0, freeIdLookups: 0 };
  const updatedRows = [];
  const movedRows = [];
  const closedRows = [];
  const addedRows = [];
  const errorRows = [];

  const districtConfig =
    ROTATING_DISTRICTS.find((d) => d.name === FORCED_DISTRICT || d.slug === FORCED_DISTRICT) ||
    ROTATING_DISTRICTS[state.districtCursor % ROTATING_DISTRICTS.length];

  if (SYNC_ENGINE === 'osm-free' || !API_KEY) {
    await runOsmFreeSync({
      restaurants, buckets, state, districtConfig, runIso, runDate,
      stats, updatedRows, movedRows, closedRows, addedRows, errorRows,
    });
  } else {
    // 1. Refresh oldest-synced batch of existing date spots via Google Places API (New)
    const candidates = restaurants
      .map((r, index) => ({
        r,
        index,
        syncedAt: state.syncedAtById[r.id] || '',
        hasPlaceId: Boolean(r.placeId || state.placeIdById[r.id] || extractPlaceIdFromUrl(r.url)),
      }))
      .sort((a, b) => {
        if (a.syncedAt !== b.syncedAt) return a.syncedAt.localeCompare(b.syncedAt);
        if (a.hasPlaceId !== b.hasPlaceId) return a.hasPlaceId ? -1 : 1;
        return a.index - b.index;
      })
      .slice(0, BATCH_SIZE);

    for (const item of candidates) {
      if (stats.billableCalls >= MAX_BILLABLE_CALLS - (MAX_NEW_PER_RUN > 0 ? 1 : 0)) break;
      const r = item.r;
      try {
        let placeId = r.placeId || state.placeIdById[r.id] || extractPlaceIdFromUrl(r.url);
        if (!placeId) {
          stats.freeIdLookups += 1;
          placeId = await lookupPlaceIdFree(`${r.name}, ${r.address}`, Number(r.lat), Number(r.lng));
          if (placeId) {
            state.placeIdById[r.id] = placeId;
            r.placeId = placeId;
            r.verifiedGmaps = true;
          }
        }

        if (!placeId) {
          state.syncedAtById[r.id] = runIso;
          continue;
        }

        stats.billableCalls += 1;
        stats.detailCalls += 1;
        stats.checked += 1;
        const details = await fetchPlaceDetails(placeId);
        state.syncedAtById[r.id] = runIso;

        const oldRating = Number(r.rating || 0);
        const oldReviews = Number(r.reviewCount || 0);
        let changed = false;

        if (Number.isFinite(details?.rating) && details.rating > 0) {
          const nextRating = Number(details.rating.toFixed(1));
          if (nextRating !== oldRating) {
            r.rating = nextRating;
            changed = true;
          }
        }
        if (Number.isFinite(details?.userRatingCount) && details.userRatingCount > 0) {
          const nextCount = Math.round(details.userRatingCount);
          if (nextCount !== oldReviews) {
            r.reviewCount = nextCount;
            changed = true;
          }
        }

        let nextLat = r.lat;
        let nextLng = r.lng;
        let driftKm = 0;
        if (Number.isFinite(details?.location?.latitude) && Number.isFinite(details?.location?.longitude)) {
          const candLat = Number(details.location.latitude.toFixed(6));
          const candLng = Number(details.location.longitude.toFixed(6));
          if (candLat >= 10.6 && candLat <= 10.95 && candLng >= 106.45 && candLng <= 106.9) {
            driftKm = haversineKm(r.lat, r.lng, candLat, candLng);
            nextLat = candLat;
            nextLng = candLng;
          }
        }

        const rawLiveAddress = cleanFormattedAddress(details?.formattedAddress || '');
        const detectedDistrict = detectDistrictFromAddress(rawLiveAddress) || r.district;
        const liveAddress = rawLiveAddress ? ensureAddressIncludesDistrict(rawLiveAddress, detectedDistrict) : '';
        if (
          liveAddress &&
          details?.businessStatus !== 'CLOSED_PERMANENTLY' &&
          hasAddressMoved(r.address, liveAddress, driftKm) &&
          !wouldCollideWithOtherVenue(restaurants, r.id, r.name, detectedDistrict, nextLat, nextLng)
        ) {
          const oldAddress = r.address;

          r.addressChangedFrom = oldAddress;
          r.address = liveAddress;
          r.street = inferStreetFromAddress(liveAddress);
          r.lat = nextLat;
          r.lng = nextLng;
          relocateVenueToDistrict(r, detectedDistrict, buckets);

          movedRows.push({ name: r.name, oldAddress, newAddress: liveAddress });
          changed = true;
        } else if (driftKm > 0.08 && !wouldCollideWithOtherVenue(restaurants, r.id, r.name, r.district, nextLat, nextLng)) {
          r.lat = nextLat;
          r.lng = nextLng;
          changed = true;
        }

        const freshHours = formatOpeningHours(details?.regularOpeningHours?.weekdayDescriptions);
        if (freshHours && freshHours !== r.hours && details?.businessStatus !== 'CLOSED_PERMANENTLY') {
          r.hours = freshHours;
          changed = true;
        }

        if (details?.googleMapsUri && (!r.url || !r.url.includes('google.com/maps'))) {
          r.url = details.googleMapsUri;
          changed = true;
        }

        if (details?.businessStatus && details.businessStatus !== 'OPERATIONAL') {
          if (r.closedStatus !== details.businessStatus) {
            r.closedStatus = details.businessStatus;
            changed = true;
          }
          let branchNote = 'Kiểm tra xóa hoặc đổi sang chi nhánh khác';
          if (details.businessStatus === 'CLOSED_PERMANENTLY') {
            try {
              stats.freeIdLookups += 1;
              const altPid = await lookupPlaceIdFree(`${r.name} TP.HCM`);
              if (altPid && altPid !== placeId) {
                branchNote = `Có khả năng đổi địa chỉ / chi nhánh khác (\`${altPid}\`)`;
              }
            } catch {}
          }
          closedRows.push({ name: r.name, district: r.district, status: details.businessStatus, note: branchNote });
        } else if (r.closedStatus) {
          delete r.closedStatus;
          changed = true;
        }

        const bucketSlug = r.detailBucket || BUCKET_SLUGS[r.district] || 'binh-thanh';
        buckets[bucketSlug] ??= {};
        buckets[bucketSlug][r.id] ??= { reviews: [], menus: [], highlights: [], menuSource: '' };
        const freshReviews = mapPlacesReviews(details?.reviews);
        const addedRevCount = mergeReviewsIntoDetail(buckets[bucketSlug][r.id], freshReviews);

        if (addedRevCount > 0) {
          r.detailRevCount = buckets[bucketSlug][r.id].reviews.length;
          changed = true;
        }

        r.verifiedGmaps = true;
        r.lastVerifiedAt = runDate;
        r.addressVerifiedAt = runDate;

        if (changed) {
          updatedRows.push({
            id: r.id,
            name: r.name,
            district: r.district,
            ratingChange: oldRating === r.rating ? `${r.rating}★` : `${oldRating}★ → ${r.rating}★`,
            reviewCountChange: oldReviews === r.reviewCount ? String(r.reviewCount) : `${oldReviews} → ${r.reviewCount}`,
            newReviews: addedRevCount,
          });
        }
      } catch (err) {
        errorRows.push({ id: r.id, name: r.name, message: err.message });
      }
    }

    // 2. Discover new high-rated date spots in 1 rotating district
    if (MAX_NEW_PER_RUN > 0 && stats.billableCalls < MAX_BILLABLE_CALLS) {
      try {
        stats.billableCalls += 1;
        stats.discoveryCalls += 1;
        const foundPlaces = await searchDistrictDateSpots(districtConfig);

        const knownPlaceIds = new Set(
          restaurants.map((r) => r.placeId || extractPlaceIdFromUrl(r.url)).filter(Boolean)
        );
        const knownNames = new Set(restaurants.map((r) => normalizeText(r.name)));

        for (const p of foundPlaces) {
          if (addedRows.length >= MAX_NEW_PER_RUN) break;
          const pid = p?.id;
          const name = (p?.displayName?.text || '').trim();
          const address = cleanFormattedAddress(p?.formattedAddress || '');
          const lat = Number(p?.location?.latitude);
          const lng = Number(p?.location?.longitude);
          const rating = Number(p?.rating || 0);
          const reviewCount = Math.round(Number(p?.userRatingCount || 0));

          if (!pid || !name || !address || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
          if (rating < 4.4 || reviewCount < 120) continue;
          if (!isDateWorthyCandidate(name, address)) continue;
          if (knownPlaceIds.has(pid) || knownNames.has(normalizeText(name))) continue;
          if (lat < 10.6 || lat > 10.95 || lng < 106.45 || lng > 106.9) continue;

          const distToken = districtConfig.name === 'Thảo Điền' ? 'thảo điền' : districtConfig.name.toLowerCase();
          if (!normalizeText(address).includes(distToken)) continue;

          const isNearDuplicate = restaurants.some(
            (r) =>
              haversineKm(lat, lng, Number(r.lat), Number(r.lng)) < 0.05 &&
              normalizeText(r.name).slice(0, 10) === normalizeText(name).slice(0, 10)
          );
          if (isNearDuplicate) continue;

          const newId = `gp-${districtConfig.slug}-${pid.slice(-8).toLowerCase()}`;
          const dateVibe = inferDateVibe(name);
          const category = inferDateCategory(name, dateVibe);
          const priceInfo = parsePriceInfo(p) || defaultPriceForVibe(dateVibe);
          const revs = mapPlacesReviews(p.reviews);
          const firstGood = revs.find((rv) => rv.type === 'good')?.text || 'Đánh giá cao trên Google Maps, món ăn chất lượng cho buổi hẹn hò.';
          const firstBad = revs.find((rv) => rv.type === 'bad')?.text || 'Tối cuối tuần thường đông, nên kiểm tra giờ mở cửa hoặc đặt bàn trước.';

          const record = {
            id: newId,
            placeId: pid,
            name,
            district: districtConfig.name,
            street: inferStreetFromAddress(address),
            address,
            category,
            dateVibe,
            ...priceInfo,
            rating: Number(rating.toFixed(1)),
            reviewCount,
            hours: formatOpeningHours(p?.regularOpeningHours?.weekdayDescriptions) || '10:30 - 22:00',
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            signatureDishes: [],
            image: pickCuisinePhoto(name, category, restaurants.length + addedRows.length),
            url: p.googleMapsUri || `https://www.google.com/maps/place/?q=place_id:${pid}`,
            verifiedGmaps: true,
            addressVerifiedAt: runDate,
            firstGood: firstGood.slice(0, 180),
            firstBad: firstBad.slice(0, 180),
            detailRevCount: revs.length,
            menuCount: 0,
            detailBucket: districtConfig.slug,
            lastVerifiedAt: runDate,
          };

          restaurants.push(record);
          knownPlaceIds.add(pid);
          knownNames.add(normalizeText(name));
          state.syncedAtById[newId] = runIso;
          state.placeIdById[newId] = pid;

          buckets[districtConfig.slug] ??= {};
          buckets[districtConfig.slug][newId] = {
            reviews: revs,
            menus: [],
            highlights: [`Xác minh tự động địa chỉ & trạng thái qua Google Places ngày ${runDate} (${rating.toFixed(1)}★ · ${reviewCount} đánh giá).`],
            menuSource: 'Google Maps (Auto Verified)',
          };

          addedRows.push({
            id: newId,
            name,
            district: districtConfig.name,
            rating: record.rating,
            reviewCount,
            address,
          });
        }
      } catch (err) {
        errorRows.push({ id: `discover-${districtConfig.slug}`, name: districtConfig.name, message: err.message });
      }
    }
  }

  // Prune stale IDs that were removed from restaurants so sync-state.json never leaks
  const activeIds = new Set(restaurants.map((r) => r.id));
  for (const mapKey of ['syncedAtById', 'placeIdById', 'osmIdById']) {
    if (!state[mapKey] || typeof state[mapKey] !== 'object') continue;
    for (const id of Object.keys(state[mapKey])) {
      if (!activeIds.has(id)) delete state[mapKey][id];
    }
  }

  state.lastRunAt = runIso;
  state.districtCursor = (state.districtCursor + 1) % ROTATING_DISTRICTS.length;

  const activeEngine = SYNC_ENGINE === 'osm-free' || !API_KEY ? 'osm-free' : 'google-places';
  const reportMd = buildMarkdownReport({
    engine: activeEngine,
    runDate,
    stats,
    updatedRows,
    movedRows,
    closedRows,
    addedRows,
    errorRows,
    districtName: districtConfig.name,
  });

  if (!DRY_RUN) {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(DATA_JS_PATH, `const RESTAURANTS = ${JSON.stringify(restaurants)};\n`, 'utf8');
    saveAllBuckets(buckets);
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
    fs.writeFileSync(REPORT_PATH, reportMd, 'utf8');
  }

  const summary = {
    engine: activeEngine,
    dryRun: DRY_RUN,
    runDate,
    totalRestaurants: restaurants.length,
    checked: stats.checked,
    updatedCount: updatedRows.length,
    movedCount: movedRows.length,
    addedCount: addedRows.length,
    closedCount: closedRows.length,
    errorCount: errorRows.length,
    billableCalls: stats.billableCalls,
    freeIdLookups: stats.freeIdLookups,
    districtScanned: districtConfig.name,
  };

  console.log(JSON.stringify(summary, null, 2));
  return { summary, reportMd };
}

const isDirectEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/(.:)/, '$1'));

if (isDirectEntry) {
  runDailySync().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
