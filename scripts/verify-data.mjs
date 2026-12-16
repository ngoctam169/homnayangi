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

const ids = new Set();
const nameDistKeys = new Set();
const bucketCache = new Map();

for (const r of list) {
  assert(r.id && typeof r.id === 'string', 'Restaurant missing id');
  assert(!ids.has(r.id), `Duplicate restaurant id: ${r.id}`);
  ids.add(r.id);

  assert(r.name && r.district && r.address, `Missing core fields on ${r.id}`);
  assert(r.district !== 'Gần Bình Thạnh', `Legacy imprecise district on ${r.id}`);
  assert(!GARBLED_ADDR_RE.test(r.address), `Garbled address on ${r.id}: ${r.address}`);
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
  assert(Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)), `Invalid coords on ${r.id}`);
  assert(Number(r.lat) >= 10.6 && Number(r.lat) <= 10.95, `Lat out of HCMC bounds on ${r.id}: ${r.lat}`);
  assert(Number(r.lng) >= 106.45 && Number(r.lng) <= 106.9, `Lng out of HCMC bounds on ${r.id}: ${r.lng}`);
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
    for (const ri of entry.r || []) {
      assert(bucket.reviews[ri], `Broken review ref ${ri} on ${r.id}`);
    }
    for (const mi of entry.m || []) {
      const m = bucket.menus[mi];
      assert(m && m.name && m.price, `Broken menu ref ${mi} on ${r.id}`);
      assert(!CONTAMINATED_MENU_RE.test(m.name), `Cross-contaminated menu on ${r.id}: ${m.name}`);
    }
  }
}

// Verify index.html search regex and XSS escaping remain intact
const html = fs.readFileSync(indexHtmlPath, 'utf8');
assert(html.includes('replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")'), 'Search regex escape corrupted');
assert(html.includes('escapeHtml(q)'), 'DOM XSS guard missing in geocodeUserAddress');
assert(!fs.existsSync(path.join(REPO_DIR, 'evidence')), 'Dead evidence/ folder should stay removed');

console.log(`VERIFY PASS: ${list.length} curated date spots, ${bucketCache.size} detail buckets, 0 broken refs or district mismatches`);
