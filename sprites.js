/* 山海灵境 · 2D 精灵美术层 v2
   RO 式 2.5D：3D 场景 + 2D 精灵。画风按用户参考图：写实感的可爱卡通——
   柔和体积上色（渐变+高光+软阴影）、细描边、毛发纹理、汉服人物。
   原创造型：灵狐 / 萨摩白犬 / 铃铛猫猫 + 镇民人物。 */
(function () {
  const OUT = '#6b4a38';            // 软描边（深棕，细线）
  const cache = new Map();
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  function cv() { const c = document.createElement('canvas'); c.width = c.height = 256; return [c, c.getContext('2d')]; }
  function grad(g, x, y, r, c1, c2) {
    const gr = g.createRadialGradient(x - r * .35, y - r * .4, r * .15, x, y, r * 1.25);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2); return gr;
  }
  function ell(g, x, y, rx, ry, fill, stroke = true) {
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = typeof stroke === 'string' ? stroke : OUT; g.lineWidth = 3; g.stroke(); }
  }
  function circ(g, x, y, r, fill, stroke = true) { ell(g, x, y, r, r, fill, stroke); }
  // 带体积感的椭球：左上受光、右下渐暗
  function ball(g, x, y, rx, ry, light, base, dark, stroke = true) {
    ell(g, x, y, rx, ry, grad(g, x, y, Math.max(rx, ry), light, dark), stroke);
    ell(g, x - rx * .34, y - ry * .42, rx * .42, ry * .3, '#ffffff38', false);
  }
  function path(g, pts, fill, stroke = true) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      if (p.length === 2) g.lineTo(p[0], p[1]);
      else if (p.length === 4) g.quadraticCurveTo(p[0], p[1], p[2], p[3]);
      else g.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
    }
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = OUT; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke(); }
  }
  function rr(g, x, y, w, h, r, fill) {
    g.beginPath(); g.roundRect(x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    g.strokeStyle = OUT; g.lineWidth = 3; g.stroke();
  }
  function line(g, x1, y1, x2, y2, color = OUT, w = 3) {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.stroke();
  }
  // 毛发纹理：在椭圆区域内画短弧毛流
  function fur(g, cx, cy, rx, ry, color, n = 90, len = 9, alpha = .5) {
    g.save(); g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.clip();
    g.strokeStyle = color; g.lineWidth = 2; g.lineCap = 'round'; g.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
      const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + (rnd() - .5) * 4, y + len * .6, x + (rnd() - .5) * 6, y + len);
      g.stroke();
    }
    g.restore(); g.globalAlpha = 1;
  }
  // 大而有光泽的眼睛（参考图式）
  function eye(g, x, y, color, big = 1) {
    ell(g, x, y, 8.5 * big, 12 * big, '#fff', false);
    ell(g, x, y + 1, 7 * big, 10.5 * big, grad(g, x, y, 11 * big, color, '#241612'), false);
    ell(g, x, y + 2, 3.6 * big, 6 * big, '#1c110c', false);
    circ(g, x - 2.6 * big, y - 4 * big, 2.9 * big, '#fff', false);
    circ(g, x + 3 * big, y + 4.5 * big, 1.7 * big, '#ffffffd8', false);
    g.beginPath(); g.ellipse(x, y - 1, 9 * big, 12.5 * big, 0, Math.PI * 1.02, Math.PI * 1.98);
    g.strokeStyle = '#3a2418'; g.lineWidth = 4; g.lineCap = 'round'; g.stroke();
  }
  function dotEye(g, x, y, r = 7) {
    circ(g, x, y, r, grad(g, x, y, r, '#5a4234', '#140d0a'), false);
    circ(g, x - r * .32, y - r * .36, r * .3, '#fff', false);
  }
  function blush(g, x, y, r = 10) {
    const gr = g.createRadialGradient(x, y, 1, x, y, r);
    gr.addColorStop(0, '#f6a58e99'); gr.addColorStop(1, '#f6a58e00');
    ell(g, x, y, r, r * .6, gr, false);
  }
  function fluff(g, cx, cy, rx, ry, r, light, dark) {
    const n = Math.max(9, Math.round(rx / 8));
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
      circ(g, x, y, r, grad(g, x, y, r, light, dark), '#d8d0c2');
    }
    ell(g, cx, cy, rx + r * .5, ry + r * .5, grad(g, cx, cy, rx, light, dark), false);
  }

  /* ---------------- 人物（汉服） ---------------- */
  const PEOPLE = {
    heroM:  { hair: '#4a3226', outfit: '#3f8a94', deep: '#2c646e', trim: '#f2d492', skin: '#ffd9b8', female: false },
    heroF:  { hair: '#5e3a2e', outfit: '#d95f6a', deep: '#b03e4c', trim: '#f6d9a0', skin: '#ffe3c8', female: true },
    clerk:  { hair: '#3c3c44', outfit: '#9a7a4e', deep: '#75582f', trim: '#e8d9ae', skin: '#f2c79b', female: false },
    officer:{ hair: '#2c2c34', outfit: '#46548a', deep: '#323e68', trim: '#d8b25e', skin: '#f2c79b', female: false, hat: '#33406a' },
    visitor:{ hair: '#5e4a7a', outfit: '#7d6ab0', deep: '#5a4a8a', trim: '#d9c8f2', skin: '#ffd9b8', female: true },
    hostInn:{ hair: '#6e3a2e', outfit: '#c96a52', deep: '#a04a38', trim: '#f6d9a0', skin: '#ffe3c8', female: true },
    hostTea:{ hair: '#33473c', outfit: '#5d9474', deep: '#406e54', trim: '#e6ecc8', skin: '#ffd9b8', female: true },
    hostShop:{ hair: '#8a5a34', outfit: '#d99a44', deep: '#b5762c', trim: '#fff0c0', skin: '#ffe3c8', female: true },
    hostHome:{ hair: '#4a4a52', outfit: '#8a9ab2', deep: '#64748e', trim: '#eef0e2', skin: '#f2c79b', female: false },
  };
  const lighten = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v + (255 - v) * f));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  };

  function drawPerson(g, p, dir, frame) {
    seed = 11;
    if (dir === 'side') return personSide(g, p, frame);
    const back = dir === 'back', swing = frame ? 1 : -1;
    const robe = grad(g, 128, 160, 95, lighten(p.outfit, .28), p.deep);
    // 长发（女）垂在身后
    if (p.female) {
      path(g, [[88, 60], [66, 140, 72, 210], [92, 224], [100, 150], [156, 150], [164, 224], [184, 210], [190, 140, 168, 60], [128, 32, 88, 60]],
        grad(g, 128, 120, 90, lighten(p.hair, .3), p.hair));
      fur(g, 84, 150, 14, 62, '#00000033', 26, 14, .35);
      fur(g, 172, 150, 14, 62, '#00000033', 26, 14, .35);
    }
    if (p.female) {
      // 汉服长裙：宽袖 + 曳地裙摆
      for (const s of [-1, 1]) {
        const ay = 168 + (s === swing ? -6 : 6);
        path(g, [[128 + s * 30, 116], [128 + s * 66, 132, 128 + s * 72, ay + 26], [128 + s * 52, ay + 40], [128 + s * 34, ay + 8], [128 + s * 26, 140]], robe);
        path(g, [[128 + s * 52, ay + 40], [128 + s * 72, ay + 26], [128 + s * 66, ay + 14], [128 + s * 46, ay + 28]], lighten(p.trim, .15));
        circ(g, 128 + s * 44, ay + 16, 10, grad(g, 128 + s * 44, ay + 16, 10, lighten(p.skin, .3), p.skin));
      }
      path(g, [[96, 110], [160, 110], [176, 196, 186, 240], [70, 240], [80, 196, 96, 110]], robe);
      // 裙摆褶皱与下摆金边
      for (const dx of [-38, -14, 12, 36]) {
        g.beginPath(); g.moveTo(128 + dx * .55, 158);
        g.quadraticCurveTo(128 + dx * .8, 200, 128 + dx, 238);
        g.strokeStyle = '#00000026'; g.lineWidth = 5; g.stroke();
      }
      path(g, [[72, 232], [184, 232], [186, 240], [70, 240]], p.trim, false);
      if (!back) {
        path(g, [[106, 110], [128, 142], [150, 110], [140, 104], [128, 126], [116, 104]], '#fff8ec');
        path(g, [[106, 110], [128, 142], [150, 110], [144, 106], [128, 132], [112, 106]], p.trim, false);
        rr(g, 94, 150, 68, 16, 7, p.trim);
        // 腰封蝴蝶结 + 流苏
        path(g, [[128, 158], [106, 146], [104, 168]], '#c94f4f');
        path(g, [[128, 158], [150, 146], [152, 168]], '#c94f4f');
        circ(g, 128, 158, 7, '#e86a6a');
        line(g, 124, 164, 120, 188, '#c94f4f', 4); line(g, 132, 164, 136, 188, '#c94f4f', 4);
        circ(g, 120, 191, 4, p.trim, false); circ(g, 136, 191, 4, p.trim, false);
      } else {
        rr(g, 94, 150, 68, 16, 7, p.trim);
        path(g, [[128, 158], [108, 148], [106, 170]], '#c94f4f');
        path(g, [[128, 158], [148, 148], [150, 170]], '#c94f4f');
      }
    } else {
      // 男装：交领袍 + 裤靴
      for (const s of [-1, 1]) {
        const lift = s === swing ? -6 : 0, dx = s * 16 + (s === swing ? 4 : -2);
        rr(g, 128 + dx - 13, 192 + lift, 26, 38, 10, grad(g, 128 + dx, 210, 26, '#5a5a66', '#33333e'));
        ell(g, 128 + dx + 3, 234 + lift, 17, 9, grad(g, 128 + dx, 232, 16, '#6e5638', '#40301e'));
      }
      for (const s of [-1, 1]) {
        const ay = 156 + (s === swing ? -8 : 8);
        path(g, [[128 + s * 32, 116], [128 + s * 60, 128, 128 + s * 62, ay + 14], [128 + s * 44, ay + 26], [128 + s * 28, 142]], robe);
        path(g, [[128 + s * 44, ay + 26], [128 + s * 62, ay + 14], [128 + s * 58, ay + 2], [128 + s * 42, ay + 14]], lighten(p.trim, .15));
        circ(g, 128 + s * 50, ay + 20, 10.5, grad(g, 128 + s * 50, ay + 20, 10, lighten(p.skin, .3), p.skin));
      }
      path(g, [[94, 110], [162, 110], [170, 182, 164, 206], [92, 206], [86, 182, 94, 110]], robe);
      path(g, [[92, 196], [164, 196], [164, 206], [92, 206]], p.trim, false);
      if (!back) {
        path(g, [[104, 110], [128, 146], [152, 110], [141, 104], [128, 128], [115, 104]], '#fff8ec');
        path(g, [[104, 110], [128, 146], [152, 110], [146, 105], [128, 136], [110, 105]], p.trim, false);
        rr(g, 92, 162, 72, 15, 6, p.trim);
        path(g, [[128, 170], [110, 160], [108, 180]], '#c94f4f');
        path(g, [[128, 170], [146, 160], [148, 180]], '#c94f4f');
        circ(g, 128, 170, 6.5, '#e86a6a');
        line(g, 124, 176, 121, 196, '#c94f4f', 4); line(g, 132, 176, 135, 196, '#c94f4f', 4);
      } else {
        // 背包
        rr(g, 100, 118, 56, 60, 15, grad(g, 128, 148, 44, '#c99a62', '#8a6238'));
        rr(g, 109, 131, 38, 28, 10, '#bd8a52');
        circ(g, 128, 145, 7, p.trim);
        rr(g, 92, 162, 72, 15, 6, p.trim);
      }
    }
    // 头：圆润脸颊 + 耳朵
    circ(g, 82, 84, 10, grad(g, 82, 84, 10, lighten(p.skin, .3), p.skin));
    circ(g, 174, 84, 10, grad(g, 174, 84, 10, lighten(p.skin, .3), p.skin));
    if (p.female && !back) for (const s of [-1, 1]) {
      line(g, 128 + s * 46, 92, 128 + s * 46, 108, '#d8a84c', 3);
      circ(g, 128 + s * 46, 113, 5, '#e86a6a');
    }
    ball(g, 128, 78, 47, 45, lighten(p.skin, .35), p.skin, lighten(p.skin, -.12) === p.skin ? p.skin : '#e8b48e');
    if (back) {
      path(g, [[81, 86], [78, 38, 104, 27], [128, 21, 152, 27], [178, 38, 175, 86], [170, 118, 155, 124], [140, 109], [128, 121], [116, 109], [101, 124], [86, 118, 81, 86]],
        grad(g, 128, 70, 62, lighten(p.hair, .35), p.hair));
      fur(g, 128, 78, 42, 40, '#0000002e', 40, 13, .4);
    } else {
      // 头发：侧分刘海 + 光泽带
      path(g, [[81, 80], [78, 36, 106, 26], [130, 20, 154, 27], [178, 38, 175, 80], [163, 56], [151, 76], [139, 52], [127, 73], [112, 52], [99, 76], [89, 56]],
        grad(g, 128, 52, 58, lighten(p.hair, .4), p.hair));
      g.beginPath(); g.ellipse(112, 40, 26, 10, -.35, 0, Math.PI * 2);
      g.fillStyle = '#ffffff30'; g.fill();
      eye(g, 107, 88, '#6e4630', 1.05); eye(g, 149, 88, '#6e4630', 1.05);
      blush(g, 93, 104, 12); blush(g, 163, 104, 12);
      ell(g, 128, 99, 4, 3, '#e8a888', false);
      g.beginPath(); g.arc(128, 103, 7, .15 * Math.PI, .85 * Math.PI);
      g.strokeStyle = '#b06a58'; g.lineWidth = 3.4; g.lineCap = 'round'; g.stroke();
      line(g, 96, 70, 116, 66, '#4a3226', 4); line(g, 140, 66, 160, 70, '#4a3226', 4);
    }
    if (p.female) {
      // 高髻 + 金钗红珠
      ball(g, 128, 24, 19, 16, lighten(p.hair, .35), p.hair, p.hair);
      line(g, 104, 16, 152, 30, '#d8a84c', 4);
      circ(g, 104, 16, 6, '#e86a6a'); circ(g, 152, 30, 5, '#f2d492');
      circ(g, 128, 20, 7, '#e86a6a'); circ(g, 128, 20, 3.4, '#ffd76a', false);
      path(g, [[110, 34], [96, 22], [100, 42]], '#e86a8a');
      path(g, [[146, 34], [160, 22], [156, 42]], '#e86a8a');
    } else if (p.hat) {
      path(g, [[83, 54], [91, 24, 128, 19], [165, 24, 173, 54], [150, 62], [106, 62]],
        grad(g, 128, 38, 48, lighten(p.hat, .3), p.hat));
      rr(g, 79, 52, 98, 13, 6, '#2c3858'); circ(g, 128, 38, 8, '#f2d492');
    } else {
      // 束发 + 金冠
      ball(g, 128, 22, 14, 12, lighten(p.hair, .35), p.hair, p.hair);
      rr(g, 114, 28, 28, 10, 5, grad(g, 128, 33, 16, '#f6dc9a', '#c9964c'));
      circ(g, 128, 33, 5, '#5db8a8');
      line(g, 108, 30, 148, 30, '#d8a84c', 3.4);
    }
  }

  function personSide(g, p, frame) {
    seed = 13;
    const swing = frame ? 1 : -1;
    const robe = grad(g, 128, 160, 90, lighten(p.outfit, .28), p.deep);
    if (p.female) {
      path(g, [[106, 56], [76, 140, 80, 214], [104, 226], [112, 130]], grad(g, 100, 140, 80, lighten(p.hair, .3), p.hair));
      path(g, [[104, 110], [148, 110], [168, 196, 178, 240], [84, 240], [92, 180, 104, 110]], robe);
      path(g, [[86, 232], [176, 232], [178, 240], [84, 240]], p.trim, false);
      rr(g, 100, 150, 54, 15, 7, p.trim);
      const ay = 166 + swing * 8;
      path(g, [[134, 118], [162, 134, 164, ay + 22], [146, ay + 34], [128, 140]], robe);
      circ(g, 152, ay + 26, 10, grad(g, 152, ay + 26, 10, lighten(p.skin, .3), p.skin));
    } else {
      for (const s of [-1, 1]) {
        const dx = s * swing * 19, lift = s === swing ? 0 : -7;
        rr(g, 114 + dx, 188 + lift, 25, 40, 10, grad(g, 126 + dx, 208, 26, '#5a5a66', '#33333e'));
        ell(g, 132 + dx, 234 + lift, 17, 9, '#4a3826');
      }
      rr(g, 86, 120, 34, 54, 13, grad(g, 103, 147, 36, '#c99a62', '#8a6238'));
      path(g, [[104, 110], [148, 110], [156, 178, 150, 204], [102, 204], [96, 160, 104, 110]], robe);
      rr(g, 102, 162, 52, 15, 6, p.trim);
      const ay = 156 + swing * 10;
      path(g, [[132, 118], [158, 132, 156, ay + 16], [140, ay + 28], [124, 140]], robe);
      circ(g, 148, ay + 22, 10.5, grad(g, 148, ay + 22, 10, lighten(p.skin, .3), p.skin));
    }
    ball(g, 128, 78, 45, 44, lighten(p.skin, .35), p.skin, '#e8b48e');
    path(g, [[85, 88], [80, 36, 112, 25], [143, 19, 167, 38], [173, 64], [157, 50], [147, 71], [133, 48], [116, 69], [101, 50], [91, 73]],
      grad(g, 128, 52, 56, lighten(p.hair, .4), p.hair));
    g.beginPath(); g.ellipse(112, 40, 24, 9, -.35, 0, Math.PI * 2); g.fillStyle = '#ffffff30'; g.fill();
    eye(g, 147, 88, '#6e4630', 1.05);
    blush(g, 159, 104, 10);
    g.beginPath(); g.arc(157, 102, 6, .1 * Math.PI, .8 * Math.PI);
    g.strokeStyle = '#b06a58'; g.lineWidth = 3.2; g.stroke();
    if (p.female) {
      ball(g, 110, 24, 17, 14, lighten(p.hair, .35), p.hair, p.hair);
      circ(g, 110, 20, 6.5, '#e86a6a'); line(g, 92, 16, 130, 30, '#d8a84c', 3.6);
    } else if (p.hat) {
      path(g, [[87, 54], [95, 24, 130, 19], [163, 24, 171, 54], [149, 62], [107, 62]], grad(g, 128, 38, 46, lighten(p.hat, .3), p.hat));
      rr(g, 83, 52, 94, 13, 6, '#2c3858');
    } else {
      ball(g, 114, 22, 13, 11, lighten(p.hair, .35), p.hair, p.hair);
      rr(g, 101, 28, 26, 10, 5, '#e8c87a'); circ(g, 114, 33, 4.6, '#5db8a8');
    }
  }

  /* ---------------- 灵宠 ---------------- */
  function foxFront(g, frame) {
    seed = 21;
    const bob = frame ? -3 : 0;
    // 大尾巴右侧卷出，毛流纹理
    path(g, [[166, 218], [226, 212, 236, 148], [230, 100, 196, 92], [170, 88, 166, 120], [188, 132, 190, 170], [186, 202, 166, 218]],
      grad(g, 200, 150, 72, '#f6a85c', '#d8762e'));
    path(g, [[230, 100], [196, 92], [170, 88, 166, 120], [188, 116, 206, 126], [222, 120, 230, 100]], '#fff3e0');
    fur(g, 202, 162, 26, 52, '#b85a1e', 60, 12, .45);
    ball(g, 122, 198 + bob, 53, 43, '#f8b06a', '#f09644', '#d8762e');
    ell(g, 122, 205 + bob, 32, 34, grad(g, 122, 205 + bob, 34, '#fffaf0', '#f2ddc0'), false);
    fur(g, 122, 198 + bob, 48, 38, '#c96a28', 46, 9, .35);
    for (const s of [-1, 1]) {
      ball(g, 122 + s * 34, 236, 17, 10, '#f8b06a', '#e8873c', '#c96a28');
      line(g, 122 + s * 34 - 5, 232, 122 + s * 34 - 5, 240, '#a85a28', 2.6);
      line(g, 122 + s * 34 + 5, 232, 122 + s * 34 + 5, 240, '#a85a28', 2.6);
    }
    for (const s of [-1, 1]) {
      path(g, [[122 + s * 34, 74], [122 + s * 62, 6], [122 + s * 80, 66], [122 + s * 52, 90]],
        grad(g, 122 + s * 56, 46, 42, '#f8b06a', '#d8762e'));
      path(g, [[122 + s * 45, 66], [122 + s * 61, 24], [122 + s * 70, 62]], '#ffd9c2');
      path(g, [[122 + s * 56, 28], [122 + s * 62, 6], [122 + s * 72, 38]], '#6e4630');
    }
    ball(g, 122, 110 + bob, 65, 57, '#f8b878', '#f09644', '#dc7e34');
    path(g, [[60, 118], [42, 140], [66, 148], [56, 168], [92, 160], [96, 128]], '#fff3e0');
    path(g, [[184, 118], [202, 140], [178, 148], [188, 168], [152, 160], [148, 128]], '#fff3e0');
    ell(g, 122, 138 + bob, 41, 31, grad(g, 122, 138 + bob, 36, '#fffaf0', '#f2ddc0'), false);
    fur(g, 122, 96 + bob, 56, 36, '#c96a28', 52, 9, .32);
    path(g, [[122, 66 + bob], [133, 83 + bob], [122, 98 + bob], [111, 83 + bob]], grad(g, 122, 82 + bob, 16, '#ffe89a', '#e8a83c'));
    eye(g, 96, 114 + bob, '#c96a28', 1.12); eye(g, 148, 114 + bob, '#c96a28', 1.12);
    ell(g, 122, 134 + bob, 9.5, 7.5, grad(g, 122, 134 + bob, 9, '#6e4a3a', '#2e1c14'));
    circ(g, 119, 131 + bob, 2.6, '#ffffffcc', false);
    g.beginPath(); g.arc(114, 142 + bob, 8, .1 * Math.PI, .9 * Math.PI); g.strokeStyle = '#8a5638'; g.lineWidth = 3.2; g.stroke();
    g.beginPath(); g.arc(130, 142 + bob, 8, .1 * Math.PI, .9 * Math.PI); g.stroke();
    blush(g, 78, 134 + bob, 11); blush(g, 166, 134 + bob, 11);
    g.beginPath(); g.ellipse(122, 170 + bob, 34, 14, 0, .15 * Math.PI, .85 * Math.PI);
    g.strokeStyle = '#c94f4f'; g.lineWidth = 9; g.stroke();
    circ(g, 122, 184 + bob, 10, grad(g, 122, 184 + bob, 10, '#ffe89a', '#d8a03c'));
    line(g, 115, 188 + bob, 129, 188 + bob, '#a8762a', 2.6);
  }

  function dogFront(g, frame) {
    seed = 31;
    const bob = frame ? -3 : 0;
    // 卷尾在身后右上
    circ(g, 194, 98 + bob, 28, grad(g, 194, 98 + bob, 28, '#ffffff', '#ddd5c8'), '#d8d0c2');
    circ(g, 202, 84 + bob, 19, grad(g, 202, 84 + bob, 19, '#ffffff', '#e2dacC'), '#d8d0c2');
    fur(g, 196, 94 + bob, 22, 22, '#c9c0b0', 40, 9, .5);
    // 身体：蓬松毛团 + 前腿立柱（参考图站姿）
    fluff(g, 122, 192 + bob, 46, 34, 25, '#ffffff', '#e0d8ca');
    fur(g, 122, 196 + bob, 52, 38, '#cfc6b4', 130, 11, .55);
    for (const s of [-1, 1]) {
      rr(g, 122 + s * 30 - 15, 196 + bob, 30, 42, 13, grad(g, 122 + s * 30, 216, 26, '#ffffff', '#ddd5c8'));
      fur(g, 122 + s * 30, 216 + bob, 13, 20, '#cfc6b4', 30, 9, .5);
      ell(g, 122 + s * 30, 240, 17, 9, grad(g, 122 + s * 30, 240, 16, '#ffffff', '#d8d0c2'));
      line(g, 122 + s * 30 - 6, 236, 122 + s * 30 - 6, 243, '#c0b6a4', 2.4);
      line(g, 122 + s * 30 + 6, 236, 122 + s * 30 + 6, 243, '#c0b6a4', 2.4);
    }
    // 耳朵
    for (const s of [-1, 1]) {
      path(g, [[122 + s * 36, 72], [122 + s * 50, 22], [122 + s * 62, 16], [122 + s * 84, 58], [122 + s * 56, 88]],
        grad(g, 122 + s * 60, 50, 40, '#ffffff', '#e2dacc'));
      path(g, [[122 + s * 48, 62], [122 + s * 56, 34], [122 + s * 70, 58]], '#f2b8c0');
      fur(g, 122 + s * 60, 52, 16, 26, '#cfc6b4', 24, 8, .45);
    }
    // 大毛领（萨摩标志）：两层蓬松围脖
    fluff(g, 122, 122 + bob, 58, 50, 27, '#ffffff', '#ddd5c8');
    fluff(g, 122, 108 + bob, 50, 43, 24, '#ffffff', '#e6ded0');
    ell(g, 122, 104 + bob, 54, 48, grad(g, 122, 104 + bob, 56, '#ffffff', '#e8e0d2'), false);
    fur(g, 122, 128 + bob, 56, 38, '#cfc6b4', 150, 12, .5);
    fur(g, 122, 84 + bob, 44, 26, '#d8d0c0', 60, 9, .4);
    dotEye(g, 98, 100 + bob, 8); dotEye(g, 146, 100 + bob, 8);
    ell(g, 122, 120 + bob, 12, 9, grad(g, 122, 120 + bob, 12, '#5a4a42', '#140d0a'));
    circ(g, 118, 116 + bob, 3.2, '#ffffffd8', false);
    // 微笑 + 小舌头
    path(g, [[103, 131 + bob], [122, 149 + bob], [141, 131 + bob], [137, 145 + bob], [122, 155 + bob], [107, 145 + bob]], '#7a4638');
    ell(g, 122, 147 + bob, 11, 9, grad(g, 122, 147 + bob, 11, '#f6a8b8', '#e87a92'));
    line(g, 122, 140 + bob, 122, 153 + bob, '#d96a84', 2.6);
    blush(g, 79, 125 + bob, 12); blush(g, 165, 125 + bob, 12);
    // 薰衣草蝴蝶结（参考图）
    path(g, [[122, 168 + bob], [92, 154 + bob], [90, 182 + bob]], grad(g, 104, 168 + bob, 20, '#d8d4ec', '#a8a2cc'));
    path(g, [[122, 168 + bob], [152, 154 + bob], [154, 182 + bob]], grad(g, 140, 168 + bob, 20, '#d8d4ec', '#a8a2cc'));
    path(g, [[116, 176 + bob], [108, 196 + bob], [122, 190 + bob]], '#b8b2d8');
    path(g, [[128, 176 + bob], [136, 196 + bob], [122, 190 + bob]], '#b8b2d8');
    circ(g, 122, 168 + bob, 8.5, grad(g, 122, 168 + bob, 9, '#e8e4f6', '#b0aacc'));
  }

  function catFront(g, frame, tiger) {
    seed = 41;
    const bob = frame ? -3 : 0;
    const furC = tiger ? '#f0a24a' : '#f2e3c8', light = tiger ? '#f8c078' : '#fbf0da',
      dark = tiger ? '#d67e2e' : '#dec49c', stripe = tiger ? '#c96a28' : '#c9a878';
    path(g, [[170, 220], [220, 214, 226, 158], [228, 114, 202, 102], [184, 94, 180, 120], [196, 128, 198, 166], [192, 204, 170, 220]],
      grad(g, 202, 160, 62, light, dark));
    for (const [x, y] of [[207, 128], [211, 158], [205, 188]]) line(g, x - 12, y, x + 12, y - 6, stripe, 7);
    fur(g, 202, 166, 20, 46, stripe, 36, 10, .4);
    ball(g, 122, 200 + bob, 51, 41, light, furC, dark);
    ell(g, 122, 208 + bob, 30, 30, grad(g, 122, 208 + bob, 32, '#fffaf0', '#f2e2c8'), false);
    fur(g, 122, 200 + bob, 46, 36, stripe, 44, 9, .32);
    for (const s of [-1, 1]) {
      ball(g, 122 + s * 32, 238, 17, 10, light, furC, dark);
      ell(g, 122 + s * 32, 240, 7, 5, '#f2a0a8', false);
    }
    for (const s of [-1, 1]) {
      path(g, [[122 + s * 36, 72], [122 + s * 54, 14], [122 + s * 80, 62], [122 + s * 54, 88]],
        grad(g, 122 + s * 56, 50, 40, light, dark));
      path(g, [[122 + s * 47, 62], [122 + s * 55, 30], [122 + s * 68, 59]], '#f6b8c0');
    }
    ball(g, 122, 112 + bob, 63, 55, light, furC, dark);
    ell(g, 122, 140 + bob, 39, 29, grad(g, 122, 140 + bob, 36, '#fffaf0', '#f2e2c8'), false);
    fur(g, 122, 100 + bob, 54, 38, stripe, 50, 9, .3);
    for (const dx of [-22, 0, 22]) line(g, 122 + dx, 62 + bob, 122 + dx * .8, 82 + bob, stripe, 7);
    for (const s of [-1, 1]) {
      line(g, 122 + s * 53, 120 + bob, 122 + s * 39, 126 + bob, stripe, 6);
      line(g, 122 + s * 51, 136 + bob, 122 + s * 39, 138 + bob, stripe, 6);
    }
    eye(g, 97, 114 + bob, tiger ? '#c96a28' : '#4e8a5a', 1.12);
    eye(g, 147, 114 + bob, tiger ? '#c96a28' : '#4e8a5a', 1.12);
    path(g, [[114, 134 + bob], [130, 134 + bob], [122, 143 + bob]], '#e87a8a');
    g.beginPath(); g.arc(114, 143 + bob, 8, .1 * Math.PI, .9 * Math.PI); g.strokeStyle = '#8a6a58'; g.lineWidth = 3.2; g.stroke();
    g.beginPath(); g.arc(130, 143 + bob, 8, .1 * Math.PI, .9 * Math.PI); g.stroke();
    for (const s of [-1, 1]) for (const dy of [-4, 4])
      line(g, 122 + s * 34, 136 + bob + dy, 122 + s * 68, 132 + bob + dy * 2, '#c0ae90', 2.4);
    blush(g, 80, 136 + bob, 11); blush(g, 164, 136 + bob, 11);
    g.beginPath(); g.ellipse(122, 170 + bob, 32, 13, 0, .15 * Math.PI, .85 * Math.PI);
    g.strokeStyle = '#c94f4f'; g.lineWidth = 9; g.stroke();
    circ(g, 122, 184 + bob, 10, grad(g, 122, 184 + bob, 10, '#ffe89a', '#d8a03c'));
    line(g, 115, 188 + bob, 129, 188 + bob, '#a8762a', 2.6);
  }

  function petSide(g, kind, frame) {
    seed = 51;
    const P = {
      fox:   { fur: '#f09644', light: '#f8b878', dark: '#d8762e', cream: '#fff3e0', eye: '#c96a28' },
      dog:   { fur: '#ffffff', light: '#ffffff', dark: '#ddd5c8', cream: '#ffffff', eye: '#3a2c24' },
      cat:   { fur: '#f2e3c8', light: '#fbf0da', dark: '#dec49c', cream: '#fff8ec', eye: '#4e8a5a' },
      tiger: { fur: '#f0a24a', light: '#f8c078', dark: '#d67e2e', cream: '#fff3e0', eye: '#c96a28' },
    }[kind];
    const swing = frame ? 1 : -1, bob = frame ? -4 : 0;
    if (kind === 'fox') {
      path(g, [[66, 168], [14, 150, 12, 94], [14, 54, 48, 46], [74, 42, 78, 78], [64, 116, 80, 148]],
        grad(g, 44, 104, 62, P.light, P.dark));
      path(g, [[12, 94], [14, 54, 48, 46], [68, 44, 74, 64], [48, 76, 28, 90]], P.cream);
      fur(g, 44, 112, 26, 48, '#b85a1e', 56, 12, .45);
    } else if (kind === 'dog') {
      circ(g, 50, 94 + bob, 31, grad(g, 50, 94 + bob, 31, '#fff', '#ddd5c8'), '#d8d0c2');
      circ(g, 38, 76 + bob, 22, grad(g, 38, 76 + bob, 22, '#fff', '#e2dacc'), '#d8d0c2');
      fur(g, 46, 88 + bob, 24, 26, '#cfc6b4', 56, 10, .55);
    } else {
      path(g, [[70, 172], [28, 168, 24, 114], [24, 78, 48, 66], [66, 60, 68, 86], [54, 118, 68, 150]],
        grad(g, 46, 116, 52, P.light, P.dark));
      line(g, 32, 102, 56, 96, kind === 'tiger' ? '#c96a28' : '#c9a878', 7);
      line(g, 36, 134, 60, 128, kind === 'tiger' ? '#c96a28' : '#c9a878', 7);
    }
    for (const [x, ph] of [[92, -1], [168, 1]]) {
      const dx = ph * swing * 13;
      rr(g, x + dx - 13, 184, 26, 46, 11, grad(g, x + dx, 206, 26, P.light, P.dark));
      ell(g, x + dx + 5, 234, 15, 8, P.dark);
    }
    if (kind === 'dog') fluff(g, 128, 162 + bob, 54, 30, 25, '#ffffff', '#ddd5c8');
    ball(g, 128, 162 + bob, 63, 43, P.light, P.fur, P.dark);
    ell(g, 140, 184 + bob, 45, 24, grad(g, 140, 184 + bob, 40, '#fffaf0', '#eee0c8'), false);
    fur(g, 128, 160 + bob, 56, 36, kind === 'dog' ? '#cfc6b4' : P.dark, kind === 'dog' ? 120 : 52, 11, kind === 'dog' ? .55 : .35);
    if (kind === 'cat' || kind === 'tiger')
      for (const dx of [-34, -8, 18]) line(g, 128 + dx, 126 + bob, 124 + dx, 148 + bob, kind === 'tiger' ? '#c96a28' : '#c9a878', 7);
    for (const [x, ph] of [[104, 1], [180, -1]]) {
      const dx = ph * swing * 15, lift = ph === swing ? 0 : -6;
      rr(g, x + dx - 14, 186 + lift, 28, 44, 12, grad(g, x + dx, 208, 26, P.light, P.dark));
      ell(g, x + dx + 6, 234 + lift, 16, 8, grad(g, x + dx + 6, 234 + lift, 15, P.light, P.dark));
    }
    const hx = 196, hy = 112 + bob;
    if (kind === 'dog') fluff(g, hx - 6, hy + 6, 42, 38, 22, '#ffffff', '#ddd5c8');
    if (kind === 'fox') {
      path(g, [[hx - 26, hy - 34], [hx - 18, hy - 90], [hx + 8, hy - 40]], grad(g, hx - 10, hy - 64, 34, P.light, P.dark));
      path(g, [[hx - 16, hy - 44], [hx - 13, hy - 74], [hx, hy - 46]], '#ffd9c2');
      path(g, [[hx + 6, hy - 40], [hx + 27, hy - 86], [hx + 35, hy - 30]], grad(g, hx + 20, hy - 58, 32, P.light, P.dark));
    } else if (kind === 'dog') {
      path(g, [[hx - 24, hy - 36], [hx - 12, hy - 84], [hx + 15, hy - 40]], grad(g, hx, hy - 60, 34, '#fff', '#e2dacc'));
      path(g, [[hx - 14, hy - 46], [hx - 9, hy - 70], [hx + 5, hy - 46]], '#f2b8c0');
    } else {
      path(g, [[hx - 26, hy - 32], [hx - 16, hy - 80], [hx + 10, hy - 38]], grad(g, hx - 8, hy - 56, 32, P.light, P.dark));
      path(g, [[hx - 16, hy - 42], [hx - 12, hy - 64], [hx, hy - 44]], '#f6b8c0');
      path(g, [[hx + 8, hy - 38], [hx + 29, hy - 74], [hx + 35, hy - 26]], grad(g, hx + 21, hy - 50, 30, P.light, P.dark));
    }
    ball(g, hx, hy, 47, 43, P.light, P.fur, P.dark);
    fur(g, hx - 8, hy - 6, 38, 32, kind === 'dog' ? '#cfc6b4' : P.dark, kind === 'dog' ? 80 : 36, 10, kind === 'dog' ? .5 : .32);
    ell(g, hx + 35, hy + 15, 24, 18, grad(g, hx + 35, hy + 15, 22, '#fffaf0', '#eee0c8'));
    ell(g, hx + 53, hy + 7, 8.5, 7, grad(g, hx + 53, hy + 7, 8, '#5a4a42', '#140d0a'));
    circ(g, hx + 50, hy + 4, 2.4, '#ffffffcc', false);
    if (kind === 'dog') ell(g, hx + 37, hy + 27, 10, 8, grad(g, hx + 37, hy + 27, 10, '#f6a8b8', '#e87a92'));
    else {
      g.beginPath(); g.arc(hx + 39, hy + 19, 8, .1 * Math.PI, .9 * Math.PI);
      g.strokeStyle = '#8a6a58'; g.lineWidth = 3.2; g.stroke();
    }
    if (kind === 'dog') dotEye(g, hx + 15, hy - 7, 7.5); else eye(g, hx + 15, hy - 7, P.eye, 1.05);
    blush(g, hx + 2, hy + 17, 10);
    if (kind === 'fox') path(g, [[hx - 6, hy - 41], [hx + 4, hy - 27], [hx - 6, hy - 15], [hx - 16, hy - 27]], grad(g, hx - 6, hy - 28, 14, '#ffe89a', '#e8a83c'));
    if (kind === 'cat' || kind === 'tiger')
      for (const dx of [-14, 4]) line(g, hx + dx, hy - 41, hx + dx - 3, hy - 25, kind === 'tiger' ? '#c96a28' : '#c9a878', 6);
    if (kind === 'dog') {
      path(g, [[hx - 34, hy + 40], [hx - 56, hy + 30], [hx - 54, hy + 52]], '#c4bfe0');
      path(g, [[hx - 34, hy + 40], [hx - 14, hy + 30], [hx - 16, hy + 52]], '#c4bfe0');
      circ(g, hx - 34, hy + 41, 7, '#d8d4ec');
    } else circ(g, hx - 31, hy + 43, 9, grad(g, hx - 31, hy + 43, 9, '#ffe89a', '#d8a03c'));
  }

  function petBack(g, kind, frame) {
    seed = 61;
    const P = {
      fox: ['#f8b878', '#f09644', '#d8762e'], dog: ['#ffffff', '#ffffff', '#ddd5c8'],
      cat: ['#fbf0da', '#f2e3c8', '#dec49c'], tiger: ['#f8c078', '#f0a24a', '#d67e2e'],
    }[kind];
    const bob = frame ? -3 : 0;
    if (kind === 'dog') {
      circ(g, 128, 116 + bob, 39, grad(g, 128, 116 + bob, 39, '#fff', '#ddd5c8'), '#d8d0c2');
      circ(g, 128, 98 + bob, 27, grad(g, 128, 98 + bob, 27, '#fff', '#e2dacc'), '#d8d0c2');
      fur(g, 128, 110 + bob, 32, 30, '#cfc6b4', 70, 10, .55);
    } else if (kind !== 'fox') {
      path(g, [[164, 222], [208, 200, 202, 136], [198, 100, 172, 94], [154, 90, 156, 118], [172, 140, 166, 188]],
        grad(g, 182, 158, 52, P[0], P[2]));
      line(g, 186, 126, 164, 132, kind === 'tiger' ? '#c96a28' : '#c9a878', 7);
    }
    if (kind === 'dog') fluff(g, 122, 198 + bob, 46, 32, 24, '#ffffff', '#ddd5c8');
    ball(g, 122, 198 + bob, 55, 45, P[0], P[1], P[2]);
    fur(g, 122, 198 + bob, 48, 38, kind === 'dog' ? '#cfc6b4' : P[2], kind === 'dog' ? 110 : 46, 11, kind === 'dog' ? .55 : .35);
    for (const s of [-1, 1]) ball(g, 122 + s * 34, 238, 17, 10, P[0], P[1], P[2]);
    for (const s of [-1, 1]) {
      const earY = kind === 'dog' ? 10 : 8;
      path(g, [[122 + s * 36, 74], [122 + s * 57, earY], [122 + s * 80, 64], [122 + s * 54, 90]],
        grad(g, 122 + s * 58, 48, 40, P[0], P[2]));
    }
    if (kind === 'dog') {
      fluff(g, 122, 112 + bob, 52, 45, 25, '#ffffff', '#ddd5c8');
      for (const s of [-1, 1])
        path(g, [[122 + s * 38, 72], [122 + s * 57, 10], [122 + s * 84, 60], [122 + s * 54, 88]],
          grad(g, 122 + s * 60, 48, 40, '#ffffff', '#e2dacc'));
      fur(g, 122, 118 + bob, 54, 42, '#cfc6b4', 130, 12, .5);
    } else {
      ball(g, 122, 112 + bob, 63, 55, P[0], P[1], P[2]);
      fur(g, 122, 112 + bob, 54, 44, P[2], 52, 11, .35);
    }
    if (kind === 'cat' || kind === 'tiger')
      for (const dx of [-26, 0, 26]) line(g, 122 + dx, 64 + bob, 122 + dx, 90 + bob, kind === 'tiger' ? '#c96a28' : '#c9a878', 7);
    if (kind === 'fox') {
      path(g, [[122, 242], [76, 216, 82, 150], [86, 102, 122, 94], [158, 102, 162, 150], [168, 216, 122, 242]],
        grad(g, 122, 168, 68, '#f8b878', '#d8762e'));
      path(g, [[86, 150], [86, 102, 122, 94], [158, 102, 162, 150], [142, 132], [122, 144], [102, 132]], '#fff3e0');
      fur(g, 122, 182, 34, 48, '#b85a1e', 64, 12, .45);
    }
  }

  function sproutFront(g, frame) {
    seed = 71;
    const bob = frame ? -4 : 0;
    ball(g, 128, 192 + bob, 57, 49, '#b8e89a', '#8fce6a', '#5da845');
    ell(g, 128, 208 + bob, 36, 32, grad(g, 128, 208 + bob, 34, '#f4fadd', '#d8ecc0'), false);
    for (const s of [-1, 1]) ball(g, 128 + s * 36, 240, 17, 10, '#a8dc8e', '#74b854', '#4e8a3c');
    line(g, 128, 148 + bob, 128, 112 + bob, '#4e8a3c', 7);
    path(g, [[128, 118 + bob], [90, 92 + bob], [82, 58 + bob], [118, 64 + bob], [131, 92 + bob]],
      grad(g, 108, 88 + bob, 36, '#a8dc8e', '#5da845'));
    path(g, [[128, 114 + bob], [164, 82 + bob], [178, 54 + bob], [140, 58 + bob], [126, 88 + bob]],
      grad(g, 150, 84 + bob, 36, '#b8e89a', '#6fbf4e'));
    eye(g, 104, 188 + bob, '#3c6e2e', 1.08); eye(g, 152, 188 + bob, '#3c6e2e', 1.08);
    g.beginPath(); g.arc(128, 204 + bob, 9, .15 * Math.PI, .85 * Math.PI);
    g.strokeStyle = '#4e7a3c'; g.lineWidth = 3.4; g.stroke();
    blush(g, 86, 208 + bob, 11); blush(g, 170, 208 + bob, 11);
    for (const [x, y] of [[92, 164], [164, 158], [128, 152]]) circ(g, x, y + bob, 6, '#ffffff66', false);
  }
  function stoneFront(g, frame) {
    seed = 81;
    const bob = frame ? -2 : 0;
    for (const s of [-1, 1]) {
      rr(g, 128 + s * 62 - 16, 150 + bob, 32, 62, 14, grad(g, 128 + s * 62, 180, 36, '#bcc6bc', '#8a958f'));
      circ(g, 128 + s * 62, 222 + bob, 17, grad(g, 128 + s * 62, 222 + bob, 17, '#aab6aa', '#7d8a82'));
    }
    path(g, [[72, 240], [66, 150, 92, 102], [116, 68, 152, 74], [188, 82, 192, 150], [186, 240]],
      grad(g, 128, 150, 88, '#ccd6ca', '#96a49a'));
    path(g, [[92, 102], [116, 68, 152, 74], [172, 82, 178, 116], [140, 102], [108, 118]], '#dde6da', false);
    line(g, 92, 162 + bob, 118, 184 + bob, '#7d8a82', 3.4);
    line(g, 118, 184 + bob, 106, 208 + bob, '#7d8a82', 3.4);
    for (const dx of [-24, 0, 24])
      path(g, [[128 + dx - 8, 78 + bob], [128 + dx, 46 + bob], [128 + dx + 10, 78 + bob]],
        grad(g, 128 + dx, 62 + bob, 20, '#a8dc8e', '#5da845'));
    circ(g, 162, 60 + bob, 9, '#f2a0b8'); circ(g, 162, 60 + bob, 4, '#ffd76a', false);
    eye(g, 106, 144 + bob, '#3c4a44', 1.02); eye(g, 152, 144 + bob, '#3c4a44', 1.02);
    ell(g, 128, 170 + bob, 12, 8, '#5e6a62');
    blush(g, 88, 166 + bob, 10); blush(g, 170, 166 + bob, 10);
    circ(g, 128, 206 + bob, 13, grad(g, 128, 206 + bob, 13, '#c8f4e8', '#5db8a8'));
    circ(g, 124, 202 + bob, 5, '#ffffffaa', false);
  }

  function draw(kind, palette, dir, frame) {
    const [c, g] = cv();
    g.lineJoin = 'round'; g.lineCap = 'round';
    if (kind === 'person') drawPerson(g, PEOPLE[palette] || PEOPLE.heroM, dir, frame);
    else if (kind === 'sprout') sproutFront(g, frame);
    else if (kind === 'stone') stoneFront(g, frame);
    else if (dir === 'side') petSide(g, kind, frame);
    else if (dir === 'back') petBack(g, kind, frame);
    else if (kind === 'fox') foxFront(g, frame);
    else if (kind === 'dog') dogFront(g, frame);
    else catFront(g, frame, kind === 'tiger');
    return c;
  }

  /* AI 生成精灵素材（assets/）：立体渲染感，优先使用；
     加载完成前用程序绘制兜底，加载后自动替换。 */
  const AI = { heroM:'heroM', heroF:'heroF', clerk:'clerk', officer:'officer', visitor:'visitor', hostInn:'hostInn', hostTea:'hostTea', hostShop:'hostShop', hostHome:'hostHome', fox:'fox', dog:'dog', cat:'cat', sprout:'sprout', stone:'stone', tiger:'tiger' };
  function aiName(kind, palette, dir) {
    const base = kind === 'person' ? AI[palette] : AI[kind];
    if (!base) return null;
    const embedded = window.SpriteAssets && window.SpriteAssets[base + '-' + dir];
    return embedded || 'assets/' + base + '-' + dir + '.png';
  }
  window.SpriteArt = {
    texture(kind, palette, dir, frame) {
      const src = aiName(kind, palette, dir);
      const key = src || [kind, palette, dir, frame].join('|');
      if (!cache.has(key)) {
        let tex;
        if (src) {
          tex = new THREE.TextureLoader().load(src, t => {
            t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
          }, undefined, () => {
            tex.image = draw(kind, palette, dir, 0);
            tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
          });
        } else {
          tex = new THREE.CanvasTexture(draw(kind, palette, dir, frame));
          tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
        }
        cache.set(key, tex);
      }
      return cache.get(key);
    },
    people: PEOPLE,
  };
})();
