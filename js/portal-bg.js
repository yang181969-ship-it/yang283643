/* =============================================================
 * js/portal-bg.js —— 主页背景图
 *
 * - 每次打开随机一张：当地时间 6～18 点抽亮的（time: "day"），其余时间抽暗的（"night"），"both" 两边都抽。
 *   刷新才换，且不和上一张重复；从别的页面回来保持原来那张（记在 sessionStorage）。地址加 ?bg=<id> 可以指定。
 * - 先显示内嵌的模糊小图，大图加载好再淡入。竖屏用裁切版 <id>-p.webp，横屏用 <id>.webp（assets/backgrounds/）。
 * - 轻微动效：云和极光流动、水面波纹（WebGL），星星、萤火虫、雪、薄雾、流星（canvas）。
 *   强弱统一由 STRENGTH 控制；系统设置了「减少动态效果」时只显示静态图；离开主页或切到后台时停下。
 * - 图片作者和授权显示在版权行下面。CC BY / CC BY-SA 的图必须署名，不要去掉。
 *
 * 这个脚本在 index.html 的 [data-portal-scene] 后面同步加载，让背景和时钟一起出现。
 *
 * 清单字段（坐标都是整张图上的比例，左上角为原点）：
 *   w h 尺寸；crop 竖屏版在整张图里的左右边界；focus 裁切时保留的位置；shade 整体压暗，让白字清楚
 *   flow 云、极光的范围（多边形）；drift 流动方向；luma 比这更暗的地方不动（树、山的剪影）；hold 不动的圆（太阳、月亮）
 *   water 水面范围，wave 波纹大小；stars / flies 星星、萤火虫的范围 [x0,y0,x1,y1]；snow 雪花数；mist 薄雾高度；meteor 偶尔有流星
 * 加图：协作记录/试样/背景试样/build.py 负责压缩和裁切，并算出 crop、blur。
 * ============================================================= */
(() => {
  "use strict";

  const STRENGTH = 0.6;

  const IMAGES = [
    { id: "revoy-aqueduct", name: "高架水道", time: "day", w: 2560, h: 1437, crop: [0.3473, 0.7684], author: "David Revoy", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:2022-02-18_Landscape-study-C-00h45_by-David-Revoy.jpg",
      focus: [.6, .4], shade: .26, mist: .88,
      blur: "UklGRq4AAABXRUJQVlA4IKIAAABQBACdASoYAA0APtFWo0uoJKMhsAgBABoJYgCdAB6R4ElktjTsbgi5G/pwAP7eKPLeSLuu1auc7hDjfU46Mm8oadOcrMuYhv+C+HMAcZwYZZvMIjMSCTxkUYV4zULpeC0MAS5vQkEeJoR8IX1xtxf+BEPLQns/D95hbBCxAHOwDS9cHmmVIt0m7tNSJm2HpgSMTDEu7mX/qK9uYphu6miwwAA=" },
    { id: "lighthouse", name: "灯塔落日", time: "day", w: 2560, h: 1425, crop: [0.1746, 0.5922], author: "Raghukamath", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Sunset_-_Landscape_digital_painting_made_in_krita.png",
      focus: [.3, .4], shade: .12, flow: [[[0, 0], [1, 0], [1, .34], [.6, .38], [.32, .38], [.2, .28], [0, .24]]], drift: [.01, 0], luma: .3, water: [[[0, .56], [.42, .54], [1, .56], [1, 1], [0, 1]]], wave: .7,
      blur: "UklGRpoAAABXRUJQVlA4II4AAADwAwCdASoYAA0APtFUo0uoJKMhsAgBABoJZgCsEfwAOvyB5ZPiP/kgAP6YEgjtPVOqnCPdwHsB1LhYDtA0zW/abNJ41e3asDxsdRcGspE7fefwzrBbea9dlEmE5ILnf5PQRbCO4+R7oQKNM4WqSivD3E49s9KGIkRbzBP7F3ujwcfIucVhrS8xNYhPq4AA" },
    { id: "revoy-temple", name: "新月神殿", time: "day", w: 2560, h: 1309, crop: [0.4191, 0.8027], author: "David Revoy", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:2016-06-06_environment-shichimi_ep17_livestream_by-David-Revoy.jpg",
      focus: [.68, .5], shade: .16, water: [[[.5, .83], [.95, .78], [.88, .97], [.44, .99]]], wave: .6, flies: [.1, .5, .9, .95],
      blur: "UklGRpwAAABXRUJQVlA4IJAAAABwBACdASoYAAwAPtFUo0uoJKMhsAgBABoJbACdH8ACu+I63HlEl559l5qtYADiV0hQjHC81r4RdBhdg104uafxknq6wwzKJyMSZHaej1giHV/hKTe1lnZzpQD+S+d2Ie0dzvROXjUJN/SgfwKfNFmnydjHRXi+P3gv+8+cJRqE6h2tAy9jxrD6BlsPJ5gAAAA=" },
    { id: "payne-sierra", name: "内华达山脉", time: "day", w: 2560, h: 1899, crop: [0.1773, 0.7336], author: "Edgar Alwin Payne", license: "公有领域", page: "https://commons.wikimedia.org/wiki/File:High_Sierra,_by_Edgar_Alwin_Payne.jpg",
      focus: [.4, .25], shade: .24,
      blur: "UklGRswAAABXRUJQVlA4IMAAAAAwBQCdASoYABIAPtFepE6oJSMiKAqpABoJQBOkJAAm49DrMYc7Y0PAHukGJrf6W1CToAD+sg1N0ClgcjWcVhNNFX+CEci41hzmTdOs3759FXGofPl16rKHUKMz6OQ4hnCjd0p+EMdJnzh045dLlyQO7vIMhuQdPJuOTwOLla9dgNz8AQEjeJv6YJh3iwy7d9/+2sx/91xZj+7EVfUyHyNCmDUxreefFviHIFvnSCrLRr3hKWd5UQ+1lU6lhvyAAAA=" },
    { id: "laurence-mckinley", name: "麦金利山", time: "day", w: 2560, h: 1706, crop: [0.2852, 0.7852], author: "Sydney Laurence", license: "公有领域", page: "https://commons.wikimedia.org/wiki/File:Mt._McKinley_by_Sydney_Laurence.JPG",
      focus: [.57, .3], shade: .16, mist: .5,
      blur: "UklGRoQAAABXRUJQVlA4IHgAAABwBACdASoYABAAPtFWpEuoJKOhsAgBABoJQBOmUGMEz/gGhzeZnl3lrDLxEAD8ggCq7FG7XSh1d3e/vvd1skCqBjJ3Tbs4Pa1znWUjNxMpFgTrFLd8HMFX+cc5iC6DDywbxbaVG4IDtIBsdeyTBz3U1Enl01WkAAA=" },
    { id: "snow-milkyway", name: "雪岭银河", time: "night", w: 2560, h: 1707, crop: [0.275, 0.775], author: "Vian", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Milky_way_above_the_mountains.jpg",
      focus: [.55, .2], stars: [0, 0, 1, .2], snow: 60,
      blur: "UklGRpYAAABXRUJQVlA4IIoAAABwBACdASoYABAAPtFUo0uoJKMhsAgBABoJZgCdMoRwACm/6SMfjyriEd9uEAD+3O/zraONow6JnjqUN2+nfKT1qVLjWbgAN00Ch1apyE9/E+/GDkN7AYI+A/neoPac+q8+fzpP3/EL+Yoh79ruHnjbQYc5e8e6ONw5uasClm28Rcd7Y4RyhvEmgAA=" },
    { id: "bolivia", name: "高原银河", time: "night", w: 2560, h: 1707, crop: [0.25, 0.75], author: "Thomas Fuhrmann", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Milky_way_seen_from_bolivian_high_altiplano_03.jpg",
      focus: [.5, .9], stars: [0, 0, 1, .55], meteor: true,
      blur: "UklGRoIAAABXRUJQVlA4IHYAAABwBACdASoYABAAPtFapkyoJSOiMAgBABoJaACACDAA0EOomG/lejSrP4cGYAD+7pImALn3T0GUcR07SWiGt4mrjk1RP/5pG9ssQQRh5eWrZgz3WleR4iJmZ7mVZXaFb8YrCY7nq2Aef9ZiDdeperNwssIFoIAA" },
    { id: "lake-arch", name: "湖上银河拱", time: "night", w: 2560, h: 1277, crop: [0.4695, 0.8438], author: "Šime Barešić", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:Milky_way_above_Lake_Sticada,_Croatia_-_Flickr_-_otrow_photography.jpg",
      focus: [.75, .6], water: [[[.22, .75], [1, .75], [1, 1], [.2, 1]]], wave: .6, stars: [0, 0, 1, .45], meteor: true,
      blur: "UklGRo4AAABXRUJQVlA4IIIAAAAQBACdASoYAAwAPtFUpEuoJKOhsAgBABoJQBOiP/wHfhxw9fvX9iCQ4AD+6UK89nqjsn+WmJZPDyzjUzEzGJO+dA2HmgLTQ1gfP5Et+1YM5BfDmLkJvuCCbC+fb9Ijcm9sMCc3JqqxMpr46GHAKGMPlow2G/7cvYml3kC7CqBYywgA" },
    { id: "desert-milkyway", name: "沙漠银河", time: "night", w: 2560, h: 1707, crop: [0.25, 0.75], author: "Chrdoerr", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Mesmerising_natural_beauty_-_the_milky_way_and_the_desert_at_Al_Quaa.jpg",
      focus: [.5, .9], stars: [0, 0, 1, .6], meteor: true,
      blur: "UklGRnoAAABXRUJQVlA4IG4AAAAwBACdASoYABAAPtFUo0uoJKMhsAgBABoJYgC7Ef/gKyRb3G4liGyIciAA/vFtLU1ceMQK06rKZtpgW4lU1ViO05WAT2Z7W+2WcFs2/Y3YU38KdZU3qtQvxEWzNHwSmRliVlz0VOFuJWO6HAAAAA==" },
    { id: "purple-sea", name: "紫色海岸", time: "day", w: 2560, h: 1707, crop: [0.2, 0.7], author: "Quino Al", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:Playa_del_Pe%C3%B1%C3%B3n_del_Cuervo_sunset._(Unsplash).jpg",
      focus: [.4, .6], shade: .06, flow: [[[0, 0], [1, 0], [1, .52], [0, .52]]], drift: [.013, 0], luma: .15, water: [[[.28, .64], [1, .64], [1, .88], [.6, .88], [.3, .8]]], wave: .8,
      blur: "UklGRpoAAABXRUJQVlA4II4AAABQBACdASoYABAAPtFUo0uoJKMhsAgBABoJbACdMoR3N6SAP7feQ5Ig16H8AP6exYCP8SEn3JrzHWsUrZazjcTISYU9a67+TXZfOdz1g01e/XOqnU+wOnqViBXBnkeKsLyh4H0/uDGITvNA4VeD8JgeqP21FPH8YiecwoiEi8vcee1d1S+S/SMr2/dgAAAA" },
    { id: "revoy-peak", name: "孤峰", time: "day", w: 2560, h: 1437, crop: [0.359, 0.7801], author: "David Revoy", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:2022-02-17_Landscape-study-B-22h34_by-David-Revoy.jpg",
      focus: [.62, .5], shade: .08, water: [[[.22, .84], [.5, .84], [.72, .95], [.3, .97]]], wave: .5,
      blur: "UklGRqgAAABXRUJQVlA4IJwAAACwBACdASoYAA0APtFYpEwoJSOiMAgBABoJbACdMoRwN6AAPAV35h0e3KSijrwAAPce5afzBNqXFv8hAORPQf3UmTa39pVDjQpbdZRO+I/6fv1tddBoWR/vMUlFuoWWSRLJz+A2ksuAkwyuEXPX22PR1Zi4b0HcarAHECKaOVuUWj1M6FGe3fjniy35zNDpgsqJ3iSGuRebQECAAAA=" },
    { id: "revoy-lake", name: "湖心小岛", time: "both", w: 2560, h: 1397, crop: [0.2836, 0.693], author: "David Revoy", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:2022-06-27_Landscape-study_by-David-Revoy.jpg",
      focus: [.48, .6], water: [[[0, .72], [.25, .75], [.8, .78], [.62, 1], [0, 1]]], wave: .8, flies: [.1, .5, .9, .95],
      blur: "UklGRo4AAABXRUJQVlA4IIIAAAAQBACdASoYAA0APtFUpEuoJKOhsAgBABoJZgCdMoACtBeG1CZ866QlgAD+2VjnYAeFqAUQE4P3IqEZyoadF1j7Uvrk3VbBOvA6lieDAj19tkLuBVcfLQC5qnwKm8RKq0+V+u8DBKfhAruGFPZGClGxZM/fEWSej7ppIbS7rEZQEmAA" },
    { id: "revoy-mesa", name: "红色台地", time: "day", w: 2560, h: 1437, crop: [0.3937, 0.8148], author: "David Revoy", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:2022-02-18_Landscape-study-D-01h51_by-David-Revoy.jpg",
      focus: [.68, .5], shade: .18, flow: [[[0, 0], [1, 0], [1, .34], [.52, .34], [.44, .58], [0, .58]]], drift: [.014, 0], luma: .2,
      blur: "UklGRr4AAABXRUJQVlA4ILIAAABwBACdASoYAA0APtFUo0uoJKMhsAgBABoJbACdMoMYAD1i0hRFqLzHpbVzAAD4/erRMSCNVS+59NA0n3ftjK2+Y4a96n8vm2s2K6wcltf+ofxSSqQ5a7z4f5XzkgwDaZeiWD4cCs7qV0SMqscz/yuVlU4riIeraFN7X1Xtksdgb96b61I35eHFj1gEPef2+tLc4GTsK7dteJq9ow8Xa7qqMwY5iQJ6BSmtmaub4WUBqAAA" },
    { id: "purple-milkyway", name: "紫色银河", time: "night", w: 2560, h: 1709, crop: [0.2246, 0.7254], author: "Nathan Anderson", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:Purple_Milky_Way_Silverthorne_(Unsplash).jpg",
      focus: [.45, .9], stars: [0, 0, 1, .7], meteor: true,
      blur: "UklGRmQAAABXRUJQVlA4IFgAAABQBACdASoYABAAPtFWpEuoJKOhsAgBABoJZACdMoADTrp017qnAjJ8v26AAP70LLS0ZAjIZsvNZw0x3ZwA9lz7td6SeByrLcy3pbwlQdMX9XBsgdcTqmQA" },
    { id: "lofoten", name: "罗弗敦极光", time: "night", w: 2560, h: 1707, crop: [0.275, 0.775], author: "Johannes Groll", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:Lofoten,_Norway_(Unsplash).jpg",
      focus: [.55, .8], flow: [[[0, 0], [1, 0], [1, .6], [.7, .62], [.62, .76], [.5, .7], [.3, .7], [0, .55]]], drift: [.011, .006], luma: .16, water: [[[.3, .93], [1, .93], [1, 1], [.3, 1]]], wave: .6, stars: [0, 0, 1, .5],
      blur: "UklGRqYAAABXRUJQVlA4IJoAAAAwBACdASoYABAAPtFUo0uoJKMhsAgBABoJagCdMoACPY+L1IF9H8ryaYAA/q2ZzlrxYNxLRt9Nz794PSn3sV+iJInqO9A5Y7zuTsrz0jNNS3FpCHsCKYUAOGzyiekDJ4g3fRePvFXioHluyDL3vzP9BK6FzIrCXggGvO7TuXy/wiWcxJXlCmuhBx4Svci8QnlHcVBlqhBacAAA" },
    { id: "aurora-lake", name: "极光倒影", time: "night", w: 2560, h: 1710, crop: [0.2496, 0.7504], author: "Jonatan Pie", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:On_the_edge_of_reflection_(Unsplash).jpg",
      focus: [.5, .7], flow: [[[0, 0], [1, 0], [1, .28], [.72, .56], [.45, .64], [.27, .54], [0, .58]]], drift: [.011, .005], luma: .16, water: [[[.16, .82], [.66, .82], [.74, .96], [.12, .98]]], wave: .7, stars: [0, 0, 1, .4],
      blur: "UklGRowAAABXRUJQVlA4IIAAAAAQBACdASoYABAAPtFWo0uoJKMhsAgBABoJagCdACHfx9j03RCJaYMZAAD+7t2GMN2nyc7pIqt5HmfXrHGeAsfvCyqJ0EKWvYyySQQIzQ0pcr0BwzTIFdteCcdv8q+19gf7y9R/DsZ49ZvgxMPdvd/0tU7ee+HtdSM/bIJ8rGwgAA==" },
    { id: "lapland", name: "拉普兰极光", time: "night", w: 2560, h: 1709, crop: [0.2496, 0.7504], author: "Vincent Guth", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:Aurora_borealis_over_Lapland_(Unsplash).jpg",
      focus: [.5, .6], flow: [[[0, 0], [1, 0], [1, .36], [.74, .48], [0, .48]]], drift: [.012, .005], luma: .18, snow: 90,
      blur: "UklGRoQAAABXRUJQVlA4IHgAAAAwBACdASoYABAAPtFUo0uoJKMhsAgBABoJQBOmUABwf1F5lCAFqL8ghuAA/tpGq7fzBryUkKCrnVbCs/ZqToFT9+d5TS2s5oqgLMunEJWXqzXtyjWqmQ7HoOqItc87qn3KjIG9rLteD4Mw4qvw5Ln8+6+V4ucAAAA=" },
    { id: "dunes", name: "暮色沙丘", time: "day", w: 2560, h: 1441, crop: [0.2891, 0.7113], author: "Joe Mania", license: "CC0", page: "https://commons.wikimedia.org/wiki/File:Desert_Dunes_(Unsplash).jpg",
      focus: [.5, .5], shade: .12, mist: .28,
      blur: "UklGRmYAAABXRUJQVlA4IFoAAACwAwCdASoYAA4APtFWpUwoJKOiMAgBABoJYwCdIMgDApombLREyAD44tZCxuhju4pjCZrQim+Q/HlcFX+jGwoy7IjipByrGRTIC1vB7QQ7K3MVXadeScgAAAA=" },
  ];

  const LICENSES = {
    "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
    "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
    "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
  };

  const scene = document.querySelector("[data-portal-scene]");
  if (!scene) return;
  const root = document.documentElement;
  const isHome = () => root.dataset.page === "home";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- 选哪一张 ---------- */
  const KEY = "y181-portal-bg";
  const byId = (id) => IMAGES.find((m) => m.id === id);

  function choose() {
    const asked = byId(new URLSearchParams(window.location.search).get("bg"));
    if (asked) return asked;
    let last = null;
    try { last = sessionStorage.getItem(KEY); } catch { /* 读不到就当第一次来 */ }
    const reload = performance.getEntriesByType?.("navigation")[0]?.type === "reload";
    if (byId(last) && !reload) return byId(last);
    const hour = new Date().getHours();
    const now = hour >= 6 && hour < 18 ? "day" : "night";
    const pool = IMAGES.filter((m) => m.id !== last && (m.time === now || m.time === "both"));
    const next = pool[Math.floor(Math.random() * pool.length)];
    try { sessionStorage.setItem(KEY, next.id); } catch { /* 存不了就每次都随机 */ }
    return next;
  }

  /* ---------- 图层：模糊小图 → 大图 → WebGL → 粒子 → 压暗 ---------- */
  const add = (tag, name) => {
    const node = document.createElement(tag);
    node.className = `portal-bg__${name}`;
    if (tag === "img") node.alt = "";
    scene.append(node);
    return node;
  };
  const blurEl = add("img", "blur"), photoEl = add("img", "photo"), glEl = add("canvas", "gl"), fxEl = add("canvas", "fx"), shadeEl = add("div", "shade");
  const fx = fxEl.getContext("2d");

  let current = null, portrait = false, ready = false, token = 0;
  let W = 1, H = 1, dpr = 1, parts = null, clock = 0, raf = 0, last = 0;

  /* ---------- WebGL：云、极光、水面 ---------- */
  const VERT = "attribute vec2 p;varying vec2 s;void main(){s=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
  const FRAG = `precision highp float;varying vec2 s;uniform sampler2D tex,mask;uniform vec2 off,vis,drift,crop;uniform float t,luma,wave,k;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
  vec3 img(vec2 q){return texture2D(tex,vec2((q.x-crop.x)/(crop.y-crop.x),q.y)).rgb;}
  // 流到暗处（树、山）时退回原来的颜色，免得把轮廓拖花
  vec3 flow(vec2 q,vec3 c0){vec3 c=img(q);return mix(c0,c,smoothstep(luma-.05,luma+.07,lum(c)));}
  void main(){
    vec2 uv=off+s*vis;vec3 c0=img(uv),c=c0;vec2 m=texture2D(mask,uv).rg;
    if(m.g>.004){
      float d=mix(260.,90.,smoothstep(.6,1.,uv.y));
      float a=sin(uv.y*d-t*1.1+n(uv*vec2(14.,40.)+t*.22)*6.);
      c=img(uv+m.g*wave*vec2(a*.0016+(n(uv*vec2(9.,60.)+vec2(0.,t*.5))-.5)*.0045,a*.0011));
      c*=1.+m.g*a*.012*k;
    }
    if(m.r>.004){
      vec2 v=drift*(.6+.8*n(uv*4.+t*.03))+vec2(0.,(n(uv*3.-t*.04)-.5)*.006*k);
      float a=fract(t/22.),b=fract(t/22.+.5);
      vec3 f=mix(flow(uv-v*(a-.5),c0),flow(uv-v*(b-.5),c0),abs(a*2.-1.));
      c=mix(c,f,m.r*smoothstep(luma-.05,luma+.07,lum(c0)));
    }
    gl_FragColor=vec4(c,1.);
  }`;
  let gl = null;
  const U = {};

  function initGL() {
    gl = glEl.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    const prog = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(prog, shader);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("[portal-bg] 动效没能启动，只显示静态图", gl.getProgramInfoLog(prog));
      gl = null;
      return;
    }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["tex", "mask", "off", "vis", "drift", "crop", "t", "luma", "wave", "k"]) U[name] = gl.getUniformLocation(prog, name);
    for (const unit of [0, 1]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    }
    gl.uniform1i(U.tex, 0);
    gl.uniform1i(U.mask, 1);
  }
  glEl.addEventListener("webglcontextlost", () => { gl = null; glEl.classList.remove("is-on"); });

  // 动的范围画成一张小图（红 = 云和极光，绿 = 水面）再羽化。自己做模糊：Safari 的 canvas 不支持 filter。
  const MW = 192, MH = 120;
  function maskData() {
    const canvas = document.createElement("canvas");
    canvas.width = MW;
    canvas.height = MH;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    const layer = (polygons, holes, radius) => {
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "#000";
      g.fillRect(0, 0, MW, MH);
      g.fillStyle = "#fff";
      for (const points of polygons || []) {
        g.beginPath();
        for (const [x, y] of points) g.lineTo(x * MW, (y >= 0.98 ? 1 : y) * MH);
        g.fill();
      }
      g.fillStyle = "#000";
      for (const [x, y, r] of holes || []) {
        g.beginPath();
        g.ellipse(x * MW, y * MH, r * MW, r * MH * (current.w / current.h), 0, 0, Math.PI * 2);
        g.fill();
      }
      const pixels = g.getImageData(0, 0, MW, MH).data;
      let a = Float32Array.from({ length: MW * MH }, (_, i) => pixels[i * 4]);
      for (let pass = 0; pass < 3; pass += 1) {
        for (const [step, size, lines, stride] of [[1, MW, MH, MW], [MW, MH, MW, 1]]) {
          const b = new Float32Array(a.length);
          for (let line = 0; line < lines; line += 1) for (let i = 0; i < size; i += 1) {
            let sum = 0;
            for (let d = -radius; d <= radius; d += 1) sum += a[line * stride + Math.min(size - 1, Math.max(0, i + d)) * step];
            b[line * stride + i * step] = sum / (radius * 2 + 1);
          }
          a = b;
        }
      }
      return a;
    };
    const red = layer(current.flow, current.hold, 3), green = layer(current.water, null, 1);
    const out = new Uint8Array(MW * MH * 4);
    for (let i = 0; i < red.length; i += 1) out.set([red[i], green[i], 0, 255], i * 4);
    return out;
  }

  const usesGL = () => gl && (current.flow || current.water);
  function upload() {
    if (!usesGL()) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photoEl);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MW, MH, 0, gl.RGBA, gl.UNSIGNED_BYTE, maskData());
    const [dx, dy] = current.drift || [0, 0];
    gl.uniform2f(U.drift, dx * STRENGTH, dy * STRENGTH);
    gl.uniform2f(U.crop, ...(portrait ? current.crop : [0, 1]));
    gl.uniform1f(U.luma, current.luma ?? 0.2);
    gl.uniform1f(U.wave, (current.wave || 0) * STRENGTH);
    gl.uniform1f(U.k, STRENGTH);
  }

  /* ---------- 粒子 ---------- */
  const between = (a, b) => a + Math.random() * (b - a);
  function makeParts() {
    const many = (n, make) => Array.from({ length: Math.round(n * STRENGTH) }, make);
    const within = (area, n, extra) => (area ? many(n, () => ({ x: between(area[0], area[2]), y: between(area[1], area[3]), p: between(0, 6.3), ...extra() })) : []);
    parts = {
      stars: within(current.stars, 46, () => ({ r: between(0.5, 1.4), s: between(0.4, 1.3) })),
      flies: within(current.flies, 26, () => ({ r: between(1, 2.1), s: between(0.2, 0.5) })),
      snow: many(current.snow || 0, () => ({ x: Math.random(), y: Math.random(), p: between(0, 6.3), r: between(0.7, 2.1), s: between(0.009, 0.026) })),
      mist: current.mist ? Array.from({ length: 4 }, (_, i) => ({ x: i / 4, y: current.mist + between(-0.04, 0.04), w: between(0.35, 0.6), s: between(0.003, 0.007), a: between(0.1, 0.17) * STRENGTH })) : [],
      meteor: current.meteor ? { next: clock + between(8, 18), at: -1 } : null,
    };
  }

  // 画面上看得到整张图的哪一块，和 object-fit: cover 一致
  function view() {
    const image = current.w / current.h, screen = W / H, [fx0, fy0] = current.focus;
    const vis = screen > image ? [1, image / screen] : [screen / image, 1];
    return { vis, off: [(1 - vis[0]) * fx0, (1 - vis[1]) * fy0] };
  }

  function drawParts(t, { vis, off }) {
    const X = (x) => (x - off[0]) / vis[0] * W, Y = (y) => (y - off[1]) / vis[1] * H;
    const dot = (x, y, r, color, alpha) => { fx.globalAlpha = alpha; fx.fillStyle = color; fx.beginPath(); fx.arc(x, y, r, 0, 7); fx.fill(); };
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.clearRect(0, 0, W, H);
    for (const m of parts.mist) {
      fx.save();
      fx.translate(X(((m.x + t * m.s) % 1.6) - 0.3), Y(m.y));
      fx.scale(m.w * W / vis[0] * 0.5, H * 0.09);
      const g = fx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(235, 240, 248, ${m.a})`);
      g.addColorStop(1, "rgba(235, 240, 248, 0)");
      fx.fillStyle = g;
      fx.fillRect(-1, -1, 2, 2);
      fx.restore();
    }
    for (const s of parts.stars) {
      const a = Math.max(0, Math.sin(t * s.s + s.p)) ** 3 * 0.75;
      if (a < 0.02) continue;
      dot(X(s.x), Y(s.y), s.r, "#fff", a);
      dot(X(s.x), Y(s.y), s.r * 3, "#cfe2ff", a * 0.14);
    }
    for (const s of parts.flies) {
      const x = X(s.x + Math.sin(t * s.s + s.p) * 0.01), y = Y(s.y + Math.sin(t * s.s * 1.4 + s.p * 2) * 0.012);
      const a = 0.15 + 0.6 * Math.max(0, Math.sin(t * s.s * 2.2 + s.p * 3));
      dot(x, y, s.r * 4, "#ffd27a", a * 0.14);
      dot(x, y, s.r, "#ffe9a8", a);
    }
    for (const s of parts.snow) dot(((s.x + Math.sin(t * 0.35 + s.p) * 0.01 + t * 0.003) % 1) * W, ((s.y + t * s.s) % 1) * H, s.r, "#fff", 0.2 + s.r * 0.18);
    const m = parts.meteor;
    if (m && t > m.next) {
      if (m.at < 0) Object.assign(m, { at: t, x: between(0.3, 0.9), y: between(0.03, 0.2) });
      const k = (t - m.at) / 0.9;
      if (k >= 1) Object.assign(m, { at: -1, next: t + between(18, 40) });
      else {
        const x = (m.x - k * 0.16) * W, y = (m.y + k * 0.12) * H, dx = W * 0.07, dy = -H * 0.07;
        const g = fx.createLinearGradient(x, y, x + dx, y + dy);
        g.addColorStop(0, "#fff");
        g.addColorStop(1, "rgba(255, 255, 255, 0)");
        fx.globalAlpha = Math.sin(k * Math.PI) * 0.7;
        fx.strokeStyle = g;
        fx.lineWidth = 1.5;
        fx.beginPath();
        fx.moveTo(x, y);
        fx.lineTo(x + dx, y + dy);
        fx.stroke();
      }
    }
    fx.globalAlpha = 1;
  }

  /* ---------- 播放 ---------- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 31) return; // 约 30 帧，省电
    clock += Math.min(now - last, 100) / 1000;
    last = now;
    const area = view();
    if (usesGL()) {
      gl.uniform2f(U.off, ...area.off);
      gl.uniform2f(U.vis, ...area.vis);
      gl.uniform1f(U.t, clock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      glEl.classList.add("is-on");
    }
    drawParts(clock, area);
  }

  function play() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (reduced.matches) {
      glEl.classList.remove("is-on");
      fx.clearRect(0, 0, fxEl.width, fxEl.height);
      return;
    }
    if (!ready || document.hidden || !isHome()) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function load() {
    const mine = ++token, position = current.focus.map((v) => `${v * 100}%`).join(" ");
    ready = false;
    play();
    portrait = W / H <= 0.75;
    glEl.classList.remove("is-on");
    blurEl.style.objectPosition = photoEl.style.objectPosition = position;
    blurEl.src = `data:image/webp;base64,${current.blur}`;
    shadeEl.style.opacity = current.shade || 0;
    photoEl.src = `assets/backgrounds/${current.id}${portrait ? "-p" : ""}.webp`;
    photoEl.decode().then(() => {
      if (mine !== token) return;
      photoEl.classList.add("is-on");
      if (!parts) makeParts();
      upload();
      ready = true;
      play();
    }).catch((error) => {
      // 大图加载失败时留着模糊小图，门户其余部分照常
      if (mine === token) console.warn("[portal-bg] 背景图没能加载", current.id, error);
    });
  }

  function resize() {
    if (!scene.clientWidth) return; // 不在主页时门户是隐藏的
    W = scene.clientWidth;
    H = scene.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    for (const canvas of [glEl, fxEl]) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    gl?.viewport(0, 0, glEl.width, glEl.height);
    if (current && portrait !== W / H <= 0.75) load(); // 手机横竖屏切换
  }

  /* ---------- 署名 ---------- */
  function credit() {
    const box = document.querySelector("[data-portal-credit]");
    if (!box || !current?.author) return;
    const link = (text, href) => {
      if (!href) return document.createTextNode(text);
      const a = document.createElement("a");
      a.textContent = text;
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener";
      return a;
    };
    const name = document.createElement("span");
    name.className = "portal-credit__name";
    name.textContent = `${current.name} · `;
    const source = link(current.author, current.page);
    source.prepend(name);
    source.title = "背景图来源（有裁切和调暗）";
    box.replaceChildren(source, " · ", link(current.license, LICENSES[current.license]));
    box.hidden = false;
  }

  // 第一次显示主页时才开始加载（直接打开动态页时不花这份流量）
  function start() {
    if (current || !isHome()) return;
    current = choose();
    initGL();
    resize();
    load();
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", credit, { once: true });
    else credit();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(scene);
    else window.addEventListener("resize", resize);
  }

  window.addEventListener("y181:pagechange", () => { start(); play(); });
  document.addEventListener("visibilitychange", play);
  reduced.addEventListener?.("change", play);
  start();
})();
