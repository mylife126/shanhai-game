/* 山海灵境 背景音乐（第44轮东方配器六套；第45轮中国风加浓；
   第46轮城镇/观景浪漫叙事；第47轮城镇古筝领奏、观景箫声+飞鸟+孩童笑声）
   全部为原创旋律 + WebAudio 程序合成，不使用任何版权曲目/采样。
   六套曲均以五声音阶为旋律/和声骨架：
     town 城镇 D宫 84bpm/16小节：古筝领奏浪漫叙事主旋律（摇指续音/泛音收尾）
          +古琴对位+琵琶疏拨+编钟余音，全中国乐器（无笛子主旋律/无大提琴）
     wild 野外 D羽：二胡滑音领奏+琵琶轮指+堂鼓/梆子中国节奏型（欢快带紧张）
     vista 观景 D宫 48bpm/16小节：箫声长线条主线+古筝应答+编钟+专属长回声，
          背景层飞鸟叫声与孩童玩乐笑声（程序合成），鸟瞰全城空灵浪漫叙事
     lake 西湖 D宫：古筝上下滑音+笛子+编钟+水声
     home 小家/后院 D宫：古琴散音/泛音/走手滑音+古筝泛音点缀（安静）
     battle 战斗 D羽：二胡滑音+琵琶急轮指+堂鼓/梆子/小锣+编钟重音
     intro 引导 trailer D宫 112bpm：古筝欢快领奏+笛子对位+琵琶轮指+中国鼓点
          （国风欢快氛围，原创旋律不抄任何现成曲目；引导全程专属）
   场景切换 1.8s 交叉淡入淡出；浏览器自动播放策略：首次任意交互后才启动；
   右上角静音按钮 / M 键，偏好存 localStorage。 */
(function () {
  'use strict';
  var LS_KEY = 'shanhai-music-muted';
  var muted = false;
  try { muted = localStorage.getItem(LS_KEY) === '1'; } catch (e) {}
  var ctx = null, master = null, started = false;
  var current = 'town';           // 当前目标曲目
  var gains = {};                 // 每曲一个增益节点（交叉淡化）
  var schedTimer = null, pollTimer = null;
  var notesScheduled = 0;
  var instrumentStats = {};       // 实际调度过的乐器计数（深测/调试）
  var techniqueStats = {};        // 实际调度过的中国乐器技法计数

  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function hit(map, key) { map[key] = (map[key] || 0) + 1; }
  function markInstrument(key) { hit(instrumentStats, key); notesScheduled++; }
  function markTechnique(key) { hit(techniqueStats, key); }

  /* ---------- 原创曲目数据（五声音阶骨架） ----------
     step = 八分音符格；melody/counter: [起始格, MIDI, 长度格, 技法?]
     chords: 每小节五声开放 voicing（宫/徵/羽色彩，不用西方三和弦进行）
     pluck/bass/bell: 相对和弦音的索引序列，-1=休止（保证仍在五声音阶内）
     drum: 0休止 1梆子 2堂鼓 3小锣 4板鼓（中国打击乐节奏型）
     scale: 该曲五声音阶 pitch class 集合；glissScale: 古筝滑音音程 */
  var D_GONG = [2, 4, 6, 9, 11];   // D E F# A B
  var D_YU = [2, 5, 7, 9, 0];      // D F G A C（羽调式，野外/战斗的紧张感）
  var GONG_CHORDS = [ // D宫内开放 voicing：宫/羽/徵/商色彩，无西方功能和声
    [50, 57, 62, 64], [47, 54, 59, 62], [45, 52, 57, 59], [52, 59, 64, 66],
    [50, 57, 62, 64], [45, 52, 57, 59], [47, 54, 59, 62], [50, 57, 62, 64]
  ];
  var YU_CHORDS = [
    [50, 57, 62, 65], [50, 57, 62, 65], [43, 50, 55, 57], [48, 55, 60, 62],
    [50, 57, 62, 65], [45, 53, 57, 60], [43, 50, 55, 57], [45, 53, 57, 60]
  ];
  // 第46轮浪漫叙事和声：16 小节起承转合（宫-羽-徵-商色彩轮换、高潮段抬升、尾段回宫）
  var TOWN_CHORDS = [
    GONG_CHORDS[0], GONG_CHORDS[1], GONG_CHORDS[2], GONG_CHORDS[3],
    GONG_CHORDS[0], GONG_CHORDS[2], GONG_CHORDS[1], GONG_CHORDS[0],
    GONG_CHORDS[3], GONG_CHORDS[0], GONG_CHORDS[1], GONG_CHORDS[2],
    GONG_CHORDS[1], GONG_CHORDS[2], GONG_CHORDS[3], GONG_CHORDS[0]
  ];
  // 观景慢和声节奏：每和弦驻留两小节，鸟瞰叙事不急不赶
  var VISTA_CHORDS = [
    GONG_CHORDS[0], GONG_CHORDS[0], GONG_CHORDS[1], GONG_CHORDS[1],
    GONG_CHORDS[2], GONG_CHORDS[2], GONG_CHORDS[3], GONG_CHORDS[3],
    GONG_CHORDS[0], GONG_CHORDS[0], GONG_CHORDS[1], GONG_CHORDS[1],
    GONG_CHORDS[2], GONG_CHORDS[2], GONG_CHORDS[0], GONG_CHORDS[0]
  ];
  var TRACKS = {
    town: { // 城镇 D宫 84bpm/16小节浪漫叙事：古筝领奏+古琴对位+琵琶疏拨+编钟，全中国乐器
      bpm: 84, bars: 16, vol: 0.92, scaleName: 'D宫五声', scale: D_GONG,
      style: 'romantic-narrative', echo: 0.2,
      chords: TOWN_CHORDS,
      melody: [ // 古筝领奏：四乐句起承转合，长音摇指续音、句尾泛音（原创浪漫叙事线）
        [0, 74, 6, 'sustain'], [7, 76, 1], [8, 78, 6, 'sustain'], [15, 76, 1],
        [16, 81, 6, 'sustain'], [23, 78, 1], [24, 76, 3], [28, 74, 4, 'harmonic'],
        [32, 71, 6, 'sustain'], [39, 69, 1], [40, 71, 3], [44, 74, 4],
        [48, 76, 6, 'sustain'], [55, 74, 1], [56, 71, 8, 'sustain'],
        [64, 78, 6, 'sustain'], [71, 81, 1], [72, 83, 6, 'sustain'], [79, 81, 1],
        [80, 78, 4], [85, 76, 3], [88, 74, 8, 'sustain'],
        [96, 71, 6, 'sustain'], [103, 69, 1], [104, 71, 3], [108, 74, 4],
        [112, 76, 3], [116, 74, 12, 'harmonic']],
      counter: [ // 古琴对位：低音区应答+泛音点缀，与古筝一唱一和
        [4, 62, 4], [12, 66, 4, 'harmonic'], [20, 69, 4], [28, 62, 4, 'harmonic'],
        [36, 59, 4], [44, 62, 4, 'harmonic'], [52, 66, 4], [60, 62, 4, 'harmonic'],
        [68, 66, 4], [76, 69, 4, 'harmonic'], [84, 66, 4], [92, 62, 4, 'harmonic'],
        [100, 59, 4], [108, 62, 4, 'harmonic'], [116, 66, 4], [124, 62, 4, 'harmonic']],
      lead: 'guzheng', counterLead: 'guqin', leadVol: 0.075, counterVol: 0.085,
      pluck: [-1, -1, 2, -1, -1, 1, -1, -1], pluckOct: 12, pluckVol: 0.027, // 琵琶疏拨如水滴
      bass: [0, -1, -1, -1, -1, -1, -1, -1], padVol: 0.017, celloPadVol: 0,
      bell: [2, -1, -1, -1, -1, -1, -1, -1], bellVol: 0.03, // 编钟每小节一记余音
      gliss: true, glissEvery: 4, glissVol: 0.034, glissScale: [0, 2, 4, 7, 9, 12, 14, 16]
    },
    wild: { // 野外 D羽 132bpm：二胡滑音 + 琵琶轮指 + 堂鼓/梆子
      bpm: 132, bars: 8, vol: 0.85, scaleName: 'D羽五声', scale: D_YU,
      chords: YU_CHORDS,
      melody: [ // 二胡短促动机，滑音入、切分推进（原创）
        [0, 74, 2, 'slide'], [3, 72, 1], [4, 69, 2], [8, 72, 1, 'slide'], [10, 69, 1], [12, 65, 3],
        [16, 74, 2, 'slide'], [19, 72, 1], [20, 69, 2], [24, 77, 3, 'slide'], [28, 74, 2], [31, 72, 1],
        [32, 74, 2, 'slide'], [35, 72, 1], [36, 69, 2], [40, 72, 2, 'slide'], [44, 67, 2], [47, 69, 1],
        [48, 65, 2], [51, 67, 1], [52, 69, 4, 'slide'], [56, 62, 8]],
      counter: [ // 琵琶轮指织体
        [0, 62, 4, 'tremolo'], [8, 60, 4, 'tremolo'], [16, 62, 4, 'tremolo'], [24, 65, 4, 'tremolo'],
        [32, 62, 4, 'tremolo'], [40, 60, 4, 'tremolo'], [48, 57, 4, 'tremolo'], [56, 62, 8, 'tremolo']],
      lead: 'erhu', counterLead: 'pipa', leadVol: 0.085, counterVol: 0.045,
      pluck: [0, 2, 1, 2, 0, 2, 3, 2], pluckOct: 12, pluckVol: 0.038,
      tremoloSteps: [0, 6],
      bass: [0, -1, 0, -1, 1, -1, 0, -1], padVol: 0.016, celloPadVol: 0,
      bell: [-1, -1, -1, -1, 2, -1, -1, -1], bellVol: 0.02,
      drum: [2, 0, 1, 1, 2, 0, 1, 0] // 堂鼓落板、梆子催进
    },
    vista: { // 观景 D宫 48bpm/16小节空灵叙事：箫声主线+古筝应答+编钟+长回声+飞鸟/孩童笑声背景
      bpm: 48, bars: 16, vol: 0.88, scaleName: 'D宫五声', scale: D_GONG,
      style: 'ethereal-narrative', echo: 0.42,
      chords: VISTA_CHORDS,
      melody: [ // 箫：鸟瞰全城的叙事主线，低回气声长线条（切换即从乐句头入场，不再等半首）
        [0, 74, 12, 'vibrato'], [14, 71, 2], [16, 69, 12, 'vibrato'], [30, 71, 2],
        [32, 66, 14, 'vibrato'], [48, 69, 12, 'vibrato'], [62, 71, 2],
        [64, 74, 12, 'vibrato'], [78, 76, 2], [80, 78, 12, 'vibrato'], [94, 76, 2],
        [96, 74, 12, 'vibrato'], [112, 71, 16, 'vibrato']],
      counter: [ // 古筝应答：每两小节一记长音，散音/泛音交替，如云端拨弦
        [8, 62, 8], [24, 59, 8, 'harmonic'], [40, 57, 8], [56, 62, 8, 'harmonic'],
        [72, 66, 8], [88, 62, 8, 'harmonic'], [104, 59, 8], [120, 62, 8, 'harmonic']],
      lead: 'xiao', counterLead: 'guzheng', leadVol: 0.085, counterVol: 0.06,
      pluck: [-1, -1, -1, -1, 2, -1, -1, -1], pluckOct: 24, pluckVol: 0.021, // 琵琶高音疏点
      bass: [0, -1, -1, -1, -1, -1, -1, -1], padVol: 0.019, celloPadVol: 0,
      bell: [2, -1, -1, -1, -1, -1, -1, -1], bellVol: 0.036, // 编钟余音托底
      harmonicSteps: [6], // 古筝泛音点缀
      gliss: true, glissEvery: 4, glissVol: 0.033, glissScale: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21],
      // 背景声景（程序合成，音量压在主音乐之下）：飞鸟啁啾 + 孩童玩乐笑声
      ambience: { birdSteps: [2, 18, 34, 50, 66, 82, 98, 114], birdVol: 0.02,
                  laughSteps: [10, 42, 74, 106], laughVol: 0.016 }
    },
    home: { // 小家/后院 D宫 48bpm：古琴散音/泛音/走手滑音
      bpm: 48, bars: 8, vol: 0.75, scaleName: 'D宫五声', scale: D_GONG,
      chords: GONG_CHORDS,
      melody: [
        [0, 62, 6, 'harmonic'], [12, 59, 4], [24, 57, 6, 'slide'], [40, 59, 4], [52, 62, 12, 'harmonic']],
      counter: [ // 古筝泛音如檐下风铃，极疏
        [4, 74, 4, 'harmonic'], [32, 71, 4, 'harmonic'], [48, 69, 4, 'harmonic']],
      lead: 'guqin', counterLead: 'guzheng', leadVol: 0.13, counterVol: 0.05,
      pluck: [-1, -1, -1, 2, -1, -1, -1, -1], pluckOct: 12, pluckVol: 0.024,
      bass: [0, -1, -1, -1, -1, -1, -1, -1], padVol: 0.026, celloPadVol: 0,
      bell: [-1, -1, -1, -1, -1, -1, 3, -1], bellVol: 0.018,
      harmonicSteps: [0]
    },
    battle: { // 战斗 D羽 144bpm：二胡滑音 + 琵琶急轮指 + 鼓乐/小锣/编钟
      bpm: 144, bars: 8, vol: 0.9, scaleName: 'D羽五声', scale: D_YU,
      chords: YU_CHORDS,
      melody: [
        [0, 74, 1, 'slide'], [2, 74, 1], [4, 77, 2, 'slide'], [8, 74, 1], [10, 72, 1], [12, 69, 3],
        [16, 74, 1, 'slide'], [18, 74, 1], [20, 79, 2, 'slide'], [24, 77, 2], [28, 74, 3],
        [32, 74, 1, 'slide'], [34, 72, 1], [36, 72, 2, 'slide'], [40, 69, 2], [44, 67, 2], [47, 69, 1],
        [48, 77, 2, 'slide'], [52, 74, 2], [56, 69, 8, 'slide']],
      counter: [
        [0, 62, 4, 'tremolo'], [8, 65, 4, 'tremolo'], [16, 62, 4, 'tremolo'], [24, 67, 4, 'tremolo'],
        [32, 62, 4, 'tremolo'], [40, 60, 4, 'tremolo'], [48, 65, 4, 'tremolo'], [56, 62, 8, 'tremolo']],
      lead: 'erhu', counterLead: 'pipa', leadVol: 0.09, counterVol: 0.05,
      pluck: [0, 2, 1, 2, 0, 2, 3, 2], pluckOct: 12, pluckVol: 0.04,
      tremoloSteps: [0, 2, 4, 6],
      bass: [0, -1, 0, -1, 0, -1, 1, -1], padVol: 0.014, celloPadVol: 0,
      bell: [2, -1, -1, -1, 3, -1, -1, -1], bellVol: 0.03,
      drum: [2, 1, 3, 1, 2, 1, 4, 1] // 堂鼓/梆子/板鼓/小锣：中国鼓乐型
    },
    lake: { // 西湖 D宫 60bpm：古筝上下滑音 + 笛子 + 编钟 + 水声
      bpm: 60, bars: 8, vol: 0.8, scaleName: 'D宫五声', scale: D_GONG,
      chords: GONG_CHORDS,
      melody: [
        [0, 74, 6], [14, 71, 4], [24, 69, 6], [40, 71, 4], [50, 74, 12]],
      counter: [
        [8, 78, 5, 'trill'], [32, 76, 5, 'trill'], [52, 81, 6, 'trill']],
      lead: 'guzheng', counterLead: 'dizi', leadVol: 0.085, counterVol: 0.038,
      pluck: [-1, 2, -1, 3, -1, 2, -1, -1], pluckOct: 12, pluckVol: 0.034,
      bass: [0, -1, -1, -1, -1, -1, -1, -1], padVol: 0.03, celloPadVol: 0,
      bell: [3, -1, -1, -1, -1, -1, 2, -1], bellVol: 0.028,
      harmonicSteps: [2],
      gliss: true, glissEvery: 2, glissScale: [0, 2, 4, 7, 9, 12, 14, 16], water: true
    },
    intro: { // 引导 trailer D宫 112bpm/8小节欢快国风：古筝领奏+笛子对位+琵琶轮指+鼓点（原创）
      bpm: 112, bars: 8, vol: 0.9, scaleName: 'D宫五声', scale: D_GONG,
      style: 'trailer-cheerful', echo: 0.16,
      chords: GONG_CHORDS,
      melody: [ // 古筝：跳跃欢快的原创动机，句尾滑音感长音
        [0, 74, 2], [2, 76, 1], [3, 78, 2], [6, 76, 1], [8, 81, 3, 'sustain'], [12, 78, 2], [14, 76, 1],
        [16, 74, 2], [18, 71, 1], [19, 74, 2], [22, 76, 1], [24, 78, 4, 'sustain'], [28, 76, 2], [30, 74, 1],
        [32, 78, 2], [34, 81, 1], [35, 83, 2], [38, 81, 1], [40, 78, 3], [44, 76, 2], [46, 78, 1],
        [48, 81, 2], [50, 78, 1], [51, 76, 2], [54, 74, 1], [56, 71, 3], [60, 74, 4, 'harmonic']],
      counter: [ // 笛子：高音区轻快对位颤音
        [4, 86, 3, 'trill'], [20, 83, 3, 'trill'], [36, 86, 3, 'trill'], [52, 81, 5, 'trill']],
      lead: 'guzheng', counterLead: 'dizi', leadVol: 0.08, counterVol: 0.04,
      pluck: [0, 2, 1, 2, 0, 2, 3, 2], pluckOct: 12, pluckVol: 0.036,
      tremoloSteps: [0, 4],
      bass: [0, -1, 0, -1, 1, -1, 0, -1], padVol: 0.015, celloPadVol: 0,
      bell: [2, -1, -1, -1, 3, -1, -1, -1], bellVol: 0.026,
      drum: [2, 0, 1, 1, 2, 0, 1, 3], // 堂鼓/梆子/小锣欢快鼓点
      gliss: true, glissEvery: 2, glissVol: 0.04, glissScale: [0, 2, 4, 7, 9, 12, 14, 16]
    }
  };
  var state = {}; // 每曲调度状态 {step, nextTime}
  Object.keys(TRACKS).forEach(function (k) { state[k] = { step: 0, nextTime: 0 }; });

  /* ---------- 合成音色（中国乐器技法） ---------- */
  function celloPad(dest, midi, t, dur, vol) { // 大提琴仅铺底：低音长音、慢起慢收
    var o = ctx.createOscillator(), o2 = ctx.createOscillator();
    var f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = hz(midi);
    o2.type = 'triangle'; o2.frequency.value = hz(midi) * 2;
    var vib = ctx.createOscillator(), vibG = ctx.createGain();
    vib.frequency.value = 4.6; vibG.gain.value = hz(midi) * 0.004;
    vib.connect(vibG); vibG.connect(o.frequency);
    f.type = 'lowpass'; f.Q.value = 0.7; f.frequency.value = 620;
    var a = Math.min(0.5, dur * 0.35);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - 0.4));
    g.gain.linearRampToValueAtTime(0, t + dur);
    var g2 = ctx.createGain(); g2.gain.value = 0.18;
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o2.start(t); vib.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    markInstrument('celloPad');
  }
  function pluckTone(dest, midi, t, vol, kind, bright, light) { // 拨弦基元（琵琶/古筝共用不同亮度）
    var o = ctx.createOscillator(), o2 = ctx.createOscillator();
    var g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.setValueAtTime(hz(midi) * 1.004, t);
    o.frequency.exponentialRampToValueAtTime(hz(midi), t + 0.03); // 拨弦音头微降
    o2.type = 'square'; o2.frequency.value = hz(midi) * 2;
    var g2 = ctx.createGain(); g2.gain.value = light ? 0 : (bright ? 0.16 : 0.07);
    f.type = 'lowpass'; f.frequency.value = bright ? 3800 : 2600;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o2.start(t); o.stop(t + 0.6); o2.stop(t + 0.6);
    markInstrument(kind || 'pluck');
  }
  function pipa(dest, midi, t, dur, vol, ornament) { // 琵琶：挑拨；tremolo=轮指（快速连续拨弦）
    if (ornament === 'tremolo') {
      markTechnique('pipaTremolo');
      var n = Math.max(4, Math.min(10, Math.round(dur / 0.07)));
      for (var i = 0; i < n; i++) {
        var tt = t + (dur * 0.92) * i / n;
        var env = 0.72 + 0.28 * Math.sin(Math.PI * i / Math.max(1, n - 1)); // 轮指渐强渐弱
        pluckTone(dest, midi, tt, vol * env, 'pipa', true, true);
      }
    } else {
      pluckTone(dest, midi, t, vol * 1.25, 'pipa', true);
    }
  }
  function pad(dest, midi, t, dur, vol) { // 五声长音铺底：双正弦微失谐
    [-4, 4].forEach(function (det) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = hz(midi); o.detune.value = det;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(g); g.connect(dest);
      o.start(t); o.stop(t + dur + 0.05);
    });
    markInstrument('pad');
  }
  function bassNote(dest, midi, t, dur, vol) { // 低音拨弦（古琴/低音琵琶感）
    var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = hz(midi - 12);
    f.type = 'lowpass'; f.frequency.value = 520;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    markInstrument('bassPluck');
  }
  function erhu(dest, midi, t, dur, vol, ornament) { // 二胡：滑音入 + 强揉弦 + 弓毛噪声
    if (ornament === 'slide') markTechnique('erhuSlide');
    var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth';
    var slideFrom = ornament === 'slide' ? midi - 3 : midi - 1;
    o.frequency.setValueAtTime(hz(slideFrom), t);
    o.frequency.exponentialRampToValueAtTime(hz(midi), t + Math.min(0.16, dur * 0.45));
    var vib = ctx.createOscillator(), vibG = ctx.createGain();
    vib.frequency.value = 6; vibG.gain.setValueAtTime(0, t);
    vibG.gain.linearRampToValueAtTime(hz(midi) * 0.013, t + Math.min(0.3, dur * 0.6));
    vib.connect(vibG); vibG.connect(o.frequency);
    f.type = 'bandpass'; f.frequency.value = hz(midi) * 2.2; f.Q.value = 1.1;
    var a = Math.min(0.08, dur * 0.3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - 0.08));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); f.connect(g); g.connect(dest);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    // 弓毛擦弦声
    var n = noise(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    nf.type = 'bandpass'; nf.frequency.value = hz(midi) * 3; nf.Q.value = 0.8;
    ng.gain.setValueAtTime(vol * 0.1, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.5));
    n.connect(nf); nf.connect(ng); ng.connect(dest);
    n.start(t); n.stop(t + Math.min(dur, 0.5) + 0.05);
    markInstrument('erhu');
  }
  function harmonicTone(dest, midi, t, dur, vol, kind) { // 泛音：清亮正弦分音列、长衰减
    markTechnique(kind === 'guqin' ? 'guqinHarmonic' : 'guzhengHarmonic');
    [[12, 1], [19, 0.42], [24, 0.22]].forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = hz(midi + p[0]);
      var life = Math.min(2.6, Math.max(1.2, dur + 0.8));
      g.gain.setValueAtTime(vol * p[1], t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + life);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + life + 0.05);
    });
    markInstrument(kind);
  }
  function guzheng(dest, midi, t, dur, vol, ornament) { // 古筝：亮拨弦+泛音尾；harmonic=纯泛音；sustain=摇指续音（长音领奏不衰减成哑音）
    if (ornament === 'harmonic') { harmonicTone(dest, midi - 12, t, dur, vol * 0.8, 'guzheng'); return; }
    pluckTone(dest, midi, t, vol * 1.5, 'guzheng', true);
    if (ornament === 'sustain' && dur > 0.9) {
      markTechnique('guzhengSustain');
      for (var rt = t + 0.85, k = 1; rt < t + dur - 0.25; rt += 0.85, k++) {
        pluckTone(dest, midi, rt, vol * Math.max(0.34, 0.78 - k * 0.11), 'guzheng', true, true);
      }
    }
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = hz(midi + 12);
    g.gain.setValueAtTime(vol * 0.32, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(2.2, dur + 0.8));
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + Math.min(2.3, dur + 0.9));
  }
  function glissando(dest, baseMidi, t, vol, scale, down) { // 古筝滑音：五声音阶扫弦（上下行）
    markTechnique(down ? 'guzhengGlissDown' : 'guzhengGlissUp');
    var ivs = down ? scale.slice().reverse() : scale;
    ivs.forEach(function (iv, i) {
      pluckTone(dest, baseMidi + iv, t + i * 0.042, vol * (0.65 + i * 0.055), 'guzheng', true);
    });
  }
  function guqin(dest, midi, t, dur, vol, ornament) { // 古琴：散音长衰减；harmonic=泛音；slide=走手滑音
    if (ornament === 'harmonic') { harmonicTone(dest, midi, t, dur, vol * 0.75, 'guqin'); return; }
    if (ornament === 'slide') markTechnique('guqinSlide');
    var o = ctx.createOscillator(), o2 = ctx.createOscillator();
    var g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.setValueAtTime(hz(ornament === 'slide' ? midi - 2 : midi), t);
    o.frequency.exponentialRampToValueAtTime(hz(midi), t + Math.min(0.5, dur * 0.4));
    o.frequency.exponentialRampToValueAtTime(hz(midi - 0.6), t + Math.max(1.6, dur)); // 走手余韵
    o2.type = 'sine'; o2.frequency.value = hz(midi) * 2;
    var g2 = ctx.createGain(); g2.gain.value = 0.22;
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(1.8, dur));
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o2.start(t);
    o.stop(t + Math.max(1.9, dur + 0.1)); o2.stop(t + Math.max(1.9, dur + 0.1));
    markInstrument('guqin');
  }
  function dizi(dest, midi, t, dur, vol, ornament) { // 笛子：气声+揉弦；trill=颤音，vibrato=长音深揉弦
    if (ornament === 'trill') markTechnique('diziTrill');
    if (ornament === 'vibrato') markTechnique('diziVibrato');
    var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = hz(midi);
    o2.type = 'triangle'; o2.frequency.value = hz(midi) * 2;
    var g2 = ctx.createGain(); g2.gain.value = 0.12;
    var vib = ctx.createOscillator(), vibG = ctx.createGain();
    vib.frequency.value = ornament === 'trill' ? 9.5 : ornament === 'vibrato' ? 5.1 : 5.6;
    // 颤音幅度约半音上下交替；长音揉弦（vibrato）渐入加深、浪漫叙事感
    vibG.gain.setValueAtTime(0, t);
    vibG.gain.linearRampToValueAtTime(
      hz(midi) * (ornament === 'trill' ? 0.03 : ornament === 'vibrato' ? 0.013 : 0.008),
      t + Math.min(ornament === 'vibrato' ? 0.7 : 0.25, dur * 0.45));
    vib.connect(vibG); vibG.connect(o.frequency); vibG.connect(o2.frequency);
    var a = Math.min(0.09, dur * 0.35);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - 0.07));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest);
    o.start(t); o2.start(t); vib.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    // 笛膜气声
    var n = noise(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    nf.type = 'bandpass'; nf.frequency.value = hz(midi) * 2; nf.Q.value = 1.4;
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(vol * 0.16, t + a);
    ng.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(nf); nf.connect(ng); ng.connect(dest);
    n.start(t); n.stop(t + dur + 0.05);
    markInstrument('dizi');
  }
  function xiao(dest, midi, t, dur, vol, ornament) { // 洞箫：低回气声+慢揉弦+滑音入，观景叙事主线（比笛子低沉空灵）
    if (ornament === 'vibrato') markTechnique('xiaoVibrato');
    var o = ctx.createOscillator(), o2 = ctx.createOscillator();
    var f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(hz(midi - 1.5), t);
    o.frequency.exponentialRampToValueAtTime(hz(midi), t + Math.min(0.42, dur * 0.3));
    o2.type = 'sine'; o2.frequency.value = hz(midi) * 2;
    var g2 = ctx.createGain(); g2.gain.value = 0.07;
    var vib = ctx.createOscillator(), vibG = ctx.createGain();
    vib.frequency.value = 4.4;
    vibG.gain.setValueAtTime(0, t);
    vibG.gain.linearRampToValueAtTime(hz(midi) * 0.011, t + Math.min(0.9, dur * 0.5));
    vib.connect(vibG); vibG.connect(o.frequency);
    f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.6;
    var a = Math.min(0.32, dur * 0.35);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - 0.35));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o2.start(t); vib.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    var n = noise(), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); // 箫口气声
    nf.type = 'bandpass'; nf.frequency.value = hz(midi) * 2.6; nf.Q.value = 0.9;
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(vol * 0.22, t + a);
    ng.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(nf); nf.connect(ng); ng.connect(dest);
    n.start(t); n.stop(t + dur + 0.05);
    markInstrument('xiao');
  }
  function birdChirp(dest, t, vol, seed) { // 飞鸟叫声：正弦啁啾音节 2-4 声，频率上滑下转（背景层）
    markTechnique('birdChirp');
    var syllables = 2 + (seed % 3), base = 2500 + (seed % 5) * 260;
    for (var i = 0; i < syllables; i++) {
      var st = t + i * 0.17, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base, st);
      o.frequency.exponentialRampToValueAtTime(base * 1.32, st + 0.045);
      o.frequency.exponentialRampToValueAtTime(base * 0.92, st + 0.11);
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(vol, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.13);
      o.connect(g); g.connect(dest); o.start(st); o.stop(st + 0.16);
    }
    markInstrument('bird');
  }
  function childLaugh(dest, t, vol, seed) { // 孩童玩乐笑声：双童声共振峰短促「哈」声串（背景层，压低音量）
    markTechnique('childLaugh');
    [0, 0.23].forEach(function (off, voice) {
      var base = voice ? 660 : 780, bursts = 4 + ((seed + voice) % 3);
      for (var i = 0; i < bursts; i++) {
        var st = t + off + i * 0.16, f0 = base * (1 - i * 0.045);
        var o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0 * 1.18, st);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.86, st + 0.09);
        bp.type = 'bandpass'; bp.frequency.value = voice ? 1150 : 1350; bp.Q.value = 1.6;
        g.gain.setValueAtTime(0, st);
        g.gain.linearRampToValueAtTime(vol * (voice ? 0.75 : 1), st + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.11);
        o.connect(bp); bp.connect(g); g.connect(dest);
        o.start(st); o.stop(st + 0.14);
      }
    });
    markInstrument('childLaugh');
  }
  function bianzhong(dest, midi, t, vol) { // 编钟：非谐分音列、余音悠长
    markTechnique('bianzhong');
    [[1, 1, 2.4], [2.02, 0.55, 1.7], [2.74, 0.34, 1.15], [3.76, 0.2, 0.8], [5.4, 0.1, 0.45]]
      .forEach(function (p) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = hz(midi) * p[0];
        g.gain.setValueAtTime(vol * p[1], t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + p[2] + 0.05);
      });
    markInstrument('bianzhong');
  }
  var noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; return src;
  }
  function drum(dest, kind, t, vol) { // 中国打击乐：2堂鼓 1梆子 3小锣 4板鼓
    markTechnique('chineseDrum');
    if (kind === 2) { // 堂鼓沉击
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(165, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.22);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.36);
      var n = noise(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
      nf.type = 'lowpass'; nf.frequency.value = 700;
      ng.gain.setValueAtTime(vol * 0.35, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      n.connect(nf); nf.connect(ng); ng.connect(dest); n.start(t); n.stop(t + 0.1);
    } else if (kind === 3) { // 小锣：金属分音 + 高频噪声
      [1240, 1860, 2630, 3520].forEach(function (fr, i) {
        var oo = ctx.createOscillator(), gg = ctx.createGain();
        oo.type = 'sine'; oo.frequency.value = fr;
        gg.gain.setValueAtTime(vol * (0.32 - i * 0.06), t);
        gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.55 - i * 0.08);
        oo.connect(gg); gg.connect(dest); oo.start(t); oo.stop(t + 0.6);
      });
      var n3 = noise(), f3 = ctx.createBiquadFilter(), g3 = ctx.createGain();
      f3.type = 'highpass'; f3.frequency.value = 4200;
      g3.gain.setValueAtTime(vol * 0.22, t);
      g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      n3.connect(f3); f3.connect(g3); g3.connect(dest); n3.start(t); n3.stop(t + 0.32);
    } else { // 梆子(1)/板鼓(4)：木质短击，板鼓更高更脆
      var base = kind === 4 ? 1180 : 860;
      var o1 = ctx.createOscillator(), g1 = ctx.createGain();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(base, t);
      o1.frequency.exponentialRampToValueAtTime(base * 0.62, t + 0.045);
      g1.gain.setValueAtTime(vol * 0.7, t);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o1.connect(g1); g1.connect(dest); o1.start(t); o1.stop(t + 0.09);
      var n1 = noise(), f1 = ctx.createBiquadFilter(), ng1 = ctx.createGain();
      f1.type = 'bandpass'; f1.frequency.value = base * 2.1; f1.Q.value = 1.2;
      ng1.gain.setValueAtTime(vol * 0.4, t);
      ng1.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      n1.connect(f1); f1.connect(ng1); ng1.connect(dest); n1.start(t); n1.stop(t + 0.07);
    }
    markInstrument('drum' + kind);
  }
  var LEADS = { dizi: dizi, xiao: xiao, erhu: erhu, guzheng: guzheng, guqin: guqin, pipa: pipa };

  /* ---------- 调度器（lookahead，只调度正在发声/淡出的曲目） ---------- */
  function scheduleTrack(name) {
    var tr = TRACKS[name], st = state[name], dest = gains[name];
    var stepDur = 60 / tr.bpm / 2; // 八分音符
    var totalSteps = tr.bars * 8;
    if (st.nextTime < ctx.currentTime - stepDur * 2) {
      // 刚切入/严重落后（低帧率）：时间对齐到现在，但保留 step 继续推进，
      // 不重置回小节头——否则慢曲在卡顿下永远只重复小节第一拍。
      st.nextTime = ctx.currentTime + 0.06;
    }
    while (st.nextTime < ctx.currentTime + 0.35) {
      var s = st.step, t = st.nextTime;
      var bar = Math.floor(s / 8) % tr.bars, inBar = s % 8;
      var chord = tr.chords[bar];
      if (inBar === 0) {
        chord.forEach(function (m) { pad(dest, m, t, stepDur * 8.4, tr.padVol); });
        if (tr.celloPadVol) celloPad(dest, chord[0] - 12, t, stepDur * 8.2, tr.celloPadVol);
      }
      var pi = tr.pluck[inBar];
      if (pi >= 0) {
        if (tr.tremoloSteps && tr.tremoloSteps.indexOf(inBar) >= 0) {
          pipa(dest, chord[pi] + tr.pluckOct, t, stepDur * 1.9, tr.pluckVol, 'tremolo');
        } else {
          pipa(dest, chord[pi] + tr.pluckOct, t, stepDur, tr.pluckVol);
        }
      }
      var bi = tr.bass[inBar];
      if (bi >= 0) bassNote(dest, chord[bi], t, stepDur * 1.8, 0.085);
      tr.melody.forEach(function (n) {
        if (n[0] === s) (LEADS[tr.lead] || dizi)(dest, n[1], t, stepDur * n[2] * 0.96, tr.leadVol, n[3]);
      });
      if (tr.counter) tr.counter.forEach(function (n) {
        if (n[0] === s) (LEADS[tr.counterLead] || pipa)(dest, n[1], t, stepDur * n[2] * 0.95, tr.counterVol, n[3]);
      });
      if (tr.bell && tr.bell[inBar] >= 0) bianzhong(dest, chord[tr.bell[inBar]] + 24, t, tr.bellVol);
      if (tr.drum && tr.drum[inBar]) drum(dest, tr.drum[inBar], t, tr.drum[inBar] === 2 ? 0.32 : 0.2);
      if (tr.harmonicSteps && tr.harmonicSteps.indexOf(inBar) >= 0) {
        harmonicTone(dest, chord[2], t, stepDur * 4, 0.045, tr.lead === 'guqin' ? 'guqin' : 'guzheng');
      }
      if (tr.gliss && inBar === 0 && bar % (tr.glissEvery || 2) === 0) {
        // 上下行交替：上行扫弦与下行收束轮换
        st.glissCount = (st.glissCount || 0) + 1;
        var down = st.glissCount % 2 === 0;
        glissando(dest, chord[0] + 12, t, tr.glissVol || 0.042, tr.glissScale, down);
      }
      st.step = (s + 1) % totalSteps;
      st.nextTime += stepDur;
    }
  }
  var ambienceAt = { bird: 0, laugh: 0 };
  function scheduler() {
    if (!ctx || muted) return;
    Object.keys(TRACKS).forEach(function (name) {
      if (name === current || gains[name].gain.value > 0.003) scheduleTrack(name);
    });
    /* 观景背景声景按墙钟调度（飞鸟约每 4 秒、孩童笑声约每 11 秒）：
       不依赖慢曲 step 推进，低帧/切入后也及时入场，随 vista 增益淡化 */
    var tr = TRACKS[current];
    if (tr && tr.ambience) {
      var now = ctx.currentTime;
      if (now >= ambienceAt.bird) {
        birdChirp(gains[current], now + 0.05, tr.ambience.birdVol, Math.floor(now * 7) % 97);
        ambienceAt.bird = now + 3.6 + (Math.floor(now * 13) % 5) * 0.7;
      }
      if (now >= ambienceAt.laugh) {
        childLaugh(gains[current], now + 0.05, tr.ambience.laughVol, Math.floor(now * 11) % 89);
        ambienceAt.laugh = now + 10.5 + (Math.floor(now * 17) % 4) * 1.3;
      }
    }
  }

  /* ---------- 场景判定与切换 ---------- */
  function desiredTrack() {
    try {
      var lg = document.getElementById('loadingGate');
      if (lg && !lg.hidden) return lg.dataset.new === '1' ? 'intro' : 'town'; // 第49轮 载入页配乐
      var ob = document.getElementById('onboarding');
      if (ob && !ob.hidden) return 'intro'; // 第47轮 引导 trailer 专属欢快国风曲（全程）
      var w = window.__world;
      // 第47轮 观景音乐修复：vistaActive 为主判据，__vista()/观景浮层为兜底，
      // 任一成立即切 vista；且切入时从乐句头重启（见 setTrack），箫声立即入场——
      // 旧版不重启 step，观景曲旋律稀疏（每 16 格一记），切入后最长约 10 秒
      // 只有铺底/编钟，与城镇同为笛子+古筝，听感像没切换。
      if (w && w.vistaActive) return 'vista';                    // 登高观景/湖心亭休息/新手巡游
      if (window.__vista && window.__vista()) return 'vista';
      var vo = document.querySelector('.vistaOverlay');
      if (vo && !vo.hidden) return 'vista';
      var bc = document.getElementById('battleCanvas');
      if (bc && bc.classList.contains('on')) return 'battle';    // 战斗鼓乐
      var zone = w && w.zoneName ? w.zoneName() : 'town';
      if (zone === 'wild') return 'wild';
      if (zone === 'home' || zone === 'playerInside') return 'home'; // 小家/后院古琴
      if (zone === 'town' && window.__hero && window.__lake) {   // 西湖边古筝+水声
        var p = window.__hero.position, L = window.__lake;
        var dx = (p.x - L.x) / (L.rx + 7), dz = (p.z - L.z) / (L.rz + 7);
        if (dx * dx + dz * dz < 1) return 'lake';
      }
    } catch (e) {}
    return 'town'; // 城镇/室内
  }
  function setTrack(name, fadeSec) {
    if (!TRACKS[name]) return;
    var changed = name !== current;
    current = name;
    if (!ctx) return;
    if (changed) { // 切曲从乐句头重启：主旋律立即入场（观景箫声/城镇古筝不再等半首）
      ambienceAt.bird = ctx.currentTime + 0.8;   // 观景切入约 1 秒飞鸟先鸣
      ambienceAt.laugh = ctx.currentTime + 2.6;  // 孩童笑声随后轻轻入场
      state[name].step = 0;
      state[name].nextTime = ctx.currentTime + 0.06;
      state[name].glissCount = 0;
    }
    var t = ctx.currentTime;
    var fade = fadeSec == null ? (name === 'vista' ? 1.2 : 1.8) : fadeSec;
    Object.keys(TRACKS).forEach(function (k) {
      var g = gains[k].gain, target = (k === name && !muted) ? TRACKS[k].vol : 0;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(target, t + fade);
    });
    if (changed) scheduler();
  }
  function poll() { var d = desiredTrack(); if (d !== current) setTrack(d); }

  /* ---------- 启动（首次交互）与静音 ---------- */
  function ensureCtx() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.55; // 总音量适中
    var comp = ctx.createDynamicsCompressor();
    // 轻回声（观景悠扬感，全局少量）
    var delay = ctx.createDelay(1); delay.delayTime.value = 0.28;
    var fb = ctx.createGain(); fb.gain.value = 0.22;
    var wet = ctx.createGain(); wet.gain.value = 0.12;
    master.connect(comp); comp.connect(ctx.destination);
    master.connect(delay); delay.connect(fb); fb.connect(delay);
    delay.connect(wet); wet.connect(comp);
    Object.keys(TRACKS).forEach(function (k) {
      gains[k] = ctx.createGain(); gains[k].gain.value = 0; gains[k].connect(master);
      // 第46轮 专属回声：观景长回声空灵、城镇轻回声浪漫（随曲增益淡化）
      if (TRACKS[k].echo) {
        var ed = ctx.createDelay(1.2); ed.delayTime.value = k === 'vista' ? 0.46 : 0.32;
        var efb = ctx.createGain(); efb.gain.value = k === 'vista' ? 0.38 : 0.26;
        var ewet = ctx.createGain(); ewet.gain.value = TRACKS[k].echo;
        var ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 2400;
        gains[k].connect(ed); ed.connect(ef); ef.connect(efb); efb.connect(ed);
        ed.connect(ewet); ewet.connect(master);
      }
    });
    // 西湖水声：滤波噪声循环，增益随 lake 曲增益（接在 lake gain 之后自动淡化）
    var wn = noise(), wf = ctx.createBiquadFilter(), wg = ctx.createGain();
    wf.type = 'lowpass'; wf.frequency.value = 520;
    wg.gain.value = 0.05;
    var lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    lfo.frequency.value = 0.13; lfoG.gain.value = 0.025;
    lfo.connect(lfoG); lfoG.connect(wg.gain);
    wn.connect(wf); wf.connect(wg); wg.connect(gains.lake);
    wn.start(); lfo.start();
    started = true;
    current = desiredTrack();
    setTrack(current, 2.2); // 首次淡入
    schedTimer = setInterval(scheduler, 90);
    scheduler();
  }
  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(LS_KEY, muted ? '1' : '0'); } catch (e) {}
    updateBtn();
    if (!muted) ensureCtx();
    if (ctx) setTrack(current, 0.5);
  }
  var btn = null;
  function updateBtn() {
    if (!btn) return;
    btn.textContent = muted ? '🔇 音乐' : '🎵 音乐';
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.title = muted ? '开启背景音乐 (M)' : '静音背景音乐 (M)';
  }
  function mountBtn() {
    var header = document.querySelector('header');
    if (!header || document.getElementById('musicBtn')) return;
    btn = document.createElement('button');
    btn.id = 'musicBtn'; btn.type = 'button';
    btn.addEventListener('click', function () { setMuted(!muted); });
    var wallet = header.querySelector('.wallet');
    if (wallet) header.insertBefore(btn, wallet); else header.appendChild(btn);
    updateBtn();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (!muted) ensureCtx(); }, { passive: true });
  });
  window.addEventListener('keydown', function (e) {
    if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      var tag = (document.activeElement || {}).tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') setMuted(!muted);
    }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountBtn);
  else mountBtn();
  pollTimer = setInterval(poll, 200); // 第47轮 场景判定 400→200ms，观景切换更跟手

  /* ---------- 风格审计（深测/调试：五声骨架与技法配置） ---------- */
  function trackInfo() {
    var out = {};
    Object.keys(TRACKS).forEach(function (k) {
      var tr = TRACKS[k], pcs = {}, techniques = {};
      function addPc(m) { pcs[((m % 12) + 12) % 12] = true; }
      tr.chords.forEach(function (c) { c.forEach(addPc); });
      tr.melody.concat(tr.counter || []).forEach(function (n) {
        addPc(n[1]);
        if (n[3]) techniques[n[3]] = true;
      });
      if (tr.tremoloSteps) techniques.pipaTremolo = true;
      if (tr.gliss) techniques.guzhengGliss = true;
      if (tr.harmonicSteps) techniques.harmonic = true;
      if (tr.bell) techniques.bianzhong = true;
      if (tr.drum) techniques.chineseDrum = true;
      var inst = {};
      inst[tr.lead] = true; if (tr.counterLead) inst[tr.counterLead] = true;
      if (tr.pluck && tr.pluck.some(function (p) { return p >= 0; })) inst.pipa = true;
      if (tr.bell) inst.bianzhong = true;
      if (tr.drum) inst.chineseDrum = true;
      if (tr.celloPadVol) inst.celloPad = true;
      if (tr.ambience) { inst.bird = true; inst.childLaugh = true;
        techniques.birdChirp = true; techniques.childLaugh = true; }
      var melLens = tr.melody.map(function (n) { return n[2]; });
      out[k] = {
        bpm: tr.bpm, bars: tr.bars, style: tr.style || 'standard', echo: tr.echo || 0,
        instruments: Object.keys(inst).sort(),
        melodyNotes: tr.melody.length,
        melodyAvgLen: +(melLens.reduce(function (a, b) { return a + b; }, 0) / melLens.length).toFixed(2),
        scaleName: tr.scaleName, scale: tr.scale.slice(),
        pitchClasses: Object.keys(pcs).map(Number).sort(function (a, b) { return a - b; }),
        pentatonic: Object.keys(pcs).every(function (pc) { return tr.scale.indexOf(+pc) >= 0; }),
        lead: tr.lead, counterLead: tr.counterLead,
        celloRole: tr.celloPadVol ? 'pad' : 'none',
        techniques: Object.keys(techniques).sort(),
        drumPattern: tr.drum ? tr.drum.slice() : null,
        ambience: tr.ambience ? { birdSteps: tr.ambience.birdSteps.slice(),
          laughSteps: tr.ambience.laughSteps.slice() } : null
      };
    });
    return out;
  }

  /* 测试/调试接口 */
  window.__music = {
    get started() { return started; },
    get muted() { return muted; },
    get current() { return current; },
    get ctxState() { return ctx ? ctx.state : 'none'; },
    get notes() { return notesScheduled; },
    gains: function () {
      var o = {}; Object.keys(gains).forEach(function (k) { o[k] = +gains[k].gain.value.toFixed(3); });
      return o;
    },
    tracks: Object.keys(TRACKS),
    trackInfo: trackInfo,
    stats: function () {
      return {
        instruments: JSON.parse(JSON.stringify(instrumentStats)),
        techniques: JSON.parse(JSON.stringify(techniqueStats))
      };
    },
    desired: desiredTrack,
    setTrack: setTrack, setMuted: setMuted, ensure: ensureCtx,
    startIntro: function () { // 第49轮 trailer 开始即播：交互手势内调用，intro 从乐句头同步入场
      if (muted) return false;
      ensureCtx();
      if (ctx && ctx.state === 'suspended') ctx.resume();
      current = 'intro'; setTrack('intro', 0.35); scheduler();
      return started;
    }
  };
})();
