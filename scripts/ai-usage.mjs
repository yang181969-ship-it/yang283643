#!/usr/bin/env node
// ============================================================
// AI 用量：从本机的 Token Garden 读出每个月的总数，写成 public/data/ai-usage.json，供统计页读取。
//   只有每个月、每个工具的 token 总数和一个折算价钱，不含对话标题、提问、项目名和模型。
//   Token Garden 的数据只在这台电脑上；别的电脑上没有，就什么也不做，保留原来的文件。
//
//   node scripts/ai-usage.mjs --hook   由 .githooks/pre-commit 调用：写好后一起提交
//   node scripts/ai-usage.mjs          只更新文件
//
// months  按月的 token 数；有几个旧对话跨了月、分不清各用了多少，只算进 total
// cost    按 API 价格折算的美元数，只算有明细的 priced 个 token；其余是只有总数的 Codex 对话，算不出来
// until   数据里最后有用量的那天
// ============================================================

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const FILE = "public/data/ai-usage.json";
const hook = process.argv[2] === "--hook";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
process.chdir(git("rev-parse", "--show-toplevel"));

const garden = path.join(process.env.LOCALAPPDATA || "", "TokenGarden");
const open = name => new DatabaseSync(path.join(garden, name), { readOnly: true });
if (!process.env.LOCALAPPDATA || !fs.existsSync(path.join(garden, "garden.db"))) {
  if (!hook) console.log("这台电脑上没有 Token Garden 的数据，没有改动");
  process.exit(0);
}

const months = {};
let total = 0;
const add = (month, tool, n) => {
  total += n;
  if (!month) return;
  const m = (months[month] ??= { claude: 0, codex: 0 });
  m[tool] += n;
};

const db = open("garden.db");
// events 是有明细的用量，gaps 是只有总数的（都是 Codex 对话，d 为空表示不知道哪天）
for (const r of db.prepare("select substr(day, 1, 7) month, ch, sum(t) n from events group by 1, 2").all()) {
  add(r.month, r.ch === "Claude" ? "claude" : "codex", r.n);
}
const undated = [];
for (const r of db.prepare("select s, d, n from gaps where n > 0").all()) {
  if (r.d) add(r.d.slice(0, 7), "codex", r.n);
  else undated.push(r);
}
const { cost, priced, until } = db.prepare("select sum(c) cost, sum(t) priced, max(day) until from events").get();
db.close();

// 不知道哪天的：对话开始和结束在同一个月，就算那个月
const span = {};
if (undated.length && fs.existsSync(path.join(garden, "detail.db"))) {
  const detail = open("detail.db");
  const month = "strftime('%Y-%m', {}, 'unixepoch', 'localtime')";
  const find = detail.prepare(`select ${month.replace("{}", "t0")} a, ${month.replace("{}", "t1")} b from sessions where s = ?`);
  for (const r of undated) {
    const t = find.get(r.s);
    if (t?.a && t.a === t.b) span[r.s] = t.a;
  }
  detail.close();
}
for (const r of undated) add(span[r.s], "codex", r.n);

if (!total || !until) throw new Error("Token Garden 里没有读到用量");
const data = { until, total, cost: Math.round(cost || 0), priced, months: Object.fromEntries(Object.entries(months).sort()) };
fs.writeFileSync(FILE, JSON.stringify(data, null, 1) + "\n");
if (hook) git("add", "--", FILE);
else console.log(`${FILE}：到 ${until}，一共 ${total.toLocaleString("en-US")} token，折合约 $${data.cost}`);
