import fs from 'fs';

// ========================================================
// 读取编译好的 critical.css,内联进指定 HTML 的 <head>
// 并把原 style.css 的 <link> 改成异步加载
// ========================================================

const CRITICAL_CSS_PATH = './public/css/critical.css';
const HTML_FILES = [
  './public/index.html',
  './public/404.html',
];

// 每个 HTML 文件中,style.css 的引用可能是 ./css/style.css 或 ../css/style.css
const STYLE_LINK_PATTERNS = [
  /<link\s+rel="stylesheet"\s+href="\.\/css\/style\.css"\s*\/?>/,
  /<link\s+rel="stylesheet"\s+href="\.\.\/css\/style\.css"\s*\/?>/,
  /<link\s+rel="stylesheet"\s+href="css\/style\.css"\s*\/?>/,
];

// 1. 读取 critical.css
if (!fs.existsSync(CRITICAL_CSS_PATH)) {
  console.error(`✗ 未找到 ${CRITICAL_CSS_PATH},请先跑 npm run build:critical`);
  process.exit(1);
}

const criticalCSS = fs.readFileSync(CRITICAL_CSS_PATH, 'utf-8').trim();
console.log(`✓ 读取 critical.css (${(criticalCSS.length / 1024).toFixed(1)} KB)`);

// 2. 处理每个 HTML 文件
for (const htmlPath of HTML_FILES) {
  if (!fs.existsSync(htmlPath)) {
    console.log(`⚠ 跳过(文件不存在):${htmlPath}`);
    continue;
  }

  let html = fs.readFileSync(htmlPath, 'utf-8');
  
  // 更新已有内联块；重复构建得到相同结果，不生成可发布的旧页面备份。
  const inlineBlock = /(<!-- 关键 CSS:内联,首屏渲染零阻塞 -->\s*<style>)[\s\S]*?(<\/style>)/;
  if (inlineBlock.test(html)) {
    html = html.replace(inlineBlock, (_, start, end) => `${start}${criticalCSS}${end}`);
    fs.writeFileSync(htmlPath, html);
    console.log(`✓ 已刷新:${htmlPath}`);
    continue;
  }

  // 判断是根目录还是 html/ 子目录(决定 href 路径)
  const isSubdir = htmlPath.includes('/html/');
  // 保持和原 HTML 风格一致:子目录用 ../,根目录用裸路径
  const cssHref = isSubdir ? '../css/style.css' : 'css/style.css';

  // 构造要替换进去的内容
  const replacement = `<!-- 关键 CSS:内联,首屏渲染零阻塞 -->
  <style>${criticalCSS}</style>
  <!-- 面板 CSS:异步加载,不阻塞入口 -->
  <link rel="stylesheet" href="${cssHref}" id="panel-style" media="print" onload="this.media='all'" onerror="this.dataset.failed='1'">
  <noscript><link data-fallback rel="stylesheet" href="${cssHref}"></noscript>`;
  
  // 匹配并替换(同时支持 ./ 和 ../ 前缀)
  let replaced = false;
  for (const pattern of STYLE_LINK_PATTERNS) {
    if (pattern.test(html)) {
      html = html.replace(pattern, replacement);
      replaced = true;
      break;
    }
  }

  if (!replaced) {
    console.log(`⚠ 跳过(未找到 <link rel="stylesheet" href="...style.css">):${htmlPath}`);
    continue;
  }

  fs.writeFileSync(htmlPath, html);
  console.log(`✓ 已处理:${htmlPath}`);
}

console.log('\n完成：critical CSS 已同步。');
