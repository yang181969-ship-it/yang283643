// 更新日志的日期检查（npm run updates:test）：在临时目录里真的运行脚本，不碰 public/ 里的日志和索引
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "aggregate-updates.mjs");

// files：文件名 → 内容。返回 { code, err, index }
function run(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "home-updates-"));
  try {
    fs.mkdirSync(path.join(dir, "public/content/updates"), { recursive: true });
    fs.mkdirSync(path.join(dir, "public/data"));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, "public/content/updates", name), text);
    const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
    const out = path.join(dir, "public/data/updates-index.json");
    return { code: r.status, err: r.stderr, index: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : null };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const log = (date, title = "标题") => `# ${title}\n${date ? `@date: ${date}\n` : ""}\n正文。\n`;

test("不存在的日期：报错并指出文件，不写索引", () => {
  for (const date of ["2026-02-30", "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-01-00"]) {
    const r = run({ "a.md": log("2026-01-01"), "bad.md": log(date) });
    assert.notEqual(r.code, 0, date);
    assert.match(r.err, new RegExp(`bad\\.md：.*${date}`), date);
    assert.equal(r.index, null, date);
  }
  assert.match(run({ "2026-02-30-x.md": log("") }).err, /2026-02-30/, "文件名里的日期");
});

test("真实存在的日期照常，新的在前；没写 @date 用文件名里的", () => {
  const r = run({ "a.md": log("2024-02-29", "闰日"), "2026-12-31-b.md": log("", "年底") });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.index.map(x => [x.date, x.title]), [["2026-12-31", "年底"], ["2024-02-29", "闰日"]]);
});

test("没写日期：说要写什么", () => {
  assert.match(run({ "a.md": log("") }).err, /a\.md：没有日期（@date: YYYY-MM-DD）/);
});
