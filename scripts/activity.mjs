#!/usr/bin/env node
// ============================================================
// 每天改了几次：从 git 历史数出来，写成 { "2026-12-15": 3, … }，供主站的统计页读取。
//   只有日期和次数，不含提交说明和文件名。合并提交、自动任务（作者名以 [bot] 结尾）不算。
//   改网站和写文章都算，所以总数比版本号里的小版本多。
//
//   node scripts/activity.mjs --hook <文件>   由 .githooks/pre-commit 调用：算上这一次提交，写好后一起提交
//   node scripts/activity.mjs <文件>          按历史重算（合并冲突、amend 之后用；不管它，下次提交也会算对）
//
// 这份脚本在 Home、Blog、X-UI 三个仓库里是同一份，改的时候三处一起改。
// ============================================================

import { execFileSync } from "node:child_process";
import fs from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const hook = process.argv[2] === "--hook";
const file = process.argv[hook ? 3 : 2];
if (!file) {
  console.error("用法：node scripts/activity.mjs [--hook] <文件>");
  process.exit(1);
}
process.chdir(git("rev-parse", "--show-toplevel"));

const days = {};
const add = day => { days[day] = (days[day] || 0) + 1; };
for (const line of git("log", "--no-merges", "--date=format:%Y-%m-%d", "--format=%ad|%an").split("\n")) {
  if (line && !line.endsWith("[bot]")) add(line.slice(0, 10));
}
if (hook) add(new Date().toLocaleDateString("sv-SE"));   // 本机时区的 YYYY-MM-DD

// 一天一行：两边同时改了也好合并
fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(days).sort()), null, 1) + "\n");
if (hook) git("add", "--", file);
else console.log(`${file}：${Object.keys(days).length} 天，${Object.values(days).reduce((a, b) => a + b, 0)} 次`);
