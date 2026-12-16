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
const API_KEY = (process.env.GOOGLE_PLACES_API_KEY || '').trim();
const BATCH_SIZE = Math.max(1, Math.min(40, Number(process.env.SYNC_BATCH_SIZE) || 15));
const MAX_NEW_PER_RUN = Math.max(0, Math.min(5, Number(process.env.SYNC_MAX_NEW) || 2));
const MAX_BILLABLE_CALLS = Math.max(1, Math.min(50, Number(process.env.SYNC_MAX_CALLS) || 20));
const DRY_RUN = process.env.SYNC_DRY_RUN === 'true' || process.argv.includes('--dry-run');
const FORCED_DISTRICT = (process.env.SYNC_DISCOVER_DISTRICT || '').trim();

export const ROTATING_DISTRICTS = [
  { name: 'Quận 1', slug: 'quan-1', query: 'nhà hàng hẹn hò bistro steak ốc ngon Quận 1 TP.HCM' },
  { name: 'Quận 3', slug: 'quan-3', query: 'nhà hàng hẹn hò bistro beefsteak pasta Quận 3 TP.HCM' },
  { name: 'Quận 4', slug: 'quan-4', query: 'quán ốc ngon sushi bistro hẹn hò Quận 4 TP.HCM' },
  { name: 'Quận 5', slug: 'quan-5', query: 'nhà hàng dimsum lẩu hẹn hò ấm cúng Quận 5 TP.HCM' },
  { name: 'Quận 6', slug: 'quan-6', query: 'nhà hàng dimsum sushi chay hẹn hò Quận 6 TP.HCM' },
  { name: 'Quận 7', slug: 'quan-7', query: 'nhà hàng hẹn hò Phú Mỹ Hưng steak bistro nướng hàn Quận 7 TP.HCM' },
  { name: 'Quận 10', slug: 'quan-10', query: 'nhà hàng hẹn hò gà rán hàn quốc steak lẩu ốc Quận 10 TP.HCM' },
  { name: 'Quận 11', slug: 'quan-11', query: 'nhà hàng dimsum lẩu nướng hẹn hò Quận 11 TP.HCM' },
  { name: 'Bình Thạnh', slug: 'binh-thanh', query: 'nhà hàng hẹn hò sushi nướng đồ hàn rooftop Quận Bình Thạnh TP.HCM' },
  { name: 'Phú Nhuận', slug: 'phu-nhuan', query: 'nhà hàng hẹn hò steak sushi dimsum rooftop Quận Phú Nhuận TP.HCM' },
  { name: 'Gò Vấp', slug: 'go-vap', query: 'nhà hàng hẹn hò steak nướng chill bánh mì chảo Quận Gò Vấp TP.HCM' },
  { name: 'Tân Bình', slug: 'tan-binh', query: 'nhà hàng hẹn hò sushi nướng lẩu bistro Quận Tân Bình TP.HCM' },
  { name: 'Tân Phú', slug: 'tan-phu', query: 'nhà hàng hẹn hò nướng lẩu steak Quận Tân Phú TP.HCM' },
  { name: 'Bình Tân', slug: 'binh-tan', query: 'nhà hàng hẹn hò khu Tên Lửa sushi lẩu nướng Quận Bình Tân TP.HCM' },
  { name: 'Thảo Điền', slug: 'thao-dien', query: 'nhà hàng hẹn hò lãng mạn bistro wine bar ven sông Thảo Điền TP.HCM' },
  { name: 'Thủ Đức', slug: 'thu-duc', query: 'nhà hàng hẹn hò Gigamall Estella Place lẩu nướng cafe TP. Thủ Đức TP.HCM' },
];

export const BUCKET_SLUGS = Object.fromEntries(ROTATING_DISTRICTS.map((d) => [d.name, d.slug]));

// Block generic fastfood chains and noisy drinking joints, while ALLOWING great street/casual date spots (beefsteak, bánh mì chảo, ốc ngon, bò nướng ngói)
const NON_DATE_BLOCKLIST =
  /\b(cơm bình dân|cơm văn phòng|quán nhậu|bia hơi|lẩu dê|bò tơ|vú dê|kfc|lotteria|jollibee|mcdonald|domino|pizza hut|trà sữa mang đi|cà phê mang đi|79k)\b/i;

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

export function cleanFormattedAddress(addr) {
  return String(addr || '')
    .replace(/,\s*(?:Việt Nam|Vietnam)$/i, '')
    .replace(/,\s*\d{5,6}(?=,|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectDistrictFromAddress(address) {
  const s = normalizeText(address);
  if (/thảo điền/i.test(s)) return 'Thảo Điền';
  const match = [
    ['Quận 1', /quận 1\b|q\.?\s*1\b|district 1\b/i],
    ['Quận 3', /quận 3\b|q\.?\s*3\b|district 3\b/i],
    ['Quận 4', /quận 4\b|q\.?\s*4\b|district 4\b/i],
    ['Quận 5', /quận 5\b|q\.?\s*5\b|district 5\b/i],
    ['Quận 6', /quận 6\b|q\.?\s*6\b|district 6\b/i],
    ['Quận 7', /quận 7\b|q\.?\s*7\b|district 7\b/i],
    ['Quận 10', /quận 10\b|q\.?\s*10\b|district 10\b/i],
    ['Quận 11', /quận 11\b|q\.?\s*11\b|district 11\b/i],
    ['Bình Thạnh', /bình thạnh/i],
    ['Phú Nhuận', /phú nhuận/i],
    ['Gò Vấp', /gò vấp/i],
    ['Tân Bình', /tân bình/i],
    ['Tân Phú', /tân phú/i],
    ['Bình Tân', /bình tân/i],
    ['Thủ Đức', /thủ đức/i],
  ].find(([, re]) => re.test(s));
  return match ? match[0] : '';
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
  const hay = `${name} ${address}`;
  if (NON_DATE_BLOCKLIST.test(hay)) return false;
  if (/^\d+[,.]\d+\(\d+\)|°|[A-Z0-9]{4}\+[A-Z0-9]{2,3}/i.test(address)) return false;
  return true;
}

export function inferDateVibe(name) {
  const n = normalizeText(name);
  if (/ốc |bánh mì chảo|bò né|bít tết 100g|beefsteak 100g|nướng ngói|vỉa hè|hẻm/i.test(n)) {
    return 'via-he';
  }
  if (/wine|bistro|steak|beefsteak|pasta|mì ý|italian|french|pháp|rooftop|lounge|bar|burger|fine dining|buffet hải sản|premier/i.test(n)) {
    return 'lang-man';
  }
  if (/cafe|café|coffee|cà phê|bakery|bakeshop|bingsu|matcha|dessert|patisserie|bánh ngọt|bánh kem|tiệm trà/i.test(n)) {
    return 'cafe-banh';
  }
  if (/sushi|sashimi|izakaya|yakiniku|omakase|ramen|shabu|bbq|nướng|korea|hàn quốc|gogi|king bbq|yakimono|tasaki|kichi/i.test(n)) {
    return 'nhat-han';
  }
  return 'am-cung';
}

export function inferDateCategory(name, vibe) {
  const n = normalizeText(name);
  if (/ốc /i.test(n)) return 'Ốc Ngon Sài Gòn';
  if (/bánh mì chảo|bò né/i.test(n)) return 'Bánh Mì Chảo & Bít Tết';
  if (/nướng ngói/i.test(n)) return 'Nướng Ngói Vỉa Hè';
  if (/steak|beefsteak|bít tết/i.test(n)) return 'Steak & Món Âu';
  if (/wine|bistro/i.test(n)) return 'Wine Bar & Bistro';
  if (/pasta|mì ý|italian/i.test(n)) return 'Ẩm thực Ý & Pasta';
  if (/sushi|sashimi|omakase/i.test(n)) return 'Sushi & Sashimi Nhật Bản';
  if (/izakaya/i.test(n)) return 'Izakaya Nhật Bản';
  if (/bbq|nướng|yakiniku/i.test(n)) return 'Nướng BBQ & Lẩu';
  if (/dimsum|quảng đông|trung hoa/i.test(n)) return 'Dimsum & Ẩm thực Trung Hoa';
  if (/thái|thai/i.test(n)) return 'Ẩm thực Thái hiện đại';
  if (/chay|vegetarian|vegan/i.test(n)) return 'Ẩm thực Chay tinh tế';
  if (/lẩu|hotpot|shabu/i.test(n)) return 'Nhà hàng Lẩu';
  if (/bakery|bakeshop|bánh|dessert|bingsu/i.test(n)) return 'Tiệm bánh & Tráng miệng';
  if (/cafe|café|coffee|cà phê|matcha|trà/i.test(n)) return 'Cafe & Trà hẹn hò';
  if (vibe === 'lang-man') return 'Nhà hàng Âu & Hẹn hò';
  if (vibe === 'via-he') return 'Quán ngon vỉa hè';
  return 'Nhà hàng ẩm thực hẹn hò';
}

export function inferBudgetTier(minPrice, maxPrice) {
  const mid = (Number(minPrice) + Number(maxPrice)) / 2;
  if (mid < 180000) return 'duoi-200k';
  if (mid <= 390000) return '200k-400k';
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
    return { lastRunAt: null, districtCursor: 0, syncedAtById: {}, placeIdById: {} };
  }
  try {
    const s = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    return {
      lastRunAt: s.lastRunAt || null,
      districtCursor: Number(s.districtCursor) || 0,
      syncedAtById: s.syncedAtById || {},
      placeIdById: s.placeIdById || {},
    };
  } catch {
    return { lastRunAt: null, districtCursor: 0, syncedAtById: {}, placeIdById: {} };
  }
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    if (!res.ok) {
      const msg = json?.error?.message || text.slice(0, 180) || `HTTP ${res.status}`;
      const err = new Error(`Places API ${res.status}: ${msg}`);
      err.status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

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

function buildMarkdownReport({ runDate, stats, updatedRows, movedRows, closedRows, addedRows, errorRows, districtName }) {
  const lines = [
    `## Báo cáo đồng bộ quán đi date hằng ngày (${runDate})`,
    '',
    `- **Đã kiểm tra:** ${stats.checked} quán · **Cập nhật:** ${updatedRows.length} · **Đổi địa chỉ:** ${movedRows.length} · **Quán mới:** ${addedRows.length} · **Đóng cửa:** ${closedRows.length} · **Lỗi API:** ${errorRows.length}`,
    `- **Khu vực tìm quán mới hôm nay:** ${districtName}`,
    `- **Quota API đã dùng:** ${stats.billableCalls} billable calls (Details: ${stats.detailCalls}, Discovery: ${stats.discoveryCalls}) + ${stats.freeIdLookups} free ID-only lookups`,
    '',
  ];

  if (movedRows.length) {
    lines.push('### Cảnh báo quán ĐÃ ĐỔI ĐỊA CHỈ trên Google Maps', '');
    lines.push('| Quán | Địa chỉ cũ | Địa chỉ mới (Google Maps) |');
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
    lines.push('### Quán đi date mới đề xuất bổ sung', '');
    lines.push('| Tên quán | Khu vực | Sao | Đánh giá | Địa chỉ |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const row of addedRows) {
      lines.push(`| ${row.name} | ${row.district} | ${row.rating}★ | ${row.reviewCount} | ${row.address} |`);
    }
    lines.push('');
  }

  if (updatedRows.length) {
    lines.push('### Cập nhật số liệu mới nhất', '');
    lines.push('| Quán | Khu vực | Rating | Lượt đánh giá | Review mới |');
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

export async function runDailySync() {
  if (!API_KEY) {
    console.log('SKIPPED: GOOGLE_PLACES_API_KEY is not configured.');
    return { skipped: true, reason: 'missing_api_key' };
  }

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

  // 1. Refresh oldest-synced batch of existing date spots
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

      // Live address & GPS relocation detection (heals stale addresses automatically!)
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

      const liveAddress = cleanFormattedAddress(details?.formattedAddress || '');
      if (liveAddress && details?.businessStatus !== 'CLOSED_PERMANENTLY' && hasAddressMoved(r.address, liveAddress, driftKm)) {
        const oldAddress = r.address;
        const detectedDistrict = detectDistrictFromAddress(liveAddress);
        const oldBucket = r.detailBucket || BUCKET_SLUGS[r.district] || 'binh-thanh';

        r.addressChangedFrom = oldAddress;
        r.address = liveAddress;
        r.street = inferStreetFromAddress(liveAddress);
        r.lat = nextLat;
        r.lng = nextLng;

        if (detectedDistrict && BUCKET_SLUGS[detectedDistrict] && detectedDistrict !== r.district) {
          const nextBucket = BUCKET_SLUGS[detectedDistrict];
          buckets[nextBucket] ??= {};
          if (buckets[oldBucket]?.[r.id]) {
            buckets[nextBucket][r.id] = buckets[oldBucket][r.id];
            delete buckets[oldBucket][r.id];
          }
          r.district = detectedDistrict;
          r.detailBucket = nextBucket;
        }

        movedRows.push({ name: r.name, oldAddress, newAddress: liveAddress });
        changed = true;
      } else if (driftKm > 0.08) {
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

  // 2. Discover new high-rated date spots (including top-rated street gems!) in 1 rotating district
  const districtConfig =
    ROTATING_DISTRICTS.find((d) => d.name === FORCED_DISTRICT || d.slug === FORCED_DISTRICT) ||
    ROTATING_DISTRICTS[state.districtCursor % ROTATING_DISTRICTS.length];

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
        const priceInfo = parsePriceInfo(p) || {
          minPrice: 120000,
          maxPrice: 280000,
          priceRange: '120.000 - 280.000 đ/người',
          budgetTier: '200k-400k',
        };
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
          category: inferDateCategory(name, dateVibe),
          dateVibe,
          ...priceInfo,
          rating: Number(rating.toFixed(1)),
          reviewCount,
          hours: formatOpeningHours(p?.regularOpeningHours?.weekdayDescriptions) || '10:30 - 22:00',
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          signatureDishes: [],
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

  state.lastRunAt = runIso;
  state.districtCursor = (state.districtCursor + 1) % ROTATING_DISTRICTS.length;

  const reportMd = buildMarkdownReport({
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
