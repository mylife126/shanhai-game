/* 《山海灵境》战斗改制：俯视角双摇杆射击 · 波次生存（独立模块）
   - 触发：game.js startFight 全部入口（villain / wildAggro / npcFight / 悬赏 job / 巡捕 arrest / foe 试炼）
     统一调用 ShanHaiBattle.start(...)，本模块只负责战斗画面与胜负判定，
     奖励/惩罚仍由 game.js 的 finish / settleArrest 沿用旧逻辑结算。
   - 操作：WASD/方向键移动，鼠标瞄准，灵宠自动（或按住鼠标）喷火焰，
     AOE 绝技每 5 秒充能，空格释放；Esc 撤离（巡捕战 = 认罚，由 game.js 处理）。
   - 主题：fightZone==='wild' 用野外套（草地/竹林/岩石），其余（town/home/室内）
     用城镇套（青石板/灯笼/樱花）。
   - 性能：背景离线预渲染一张，粒子/飘字/冲击环/焦痕均有硬上限并走对象池复用
     （swap-remove 回收、零逐帧分配），DPR 上限 1.5，不新增贴图资源。
   - 主角造型随存档 appearance：heroF 红衣侠女 / heroF2 月兔仙子 / heroM 青衫道士
     （game.js startFight 传入 s.appearance；缺省 heroF）。
   - 手感层（纯表现，不改任何玩法数值）：火焰拖尾/定向火花/击退视觉偏移/伤害数字
     弹跳、波次与 Boss 出场装饰横幅、Boss 顶部血条与光环、AOE 就绪蓄势光环与
     释放多重冲击环+焦痕、受击方向红闪+震屏。特效随机走独立 fxRng，不污染
     刷怪/AI 的玩法随机序列。
   - 纯逻辑核（createState/step/planWaves）不依赖 DOM，可在 Node 下单测。 */
(function (global) {
'use strict';
var W = 960, H = 600;              // 战斗逻辑坐标系（与画布像素无关）
var AOE_CD = 5, AOE_R = 200;       // 绝技充能秒数 / 半径
var PLAYER_R = 17, PLAYER_SPEED = 202;
var FIRE_INTERVAL = 0.14, FLAME_SPEED = 580;
/* 特效硬上限（性能闸门）：满员时新粒子直接丢弃、飘字回收最旧一条 */
var MAX_PARTICLES = 320, MAX_TEXTS = 28, MAX_RINGS = 24, MAX_DECALS = 28, MAX_SHOTS = 90;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* 敌人种族：血量/速度/接触伤害倍率（沿用旧 arena 的 type：tiger/hound/sprout/stone） */
var TYPES = {
  tiger:  { hp: 1.0,  speed: 1.08, dmg: 1.1,  r: 20 },
  hound:  { hp: 0.85, speed: 1.22, dmg: 0.9,  r: 18 },
  sprout: { hp: 0.7,  speed: 0.95, dmg: 0.7,  r: 17 },
  stone:  { hp: 1.65, speed: 0.55, dmg: 1.3,  r: 23 }
};

/* 波次规划：对手等级越高，波数越多、每波越多、单只血越厚（末波带一只首领） */
function planWaves(enemyLv) {
  var lv = Math.max(1, enemyLv | 0);
  var waves = lv <= 2 ? 2 : lv <= 5 ? 3 : 4;
  var perWave = Math.max(2, Math.min(7, 2 + Math.floor(lv / 2))); // 第41轮 战斗太难：每波略减1只（上限8→7），奖励/成长不变
  var counts = [];
  for (var i = 0; i < waves; i++) counts.push(perWave + (i === waves - 1 ? 1 : 0)); // 末波 +首领
  return { waves: waves, perWave: perWave, counts: counts, total: counts.reduce(function (a, b) { return a + b; }, 0) };
}
function enemyHp(enemyLv, type, boss) {
  if (boss) return Math.round((16 + 4 * enemyLv) * 2.4);   // 首领血量锚定旧 enemyMax
  return Math.round((8 + 2.8 * enemyLv) * (TYPES[type] || TYPES.tiger).hp);
}

/* 障碍（石灯笼 / 岩石竹丛）：两套主题位置略错开，均为圆形碰撞 */
function obstaclesFor(theme) {
  return theme === 'wild'
    ? [{ x: 205, y: 150, r: 24 }, { x: 755, y: 150, r: 24 }, { x: 205, y: 452, r: 24 }, { x: 755, y: 452, r: 24 }]
    : [{ x: 190, y: 140, r: 21 }, { x: 770, y: 140, r: 21 }, { x: 190, y: 462, r: 21 }, { x: 770, y: 462, r: 21 }];
}

/* 主角造型（与 3D 主角/换衣弹窗同名同色）：红衣 / 月兔 / 青衫 */
var LOOKS = {
  heroF:  { label: '红衣侠女', robeA: '#e2604a', robeB: '#a82e2e', skirt: '#c94f38',
            trim: '#ffe9b8', sash: '#2e7d74', hair: '#2c1e1e', ribbon: '#f6a8c0', female: true },
  heroF2: { label: '月兔仙子', robeA: '#cbbcf2', robeB: '#7a68b0', skirt: '#a794dd',
            trim: '#fff3dc', sash: '#e86a8a', hair: '#e8e0d8', ribbon: '#ffd9e8', female: true },
  heroM:  { label: '青衫道士', robeA: '#4a7d8c', robeB: '#2e5566', skirt: '#3a6a7a',
            trim: '#f0e6c8', sash: '#c8a24e', hair: '#2c2622', ribbon: '#c8a24e', female: false }
};
function lookOf(appearance) { return LOOKS[appearance] ? appearance : 'heroF2'; }

/* 三宠攻击属性（第31轮）：狐=月牙 / 狗=冰锥 / 猫=火焰。弹道形状、拖尾、命中、AOE 全按此区分；
   数值（伤害/射速/半径）三宠完全一致，只换表现。 */
var PET_FX = {
  fox: { element: 'moon', label: '月牙', verb: '放月牙刃', icon: '🌙',
         core: '#fff8e6', mid: '#e8ddff', glow: 'rgba(196,168,255,', trail: '#d9c8ff',
         spark: '#f3eaff', hit: '#c4a8ff', aoeA: '#e8ddff', aoeB: '#a888e8',
         ringA: 'rgba(216,196,255,', ringB: 'rgba(150,120,235,', flash: 'rgba(220,205,255,' },
  dog: { element: 'ice', label: '冰锥', verb: '喷冰锥', icon: '❄️',
         core: '#ffffff', mid: '#c8f2ff', glow: 'rgba(130,220,255,', trail: '#aee6ff',
         spark: '#eafcff', hit: '#7fd4f2', aoeA: '#d8f6ff', aoeB: '#6fc8ee',
         ringA: 'rgba(170,230,255,', ringB: 'rgba(90,190,235,', flash: 'rgba(200,240,255,' },
  cat: { element: 'flame', label: '火焰', verb: '喷火焰', icon: '🔥',
         core: '#fff6d2', mid: '#ffb254', glow: 'rgba(255,140,60,', trail: '#ff9a4c',
         spark: '#ffe9a8', hit: '#ff9a4c', aoeA: '#ffcf7d', aoeB: '#ff8a4c',
         ringA: 'rgba(255,190,100,', ringB: 'rgba(255,120,60,', flash: 'rgba(255,226,160,' }
};
function fxOf(kind) { return PET_FX[kind] || PET_FX.fox; }

function createState(opts) {
  opts = opts || {};
  var petLv = Math.max(1, opts.petLv | 0 || 1);
  var enemyLv = Math.max(1, opts.enemyLv | 0 || 1);
  var atk = opts.atk > 0 ? opts.atk : 8 + petLv;            // 与旧回合制单回合伤害同源（game.js 传入含信任/鱼加成）
  var theme = opts.zone === 'wild' ? 'wild' : 'town';
  var plan = planWaves(enemyLv);
  var st = {
    theme: theme, zone: opts.zone || 'town',
    petLv: petLv, enemyLv: enemyLv,
    enemyType: TYPES[opts.enemyType] ? opts.enemyType : 'tiger',
    enemyName: opts.enemyName || '对手', petName: opts.petName || '灵宠',
    petKind: opts.petKind || 'fox', element: fxOf(opts.petKind).element, fx: fxOf(opts.petKind), petColors: opts.petColors || ['#f09644', '#fff3e0', '#e8873c'],
    atk: atk, appearance: lookOf(opts.appearance),
    /* 境界压制：对手等级高出越多，火焰越难破防（高 4 级约六成伤害，旧版为必败） */
    flameDmg: Math.max(1, atk * 0.5 * clamp(1 - (enemyLv - petLv) * 0.09, 0.45, 1.25)),
    aoeDmg: atk * 2.4 * clamp(1 - (enemyLv - petLv) * 0.09, 0.45, 1.25),
    maxHp: Math.max(1, opts.maxHp || 24 + 4 * petLv),
    hp: clamp(opts.petHp != null ? opts.petHp : (opts.maxHp || 24 + 4 * petLv), 1, Math.max(1, opts.maxHp || 24 + 4 * petLv)),
    x: W / 2, y: H / 2 + 60, petX: W / 2 - 34, petY: H / 2 + 84,
    aim: -Math.PI / 2, face: 1, moving: 0, walkPhase: 0,
    plan: plan, wave: 0, queue: [], spawnT: 0,
    enemies: [], shots: [], particles: [], texts: [], rings: [], decals: [],
    obstacles: obstaclesFor(theme),
    t: 0, fireCd: 0, spreadFlip: 1,
    aoeCharge: 0, aoeReadyAnnounced: false,
    iframes: 0, hurtFlash: 0, hurtFrom: 0, kills: 0,
    shake: 0, aoeFlash: 0, aoeReadyT: 0, petRecoil: 0,
    banner: '', bannerSub: '', bannerKind: 'wave', bannerT: 0, bannerDur: 0,
    over: false, won: false, endT: 0,
    rng: mulberry32(opts.seed != null ? opts.seed : (Date.now() % 2147483647)),
    fxRng: mulberry32(((opts.seed != null ? opts.seed : 987654321) ^ 0x9E3779B9) >>> 0)
  };
  nextWave(st);
  if (opts.demo) { st.spawnT = 0.05; st.aoeCharge = AOE_CD - 2; } // trailer演示敌人速入场、绝技段内释放
  return st;
}

function remaining(st) { return st.enemies.length + st.queue.length +
  st.plan.counts.slice(st.wave).reduce(function (a, b) { return a + b; }, 0); }

function nextWave(st) {
  st.wave++;
  var n = st.plan.counts[st.wave - 1] || 0;
  var last = st.wave === st.plan.waves;
  st.queue = [];
  for (var i = 0; i < n; i++) st.queue.push({ boss: last && i === n - 1 });
  st.spawnT = 0.55;                                          // 波次横幅先亮相再刷怪
  if (st.wave === 1) setBanner(st, st.enemyName + ' 来袭！',
    '第 1 / ' + st.plan.waves + ' 波 · 迎战！', 'wave', 1.6);
  else if (last) setBanner(st, '最后一波', '首领压阵 · 小心它的冲撞', 'bossWave', 1.7);
  else setBanner(st, '第 ' + st.wave + ' 波',
    '共 ' + st.plan.waves + ' 波 · 敌势渐盛，稳住阵脚', 'wave', 1.5);
}

function spawnEnemy(st, spec) {
  var rng = st.rng, x = 0, y = 0, tries = 0;
  do {                                                       // 从场边刷出，且离玩家足够远
    var side = (rng() * 4) | 0;
    if (side === 0) { x = 50 + rng() * (W - 100); y = 46; }
    else if (side === 1) { x = 50 + rng() * (W - 100); y = H - 46; }
    else if (side === 2) { x = 46; y = 60 + rng() * (H - 120); }
    else { x = W - 46; y = 60 + rng() * (H - 120); }
    tries++;
  } while (dist(x, y, st.x, st.y) < 270 && tries < 12);
  var tp = TYPES[st.enemyType];
  var hp = enemyHp(st.enemyLv, st.enemyType, spec.boss);
  var foe = {
    x: x, y: y, vx: 0, vy: 0, hp: hp, maxHp: hp, boss: !!spec.boss,
    r: tp.r * (spec.boss ? 1.7 : 1),
    speed: (102 + Math.min(54, st.enemyLv * 4.8)) * tp.speed * (spec.boss ? 0.74 : 1) * (1 + (st.wave - 1) * 0.06) * (0.88 + rng() * 0.24),
    dmg: (1.6 + 0.75 * st.enemyLv) * tp.dmg * (spec.boss ? 1.8 : 1),
    flash: 0, hitT: 0, kbX: 0, kbY: 0, auraT: 0,
    touchCd: 0, dashCd: 1 + rng() * 2, dashT: 0,
    wobble: rng() * Math.PI * 2, born: st.t, dead: false
  };
  st.enemies.push(foe);
  /* 出场反馈：脚下召唤环 + 尘烟；首领额外横幅/震屏/金焰（纯表现） */
  if (foe.boss) {
    addRing(st, x, y, foe.r * 2.6, 'bossSpawn', 0);
    addRing(st, x, y, foe.r * 1.8, 'bossSpawn', 0.12);
    burst(st, x, y - 8, '#ffd166', 30, 190, 0.75, 4.6, { kind: 'ember' });
    burst(st, x, y, '#ff8a4c', 18, 130, 0.6, 5.4, { kind: 'flame' });
    setBanner(st, '首领现身！', st.enemyName + ' · 首领', 'boss', 1.7);
    st.shake = Math.max(st.shake, 6);
  } else {
    addRing(st, x, y, foe.r * 1.55, 'spawn', 0);
    burst(st, x, y + 8, 'rgba(226,218,196,.85)', 6, 62, 0.5, 5, { kind: 'smoke' });
  }
  return foe;
}

/* —— 特效对象池：跨局复用，热路径零分配 —— */
var particlePool = [], textPool = [], ringPool = [], decalPool = [];
function obtain(pool) { return pool.length ? pool.pop() : {}; }
function release(pool, obj, cap) { if (pool.length < cap) pool.push(obj); }

/* burst opts: {kind:'dot|flame|spark|ember|smoke', dir, spread, grav, drag, grow} */
function burst(st, x, y, color, n, speed, life, size, opts) {
  opts = opts || {};
  var rng = st.fxRng, kind = opts.kind || 'dot';
  for (var i = 0; i < n; i++) {
    if (st.particles.length >= MAX_PARTICLES) return;        // 硬上限：满员丢弃
    var a = opts.dir != null
      ? opts.dir + (rng() - 0.5) * (opts.spread != null ? opts.spread : 1.1)
      : rng() * Math.PI * 2;
    var v = speed * (0.35 + rng() * 0.85);
    var p = obtain(particlePool);
    p.x = x; p.y = y;
    p.vx = Math.cos(a) * v + (opts.vx || 0);
    p.vy = Math.sin(a) * v + (opts.vy != null ? opts.vy : -26);
    p.t = 0; p.life = life * (0.6 + rng() * 0.7);
    p.color = color; p.size = size * (0.6 + rng() * 0.9); p.kind = kind;
    p.grav = opts.grav != null ? opts.grav
      : kind === 'spark' ? 210 : kind === 'flame' ? -78 : kind === 'ember' ? -46
      : kind === 'smoke' ? -20 : -30;
    p.drag = opts.drag != null ? opts.drag : kind === 'flame' ? 0.90 : 0.92;
    p.grow = opts.grow != null ? opts.grow : kind === 'smoke' ? 1.9 : kind === 'flame' ? 0.55 : 0;
    p.rot = rng() * Math.PI * 2; p.vr = (rng() - 0.5) * 7;
    st.particles.push(p);
  }
}
function addText(st, x, y, text, color, big) {
  var tx;
  if (st.texts.length >= MAX_TEXTS) tx = st.texts.shift();   // 回收最旧一条
  else tx = obtain(textPool);
  tx.x = x + (st.fxRng() - 0.5) * 14; tx.y = y;
  tx.vx = (st.fxRng() - 0.5) * 36; tx.vy = big ? -64 : -54;
  tx.text = text; tx.color = color; tx.t = 0;
  tx.life = big ? 1.05 : 0.9; tx.big = !!big;
  st.texts.push(tx);
}
function addRing(st, x, y, r, kind, delay) {
  if (st.rings.length >= MAX_RINGS) release(ringPool, st.rings.shift(), MAX_RINGS);
  var rg = obtain(ringPool);
  rg.x = x; rg.y = y; rg.r = r; rg.kind = kind || 'aoe';
  rg.t = -(delay || 0);
  rg.life = rg.kind === 'aoe' ? 0.55 : rg.kind === 'bossSpawn' ? 0.7 : 0.48;
  st.rings.push(rg);
}
function addDecal(st, x, y, r, life) {                      // 地面焦痕（AOE/击杀）
  if (st.decals.length >= MAX_DECALS) release(decalPool, st.decals.shift(), MAX_DECALS);
  var d = obtain(decalPool);
  d.x = x; d.y = y; d.r = r; d.t = 0; d.life = life || 2.4;
  d.rot = st.fxRng() * Math.PI * 2;
  st.decals.push(d);
}
function setBanner(st, text, sub, kind, dur) {
  st.banner = text; st.bannerSub = sub || '';
  st.bannerKind = kind || 'wave';
  st.bannerT = dur; st.bannerDur = dur;
}
function hurtEnemy(st, e, dmg, kx, ky, events) {
  if (e.dead) return;
  e.hp -= dmg; e.flash = 0.14; e.hitT = 0.18;
  e.x += kx; e.y += ky;                                     // 击退位移与旧版一致
  e.kbX = clamp(kx * 1.5, -26, 26); e.kbY = clamp(ky * 1.5, -20, 20);  // 视觉弹性偏移（衰减）
  var kMag = Math.sqrt(kx * kx + ky * ky);
  var kDir = kMag > 0.01 ? Math.atan2(ky, kx) : st.fxRng() * Math.PI * 2;
  burst(st, e.x, e.y - e.r * 0.3, st.fx.spark, e.boss ? 9 : 6, 215, 0.34, 2.6,
    { kind: 'spark', dir: kDir, spread: 1.15, vy: -30 });
  burst(st, e.x, e.y - e.r * 0.3, st.fx.hit, 4, 105, 0.4, 4.6,
    { kind: 'flame', dir: kDir, spread: 1.5, vy: -42 });
  addText(st, e.x, e.y - e.r - 8, String(Math.round(dmg)), e.boss ? '#ffd166' : '#fff3d6', e.boss);
  if (e.hp <= 0) {
    e.dead = true; st.kills++;
    burst(st, e.x, e.y, e.boss ? '#ffd166' : st.fx.mid, e.boss ? 42 : 16, e.boss ? 210 : 150, 0.7, e.boss ? 5 : 4, { kind: 'ember' });
    burst(st, e.x, e.y, '#fff6e0', 8, 90, 0.5, 3, { kind: 'spark', spread: 6.3 });
    burst(st, e.x, e.y + 6, 'rgba(120,110,96,.8)', e.boss ? 14 : 7, 74, 0.85, 6.5, { kind: 'smoke' });
    addRing(st, e.x, e.y, e.r * (e.boss ? 3.4 : 2.1), e.boss ? 'bossKill' : 'kill', 0);
    addDecal(st, e.x, e.y + e.r * 0.5, e.r * (e.boss ? 1.9 : 1.25), e.boss ? 3.2 : 2);
    st.shake = Math.max(st.shake, e.boss ? 9 : 2.2);
    if (e.boss) addText(st, e.x, e.y - 38, '首领击破！', '#ffd166', true);
    events.push({ type: 'kill', boss: e.boss, kills: st.kills });
  }
}

function pushOutOfObstacles(st, o, r) {
  for (var i = 0; i < st.obstacles.length; i++) {
    var ob = st.obstacles[i], d = dist(o.x, o.y, ob.x, ob.y), min = ob.r + r;
    if (d > 0.001 && d < min) { o.x = ob.x + (o.x - ob.x) / d * min; o.y = ob.y + (o.y - ob.y) / d * min; }
  }
}

/* 纯逻辑步进：input = {mx,my(-1..1), aimX,aimY, firing, aoe}；返回事件数组 */
function step(st, input, dt) {
  var events = [];
  if (st.over) { st.endT += dt;
    /* 第38轮 轨迹残留修复：结束画面弹道继续飞完并回收，不冻结残留 */
    for (var oi = st.shots.length - 1; oi >= 0; oi--) {
      var os = st.shots[oi]; os.t += dt; os.x += os.vx * dt; os.y += os.vy * dt;
      os.trail.push({ x: os.x, y: os.y, t: os.t });
      while (os.trail.length > 9 || (os.trail.length && os.t - os.trail[0].t > 0.16)) os.trail.shift();
      if (os.t > os.life || os.x < 8 || os.x > W - 8 || os.y < 8 || os.y > H - 8)
        st.shots.splice(oi, 1);
    }
    updateFx(st, dt); return events; }
  dt = Math.min(dt, 0.05);
  st.t += dt;
  input = input || {};

  /* —— 绝技充能 —— */
  if (st.aoeCharge < AOE_CD) {
    st.aoeCharge = Math.min(AOE_CD, st.aoeCharge + dt);
    if (st.aoeCharge >= AOE_CD && !st.aoeReadyAnnounced) {
      st.aoeReadyAnnounced = true; st.aoeReadyT = 0.9;
      addRing(st, st.petX, st.petY, 66, 'ready', 0);
      burst(st, st.petX, st.petY - 6, '#ffd166', 20, 92, 0.62, 3.6,
        { kind: 'ember', dir: -Math.PI / 2, spread: 2.4, vy: -64 });
      addText(st, st.petX, st.petY - 46, '绝技就绪！', '#ffd166', true);
      events.push({ type: 'aoeReady' });
    }
  }
  if (input.aoe && st.aoeCharge >= AOE_CD) {
    st.aoeCharge = 0; st.aoeReadyAnnounced = false;
    st.aoeFlash = 0.5; st.shake = Math.max(st.shake, 7);
    addRing(st, st.petX, st.petY, AOE_R, 'aoe', 0);
    addRing(st, st.petX, st.petY, AOE_R * 0.82, 'aoe', 0.07);
    addRing(st, st.petX, st.petY, AOE_R * 0.6, 'aoe', 0.14);
    burst(st, st.petX, st.petY, st.fx.aoeA, 40, 320, 0.65, 5, { kind: 'flame' });
    burst(st, st.petX, st.petY, st.fx.aoeB, 26, 225, 0.8, 6.4, { kind: 'flame' });
    burst(st, st.petX, st.petY, '#ffe9a8', 24, 380, 0.5, 2.6, { kind: 'spark', spread: 6.3 });
    burst(st, st.petX, st.petY + 10, 'rgba(110,100,88,.75)', 12, 96, 1.0, 8, { kind: 'smoke' });
    addDecal(st, st.petX, st.petY + 8, AOE_R * 0.72, 2.8);
    addText(st, st.petX, st.petY - 54, st.fx.element==='moon'?'月华冲击！':st.fx.element==='ice'?'寒冰冲击！':'烈焰冲击！', st.fx.mid, true);
    var hitAny = false;
    st.enemies.forEach(function (e) {
      var d = dist(e.x, e.y, st.petX, st.petY);
      if (!e.dead && d < AOE_R + e.r) {
        hitAny = true;
        var kb = e.boss ? 26 : 74, ux = d > 1 ? (e.x - st.petX) / d : 1, uy = d > 1 ? (e.y - st.petY) / d : 0;
        hurtEnemy(st, e, st.aoeDmg, ux * kb, uy * kb, events);
      }
    });
    events.push({ type: 'aoe', hit: hitAny });
  }

  /* —— 移动（WASD/方向键/触屏摇杆） —— */
  var mx = clamp(input.mx || 0, -1, 1), my = clamp(input.my || 0, -1, 1);
  var ml = Math.sqrt(mx * mx + my * my);
  if (ml > 1) { mx /= ml; my /= ml; ml = 1; }
  st.moving = ml;
  st.x = clamp(st.x + mx * PLAYER_SPEED * dt, 36, W - 36);
  st.y = clamp(st.y + my * PLAYER_SPEED * dt, 40, H - 34);
  pushOutOfObstacles(st, st, PLAYER_R);
  if (ml > 0.05) st.walkPhase += dt * 11;

  /* —— 瞄准与灵宠站位（宠在主人侧后方，火焰自宠口喷出） —— */
  if (input.aimX != null && input.aimY != null &&
      dist(input.aimX, input.aimY, st.x, st.y) > 6) {
    st.aim = Math.atan2(input.aimY - st.y, input.aimX - st.x);
  }
  if (Math.abs(Math.cos(st.aim)) > 0.08) st.face = Math.cos(st.aim) > 0 ? 1 : -1;
  var petTx = st.x + Math.cos(st.aim + 2.55) * 40, petTy = st.y + Math.sin(st.aim + 2.55) * 30 + 10;
  var pk = Math.min(1, dt * 9);
  st.petX += (petTx - st.petX) * pk; st.petY += (petTy - st.petY) * pk;

  /* —— 喷火焰（自动或按住发射由 UI 层决定 firing） —— */
  st.fireCd -= dt;
  if (input.firing && st.fireCd <= 0 && st.shots.length < MAX_SHOTS) {
    st.fireCd = FIRE_INTERVAL; st.spreadFlip = -st.spreadFlip;
    st.petRecoil = 0.12;
    var a = st.aim + st.spreadFlip * 0.028;
    st.shots.push({
      x: st.petX + Math.cos(st.aim) * 18, y: st.petY - 8 + Math.sin(st.aim) * 14,
      vx: Math.cos(a) * FLAME_SPEED, vy: Math.sin(a) * FLAME_SPEED,
      t: 0, life: 0.85, dmg: st.flameDmg,
      seed: st.fxRng() * Math.PI * 2, trailT: 0, trail: [] // 拖尾缎带轨迹点（定长回收）
    });
    burst(st, st.petX + Math.cos(st.aim) * 20, st.petY - 8 + Math.sin(st.aim) * 14,
      st.fx.mid, 3, 150, 0.3, 4.2, { kind: 'flame', dir: st.aim, spread: 0.55, vy: -34 });
    events.push({ type: 'shoot' });
  }

  /* —— 刷怪 —— */
  if (st.queue.length) {
    st.spawnT -= dt;
    if (st.spawnT <= 0) {
      var spawned = spawnEnemy(st, st.queue.shift());
      st.spawnT = 0.42;
      if (spawned.boss) events.push({ type: 'boss', hp: spawned.hp, maxHp: spawned.maxHp });
    }
  }

  /* —— 弹道 —— */
  for (var i = st.shots.length - 1; i >= 0; i--) {
    var s = st.shots[i];
    s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt;
    s.trail.push({ x: s.x, y: s.y, t: s.t });
    while (s.trail.length > 9 || (s.trail.length && s.t - s.trail[0].t > 0.16)) s.trail.shift();
    s.trailT -= dt;
    if (s.trailT <= 0) {                                    // 火焰拖尾（池化粒子）
      s.trailT = 0.028;
      burst(st, s.x - s.vx * 0.018, s.y - s.vy * 0.018, st.fx.trail, 1, 30, 0.36, 5.6,
        { kind: 'flame', vx: -s.vx * 0.1, vy: -46 });
      if (((s.t * 36 + s.seed) | 0) % 3 === 0)
        burst(st, s.x, s.y, st.fx.spark, 1, 44, 0.5, 2.2, { kind: 'ember', vy: -58 });
    }
    var gone = s.t > s.life || s.x < 8 || s.x > W - 8 || s.y < 8 || s.y > H - 8;
    if (!gone) {
      for (var j = 0; j < st.enemies.length; j++) {
        var e = st.enemies[j];
        if (!e.dead && dist(s.x, s.y, e.x, e.y) < e.r + 9) {
          var kb2 = e.boss ? 2 : 7, vl = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1;
          hurtEnemy(st, e, s.dmg, s.vx / vl * kb2, s.vy / vl * kb2, events);
          burst(st, s.x, s.y, st.fx.spark, 4, 150, 0.32, 3.2,
            { kind: 'spark', dir: Math.atan2(s.vy, s.vx), spread: 1.7, vy: -24 });
          gone = true; break;
        }
      }
    }
    if (gone) st.shots.splice(i, 1);
  }

  /* —— 敌人 AI：追击 + 分离 + 种族习性（虎扑/犬蛇行/草精跳/石灵稳） —— */
  st.iframes = Math.max(0, st.iframes - dt);
  st.hurtFlash = Math.max(0, st.hurtFlash - dt);
  st.enemies.forEach(function (e) {
    if (e.dead) return;
    e.flash = Math.max(0, e.flash - dt);
    e.hitT = Math.max(0, e.hitT - dt);
    var kbDecay = Math.pow(0.0001, dt);                      // 击退视觉偏移快速回弹
    e.kbX *= kbDecay; e.kbY *= kbDecay;
    if (e.boss) {                                            // 首领脚下金焰光环粒子
      e.auraT -= dt;
      if (e.auraT <= 0) {
        e.auraT = 0.09;
        burst(st, e.x + (st.fxRng() - 0.5) * e.r * 1.5, e.y + e.r * 0.55,
          '#ffb84c', 2, 34, 0.62, 3.4, { kind: 'ember', dir: -Math.PI / 2, spread: 0.9, vy: -72 });
      }
    }
    e.touchCd = Math.max(0, e.touchCd - dt);
    var dx = st.x - e.x, dy = st.y - e.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / d, uy = dy / d, sp = e.speed;
    if (st.enemyType === 'tiger' && !e.boss) {               // 山君蓄势扑击
      e.dashCd -= dt;
      if (e.dashT > 0) { e.dashT -= dt; sp *= 2.5; }
      else if (d > 130 && d < 235 && e.dashCd <= 0) { e.dashT = 0.34; e.dashCd = 2.4 + st.rng() * 1.4; }
    } else if (st.enemyType === 'hound') {                    // 灵犬蛇行逼近
      var wob = Math.sin(st.t * 5.2 + e.wobble) * 0.55;
      var px = -uy * wob, py = ux * wob; ux += px; uy += py;
      var nl = Math.sqrt(ux * ux + uy * uy) || 1; ux /= nl; uy /= nl;
    } else if (st.enemyType === 'sprout') {                   // 草精一蹦一蹦
      sp *= 0.55 + Math.abs(Math.sin(st.t * 4.4 + e.wobble)) * 0.95;
    }
    e.x += ux * sp * dt; e.y += uy * sp * dt;
    e.face = ux >= 0 ? 1 : -1;
  });
  for (var a2 = 0; a2 < st.enemies.length; a2++) {            // 分离，避免叠成一个点
    var ea = st.enemies[a2]; if (ea.dead) continue;
    for (var b2 = a2 + 1; b2 < st.enemies.length; b2++) {
      var eb = st.enemies[b2]; if (eb.dead) continue;
      var sx = eb.x - ea.x, sy = eb.y - ea.y, sd = Math.sqrt(sx * sx + sy * sy), min = ea.r + eb.r - 4;
      if (sd > 0.01 && sd < min) {
        var push = (min - sd) / 2 / sd;
        ea.x -= sx * push; ea.y -= sy * push; eb.x += sx * push; eb.y += sy * push;
      }
    }
    ea.x = clamp(ea.x, 30, W - 30); ea.y = clamp(ea.y, 34, H - 30);
    pushOutOfObstacles(st, ea, ea.r * 0.8);
  }

  /* —— 碰到敌人扣血（与存档 petHp/maxHp 挂钩，短暂无敌防瞬间蒸发） —— */
  for (var k = 0; k < st.enemies.length; k++) {
    var en = st.enemies[k];
    if (en.dead) continue;
    var dd = dist(en.x, en.y, st.x, st.y);
    if (dd < en.r + PLAYER_R && en.touchCd <= 0 && st.iframes <= 0) {
      en.touchCd = 0.85; st.iframes = 0.38; st.hurtFlash = 0.45;
      st.hurtFrom = Math.atan2(en.y - st.y, en.x - st.x);
      st.shake = Math.max(st.shake, en.boss ? 11 : 8);
      st.hp = Math.max(0, st.hp - en.dmg);
      var bx = dd > 1 ? (en.x - st.x) / dd : 1, by = dd > 1 ? (en.y - st.y) / dd : 0;
      en.x += bx * (en.boss ? 16 : 44); en.y += by * (en.boss ? 16 : 44);   // 撞开敌人，给走位空间
      addText(st, st.x, st.y - 40, '-' + Math.round(en.dmg), '#ff8f7d', true);
      burst(st, st.x, st.y - 10, '#ff8f7d', 10, 165, 0.42, 3,
        { kind: 'spark', dir: st.hurtFrom + Math.PI, spread: 1.6, vy: -30 });
      burst(st, st.x, st.y - 8, '#ffb26b', 6, 110, 0.45, 4.4, { kind: 'flame' });
      addRing(st, st.x, st.y, 58, 'hurt', 0);
      events.push({ type: 'hurt', dmg: en.dmg, hp: st.hp });
      if (st.hp <= 0) {
        st.over = true; st.won = false;
        setBanner(st, '灵宠重伤败退', '击破 ' + st.kills + ' 敌', 'lose', 2);
        st.shake = Math.max(st.shake, 10);
        events.push({ type: 'lose', hp: 0, kills: st.kills });
        break;
      }
    }
  }
  st.enemies = st.enemies.filter(function (e) { return !e.dead; });

  /* —— 波次推进 / 胜利 —— */
  if (!st.over && !st.enemies.length && !st.queue.length) {
    if (st.wave < st.plan.waves) { nextWave(st); events.push({ type: 'wave', wave: st.wave }); }
    else {
      st.over = true; st.won = true;
      setBanner(st, '大获全胜！',
        '击破 ' + st.kills + ' 敌 · 灵宠血量 ' + Math.ceil(st.hp) + '/' + st.maxHp, 'win', 2);
      burst(st, st.petX, st.petY - 16, '#ffd166', 44, 240, 1.0, 4.6, { kind: 'ember' });
      burst(st, st.x, st.y - 20, '#a8e6a1', 30, 190, 0.9, 4, { kind: 'ember' });
      burst(st, st.petX, st.petY - 10, '#ffb7c9', 22, 170, 1.15, 4.2, { kind: 'dot', grav: 66, drag: 0.96 });
      events.push({ type: 'win', hp: st.hp, kills: st.kills });
    }
  }

  st.bannerT = Math.max(0, st.bannerT - dt);
  updateFx(st, dt);
  return events;
}
function updateFx(st, dt) {
  for (var i = st.particles.length - 1; i >= 0; i--) {
    var p = st.particles[i]; p.t += dt;
    if (p.t > p.life) {                                     // swap-remove + 回池
      st.particles[i] = st.particles[st.particles.length - 1];
      st.particles.pop(); release(particlePool, p, MAX_PARTICLES);
      continue;
    }
    var dragK = Math.pow(p.drag, dt * 60);
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= dragK; p.vy = p.vy * dragK + p.grav * dt;
    p.rot += p.vr * dt;
  }
  for (var j = st.texts.length - 1; j >= 0; j--) {
    var tx = st.texts[j]; tx.t += dt;
    if (tx.t > tx.life) {
      st.texts[j] = st.texts[st.texts.length - 1];
      st.texts.pop(); release(textPool, tx, MAX_TEXTS);
      continue;
    }
    tx.x += tx.vx * dt; tx.y += tx.vy * dt;
    tx.vy += 30 * dt; tx.vx *= Math.pow(0.92, dt * 60);      // 上飘减速，弹跳感
  }
  for (var k = st.rings.length - 1; k >= 0; k--) {
    st.rings[k].t += dt;
    if (st.rings[k].t > st.rings[k].life) {
      var rg = st.rings[k];
      st.rings[k] = st.rings[st.rings.length - 1];
      st.rings.pop(); release(ringPool, rg, MAX_RINGS);
    }
  }
  for (var m = st.decals.length - 1; m >= 0; m--) {
    st.decals[m].t += dt;
    if (st.decals[m].t > st.decals[m].life) {
      var dc = st.decals[m];
      st.decals[m] = st.decals[st.decals.length - 1];
      st.decals.pop(); release(decalPool, dc, MAX_DECALS);
    }
  }
  st.shake *= Math.pow(0.0012, dt);                          // 震屏指数衰减
  if (st.shake < 0.05) st.shake = 0;
  st.aoeFlash = Math.max(0, st.aoeFlash - dt);
  st.aoeReadyT = Math.max(0, st.aoeReadyT - dt);
  st.petRecoil = Math.max(0, st.petRecoil - dt);
}

/* ================= 画面层（浏览器） ================= */
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function ellipse(c, x, y, rx, ry, color) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
}

/* 背景预渲染：城镇=青石板/灯笼/樱花；野外=草地/竹林/岩石。只画一次，战斗中贴图。 */
function prerenderBg(theme, seed) {
  var cv = document.createElement('canvas');
  cv.width = W * 1.5; cv.height = H * 1.5;
  var c = cv.getContext('2d'); c.scale(1.5, 1.5);
  var rng = mulberry32(seed || 12345);
  var i, x, y;
  if (theme === 'town') {
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8d99a4'); g.addColorStop(0.5, '#7e8b94'); g.addColorStop(1, '#6d7a82');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    /* 青石板：错缝大砖 + 色差 + 细纹 */
    var bh = 54, bw = 118;
    for (y = 0, i = 0; y < H; y += bh, i++) {
      for (x = (i % 2 ? -bw / 2 : 0); x < W; x += bw) {
        var v = rng() * 14 - 7;
        c.fillStyle = 'rgb(' + (128 + v | 0) + ',' + (142 + v | 0) + ',' + (150 + v | 0) + ')';
        c.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(x + 2, y + 2, bw - 4, 5);
        c.strokeStyle = 'rgba(52,64,70,.5)'; c.lineWidth = 2;
        c.strokeRect(x + 2, y + 2, bw - 4, bh - 4);
        c.strokeStyle = 'rgba(70,84,90,.28)'; c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x + 12 + rng() * 60, y + 10 + rng() * 30);
        c.lineTo(x + 30 + rng() * 70, y + 16 + rng() * 30); c.stroke();
      }
    }
    /* 中央八卦地雕 */
    c.save(); c.translate(W / 2, H / 2); c.globalAlpha = 0.34;
    c.strokeStyle = '#e8dcc0'; c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, 118, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, 96, 0, Math.PI * 2); c.stroke();
    for (i = 0; i < 8; i++) {
      c.save(); c.rotate(i * Math.PI / 4);
      c.fillStyle = '#e8dcc0';
      c.fillRect(-16, -112, 32, 5);
      if (i % 2) { c.fillRect(-16, -102, 13, 5); c.fillRect(3, -102, 13, 5); }
      else c.fillRect(-16, -102, 32, 5);
      c.restore();
    }
    c.beginPath(); c.arc(0, 0, 52, Math.PI / 2, Math.PI * 1.5); c.fillStyle = '#33414a'; c.fill();
    c.beginPath(); c.arc(0, 0, 52, -Math.PI / 2, Math.PI / 2); c.fillStyle = '#e8dcc0'; c.fill();
    c.beginPath(); c.arc(0, -26, 26, 0, Math.PI * 2); c.fillStyle = '#e8dcc0'; c.fill();
    c.beginPath(); c.arc(0, 26, 26, 0, Math.PI * 2); c.fillStyle = '#33414a'; c.fill();
    c.beginPath(); c.arc(0, -26, 8, 0, Math.PI * 2); c.fillStyle = '#33414a'; c.fill();
    c.beginPath(); c.arc(0, 26, 8, 0, Math.PI * 2); c.fillStyle = '#e8dcc0'; c.fill();
    c.restore();
    /* 红毯主道（南北） */
    c.fillStyle = 'rgba(150,44,40,.32)'; c.fillRect(W / 2 - 62, 0, 124, H);
    c.fillStyle = 'rgba(232,196,120,.5)';
    c.fillRect(W / 2 - 62, 0, 4, H); c.fillRect(W / 2 + 58, 0, 4, H);
    /* 樱花树冠（四角探入）+ 落樱 */
    [[-30, -20], [W + 30, -26], [-36, H + 24], [W + 36, H + 20]].forEach(function (p) {
      for (i = 0; i < 46; i++) {
        var a = rng() * Math.PI * 2, d = rng() * 118;
        ellipse(c, p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d * 0.72,
          20 + rng() * 30, 14 + rng() * 20,
          ['rgba(248,183,205,.88)', 'rgba(244,160,190,.88)', 'rgba(252,208,224,.9)'][(rng() * 3) | 0]);
      }
    });
    for (i = 0; i < 130; i++) {
      c.save(); c.translate(rng() * W, rng() * H); c.rotate(rng() * 6.3);
      ellipse(c, 0, 0, 5.5, 3.2, 'rgba(250,196,216,' + (0.35 + rng() * 0.5) + ')'); c.restore();
    }
    /* 远处屋檐剪影（顶部，斗法场在镇中广场） */
    c.fillStyle = 'rgba(52,66,74,.55)';
    [[-40, 128, 300], [W - 260, 116, 320], [W / 2 - 190, 96, 380]].forEach(function (R) {
      c.beginPath();
      c.moveTo(R[0], R[1]); c.quadraticCurveTo(R[0] + R[2] * 0.5, R[1] - 52, R[0] + R[2], R[1]);
      c.lineTo(R[0] + R[2] - 26, R[1] + 13); c.lineTo(R[0] + 26, R[1] + 13); c.closePath(); c.fill();
      c.fillRect(R[0] + R[2] * 0.44, R[1] - 58, R[2] * 0.12, 12);
    });
    /* 两侧竖旗幡（斗 / 灵） */
    [[40, '斗'], [W - 40, '灵']].forEach(function (B) {
      c.strokeStyle = 'rgba(60,40,30,.85)'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(B[0], 74); c.lineTo(B[0], 252); c.stroke();
      var bgd = c.createLinearGradient(B[0] - 17, 0, B[0] + 17, 0);
      bgd.addColorStop(0, '#a83224'); bgd.addColorStop(0.5, '#c94f38'); bgd.addColorStop(1, '#8c2a20');
      c.fillStyle = bgd;
      c.beginPath();
      c.moveTo(B[0] - 17, 84); c.lineTo(B[0] + 17, 84); c.lineTo(B[0] + 17, 226);
      c.lineTo(B[0], 244); c.lineTo(B[0] - 17, 226); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(255,217,143,.85)'; c.lineWidth = 2;
      c.strokeRect(B[0] - 12.5, 90, 25, 128);
      c.fillStyle = '#ffe9b8'; c.font = 'bold 30px "Songti SC",serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(B[1], B[0], 128);
      c.font = 'bold 17px "Songti SC",serif'; c.fillText('法', B[0], 176);
      ellipse(c, B[0], 76, 5, 5, '#e8b64c');
    });
    /* 梅枝探入（下角） */
    [[6, H - 6, 1], [W - 6, H - 6, -1]].forEach(function (P) {
      c.strokeStyle = 'rgba(74,48,40,.9)'; c.lineCap = 'round';
      c.lineWidth = 7;
      c.beginPath(); c.moveTo(P[0], P[1]);
      c.quadraticCurveTo(P[0] + P[2] * 74, P[1] - 34, P[0] + P[2] * 138, P[1] - 88); c.stroke();
      c.lineWidth = 4;
      c.beginPath(); c.moveTo(P[0] + P[2] * 62, P[1] - 30);
      c.quadraticCurveTo(P[0] + P[2] * 96, P[1] - 66, P[0] + P[2] * 104, P[1] - 112); c.stroke();
      for (i = 0; i < 26; i++) {
        var mt = rng(), mx3 = P[0] + P[2] * (24 + mt * 118) + (rng() * 22 - 11);
        var my3 = P[1] - 14 - mt * 84 + (rng() * 20 - 10);
        ellipse(c, mx3, my3, 5.4 + rng() * 3.4, 4.6 + rng() * 2.6,
          ['rgba(246,168,192,.95)', 'rgba(252,208,224,.95)', 'rgba(238,138,170,.95)'][(rng() * 3) | 0]);
        ellipse(c, mx3, my3, 1.7, 1.5, '#fff3d6');
      }
    });
    /* 灯笼串（顶部两道弧） */
    [[70, 26, W / 2 - 60, 66], [W - 70, 26, W / 2 + 60, 66]].forEach(function (L) {
      c.strokeStyle = 'rgba(60,40,30,.75)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(L[0], L[1]);
      c.quadraticCurveTo((L[0] + L[2]) / 2, L[3] + 34, L[2], L[3]); c.stroke();
      for (i = 0; i <= 6; i++) {
        var t = i / 6, mt = 1 - t;
        var lx = mt * mt * L[0] + 2 * mt * t * (L[0] + L[2]) / 2 + t * t * L[2];
        var ly = mt * mt * L[1] + 2 * mt * t * (L[3] + 34) + t * t * L[3];
        drawLantern(c, lx, ly + 15, 11, rng);
      }
    });
    /* 木栏边界 */
    c.fillStyle = '#5d4232'; c.fillRect(0, 0, W, 16); c.fillRect(0, H - 16, W, 16);
    c.fillRect(0, 0, 16, H); c.fillRect(W - 16, 0, 16, H);
    c.fillStyle = '#7a5a40';
    for (x = 8; x < W; x += 46) { c.fillRect(x, 2, 7, 12); c.fillRect(x, H - 14, 7, 12); }
    for (y = 8; y < H; y += 46) { c.fillRect(2, y, 12, 7); c.fillRect(W - 14, y, 12, 7); }
    c.strokeStyle = 'rgba(232,196,120,.65)'; c.lineWidth = 3; c.strokeRect(17, 17, W - 34, H - 34);
  } else {
    var g2 = c.createLinearGradient(0, 0, 0, H);
    g2.addColorStop(0, '#5e9e52'); g2.addColorStop(0.55, '#4f8f47'); g2.addColorStop(1, '#417a3d');
    c.fillStyle = g2; c.fillRect(0, 0, W, H);
    for (i = 0; i < 240; i++) {                              // 草色斑驳
      ellipse(c, rng() * W, rng() * H, 26 + rng() * 74, 13 + rng() * 34,
        ['rgba(122,184,92,.35)', 'rgba(70,128,62,.35)', 'rgba(150,205,110,.28)', 'rgba(56,104,54,.3)'][(rng() * 4) | 0]);
    }
    ellipse(c, W / 2, H / 2, 330, 196, 'rgba(196,170,116,.5)');   // 中央土坪（斗法空地）
    ellipse(c, W / 2, H / 2, 292, 168, 'rgba(210,186,132,.55)');
    for (i = 0; i < 90; i++) {
      var a2 = rng() * 6.3, d2 = Math.sqrt(rng());
      ellipse(c, W / 2 + Math.cos(a2) * d2 * 300, H / 2 + Math.sin(a2) * d2 * 178,
        7 + rng() * 20, 4 + rng() * 9, 'rgba(176,148,96,.35)');
    }
    c.strokeStyle = 'rgba(240,230,200,.4)'; c.lineWidth = 3;  // 土坪八卦淡纹
    c.beginPath(); c.ellipse(W / 2, H / 2, 128, 84, 0, 0, Math.PI * 2); c.stroke();
    /* 草叶与野花 */
    for (i = 0; i < 700; i++) {
      x = rng() * W; y = rng() * H;
      c.strokeStyle = 'rgba(' + (86 + rng() * 70 | 0) + ',' + (150 + rng() * 60 | 0) + ',70,.8)';
      c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + (rng() * 6 - 3), y - 6 - rng() * 6, x + (rng() * 10 - 5), y - 10 - rng() * 8);
      c.stroke();
    }
    for (i = 0; i < 90; i++) {
      x = rng() * W; y = rng() * H;
      c.fillStyle = ['#ffd9e8', '#fff3b0', '#ffffff', '#ffb7c9'][(rng() * 4) | 0];
      for (var p2 = 0; p2 < 5; p2++) {
        var pa = p2 / 5 * Math.PI * 2;
        ellipse(c, x + Math.cos(pa) * 3.4, y + Math.sin(pa) * 3.4, 3, 2.2, c.fillStyle);
      }
      ellipse(c, x, y, 2.2, 2.2, '#f2b544');
    }
    /* 远山层峦 + 日轮 + 雾带（顶部） */
    var sunG = c.createRadialGradient(W * 0.72, 66, 6, W * 0.72, 66, 92);
    sunG.addColorStop(0, 'rgba(255,240,190,.95)'); sunG.addColorStop(0.32, 'rgba(255,220,150,.55)');
    sunG.addColorStop(1, 'rgba(255,220,150,0)');
    c.fillStyle = sunG; c.beginPath(); c.arc(W * 0.72, 66, 92, 0, Math.PI * 2); c.fill();
    ellipse(c, W * 0.72, 66, 27, 27, 'rgba(255,246,210,.95)');
    [[0.16, 'rgba(74,120,96,.5)', 118], [0.3, 'rgba(58,102,78,.62)', 92]].forEach(function (M) {
      c.fillStyle = M[1]; c.beginPath(); c.moveTo(0, M[2]);
      for (var mx4 = 0; mx4 <= W; mx4 += 80)
        c.lineTo(mx4, M[2] - 34 - Math.abs(Math.sin(mx4 * 0.011 + M[0] * 20)) * 58);
      c.lineTo(W, M[2] + 26); c.lineTo(0, M[2] + 26); c.closePath(); c.fill();
    });
    for (i = 0; i < 5; i++) {                                // 山腰雾带
      var fy = 84 + i * 22 + rng() * 8;
      var fg3 = c.createLinearGradient(0, fy - 13, 0, fy + 13);
      fg3.addColorStop(0, 'rgba(255,255,255,0)');
      fg3.addColorStop(0.5, 'rgba(248,252,240,' + (0.34 - i * 0.045) + ')');
      fg3.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = fg3; c.fillRect(0, fy - 13, W, 26);
    }
    /* 松影（上角探入） */
    [[-8, -4, 1], [W + 8, -4, -1]].forEach(function (P) {
      c.strokeStyle = 'rgba(70,52,38,.95)'; c.lineCap = 'round'; c.lineWidth = 9;
      c.beginPath(); c.moveTo(P[0], P[1] + 66);
      c.quadraticCurveTo(P[0] + P[2] * 62, P[1] + 30, P[0] + P[2] * 128, P[1] + 40); c.stroke();
      for (i = 0; i < 30; i++) {
        var pt = rng(), px3 = P[0] + P[2] * (36 + pt * 118) + (rng() * 30 - 15);
        var py3 = P[1] + 22 + Math.sin(pt * 2.6) * 16 + (rng() * 18 - 9);
        ellipse(c, px3, py3, 17 + rng() * 15, 8 + rng() * 6,
          ['rgba(52,104,62,.92)', 'rgba(70,132,76,.92)', 'rgba(42,88,54,.92)'][(rng() * 3) | 0]);
      }
    });
    /* 青石小径（自下而上入土坪） */
    for (i = 0; i < 7; i++) {
      var sy = H - 26 - i * 34, sx2 = W / 2 + Math.sin(i * 1.7) * 34;
      ellipse(c, sx2, sy, 30 - i * 1.6, 13 - i * 0.7, 'rgba(168,174,160,.75)');
      ellipse(c, sx2 - 6, sy - 3, 15 - i, 6, 'rgba(205,212,196,.7)');
    }
    /* 竹林（左右缘） */
    [0, 1].forEach(function (side) {
      for (i = 0; i < 17; i++) {
        var bx = side ? W - 14 - rng() * 66 : 14 + rng() * 66;
        var by = rng() * H, bh2 = 120 + rng() * 190;
        drawBamboo(c, bx, by, bh2, rng);
      }
    });
    for (i = 0; i < 10; i++) drawBamboo(c, 90 + rng() * (W - 180), rng() < 0.5 ? 26 + rng() * 30 : H - 20 - rng() * 26, 90 + rng() * 110, rng);
    /* 散石 */
    for (i = 0; i < 16; i++) {
      x = 60 + rng() * (W - 120); y = 50 + rng() * (H - 100);
      if (dist(x, y, W / 2, H / 2) < 210) continue;
      drawRock(c, x, y, 10 + rng() * 20, rng);
    }
    /* 溪流一角 */
    c.save(); c.globalAlpha = 0.85;
    var wg = c.createLinearGradient(0, H - 120, 260, H);
    wg.addColorStop(0, 'rgba(120,200,225,0)'); wg.addColorStop(1, 'rgba(96,182,218,.9)');
    c.fillStyle = wg;
    c.beginPath(); c.moveTo(0, H - 96);
    c.quadraticCurveTo(150, H - 60, 300, H); c.lineTo(0, H); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2;
    for (i = 0; i < 7; i++) {
      c.beginPath();
      c.moveTo(16 + rng() * 90, H - 66 + rng() * 52);
      c.quadraticCurveTo(60 + rng() * 90, H - 58 + rng() * 52, 120 + rng() * 110, H - 30 + rng() * 26);
      c.stroke();
    }
    c.restore();
    /* 藤蔓边界 */
    c.strokeStyle = 'rgba(46,84,44,.9)'; c.lineWidth = 15; c.strokeRect(8, 8, W - 16, H - 16);
    for (i = 0; i < 120; i++) {
      var t3 = rng(), ex, ey;
      if (t3 < 0.32) { ex = rng() * W; ey = rng() < 0.5 ? 8 : H - 8; }
      else { ex = rng() < 0.5 ? 8 : W - 8; ey = rng() * H; }
      ellipse(c, ex, ey, 9 + rng() * 9, 6 + rng() * 6,
        ['rgba(84,150,74,.95)', 'rgba(104,172,88,.95)', 'rgba(66,128,62,.95)'][(rng() * 3) | 0]);
    }
  }
  /* 暖色暗角（聚焦中央斗法区，两主题共用） */
  var vg2 = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.92);
  vg2.addColorStop(0, 'rgba(40,26,18,0)');
  vg2.addColorStop(1, theme === 'town' ? 'rgba(36,28,34,.34)' : 'rgba(22,40,26,.36)');
  c.fillStyle = vg2; c.fillRect(0, 0, W, H);
  return cv;
}
function drawLantern(c, x, y, r, rng) {
  var glow = c.createRadialGradient(x, y, 2, x, y, r * 3.1);
  glow.addColorStop(0, 'rgba(255,196,110,.55)'); glow.addColorStop(1, 'rgba(255,196,110,0)');
  c.fillStyle = glow; c.beginPath(); c.arc(x, y, r * 3.1, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(60,40,30,.8)'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(x, y - r - 7); c.lineTo(x, y - r); c.stroke();
  var lg = c.createRadialGradient(x - r * 0.35, y - r * 0.3, 2, x, y, r * 1.25);
  lg.addColorStop(0, '#ff9a6b'); lg.addColorStop(0.6, '#e2483d'); lg.addColorStop(1, '#b52e2a');
  ellipse(c, x, y, r * 0.92, r, lg);
  c.strokeStyle = 'rgba(120,26,24,.55)'; c.lineWidth = 1.2;
  [-0.55, -0.27, 0, 0.27, 0.55].forEach(function (f) {
    c.beginPath(); c.ellipse(x, y, Math.abs(f) * r * 1.7 + 1.5, r, 0, 0, Math.PI * 2); c.stroke();
  });
  c.fillStyle = '#8a5a2b'; c.fillRect(x - r * 0.42, y - r - 3.4, r * 0.84, 4);
  c.fillRect(x - r * 0.42, y + r - 0.6, r * 0.84, 4);
  c.strokeStyle = '#e8c478'; c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(x, y + r + 3); c.lineTo(x + (rng() * 4 - 2), y + r + 13); c.stroke();
  c.fillStyle = '#ffe9b8'; c.font = 'bold ' + (r * 0.95 | 0) + 'px "Songti SC",serif';
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('福', x, y + 0.5);
}
function drawBamboo(c, x, y, h, rng) {
  var lean = rng() * 14 - 7, w = 6 + rng() * 4;
  c.strokeStyle = 'rgba(52,110,58,.95)'; c.lineWidth = w; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + lean * 0.4, y - h * 0.55, x + lean, y - h); c.stroke();
  c.strokeStyle = 'rgba(150,205,130,.8)'; c.lineWidth = w * 0.34;
  c.beginPath(); c.moveTo(x - w * 0.22, y); c.quadraticCurveTo(x + lean * 0.4 - w * 0.22, y - h * 0.55, x + lean - w * 0.22, y - h); c.stroke();
  c.strokeStyle = 'rgba(40,88,46,.9)'; c.lineWidth = 2;
  for (var s = 0.18; s < 1; s += 0.2) {
    var sx = x + lean * s * s, sy = y - h * s;
    c.beginPath(); c.moveTo(sx - w / 2, sy); c.lineTo(sx + w / 2, sy); c.stroke();
  }
  for (var i = 0; i < 7; i++) {                               // 竹叶
    var ly = y - h * (0.55 + rng() * 0.45), lx = x + lean * (1 - (y - ly) / h * 0.4);
    var dir = rng() < 0.5 ? -1 : 1, len = 26 + rng() * 30;
    c.fillStyle = ['rgba(86,160,80,.92)', 'rgba(110,184,96,.92)', 'rgba(70,140,70,.92)'][(rng() * 3) | 0];
    c.save(); c.translate(lx, ly); c.rotate(dir * (0.5 + rng() * 0.5));
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.55, -5, len, 2);
    c.quadraticCurveTo(len * 0.55, 6, 0, 2); c.closePath(); c.fill(); c.restore();
  }
}
function drawRock(c, x, y, r, rng) {
  ellipse(c, x, y + r * 0.55, r * 1.05, r * 0.34, 'rgba(30,50,30,.3)');
  c.beginPath();
  var n = 7;
  for (var i = 0; i < n; i++) {
    var a = i / n * Math.PI * 2, d = r * (0.72 + rng() * 0.4);
    var px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.78;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
  var rg = c.createLinearGradient(x, y - r, x, y + r);
  rg.addColorStop(0, '#a9b2ac'); rg.addColorStop(0.55, '#828d88'); rg.addColorStop(1, '#626e6a');
  c.fillStyle = rg; c.fill();
  c.strokeStyle = 'rgba(52,64,60,.6)'; c.lineWidth = 1.6; c.stroke();
  ellipse(c, x - r * 0.3, y - r * 0.34, r * 0.4, r * 0.22, 'rgba(255,255,255,.28)');
  ellipse(c, x + r * 0.34, y + r * 0.3, r * 0.34, r * 0.18, 'rgba(96,150,84,.55)');  // 青苔
}

/* —— 角色绘制（俯视 2.5D：影 + 身体 + 头，朝向翻转） —— */
function shadow(c, x, y, rx) { ellipse(c, x, y, rx, rx * 0.36, 'rgba(20,30,26,.32)'); }

function drawHero(c, st) {
  var look = LOOKS[st.appearance] || LOOKS.heroF2, female = look.female;
  var x = st.x, y = st.y, f = st.face;
  c.save(); c.translate(x, y + 12); c.scale(1.3, 1.3); c.translate(-x, -(y + 12)); // 主角放大易读
  var bob = st.moving > 0.05 ? Math.abs(Math.sin(st.walkPhase)) * 3.4 : Math.sin(st.t * 2.2) * 1.1;
  var sway = Math.sin(st.walkPhase) * (st.moving > 0.05 ? 3.2 : 0.9);
  /* 脚下灵光环（主角识别圈，随造型色） */
  shadow(c, x, y + 19, 20);
  c.strokeStyle = female ? 'rgba(255,209,102,' + (0.5 + Math.sin(st.t * 5) * 0.18) + ')'
                         : 'rgba(140,220,200,' + (0.45 + Math.sin(st.t * 5) * 0.15) + ')';
  c.lineWidth = 2.2; c.setLineDash([7, 6]); c.lineDashOffset = -st.t * 22;
  c.beginPath(); c.ellipse(x, y + 18, 23, 8.4, 0, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  if (st.iframes > 0 && ((st.t * 18) | 0) % 2 === 0) c.globalAlpha = 0.45;
  var hy = y - 25 - bob;                                     // 头心
  /* 长发披肩（女性）：脑后垂至腰下，随步伐/朝向飘摆，先画在袍后 */
  if (female) {
    var hairSway = sway * 1.5 - f * 2.4 + Math.sin(st.t * 3.1) * 1.4;
    var hg = c.createLinearGradient(x, hy - 12, x, y + 16);
    hg.addColorStop(0, look.hair); hg.addColorStop(1, st.appearance === 'heroF2' ? '#c9bcd8' : '#4a2c28');
    c.fillStyle = hg;
    c.beginPath();
    c.moveTo(x - 11.5, hy - 4);
    c.quadraticCurveTo(x - 14.5, hy + 16, x - 10 + hairSway, y + 15);
    c.quadraticCurveTo(x - 4 + hairSway, y + 9, x + hairSway * 0.6, y + 17);
    c.quadraticCurveTo(x + 5 + hairSway, y + 9, x + 10 + hairSway, y + 15);
    c.quadraticCurveTo(x + 14.5, hy + 16, x + 11.5, hy - 4);
    c.quadraticCurveTo(x, hy - 15, x - 11.5, hy - 4);
    c.closePath(); c.fill();
    /* 发带飘带（腰后两条，随移动拖尾） */
    c.strokeStyle = look.ribbon; c.lineWidth = 3.6; c.lineCap = 'round';
    [-1, 1].forEach(function (sd) {
      var tx = x + sd * 6 - f * (st.moving > 0.05 ? 13 : 6) + Math.sin(st.t * 6 + sd) * 3;
      var ty = y + 14 + Math.cos(st.t * 5.2 + sd * 2) * 3;
      c.beginPath(); c.moveTo(x + sd * 4, y + 2 - bob);
      c.quadraticCurveTo(x + sd * 11 - f * 6, y + 9, tx, ty); c.stroke();
    });
  }
  /* 裙摆/袍身：女性双层宽裙（外裙+内衬金边），男性直袍 */
  var robe = c.createLinearGradient(x, y - 17, x, y + 21);
  robe.addColorStop(0, look.robeA); robe.addColorStop(1, look.robeB);
  var hemW = female ? 17.5 : 13.5;
  c.fillStyle = robe;
  c.beginPath();
  c.moveTo(x - hemW, y + 19 + sway * 0.45);
  c.quadraticCurveTo(x - hemW - 1.5, y - 4, x - (female ? 8.5 : 8), y - 15 - bob);
  c.lineTo(x + (female ? 8.5 : 8), y - 15 - bob);
  c.quadraticCurveTo(x + hemW + 1.5, y - 4, x + hemW, y + 19 - sway * 0.45);
  c.quadraticCurveTo(x + hemW * 0.45, y + 24.5, x, y + 21.5);
  c.quadraticCurveTo(x - hemW * 0.45, y + 24.5, x - hemW, y + 19 + sway * 0.45);
  c.closePath(); c.fill();
  if (female) {                                              // 内衬裙 + 裙边纹
    c.fillStyle = st.appearance === 'heroF2' ? '#f2eafc' : '#f6d9c9';
    c.beginPath();
    c.moveTo(x - 9.5, y + 20.5 + sway * 0.3);
    c.quadraticCurveTo(x, y + 13 - bob * 0.4, x + 9.5, y + 20.5 - sway * 0.3);
    c.quadraticCurveTo(x, y + 24, x - 9.5, y + 20.5 + sway * 0.3);
    c.closePath(); c.fill();
    c.strokeStyle = look.trim; c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(x - hemW + 1, y + 17.6 + sway * 0.45);
    c.quadraticCurveTo(x, y + 22.6, x + hemW - 1, y + 17.6 - sway * 0.45); c.stroke();
    /* 绣鞋尖（裙下探出，随步伐交替） */
    var stepF = st.moving > 0.05 ? Math.sin(st.walkPhase) * 4.4 : 0;
    ellipse(c, x - 6.5 + stepF * 0.5, y + 22.6, 4.4, 2.6, st.appearance === 'heroF2' ? '#8a76c4' : '#8c2e2e');
    ellipse(c, x + 6.5 - stepF * 0.5, y + 22.6, 4.4, 2.6, st.appearance === 'heroF2' ? '#8a76c4' : '#8c2e2e');
  }
  /* 交领 + 盘扣 */
  c.strokeStyle = look.trim; c.lineWidth = 2.1; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x - 7, y - 14.5 - bob); c.lineTo(x, y - 3.5 - bob); c.lineTo(x + 7, y - 14.5 - bob); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(x - 5.4, y - 14.5 - bob); c.lineTo(x, y - 6 - bob); c.lineTo(x + 5.4, y - 14.5 - bob); c.stroke();
  ellipse(c, x, y - 4.6 - bob, 2, 2, '#ffd166');
  /* 腰封 + 蝴蝶结（女性）/ 玉带（男性） */
  c.fillStyle = look.sash; c.fillRect(x - (female ? 10.5 : 10), y + 2.4 - bob, female ? 21 : 20, 4.6);
  c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(x - (female ? 10.5 : 10), y + 2.4 - bob, female ? 21 : 20, 1.4);
  if (female) {
    ellipse(c, x - f * 8.6, y + 4.6 - bob, 4.6, 3.2, look.ribbon);
    ellipse(c, x - f * 8.6, y + 4.6 - bob, 2, 1.6, look.sash);
    ellipse(c, x, y + 4.7 - bob, 2.6, 2.6, '#ffd166');       // 腰坠
    if (st.appearance === 'heroF2') {                        // 月兔：胸前弯月坠
      c.fillStyle = '#ffd166';
      c.beginPath(); c.arc(x, y - 0.5 - bob, 3.6, Math.PI * 0.35, Math.PI * 1.65); c.fill();
      c.fillStyle = look.robeA;
      c.beginPath(); c.arc(x + 1.7, y - 1.3 - bob, 3, 0, Math.PI * 2); c.fill();
    }
  } else { c.fillStyle = '#8c3b34'; c.fillRect(x - 3, y + 2.4 - bob, 6, 4.6); }
  /* 袖：指挥袖指向瞄准（广袖垂摆），另一袖垂身侧 */
  var hx = x + Math.cos(st.aim) * 20, hy2 = y - 6 - bob + Math.sin(st.aim) * 13.5;
  c.strokeStyle = look.robeB; c.lineCap = 'round';
  c.lineWidth = female ? 9.5 : 8;
  c.beginPath(); c.moveTo(x - f * 7.5, y - 9 - bob);
  c.quadraticCurveTo(x - f * 13, y + 1 - bob, x - f * 11.5, y + 8.5 - bob + sway * 0.4); c.stroke();
  ellipse(c, x - f * 11.5, y + 9.5 - bob + sway * 0.4, 3.8, 3.8, '#f6d2ac');
  c.strokeStyle = look.robeA;
  c.beginPath(); c.moveTo(x + f * 6, y - 9 - bob);
  c.quadraticCurveTo(x + Math.cos(st.aim) * 12, y - 4 - bob + Math.sin(st.aim) * 8 + 3.4, hx, hy2); c.stroke();
  if (female) {                                              // 袖口金边
    c.strokeStyle = look.trim; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(hx - Math.cos(st.aim) * 3.4, hy2 - Math.sin(st.aim) * 3.4 + 3);
    c.lineTo(hx - Math.cos(st.aim) * 3.4, hy2 - Math.sin(st.aim) * 3.4 - 3); c.stroke();
  }
  ellipse(c, hx, hy2, 4.3, 4.3, '#f6d2ac');
  /* 头 */
  ellipse(c, x, hy, female ? 10 : 10.5, female ? 10.6 : 11, '#fbe0c8');
  if (female) {
    /* 额发刘海 + 两侧垂发 */
    c.fillStyle = look.hair;
    c.beginPath(); c.ellipse(x, hy - 5.6, 10.2, 6.8, 0, Math.PI, Math.PI * 2); c.fill();
    c.beginPath();
    c.moveTo(x - 10.2, hy - 5); c.quadraticCurveTo(x - 5, hy - 9.6, x, hy - 5.4);
    c.quadraticCurveTo(x + 5, hy - 9.6, x + 10.2, hy - 5);
    c.quadraticCurveTo(x + 5, hy - 2.6, x, hy - 5.2);
    c.quadraticCurveTo(x - 5, hy - 2.6, x - 10.2, hy - 5);
    c.closePath(); c.fill();
    [-1, 1].forEach(function (sd) {
      c.beginPath();
      c.moveTo(x + sd * 9.6, hy - 5);
      c.quadraticCurveTo(x + sd * 11.6, hy + 7, x + sd * 9.4 + sway * 0.5, hy + 15.5);
      c.quadraticCurveTo(x + sd * 7.2, hy + 7, x + sd * 7.6, hy - 3.4);
      c.closePath(); c.fill();
    });
    if (st.appearance === 'heroF2') {
      /* 月兔长耳（白耳粉心，随步伐轻晃） */
      [-1, 1].forEach(function (sd) {
        var earSway = Math.sin(st.t * 4.4 + sd * 1.6) * 2 + sway * 0.7;
        c.save(); c.translate(x + sd * 5.4, hy - 9.4); c.rotate(sd * 0.24 + earSway * 0.02);
        ellipse(c, earSway * 0.4, -11.5, 4.3, 13.5, '#fdf6ec');
        ellipse(c, earSway * 0.4, -11, 2.1, 9.6, '#f2a8c0');
        c.restore();
      });
      ellipse(c, x, hy - 10.6, 3.4, 3, '#f2a8c0');           // 发间花
      ellipse(c, x, hy - 10.6, 1.5, 1.4, '#ffd166');
    } else {
      /* 红衣：高髻 + 金簪红珠 + 步摇 */
      ellipse(c, x, hy - 12.6, 5, 4.6, look.hair);
      c.strokeStyle = '#e8b64c'; c.lineWidth = 2.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 8.6, hy - 14.4); c.lineTo(x + 9.4, hy - 11.4); c.stroke();
      ellipse(c, x + 10.4, hy - 11.1, 2.5, 2.5, '#d9382a');
      var shake2 = Math.sin(st.t * 6.2) * 1.8;
      c.strokeStyle = '#e8b64c'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(x + 9.4, hy - 11.4);
      c.quadraticCurveTo(x + 11.4 + shake2, hy - 6, x + 10.6 + shake2, hy - 1.6); c.stroke();
      ellipse(c, x + 10.6 + shake2, hy - 0.6, 1.9, 2.4, '#f6a8c0');
      ellipse(c, x - 6.8, hy - 9.8, 2.7, 2.7, '#d9382a');    // 鬓花
      ellipse(c, x - 6.8, hy - 9.8, 1.2, 1.2, '#ffd166');
    }
  } else {
    c.fillStyle = look.hair;
    c.beginPath(); c.ellipse(x, hy - 5, 10.5, 7.6, 0, Math.PI, Math.PI * 2); c.fill();
    ellipse(c, x, hy - 13, 4.6, 4.6, look.hair);
    c.strokeStyle = '#c8a24e'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x - 7, hy - 13); c.lineTo(x + 7, hy - 13); c.stroke();
  }
  /* 五官：女性大眼+睫毛+唇色，朝向瞄准侧 */
  var ex = x + f * 3.4;
  if (female) {
    [-3.4, 3.4].forEach(function (o) {
      ellipse(c, ex + o, hy + 0.6, 1.85, 2.7, '#33262a');
      ellipse(c, ex + o + 0.65, hy - 0.5, 0.75, 0.95, '#ffffff');
      c.strokeStyle = '#33262a'; c.lineWidth = 1.25; c.lineCap = 'round';
      c.beginPath(); c.moveTo(ex + o - 1.9, hy - 1.5);
      c.quadraticCurveTo(ex + o, hy - 2.9, ex + o + 2.1, hy - 1.7); c.stroke();
      c.beginPath(); c.moveTo(ex + o + (o < 0 ? -1.9 : 2.1), hy - 1.6);
      c.lineTo(ex + o + (o < 0 ? -3.1 : 3.3), hy - 2.6); c.stroke();   // 眼尾
    });
    c.strokeStyle = st.appearance === 'heroF2' ? '#9a86b8' : '#5a3a34'; c.lineWidth = 1.3;
    [-3.4, 3.4].forEach(function (o) {
      c.beginPath(); c.moveTo(ex + o - 2.3, hy - 4.6);
      c.quadraticCurveTo(ex + o, hy - 5.7, ex + o + 2.3, hy - 4.8); c.stroke();
    });
    ellipse(c, x - 6.6, hy + 4.2, 2.9, 1.9, 'rgba(244,140,150,.62)');
    ellipse(c, x + 6.6, hy + 4.2, 2.9, 1.9, 'rgba(244,140,150,.62)');
    ellipse(c, ex, hy + 5.6, 2, 1.25, st.appearance === 'heroF2' ? '#e87a9a' : '#c94f4f');
    if (st.appearance === 'heroF') ellipse(c, ex, hy - 3.4, 1.15, 1.7, '#d9382a');  // 眉心花钿
  } else {
    ellipse(c, ex - 3, hy + 1, 1.5, 2, '#33302c');
    ellipse(c, ex + 3, hy + 1, 1.5, 2, '#33302c');
    ellipse(c, x - 6.4, hy + 4.6, 2.6, 1.7, 'rgba(244,160,150,.5)');
    ellipse(c, x + 6.4, hy + 4.6, 2.6, 1.7, 'rgba(244,160,150,.5)');
  }
  c.globalAlpha = 1;
  c.restore();
}

/* HUD 主角小像（造型识别：红髻 / 兔耳 / 束发） */
function drawHeroPortrait(c, st, cx, cy, r) {
  var look = LOOKS[st.appearance] || LOOKS.heroF2;
  c.save();
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
  var bg = c.createLinearGradient(cx, cy - r, cx, cy + r);
  bg.addColorStop(0, st.appearance === 'heroF2' ? '#4a3f74' : st.appearance === 'heroF' ? '#6e2f2c' : '#2c4a52');
  bg.addColorStop(1, '#1c2a28');
  c.fillStyle = bg; c.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (look.female) {                                         // 披发
    c.fillStyle = look.hair;
    c.beginPath(); c.ellipse(cx, cy + r * 0.34, r * 0.62, r * 0.78, 0, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = look.robeA;                                  // 肩袍
  c.beginPath(); c.ellipse(cx, cy + r * 1.02, r * 0.72, r * 0.55, 0, Math.PI, Math.PI * 2); c.fill();
  c.strokeStyle = look.trim; c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(cx - r * 0.3, cy + r * 0.52); c.lineTo(cx, cy + r * 0.86);
  c.lineTo(cx + r * 0.3, cy + r * 0.52); c.stroke();
  ellipse(c, cx, cy - r * 0.08, r * 0.44, r * 0.48, '#fbe0c8');
  c.fillStyle = look.hair;
  c.beginPath(); c.ellipse(cx, cy - r * 0.34, r * 0.46, r * 0.3, 0, Math.PI, Math.PI * 2); c.fill();
  if (st.appearance === 'heroF2') {
    [-1, 1].forEach(function (sd) {
      c.save(); c.translate(cx + sd * r * 0.24, cy - r * 0.42); c.rotate(sd * 0.22);
      ellipse(c, 0, -r * 0.42, r * 0.17, r * 0.52, '#fdf6ec');
      ellipse(c, 0, -r * 0.4, r * 0.085, r * 0.38, '#f2a8c0');
      c.restore();
    });
  } else if (st.appearance === 'heroF') {
    ellipse(c, cx, cy - r * 0.62, r * 0.24, r * 0.2, look.hair);
    c.strokeStyle = '#e8b64c'; c.lineWidth = 1.8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - r * 0.4, cy - r * 0.7); c.lineTo(cx + r * 0.44, cy - r * 0.56); c.stroke();
    ellipse(c, cx + r * 0.5, cy - r * 0.54, r * 0.11, r * 0.11, '#d9382a');
  } else {
    ellipse(c, cx, cy - r * 0.62, r * 0.2, r * 0.2, look.hair);
  }
  [-1, 1].forEach(function (sd) {
    ellipse(c, cx + sd * r * 0.17, cy - r * 0.04, r * 0.075, r * 0.12, '#33262a');
  });
  ellipse(c, cx - r * 0.3, cy + r * 0.14, r * 0.13, r * 0.08, 'rgba(244,140,150,.6)');
  ellipse(c, cx + r * 0.3, cy + r * 0.14, r * 0.13, r * 0.08, 'rgba(244,140,150,.6)');
  if (look.female) ellipse(c, cx, cy + r * 0.2, r * 0.09, r * 0.055,
    st.appearance === 'heroF2' ? '#e87a9a' : '#c94f4f');
  c.restore();
  c.strokeStyle = 'rgba(255,209,102,.9)'; c.lineWidth = 2;
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
}

function drawPet(c, st) {
  var rec = st.petRecoil > 0 ? st.petRecoil / 0.12 : 0;      // 喷火后坐（视觉）
  var x = st.petX - Math.cos(st.aim) * rec * 3.2;
  var y = st.petY - Math.sin(st.aim) * rec * 2.2;
  var hop = Math.abs(Math.sin(st.t * 6.4)) * (st.moving > 0.05 ? 4.6 : 1.8);
  var col = st.petColors, kind = st.petKind, f = st.face;
  shadow(c, x, y + 13, 17);
  var by = y - hop;
  /* 尾巴（狐大尾/犬卷尾/猫长尾） */
  c.lineCap = 'round';
  if (kind === 'fox') {
    var wag = Math.sin(st.t * 5) * 5;
    c.strokeStyle = col[0]; c.lineWidth = 13;
    c.beginPath(); c.moveTo(x - f * 12, by + 4);
    c.quadraticCurveTo(x - f * 30, by - 4 + wag, x - f * 33, by - 19 + wag); c.stroke();
    c.strokeStyle = col[1]; c.lineWidth = 10;
    c.beginPath(); c.moveTo(x - f * 31, by - 13 + wag);
    c.quadraticCurveTo(x - f * 33, by - 19 + wag, x - f * 32, by - 23 + wag); c.stroke();
  } else if (kind === 'dog') {
    c.strokeStyle = col[0]; c.lineWidth = 8;
    c.beginPath(); c.moveTo(x - f * 13, by + 2);
    c.quadraticCurveTo(x - f * 24, by - 8 + Math.sin(st.t * 9) * 4, x - f * 20, by - 16); c.stroke();
  } else {
    c.strokeStyle = col[2]; c.lineWidth = 6;
    c.beginPath(); c.moveTo(x - f * 13, by + 5);
    c.quadraticCurveTo(x - f * 28, by + 2, x - f * 27, by - 15 + Math.sin(st.t * 4) * 4); c.stroke();
  }
  /* 身体 + 四爪 */
  var bg2 = c.createRadialGradient(x - 5, by - 8, 4, x, by, 24);
  bg2.addColorStop(0, col[1]); bg2.addColorStop(0.55, col[0]); bg2.addColorStop(1, col[2]);
  ellipse(c, x, by, 18, 14.5, bg2);
  ellipse(c, x + f * 4, by + 6, 10, 7.5, col[1]);              // 肚皮
  var step = Math.sin(st.t * 13) * (st.moving > 0.05 ? 4 : 0);
  ellipse(c, x - 10 + step, by + 13, 5, 3.6, col[2]);
  ellipse(c, x + 10 - step, by + 13, 5, 3.6, col[2]);
  /* 头 */
  var hx = x + f * 13, hy = by - 11;
  if (kind === 'fox' || kind === 'cat') {                      // 尖耳
    [[-7, -1], [6, 1]].forEach(function (e2) {
      c.fillStyle = col[0];
      c.beginPath();
      c.moveTo(hx + e2[0] - 5, hy - 6); c.lineTo(hx + e2[0] + e2[1] * 2, hy - 21); c.lineTo(hx + e2[0] + 6, hy - 7);
      c.closePath(); c.fill();
      c.fillStyle = '#f6b8c4';
      c.beginPath();
      c.moveTo(hx + e2[0] - 2, hy - 8); c.lineTo(hx + e2[0] + e2[1] * 2, hy - 17); c.lineTo(hx + e2[0] + 3.4, hy - 8.4);
      c.closePath(); c.fill();
    });
  } else {                                                     // 犬垂耳
    ellipse(c, hx - 10, hy - 2, 5.4, 9.5, col[2]);
    ellipse(c, hx + 10, hy - 2, 5.4, 9.5, col[2]);
  }
  var hg = c.createRadialGradient(hx - 4, hy - 6, 3, hx, hy, 16);
  hg.addColorStop(0, col[1]); hg.addColorStop(1, col[0]);
  ellipse(c, hx, hy, 13.5, 12, hg);
  if (kind === 'cat') {                                        // 猫条纹
    c.strokeStyle = col[2]; c.lineWidth = 2.4;
    [-5, 0, 5].forEach(function (o) {
      c.beginPath(); c.moveTo(hx + o, hy - 11); c.lineTo(hx + o, hy - 6); c.stroke();
    });
  }
  if (kind === 'fox') ellipse(c, hx, hy - 7, 3.4, 4.6, '#e2483d');   // 额间灵纹
  ellipse(c, hx + f * 6, hy + 4.4, 7, 5.4, col[1]);            // 口鼻
  ellipse(c, hx + f * 11.4, hy + 2.6, 2.7, 2.2, '#4a3436');    // 鼻
  c.fillStyle = '#33302c';
  ellipse(c, hx - 4.6 + f * 2, hy - 2, 1.9, 2.6, '#33302c');
  ellipse(c, hx + 4.6 + f * 2, hy - 2, 1.9, 2.6, '#33302c');
  ellipse(c, hx - 4 + f * 2, hy - 3, 0.8, 0.8, '#ffffff');
  ellipse(c, hx + 5.2 + f * 2, hy - 3, 0.8, 0.8, '#ffffff');
  ellipse(c, hx - 8.6, hy + 3.4, 3, 2, 'rgba(244,160,150,.6)');
  ellipse(c, hx + 8.6, hy + 3.4, 3, 2, 'rgba(244,160,150,.6)');
  if (kind === 'cat') {                                        // 铃铛
    c.strokeStyle = '#c2483d'; c.lineWidth = 3.4;
    c.beginPath(); c.arc(hx, hy + 9, 8.6, 0.25, Math.PI - 0.25); c.stroke();
    ellipse(c, hx, hy + 17.4, 4, 4, '#e8c478');
    ellipse(c, hx - 1.3, hy + 15.8, 1.3, 1.3, '#fff3d6');
  }
  /* 喷火时口边火光 */
  if (!st.over && st.fireCd > FIRE_INTERVAL - 0.07) {
    var mx2 = st.petX + Math.cos(st.aim) * 20, my2 = st.petY - 8 + Math.sin(st.aim) * 14;
    var fg = c.createRadialGradient(mx2, my2, 1, mx2, my2, 17);
    fg.addColorStop(0, 'rgba(255,240,190,.95)'); fg.addColorStop(0.5, 'rgba(255,160,70,.65)');
    fg.addColorStop(1, 'rgba(255,110,50,0)');
    c.fillStyle = fg; c.beginPath(); c.arc(mx2, my2, 17, 0, Math.PI * 2); c.fill();
  }
}

function drawEnemy(c, st, e) {
  var type = st.enemyType, f = e.face || 1;
  var bornK = clamp((st.t - e.born) / 0.35, 0, 1);
  var hop = type === 'sprout' ? Math.abs(Math.sin(st.t * 4.4 + e.wobble)) * 9
    : Math.abs(Math.sin(st.t * 7 + e.wobble)) * 3;
  var x = e.x + (e.kbX || 0), y = e.y - hop * bornK + (e.kbY || 0), r = e.r;
  shadow(c, e.x, e.y + r * 0.72, r * 0.95 * bornK);
  if (e.boss && bornK > 0.4) {                               // 首领呼吸光环
    var auraR = r * (1.5 + Math.sin(st.t * 3.6) * 0.1);
    var ag = c.createRadialGradient(x, y, r * 0.4, x, y, auraR);
    ag.addColorStop(0, 'rgba(255,170,70,.34)');
    ag.addColorStop(0.65, 'rgba(255,120,55,.16)');
    ag.addColorStop(1, 'rgba(255,110,50,0)');
    c.fillStyle = ag; c.beginPath(); c.arc(x, y, auraR, 0, Math.PI * 2); c.fill();
  }
  c.save();
  var squash = e.hitT > 0 ? e.hitT / 0.18 : 0;               // 击中挤压回弹
  c.translate(x, y);
  c.scale(bornK * (1 + squash * 0.13), bornK * (1 - squash * 0.1));
  c.translate(-x, -y);
  var flash = e.flash > 0;
  function body(colorA, colorB) {
    var g = c.createRadialGradient(x - r * 0.3, y - r * 0.45, r * 0.2, x, y, r * 1.25);
    g.addColorStop(0, flash ? '#ffffff' : colorA); g.addColorStop(1, flash ? '#ffd9c9' : colorB);
    ellipse(c, x, y, r, r * 0.86, g);
  }
  if (type === 'tiger') {
    c.strokeStyle = flash ? '#fff' : '#d97c2e'; c.lineWidth = r * 0.34; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - f * r * 0.85, y + r * 0.25);
    c.quadraticCurveTo(x - f * r * 1.55, y - r * 0.2, x - f * r * 1.4, y - r * 0.95 + Math.sin(st.t * 6 + e.wobble) * 3); c.stroke();
    body('#f2a54a', '#d97c2e');
    ellipse(c, x + f * r * 0.18, y + r * 0.42, r * 0.58, r * 0.42, flash ? '#fff' : '#fff1dc');
    c.strokeStyle = flash ? '#fff' : '#4a3226'; c.lineWidth = r * 0.15;   // 虎纹
    [-0.55, -0.2, 0.16].forEach(function (o) {
      c.beginPath(); c.moveTo(x + o * r, y - r * 0.8);
      c.quadraticCurveTo(x + o * r - f * 3, y - r * 0.3, x + o * r, y + r * 0.12); c.stroke();
    });
    var hx = x + f * r * 0.72, hy = y - r * 0.62;
    [[-0.42], [0.42]].forEach(function (o) {                  // 圆耳
      ellipse(c, hx + o[0] * r, hy - r * 0.52, r * 0.24, r * 0.24, flash ? '#fff' : '#d97c2e');
      ellipse(c, hx + o[0] * r, hy - r * 0.52, r * 0.12, r * 0.12, '#f6b8c4');
    });
    var hg = c.createRadialGradient(hx - 4, hy - 6, 3, hx, hy, r * 0.85);
    hg.addColorStop(0, flash ? '#ffffff' : '#f7bc6d'); hg.addColorStop(1, flash ? '#ffd9c9' : '#e08a36');
    ellipse(c, hx, hy, r * 0.66, r * 0.6, hg);
    c.strokeStyle = '#4a3226'; c.lineWidth = r * 0.11;         // 额「王」
    c.beginPath();
    c.moveTo(hx - r * 0.24, hy - r * 0.42); c.lineTo(hx + r * 0.24, hy - r * 0.42);
    c.moveTo(hx, hy - r * 0.42); c.lineTo(hx, hy - r * 0.14);
    c.moveTo(hx - r * 0.2, hy - r * 0.14); c.lineTo(hx + r * 0.2, hy - r * 0.14); c.stroke();
    ellipse(c, hx + f * r * 0.3, hy + r * 0.3, r * 0.36, r * 0.27, '#fff6e8');
    ellipse(c, hx + f * r * 0.52, hy + r * 0.18, r * 0.13, r * 0.1, '#8c4a44');
    c.fillStyle = '#ffffff';                                   // 獠牙
    [0.14, 0.44].forEach(function (o) {
      c.beginPath();
      c.moveTo(hx + f * o * r, hy + r * 0.44); c.lineTo(hx + f * (o + 0.09) * r, hy + r * 0.66);
      c.lineTo(hx + f * (o + 0.17) * r, hy + r * 0.44); c.closePath(); c.fill();
    });
    angryEyes(c, hx, hy - r * 0.08, r * 0.3, f);
  } else if (type === 'hound') {
    c.strokeStyle = flash ? '#fff' : '#6b5a4a'; c.lineWidth = r * 0.3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - f * r * 0.85, y);
    c.quadraticCurveTo(x - f * r * 1.4, y - r * 0.7, x - f * r * 1.15, y - r * 1.05); c.stroke();
    body('#9a8468', '#6f5c48');
    ellipse(c, x + f * r * 0.15, y + r * 0.44, r * 0.56, r * 0.4, flash ? '#fff' : '#e8dcc4');
    var hx2 = x + f * r * 0.74, hy2 = y - r * 0.58;
    ellipse(c, hx2 - r * 0.5, hy2 - r * 0.06, r * 0.26, r * 0.52, flash ? '#fff' : '#54453a');  // 垂耳
    ellipse(c, hx2 + r * 0.5, hy2 - r * 0.06, r * 0.26, r * 0.52, flash ? '#fff' : '#54453a');
    var hg2 = c.createRadialGradient(hx2 - 4, hy2 - 6, 3, hx2, hy2, r * 0.85);
    hg2.addColorStop(0, flash ? '#ffffff' : '#b09a76'); hg2.addColorStop(1, flash ? '#ffd9c9' : '#7d6a52');
    ellipse(c, hx2, hy2, r * 0.64, r * 0.58, hg2);
    ellipse(c, hx2 + f * r * 0.34, hy2 + r * 0.3, r * 0.38, r * 0.28, '#f0e4cc');
    ellipse(c, hx2 + f * r * 0.6, hy2 + r * 0.2, r * 0.15, r * 0.12, '#3a2e2a');
    c.fillStyle = '#ffffff';
    [0.18, 0.46].forEach(function (o) {
      c.beginPath();
      c.moveTo(hx2 + f * o * r, hy2 + r * 0.46); c.lineTo(hx2 + f * (o + 0.08) * r, hy2 + r * 0.66);
      c.lineTo(hx2 + f * (o + 0.16) * r, hy2 + r * 0.46); c.closePath(); c.fill();
    });
    c.strokeStyle = '#b52e2a'; c.lineWidth = r * 0.18;         // 镇灵项圈
    c.beginPath(); c.arc(hx2 - f * r * 0.28, hy2 + r * 0.52, r * 0.44, 0.3, Math.PI - 0.3); c.stroke();
    ellipse(c, hx2 - f * r * 0.28, hy2 + r * 0.98, r * 0.17, r * 0.17, '#e8c478');
    angryEyes(c, hx2, hy2 - r * 0.1, r * 0.3, f);
  } else if (type === 'sprout') {
    body('#8fce6a', '#5da244');
    ellipse(c, x, y + r * 0.4, r * 0.55, r * 0.4, flash ? '#fff' : '#e6f4c8');
    c.strokeStyle = flash ? '#fff' : '#4c8a3c'; c.lineWidth = r * 0.16; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y - r * 0.78);
    c.quadraticCurveTo(x + Math.sin(st.t * 5 + e.wobble) * 4, y - r * 1.15, x + Math.sin(st.t * 5 + e.wobble) * 6, y - r * 1.3); c.stroke();
    [[-1], [1]].forEach(function (s2) {                        // 头顶双叶
      c.save();
      c.translate(x + Math.sin(st.t * 5 + e.wobble) * 6, y - r * 1.3);
      c.rotate(s2[0] * (0.75 + Math.sin(st.t * 5 + e.wobble) * 0.14));
      var lg2 = c.createLinearGradient(0, 0, r * 1.05, 0);
      lg2.addColorStop(0, flash ? '#ffffff' : '#6db856'); lg2.addColorStop(1, flash ? '#eaffea' : '#a4dc82');
      c.fillStyle = lg2;
      c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(r * 0.55, -r * 0.42, r * 1.1, 0);
      c.quadraticCurveTo(r * 0.55, r * 0.3, 0, 0); c.closePath(); c.fill();
      c.restore();
    });
    ellipse(c, x - r * 0.52, y + r * 0.1, r * 0.2, r * 0.14, 'rgba(244,160,150,.65)');
    ellipse(c, x + r * 0.52, y + r * 0.1, r * 0.2, r * 0.14, 'rgba(244,160,150,.65)');
    angryEyes(c, x, y - r * 0.18, r * 0.34, f);
    c.strokeStyle = '#3c6a30'; c.lineWidth = 2.2;              // 撅嘴
    c.beginPath(); c.arc(x + f * 2, y + r * 0.3, r * 0.16, Math.PI * 1.12, Math.PI * 1.88); c.stroke();
  } else {                                                     // stone 石灵
    var rngS = mulberry32((e.wobble * 10000) | 0);
    c.beginPath();
    for (var i = 0; i < 9; i++) {
      var a = i / 9 * Math.PI * 2, d = r * (0.86 + rngS() * 0.3);
      var px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.88;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.closePath();
    var sg = c.createLinearGradient(x, y - r, x, y + r);
    sg.addColorStop(0, flash ? '#ffffff' : '#aeb8b2'); sg.addColorStop(1, flash ? '#ffe2d4' : '#6d7a74');
    c.fillStyle = sg; c.fill();
    c.strokeStyle = 'rgba(52,64,60,.65)'; c.lineWidth = 2; c.stroke();
    ellipse(c, x - r * 0.34, y - r * 0.5, r * 0.34, r * 0.2, 'rgba(255,255,255,.3)');
    ellipse(c, x + r * 0.42, y + r * 0.42, r * 0.36, r * 0.2, 'rgba(96,150,84,.6)');  // 青苔
    ellipse(c, x - r * 0.55, y + r * 0.3, r * 0.24, r * 0.15, 'rgba(96,150,84,.5)');
    c.strokeStyle = 'rgba(70,84,78,.8)'; c.lineWidth = 2;      // 裂纹
    c.beginPath(); c.moveTo(x - r * 0.1, y - r * 0.85);
    c.lineTo(x + r * 0.08, y - r * 0.4); c.lineTo(x - r * 0.14, y - r * 0.05); c.stroke();
    /* 石拳 */
    var punch = Math.sin(st.t * 3.4 + e.wobble) * r * 0.14;
    ellipse(c, x - r * 1.02, y + r * 0.34 + punch, r * 0.4, r * 0.36, flash ? '#fff' : '#87938c');
    ellipse(c, x + r * 1.02, y + r * 0.34 - punch, r * 0.4, r * 0.36, flash ? '#fff' : '#87938c');
    /* 发光眼 */
    var eg = c.createRadialGradient(x, y - r * 0.18, 2, x, y - r * 0.18, r * 0.62);
    eg.addColorStop(0, 'rgba(255,190,90,.5)'); eg.addColorStop(1, 'rgba(255,190,90,0)');
    c.fillStyle = eg; c.beginPath(); c.arc(x, y - r * 0.18, r * 0.62, 0, Math.PI * 2); c.fill();
    ellipse(c, x - r * 0.3, y - r * 0.18, r * 0.13, r * 0.17, '#ffb84c');
    ellipse(c, x + r * 0.3, y - r * 0.18, r * 0.13, r * 0.17, '#ffb84c');
    c.strokeStyle = '#4c5a54'; c.lineWidth = r * 0.13;         // 怒眉
    c.beginPath();
    c.moveTo(x - r * 0.48, y - r * 0.48); c.lineTo(x - r * 0.14, y - r * 0.34);
    c.moveTo(x + r * 0.48, y - r * 0.48); c.lineTo(x + r * 0.14, y - r * 0.34); c.stroke();
    c.fillStyle = '#46524c';                                   // 石口
    rr(c, x - r * 0.3, y + r * 0.28, r * 0.6, r * 0.2, 4); c.fill();
    c.fillStyle = '#e8e2d2';
    [ -0.2, 0.02 ].forEach(function (o) { c.fillRect(x + o * r, y + r * 0.28, r * 0.14, r * 0.13); });
  }
  if (e.boss) {                                                // 首领金冠
    var cy = y - r * 1.34, cw2 = r * 0.92;
    c.fillStyle = flash ? '#ffffff' : '#e8b64c';
    c.strokeStyle = 'rgba(146,96,20,.85)'; c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(x - cw2 / 2, cy + r * 0.3);
    c.lineTo(x - cw2 / 2, cy - r * 0.08); c.lineTo(x - cw2 / 4, cy + r * 0.12);
    c.lineTo(x, cy - r * 0.34); c.lineTo(x + cw2 / 4, cy + r * 0.12);
    c.lineTo(x + cw2 / 2, cy - r * 0.08); c.lineTo(x + cw2 / 2, cy + r * 0.3);
    c.closePath(); c.fill(); c.stroke();
    ellipse(c, x, cy + r * 0.13, r * 0.11, r * 0.11, '#e2483d');
    ellipse(c, x - cw2 * 0.3, cy + r * 0.16, r * 0.07, r * 0.07, '#7ac8e8');
    ellipse(c, x + cw2 * 0.3, cy + r * 0.16, r * 0.07, r * 0.07, '#7ac8e8');
  }
  if (e.boss) {                                                // 首领脚下金环
    c.strokeStyle = 'rgba(255,209,102,' + (0.55 + Math.sin(st.t * 4) * 0.3) + ')';
    c.lineWidth = 3; c.setLineDash([9, 7]); c.lineDashOffset = -st.t * 26;
    c.beginPath(); c.ellipse(x, e.y + r * 0.72, r * 1.22, r * 0.44, 0, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
  }
  c.restore();
  /* 血条 */
  if (e.hp < e.maxHp) {
    var bw = Math.max(38, r * 1.7), bx = x - bw / 2,
      by2 = y - r - (type === 'sprout' ? 30 : 20) - (e.boss ? 16 : 0);
    c.fillStyle = 'rgba(24,32,28,.72)'; rr(c, bx - 1.5, by2 - 1.5, bw + 3, 8, 4); c.fill();
    c.fillStyle = e.boss ? '#ffb84c' : '#e86a5a';
    rr(c, bx, by2, bw * clamp(e.hp / e.maxHp, 0, 1), 5, 2.5); c.fill();
  }
}
function angryEyes(c, x, y, spread, f) {
  c.fillStyle = '#33302c';
  ellipse(c, x - spread + f * 2, y, 2.6, 3.6, '#33302c');
  ellipse(c, x + spread + f * 2, y, 2.6, 3.6, '#33302c');
  ellipse(c, x - spread + f * 2 + 0.9, y - 1.2, 0.95, 0.95, '#ffffff');
  ellipse(c, x + spread + f * 2 + 0.9, y - 1.2, 0.95, 0.95, '#ffffff');
  c.strokeStyle = '#4a3226'; c.lineWidth = 2.6; c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - spread - 5, y - 7); c.lineTo(x - spread + 4, y - 3.4);
  c.moveTo(x + spread + 5, y - 7); c.lineTo(x + spread - 4, y - 3.4);
  c.stroke();
}

function drawObstacle(c, st, ob, t) {
  if (st.theme === 'town') {                                   // 石灯笼
    shadow(c, ob.x, ob.y + 16, 24);
    c.fillStyle = '#7d8a90'; rr(c, ob.x - 13, ob.y + 8, 26, 10, 3); c.fill();
    c.fillStyle = '#93a2a8'; rr(c, ob.x - 5.5, ob.y - 16, 11, 26, 3); c.fill();
    var glow = c.createRadialGradient(ob.x, ob.y - 26, 2, ob.x, ob.y - 26, 44);
    glow.addColorStop(0, 'rgba(255,205,120,' + (0.5 + Math.sin(t * 3.2 + ob.x) * 0.12) + ')');
    glow.addColorStop(1, 'rgba(255,205,120,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(ob.x, ob.y - 26, 44, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#5d6a70'; rr(c, ob.x - 13, ob.y - 38, 26, 24, 4); c.fill();
    c.fillStyle = '#ffd98f'; rr(c, ob.x - 8.5, ob.y - 34, 17, 16, 3); c.fill();
    c.strokeStyle = 'rgba(93,106,112,.9)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(ob.x, ob.y - 34); c.lineTo(ob.x, ob.y - 18);
    c.moveTo(ob.x - 8.5, ob.y - 26); c.lineTo(ob.x + 8.5, ob.y - 26); c.stroke();
    c.fillStyle = '#46545c';                                     // 笠顶
    c.beginPath(); c.moveTo(ob.x - 19, ob.y - 38); c.lineTo(ob.x, ob.y - 54); c.lineTo(ob.x + 19, ob.y - 38);
    c.closePath(); c.fill();
    ellipse(c, ob.x, ob.y - 56, 4.4, 4.4, '#c8a24e');
  } else {                                                     // 岩石 + 竹丛
    drawRock(c, ob.x, ob.y, 27, mulberry32((ob.x * 7 + ob.y) | 0));
    drawBamboo(c, ob.x - 26, ob.y + 18, 104, mulberry32((ob.x + 3) | 0));
    drawBamboo(c, ob.x + 28, ob.y + 20, 86, mulberry32((ob.y + 5) | 0));
  }
}

function easeOutBack(k) {
  var u = clamp(k, 0, 1) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
}
function drawHud(c, st, autoFire, paused) {
  c.textBaseline = 'middle';
  /* 顶栏 */
  var grd = c.createLinearGradient(0, 0, 0, 58);
  grd.addColorStop(0, 'rgba(18,30,28,.88)'); grd.addColorStop(1, 'rgba(18,30,28,.62)');
  c.fillStyle = grd; c.fillRect(0, 0, W, 56);
  c.fillStyle = 'rgba(232,196,120,.75)'; c.fillRect(0, 56, W, 2);
  /* 主角小像（随存档造型）+ 灵宠血条 */
  drawHeroPortrait(c, st, 33, 28, 20.5);
  c.textAlign = 'left'; c.fillStyle = '#ffe9b8';
  c.font = 'bold 15.5px "Songti SC","PingFang SC",serif';
  c.fillText(st.petName + ' Lv.' + st.petLv + ' · ' + (LOOKS[st.appearance] || LOOKS.heroF2).label, 62, 17);
  c.fillStyle = 'rgba(255,255,255,.16)'; rr(c, 62, 30, 206, 15, 7.5); c.fill();
  var hpK = clamp(st.hp / st.maxHp, 0, 1);
  var hpG = c.createLinearGradient(62, 0, 268, 0);
  hpG.addColorStop(0, hpK > 0.3 ? '#7ed491' : '#e86a5a'); hpG.addColorStop(1, hpK > 0.3 ? '#a8e6a1' : '#ff9a7d');
  c.fillStyle = hpG;
  if (hpK > 0) { rr(c, 62, 30, Math.max(15, 206 * hpK), 15, 7.5); c.fill(); }
  c.fillStyle = '#fff8e8'; c.font = 'bold 12.5px system-ui,sans-serif'; c.textAlign = 'center';
  c.fillText(Math.ceil(st.hp) + ' / ' + st.maxHp, 165, 38);
  /* 对手 + 波次（居中） */
  c.fillStyle = '#ffd9c9'; c.font = 'bold 16px "Songti SC","PingFang SC",serif';
  c.fillText(st.enemyName + ' Lv.' + st.enemyLv, W / 2, 17);
  c.fillStyle = '#f2ead3'; c.font = '13.5px system-ui,sans-serif';
  c.fillText('第 ' + st.wave + ' / ' + st.plan.waves + ' 波 · 余敌 ' + remaining(st) + ' · 已击破 ' + st.kills, W / 2, 39);
  /* 绝技充能（右上） */
  var ready = st.aoeCharge >= AOE_CD;
  c.textAlign = 'right';
  c.fillStyle = ready ? '#ffd166' : '#cfd8c8';
  c.font = 'bold 15px "Songti SC","PingFang SC",serif';
  c.fillText(ready ? '绝技就绪！' : '绝技充能 ' + Math.ceil(AOE_CD - st.aoeCharge) + 's', W - 18, 17);
  c.fillStyle = 'rgba(255,255,255,.16)'; rr(c, W - 196, 30, 178, 15, 7.5); c.fill();
  var aoeG = c.createLinearGradient(W - 196, 0, W - 18, 0);
  aoeG.addColorStop(0, '#ff8a4c'); aoeG.addColorStop(1, '#ffd166');
  c.fillStyle = aoeG;
  rr(c, W - 196, 30, Math.max(15, 178 * clamp(st.aoeCharge / AOE_CD, 0, 1)), 15, 7.5); c.fill();
  if (ready) {
    c.strokeStyle = 'rgba(255,209,102,' + (0.55 + Math.sin(st.t * 7) * 0.4) + ')';
    c.lineWidth = 2.6; rr(c, W - 198, 28, 182, 19, 9.5); c.stroke();
    var shimX = W - 196 + ((st.t * 130) % 230) - 26;         // 就绪流光
    c.save(); rr(c, W - 196, 30, 178, 15, 7.5); c.clip();
    c.fillStyle = 'rgba(255,252,230,.75)';
    c.beginPath();
    c.moveTo(shimX, 45); c.lineTo(shimX + 13, 30); c.lineTo(shimX + 27, 30); c.lineTo(shimX + 14, 45);
    c.closePath(); c.fill(); c.restore();
  }
  /* 首领顶部大血条（末波大怪在场时） */
  var boss = null;
  for (var bi = 0; bi < st.enemies.length; bi++)
    if (st.enemies[bi].boss && !st.enemies[bi].dead) { boss = st.enemies[bi]; break; }
  if (boss && !st.over) {
    var bbw = 452, bbx = W / 2 - bbw / 2, bby = 66;
    c.fillStyle = 'rgba(24,20,18,.78)'; rr(c, bbx - 4, bby - 4, bbw + 8, 30, 10); c.fill();
    c.strokeStyle = 'rgba(255,209,102,.9)'; c.lineWidth = 1.8;
    rr(c, bbx - 4, bby - 4, bbw + 8, 30, 10); c.stroke();
    var bossK = clamp(boss.hp / boss.maxHp, 0, 1);
    c.fillStyle = 'rgba(255,255,255,.14)'; rr(c, bbx, bby + 9, bbw, 12, 6); c.fill();
    var bossG = c.createLinearGradient(bbx, 0, bbx + bbw, 0);
    bossG.addColorStop(0, '#c93b2e'); bossG.addColorStop(0.6, '#e86a3c'); bossG.addColorStop(1, '#ffb84c');
    c.fillStyle = bossG;
    if (bossK > 0) { rr(c, bbx, bby + 9, Math.max(12, bbw * bossK), 12, 6); c.fill(); }
    if (boss.flash > 0) {                                    // 掉血闪白
      c.fillStyle = 'rgba(255,255,255,' + clamp(boss.flash / 0.14, 0, 1) * 0.55 + ')';
      rr(c, bbx, bby + 9, Math.max(12, bbw * bossK), 12, 6); c.fill();
    }
    c.strokeStyle = 'rgba(24,20,18,.45)'; c.lineWidth = 1.4; // 分段刻度
    c.beginPath();
    for (var seg = 1; seg < 10; seg++) {
      c.moveTo(bbx + bbw * seg / 10, bby + 9); c.lineTo(bbx + bbw * seg / 10, bby + 21);
    }
    c.stroke();
    c.textAlign = 'left'; c.fillStyle = '#ffd166';
    c.font = 'bold 13.5px "Songti SC","PingFang SC",serif';
    c.fillText('♛ 首领 · ' + st.enemyName, bbx + 2, bby + 1);
    c.textAlign = 'right'; c.fillStyle = '#ffe9d6';
    c.font = 'bold 12px system-ui,sans-serif';
    c.fillText(Math.ceil(Math.max(0, boss.hp)) + ' / ' + boss.maxHp, bbx + bbw - 2, bby + 1);
  }
  /* 绝技就绪大提醒（Boss 血条在场时下移避让） */
  if (ready && !st.over) {
    var pulse = 1 + Math.sin(st.t * 7) * 0.045 + st.aoeReadyT * 0.1;
    c.save(); c.translate(W / 2, boss ? 138 : 96); c.scale(pulse, pulse);
    c.fillStyle = 'rgba(146,52,32,.92)'; rr(c, -168, -25, 336, 50, 25); c.fill();
    c.strokeStyle = '#ffd166'; c.lineWidth = 2.6; rr(c, -168, -25, 336, 50, 25); c.stroke();
    c.fillStyle = '#fff3d6'; c.textAlign = 'center';
    c.font = 'bold 24px "Songti SC","PingFang SC",serif';
    c.fillText(st.fx.icon + ' ' + st.fx.label + '绝技就绪 · 按 Space 释放', 0, 1);
    c.restore();
  }
  /* 底部操作提示 */
  c.fillStyle = 'rgba(18,30,28,.66)'; rr(c, W / 2 - 330, H - 38, 660, 29, 14.5); c.fill();
  c.fillStyle = '#e8e2cc'; c.textAlign = 'center'; c.font = '13px system-ui,sans-serif';
  c.fillText('WASD / 方向键走位 · 鼠标瞄准 · 灵宠' + (autoFire ? '自动' + st.fx.verb + '（F 关）' : '按住鼠标' + st.fx.verb + '（F 开自动）') +
    ' · Space 绝技 · Esc 撤离', W / 2, H - 23);
  /* 波次 / Boss 出场 / 胜负横幅：绶带底 + 金线 + 副标题，弹性入场 */
  if (st.bannerT > 0 && st.banner) {
    var age = Math.max(0, (st.bannerDur || 1.5) - st.bannerT);
    var a = clamp(age / 0.14, 0, 1);
    if (!st.over) a *= clamp(st.bannerT / 0.35, 0, 1);
    var kind = st.bannerKind;
    var isBoss = kind === 'boss' || kind === 'bossWave';
    c.save(); c.globalAlpha = a;
    c.translate(W / 2, H / 2 - 104);
    var sc = easeOutBack(age / 0.3) * (st.over ? 1.18 : isBoss ? 1.08 : 1);
    c.scale(sc, sc);
    c.font = 'bold 46px "Songti SC","PingFang SC",serif'; c.textAlign = 'center';
    var tw = c.measureText(st.banner).width;
    var rw = Math.max(360, tw + 150), rh = st.bannerSub ? 96 : 76;
    var ribbon = c.createLinearGradient(0, -rh / 2, 0, rh / 2);
    if (isBoss || kind === 'lose') {
      ribbon.addColorStop(0, 'rgba(96,26,24,.92)'); ribbon.addColorStop(0.5, 'rgba(128,34,30,.94)');
      ribbon.addColorStop(1, 'rgba(76,20,20,.92)');
    } else if (kind === 'win') {
      ribbon.addColorStop(0, 'rgba(110,78,18,.92)'); ribbon.addColorStop(0.5, 'rgba(150,104,24,.94)');
      ribbon.addColorStop(1, 'rgba(92,64,14,.92)');
    } else {
      ribbon.addColorStop(0, 'rgba(26,48,52,.9)'); ribbon.addColorStop(0.5, 'rgba(34,64,66,.92)');
      ribbon.addColorStop(1, 'rgba(20,40,44,.9)');
    }
    /* 绶带燕尾 */
    c.fillStyle = ribbon;
    [-1, 1].forEach(function (sd) {
      c.beginPath();
      c.moveTo(sd * rw / 2, -rh / 2 + 8);
      c.lineTo(sd * (rw / 2 + 44), -rh / 2 + 2);
      c.lineTo(sd * (rw / 2 + 30), 0);
      c.lineTo(sd * (rw / 2 + 44), rh / 2 - 2);
      c.lineTo(sd * rw / 2, rh / 2 - 8);
      c.closePath(); c.fill();
    });
    rr(c, -rw / 2, -rh / 2, rw, rh, 14); c.fill();
    c.strokeStyle = 'rgba(255,209,102,.95)'; c.lineWidth = 2.4;
    rr(c, -rw / 2, -rh / 2, rw, rh, 14); c.stroke();
    c.strokeStyle = 'rgba(255,233,184,.5)'; c.lineWidth = 1.2;
    rr(c, -rw / 2 + 6, -rh / 2 + 6, rw - 12, rh - 12, 10); c.stroke();
    [-1, 1].forEach(function (sd) {                           // 两侧菱形饰
      c.save(); c.translate(sd * (rw / 2 - 30), st.bannerSub ? -14 : 0); c.rotate(Math.PI / 4);
      c.fillStyle = '#ffd166'; c.fillRect(-6, -6, 12, 12);
      c.fillStyle = '#fff3d6'; c.fillRect(-2.6, -2.6, 5.2, 5.2);
      c.restore();
    });
    c.lineWidth = 7; c.strokeStyle = 'rgba(24,24,20,.55)';
    var titleY = st.bannerSub ? -15 : 1;
    c.strokeText(st.banner, 0, titleY);
    c.fillStyle = kind === 'win' ? '#ffe9a8' : isBoss ? '#ffd9c9' : '#fff3d6';
    c.fillText(st.banner, 0, titleY);
    if (st.bannerSub) {
      c.font = '15.5px system-ui,sans-serif'; c.fillStyle = '#f2e4c4';
      c.fillText(st.bannerSub, 0, 27);
    }
    if (st.over) {
      c.font = '14px system-ui,sans-serif'; c.fillStyle = 'rgba(242,234,211,.92)';
      c.fillText('正在结算返回…', 0, rh / 2 + 24);
    }
    c.restore();
  }
  if (paused && !st.over) {
    c.fillStyle = 'rgba(14,24,22,.55)'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff3d6'; c.textAlign = 'center';
    c.font = 'bold 34px "Songti SC",serif';
    c.fillText('已暂停 · 按 P 继续', W / 2, H / 2);
  }
  /* 受击红闪：全屏微闪 + 来袭方向边缘辉光 + 低血警告晕影 */
  if (st.hurtFlash > 0.02) {
    c.fillStyle = 'rgba(214,48,38,' + clamp(st.hurtFlash, 0, 0.45) * 0.34 + ')';
    c.fillRect(0, 0, W, H);
    var hx2 = W / 2 + Math.cos(st.hurtFrom) * W * 0.52;
    var hy2 = H / 2 + Math.sin(st.hurtFrom) * H * 0.52;
    var dg = c.createRadialGradient(hx2, hy2, 10, hx2, hy2, H * 0.72);
    dg.addColorStop(0, 'rgba(220,52,40,' + clamp(st.hurtFlash, 0, 0.45) * 0.85 + ')');
    dg.addColorStop(1, 'rgba(220,52,40,0)');
    c.fillStyle = dg; c.fillRect(0, 0, W, H);
  }
  var danger = Math.max(st.hurtFlash, st.hp / st.maxHp < 0.28 && !st.over ? 0.22 + Math.sin(st.t * 6) * 0.1 : 0);
  if (danger > 0.02) {
    var vg = c.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, H * 0.78);
    vg.addColorStop(0, 'rgba(200,50,40,0)');
    vg.addColorStop(1, 'rgba(200,50,40,' + clamp(danger, 0, 0.6) + ')');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
  }
  /* AOE 释放闪光（暖金，快速衰减） */
  if (st.aoeFlash > 0.02) {
    var fg2 = c.createRadialGradient(st.petX, st.petY, 20, st.petX, st.petY, AOE_R * 1.7);
    fg2.addColorStop(0, st.fx.flash + st.aoeFlash * 0.5 + ')');
    fg2.addColorStop(1, st.fx.glow + '0)');
    c.fillStyle = fg2; c.fillRect(0, 0, W, H);
  }
}

function render(c, st, bg, view, autoFire, paused, mouse) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = st.theme === 'wild' ? '#2c4a2e' : '#3c4a52';
  c.fillRect(0, 0, view.cw, view.ch);
  /* 震屏：只晃世界层，HUD 不晃；背景外扩 16px 盖住晃动露边 */
  var shakeT = st.t + st.endT;
  var shX = st.shake ? Math.sin(shakeT * 127.1) * st.shake : 0;
  var shY = st.shake ? Math.cos(shakeT * 149.3) * st.shake * 0.8 : 0;
  c.setTransform(view.scale, 0, 0, view.scale, view.ox + shX * view.scale, view.oy + shY * view.scale);
  c.drawImage(bg, -16, -16, W + 32, H + 32);
  /* 地面焦痕（AOE/击杀留痕，渐隐） */
  st.decals.forEach(function (d) {
    var dk = clamp(1 - d.t / d.life, 0, 1);
    c.save(); c.translate(d.x, d.y); c.rotate(d.rot);
    ellipse(c, 0, 0, d.r, d.r * 0.62, 'rgba(46,32,24,' + 0.34 * dk + ')');
    ellipse(c, 0, 0, d.r * 0.62, d.r * 0.38, 'rgba(28,20,16,' + 0.3 * dk + ')');
    ellipse(c, 0, 0, d.r * 0.3, d.r * 0.18, 'rgba(255,130,60,' + 0.16 * dk + ')');
    c.restore();
  });
  /* 绝技范围预览（就绪时淡淡一圈，帮玩家判断站位） */
  if (st.aoeCharge >= AOE_CD && !st.over) {
    c.strokeStyle = st.fx.ringA + (0.3 + Math.sin(st.t * 7) * 0.16) + ')';
    c.lineWidth = 2.4; c.setLineDash([10, 9]); c.lineDashOffset = -st.t * 34;
    c.beginPath(); c.arc(st.petX, st.petY, AOE_R, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
    /* 灵宠蓄势光环 + 环绕火星（确定性轨道，零粒子分配） */
    var auraP = 30 + Math.sin(st.t * 7) * 4 + st.aoeReadyT * 22;
    var pg = c.createRadialGradient(st.petX, st.petY - 6, 4, st.petX, st.petY - 6, auraP + 16);
    pg.addColorStop(0, 'rgba(255,214,120,.42)');
    pg.addColorStop(0.6, 'rgba(255,160,70,.18)');
    pg.addColorStop(1, 'rgba(255,140,60,0)');
    c.fillStyle = pg;
    c.beginPath(); c.arc(st.petX, st.petY - 6, auraP + 16, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,209,102,' + (0.65 + Math.sin(st.t * 7) * 0.3) + ')';
    c.lineWidth = 2.4;
    c.beginPath(); c.ellipse(st.petX, st.petY + 12, auraP, auraP * 0.36, 0, 0, Math.PI * 2); c.stroke();
    c.globalCompositeOperation = 'lighter';
    for (var oi = 0; oi < 7; oi++) {
      var oa = st.t * 3.4 + oi / 7 * Math.PI * 2;
      var ox2 = st.petX + Math.cos(oa) * (auraP + 6);
      var oy2 = st.petY - 8 + Math.sin(oa) * 17 - Math.abs(Math.sin(oa)) * 8;
      ellipse(c, ox2, oy2, 3.4, 3.4, 'rgba(255,190,90,.85)');
      ellipse(c, ox2, oy2, 1.6, 1.6, 'rgba(255,248,220,.95)');
    }
    c.globalCompositeOperation = 'source-over';
  }
  /* 按 y 排序绘制，营造前后遮挡 */
  var drawables = [];
  st.obstacles.forEach(function (ob) { drawables.push({ y: ob.y + 14, fn: function () { drawObstacle(c, st, ob, st.t); } }); });
  st.enemies.forEach(function (e) { drawables.push({ y: e.y, fn: function () { drawEnemy(c, st, e); } }); });
  drawables.push({ y: st.y, fn: function () { drawHero(c, st); } });
  drawables.push({ y: st.petY + 2, fn: function () { drawPet(c, st); } });
  drawables.sort(function (a, b) { return a.y - b.y; });
  drawables.forEach(function (d) { d.fn(); });
  /* 弹道按宠物属性区分：狐=月牙刃（银紫弯月）/ 狗=冰锥（青蓝棱锥）/ 猫=火焰（泪滴火球） */
  c.globalCompositeOperation = 'lighter';
  /* 拖尾缎带：轨迹点连线，尾端渐细渐隐（与城镇画风同色温） */
  st.shots.forEach(function (s) {
    if (!s.trail || s.trail.length < 2) return;
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (var ti = 1; ti < s.trail.length; ti++) {
      var tp0 = s.trail[ti - 1], tp1 = s.trail[ti], tk = ti / s.trail.length;
      c.strokeStyle = st.fx.glow + (0.34 * tk) + ')';
      c.lineWidth = 1.5 + 8.5 * tk;
      c.beginPath(); c.moveTo(tp0.x, tp0.y); c.lineTo(tp1.x, tp1.y); c.stroke();
      c.strokeStyle = 'rgba(255,250,235,' + (0.4 * tk) + ')';
      c.lineWidth = 0.8 + 3.2 * tk;
      c.beginPath(); c.moveTo(tp0.x, tp0.y); c.lineTo(tp1.x, tp1.y); c.stroke();
    }
  });
  st.shots.forEach(function (s) {
    var a = Math.atan2(s.vy, s.vx), fx = st.fx;
    var flick = 1 + Math.sin(st.t * 42 + (s.seed || 0)) * 0.14;
    c.save(); c.translate(s.x, s.y); c.rotate(a);
    var gg = c.createRadialGradient(2, 0, 1, 0, 0, 18);
    gg.addColorStop(0, fx.glow + '.55)'); gg.addColorStop(1, fx.glow + '0)');
    c.fillStyle = gg; c.beginPath(); c.arc(0, 0, 18, 0, Math.PI * 2); c.fill();
    /* 星芒闪光（确定性旋转，零分配） */
    var spk = 7 + Math.sin(st.t * 26 + (s.seed || 0)) * 2.4;
    c.strokeStyle = 'rgba(255,252,240,.85)'; c.lineWidth = 1.5; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-spk, 0); c.lineTo(spk, 0); c.moveTo(0, -spk * 0.72); c.lineTo(0, spk * 0.72);
    c.stroke();
    if (fx.element === 'moon') {
      /* 月牙刃：外弧 + 内弧挖月，刃口朝前，旋转微摆 */
      c.rotate(Math.sin(st.t * 9 + (s.seed || 0)) * 0.22);
      c.beginPath();
      c.arc(0, 0, 13.5, -Math.PI * 0.62, Math.PI * 0.62);
      c.arc(6.5, 0, 10.5, Math.PI * 0.52, -Math.PI * 0.52, true);
      c.closePath();
      var mg = c.createLinearGradient(-13, 0, 14, 0);
      mg.addColorStop(0, fx.hit); mg.addColorStop(0.55, fx.mid); mg.addColorStop(1, fx.core);
      c.fillStyle = mg; c.fill();
      c.strokeStyle = 'rgba(255,248,230,.9)'; c.lineWidth = 1.4; c.stroke();
      ellipse(c, 10.5, 0, 2.6, 1.7, 'rgba(255,255,250,.95)');
    } else if (fx.element === 'ice') {
      /* 冰锥：尖头棱锥 + 双切面高光 + 尾部小碎冰 */
      c.scale(flick, 1);
      var ig2 = c.createLinearGradient(-14, 0, 17, 0);
      ig2.addColorStop(0, 'rgba(140,220,250,.75)'); ig2.addColorStop(0.6, fx.mid); ig2.addColorStop(1, fx.core);
      c.fillStyle = ig2;
      c.beginPath(); c.moveTo(17, 0); c.lineTo(-6, -7.5); c.lineTo(-13, 0); c.lineTo(-6, 7.5); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.beginPath(); c.moveTo(17, 0); c.lineTo(-6, -7.5); c.lineTo(-3, 0); c.closePath(); c.fill();
      c.fillStyle = 'rgba(110,195,235,.8)';
      c.beginPath(); c.moveTo(17, 0); c.lineTo(-3, 0); c.lineTo(-6, 7.5); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(240,252,255,.95)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(17, 0); c.lineTo(-13, 0); c.stroke();
      [[-16, -5, 4.5], [-18, 4, 3.6], [-15, 0, 3]].forEach(function (sh) {
        c.fillStyle = 'rgba(190,238,255,.85)';
        c.beginPath(); c.moveTo(sh[0] + sh[2], sh[1]); c.lineTo(sh[0] - sh[2], sh[1] - sh[2] * 0.6);
        c.lineTo(sh[0] - sh[2] * 0.4, sh[1] + sh[2] * 0.7); c.closePath(); c.fill();
      });
    } else {
      c.scale(flick, 1 / flick);
      var fg = c.createRadialGradient(2, 0, 1, 0, 0, 17);
      fg.addColorStop(0, 'rgba(255,246,210,.98)');
      fg.addColorStop(0.42, 'rgba(255,178,84,.92)');
      fg.addColorStop(0.78, 'rgba(255,110,50,.55)');
      fg.addColorStop(1, 'rgba(255,90,40,0)');
      c.fillStyle = fg;
      c.beginPath();
      c.moveTo(16, 0);
      c.quadraticCurveTo(4, -10, -15, -3.6);
      c.quadraticCurveTo(-22, 0, -15, 3.6);
      c.quadraticCurveTo(4, 10, 16, 0);
      c.closePath(); c.fill();
      ellipse(c, 5, 0, 6.8, 4.8, 'rgba(255,252,232,.95)');
      ellipse(c, 9, 0, 3.2, 2.4, 'rgba(255,255,248,1)');
    }
    c.restore();
  });
  c.globalCompositeOperation = 'source-over';
  /* 冲击环：AOE 多重 / 就绪 / 召唤 / 击杀 / 受击 / 首领 */
  st.rings.forEach(function (r) {
    if (r.t < 0) return;                                     // 延迟环未到点
    var k = clamp(r.t / r.life, 0, 1);
    if (r.kind === 'aoe') {
      c.strokeStyle = st.fx.ringA + (0.9 * (1 - k)) + ')';
      c.lineWidth = 16 * (1 - k) + 3;
      c.beginPath(); c.arc(r.x, r.y, r.r * (0.25 + 0.75 * k), 0, Math.PI * 2); c.stroke();
      c.strokeStyle = st.fx.ringB + (0.55 * (1 - k)) + ')';
      c.lineWidth = 30 * (1 - k) + 4;
      c.beginPath(); c.arc(r.x, r.y, r.r * (0.16 + 0.62 * k), 0, Math.PI * 2); c.stroke();
      var ig = c.createRadialGradient(r.x, r.y, 4, r.x, r.y, Math.max(5, r.r * k));
      ig.addColorStop(0, st.fx.flash + 0.34 * (1 - k) + ')');
      ig.addColorStop(1, st.fx.glow + '0)');
      c.fillStyle = ig; c.beginPath(); c.arc(r.x, r.y, Math.max(5, r.r * k), 0, Math.PI * 2); c.fill();
      /* AOE 环上属性符号：月牙 / 冰锥 / 火苗，绕环均布（确定性，零分配） */
      var gr = r.r * (0.25 + 0.75 * k), ga0 = st.t * 2.2;
      c.save(); c.globalAlpha = 0.95 * (1 - k);
      for (var gi = 0; gi < 10; gi++) {
        var ga = ga0 + gi * Math.PI * 0.2;
        c.save(); c.translate(r.x + Math.cos(ga) * gr, r.y + Math.sin(ga) * gr); c.rotate(ga + Math.PI / 2);
        if (st.fx.element === 'moon') {
          c.beginPath(); c.arc(0, 0, 9, -Math.PI * 0.62, Math.PI * 0.62);
          c.arc(4.4, 0, 7, Math.PI * 0.52, -Math.PI * 0.52, true); c.closePath();
          c.fillStyle = st.fx.mid; c.fill();
        } else if (st.fx.element === 'ice') {
          c.fillStyle = st.fx.mid;
          c.beginPath(); c.moveTo(0, -13); c.lineTo(5, 6); c.lineTo(0, 2); c.lineTo(-5, 6); c.closePath(); c.fill();
          c.fillStyle = 'rgba(255,255,255,.9)';
          c.beginPath(); c.moveTo(0, -13); c.lineTo(5, 6); c.lineTo(0, 2); c.closePath(); c.fill();
        } else {
          var ff = c.createRadialGradient(0, 2, 1, 0, 0, 12);
          ff.addColorStop(0, 'rgba(255,246,210,.95)'); ff.addColorStop(0.55, 'rgba(255,160,70,.9)');
          ff.addColorStop(1, 'rgba(255,90,40,0)');
          c.fillStyle = ff;
          c.beginPath(); c.moveTo(0, -13);
          c.quadraticCurveTo(7, -2, 4, 7); c.quadraticCurveTo(0, 11, -4, 7);
          c.quadraticCurveTo(-7, -2, 0, -13); c.closePath(); c.fill();
        }
        c.restore();
      }
      c.restore();
      return;
    }
    var ringColor = r.kind === 'hurt' ? '255,110,90'
      : r.kind === 'ready' ? '255,209,102'
      : r.kind === 'spawn' ? '232,220,192'
      : '255,180,90';                                        // kill/bossKill/bossSpawn
    var rr2 = r.r * (0.3 + 0.7 * k);
    c.strokeStyle = 'rgba(' + ringColor + ',' + (0.85 * (1 - k)) + ')';
    c.lineWidth = (r.kind === 'bossKill' || r.kind === 'bossSpawn' ? 7 : 4.5) * (1 - k) + 1.4;
    c.beginPath(); c.ellipse(r.x, r.y, rr2, rr2 * 0.78, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,248,226,' + (0.5 * (1 - k)) + ')';
    c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(r.x, r.y, rr2 * 0.86, rr2 * 0.67, 0, 0, Math.PI * 2); c.stroke();
  });
  /* 粒子两遍：烟/尘普通混合在下，火焰/火花/余烬加色在上 */
  var pass, pi, p, pk2;
  for (pass = 0; pass < 2; pass++) {
    c.globalCompositeOperation = pass ? 'lighter' : 'source-over';
    for (pi = 0; pi < st.particles.length; pi++) {
      p = st.particles[pi];
      var hot = p.kind === 'flame' || p.kind === 'spark' || p.kind === 'ember';
      if (hot !== !!pass) continue;
      pk2 = clamp(p.t / p.life, 0, 1);
      var fade = 1 - pk2;
      if (p.kind === 'spark') {                              // 定向火花线
        c.globalAlpha = fade;
        c.strokeStyle = p.color; c.lineWidth = Math.max(1, p.size * 0.62);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        c.lineTo(p.x, p.y); c.stroke();
      } else if (p.kind === 'flame') {                       // 火焰团：外焰+内芯
        var fr = p.size * (1 + p.grow * pk2) * (1 - pk2 * 0.3);
        c.globalAlpha = 0.5 * fade;
        ellipse(c, p.x, p.y, fr, fr * 0.88, p.color);
        c.globalAlpha = 0.85 * fade;
        ellipse(c, p.x, p.y - fr * 0.12, fr * 0.46, fr * 0.4, '#fff3d6');
      } else if (p.kind === 'ember') {                       // 余烬光点
        c.globalAlpha = 0.55 * fade;
        ellipse(c, p.x, p.y, p.size, p.size, p.color);
        c.globalAlpha = 0.95 * fade;
        ellipse(c, p.x, p.y, p.size * 0.42, p.size * 0.42, '#fff8e2');
      } else if (p.kind === 'smoke') {                       // 烟尘扩散
        var sr = p.size * (1 + p.grow * pk2);
        c.globalAlpha = 0.17 * fade;
        ellipse(c, p.x, p.y, sr, sr * 0.72, p.color);
      } else {                                               // dot（庆典纸屑等）
        c.globalAlpha = fade;
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
        ellipse(c, 0, 0, p.size, p.size * 0.6, p.color);
        c.restore();
      }
    }
  }
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  /* 氛围层（确定性公式、零分配）：城镇落樱 / 野外萤光花粉 */
  if (st.theme === 'town') {
    for (var ai = 0; ai < 34; ai++) {
      var seedA = ai * 137.5, fall = (st.t * (13 + (ai % 5) * 3.4) + seedA * 7) % (H + 40);
      var ax = ((seedA * 3.1) % W) + Math.sin(st.t * 0.9 + ai * 1.7) * 26;
      c.save(); c.translate(ax, fall - 20); c.rotate(st.t * (0.7 + (ai % 4) * 0.22) + ai);
      c.globalAlpha = 0.5 + (ai % 3) * 0.16;
      ellipse(c, 0, 0, 5.6, 3.4, ai % 3 ? '#f8c4d8' : '#f2a8c4');
      c.restore();
    }
    c.globalAlpha = 1;
  } else {
    c.globalCompositeOperation = 'lighter';
    for (var aj = 0; aj < 30; aj++) {
      var seedB = aj * 149.3;
      var bx2 = ((seedB * 2.7) % W) + Math.sin(st.t * 0.6 + aj * 2.3) * 34;
      var by3 = 60 + ((seedB * 1.9) % (H - 120)) + Math.cos(st.t * 0.8 + aj * 1.9) * 20;
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(st.t * 1.8 + aj * 2.7));
      c.globalAlpha = 0.5 * tw;
      ellipse(c, bx2, by3, 5.2, 5.2, 'rgba(255,232,150,.55)');
      c.globalAlpha = 0.95 * tw;
      ellipse(c, bx2, by3, 1.9, 1.9, '#fff6d8');
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }
  /* 伤害飘字：弹跳放大入场 + 描边 */
  c.textAlign = 'center'; c.textBaseline = 'middle';
  st.texts.forEach(function (tx) {
    var tk = clamp(tx.t / tx.life, 0, 1);
    c.globalAlpha = tk < 0.65 ? 1 : clamp((1 - tk) / 0.35, 0, 1);
    var pop = easeOutBack(tx.t / 0.16);
    c.save(); c.translate(tx.x, tx.y); c.scale(pop, pop);
    c.font = 'bold ' + (tx.big ? 22 : 15.5) + 'px system-ui,sans-serif';
    c.lineWidth = 4.5; c.strokeStyle = 'rgba(30,36,32,.78)';
    c.strokeText(tx.text, 0, 0);
    c.fillStyle = tx.color; c.fillText(tx.text, 0, 0);
    c.restore();
  });
  c.globalAlpha = 1;
  /* HUD 不随震屏晃 */
  c.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  drawHud(c, st, autoFire, paused);
  if (mouse && mouse.seen && !st.over) {                       // 瞄准准星
    c.strokeStyle = 'rgba(255,209,102,.92)'; c.lineWidth = 2;
    c.beginPath(); c.arc(mouse.x, mouse.y, 11, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    c.moveTo(mouse.x - 17, mouse.y); c.lineTo(mouse.x - 6, mouse.y);
    c.moveTo(mouse.x + 6, mouse.y); c.lineTo(mouse.x + 17, mouse.y);
    c.moveTo(mouse.x, mouse.y - 17); c.lineTo(mouse.x, mouse.y - 6);
    c.moveTo(mouse.x, mouse.y + 6); c.lineTo(mouse.x, mouse.y + 17);
    c.stroke();
    ellipse(c, mouse.x, mouse.y, 2.2, 2.2, '#ffd166');
  }
}

/* ================= 会话管理（输入 / 主循环 / 回调） ================= */
var session = null;
var demoState = null; // 第49轮 trailer 演示会话

function ensureDom() {
  var host = document.querySelector('.scene') || document.body;
  var cv = document.getElementById('battleCanvas');
  if (!cv) {
    var style = document.createElement('style');
    style.textContent =
      '#battleCanvas{position:absolute;inset:0;width:100%;height:100%;z-index:6;display:none;' +
      'border-radius:inherit;touch-action:none;cursor:crosshair;background:#2c3a34}' +
      '#battleCanvas.on{display:block}';
    document.head.appendChild(style);
    cv = document.createElement('canvas');
    cv.id = 'battleCanvas';
    cv.setAttribute('aria-label', '俯视角战斗：WASD 移动，鼠标瞄准，空格释放绝技');
    host.appendChild(cv);
  }
  return cv;
}

function stop() {
  if (!session) { // 无会话也清画布，防上一场最后一帧残留
    var cv0 = typeof document !== 'undefined' && document.getElementById('battleCanvas');
    if (cv0) { cv0.classList.remove('on');
      var cx0 = cv0.getContext('2d'); if (cx0) { cx0.setTransform(1,0,0,1,0,0); cx0.clearRect(0, 0, cv0.width, cv0.height); } }
    return;
  }
  var s = session; session = null; demoState = null;
  cancelAnimationFrame(s.raf);
  clearTimeout(s.endTimer);
  window.removeEventListener('keydown', s.onKeyDown, true);
  window.removeEventListener('keyup', s.onKeyUp, true);
  window.removeEventListener('blur', s.onBlur);
  s.canvas.classList.remove('on');
  var cx2 = s.canvas.getContext('2d'); // 清掉最后一帧，防轨迹残留到下次打开
  if (cx2) { cx2.setTransform(1,0,0,1,0,0); cx2.clearRect(0, 0, s.canvas.width, s.canvas.height); }
}

function start(opts) {
  opts = opts || {};
  stop();
  var canvas = ensureDom();
  var ctx = canvas.getContext('2d');
  var st = createState(opts);
  var bg = prerenderBg(st.theme, (opts.seed != null ? opts.seed : 987654) + (st.theme === 'wild' ? 7 : 3));
  var keys = {}, pointers = {};
  var mouse = { x: W / 2, y: 120, seen: false, down: false };
  var touchMove = { x: 0, y: 0 };
  var autoFire = opts.autoFire !== false, paused = false;
  var demo = !!opts.demo; // 第49轮 trailer 真实战斗演示：AI 走位/瞄准/绝技，输入锁定、不结算
  var aoeQueued = false, ended = false, lastHpInt = Math.ceil(st.hp), lastRemain = remaining(st);
  var view = { cw: 0, ch: 0, scale: 1, ox: 0, oy: 0 };

  function fit() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    var cw = Math.max(320, Math.round(rect.width * dpr)), ch = Math.max(240, Math.round(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    view.cw = cw; view.ch = ch;
    view.scale = Math.min(cw / W, ch / H);
    view.ox = (cw - W * view.scale) / 2;
    view.oy = (ch - H * view.scale) / 2;
  }
  function toLogical(e) {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    return {
      x: ((e.clientX - rect.left) * dpr - view.ox) / view.scale,
      y: ((e.clientY - rect.top) * dpr - view.oy) / view.scale
    };
  }

  var s = { canvas: canvas, raf: 0, endTimer: 0 };
  s.onKeyDown = function (e) {
    if (demo) return; // 演示锁定输入（Esc 由 trailer 跳过统一处理）
    var k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    if (e.repeat) return;
    keys[k] = true;
    if (k === ' ') aoeQueued = true;
    else if (k === 'f') autoFire = !autoFire;
    else if (k === 'p') paused = !paused;
    else if (k === 'escape' && !st.over) { stop(); if (opts.onFlee) opts.onFlee(); }
  };
  s.onKeyUp = function (e) { keys[e.key.toLowerCase()] = false; };
  s.onBlur = function () { keys = {}; mouse.down = false; touchMove.x = touchMove.y = 0; };
  window.addEventListener('keydown', s.onKeyDown, true);
  window.addEventListener('keyup', s.onKeyUp, true);
  window.addEventListener('blur', s.onBlur);

  canvas.onpointermove = function (e) { if (demo) return;
    var p = toLogical(e), rec = pointers[e.pointerId];
    if (e.pointerType === 'touch' && rec) {
      if (rec.side === 'move') {
        touchMove.x = clamp((p.x - rec.x) / 46, -1, 1);
        touchMove.y = clamp((p.y - rec.y) / 46, -1, 1);
      } else { mouse.x = p.x; mouse.y = p.y; mouse.seen = true; }
    } else { mouse.x = p.x; mouse.y = p.y; mouse.seen = true; }
  };
  canvas.onpointerdown = function (e) { if (demo) return;
    e.preventDefault(); e.stopPropagation();
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    var p = toLogical(e);
    if (e.pointerType === 'touch') {
      pointers[e.pointerId] = { side: p.x < W / 2 ? 'move' : 'aim', x: p.x, y: p.y };
      if (p.x >= W / 2) { mouse.x = p.x; mouse.y = p.y; mouse.seen = true; mouse.down = true; }
    } else { mouse.x = p.x; mouse.y = p.y; mouse.seen = true; mouse.down = true; }
  };
  function pointerEnd(e) {
    var rec = pointers[e.pointerId];
    delete pointers[e.pointerId];
    if (e.pointerType === 'touch') {
      if (rec && rec.side === 'move') touchMove.x = touchMove.y = 0;
      if (rec && rec.side === 'aim') mouse.down = false;
    } else mouse.down = false;
  }
  canvas.onpointerup = pointerEnd;
  canvas.onpointercancel = pointerEnd;
  canvas.oncontextmenu = function (e) { e.preventDefault(); e.stopPropagation(); };

  canvas.classList.add('on');
  fit();
  session = s;

  var last = performance.now();
  function frame(now) {
    if (session !== s) return;
    s.raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    fit();
    if (!paused) {
      var mx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + touchMove.x;
      var my = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + touchMove.y;
      var aimX = mouse.x, aimY = mouse.y;
      if (demo) { // AI 演示：绕圈走位拉扯、瞄准最近真敌人、绝技就绪自动释放
        var near = null, nd = 1e9;
        st.enemies.forEach(function (e) { var d = dist(e.x, e.y, st.x, st.y);
          if (!e.dead && d < nd) { nd = d; near = e; } });
        var ang = st.t * 0.9;
        mx = Math.cos(ang) * 0.85; my = Math.sin(ang * 1.3) * 0.7;
        if (near) { aimX = near.x; aimY = near.y;
          if (nd < 150) { mx += (st.x - near.x) / nd * 0.9; my += (st.y - near.y) / nd * 0.9; } }
        mouse.x = aimX; mouse.y = aimY; mouse.seen = true;
        if (st.aoeCharge >= AOE_CD && st.t > 3.2) aoeQueued = true;
        st.hp = Math.max(st.hp, st.maxHp * 0.55); // 演示不败退（真伤害表现保留）
      }
      if (!mouse.seen && st.enemies.length) {                 // 没动过鼠标：先朝最近敌人
        var best = null, bd = 1e9;
        st.enemies.forEach(function (e) {
          var d = dist(e.x, e.y, st.x, st.y);
          if (d < bd) { bd = d; best = e; }
        });
        if (best) { aimX = best.x; aimY = best.y; }
      }
      var events = step(st, {
        mx: mx, my: my, aimX: aimX, aimY: aimY,
        firing: !st.over && (demo || autoFire || mouse.down),
        aoe: aoeQueued
      }, dt);
      aoeQueued = false;
      var hpInt = Math.ceil(st.hp);
      if (hpInt !== lastHpInt) { lastHpInt = hpInt; if (opts.onHp) opts.onHp(hpInt); }
      var rem = remaining(st);
      if (rem !== lastRemain) { lastRemain = rem; if (opts.onProgress) opts.onProgress(rem, st.plan.total); }
      for (var i = 0; i < events.length; i++) {
        if ((events[i].type === 'win' || events[i].type === 'lose') && !ended) {
          ended = true;
          var result = { won: st.won, hp: Math.ceil(st.hp), kills: st.kills, wave: st.wave, theme: st.theme };
          if (opts.onEnd) opts.onEnd(result);                  // game.js 立即沿用 finish/settle 结算
          s.endTimer = setTimeout(function () { if (session === s) stop(); }, 1550);
        }
      }
    }
    render(ctx, st, bg, view, autoFire, paused, mouse);
  }
  s.raf = requestAnimationFrame(frame);
  return st;
}

var api = {
  start: start, stop: stop,
  startDemo: function (opts) { opts = opts || {}; opts.demo = true; opts.autoFire = true;
    var st = start(opts); demoState = st; return st; },
  stopDemo: function () { if (session && demoState) { stop(); demoState = null; return true; } return false; },
  get demoActive() { return !!(session && demoState); },
  get demoState() { return demoState ? { enemies: demoState.enemies.length, kills: demoState.kills,
    shots: demoState.shots.length, hp: Math.ceil(demoState.hp), aoeCharge: +demoState.aoeCharge.toFixed(2),
    t: +demoState.t.toFixed(2), over: demoState.over } : null; },
  createState: createState, step: step, planWaves: planWaves,
  enemyHp: enemyHp, remaining: remaining,
  W: W, H: H, AOE_CD: AOE_CD, AOE_R: AOE_R, LOOKS: LOOKS, lookOf: lookOf, PET_FX: PET_FX, fxOf: fxOf,
  FX: { MAX_PARTICLES: MAX_PARTICLES, MAX_TEXTS: MAX_TEXTS,
        MAX_RINGS: MAX_RINGS, MAX_DECALS: MAX_DECALS, MAX_SHOTS: MAX_SHOTS },
  _poolSizes: function () {
    return { particles: particlePool.length, texts: textPool.length,
             rings: ringPool.length, decals: decalPool.length };
  },
  get active() { return !!session; }
};
global.ShanHaiBattle = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
