/* 真 3D 建模角色：Q 版汉服人物 / 灵宠 / 野怪，肢体可动（摆臂、迈腿、四腿小跑、摇尾、眨眼）。
   朝向约定：模型正面朝 +Z。 */
const ModelArt = (() => {
  const mats = new Map();
  function mat(T, color) {
    if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({ color, roughness: .88, metalness: 0 }));
    return mats.get(color);
  }
  /* 第14轮 NPC 部件合并：共享单位几何（原每部件新建 Sphere/Cylinder/Box 几何，
     59 个 actor 累计上千份几何上传）；build 末尾把同一肢体组内同材质部件烘焙合并
     为 1 mesh（程序化人物 32→约20、灵宠 42→约24 drawcall/个），动画枢轴组不变。 */
  const geoCache = new Map();
  function unitGeo(T, key, make) {
    if (!geoCache.has(key)) geoCache.set(key, make());
    return geoCache.get(key);
  }
  function sph(T, p, c, x, y, z, rx, ry, rz) {
    const o = new T.Mesh(unitGeo(T, 'sph', () => new T.SphereGeometry(1, 20, 14)), mat(T, c));
    o.position.set(x, y, z); o.scale.set(rx, ry ?? rx, rz ?? rx);
    o.castShadow = true; p.add(o); return o;
  }
  function cyl(T, p, c, x, y, z, rt, rb, h, seg = 14) {
    const ratio = rb ? Math.round(rt / rb * 100) / 100 : 1;
    const o = new T.Mesh(unitGeo(T, 'cyl' + ratio + '/' + seg,
      () => new T.CylinderGeometry(ratio, 1, 1, seg)), mat(T, c));
    o.position.set(x, y, z); o.scale.set(rb, h, rb);
    o.castShadow = true; p.add(o); return o;
  }
  function cone(T, p, c, x, y, z, r, h, seg = 12) {
    const o = new T.Mesh(unitGeo(T, 'cone' + seg, () => new T.ConeGeometry(1, 1, seg)), mat(T, c));
    o.position.set(x, y, z); o.scale.set(r, h, r);
    o.castShadow = true; p.add(o); return o;
  }
  function box(T, p, c, x, y, z, w, h, d) {
    const o = new T.Mesh(unitGeo(T, 'box', () => new T.BoxGeometry(1, 1, 1)), mat(T, c));
    o.position.set(x, y, z); o.scale.set(w, h, d);
    o.castShadow = true; p.add(o); return o;
  }
  // 同组同材质静态部件烘焙合并；keep 内的 mesh（眼睛，眨眼缩放）不合并。
  // 合并/单件包围半径 <.14 的小件关投影（阴影图里不可见，原逐个 cast 是纯浪费）。
  /* 第17轮 顶点色跨材质合并（wild NPC drawcall 大头）：原 mergeParts 只合并
     同组同材质部件，程序化人物 27 / 灵宠 27-32 mesh/个，wild 9 actor 合计
     262 drawcall（第16轮 wild 可见 398 的大头）。现同组内所有不透明无贴图
     MeshStandardMaterial 部件（mat() 纯色材质，roughness 统一 .88）烘焙为
     1 个顶点色 mesh：颜色写 material.color（已是线性工作色空间，与原材质
     diffuse 等价），共用 1 份 vertexColors 材质。脸部贴图头/透明腮红/毛发壳/
     眼睛（眨眼缩放）不参与、保持独立。动画枢轴组不变，肢体动画不受影响。
     预期：人物 27→约14、灵宠 32→约18，wild NPC 262→约150。 */
  let vcMat = null;
  function mergeParts(T, root, keep) {
    const keepSet = new Set(keep || []);
    if (!vcMat) vcMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0 });
    function bake(list, withColor) {
      let vTotal = 0, iTotal = 0;
      for (const c of list) {
        vTotal += c.geometry.attributes.position.count;
        iTotal += c.geometry.index ? c.geometry.index.count : c.geometry.attributes.position.count;
      }
      const pos = new Float32Array(vTotal * 3), nor = new Float32Array(vTotal * 3),
        uv = new Float32Array(vTotal * 2), idx = new Uint32Array(iTotal),
        col = withColor ? new Float32Array(vTotal * 3) : null;
      let vOff = 0, iOff = 0;
      const m4 = new T.Matrix4(), nm = new T.Matrix3(), v = new T.Vector3();
      for (const c of list) {
        c.updateMatrix();
        m4.copy(c.matrix); nm.getNormalMatrix(m4);
        const pa = c.geometry.attributes.position, na = c.geometry.attributes.normal,
          ua = c.geometry.attributes.uv, mc = c.material.color;
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(m4);
          pos.set([v.x, v.y, v.z], (vOff + i) * 3);
          v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
          nor.set([v.x, v.y, v.z], (vOff + i) * 3);
          if (ua) uv.set([ua.getX(i), ua.getY(i)], (vOff + i) * 2);
          if (col) col.set([mc.r, mc.g, mc.b], (vOff + i) * 3);
        }
        const ia = c.geometry.index;
        if (ia) for (let i = 0; i < ia.count; i++) idx[iOff + i] = ia.getX(i) + vOff;
        else for (let i = 0; i < pa.count; i++) idx[iOff + i] = i + vOff;
        vOff += pa.count; iOff += ia ? ia.count : pa.count;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.BufferAttribute(nor, 3));
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));
      if (col) g.setAttribute('color', new T.BufferAttribute(col, 3));
      g.setIndex(new T.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      return g;
    }
    const vcEligible = c => c.material && c.material.isMeshStandardMaterial &&
      !c.material.map && !c.material.transparent && !c.material.emissiveMap;
    function finish(g, list, material) {
      const geo = bake(list, material === vcMat);
      const merged = new T.Mesh(geo, material);
      merged.castShadow = list[0].castShadow && geo.boundingSphere.radius >= .14;
      g.add(merged);
      for (const c of list) g.remove(c);
    }
    function walk(g) {
      for (const c of [...g.children]) if (!c.isMesh) walk(c);
      const vc = [], groups = new Map();
      for (const c of [...g.children]) {
        if (!c.isMesh || keepSet.has(c) || !c.geometry.attributes.normal) continue;
        if (vcEligible(c)) { vc.push(c); continue; }
        // 非顶点色件（腮红等）：同参数材质合并（原按 uuid 分组，腮红每 actor
        // 两份独立材质合不了；改按 type+color+opacity 签名）
        const m = c.material;
        const key = [m.type, m.color ? m.color.getHexString() : '', m.opacity ?? 1,
          m.transparent ? 1 : 0, m.map ? m.map.uuid : '', c.castShadow ? 1 : 0].join('|');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(c);
      }
      if (vc.length >= 2) finish(g, vc, vcMat);
      else if (vc.length === 1) { // 单件保留共享单位几何，只处理小件投影
        const c = vc[0];
        c.geometry.computeBoundingSphere();
        const r = c.geometry.boundingSphere.radius *
          Math.max(Math.abs(c.scale.x), Math.abs(c.scale.y), Math.abs(c.scale.z));
        if (r < .14) c.castShadow = false;
      }
      for (const list of groups.values()) {
        if (list.length < 2) {
          const c = list[0];
          c.geometry.computeBoundingSphere();
          const r = c.geometry.boundingSphere.radius *
            Math.max(Math.abs(c.scale.x), Math.abs(c.scale.y), Math.abs(c.scale.z));
          if (r < .14) c.castShadow = false;
          continue;
        }
        finish(g, list, list[0].material);
      }
    }
    walk(root);
  }
  /* 手绘贴图：脸部（大眼高光/腮红/口鼻）画在 canvas 上贴到头球 */
  /* 第17轮 脸部贴图共享：原每 actor 新建一张 512×256 脸图（同种类/同调色
     重复绘制+重复上传，wild 3 恶徒/3 虎各占一份）。按 base+opts 缓存共享，
     512 尺寸保留（主角/灵宠近景）。 */
  const faceCache = new Map();
  function faceTexture(T, base, opts = {}) {
    const cacheKey = base + '|' + JSON.stringify(opts);
    if (faceCache.has(cacheKey)) return faceCache.get(cacheKey);
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, opts.top || base); grad.addColorStop(1, base);
    g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
    // 毛发笔触
    g.globalAlpha = .16; g.lineWidth = 2;
    for (let i = 0; i < 900; i++) {
      g.strokeStyle = i % 2 ? '#ffffff' : '#00000022';
      const x = Math.random() * 512, y = Math.random() * 256;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 6, y + 7 + Math.random() * 8); g.stroke();
    }
    g.globalAlpha = 1;
    if (opts.stripes) {
      g.fillStyle = opts.stripes;
      for (const dx of [-46, 0, 46]) { g.beginPath(); g.ellipse(256 + dx, 52, 11, 34, dx * .004, 0, 7); g.fill(); }
    }
    if (opts.muzzle) {
      g.fillStyle = opts.muzzle;
      g.beginPath(); g.ellipse(256, 168, 74, 52, 0, 0, 7); g.fill();
    }
    // 眼睛（球面 UV 正面在 u=0.25 处，即 x=128? Three 球体正面朝 +Z 对应 u=.25）
    for (const ex of [256 - 52, 256 + 52]) {
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(ex, 118, 27, 34, 0, 0, 7); g.fill();
      const iris = g.createRadialGradient(ex, 112, 4, ex, 118, 24);
      iris.addColorStop(0, opts.iris || '#5a3a28'); iris.addColorStop(1, '#241812');
      g.fillStyle = iris;
      g.beginPath(); g.ellipse(ex, 120, 20, 27, 0, 0, 7); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(ex - 7, 106, 7, 0, 7); g.fill();
      g.beginPath(); g.arc(ex + 6, 132, 3.5, 0, 7); g.fill();
      g.strokeStyle = 'rgba(60,38,28,.85)'; g.lineWidth = 5;
      g.beginPath(); g.ellipse(ex, 116, 27, 34, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    }
    for (const bx of [256 - 104, 256 + 104]) {
      const bl = g.createRadialGradient(bx, 156, 2, bx, 156, 30);
      bl.addColorStop(0, 'rgba(246,140,150,.75)'); bl.addColorStop(1, 'rgba(246,140,150,0)');
      g.fillStyle = bl; g.beginPath(); g.arc(bx, 156, 30, 0, 7); g.fill();
    }
    if (opts.nose) {
      g.fillStyle = opts.nose;
      g.beginPath(); g.ellipse(256, 150, 15, 10, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(90,55,45,.8)'; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(256, 160); g.quadraticCurveTo(256, 172, 240, 174);
      g.moveTo(256, 160); g.quadraticCurveTo(256, 172, 272, 174); g.stroke();
    } else {
      g.strokeStyle = '#b45a4e'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.arc(256, 158, 17, Math.PI * .15, Math.PI * .85); g.stroke();
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    faceCache.set(cacheKey, t);
    return t;
  }
  /* 毛发壳层：多层放大透明壳 + 噪点 alpha，模拟蓬松毛边 */
  let furAlpha = null;
  function furShell(T, parent, color, x, y, z, rx, ry, rz) {
    if (!furAlpha) {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d'); g.clearRect(0, 0, 256, 256);
      for (let i = 0; i < 5200; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (.35 + Math.random() * .65) + ')';
        const x = Math.random() * 256, y = Math.random() * 256;
        g.fillRect(x, y, 1.6, 5 + Math.random() * 9);
      }
      furAlpha = new T.CanvasTexture(c);
      furAlpha.wrapS = furAlpha.wrapT = T.RepeatWrapping; furAlpha.repeat.set(3, 2);
    }
    for (const [scale, op] of [[1.045, .5], [1.09, .32], [1.14, .18]]) {
      const o = new T.Mesh(new T.SphereGeometry(1, 20, 14),
        new T.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: op, alphaMap: furAlpha, depthWrite: false }));
      o.position.set(x, y, z); o.scale.set(rx * scale, ry * scale, rz * scale);
      parent.add(o);
    }
  }
  const texCache = new Map();
  function decal(T, p, asset, crop, w, h, x, y, z) {
    const src = window.SpriteAssets && window.SpriteAssets[asset + '-front'];
    if (!src) return null;
    if (!texCache.has(asset)) {
      const t = new T.TextureLoader().load(src);
      t.colorSpace = T.SRGBColorSpace; texCache.set(asset, t);
    }
    const tex = texCache.get(asset).clone();
    tex.needsUpdate = true;
    tex.repeat.set(crop[2], crop[3]); tex.offset.set(crop[0], crop[1]);
    const o = new T.Mesh(new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: .04, depthWrite: false }));
    o.position.set(x, y, z); o.renderOrder = 3; p.add(o);
    return o;
  }
  function grp(T, p, x = 0, y = 0, z = 0) {
    const o = new T.Group(); o.position.set(x, y, z); p.add(o); return o;
  }

  // 第23轮 NPC 全 mesh 化：无 GLB 的旧 palette（clerk/officer/visitor/host*/
  // villain）已在 scene.js person() 映射到 npc mesh，此处只保留主角与 NPC
  // mesh key 的程序化兜底配色（models3d 分片未到时短暂显示，到达即升级）。
  const PEOPLE = {
    heroM:   { robe:'#e8dcc0', trim:'#b98a3c', hair:'#3a2c22', female:false },
    heroF:   { robe:'#c94f4f', trim:'#e8c87a', hair:'#2e2226', female:true },
    npcHanfu:{ robe:'#8aa87a', trim:'#f0e8d0', hair:'#33261e', female:true },
    npcLotus:{ robe:'#e07850', trim:'#e8c87a', hair:'#5a3226', female:true },
    npcSage: { robe:'#7a8a9a', trim:'#e8e0cc', hair:'#c8c8c8', female:false, beard:true },
    npcHanfu2:{ robe:'#a888c8', trim:'#e8dcf4', hair:'#6a4a8a', female:true, twin:true },
  };

  function person(T, palette) {
    const P = PEOPLE[palette] || PEOPLE.heroM;
    const root = new T.Group();
    const skin = '#ffd9b8';
    // 腿（髋部枢轴，前后摆动）
    const legs = [];
    for (const sd of [-1, 1]) {
      const hip = grp(T, root, sd * .17, .62, 0);
      cyl(T, hip, P.female ? '#f4e8d8' : '#5a4a3c', 0, -.26, 0, .105, .09, .52);
      box(T, hip, '#40301e', 0, -.56, .07, .17, .1, .3); // 鞋
      legs.push(hip);
    }
    // 袍身：女长裙锥 / 男直筒袍
    if (P.female) {
      cyl(T, root, P.robe, 0, .78, 0, .34, .62, 1.15, 18);
      cyl(T, root, P.trim, 0, .26, 0, .6, .64, .12, 18);
    } else {
      cyl(T, root, P.robe, 0, .95, 0, .36, .47, .95, 16);
    }
    sph(T, root, P.robe, 0, 1.42, 0, .4, .34, .34);            // 胸
    cyl(T, root, P.trim, 0, 1.24, 0, .4, .42, .13, 16);        // 腰带
    box(T, root, P.trim, 0, 1.24, .4, .16, .16, .06);          // 带扣
    // 交领
    for (const sd of [-1, 1]) {
      const collar = box(T, root, '#fff8ec', sd * .1, 1.6, .3, .13, .42, .05);
      collar.rotation.z = sd * .5;
    }
    // 手臂（肩部枢轴，宽袖）
    const arms = [];
    for (const sd of [-1, 1]) {
      const sh = grp(T, root, sd * .42, 1.56, 0);
      const sleeve = cyl(T, sh, P.robe, sd * .07, -.3, 0, .13, .24, .62, 12);
      sleeve.rotation.z = sd * .18;
      cyl(T, sh, P.trim, sd * .13, -.58, 0, .23, .25, .1, 12);
      sph(T, sh, skin, sd * .14, -.68, .02, .1);
      arms.push(sh);
    }
    // 头
    const head = grp(T, root, 0, 2.02, 0);head.scale.setScalar(1.22);
    const headBall = sph(T, head, skin, 0, 0, 0, .4, .42, .38);
    headBall.material = new T.MeshStandardMaterial({
      map: faceTexture(T, '#ffd9b8', { top: '#ffe4c4', iris: '#4a3226' }), roughness: .75 });
    headBall.rotation.y = -Math.PI / 2;
    sph(T, head, P.hair, 0, .16, -.12, .43, .4, .4);           // 头发
    furShell(T, head, P.hair, 0, .18, -.14, .42, .4, .4);
    if (P.twin) for (const sd of [-1, 1]) sph(T, head, P.hair, sd * .38, .34, 0, .17);
    else if (P.female) {
      sph(T, head, P.hair, 0, .46, -.05, .2);
      const pin = cyl(T, head, '#e8c87a', .2, .5, -.05, .025, .025, .4, 6); pin.rotation.z = 1.2;
      sph(T, head, '#e86a5a', .36, .58, -.05, .06);
    } else if (!P.hat) {
      sph(T, head, P.hair, 0, .48, -.03, .15);
      cyl(T, head, '#e8c87a', 0, .4, -.03, .09, .11, .1, 10);
    }
    if (P.hat) {
      cyl(T, head, '#2c3550', 0, .34, 0, .34, .4, .3, 14);
      box(T, head, '#2c3550', 0, .5, -.42, .55, .07, .3);
      sph(T, head, '#e8c87a', 0, .36, .4, .09);
    }
    if (P.beard) sph(T, head, '#e8e8e8', 0, -.34, .22, .2, .3, .14);
    if (P.mask) box(T, head, '#241e2c', 0, -.02, .36, .52, .34, .1);
    const eyes = [];
    for (const sd of [-1, 1]) {
      eyes.push(sph(T, head, '#2c2222', sd * .15, .02, .4, .07, .095, .045));
      sph(T, head, '#ffffff', sd * .13, .06, .43, .02);
      const blush = sph(T, head, '#f6a8a0', sd * .27, -.13, .33, .08, .05, .03);
      blush.material = new T.MeshBasicMaterial({ color: '#f6a8a0', transparent: true, opacity: .75 });
    }
    sph(T, head, '#c96a5a', 0, -.18, .4, .05, .03, .02);       // 嘴
    root.scale.setScalar(1.12);
    return { group: root, limbs: { arms, legs, head, eyes } };
  }

  const PETS = {
    fox:   { fur:'#f09644', cream:'#fff3e0', ear:'point', tail:'big', collar:'#c94f4f' },
    dog:   { fur:'#ffffff', cream:'#f7f2ea', ear:'round', tail:'curl', collar:'#c9a8e8' },
    cat:   { fur:'#f2e3c8', cream:'#fff8ec', ear:'point', tail:'stripe', collar:'#c94f4f' },
    panda: { fur:'#b85c38', cream:'#fff3e0', ear:'round', tail:'stripe', collar:'#5a8a5e' },
    tiger: { fur:'#f0a24a', cream:'#fff3e0', ear:'round', tail:'stripe', collar:'#c94f4f', stripes:true },
    sprout:{ fur:'#8fce6a', cream:'#eef8dc', ear:'leaf', tail:'none', collar:null },
    stone: { fur:'#aab6aa', cream:'#d8e0d8', ear:'none', tail:'none', collar:null, crystal:true },
    // 第29轮 镇灵獒/灵犬敌人：自建模（深灰獒+红钉 collar），不再借可爱 mesh 白犬
    hound: { fur:'#5a5e66', cream:'#9aa0a8', ear:'point', tail:'stripe', collar:'#8a2a22' },
  };

  function pet(T, kind) {
    const P = PETS[kind] || PETS.fox;
    const root = new T.Group();
    const body = grp(T, root, 0, .62, 0);
    sph(T, body, P.fur, 0, 0, 0, .44, .4, .54);               // 身体
    sph(T, body, P.cream, 0, -.14, .18, .36, .32, .44);        // 肚皮
    if (P.stripes) for (let i = 0; i < 3; i++)
      box(T, body, '#6a4a2c', 0, .34, -.28 + i * .26, .5, .07, .1);
    // 四腿（髋/肩枢轴，小跑对角步态）
    const legs = [];
    for (const [lx, lz] of [[-.26, .34], [.26, .34], [-.26, -.36], [.26, -.36]]) {
      const hip = grp(T, root, lx, .5, lz);
      cyl(T, hip, P.fur, 0, -.22, 0, .11, .095, .46, 10);
      sph(T, hip, P.cream, 0, -.46, .05, .12, .09, .16);       // 爪
      legs.push(hip);
    }
    // 头
    const head = grp(T, body, 0, .46, .5);head.scale.setScalar(1.3);
    const headBall = sph(T, head, P.fur, 0, 0, 0, .42, .4, .38);
    headBall.material = new T.MeshStandardMaterial({
      map: faceTexture(T, P.fur, {
        muzzle: P.cream, nose: (kind === 'dog' || kind === 'hound') ? '#2c2222' : '#e88a9a',
        stripes: kind === 'cat' || kind === 'tiger' ? '#b98a5a' : null,
        iris: kind === 'fox' ? '#8a5a1e' : '#4a3226',
      }), roughness: .95 });
    headBall.rotation.y = -Math.PI / 2;
    furShell(T, head, P.fur, 0, 0, -.04, .42, .4, .38);
    furShell(T, body, P.fur, 0, 0, -.06, .44, .4, .54);
    // 毛茸茸：脸颊毛 + 头顶绒球（往 AI 参考图的可爱靠）
    for (const sd of [-1, 1]) {
      sph(T, head, P.fur, sd * .36, -.16, .1, .2, .24, .2);
      sph(T, head, P.cream, sd * .3, -.26, .2, .16, .18, .15);
    }
    sph(T, head, P.fur, 0, .38, .05, .26, .18, .24);
    if (kind === 'dog') { // 萨摩毛领一圈 + 薰衣草蝴蝶结
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        sph(T, body, '#ffffff', Math.cos(a) * .42, .3 + Math.sin(a) * .3, .42, .19);
      }
      for (const sd of [-1, 1]) {
        const bow = cone(T, body, '#c9a8e8', sd * .17, -.08, .78, .14, .3, 8);
        bow.rotation.z = sd * 1.35;
      }
      sph(T, body, '#b48ad8', 0, -.08, .8, .09);
    }
    if (kind === 'fox') sph(T, body, P.cream, 0, .05, .48, .3, .36, .2); // 胸前白毛
    if (kind === 'cat') { // 猫猫条纹 + 胡须
      for (let i = -1; i <= 1; i++) box(T, head, '#c9a878', i * .16, .36, .3, .07, .16, .05);
      for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
        const w = cyl(T, head, '#ffffff', sd * .42, -.12 + i * .07, .34, .008, .008, .34, 4);
        w.rotation.z = sd * (1.35 + i * .12);
      }
      for (let i = 0; i < 3; i++) box(T, body, '#c9a878', 0, .34, -.3 + i * .28, .46, .06, .09);
    }
    sph(T, head, P.cream, 0, -.14, .26, .26, .2, .2);          // 口鼻
    sph(T, head, kind === 'dog' ? '#3c3434' : '#e88a9a', 0, -.05, .45, .07, .055, .05); // 鼻
    if (kind === 'dog') sph(T, head, '#f28aa0', 0, -.26, .34, .09, .13, .05); // 舌头
    const eyes = [];
    for (const sd of [-1, 1]) {
      eyes.push(sph(T, head, '#2c2222', sd * .17, .1, .34, .075, .1, .05));
      sph(T, head, '#ffffff', sd * .15, .15, .38, .022);
      const blush = sph(T, head, '#f6a8a0', sd * .32, -.08, .24, .08, .05, .03);
      blush.material = new T.MeshBasicMaterial({ color: '#f6a8a0', transparent: true, opacity: .7 });
      if (P.ear === 'point') {
        const ear = cone(T, head, P.fur, sd * .27, .48, -.02, .17, .44, 10);
        ear.rotation.z = -sd * .18;
        const inner = cone(T, head, '#f6b8c0', sd * .27, .44, .06, .09, .28, 8);
        inner.rotation.z = -sd * .18;
      } else if (P.ear === 'round') {
        sph(T, head, P.fur, sd * .32, .36, -.02, .16, .18, .1);
        sph(T, head, '#f6b8c0', sd * .32, .36, .06, .09, .11, .05);
      }
    }
    if (P.ear === 'leaf') for (const sd of [-1, 1]) {
      const leaf = sph(T, head, '#5da845', sd * .18, .52, 0, .13, .3, .05);
      leaf.rotation.z = -sd * .55;
    }
    if (kind === 'fox') sph(T, head, '#e8c87a', 0, .3, .36, .06, .09, .03); // 额纹
    if (P.crystal) {
      const cry = cone(T, body, '#6fd8c0', 0, .18, .5, .13, .34, 6);
      cry.rotation.x = .5;
      sph(T, head, '#7fae6a', .1, .4, -.05, .24, .12, .2);     // 苔藓
      sph(T, head, '#f6a8c0', .22, .52, -.05, .08);            // 小花
    }
    if (P.collar) {
      const col = new T.Mesh(new T.TorusGeometry(.34, .055, 8, 24), mat(T, P.collar));
      col.position.set(0, .18, .42); col.rotation.x = 1.15; col.castShadow = true; body.add(col);
      sph(T, body, '#e8c87a', 0, -.12, .62, .09);              // 铃铛
    }
    // 尾巴（根部枢轴，左右摇）
    let tail = null;
    if (P.tail !== 'none') {
      tail = grp(T, body, 0, .16, -.54);
      if (P.tail === 'big') {
        sph(T, tail, P.fur, 0, .12, -.3, .3, .34, .44);
        sph(T, tail, P.cream, 0, .3, -.62, .24, .28, .3);
      } else if (P.tail === 'curl') {
        sph(T, tail, P.fur, 0, .24, -.2, .2, .26, .24);
        sph(T, tail, P.fur, 0, .48, -.08, .17);
      } else {
        const t = cyl(T, tail, P.fur, 0, .24, -.22, .08, .1, .66, 10);
        t.rotation.x = -.8;
        sph(T, tail, P.cream, 0, .52, -.42, .1);
      }
    }
    root.scale.setScalar(1.18);
    return { group: root, limbs: { legs, head, eyes, tail, body } };
  }

  function build(T, kind, palette) {
    const built = kind === 'person' ? person(T, palette) : pet(T, kind);
    mergeParts(T, built.group, built.limbs && built.limbs.eyes);
    return built;
  }
  return { build };
})();
