import fs from 'fs';
import path from 'path';

// ========================================================
// 扫 public/content/updates/*.md → 标题、日期、所属网站、版本、摘要
// → 输出 public/data/updates-index.json，供更新页（js/update.js）读取
//
// 1.0 时期的日志没有 @site，一律归为 v1；
// 2.0 起的日志要写 @site 和 @summary，各站的日志还要写 @version。
// ========================================================

const SITE = './public';   // 索引里的路径从这里算起，和网址一致
const UPDATES_DIR = `${SITE}/content/updates`;
const OUTPUT_PATH = `${SITE}/data/updates-index.json`;

// 分类，顺序就是同一天里的先后：1.0 → 2.0、主站、Blog、Ledger、1.0
const SITES = ['series', 'home', 'blog', 'ledger', 'v1'];
const VERSIONED = ['home', 'blog', 'ledger'];

// 真实存在的日期（2026-02-30 不算）
const isDay = (s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

// ============================================================
// 解析单个 md 文件 → 元数据对象
// ============================================================
function parseUpdate(filePath) {
  const lines = fs.readFileSync(filePath, 'utf-8').replace(/\r\n/g, '\n').split('\n');
  const fields = {};
  const bodyLines = [];
  let title = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (!title && trimmed.startsWith('# ')) { title = trimmed.slice(2).trim(); continue; }
    const field = trimmed.match(/^@(\w+):(.*)$/);
    if (field) { fields[field[1]] = field[2].trim(); continue; }
    bodyLines.push(line);
  }

  const name = path.basename(filePath, '.md');
  const date = fields.date || name.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '';
  const site = fields.site || 'v1';
  const version = fields.version || '';

  const fail = (message) => { throw new Error(`${name}.md：${message}`); };
  if (!title) fail('没有标题（# 开头的一行）');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('没有日期（@date: YYYY-MM-DD）');
  if (!isDay(date)) fail(`日期 ${date} 不存在`);
  if (!SITES.includes(site)) fail(`@site 只能是 ${SITES.join(' / ')}`);
  if (VERSIONED.includes(site) && !/^\d+\.\d+(–\d+\.\d+)?$/.test(version)) fail('要写 @version，例如 2.15 或 2.13–2.17');
  if (!/^[\w.-]{1,120}$/.test(name)) fail('文件名只能用字母、数字、点、横线，它会出现在网址里');

  return {
    file: path.relative(SITE, filePath).replace(/\\/g, '/'),
    title,
    date,
    site,
    version,
    summary: fields.summary || extractSummary(bodyLines),
  };
}

// ============================================================
// 从正文抽 1-2 句作为摘要(去标题/metadata/列表标号)
// ============================================================
function extractSummary(bodyLines) {
  const text = bodyLines
    .filter(l => {
      const t = l.trim();
      if (!t) return false;
      if (t.startsWith('#'))  return false;       // 标题
      if (t.startsWith('@'))  return false;       // metadata
      if (t.startsWith('---')) return false;      // 分割线
      if (t.startsWith('|'))  return false;       // 表格
      if (t.startsWith('```')) return false;      // 代码块
      if (t.startsWith('- ') || t.startsWith('* ')) return false; // 列表
      if (/^[一二三四五六七八九十]、|^\d+\./.test(t)) return false;
      return true;
    })
    .join(' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')   // 去粗体
    .replace(/`([^`]+)`/g, '$1')         // 去行内 code
    .replace(/\s+/g, ' ')
    .trim();

  // 取前 100 字 + 自动断句到句号
  if (text.length <= 100) return text;
  const cut = text.slice(0, 100);
  const lastDot = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('.'));
  if (lastDot > 40) return cut.slice(0, lastDot + 1);
  return cut + '…';
}

// ============================================================
// 主流程
// ============================================================
const items = fs.readdirSync(UPDATES_DIR)
  .filter(f => f.endsWith('.md'))
  .map(f => parseUpdate(path.join(UPDATES_DIR, f)));

// 日期新的在前；同一天先按分类，再按版本号从新到旧
const latest = (item) => item.version.split('–').pop().split('.').map(Number);
items.sort((a, b) => b.date.localeCompare(a.date)
  || SITES.indexOf(a.site) - SITES.indexOf(b.site)
  || latest(b)[0] - latest(a)[0]
  || latest(b)[1] - latest(a)[1]);

fs.writeFileSync(OUTPUT_PATH, JSON.stringify(items, null, 2) + '\n', 'utf-8');

console.log(`✓ 已写入:${OUTPUT_PATH}`);
console.log(`  共 ${items.length} 条更新,日期范围 ${items.at(-1).date} → ${items[0].date}`);
console.log('  分类:', SITES.map(s => `${s}=${items.filter(i => i.site === s).length}`).join(' '));
