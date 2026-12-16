import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = process.env.HOMNAYANGI_REPO_DIR
  ? path.resolve(process.env.HOMNAYANGI_REPO_DIR)
  : path.resolve(SCRIPT_DIR, '..');

const dataJsPath = path.join(REPO_DIR, 'data.js');
const detailsDir = path.join(REPO_DIR, 'details');
const indexHtmlPath = path.join(REPO_DIR, 'index.html');

const VALID_VIBES = new Set(['lang-man', 'nhat-han', 'am-cung', 'via-he', 'cafe-banh']);
const VALID_BUDGETS = new Set(['duoi-200k', '200k-400k', 'tren-400k']);
const GARBLED_ADDR_RE = /\d+[,.]\d+\(\d+\)|°|[A-Z0-9]{4}\+[A-Z0-9]{2,3}|Gần Bình Thạnh/i;
const SCRAPED_HOURS_RE = /Đang mở cửa|Sắp mở cửa|Đang đóng cửa|Đóng cửa vào/i;
const CONTAMINATED_MENU_RE = /Cà Ri Dê Ấn Độ|Bánh Đúc|tô Beefsteak/i;

const rawData = fs.readFileSync(dataJsPath, 'utf8');
const ctx = {};
vm.runInNewContext(`${rawData}\nthis._R = RESTAURANTS;`, ctx);
const list = ctx._R;

assert(Array.isArray(list) && list.length >= 40, `Unexpected restaurant count: ${list?.length}`);

const html = fs.readFileSync(indexHtmlPath, 'utf8');
const distOrderMatch = html.match(/const DISTRICT_ORDER\s*=\s*(\[[\s\S]*?\]);/);
assert(distOrderMatch, 'Missing DISTRICT_ORDER in index.html');
const VALID_DISTRICTS = new Set(vm.runInNewContext(distOrderMatch[1]));

const ids = new Set();
const nameDistKeys = new Set();
const bucketCache = new Map();

for (const r of list) {
  assert(r.id && typeof r.id === 'string', 'Restaurant missing id');
  assert(!ids.has(r.id), `Duplicate restaurant id: ${r.id}`);
  ids.add(r.id);

  assert(r.name && r.district && r.address, `Missing core fields on ${r.id}`);
  assert(VALID_DISTRICTS.has(r.district), `Unknown district not in index.html DISTRICT_ORDER on ${r.id}: ${r.district}`);
  assert(r.district !== 'Gần Bình Thạnh', `Legacy imprecise district on ${r.id}`);
  assert(!GARBLED_ADDR_RE.test(r.address), `Garbled address on ${r.id}: ${r.address}`);
  assert(r.hours && String(r.hours).trim().length >= 5, `Missing hours on ${r.id}`);
  assert(!SCRAPED_HOURS_RE.test(r.hours || ''), `Unparsed live status in hours on ${r.id}: ${r.hours}`);

  // Verify address actually mentions the assigned district
  const expectedDist = r.district === 'Thảo Điền' ? 'thảo điền' : r.district.toLowerCase();
  assert(
    r.address.toLowerCase().includes(expectedDist),
    `District/address mismatch on ${r.id}: district="${r.district}" vs address="${r.address}"`
  );

  const ndKey = `${r.name.toLowerCase().trim()}|${r.district.toLowerCase()}`;
  assert(!nameDistKeys.has(ndKey), `Duplicate venue in same district: ${ndKey}`);
  nameDistKeys.add(ndKey);

  assert(VALID_VIBES.has(r.dateVibe), `Invalid dateVibe on ${r.id}: ${r.dateVibe}`);
  assert(VALID_BUDGETS.has(r.budgetTier), `Invalid budgetTier on ${r.id}: ${r.budgetTier}`);
  assert(Number.isFinite(Number(r.minPrice)) && Number(r.minPrice) > 0, `Invalid minPrice on ${r.id}: ${r.minPrice}`);
  assert(Number.isFinite(Number(r.maxPrice)) && Number(r.maxPrice) >= Number(r.minPrice), `Invalid maxPrice on ${r.id}: ${r.maxPrice}`);
  const ratingNum = Number(r.rating);
  const revCountNum = Number(r.reviewCount);
  assert(Number.isFinite(ratingNum) && ratingNum >= 0 && ratingNum <= 5, `Invalid rating on ${r.id}: ${r.rating}`);
  assert(Number.isFinite(revCountNum) && revCountNum >= 0, `Invalid reviewCount on ${r.id}: ${r.reviewCount}`);
  assert((ratingNum > 0) === (revCountNum > 0), `Inconsistent rating/reviewCount on ${r.id}: ${ratingNum}/${revCountNum}`);
  assert(Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)), `Invalid coords on ${r.id}`);
  assert(Number(r.lat) >= 10.6 && Number(r.lat) <= 10.95, `Lat out of HCMC bounds on ${r.id}: ${r.lat}`);
  assert(Number(r.lng) >= 106.45 && Number(r.lng) <= 106.9, `Lng out of HCMC bounds on ${r.id}: ${r.lng}`);
  assert(/^https?:\/\//i.test(r.image || ''), `Invalid image URL on ${r.id}: ${r.image}`);
  assert(/^https?:\/\//i.test(r.url || ''), `Invalid Google Maps URL on ${r.id}: ${r.url}`);
  assert(!(r.image || '').startsWith('evidence/'), `Dead evidence/ image reference on ${r.id}`);

  if (r.detailBucket) {
    if (!bucketCache.has(r.detailBucket)) {
      const bPath = path.join(detailsDir, `${r.detailBucket}.json`);
      assert(fs.existsSync(bPath), `Missing detail bucket file: ${bPath}`);
      bucketCache.set(r.detailBucket, JSON.parse(fs.readFileSync(bPath, 'utf8')));
    }
    const bucket = bucketCache.get(r.detailBucket);
    const entry = bucket.items?.[r.id];
    assert(entry, `Restaurant ${r.id} missing from details/${r.detailBucket}.json`);
    const entryRevs = Array.isArray(entry.r) ? entry.r : [];
    const entryMenus = Array.isArray(entry.m) ? entry.m : [];
    assert.equal(Number(r.detailRevCount || 0), entryRevs.length, `detailRevCount mismatch on ${r.id}`);
    assert.equal(Number(r.menuCount || 0), entryMenus.length, `menuCount mismatch on ${r.id}`);
    for (const ri of entryRevs) {
      assert(bucket.reviews[ri], `Broken review ref ${ri} on ${r.id}`);
    }
    for (const mi of entryMenus) {
      const m = bucket.menus[mi];
      assert(m && m.name && m.price, `Broken menu ref ${mi} on ${r.id}`);
      const isFalseContam =
        (/Cà Ri Dê Ấn Độ/i.test(m.name) && !/cà ri|ấn độ|indian/i.test(r.name + ' ' + r.category)) ||
        (/Bánh Đúc/i.test(m.name) && !/bánh đúc/i.test(r.name + ' ' + r.category)) ||
        /tô Beefsteak/i.test(m.name);
      assert(!isFalseContam, `Cross-contaminated menu on ${r.id}: ${m.name}`);
    }
  }
}

// Verify index.html search regex and XSS escaping remain intact
assert(html.includes('replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")'), 'Search regex escape corrupted');
assert(html.includes('escapeHtml(q)'), 'DOM XSS guard missing in geocodeUserAddress');
assert(html.includes('escapeHtml(rawQ)'), 'DOM XSS guard missing in empty search fallback');
assert(!fs.existsSync(path.join(REPO_DIR, 'evidence')), 'Dead evidence/ folder should stay removed');

console.log(`VERIFY PASS: ${list.length} curated date spots, ${bucketCache.size} detail buckets, 0 broken refs or district mismatches`);
