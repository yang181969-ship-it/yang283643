import fs from 'fs';
import path from 'path';

// ============================================================
// 站点统计聚合 → data/stats.json + data/site-meta.json
//
// 读源:
//   - data/notes-index.json        (笔记)
//   - data/updates-index.json      (更新,需先跑 aggregate:updates)
//   - data/playlist.json           (音乐与艺术家统计的真实数据源)
//
// 写出:
//   - data/stats.json   ── snapshots[] 月度累积快照 + dataCenter + recentChanges
//                          (统计页已于 2026-12 删除,数据继续按月积累,留给以后重构)
//   - data/site-meta.json ── 内容总数/累计天数/最新更新等单点指标(About 已删除,暂无页面读取,留给以后的统计页)
//
// 统计口径:内容总数 = 笔记。动漫与画廊已拆到 Life / Shelf 子站,2026-10 起不再统计;
// 更早的快照保留当时的 anime / gallery 分项与 total,不重算。
// 更新日志是网站自身的记录,不算内容,单独统计(totals.updates / snapshots[].updates)。
// ============================================================

const SITE_BIRTHDAY = '2026-04-13';

const NOTES_INDEX_PATH    = './data/notes-index.json';
const UPDATES_INDEX_PATH  = './data/updates-index.json';
const PLAYLIST_PATH       = './data/playlist.json';

const STATS_OUTPUT        = './data/stats.json';
const META_OUTPUT         = './data/site-meta.json';

// ============================================================
// 工具
// ============================================================
function safeReadJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')); }
  catch (err) { console.warn(`⚠ ${filePath} 解析失败:`, err.message); return fallback; }
}

function addCount(bucket, key, amount = 1) {
  const name = String(key || '').trim() || '其他';
  const value = Number(amount) || 0;
  if (!value) return;
  bucket[name] = (bucket[name] || 0) + value;
}

function toItems(bucket, limit = 8) {
  const sorted = Object.entries(bucket)
    .map(([name, value]) => [name, Number(value) || 0])
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));

  if (sorted.length <= limit) {
    return sorted.map(([name, value]) => ({ name, value }));
  }

  const head = sorted.slice(0, limit - 1);
  const rest = sorted.slice(limit - 1).reduce((sum, [, value]) => sum + value, 0);
  return [
    ...head.map(([name, value]) => ({ name, value })),
    { name: '其他', value: rest },
  ];
}

function makeChild(id, name, bucket, unit = '项') {
  const items = toItems(bucket);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (!total || !items.length) return null;
  return { id, name, total, unit, items };
}

function makeGroup(id, name, children) {
  const validChildren = children.filter(Boolean).filter(child => child.total > 0 && child.items?.length);
  if (!validChildren.length) return null;
  return { id, name, children: validChildren };
}

function stripMarkdown(text) {
  return String(text || '')
    .replace(/---[\s\S]*?---/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/[>#*_~|\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countTextChars(text) {
  return stripMarkdown(text).replace(/\s/g, '').length;
}

function countFileChars(filePath) {
  if (!filePath) return 0;
  const resolved = path.resolve(String(filePath));
  if (!fs.existsSync(resolved)) return 0;
  return countTextChars(fs.readFileSync(resolved, 'utf-8'));
}

function slugify(value) {
  const raw = String(value || 'item').trim();
  return encodeURIComponent(raw).replace(/%/g, '').toLowerCase() || 'item';
}

function noteMajorCategory(note) {
  const explicit = note.major || note.group || note.section;
  if (explicit) return explicit;

  const file = String(note.file || '').replace(/\\/g, '/').toLowerCase();
  if (file.includes('/math/')) return '数学';
  if (file.includes('/physics/')) return '物理';
  if (file.includes('/tools/') || file.includes('/tool/')) return '工具';
  if (file.includes('/site/') || file.includes('/website/')) return '网站';
  if (file.includes('/english/')) return '英语';
  if (file.includes('/diary/')) return '日记';
  return '杂谈';
}

function noteSubCategory(note) {
  return note.subcategory || note.category || '其他';
}

// 内容总数口径:笔记,不含更新日志(更新日志单独统计)
function contentTotal({ notes = 0 }) {
  return Number(notes) || 0;
}

function updateTypeName(update) {
  return update.primary || update.type || update.category || '其他';
}

function daysSince(dateStr) {
  if (!dateStr) return 0;
  const t = new Date(dateStr).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function thisMonthKey() {
  return todayISO().slice(0, 7);
}

function toISODate(value) {
  if (!value) return '';
  const text = String(value).trim();
  const direct = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (direct) return `${direct[1]}-${direct[2]}-${direct[3]}`;
  const time = new Date(text).getTime();
  if (Number.isNaN(time)) return '';
  return new Date(time).toISOString().slice(0, 10);
}

function fileDateFromSrc(src) {
  if (!src) return '';
  const cleanSrc = String(src).replace(/\\/g, '/').replace(/^(\.\.\/)+/, '').split(/[?#]/)[0];
  const filePath = path.resolve(cleanSrc);
  if (!fs.existsSync(filePath)) return '';
  try {
    return fs.statSync(filePath).mtime.toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function filenameFromSrc(src) {
  const cleanSrc = String(src || '').replace(/\\/g, '/').split(/[?#]/)[0];
  return cleanSrc.split('/').filter(Boolean).pop() || '图片';
}

function playlistTracks(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.tracks)) return data.tracks;
  return [];
}

function normalizeArtistName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ') || '未知歌手';
}

function buildMusicArtistStats(tracks) {
  const counts = new Map();
  tracks.forEach(track => {
    const artist = normalizeArtistName(track?.artist);
    counts.set(artist, (counts.get(artist) || 0) + 1);
  });

  const collator = new Intl.Collator('zh-CN');
  return [...counts.entries()]
    .sort(([nameA, countA], [nameB, countB]) =>
      countB - countA
      || collator.compare(nameA, nameB)
      || (nameA < nameB ? -1 : nameA > nameB ? 1 : 0)
    )
    .map(([name, count]) => ({ name, count }));
}

function compactChange(item, order) {
  const date = toISODate(item.date);
  const title = String(item.title || '').trim();
  const type = String(item.type || '').trim();
  if (!date || !title || !type) return null;

  return {
    date,
    title,
    type,
    page: item.page || '',
    href: item.href || '',
    order,
  };
}

function buildRecentChanges({ notes, updates, tracks }) {
  const changes = [];

  updates.forEach((item, index) => {
    changes.push(compactChange({
      date: item.date,
      title: item.title || '站点更新',
      type: item.type || '更新',
      page: item.page || 'update',
    }, 100000 + index));
  });

  notes.forEach((item, index) => {
    changes.push(compactChange({
      date: item.date,
      title: `新增笔记：${item.title || filenameFromSrc(item.file)}`,
      type: '笔记',
      page: 'notes',
    }, 200000 + index));
  });

  tracks.forEach((item, index) => {
    const title = item.artist
      ? `${item.title || filenameFromSrc(item.src)} - ${item.artist}`
      : `${item.title || filenameFromSrc(item.src)}`;
    changes.push(compactChange({
      date: item.dateAdded || item.addedAt || item.date || fileDateFromSrc(item.src),
      title: `新增音乐：${title}`,
      type: '音乐',
      page: 'home',
    }, 500000 + index));
  });

  return changes
    .filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order)
    .map(({ order, ...item }) => item);
}

// ============================================================
// 主流程
// ============================================================
console.log('▶ 站点统计聚合 ──────────────');

const notes      = safeReadJson(NOTES_INDEX_PATH, []);
const updates    = safeReadJson(UPDATES_INDEX_PATH, []);
const tracks     = playlistTracks(safeReadJson(PLAYLIST_PATH, { tracks: [] }));
const musicArtists = buildMusicArtistStats(tracks);
const prevStats  = safeReadJson(STATS_OUTPUT, { snapshots: [] });

console.log(`  笔记:${notes.length}  更新:${updates.length}  音乐:${tracks.length}`);

const recentChanges = buildRecentChanges({ notes, updates, tracks });

// ============================================================
// dataCenter:「网站数据中心」(原统计页左下)
// 一级/二级/三级数据都在构建期生成,浏览器端只负责渲染与切换
// ============================================================
const dataCenterGroups = [];

// 总览 ───────────────────────────────────────
// 内容构成与 totalContent / 快照 total 同一口径(笔记),环形图中心总数 = 内容总数。
// 音乐不算内容,继续在「资源 → 音乐」与 totals.music 中单独统计;更新日志见「更新概况」。
{
  const content = {};
  addCount(content, '笔记', notes.length);

  const updateTypes = {};
  updates.forEach(update => addCount(updateTypes, updateTypeName(update)));

  dataCenterGroups.push(makeGroup('overview', '总览', [
    makeChild('overview-content', '内容构成', content),
    makeChild('overview-updates', '更新概况', updateTypes, '条'),
  ]));
}

// 笔记 ───────────────────────────────────────
{
  const buckets = {};
  notes.forEach(note => {
    const major = noteMajorCategory(note);
    buckets[major] ||= {};
    addCount(buckets[major], noteSubCategory(note));
  });

  dataCenterGroups.push(makeGroup(
    'notes',
    '笔记',
    Object.entries(buckets).map(([major, bucket]) =>
      makeChild(`notes-${slugify(major)}`, major, bucket, '篇')
    )
  ));
}

// 资源 ───────────────────────────────────────
{
  const musicArtistBucket = {};
  musicArtists.forEach(({ name, count }) => addCount(musicArtistBucket, name, count));

  dataCenterGroups.push(makeGroup('resources', '资源', [
    makeChild('resources-music', '音乐', musicArtistBucket, '首'),
  ]));
}

// 写作 ───────────────────────────────────────
{
  const totalWords = {};
  const noteWords = {};
  const updateWords = {};

  notes.forEach(note => {
    const count = countFileChars(note.file);
    if (!count) return;
    addCount(totalWords, '笔记字数', count);
    addCount(noteWords, noteMajorCategory(note), count);
  });

  updates.forEach(update => {
    const count = countFileChars(update.file);
    if (!count) return;
    addCount(totalWords, '更新日志字数', count);
    addCount(updateWords, updateTypeName(update), count);
  });

  dataCenterGroups.push(makeGroup('writing', '写作', [
    makeChild('writing-total', '总字数构成', totalWords, '字'),
    makeChild('writing-notes', '笔记字数', noteWords, '字'),
    makeChild('writing-updates', '更新日志字数', updateWords, '字'),
  ]));
}

const dataCenter = {
  groups: dataCenterGroups.filter(Boolean),
};

// ============================================================
// snapshots:月度累积快照
// 同月重复跑会原地覆盖,不会重复累加;其他月份的快照原样保留(含 2026-10 之前的 anime / gallery 分项)
// ============================================================
const currentMonth = thisMonthKey();
const todaySnapshot = {
  date:    todayISO(),
  month:   currentMonth,
  notes:   notes.length,
  updates: updates.length,
  total:   contentTotal({ notes: notes.length }),
};

const snapshots = (prevStats.snapshots || []).filter(s => s.month !== currentMonth);
snapshots.push(todaySnapshot);
snapshots.sort((a, b) => a.month.localeCompare(b.month));

// ============================================================
// site-meta:单点指标(原 About 概览「站点统计」卡读取;About 已删除,留给以后的统计页)
// ============================================================
const allDates = [
  ...notes.map(n => n.date),
  ...tracks.map(t => t.dateAdded || t.addedAt || t.date || fileDateFromSrc(t.src)),
  ...updates.map(u => u.date),
].filter(Boolean).sort();

const siteMeta = {
  generatedAt:    new Date().toISOString(),
  siteBirthday:   SITE_BIRTHDAY,
  totalDays:      Math.max(1, daysSince(SITE_BIRTHDAY)),
  totalContent:   contentTotal({ notes: notes.length }),
  totals: {
    notes:   notes.length,
    updates: updates.length,
    music: tracks.length,
    musicArtists: musicArtists.length,
  },
  latestUpdate:   allDates[allDates.length - 1] || '',
};

// 口径自检:「总览 → 内容构成」的总数必须等于内容总数,避免再混入音乐等非内容分类
{
  const overviewContent = dataCenter.groups
    .find(group => group.id === 'overview')?.children
    .find(child => child.id === 'overview-content');
  if (overviewContent && overviewContent.total !== siteMeta.totalContent) {
    throw new Error(`内容构成总数 ${overviewContent.total} ≠ 内容总数 ${siteMeta.totalContent},请检查统计口径`);
  }
}

// ============================================================
// 写出
// ============================================================
fs.mkdirSync(path.dirname(STATS_OUTPUT), { recursive: true });

fs.writeFileSync(
  STATS_OUTPUT,
  JSON.stringify({ snapshots, dataCenter, recentChanges, generatedAt: siteMeta.generatedAt }, null, 2) + '\n',
  'utf-8'
);
fs.writeFileSync(
  META_OUTPUT,
  JSON.stringify(siteMeta, null, 2) + '\n',
  'utf-8'
);

console.log(`✓ 已写入 ${STATS_OUTPUT}`);
console.log(`✓ 已写入 ${META_OUTPUT}`);
console.log(`  快照数:${snapshots.length}  最新月份:${currentMonth}`);
console.log(`  最近变化:${recentChanges.length} 条`);
console.log(`  dataCenter:${dataCenter.groups.length} 组`);
