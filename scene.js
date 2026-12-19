/* Coordinates use metres, with north along negative Z. */
/* planner.html 导出的 city-data.js 里 config 在此合并进 GAME_CONFIG，数值调参才生效 */
(function(){const c=window.CITY_DATA&&window.CITY_DATA.config;if(!c)return;
  window.GAME_CONFIG=window.GAME_CONFIG||{};const g=window.GAME_CONFIG;
  for(const k of ['npcWalkers','streetAnimals','fallingLeaves','groundLeaves','flowerCarpet'])
    if(typeof c[k]==='number')g[k]=c[k];
  const f=c.farming||{};g.growth=g.growth||{};g.rewards=g.rewards||{};
  if(typeof f.riceHours==='number')g.growth.riceHours=f.riceHours;
  if(typeof f.flowerHours==='number')g.growth.flowerHours=f.flowerHours;
  if(typeof f.fishHours==='number')g.growth.fishHours=f.fishHours;
  if(typeof f.riceMeals==='number')g.rewards.riceMeals=f.riceMeals;
  if(typeof f.fishYield==='number')g.rewards.fishCount=f.fishYield;
  if(typeof f.fishAttackBonusPct==='number')g.rewards.fishAtkBonus=f.fishAttackBonusPct;
  if(typeof f.flowerVisitorChance==='number')g.rewards.visitorMealChance=f.flowerVisitorChance;
})();
function createRealm(canvas, bindings) {
  const T = THREE, renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',stencil:false});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  // 性能自适应（第29轮 30fps 预算定版）：目标稳定 30fps 即可，多出的帧预算
  // 全部换画质——pixelRatio 上限 1.5→1.75（树冠/立面更锐）、降级阈值
  // 45→26fps（稳定 30 不降档）、升档阈值 57→40fps（有 33% 余量才升，
  // 防 30-40 区间反复升降）。降级顺序树木最后：阴影→fx 粒子→pixelRatio
  // （下限 1.0，不再降到 0.75 糊屏）→树面数预算；升档反之先恢复树预算。
  const perf={pr:Math.min(devicePixelRatio||1,1.75),prMax:Math.min(devicePixelRatio||1,1.75),
    fps:60,ema:16.7,acc:0,frames:0,cool:0,shadow:1024,fx:1,shadowLockUntil:0,draws:0,tris:0,
    targetFps:30,
    // 第15轮 近档树主 pass 面数预算：视锥内近档全几何面数上限（先于 pixelRatio 降级；
    // 14 单位内最近树永不降级，近景画质不降）。第23轮收紧 9M→6.5M（降档 5M→3.5M）：
    // 河岸樱花 95 万面/棵、间距 6.5 双岸成排，旧预算在河边可同时近档 8.4-8.9M 面
    // （无头模拟），是河边卡顿主因；配合区块细化（见树系统）最近树仍全几何。
    treeBudget:6500000,treeNearTris:0,treeNearChunks:0,nearR:28,
    // 树木三档 LOD：中档面数预算 = treeBudget×0.26（健康 1.7M，随近档预算同步降档；模拟最坏总树面数 +18% 封顶）
    midR:64,farR:88,treeMidTris:0,treeFarTris:0,treeMidChunks:0};
  window.__perf=perf;window.__renderer=renderer; // 诊断暴露（内存审计 renderer.info）
  /* ===== 第13轮 首载解析优化：数据分片（models3d 22MB + buildings 99MB base64）原为同步
     <script>，首帧前须全部解析（无头实测 LOAD 13.7s）。现改为首帧后按优先级顺序注入：
     models3d（主角/灵宠/NPC）→ buildings-2（住宅/商铺/亭/樱花，最可见）→ -0 枫 → -1 银杏/金叶
     → -3 koi 园林最后。顺序注入避免五片并行解析叠加卡顿；程序化城镇先渲染，GLB 渐进出现
     （原 GLTF parse 本就是异步 pop-in，玩法零改动）。分片文件本身未动（<50MB 规则同前）。 */
  const SHARD_FILES={models3d:['models3d-data-0.js'],b0:['buildings-data-0a.js','buildings-data-0b.js'],
    b1:['buildings-data-1a.js','buildings-data-1b.js'],b2:['buildings-data-2a.js','buildings-data-2b.js'],
    b3:['buildings-data-3.js']};
  const KEY_SHARD={maple:'b0',ginkgo:'b1',golden:'b1',bSiheyuan:'b2',bHouse:'b2',bShop:'b2',
    bPavilion:'b2',bZenhouse:'b2',bBlossom:'b2',bKoi:'b3'};
  const shardPromises={},shardDone=new Set(),shardWaiters={},pendingActors=new Set();
  function loadShard(name){
    if(shardPromises[name])return shardPromises[name];
    shardPromises[name]=new Promise(res=>{
      const t0=performance.now();
      const loadOne=src=>new Promise(r=>{const sc=document.createElement('script');sc.src=src;
        sc.onload=()=>r(true);sc.onerror=()=>{console.warn('shard failed',name,src);r(false)};
        document.head.appendChild(sc)});
      (async()=>{for(const src of SHARD_FILES[name])await loadOne(src)})().then(()=>{shardDone.add(name);
        console.log('shard loaded',name,Math.round(performance.now()-t0)+'ms','at',Math.round(performance.now())+'ms');
        (shardWaiters[name]||[]).forEach(f=>f());delete shardWaiters[name];
        if(name==='models3d'){pendingActors.forEach(p=>{if(p.parent&&p.userData.__rebuild)p.userData.__rebuild()});pendingActors.clear()}
        res(true)});});
    return shardPromises[name];
  }
  function whenShard(name,cb){if(shardDone.has(name))cb();else (shardWaiters[name]=shardWaiters[name]||[]).push(cb)}
  renderer.setPixelRatio(perf.pr);
  // RO 粉彩童话风：ACES 色调映射 + 饱和暖阳。原 CSS 全屏 filter(saturate1.14/contrast1.04/brightness1.02)
  // 已移除（每帧全屏合成 pass），色彩改在此补偿：曝光 1.16→1.22，昼夜公式与阳光饱和同步上调（见昼夜 animator）。
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.22;
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene = new T.Scene();
  window.__scene=scene; // 诊断暴露（第14轮近景/阴影审计，?audit 与无头核对用）
  scene.fog=new T.Fog(0xdfe8d8,82,205);
  let skyDome=null,skyClouds=null; // 第15轮：室内隐藏天空穹顶/云朵（晚霞窗+暖底色一致色温）
  // 粉彩天空穹顶（渐变）
  (function sky(){
    const c=document.createElement('canvas');c.width=16;c.height=256;
    const g=c.getContext('2d'),gr=g.createLinearGradient(0,0,0,256);
    gr.addColorStop(0,'#7ec8f0');gr.addColorStop(.45,'#b8e4f8');gr.addColorStop(.75,'#fdeeda');gr.addColorStop(1,'#fff3e0');
    g.fillStyle=gr;g.fillRect(0,0,16,256);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    const dome=new T.Mesh(new T.SphereGeometry(200,24,14),
      new T.MeshBasicMaterial({map:tex,side:T.BackSide,fog:false,depthWrite:false}));
    dome.renderOrder=-1;scene.add(dome);skyDome=dome;
    // 天空环境贴图（等距柱状）：供水面/釉面反射 RO 粉彩天空
    const ec=document.createElement('canvas');ec.width=512;ec.height=256;
    const eg=ec.getContext('2d'),egr=eg.createLinearGradient(0,0,0,256);
    egr.addColorStop(0,'#6ab8ec');egr.addColorStop(.42,'#b8e4f8');egr.addColorStop(.52,'#fff3dc');
    egr.addColorStop(.58,'#8aa873');egr.addColorStop(1,'#5c7f4a');
    eg.fillStyle=egr;eg.fillRect(0,0,512,256);
    eg.fillStyle='rgba(255,244,200,.95)';eg.beginPath();eg.arc(150,104,26,0,7);eg.fill();
    eg.fillStyle='rgba(255,255,255,.8)';
    for(const [x,y,r] of [[80,70,34],[300,52,44],[440,86,30],[210,96,24]]){
      eg.beginPath();eg.ellipse(x,y,r,r*.34,0,0,7);eg.fill();}
    const envTex=new T.CanvasTexture(ec);
    envTex.mapping=T.EquirectangularReflectionMapping;envTex.colorSpace=T.SRGBColorSpace;
    window.__skyEnv=envTex;
    // 云朵（共享单位球几何+材质，104 个小球合并为 1 个 InstancedMesh；透明材质走手动实例化）
    const cloudGeo=new T.SphereGeometry(1,10,8);
    const cloudMat=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.85,fog:false});
    const cloudMats=[];
    for(let i=0;i<26;i++){
      const a=Math.random()*6.28,r=90+Math.random()*70;
      const cx=Math.cos(a)*r,cy=34+Math.random()*26,cz=Math.sin(a)*r;
      for(let k=0;k<4;k++){const s=3+Math.random()*3.4;
        cloudMats.push(new T.Matrix4().compose(
          new T.Vector3(cx+k*3.4-5,cy+Math.random()*1.4,cz+Math.random()*2),
          new T.Quaternion(),new T.Vector3(s,s*.45,s)))}
    }
    const clouds=new T.InstancedMesh(cloudGeo,cloudMat,cloudMats.length);
    cloudMats.forEach((m,j)=>clouds.setMatrixAt(j,m));
    clouds.instanceMatrix.needsUpdate=true;clouds.frustumCulled=false;scene.add(clouds);skyClouds=clouds;
  })();
  const camera = new T.PerspectiveCamera(40,1,1.0,215);camera.position.set(4.6,11.5,17.5);camera.lookAt(0,1,2.1) /* 第43轮 相机初始位：防跟随失效时卡在原点地面里黑屏拉伸 */ /* 第39轮 near .15→1.0 深度精度↑6.7倍治共面闪烁，相机距主体~15不穿帮 */;
  const roots = {}, obstacles = [], landmarks = [], breakables = [], particles = [];
  const materials = new Map(), shapes = {}, keys = new Set(), held = new Map();
  let realm='town', actors, following=true, playerAngle=0, petAngle=0, clock=0, busy=false, motion=null, guide=null, vista=null;
  let hero, fox, rival, arenaSpecies=-1, targetPosition=null, petColor;
  const homes=new Map(),characters=[],npcs=[],foliage=[],interiorPets=[];let interiorReturn=null,doorLabel=null;
  window.__foliage=foliage;window.__roots=roots;
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  function group(parent,x=0,y=0,z=0){const o=new T.Group();parent.add(o);o.position.set(x,y,z);return o}
  /* ===== 第14轮 加载 pop-in 淡入：分片到达后 GLB 建筑/树木/NPC 原为整帧出现（pop）。
     registerFade 把材质 opacity 0→原值缓动淡入（depthWrite 保持，防透明排序穿帮），
     结束后恢复原 transparent/opacity。调用方须保证材质不与未淡入对象共享
     （建筑逐栋 clone、树木逐种 clone、NPC 每 parse 独立材质）。 */
  const popFades=[];
  function registerFade(mats,dur=.7,onDone){
    const list=[...new Set(mats)].filter(Boolean).map(mat=>({mat,op:mat.opacity,tr:mat.transparent}));
    if(!list.length){onDone&&onDone();return}
    for(const r of list){r.mat.transparent=true;r.mat.opacity=0}
    popFades.push({list,t0:clock,dur,onDone});
  }
  function updateFades(){
    for(let i=popFades.length-1;i>=0;i--){const f=popFades[i],u=(clock-f.t0)/f.dur;
      if(u>=1){for(const r of f.list){r.mat.opacity=r.op;r.mat.transparent=r.tr}
        popFades.splice(i,1);f.onDone&&f.onDone()}
      else{const e=1-(1-u)*(1-u);for(const r of f.list)r.mat.opacity=r.op*e}}
  }
  // 阴影代理材质（第14轮）：LOD 几何只投阴影、主 pass 不写色不写深度。
  // 近景全几何关 castShadow，阴影 pass 改画聚类 LOD（树 202万→2.7万面/棵、建筑同理）。
  const shadowProxyMat=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
  /* ===== 第16轮 贴图内存分级（近景不降）=====
     基线审计：贴图估算 902.8MB，24 张 2048（建筑 7 类×base/normal/metalRough，
     koi 1024）+ 地面 4096×3328。离线像素分析（models/webp GLB 原图）：
     normal 图近纯平（mean≈127,127,252、std≈1-3，无实际法线细节）、
     metalRough 低频（R≈255、G 粗糙度缓变、B≈0），两者占 2048 却不贡献近景细节。
     分级：base 主贴图近景保持 2048 原图；normal 上限 256、metalRough 上限 512；
     远距（>52）建筑 base 换 1024 副本、树 LOD 档换 512 副本（近档 1024 原图）；
     某类建筑全部远距时 dispose 高清 base 释放 VRAM（image 保留，回近自动重传）。
     GLB 贴图 anisotropy 原为 1（远距/掠射角糊+闪烁），主贴图升 8、副贴图 4，
     mip 链保持 LinearMipmapLinear。 */
  const maxAniso=renderer.capabilities.getMaxAnisotropy?renderer.capabilities.getMaxAnisotropy():8;
  const texTierStats={groups:0,loCreated:0,swaps:0,disposes:0,hiResident:0,entriesHi:0,entriesLo:0,treeLo:0,capped:0};
  window.__texTierStats=texTierStats;
  const texGroups=[];window.__texGroups=texGroups;window.__applyTexTier=applyTexTier;
  function capTexImage(t,max){
    const im=t&&t.image;if(!im||!im.width||Math.max(im.width,im.height)<=max)return false;
    const sc=max/Math.max(im.width,im.height),cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(im.width*sc));cv.height=Math.max(1,Math.round(im.height*sc));
    const cg=cv.getContext('2d');cg.imageSmoothingEnabled=true;cg.imageSmoothingQuality='high';
    cg.drawImage(im,0,0,cv.width,cv.height);
    t.image=cv;t.needsUpdate=true;texTierStats.capped++;return true;
  }
  function downTexCopy(t,max){
    const c=t.clone(),im=t.image,sc=Math.min(1,max/Math.max(im.width,im.height));
    const cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(im.width*sc));cv.height=Math.max(1,Math.round(im.height*sc));
    const cg=cv.getContext('2d');cg.imageSmoothingEnabled=true;cg.imageSmoothingQuality='high';
    cg.drawImage(im,0,0,cv.width,cv.height);
    // three r160 Texture.clone() 共享 .source，须换新 Source，否则 c.image=cv
    // 会改掉 hi 原图（无头审计发现 hi 被降至 lo 尺寸即此因）
    if(T.Source)c.source=new T.Source(cv);else c.image=cv;
    c.anisotropy=Math.min(16,maxAniso); // 第29轮 远档贴图 aniso 8→16，掠射角不糊
    c.generateMipmaps=true;c.minFilter=T.LinearMipmapLinearFilter;
    c.magFilter=T.LinearFilter;c.needsUpdate=true;
    texTierStats.loCreated++;return c;
  }
  function gradeProtoTextures(proto){
    const seen=new Set();
    proto.traverse(o=>{if(!o.isMesh||!o.material)return;
      for(const m of (Array.isArray(o.material)?o.material:[o.material])){
        const slots=[['map',0,16],['normalMap',256,4],['roughnessMap',512,4],
                     ['metalnessMap',512,4],['emissiveMap',512,8]]; // 第29轮 主贴图 aniso 8→16（30fps 预算内，树冠掠射锐度）
        for(const [k,cap,aniso] of slots){const t=m[k];if(!t||seen.has(t))continue;seen.add(t);
          if(cap)capTexImage(t,cap);
          t.anisotropy=Math.min(aniso,maxAniso);
          t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;
          t.magFilter=T.LinearFilter;}
      }});
  }
  function applyTexTier(entry,tier){
    const grp=entry.texGroup;if(!grp)return;
    for(const rec of entry.meshes){const m=rec.mesh.material;if(!m)continue;
      for(const k of ['map','emissiveMap']){const cur=m[k];if(!cur)continue;
        if(tier==='lo'&&grp.pairs.has(cur)){let lo=grp.pairs.get(cur);
          if(!lo){lo=downTexCopy(cur,Math.max(512,cur.image.width/2));grp.pairs.set(cur,lo);grp.rev.set(lo,cur)}
          m[k]=lo;}
        else if(tier==='hi'&&grp.rev.has(cur))m[k]=grp.rev.get(cur);}}
    if(entry.texTier!==tier)texTierStats.swaps++;
    entry.texTier=tier;
  }
  /* ===== 第18轮 NPC base 贴图距离分级 =====
     基线：9 种 NPC/灵宠 proto base 全为 1024 且全员常驻（每张 RGBA+mip 约
     5.6MB，合计约 50MB），而城镇多数 NPC 距相机 >30 单位（角色高 2.6、
     fov40 下屏高占比约 12%，1080p 约 130px，512 贴图已超 3 倍像素密度）。
     三档：hi 1024（相机距 <21，迟滞至 26 才降）、mid 512（26-48）、
     lo 256（>48 或所在 realm 隐藏）。mid/lo 副本按 hi 贴图共享一份
     （每种 +1.4/+0.35MB），actor 材质本就逐个 clone、只换 map/emissiveMap
     引用；某 hi 无任何 actor 使用时 dispose 释放 VRAM（image 保留，
     回近自动重传，与建筑 texTier 同口径）。注册时按当前距离直接定档，
     远处 actor 首帧不上传 hi。主角/灵宠距相机恒近，永远 hi。 */
  const npcTexEntries=new Set(),npcTexPairs=new Map(),npcTexHiResident=new Set();
  const npcTexStats={entries:0,hi:0,mid:0,lo:0,swaps:0,disposes:0,copies:0};
  window.__npcTexStats=npcTexStats;window.__npcTexEntries=npcTexEntries;
  function npcTexCopy(hi,tier){
    let pair=npcTexPairs.get(hi);
    if(!pair){pair={};npcTexPairs.set(hi,pair)}
    if(!pair[tier]){pair[tier]=downTexCopy(hi,tier==='mid'?512:256);npcTexStats.copies++}
    return pair[tier];
  }
  function applyNpcTexTier(e,tier){
    if(e.tier===tier)return;
    for(const rec of e.meshes){const m=rec.mesh.material;if(!m)continue;
      const tex=tier==='hi'?rec.hi:npcTexCopy(rec.hi,tier);
      m.map=tex;
      if(m.emissiveMap&&(m.emissiveMap===rec.hi||[...(npcTexPairs.get(rec.hi)?Object.values(npcTexPairs.get(rec.hi)):[])].includes(m.emissiveMap)))
        m.emissiveMap=tex;}
    e.tier=tier;npcTexStats.swaps++;
  }
  function npcTexWant(e,d,vis){
    if(!vis)return 'lo';
    if(e.tier==='hi')return d>48?'lo':d>26?'mid':'hi';
    if(e.tier==='mid')return d>48?'lo':d<21?'hi':'mid';
    return d<21?'hi':d<42?'mid':'lo';
  }
  function registerNpcTex(actor,meshes){
    if(!meshes.length)return null;
    const e={actor,meshes,tier:'hi'};
    npcTexEntries.add(e);
    let v=actor,vis=true;while(v){if(!v.visible)vis=false;v=v.parent}
    actor.updateWorldMatrix(true,false);
    const wp=new T.Vector3().setFromMatrixPosition(actor.matrixWorld);
    const d=Math.hypot(camera.position.x-wp.x,camera.position.z-wp.z);
    applyNpcTexTier(e,npcTexWant(e,d,vis)); // 远处首帧直接 mid/lo，不上传 hi
    return e;
  }
  function unregisterNpcTex(e){if(e)npcTexEntries.delete(e)}
  let npcTexTick=0;
  function npcTexTickFn(){
    if(++npcTexTick%20)return;
    let hi=0,mid=0,lo=0;const hiUsed=new Set();
    for(const e of [...npcTexEntries]){
      let v=e.actor,vis=true,root=v;
      while(v){if(!v.visible)vis=false;root=v;v=v.parent}
      if(root!==scene){npcTexEntries.delete(e);continue} // 已移除的访客/好友 actor
      e.actor.updateWorldMatrix(true,false);
      const wp=new T.Vector3().setFromMatrixPosition(e.actor.matrixWorld);
      const d=Math.hypot(camera.position.x-wp.x,camera.position.z-wp.z);
      applyNpcTexTier(e,npcTexWant(e,d,vis));
      if(e.tier==='hi'){hi++;for(const r of e.meshes)hiUsed.add(r.hi)}
      else if(e.tier==='mid')mid++;else lo++;
    }
    for(const hiTex of npcTexPairs.keys()){
      if(hiUsed.has(hiTex))npcTexHiResident.add(hiTex);
      else if(npcTexHiResident.has(hiTex)){hiTex.dispose();npcTexHiResident.delete(hiTex);npcTexStats.disposes++}
    }
    Object.assign(npcTexStats,{entries:npcTexEntries.size,hi,mid,lo});
  }
  function mesh(parent,geometry,color,x,y,z,w=1,h=1,d=1){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.92,metalness:0}));
    const o=new T.Mesh(geometry,materials.get(color));o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=true;o.receiveShadow=true;parent.add(o);
    if(batchCollect)batchCollect.push(o);return o;
  }
  const box=(p,c,x,y,z,w,h,d)=>mesh(p,shapes.box,c,x,y,z,w,h,d);
  const gem=(p,c,x,y,z,w,h,d)=>mesh(p,shapes.gem,c,x,y,z,w,h,d);
  /* ===== 静态小道具实例化合并（第12轮 drawcall 审计：运河石岸/花坛/灯笼串/摊棚/街道道具
     数千个小 Mesh 各占 1 drawcall）。beginBatch/endBatch 之间经 mesh() 创建的静态件，
     按 (几何, 材质签名, 阴影标志) 分组烘焙为 InstancedMesh（世界矩阵，root 为单位变换）。
     跳过：noBatch 动画件、透明材质（排序）、foliage 淡出组内件（updateFade 逐组改 opacity）。
     材质签名合并"参数相同但各自 new"的材质（灯笼/气球等）；签名内材质之后不得再单独改。 */
  let batchCollect=null;
  function beginBatch(){batchCollect=[]}
  function matSig(m,ignoreColor){
    if(!m)return'none';
    const c=ignoreColor?'':(m.color?m.color.getHexString():''),e=m.emissive?m.emissive.getHexString():'';
    return [m.type,c,e,m.emissiveIntensity??'',m.roughness??'',m.metalness??'',m.opacity??1,
      m.transparent?1:0,m.side??0,m.map?m.map.uuid:'',m.normalMap?m.normalMap.uuid:'',
      m.emissiveMap?m.emissiveMap.uuid:'',m.alphaTest??0,m.depthWrite===false?0:1,
      m.blending??'',m.vertexColors?1:0,m.flatShading?1:0,m.envMapIntensity??''].join('|');
  }
  /* 第18轮 城镇 drawcall 再审计合并：基线城镇 batch 892 组/6038 实例，
     单例组 296、中位组仅 3 实例——分组维度大头是颜色（同几何同参数
     只差 color 的小件被切成上百组）。纯色材质（无贴图、无 emissive、
     非顶点色）改走 InstancedMesh instanceColor：签名忽略颜色、共用
     白色基础材质（按无色签名缓存克隆），每实例写原材质 color 的线性值
     （与原 diffuse uniform 同色空间，渲染等价）。带贴图/emissive 的
     材质（水面、灯笼、牌匾）保持原分组，不动。foliage 合并同口径。 */
  const plainMatCache=new Map();
  function isPlainMat(m){
    return !!(m&&m.color&&!m.map&&!m.normalMap&&!m.emissiveMap&&!m.alphaMap&&
      !m.vertexColors&&(!m.emissive||m.emissive.getHex()===0));
  }
  function plainWhiteMat(m){
    const k=matSig(m,true);
    if(!plainMatCache.has(k)){const w=m.clone();w.color.set(0xffffff);plainMatCache.set(k,w)}
    return plainMatCache.get(k);
  }
  /* 第19轮 Tube 唯一曲线合并：TubeGeometry 每条曲线几何唯一，InstancedMesh
     无法合并（城镇 batch 13 单例 + 野外 38 单例 + 小屋屋顶瓦楞 38/栋 other）。
     纯色 Tube 按 (格,材质签名,阴影) 把顶点烘焙进一份顶点色 BufferGeometry
     （位置/法线经世界矩阵、颜色写材质 color 线性值，与 instanceColor 等价），
     一组 1 drawcall。mergePlainGeos 供 endBatch 与 house() 瓦楞共用。 */
  function mergePlainGeos(parts){ // parts: [{geo,matrix,color}]
    let vTotal=0,iTotal=0;
    for(const pt of parts){vTotal+=pt.geo.attributes.position.count;
      iTotal+=pt.geo.index?pt.geo.index.count:pt.geo.attributes.position.count}
    const pos=new Float32Array(vTotal*3),nor=new Float32Array(vTotal*3),
          col=new Float32Array(vTotal*3),uv=new Float32Array(vTotal*2),
          idx=new (vTotal>65535?Uint32Array:Uint16Array)(iTotal);
    const nm=new T.Matrix3(),v=new T.Vector3();
    let vo=0,io=0;
    for(const pt of parts){
      const g=pt.geo,pa=g.attributes.position,na=g.attributes.normal,ua=g.attributes.uv;
      nm.getNormalMatrix(pt.matrix);
      for(let i=0;i<pa.count;i++){
        v.fromBufferAttribute(pa,i).applyMatrix4(pt.matrix);
        pos.set([v.x,v.y,v.z],(vo+i)*3);
        if(na){v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();
          nor.set([v.x,v.y,v.z],(vo+i)*3)}
        col.set([pt.color.r,pt.color.g,pt.color.b],(vo+i)*3);
        if(ua)uv.set([ua.getX(i),ua.getY(i)],(vo+i)*2);
      }
      if(g.index){for(let i=0;i<g.index.count;i++)idx[io+i]=g.index.getX(i)+vo;io+=g.index.count}
      else{for(let i=0;i<pa.count;i++)idx[io+i]=i+vo;io+=pa.count}
      vo+=pa.count;
    }
    const out=new T.BufferGeometry();
    out.setAttribute('position',new T.BufferAttribute(pos,3));
    out.setAttribute('normal',new T.BufferAttribute(nor,3));
    out.setAttribute('color',new T.BufferAttribute(col,3));
    out.setAttribute('uv',new T.BufferAttribute(uv,2));
    out.setIndex(new T.BufferAttribute(idx,1));
    out.computeBoundingSphere();
    return out;
  }
  const vcMatCache=new Map();
  function plainVcMat(m){ // 纯色材质 -> 白色顶点色版（按无色签名缓存）
    const k=matSig(m,true);
    if(!vcMatCache.has(k)){const w=m.clone();w.color.set(0xffffff);w.vertexColors=true;vcMatCache.set(k,w)}
    return vcMatCache.get(k);
  }
  function endBatch(root,label,cellSize=56){
    const list=batchCollect||[];batchCollect=null;
    const foliageSet=new Set(foliage),groups=new Map(),tubeGroups=new Map();let kept=0;
    root.updateMatrixWorld(true);
    for(const o of list){
      if(o.userData.noBatch||!o.visible||!o.parent)continue;
      if(o.material&&o.material.transparent)continue;
      let anc=o.parent,skip=false;
      const tinyGem=o.geometry===shapes.gem&&Math.max(o.scale.x,o.scale.y,o.scale.z)<.16;
      while(anc&&anc!==root){if(foliageSet.has(anc)&&!tinyGem){skip=true;break}anc=anc.parent}
      if(skip||anc!==root)continue;
      const wp=new T.Vector3().setFromMatrixPosition(o.matrixWorld);
      // 第19轮 小面数几何整区一格：box(12面)/圆柱(≤56面) 全城实例合计面数
      // 仅数万，56 格切分省的剔除远不如多出的 drawcall（圆柱 198 组主因之一
      // 即格×几何双维度）；gem 球(约260面×5033) 保留格剔除。
      const gTris=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;
      const cell=(cellSize>900||gTris<=64)?'all':Math.floor(wp.x/cellSize)+','+Math.floor(wp.z/cellSize);
      // 小花/小球类 gem 件不投影（1024 阴影图里不可见，原版逐个 castShadow 是纯浪费）
      // 第14轮：世界最大边 <.22 的小件一律不投影（阴影 pass 减负，视觉无差）
      const e=o.matrixWorld.elements;
      const wMax=Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
      const cast=o.castShadow&&o.geometry!==shapes.gem&&wMax>=.22;
      const plain=isPlainMat(o.material); // 第18轮 纯色跨色合并（instanceColor）
      /* 第20轮 torus 环/圆柱顶点烘焙合并：ring 按 tube/radius 比值量化后
         仍有 34 组/84 实例（20 单例）、圆柱 68 组/825 实例（35 单例），
         几何维度切分已无收益——两者单件面数小（环 576 面、柱 ≤56 面，
         全城合计约 8 万面），改与 Tube 同路顶点烘焙为顶点色 mesh、
         整区一格（放弃格剔除，面数代价可忽略），几何/颜色逐顶点精确不变。
         gem 球（260 面×5098）保留 InstancedMesh+格剔除，box 已仅 8 组不动。 */
      if(plain&&(o.geometry.type==='TubeGeometry'||o.geometry.type==='TorusGeometry'||
          o.geometry.type==='CylinderGeometry')){ // 第19轮 Tube / 第20轮 环+柱 烘焙合并
        const bcell=o.geometry.type==='TubeGeometry'?cell:'all';
        const tk=matSig(o.material,true)+'#'+(cast?1:0)+(o.receiveShadow?1:0)+'#'+(o.renderOrder||0)+'#'+bcell;
        if(!tubeGroups.has(tk))tubeGroups.set(tk,{mat:plainVcMat(o.material),cast,
          recv:o.receiveShadow,ro:o.renderOrder||0,parts:[]});
        tubeGroups.get(tk).parts.push({geo:o.geometry,matrix:o.matrixWorld.clone(),color:o.material.color});
        o.parent.remove(o);kept++;continue;
      }
      const key=o.geometry.uuid+'#'+matSig(o.material,plain)+'#'+(cast?1:0)+(o.receiveShadow?1:0)+'#'+(o.renderOrder||0)+'#'+cell;
      if(!groups.has(key))groups.set(key,{geo:o.geometry,mat:plain?plainWhiteMat(o.material):o.material,
        cast,recv:o.receiveShadow,ro:o.renderOrder||0,mats:[],colors:plain?[]:null});
      const grp=groups.get(key);
      grp.mats.push(o.matrixWorld.clone());
      if(grp.colors)grp.colors.push(o.material.color);
      o.parent.remove(o);kept++;
    }
    for(const g of groups.values()){
      const im=new T.InstancedMesh(g.geo,g.mat,g.mats.length);
      g.mats.forEach((m,j)=>im.setMatrixAt(j,m));
      if(g.colors){g.colors.forEach((c,j)=>im.setColorAt(j,c));
        if(im.instanceColor)im.instanceColor.needsUpdate=true;}
      im.instanceMatrix.needsUpdate=true;im.instanceMatrix.setUsage(T.StaticDrawUsage);
      im.castShadow=g.cast;im.receiveShadow=g.recv;im.renderOrder=g.ro;im.userData.cat='batch';
      if(im.computeBoundingSphere)im.computeBoundingSphere();
      if(!im.boundingSphere||!isFinite(im.boundingSphere.radius))im.frustumCulled=false;
      root.add(im);
    }
    for(const g of tubeGroups.values()){
      const m=new T.Mesh(mergePlainGeos(g.parts),g.mat);
      m.castShadow=g.cast;m.receiveShadow=g.recv;m.renderOrder=g.ro;m.userData.cat='batch';
      root.add(m);
    }
    if(kept)console.log('batch',label,kept,'->',groups.size+tubeGroups.size,'drawcalls');
    return kept;
  }
  /* 第19轮 圆柱/圆环单位几何缓存（other 单例几何合并）：原 pillar 按
     (top,base,n) 缓存，异半径即异几何——城镇 batch 圆柱 198 组/814 实例、
     99 单例，几何维度成主因。现归一化：圆柱几何只按 (top/base 比值量化
     1/50, n) 缓存（CylinderGeometry(ratio,1,1,n)），半径/高度走 mesh
     scale(base,h,base)；比值量化误差 ≤1% 底半径，轮廓不可辨。ring 同理
     按 tube/radius 比值量化缓存单位环，scale=r。models.js NPC 部件
     第14轮已用同法（unitGeo ratio），此处与之统一口径。 */
  function pillar(p,c,x,y,z,top,base,h,n=10){
    const ratio=Math.round(top/base*50)/50,key='cyl'+ratio+','+n;
    shapes[key]??=new T.CylinderGeometry(ratio,1,1,n);
    return mesh(p,shapes[key],c,x,y,z,base,h,base);
  }
  function ring(p,c,x,y,z,r,t){
    const ratio=Math.round(t/r*200)/200,key='ring'+ratio;
    shapes[key]??=new T.TorusGeometry(1,ratio,6,48);
    const o=mesh(p,shapes[key],c,x,y,z,r,r,r);o.rotation.x=-Math.PI/2;return o;
  }
  shapes.box=new T.BoxGeometry();shapes.gem=new T.SphereGeometry(1,14,10);
  let seed=18;function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  /* RO 式 2.5D：人物/灵宠是 2D 精灵（sprites.js 绘制），场景是 3D。
     精灵做圆柱 billboard 始终面向相机，按朝向切 front/back/side。 */
  const spriteActors=[];window.__spriteActors=spriteActors;let patState=null,attackState=null,feedState=null;const hearts=[];const petShots=[];let lastPetFx=null;window.__petFx=()=>lastPetFx;
  const npcProtoCache={},npcProtoWaiters={};
  /* 人物缩放（骨骼 bbox 校准）：proto.box 为骨骼世界 bbox，渲染骨高=2.6*factor/1.25。
     第31轮 npcSage(.92)/npcHanfu2(.8) 偏小与主角不一致，校准为 1 与 heroF2/heroM 同高；
     两模型脚尖骨（ToeBase）均在 Foot 的 +Z 侧，forward=+Z 与行走朝向公式一致，无需 yaw 偏移。 */
  const NPC_SCALE={heroF:.8,heroF2:1,heroM:1,npcHanfu:.75,npcLotus:1.18,npcSage:1,npcHanfu2:1,cat:.62,fox:.9};
  window.__npcScaleFactors=NPC_SCALE;
  /* 最短弧转身：朝向跟随实际位移方向，避免推离/反向巡逻时倒着走 */
  function turnToward(cur,target,maxStep){
    let d=(target-cur)%(Math.PI*2);
    if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;
    return cur+Math.max(-maxStep,Math.min(maxStep,d));
  }
  window.__turnToward=turnToward;
  function loadNpcProto(key,cb){
    if(npcProtoCache[key]){cb(npcProtoCache[key]);return}
    if(npcProtoWaiters[key]){npcProtoWaiters[key].push(cb);return}
    npcProtoWaiters[key]=[cb];
    const buf=(window.__modelBytes=window.__modelBytes||{})[key]||(()=>{const bin=atob(Model3D[key]);
      const b=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);
      delete window.Model3D[key]; // 字节已拷贝，释放 base64 大字符串（全量 22MB）
      return window.__modelBytes[key]=b})();
    new GLTFLoader().setMeshoptDecoder(window.MeshoptDecoder).parse(buf.buffer,'',g=>{
      const m=g.scene;m.updateMatrixWorld(true);const box=new T.Box3();let hasBone=false;
      m.traverse(o=>{if(o.isBone){hasBone=true;box.expandByPoint(new T.Vector3().setFromMatrixPosition(o.matrixWorld))}});
      if(!hasBone)m.traverse(o=>{if(o.isMesh){o.geometry.computeBoundingBox();box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld))}});
      // 第15轮 内存：NPC 贴图上限 1024（原多为 2048，角色高 2.6 单位、相机距 ~15，
      // 1024 已超屏幕像素密度；每张 2048 RGBA+mip 约 22MB VRAM，降至约 5.6MB。
      // 建筑立面/树木贴图不降，近景画质铁律不变）
      {const seen=new Set();
       // 第16轮 副贴图再分级：base 保持 1024，normal 512 / metalRough 256
       // （角色高 2.6 单位，副贴图细节在屏幕像素下不可辨；每 key 省约 9.5MB）
       const caps={map:1024,normalMap:512,roughnessMap:256,metalnessMap:256,emissiveMap:512};
       m.traverse(o=>{if(!o.isMesh||!o.material)return;
         for(const k of Object.keys(caps)){
           const t=o.material[k];if(!t||seen.has(t))continue;seen.add(t);
           capTexImage(t,caps[k]);t.anisotropy=Math.min(4,maxAniso);}})}
      const proto={scene:m,animations:g.animations,box,size:box.getSize(new T.Vector3())};
      npcProtoCache[key]=proto;
      console.log('npc proto',key,'clips',(g.animations||[]).length);
      const ws=npcProtoWaiters[key];delete npcProtoWaiters[key];
      ws.forEach(f=>f(proto));
    },e=>{console.warn('model3d',key,e);
      const ws=npcProtoWaiters[key];delete npcProtoWaiters[key];ws.forEach(f=>f(null))});
  }
  function cloneNpcProto(src){
    const clone=src.clone(true);
    const srcBones=[],cloneBones=[],srcSkinned=[],cloneSkinned=[];
    src.traverse(o=>{if(o.isBone)srcBones.push(o);if(o.isSkinnedMesh)srcSkinned.push(o)});
    clone.traverse(o=>{if(o.isBone)cloneBones.push(o);if(o.isSkinnedMesh)cloneSkinned.push(o)});
    const boneMap=new Map(srcBones.map((b,i)=>[b,cloneBones[i]]));
    srcSkinned.forEach((sm,i)=>{const cm=cloneSkinned[i];if(!cm)return;
      const bones=sm.skeleton.bones.map(b=>boneMap.get(b));
      cm.bind(new T.Skeleton(bones,sm.skeleton.boneInverses.map(m=>m.clone())),sm.bindMatrix);});
    return clone;
  }
  /* 第47轮 进场程序模型闪现修复：有真 GLB 的人物/宠物（城镇同室内规则）
     程序兜底一律隐藏，mesh 到达才显示——旧版城镇兜底先显示约 1 秒、
     分片到达才变 mesh。敌人（草精/石灵/山君/獒）本就是程序模型，保留。 */
  const MESH_ACTOR_KEYS=new Set(['cat','dog','ember','fox','heroF','heroF2','heroM',
    'npcHanfu','npcLotus','npcSage','npcHanfu2']);
  function spriteActor(parent,kind,palette,w,h){
    const p=group(parent),body=group(p);p.userData.body=body;
    function rebuild(){
      unregisterNpcTex(p.userData.__npcTex);p.userData.__npcTex=null; // 第18轮 旧模型贴图档注销
      while(body.children.length)body.remove(body.children[0]);
      p.userData.mixer=null;
      const key=p.userData.kind==='person'?p.userData.palette:p.userData.kind;
      if(window.GLTFLoader&&((window.Model3D&&Model3D[key])||(window.__modelBytes&&window.__modelBytes[key]))){
        p.userData.limbs={};
        p.userData.__awaitMesh=true;body.visible=false; // parse 期间不露空身/旧兜底
        if(p.userData.__blob)p.userData.__blob.visible=false;
        /* 第15轮 材质/几何内存审计修复（大头）：原每 actor 独立 parse 同一 GLB——
           59 actor 产生 209 张 1024/2048 贴图（估算纹理内存 1.77GB）+ 几何逐份复制。
           现每 key 只 parse 一次为 proto（不入场景），actor 克隆场景：几何/贴图共享，
           材质逐 actor clone（共享贴图引用，淡入互不影响），骨骼按序映射重绑
           （SkeletonUtils 等价逻辑），动画 clip 共享、mixer 独立。 */
        loadNpcProto(key,proto=>{
          if(!proto)return;
          if((p.userData.kind==='person'?p.userData.palette:p.userData.kind)!==key)return;
          const m=cloneNpcProto(proto.scene);
          const box=proto.box,size=proto.size;
          const target=(p.userData.kind==='person'?2.6:1.15)*(NPC_SCALE[key]||1);
          const sc=target/Math.max(size.y*1.25,.001);m.scale.setScalar(sc);
          const c=box.getCenter(new T.Vector3());
          m.position.set(-c.x*sc,-(box.min.y-size.y*.12)*sc,-c.z*sc);
          const fadeMats=[],texMeshes=[];
          m.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false;
            if(o.material){o.material=o.material.clone();fadeMats.push(o.material);
              // 第18轮 色温终校（人物）：原 NPC 无建筑/树木同款校准，暗部偏灰冷；
              // emissiveMap=map×.06 抬暗部（建筑 .10/树 .08，人物取 .06 防洗白肤色），
              // envMapIntensity .45 与建筑一致；贴图分级时 map/emissiveMap 同步换档
              const mt=o.material;
              if(mt.isMeshStandardMaterial&&mt.map){mt.envMapIntensity=.45;
                if(mt.emissive&&!mt.emissiveMap){mt.emissive.set(0xffffff);
                  mt.emissiveMap=mt.map;mt.emissiveIntensity=.06}}
              if(mt.map&&mt.map.image&&Math.max(mt.map.image.width,mt.map.image.height)>512)
                texMeshes.push({mesh:o,hi:mt.map});
            }}});
          p.userData.__procedural=false;p.userData.__awaitMesh=false;body.visible=true;
          if(p.userData.__blob)p.userData.__blob.visible=true;
          const wrap=group(body);wrap.add(m);
          p.userData.__npcTex=registerNpcTex(p,texMeshes); // 第18轮 base 距离分级
          registerFade(fadeMats,.45); // 程序化兜底→真模型升级淡入，替代整帧 pop
          if(proto.animations&&proto.animations.length){
            const mixer=new T.AnimationMixer(m);const acts={};
            for(const clip of proto.animations){
              let n=clip.name.toLowerCase().replace(/^(dog|cat|fox|hero|human|person)_/,'').replace(/^(dog|cat|fox)_/,'');
              acts[n]=mixer.clipAction(clip);
            }
            p.userData.mixer=mixer;p.userData.actions=acts;p.userData.curAnim=null;
          }
        });
        return;
      }
      const built=ModelArt.build(T,p.userData.kind,p.userData.palette);
      /* 第31轮 程序化兜底尺寸归一化：原兜底模型未缩放直接入场，
         狗等动物体高远超主角（小屋室内巨型怪兽截图）。按目标身高
         bbox 校准：人物 2.35、宠物 1.0、敌人 1.5；GLB 到达后仍走
         真模型骨骼校准。室内宠物再乘 .8 正常小体型。 */
      {const bb=new T.Box3().setFromObject(built.group),sz=bb.getSize(new T.Vector3());
       const want=p.userData.kind==='person'?2.35
         :['cat','dog','fox','ember','panda'].includes(p.userData.kind)?1.0:1.5;
       if(sz.y>.01)built.group.scale.setScalar(want/sz.y);
       built.group.position.y=-bb.min.y*(want/Math.max(sz.y,.01));
       p.userData.__procHeight=want;}
      body.add(built.group);p.userData.limbs=built.limbs;p.userData.__procedural=true;
      /* 第40/41轮 室内/后院程序回退隐藏；第47轮 扩展全域：城镇人物/宠物
         同规则——有 GLB 的种类兜底隐藏待 mesh，进场首帧不再闪程序模型。 */
      p.userData.__awaitMesh=MESH_ACTOR_KEYS.has(key);
      body.visible=!p.userData.__awaitMesh;
      if(p.userData.__blob)p.userData.__blob.visible=body.visible;
      // models3d 分片未到：先程序化兜底显示，分片到达后自动 rebuild 升级真 3D（panda 等无模型种类不登记）
      if(MESH_ACTOR_KEYS.has(key)&&!shardDone.has('models3d'))pendingActors.add(p);
    }
    Object.assign(p.userData,{w,h,kind,palette,cat:'npc',dir:'front',step:0,phase:rand()*6,__rebuild:rebuild,
      setKind(k){p.userData.kind=k;
        if(typeof ENEMY_KINDS!=='undefined'){p.userData.role=ENEMY_KINDS.has(k)?'enemy':'pet';
          p.userData.idleRotate=PET_KINDS.has(k)}
        rebuild()},
      setPalette(v){p.userData.palette=v;rebuild()}});
    rebuild();
    spriteActors.push(p);return p;
  }
  /* 第29轮 动物分类定版（用户定案）：自建模动物=敌人（草精 sprout/石灵
     stone/山君 tiger/镇灵獒 hound，无 GLB、程序模型+程序 idle 变体）；
     mesh 动物=可爱小动物/灵宠/某户人家宠物（cat/dog/fox/ember，真 GLB
     + idle clip 随机轮换）。panda 无 mesh 已退场（映射 cat 防旧存档/好友
     数据落到程序模型冒充宠物）；hound 原映射 mesh 白犬=可爱模型当敌人，
     现改自建模獒。role 标记供审计 __animalAudit 核对全场分类。 */
  const ENEMY_KINDS=new Set(['sprout','stone','tiger','hound']);
  const PET_KINDS=new Set(['cat','dog','fox','ember']); // 第41轮 小熊猫改 ember mesh，panda 程序模型清退
  function creature(parent,type){
    const kind={fox:'fox',dog:'dog',cat:'cat',hound:'hound',ember:'ember',panda:'ember',sprout:'sprout',stone:'stone',tiger:'tiger'}[type]||'sprout';
    const p=spriteActor(parent,kind,'',2.25,2.25);shadeBlob(p,.68);
    p.userData.role=ENEMY_KINDS.has(kind)?'enemy':'pet';
    p.userData.idleRotate=PET_KINDS.has(kind); // mesh 宠物 idle 变体轮换（animateActor）
    return p;
  }
  /* 第47轮 进场审计：当前场景树内可见的程序兜底人物/宠物（应为 0；
     敌人程序模型不计）。深测首帧断言用。 */
  window.__procVisibleAudit=()=>{
    const bad=[];
    for(const a of spriteActors){
      const u=a.userData;
      if(!u.__procedural||!u.__awaitMesh)continue;
      if(!u.body||!u.body.visible)continue;
      let anc=a,hidden=false;
      while(anc){if(!anc.visible){hidden=true;break}anc=anc.parent}
      if(!hidden)bad.push(u.kind==='person'?u.palette:u.kind);
    }
    return bad;
  };
  window.__animalAudit=()=>{const out={};
    for(const a of spriteActors){const u=a.userData;if(u.kind==='person')continue;
      let root=a;while(root.parent)root=root.parent;if(root!==scene)continue;
      const k=u.kind+'/'+(u.role||'?')+(u.mixer?'/mesh':'/proc');
      out[k]=(out[k]||0)+1}
    return out};
  /* 第23轮 NPC 全 mesh 化：heroF/heroF2 是主角造型（女性两款），禁止 NPC 使用；
     heroM 为男性道士，可作 NPC。其余人物 mesh：npcHanfu/npcLotus/npcSage/npcHanfu2。
     无 GLB 的旧 palette（villain/officer/clerk/visitor/host*）在此统一映射到 mesh，
     程序化人物仅在 models3d 分片未到时短暂兜底、到达后自动 rebuild 升级真模型。 */
  const NPC_PALETTE_MESH={villain:'npcSage',officer:'heroM',clerk:'npcHanfu2',
    visitor:'npcLotus',elder:'npcSage',hostInn:'npcLotus',hostTea:'npcHanfu',
    hostShop:'npcHanfu2',hostHome:'npcSage',heroF:'npcHanfu',heroF2:'npcLotus'};
  function person(parent,palette='heroM'){
    const p=spriteActor(parent,'person',NPC_PALETTE_MESH[palette]||palette,2.35,2.45);
    shadeBlob(p,.56);return p;
  }
  // 第15轮 内存：接触影共享单位圆几何+单材质（原每 actor 一份几何/材质，59+ 份）
  const shadeBlobGeo=new T.CircleGeometry(1,24);
  const shadeBlobMat=new T.MeshBasicMaterial({color:'#27402a',transparent:true,opacity:.28,depthWrite:false});
  function shadeBlob(p,r){
    const o=mesh(p,shadeBlobGeo,'#2e4a2e',0,.03,0);
    o.scale.set(r,r,1);
    o.rotation.x=-Math.PI/2;o.castShadow=false;o.receiveShadow=false;
    o.material=shadeBlobMat;
    p.userData.__blob=o;
    if(p.userData.__awaitMesh)o.visible=false; // 第47轮 mesh 未到不留孤影
  }
  const spriteWP=new T.Vector3();
  function updateSprites(){
    for(let i=spriteActors.length-1;i>=0;i--){
      const a=spriteActors[i];let root=a;while(root.parent)root=root.parent;
      if(!a.parent){spriteActors.splice(i,1);continue} // 第41轮 只清真正脱离场景树的 actor（室内 host/pet 不得被误清出审计）
      if(!a.visible||!a.userData.limbs)continue;
      {let anc=a.parent,hidden=false; // 第30轮 异 realm actor（室内主人/宠物/洞天伙伴）不做眨眼/贴花
       while(anc){if(!anc.visible){hidden=true;break}anc=anc.parent}
       if(hidden)continue}
      const u=a.userData,cyc=(clock+u.phase*2.7)%3.7;
      const blink=cyc<.13||(u.phase>4&&cyc>.24&&cyc<.37);
      for(const eye of u.limbs.eyes||[])eye.scale.y=blink?.012:.075;
      if(u.limbs.decals&&u.limbs.decals.length){
        const wp=spriteWP;a.getWorldPosition(wp); // 第19轮 向量复用（原每 actor 每帧分配）
        const toCam=Math.atan2(camera.position.x-wp.x,camera.position.z-wp.z);
        let rel=Math.abs(a.rotation.y-toCam);
        while(rel>Math.PI)rel=Math.abs(rel-Math.PI*2);
        const op=Math.max(0,Math.min(1,(1.85-rel)/.85));
        for(const d of u.limbs.decals){d.material.opacity=op;d.visible=op>.03}
      }
    }
  }
  /* ===== 第23轮 清理自建树木：程序树/城市灌木全部退场，换 mesh 树 =====
     用户要求城市里不再有程序树。tree() 不再建几何：城镇调用登记为 mesh 树位
     （并入 treeSpots 走实例化/LOD/面数预算系统），野外/洞天/竞技场调用排队，
     树种 GLB 加载后以 LOD 几何实例化放入对应 root（远景档几何、近景足够，
     避免野外 80 棵全几何爆面）。bush() 城镇调用直接清除（灌木卡建筑/压占地），
     野外/洞天保留作地面植被（foliage 合并、非城市）。
     关键：rand() 种子序列与旧版逐次一致（布局不漂移）——旧 tree() 内部消耗
     pink 14 次 / 松树判定 1 次（松 0、绿冠果点 7 次），bush() 花点 27 次，
     下方 consume 逻辑与旧代码逐一对应。 */
  const meshTreeQueue=[];window.__meshTreeQueue=meshTreeQueue; // {root,x,z,h,type}
  const procTreeAudit={townQueued:0,wildQueued:0,bushCleared:0,bushKept:0};
  window.__procTreeAudit=procTreeAudit;
  let procTreeSeq=0;
  function tree(p,x,z,scale,pink=false){
    if(pink){for(let i=0;i<14;i++)rand()}
    else if(rand()>=.28){for(let i=0;i<7;i++)rand()}
    const type=pink?'cherry':['maple','ginkgo','golden'][procTreeSeq%3];
    procTreeSeq++;
    meshTreeQueue.push({root:p,x,z,h:5.2*scale,type});
    if(p===roots.town)procTreeAudit.townQueued++;else procTreeAudit.wildQueued++;
    return group(p,x,0,z); // 空组：调用方不依赖返回值几何
  }
  function bush(p,x,z,s=1,flowers=true){
    if(flowers)for(let i=0;i<27;i++)rand(); // 与旧花点 rand 消耗一致
    if(p!==roots.wild&&p!==roots.home&&p!==roots.arena){
      procTreeAudit.bushCleared++;return group(p,x,0,z)} // 城市灌木清除（含房屋/地皮附属）
    const a=group(p,x,0,z);a.scale.setScalar(s);
    if(Math.abs(x)<48&&Math.abs(z)<38)foliage.push(a);
    [[0,.42,0,.62],[-.45,.34,.15,.45],[.45,.36,-.1,.48],[.1,.62,.25,.42]].forEach(([cx,cy,cz,r],i)=>gem(a,['#5d9455','#6da35e','#7db06a','#8ab877'][i],cx,cy,cz,r,r*.78,r));
    if(flowers)for(let i=0;i<9;i++)gem(a,['#f28ab0','#ffd76a','#ffffff','#c99ae8'][i%4],(Math.random()-.5)*1.1,.55+Math.random()*.35,(Math.random()-.5)*.8,.075,.075,.075);
    procTreeAudit.bushKept++;
    return a;
  }
  const finishes=architecturalMaterials(T);
  function house(p,x,z,w,d,roof,name){
    const a=group(p,x,0,z);a.userData.procHouse={x,z};(window.__procHouses=window.__procHouses||[]).push(a);
    box(a,'#879579',.3,.078,.28,w+1.05,.04,d+1.05);
    box(a,'#918c79',0,.23,0,w+.6,.46,d+.6);box(a,'#dfcba5',0,1.8,0,w,2.8,d).material=finishes.wall;
    for(const i of [-1,1])for(const j of [-1,1])box(a,'#725246',i*(w/2-.1),1.85,j*(d/2-.1),.21,3,.22);
    box(a,'#735642',0,1.27,d/2+.04,1.1,2,.14).material=finishes.wood;
    for(const i of [-1,1]){box(a,'#6a7770',i*w*.31,1.97,d/2+.06,.93,.72,.12);box(a,'#b58f65',i*w*.31,1.97,d/2+.14,.08,.78,.08)}
    // Roof slopes sweep upwards at the four eaves.
    const roofGeo=new T.BufferGeometry(),verts=[];
    const wp=w/2+.8,dp=d/2+.55;
    function point(i,j){const u=i/4,v=j/3;return [u*(wp-.42*(1-Math.abs(v))),3.25+1.22*(1-Math.abs(v))**1.7+.36*Math.abs(u)**4*Math.abs(v)**2,v*dp]}
    for(let i=-4;i<4;i++)for(let j=-3;j<3;j++){
      const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),e=point(i,j+1);
      verts.push(...a,...e,...c,...a,...c,...b);
    }
    roofGeo.setAttribute('position',new T.Float32BufferAttribute(verts,3));const uv=[];for(let n=0;n<verts.length;n+=3)uv.push(.5+verts[n]/(2*wp),Math.abs(verts[n+2])/dp);roofGeo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));roofGeo.computeVertexNormals();mesh(a,roofGeo,roof,0,0,0).material=finishes.roof(roof);
    // Raised ceramic seams follow the curved roof profile down to the eaves.
    // 第19轮 瓦楞 Tube 合并：原 38 条唯一曲线各 1 mesh（我的小屋 other
    // 122 件中 38 件即此），现顶点烘焙为 1 个顶点色 mesh，几何/颜色不变。
    {const seamCol=new T.Color(roof==='#516665'?'#667e7d':'#95796a'),parts=[];
     for(let x=-3.9;x<=4;x+=.42)for(const side of [-1,1]){
       const pts=[0,1,2,3].map(j=>V(...point(x,side*j)).add(V(0,.03,0)));
       parts.push({geo:new T.TubeGeometry(new T.CatmullRomCurve3(pts),5,.044,4,false),
         matrix:new T.Matrix4(),color:seamCol});}
     const seams=new T.Mesh(mergePlainGeos(parts),
       plainVcMat(new T.MeshStandardMaterial({color:'#ffffff',roughness:.92})));
     seams.castShadow=true;seams.receiveShadow=true;a.add(seams);}
    for(const side of [-1,1]){
      for(let j=-1;j<=1;j++)box(a,'#ad936e',side*w*.31+j*.24,1.98,d/2+.15,.045,.72,.04);
      box(a,'#b59570',side*w*.31,1.95,d/2+.16,.95,.05,.04);
    }
    box(a,'#a08d72',0,4.47,0,w+.6,.17,.27);
    for(const i of [-1,1]){
      const fin=box(a,roof,i*(w/2+.3),4.55,0,.46,.19,.29);fin.rotation.z=i*.5;
      gem(a,'#df855a',i*w*.43,2.66,d/2+.45,.33,.44,.33);
      box(a,'#c69755',i*w*.43,2.25,d/2+.45,.08,.2,.08);
    }
    // 木骨架（半木结构，像 RO 城镇小屋）
    for(const fx of [-w/2+.55,-w/6,w/6,w/2-.55])box(a,'#6e4f36',fx,1.8,d/2+.05,.17,2.75,.1);
    box(a,'#6e4f36',0,3.12,d/2+.05,w,.2,.1);box(a,'#6e4f36',0,.62,d/2+.05,w,.2,.1);
    for(const i of [-1,1]){const diag=box(a,'#6e4f36',i*(w/2-.85),2.65,d/2+.05,.14,1.05,.09);diag.rotation.z=i*.62}
    // 二楼小阁楼窗（dormer）
    box(a,'#f2e3c2',0,3.62,d/2-.55,1.15,1.05,1.15);
    box(a,'#7a5a40',0,3.62,d/2+.06,.72,.78,.1);box(a,'#bfe3ee',0,3.66,d/2+.12,.56,.6,.06);
    box(a,'#8a6a4a',0,3.66,d/2+.16,.07,.62,.05);box(a,'#8a6a4a',0,3.66,d/2+.16,.58,.07,.05);
    const dormRoof=box(a,roof,0,4.28,d/2-.55,1.5,.16,1.45);dormRoof.rotation.x=.32;
    // 烟囱 + 炊烟
    box(a,'#a89890',w/2-1,4.55,-.7,.62,1.5,.62);box(a,'#8a7a72',w/2-1,5.34,-.7,.78,.18,.78);
    for(let i=0;i<3;i++)gem(a,'#ffffff',w/2-1+i*.22,5.75+i*.42,-.7-i*.1,.3+i*.13,.24+i*.1,.3+i*.13);
    // 门前 striped 遮阳棚
    for(let i=0;i<5;i++){const aw=box(a,i%2?'#fff3dc':'#c95f5f',-.72+i*.36,2.52,d/2+.55,.36,.09,1.15);aw.rotation.x=.42}
    // 窗台花箱
    for(const i of [-1,1]){
      box(a,'#8a5f3c',i*w*.31,1.52,d/2+.28,1.05,.26,.34);
      for(let j=0;j<6;j++)gem(a,['#f28ab0','#ffd76a','#e86a5a','#ffffff'][j%4],i*w*.31-.42+j*.17,1.72,d/2+.3,.09,.09,.09);
      bush(a,i*(w/2+.55),d/2+.75,.85);
    }
    // 门前石板小径 + 木栅栏花园
    for(let j=0;j<2;j++)pillar(a,'#d8cbb2',0,.07,d/2+.35+j*.3,.42,.46,.09,9);
    for(const i of [-1,1])for(let j=0;j<4;j++){
      box(a,'#a4713e',i*(1.25+j*.78),.42,d/2+.6,.11,.84,.11);
      if(j<3)box(a,'#b98a52',i*(1.64+j*.78),.58,d/2+.6,.78,.1,.07);
    }
    box(a,'#3f5552',0,2.84,d/2+.13,1.38,.38,.13);
    {const pm=finishes.plaquePlane(name,1.55,.48);pm.position.set(0,2.84,d/2+.23);a.add(pm)} // 第17轮 牌匾图集 UV
    return a;
  }
  function lantern(p,x,z){box(p,'#684e41',x,1.35,z,.16,2.7,.16);box(p,'#684e41',x+.31,2.65,z,.78,.13,.15);gem(p,'#f5bd78',x+.56,2.24,z,.27,.36,.27)}
  function pad(p,x,z){pillar(p,'#cfd8c8',x,.13,z,2.5,2.65,.26,12);ring(p,'#e8c87a',x,.29,z,2.08,.07);ring(p,'#6fd8c0',x,.29,z,1.5,.08);for(let i=0;i<8;i++){const a=i*Math.PI/4;gem(p,'#f4dab1',x+1.78*Math.cos(a),.35,z+1.78*Math.sin(a),.13,.1,.13)}}
  function mark(zone,id,name,x,z,y=2){landmarks.push({zone,id,name,x,z,y})}
  function prop(p,id,x,z,building=false,w=4.5,d=3.8,roof='#796156'){
    const zone=p===home?'home':'town',name=structures[id].name;
    const a=building?house(p,x,z,w,d,roof,name):group(p,x,0,z);if(building)a.scale.setScalar(1.0);
    if(!building){for(let i=0;i<3;i++){let dx=i===1?.85:0,y=i===2?1:0;box(a,'#aa784b',dx,.5+y,0,.95,.95,.92);for(const side of [-1,1])box(a,'#684e38',dx+side*.33,.5+y,.47,.1,.95,.06)}}
    a.userData.height=building?2.5:1.1;
    const scars=group(a,0,0,building?d/2+.08:.48);
    for(let i=0;i<5;i++){const bar=box(scars,'#594c42',(i%2)*.12, (building?2.45:1.77)-i*.24,.03,.065,.31,.04);bar.rotation.z=i%2?.48:-.58}
    scars.visible=false;
    const rubble=group(p,x,0,z);rubble.visible=false;
    if(building){for(let i=0;i<21;i++){
      const tile=box(rubble,i%3?roof:'#aa8b69',(rand()-.5)*w,.15+rand()*.15,(rand()-.5)*d,.34+rand()*.48,.14,.24+rand()*.3);
      tile.rotation.set(rand()*.32,rand()*3,rand()*.22);
    }}
    const item={zone,id,x,z,a,scars,rubble,w:building?w/2+.1:1.0,d:building?d/2+.1:.6,building}; // 碰撞=自建模占地半宽，GLB 到达后 fitCollider 按真实 bbox 修正
    breakables.push(item);obstacles.push(item);mark(zone,id,name,x,z,building?6.4:2.2);
  }
  for(const n of ['town','home','arena','wild'])roots[n]=group(scene);
  scene.add(new T.HemisphereLight(0xe6efe6,0x8aa873,1.22));const sun=new T.DirectionalLight(0xffe8c0,3.05);sun.position.set(-12,20,9);scene.add(sun);sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-24,right:24,top:22,bottom:-22,near:.5,far:110});/* 第14轮 ±26/24；第23轮收至 ±24/22：texel 更密、阴影 pass 剔除更多（影子只在主角近景可辨） */sun.position.set(-16,30,18);sun.shadow.mapSize.set(1024,1024);/* 阴影分级：1024 起步，FPS 好由 perfTick 升 2048 */sun.shadow.normalBias=.03;sun.shadow.bias=-.00035;sun.shadow.radius=2.4;scene.add(sun.target);
  /* 第15轮 室内/野外/洞天光照一致：原每间室内自带 2 盏 PointLight（14 间×2），
     进出室内时可见光源数 2↔4 变化触发全部 Standard 材质 program 重编译卡顿。
     现改为场景级常驻暖光+补光（室外强度 0、室内点亮），光源数恒定、shader 不重编；
     代价是室外 fragment 多算 2 盏点光（强度 0）。 */
  const interiorWarm=new T.PointLight(0xffc98a,0,17,1.7);interiorWarm.position.set(0,4.3,-.5);scene.add(interiorWarm);
  const interiorFill=new T.PointLight(0xd8e4f0,0,15,1.8);interiorFill.position.set(5,3.4,3.5);scene.add(interiorFill);
  // 野外/洞天/竞技场地面：手绘草地贴图与城镇统一 RO 质感（原纯色平板）
  const wildGroundTex=(()=>{const c=document.createElement('canvas');c.width=c.height=512;
    const g=c.getContext('2d');g.fillStyle='#718f55';g.fillRect(0,0,512,512);
    for(let i=0;i<130;i++){g.fillStyle=['#5f7f4a','#839c64','#6d8a52','#7a945e'][i%4]+'66';
      g.beginPath();g.ellipse(rand()*512,rand()*512,26+rand()*60,15+rand()*34,rand()*3,0,7);g.fill()}
    for(let i=0;i<5200;i++){g.strokeStyle=['#4c6838','#8aa86e','#5f7f4a'][i%3]+'99';g.lineWidth=2;
      const x=rand()*512,y=rand()*512;g.beginPath();g.moveTo(x,y);g.lineTo(x+(rand()-.5)*5,y-4-rand()*6);g.stroke()}
    for(let i=0;i<260;i++){g.fillStyle=['#e3b3c4','#e8d89a','#f2ead8','#c4b4d8'][i%4];
      g.beginPath();g.arc(rand()*512,rand()*512,2.4,0,7);g.fill()}
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(9,8);return t})();
  for(const [n,p] of Object.entries(roots)){
    // 第15轮 野外/洞天/竞技场性能：远山/云朵/地面/花草静态件按 root 批处理
    // （原 wild 911 / home 394 / arena 232 mesh 未合并；foliage 树木仍走 foliage 合并）
    beginBatch();
    const home=n==='home';const gnd=box(p,home?'#8fd07a':n==='wild'?'#6db85a':'#7ec85e',0,-.3,0,n==='town'?230:130,.55,n==='town'?190:115);
    if(n!=='town'){gnd.material=new T.MeshStandardMaterial({map:wildGroundTex,roughness:.95,
      // 第16轮 地面一致性再校准：原染色 #a4c294 系与贴图相乘后实效 #436a2e，
      // 比城镇地面 #65804c 深饱和一档、进出野外跳色；现贴图改城镇同色板、
      // 染色近白暖灰，实效与城镇草地同温（洞天略亮、野外略沉）
      color:home?'#e8f0dc':n==='wild'?'#dfe8d2':'#e2ead6'});gnd.castShadow=false}
    // 远山（橄榄灰绿，与城镇色温统一；原薄荷绿 #8fc7a8 系偏冷）+ 云朵
    for(let i=0;i<(n==='town'?0:30);i++){const a=i*.21,r=46+rand()*10,h=7+rand()*13;
      const mw=7+rand()*6; // 第31轮 野外西侧远山留扇形视口看城门/护城河（rand 序列不变）
      if(n==='wild'&&Math.abs(Math.atan2(Math.sin(a-Math.PI),Math.cos(a-Math.PI)))<.62)continue;
      gem(p,['#93b494','#7fa383','#aac4a4'][i%3],Math.cos(a)*r,h*.18-1,Math.sin(a)*r,mw,h,9)}
    for(let i=0;i<10;i++){const cx=-42+i*9+rand()*4,cz=-38-rand()*8,cy=15+rand()*6;
      gem(p,'#ffffff',cx,cy,cz,3.2,1.15,1.6);gem(p,'#ffffff',cx+2.2,cy-.25,cz,2.2,.9,1.4);gem(p,'#f2faff',cx-2.3,cy-.3,cz,2,.85,1.3)}
    if(n!=='town')for(let i=0;i<34;i++){const a=rand()*6.28,r=20.5+rand()*11;tree(p,Math.cos(a)*r,Math.sin(a)*r,.7+rand()*.75,i%7===0)}
    for(let i=0;i<90;i++){const x=rand()*44-22,z=rand()*35-17.5;if(Math.abs(x)<3.2||Math.abs(z)<2.4)continue;
      // 第23轮 城镇散布花草不压建筑占地（原可落进商铺/广场建筑内）；bush 城镇已清除
      if(n==='town'&&((window.CITY_DATA&&window.CITY_DATA.buildings)||[]).some(b=>
        b.type!=='plaza'&&b.type!=='zenPlaza'&&Math.abs(x-b.x)<(b.w||7)/2&&Math.abs(z-b.z)<(b.d||5.5)/2))continue;
      if(i%5===0)bush(p,x,z,.55+rand()*.5);else gem(p,['#69b84e','#84cc62','#a5dc7e','#ffd76a'][i%4],x,.1,z,.24,.2,.24)}
    endBatch(p,n+'-decor',n==='town'?56:999); // 第16轮 非城镇整区一格（幅面小、剔除收益低）
  }
  const animators=[];window.__anim=animators;
  // 第15轮 realm 门控：城镇专属 animator（落叶/河面/树分级/建筑LOD/喷泉/禅园水珠）
  // 在室内/野外/洞天不跑，省 CPU；玩法相关更新（恶徒/地皮）不门控
  // 第19轮 animator 节流框架：fn.every=N 表示每 N 帧跑一次（phase 错峰），
  // 慢变化 animator（昼夜 10 分钟周期、blob 挂载检查、浪花/落叶半频）
  // 不再每帧占用主线程；位置/相位由 t 驱动的动画半频无漂移。
  const pushTown=(fn,every,phase)=>{fn.realm='town';if(every){fn.every=every;fn.phase=phase||0}animators.push(fn)};
  animators.push(()=>npcTexTickFn()); // 第18轮 NPC base 距离分级（每20帧，全 realm）
  const town=roots.town,home=roots.home,arena=roots.arena,wild=roots.wild;
  const CITYB=(window.CITY_DATA&&window.CITY_DATA.buildings)||[];
  const cityPos=(name,dx,dz)=>{const b=CITYB.find(b=>b.name===name);return b?[b.x,b.z]:[dx,dz]};
  /* ===== 高台/台地/空中花园（第25轮加高/加宽；第27轮用户定案）：
     低台地（广场/禅意/上京/门区/新右区，h≤.75）任意方向可上下、高度
     径向平滑过渡，不强制走楼梯（广场横跨主街+横路，单南阶挡墙曾封死
     主街南北贯通）；楼梯视觉保留，广场四向宽石阶正对其余街口。
     只有空中花园高台（h3.1）保留必须走弧形楼梯（挡墙/栏杆不可直上）。
     数据源 city-data terraces（planner 一比一）；stairA=主石阶中心角
     （弧度，π/2=南，x=cos/z=sin），stairAs=多向石阶角数组（视觉开口）。
     上京/新右区石阶东南向（南阶被建筑占地封死）；旧 planner 草稿无
     stairA/stairAs 时按名兜底（广场兜底四向），避免重新导出后封街。
     空中花园弧梯东南 a=1.02 → 东北 a=-0.35，stairA 不适用。 */
  const TERRACE_DEFAULTS=[
    {x:0,z:4,r:9,h:.48,name:'中心广场台地',style:'stone-curb',stairA:Math.PI/2,stairAs:[Math.PI/2,-Math.PI/2,0,Math.PI]},
    {x:-40,z:3,r:10,h:.75,name:'禅意花园台地',style:'stone-curb',stairA:Math.PI/2},
    {x:-45,z:-51,r:16,h:.72,name:'上京四合院台地',style:'stone-curb',stairA:.9},
    {x:-52,z:38,r:6.6,h:3.1,name:'空中花园',style:'stone-railing'},
    {x:19,z:38,r:17,h:.9,name:'小家台地',style:'stone-curb',stairA:-Math.PI/2,stairAs:[-Math.PI/2,Math.PI/2,0,Math.PI],stairSouthX:15},
  ];
  const TERRACES=((window.CITY_DATA&&window.CITY_DATA.terraces)||TERRACE_DEFAULTS)
    .filter(t=>t.name!=='门区农田台地') // 第48轮 门区农田台地已删，旧数据防御
    .map(t=>{
    const primary=typeof t.stairA==='number'?t.stairA:
      (t.name==='上京四合院台地'?.9:t.name==='新右区台地'?1.15:Math.PI/2);
    let stairAs=Array.isArray(t.stairAs)?t.stairAs.filter(a=>typeof a==='number'&&isFinite(a)):[];
    if(!stairAs.length)stairAs=t.name==='中心广场台地'?[Math.PI/2,-Math.PI/2,0,Math.PI]:[primary];
    // 第46轮 南阶轴向对齐 x（小家：庭院石径/院门在 x=15，台心 x=19 径向南阶错位 4）；
    // 旧 planner 草稿无此字段时按名兜底，重新导出不回退错位版
    const stairSouthX=typeof t.stairSouthX==='number'?t.stairSouthX:(t.name==='小家台地'?15:null);
    return {...t,stairA:stairAs[0],stairAs,stairSouthX};});
  window.__terraces=TERRACES;window.__terraceGroundAt=(x,z)=>terraceGroundAt(x,z);
  const isSkyTerrace=t=>t.name==='空中花园'||t.style==='stone-railing';
  const STAIR_W=5.2,STAIR_TREAD=.58; // 石阶宽 3.6→5.2（两人+灵宠并行）
  const terraceSteps=t=>Math.max(3,Math.round((t.h+.1)/.17));
  const terraceToeD=t=>t.r+terraceSteps(t)*STAIR_TREAD-1.1; // 梯脚距台心（顶 1.1 为台内落台）
  const terraceTopY=t=>t.h+(isSkyTerrace(t)?.14:.1); // 台面铺装/草皮顶高
  /* 台上既有建筑/园景抬升量：只补本轮加高增量（h-.4 近似），保留原相对
     沉降，避免苏府/小屋门槛被新台面埋深、禅园喷泉没入台面。 */
  const terraceLiftAt=(x,z)=>{let lift=0;for(const t of TERRACES){
    if(!isSkyTerrace(t)&&Math.hypot(x-t.x,z-t.z)<t.r)lift=Math.max(lift,Math.max(0,t.h-.4))}return lift};
  /* 地面高度：低台地任意方向径向平滑过渡（台内=台面高，边缘带
     r-1.1..toe 线性升降，坡度≈台高/石阶进深）；空中花园台内=台面高、
     弧梯按角度剖面，挡墙外为平地（穿越由 canWalk 拦截）。 */
  function terraceGroundAt(x,z){
    let g=0;
    for(const t of TERRACES){
      const dx=x-t.x,dz=z-t.z,d=Math.hypot(dx,dz),top=terraceTopY(t);
      if(isSkyTerrace(t)){
        if(d<t.r-.05){g=Math.max(g,top);continue}
        const a=Math.atan2(dz,dx);
        if(a>=-.35&&a<=1.02&&d<t.r+2.3)
          g=Math.max(g,top*Math.max(0,Math.min(1,(1.02-a)/1.37)));
        continue;
      }
      const toe=terraceToeD(t);
      if(d>=toe)continue;
      if(d<t.r-1.1){g=Math.max(g,top);continue}
      // 低台地全向同剖面：任意方向上下高度连续，无跳变
      g=Math.max(g,top*Math.max(0,Math.min(1,(toe-d)/(toe-(t.r-1.1)))));
    }
    return Math.max(g,typeof lakeGroundAt==='function'?lakeGroundAt(x,z):0); // 第35轮 湖心岛/曲桥堤道高度（const 后定义，运行时已就绪）
  }
  /* 高台阻挡（canWalk 用）：仅空中花园——穿越挡墙线 R=r+.35 只许弧梯
     顶口，弧梯中段不得侧跳下梯、不得从侧面爬上中段；台内移动自由、
     沿弧梯可下，不困死。低台地不阻挡（任意方向可上下，见上定案）。 */
  function terraceBlock(x,z){
    const ox=hero.position.x,oz=hero.position.z;
    for(const t of TERRACES){
      if(!isSkyTerrace(t))continue; // 低台地任意方向可上下，不设挡墙
      const R=t.r+.35;
      const dO=Math.hypot(ox-t.x,oz-t.z),dN=Math.hypot(x-t.x,z-t.z);
      if(dO>R+3.2&&dN>R+3.2)continue; // 远离高台快速跳过
      {
        const aO=Math.atan2(oz-t.z,ox-t.x),aN=Math.atan2(z-t.z,x-t.x);
        const mouth=a=>a>=-.66&&a<=-.04; // 弧梯顶口（栏杆开口）
        if((dO<R)!==(dN<R)&&!(mouth(aO)&&mouth(aN)))return true;
        const onArc=(a,d)=>a>=-.35&&a<=.92&&d>=t.r-.05&&d<=t.r+2.3;
        if(onArc(aO,dO)&&!(onArc(aN,dN)||(dN<R&&mouth(aN))||aN>.92))return true; // 弧梯中段侧跳
        if(onArc(aN,dN)&&!onArc(aO,dO)&&!mouth(aO)&&aO<=.92)return true; // 侧面爬上弧梯中段（顶口扇区来者放行）
      }
    }
    return false;
  }
  /* ===== 第35轮 西湖堤·湖心亭 + 第37轮 扩大多元 =====
     多瓣大湖：主湖 center(-85,3) rx8.8/rz20 + 北湾(-82,-13) + 南湾
     (-82,19)（各 rx6.5/rz7），湖面约旧版 1.6 倍、岸线曲折多元；
     东岸网格地皮 grid:0(-75,-5) 与凉亭(-75,10) 仍在湖畔陆地（多瓣
     形状避开两者）。S 形曲桥堤道走进湖心岛（mesh 凉亭 GLB，与东岸
     凉亭同款 bPavilion），南湾另有横跨湖水的石拱桥（东岸↔西岸观景
     台）。数据源 city-data lake（planner 一比一登记），缺省同值。
     湖面不可走，只许走曲桥/拱桥/湖心岛。 */
  const LAKE=Object.assign({name:'西湖堤 · 湖心亭',x:-85,z:3,rx:8.8,rz:20,causewayWidth:1.45,islandR:4.3,
      lobes:[{x:-82,z:-13,rx:6.5,rz:7},{x:-82,z:19,rx:6.5,rz:7}],
      bridge:{z:19,x0:-74.2,x1:-91.2,width:1.35,archH:1.05},
      pavilion:{x:-85,z:3,w:6.4,d:6.4,lift:.42}},
    (window.CITY_DATA&&window.CITY_DATA.lake)||{});
  window.__lake=LAKE;
  const LAKE_LOBES=[{x:LAKE.x,z:LAKE.z,rx:LAKE.rx,rz:LAKE.rz},...(LAKE.lobes||[])];
  const lakeQ=(x,z)=>Math.min(...LAKE_LOBES.map(l=>((x-l.x)/l.rx)**2+((z-l.z)/l.rz)**2));
  const causewayZ=x=>{const east=LAKE.x+LAKE.rx+1.5,t=Math.max(0,Math.min(1,(east-x)/(east-LAKE.x)));
    return LAKE.z+Math.sin(t*Math.PI*2)*1.2};
  const archBridge=LAKE.bridge||{z:19,x0:-74.2,x1:-91.2,width:1.35,archH:1.05};
  const onArchBridge=(x,z)=>x<=archBridge.x0+.6&&x>=archBridge.x1-.6&&
    Math.abs(z-archBridge.z)<archBridge.width;
  const lakeWalkable=(x,z)=>Math.hypot(x-LAKE.x,z-LAKE.z)<LAKE.islandR||
    (x>LAKE.x-1&&x<LAKE.x+LAKE.rx+2.2&&Math.abs(z-causewayZ(x))<LAKE.causewayWidth)||
    onArchBridge(x,z);
  const lakeBlocked=(x,z)=>lakeQ(x,z)<.98&&!lakeWalkable(x,z);
  const lakeGroundAt=(x,z)=>{
    if(Math.hypot(x-LAKE.x,z-LAKE.z)<LAKE.islandR)return .42;
    if(onArchBridge(x,z)){ // 横跨拱桥：单拱剖面，桥心最高、两端落岸
      const t=Math.max(0,Math.min(1,(archBridge.x0-x)/(archBridge.x0-archBridge.x1)));
      return .32+(archBridge.archH||1.05)*Math.sin(t*Math.PI)**1.15;}
    const east=LAKE.x+LAKE.rx+1.5;
    if(x>LAKE.x-1&&x<east+1&&Math.abs(z-causewayZ(x))<LAKE.causewayWidth+.4){
      const t=Math.max(0,Math.min(1,(east-x)/(east-LAKE.x)));
      return .34+.3*Math.sin(t*Math.PI*2)**2;} // 两段拱桥起伏
    return 0;};
  const art=decorateTown({T,town,home,group,box,gem,pillar,ring,mesh,V,rand,obstacles,beginBatch,endBatch});
  for(const o of obstacles)if(o.x===0&&o.z===4){o.w=1.7;o.d=1.7} // 喷泉池沿 r1.78，原碰撞 1.15 可穿池
  for(const [id,nm,dx,dz,w,d,roof] of [
    ['manor','归心居',-45,-33,6,4,'#46688c'],['tea','听雨茶堂',-11,-13,5,4,'#4e8a72'],['inn','云来客栈',11,-13,5,4,'#c96a4a'],
    ['workshop','织锦坊',-11,19,4,4,'#8a6aa8'],['warehouse','旧仓楼',11,19,4.5,3.8,'#796156'],['east','临溪小筑',48,44,5,4,'#5a84b8'],['south','南街民居',-28,46,5,4,'#5da06e']
  ]){const [x,z]=cityPos(nm,dx,dz);prop(town,id,x,z,true,w,d,roof)}
  /* 室内：等距小屋剖面（参考图式 diorama）——只留后墙+左墙，
     前墙与右墙拆掉，相机从东南上方看进来，视线永不被墙挡。 */
  function canvasTex(w,h,draw){
    const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
  }
  /* 第30轮 室内精美化（用户：新室内结构太粗糙）：与城镇同色温的写实
     材质纹理——地板逐板木纹/节疤/倒角高光、墙面暗纹+木裙板、织锦
     地毯回纹边+团花、晚霞窗远山宝塔樱枝、家具木纹/青石/织物/宣纸
     梅画/彩画梁带/灯笼肋纹。全部共享贴图材质（19 间共用一份），
     家具仍走静态批处理（带贴图按 map 分组，drawcall 不增反减）。
     新增纹理绘制用本地种子，不扰城镇布局 rand 序列。 */
  const intRng=(()=>{let sd=20261215;return()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296}})();
  const floorTex=canvasTex(512,512,(g,w,h)=>{
    g.fillStyle='#a87c50';g.fillRect(0,0,w,h);
    for(let row=0;row<8;row++){
      const base=['#c29468','#b98a5c','#caa06e','#b08254'][row%4];
      const gr=g.createLinearGradient(0,row*64,0,row*64+64);
      gr.addColorStop(0,base);gr.addColorStop(.5,'#cfa878');gr.addColorStop(1,'#a87c50');
      g.fillStyle=gr;g.fillRect(0,row*64,w,64);
      g.fillStyle='rgba(255,240,210,.35)';g.fillRect(0,row*64+2,w,3); // 板边受光
      g.fillStyle='rgba(90,58,30,.55)';g.fillRect(0,row*64+60,w,4);   // 板缝落影
      g.strokeStyle='rgba(122,84,44,.5)';g.lineWidth=1.6;
      for(let i=0;i<7;i++){const y=row*64+8+rand()*48;g.beginPath();g.moveTo(0,y);
        g.bezierCurveTo(w*.3,y+3,w*.6,y-3,w,y+2);g.stroke()}
      for(let i=0;i<16;i++){const y=row*64+4+intRng()*56; // 细木纹
        g.strokeStyle=`rgba(140,96,52,${.12+intRng()*.2})`;g.lineWidth=1;
        g.beginPath();g.moveTo(0,y);g.bezierCurveTo(w*.35,y+2,w*.65,y-2,w,y+1);g.stroke()}
      const kx=(row*197)%w,ky=row*64+18+(row*29)%30; // 节疤
      g.strokeStyle='rgba(96,62,32,.7)';g.lineWidth=2;
      g.beginPath();g.ellipse(kx,ky,7,4.5,0,0,7);g.stroke();
      g.beginPath();g.ellipse(kx,ky,3.4,2.2,0,0,7);g.stroke();
      g.fillStyle='#7a5636';g.fillRect((row%3)*170+60,row*64,4,64);
      g.fillStyle='rgba(60,40,20,.8)';
      for(const nx of[26,w-26]){g.beginPath();g.arc(nx,row*64+32,2.6,0,7);g.fill()} // 板钉
    }
  });
  floorTex.wrapS=floorTex.wrapT=T.RepeatWrapping;floorTex.repeat.set(2.2,1.8);
  const wallTex=canvasTex(512,256,(g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);
    gr.addColorStop(0,'#f8ecd2');gr.addColorStop(.72,'#f0dcb4');gr.addColorStop(1,'#e6cf9e');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
    // 团花暗纹（低对比，与城镇暖奶油立面同温）
    g.strokeStyle='rgba(184,146,92,.20)';g.lineWidth=1.6;
    for(let x=32;x<w;x+=64)for(let y=28;y<h-76;y+=52){
      g.beginPath();g.arc(x,y,13,0,7);g.stroke();
      g.beginPath();g.arc(x,y,6,0,7);g.stroke();
      for(let k=0;k<4;k++){const a=k*Math.PI/2+.78;
        g.beginPath();g.arc(x+Math.cos(a)*13,y+Math.sin(a)*13,4.6,0,7);g.stroke()}}
    for(let i=0;i<700;i++){g.fillStyle=`rgba(160,124,76,${intRng()*.07})`;
      g.fillRect(intRng()*w,intRng()*(h-70),2,2)} // 灰泥颗粒
    // 木裙板：竖板+压条+高光
    const wg=g.createLinearGradient(0,h-58,0,h);
    wg.addColorStop(0,'#b08254');wg.addColorStop(1,'#8a5f38');
    g.fillStyle=wg;g.fillRect(0,h-58,w,58);
    for(let x=0;x<w;x+=64){g.fillStyle='rgba(70,44,20,.65)';g.fillRect(x,h-58,3,58);
      g.fillStyle='rgba(255,232,190,.28)';g.fillRect(x+3,h-58,2,58);
      g.strokeStyle='rgba(122,84,44,.45)';g.lineWidth=1;
      for(let i=0;i<4;i++){const gx=x+10+intRng()*46;
        g.beginPath();g.moveTo(gx,h-54);g.lineTo(gx+3,h-4);g.stroke()}}
    g.fillStyle='#7a4e2c';g.fillRect(0,h-66,w,8);
    g.fillStyle='rgba(255,240,210,.4)';g.fillRect(0,h-66,w,2);
  });
  wallTex.wrapS=T.RepeatWrapping;wallTex.repeat.set(3,1);
  const rugTex=canvasTex(384,288,(g,w,h)=>{
    g.fillStyle='#a84842';g.fillRect(0,0,w,h);
    for(let i=0;i<2600;i++){g.fillStyle=`rgba(${140+intRng()*90|0},${52+intRng()*40|0},44,${intRng()*.16})`;
      g.fillRect(intRng()*w,intRng()*h,2.4,1.4)} // 织物绒感
    g.strokeStyle='#8c3630';g.lineWidth=16;g.strokeRect(8,8,w-16,h-16);
    g.strokeStyle='#f2d492';g.lineWidth=3;g.strokeRect(20,20,w-40,h-40);
    // 回纹边
    g.strokeStyle='#e8c87a';g.lineWidth=2.6;
    const key=(x,y,dx,dy)=>{g.beginPath();g.moveTo(x,y);g.lineTo(x+dx*13,y);
      g.lineTo(x+dx*13,y+dy*13);g.lineTo(x+dx*4,y+dy*13);g.lineTo(x+dx*4,y+dy*5);g.stroke()};
    for(let x=30;x<w-36;x+=24){key(x,27,1,1);key(x,h-27,1,-1)}
    for(let y=54;y<h-60;y+=24){key(27,y,1,1);key(w-27,y,-1,1)}
    g.strokeStyle='#f2d492';g.lineWidth=2.4;g.strokeRect(48,48,w-96,h-96);
    // 中央团花牡丹
    const cx=w/2,cy=h/2;
    for(let ring=0;ring<3;ring++)for(let k=0;k<8;k++){const a=k/8*6.283+ring*.39;
      g.fillStyle=['#e88a7a','#f2b8a0','#f6d9a0'][ring];
      g.beginPath();g.ellipse(cx+Math.cos(a)*(34-ring*9),cy+Math.sin(a)*(26-ring*7),
        17-ring*3.6,11-ring*2.4,a,0,7);g.fill()}
    g.fillStyle='#f2d492';g.beginPath();g.arc(cx,cy,10,0,7);g.fill();
    g.fillStyle='#c96a3c';g.beginPath();g.arc(cx,cy,5,0,7);g.fill();
    g.fillStyle='rgba(242,212,146,.85)';
    for(let x=76;x<w-60;x+=44)for(let y=72;y<h-56;y+=42){
      if(Math.hypot(x-cx,y-cy)<62)continue;
      g.beginPath();g.moveTo(x,y-7);g.lineTo(x+7,y);g.lineTo(x,y+7);g.lineTo(x-7,y);g.closePath();g.fill()}
  });
  const sunsetTex=canvasTex(384,256,(g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);
    gr.addColorStop(0,'#8a7ab8');gr.addColorStop(.4,'#e88a8a');
    gr.addColorStop(.72,'#f6b86a');gr.addColorStop(1,'#fbe0a8');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
    const sunG=g.createRadialGradient(w*.62,h*.66,4,w*.62,h*.66,74);
    sunG.addColorStop(0,'rgba(255,246,210,.98)');sunG.addColorStop(.32,'rgba(255,224,160,.85)');
    sunG.addColorStop(1,'rgba(255,210,150,0)');
    g.fillStyle=sunG;g.fillRect(0,0,w,h);
    g.fillStyle='#fff6d8';g.beginPath();g.arc(w*.62,h*.66,24,0,7);g.fill();
    g.fillStyle='rgba(255,240,225,.75)';
    for(const [x,y,r] of [[66,44,34],[196,32,26],[310,56,38],[128,72,22]]){
      g.beginPath();g.ellipse(x,y,r,r*.32,0,0,7);g.fill();
      g.beginPath();g.ellipse(x+r*.5,y+5,r*.62,r*.24,0,0,7);g.fill()}
    // 远山三层+宝塔剪影+河面反光
    const ridge=(col,base,amp,seedOff)=>{g.fillStyle=col;g.beginPath();g.moveTo(0,h);
      for(let x=0;x<=w;x+=16)g.lineTo(x,base-Math.abs(Math.sin(x*.021+seedOff))*amp-Math.sin(x*.05+seedOff*2)*6);
      g.lineTo(w,h);g.closePath();g.fill()};
    ridge('rgba(122,104,158,.75)',h*.84,44,1.2);
    ridge('rgba(92,74,122,.88)',h*.92,34,3.4);
    g.fillStyle='#463a66';
    const tx=w*.24,ty=h*.72;
    for(let i=0;i<4;i++){const tw=30-i*5.4;
      g.fillRect(tx-tw/2,ty+i*13,tw,11);
      g.beginPath();g.moveTo(tx-tw/2-7,ty+i*13);g.lineTo(tx,ty+i*13-9);
      g.lineTo(tx+tw/2+7,ty+i*13);g.closePath();g.fill()}
    g.fillRect(tx-1.6,ty-22,3.2,14);
    ridge('#3e3460',h*1.0,20,5.1);
    g.fillStyle='rgba(255,230,180,.5)';
    for(let i=0;i<22;i++){const y=h*.9+intRng()*h*.09;
      g.fillRect(w*.5+intRng()*w*.26,y,14+intRng()*30,1.8)}
    // 归鸟+樱枝入窗
    g.strokeStyle='rgba(70,52,84,.85)';g.lineWidth=2;
    for(const [x,y] of [[92,58],[122,44],[286,38]]){
      g.beginPath();g.moveTo(x-8,y);g.quadraticCurveTo(x-2,y-5,x,y);
      g.quadraticCurveTo(x+2,y-5,x+8,y);g.stroke()}
    g.strokeStyle='#5a4038';g.lineWidth=5;g.beginPath();
    g.moveTo(w,6);g.quadraticCurveTo(w*.86,26,w*.78,58);g.stroke();
    g.lineWidth=3;g.beginPath();g.moveTo(w*.88,24);g.quadraticCurveTo(w*.8,20,w*.74,34);g.stroke();
    for(let i=0;i<26;i++){const t=intRng();
      g.fillStyle=i%3?'rgba(248,184,198,.92)':'rgba(255,222,230,.95)';
      g.beginPath();g.arc(w-t*w*.24+(intRng()-.5)*22,8+t*52+(intRng()-.5)*18,
        3.4+intRng()*3.6,0,7);g.fill()}
  });
  const woodTex=canvasTex(256,256,(g,w,h)=>{ // 家具木纹（灰度暖棕，材质 color 染色）
    g.fillStyle='#c8a878';g.fillRect(0,0,w,h);
    for(let i=0;i<64;i++){const y=intRng()*h;
      g.strokeStyle=`rgba(${110+intRng()*60|0},${72+intRng()*40|0},36,${.16+intRng()*.3})`;
      g.lineWidth=.8+intRng()*2.2;g.beginPath();g.moveTo(0,y);
      g.bezierCurveTo(w*.3,y+intRng()*6-3,w*.7,y+intRng()*6-3,w,y);g.stroke()}
    for(let i=0;i<5;i++){const kx=intRng()*w,ky=intRng()*h;
      g.strokeStyle='rgba(96,62,32,.55)';g.lineWidth=1.6;
      g.beginPath();g.ellipse(kx,ky,6,3.6,.4,0,7);g.stroke();
      g.beginPath();g.ellipse(kx,ky,2.8,1.7,.4,0,7);g.stroke()}
    g.fillStyle='rgba(255,240,210,.16)';g.fillRect(0,0,w,10);
  });
  woodTex.wrapS=woodTex.wrapT=T.RepeatWrapping;
  const stoneTex=canvasTex(256,256,(g,w,h)=>{ // 青石（内院地面/壁炉/台基）
    g.fillStyle='#9aa39a';g.fillRect(0,0,w,h);
    for(let i=0;i<2400;i++){const v=128+intRng()*70|0;
      g.fillStyle=`rgba(${v-14},${v},${v-18},${.14+intRng()*.24})`;
      g.fillRect(intRng()*w,intRng()*h,2.6,2)}
    g.strokeStyle='rgba(84,96,86,.75)';g.lineWidth=3;
    for(let i=0;i<=2;i++){g.beginPath();g.moveTo(i*128,0);g.lineTo(i*128,h);g.stroke();
      g.beginPath();g.moveTo(0,i*128);g.lineTo(w,i*128);g.stroke()}
    g.strokeStyle='rgba(226,234,220,.4)';g.lineWidth=1.4;
    for(let i=0;i<=2;i++){g.beginPath();g.moveTo(i*128+3,0);g.lineTo(i*128+3,h);g.stroke()}
    for(let i=0;i<26;i++){g.fillStyle=`rgba(110,140,92,${.1+intRng()*.22})`; // 苔痕
      g.beginPath();g.ellipse(intRng()*w,intRng()*h,5+intRng()*13,3+intRng()*7,intRng()*3,0,7);g.fill()}
  });
  stoneTex.wrapS=stoneTex.wrapT=T.RepeatWrapping;stoneTex.repeat.set(4.5,3.5);
  const fabricTex=canvasTex(192,192,(g,w,h)=>{ // 织物（被褥/帘幔/成衣，浅底染色）
    g.fillStyle='#f4ead8';g.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=3){g.fillStyle=y%6?'rgba(180,160,130,.16)':'rgba(255,252,244,.2)';
      g.fillRect(0,y,w,1.4)}
    g.strokeStyle='rgba(168,140,104,.34)';g.lineWidth=1.5;
    for(let x=24;x<w;x+=48)for(let y=24;y<h;y+=48){
      g.beginPath();g.arc(x,y,9,0,7);g.stroke();
      g.beginPath();g.arc(x,y,3.6,0,7);g.stroke()}
  });
  fabricTex.wrapS=fabricTex.wrapT=T.RepeatWrapping;
  const paperTex=canvasTex(192,256,(g,w,h)=>{ // 屏风宣纸梅画
    const gr=g.createLinearGradient(0,0,0,h);
    gr.addColorStop(0,'#faf0da');gr.addColorStop(1,'#f0deb8');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
    g.strokeStyle='rgba(90,64,44,.9)';g.lineWidth=5;g.beginPath();
    g.moveTo(18,h-14);g.quadraticCurveTo(64,h*.62,96,h*.44);
    g.quadraticCurveTo(122,h*.3,158,h*.16);g.stroke();
    g.lineWidth=3;g.beginPath();g.moveTo(82,h*.52);
    g.quadraticCurveTo(58,h*.4,34,h*.34);g.stroke();
    g.beginPath();g.moveTo(112,h*.36);g.quadraticCurveTo(136,h*.34,162,h*.42);g.stroke();
    for(let i=0;i<34;i++){const t=intRng();
      const x=26+t*132+(intRng()-.5)*36,y=h-24-t*(h*.72)+(intRng()-.5)*30;
      g.fillStyle=i%4?'rgba(232,120,138,.9)':'rgba(250,196,206,.95)';
      for(let k=0;k<5;k++){const a=k/5*6.283;
        g.beginPath();g.arc(x+Math.cos(a)*4.4,y+Math.sin(a)*4.4,3.8,0,7);g.fill()}
      g.fillStyle='#e8b64c';g.beginPath();g.arc(x,y,2,0,7);g.fill()}
    g.fillStyle='rgba(196,60,44,.92)';g.fillRect(w-38,h-52,24,24); // 朱印
    g.fillStyle='#faf0da';g.font='bold 15px serif';g.textAlign='center';
    g.fillText('山',w-26,h-34);
  });
  const paintedBeamTex=canvasTex(512,64,(g,w,h)=>{ // 彩画梁带（青绿+金线+团花，大宅/内院）
    g.fillStyle='#3f6a62';g.fillRect(0,0,w,h);
    g.fillStyle='#2e5048';g.fillRect(0,0,w,9);g.fillRect(0,h-9,w,9);
    g.fillStyle='#e8c87a';g.fillRect(0,10,w,2.4);g.fillRect(0,h-13,w,2.4);
    for(let x=32;x<w;x+=64){
      g.strokeStyle='#e8c87a';g.lineWidth=2.2;
      g.beginPath();g.arc(x,h/2,15,0,7);g.stroke();
      g.fillStyle='#d96a5a';g.beginPath();g.arc(x,h/2,8.5,0,7);g.fill();
      g.fillStyle='#f6d9a0';g.beginPath();g.arc(x,h/2,3.6,0,7);g.fill();
      g.strokeStyle='rgba(168,216,196,.8)';g.lineWidth=2;
      g.beginPath();g.moveTo(x+17,h/2);g.quadraticCurveTo(x+32,h/2-13,x+47,h/2);g.stroke();
      g.beginPath();g.moveTo(x+17,h/2);g.quadraticCurveTo(x+32,h/2+13,x+47,h/2);g.stroke()}
  });
  paintedBeamTex.wrapS=T.RepeatWrapping;paintedBeamTex.repeat.set(2.4,1);
  const lampTex=canvasTex(128,128,(g,w,h)=>{ // 灯笼肋纹（浅底，emissive 同图）
    g.fillStyle='#fff2dc';g.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=10){const gr=g.createLinearGradient(x,0,x+10,0);
      gr.addColorStop(0,'rgba(160,110,60,.42)');gr.addColorStop(.5,'rgba(255,252,240,.1)');
      gr.addColorStop(1,'rgba(160,110,60,.42)');g.fillStyle=gr;g.fillRect(x,0,10,h)}
    g.fillStyle='rgba(196,60,44,.85)';
    g.beginPath();g.arc(w/2,h/2,17,0,7);g.fill();
    g.fillStyle='#fff2dc';g.font='bold 21px serif';g.textAlign='center';
    g.fillText('福',w/2,h/2+7);
  });
  lampTex.wrapS=T.RepeatWrapping;
  /* 第15轮 室内内存/性能：14 间室内原各自创建 blob/AO canvas 贴图、墙面/窗/灯笼
     材质与地板/地毯几何（贴图审计 128x128×14 + 16x64×14 即此），且家具 ~112 mesh/间
     未批处理。现共享贴图/材质/几何 + 家具静态批处理（透明 blob/AO/辉光除外，
     主人 NPC 部件嵌套不入批）；光源改场景级常驻（见 interiorWarm）。 */
  const intShared=(()=>{
    const blobC=document.createElement('canvas');blobC.width=blobC.height=128;
    {const g=blobC.getContext('2d'),gr=g.createRadialGradient(64,64,6,64,64,62);
     gr.addColorStop(0,'rgba(52,34,18,.42)');gr.addColorStop(.7,'rgba(52,34,18,.18)');gr.addColorStop(1,'rgba(52,34,18,0)');
     g.fillStyle=gr;g.fillRect(0,0,128,128)}
    const aoC=document.createElement('canvas');aoC.width=16;aoC.height=64;
    {const g=aoC.getContext('2d'),gr=g.createLinearGradient(0,0,0,64);
     gr.addColorStop(0,'rgba(52,34,18,0)');gr.addColorStop(1,'rgba(52,34,18,.34)');
     g.fillStyle=gr;g.fillRect(0,0,16,64)}
    return {
      blobGeo:new T.PlaneGeometry(1,1),
      blobMat:new T.MeshBasicMaterial({map:new T.CanvasTexture(blobC),transparent:true,depthWrite:false}),
      aoGeo:new T.PlaneGeometry(18,1.6),
      aoMat:new T.MeshBasicMaterial({map:new T.CanvasTexture(aoC),transparent:true,depthWrite:false}),
      floorGeo:new T.PlaneGeometry(18,14),
      floorMat:new T.MeshStandardMaterial({map:floorTex,roughness:.62,
        envMap:window.__skyEnv,envMapIntensity:.32}), // 第30轮 木地板微光泽
      rugGeo:new T.PlaneGeometry(7.6,5.4),
      rugMat:new T.MeshStandardMaterial({map:rugTex,roughness:.96}),
      wallMat:new T.MeshStandardMaterial({map:wallTex,roughness:.94}),
      stoneMat:new T.MeshStandardMaterial({map:stoneTex,roughness:.92}),
      beamMat:new T.MeshStandardMaterial({map:paintedBeamTex,roughness:.8}),
      paperMat:new T.MeshStandardMaterial({map:paperTex,roughness:.92,
        emissive:'#fff2dc',emissiveMap:paperTex,emissiveIntensity:.14}),
      woodMats:new Map(),fabricMats:new Map(),
      // 木色收敛三档+红漆：批处理按材质分组，色阶越多 drawcall 越多
      woodMat(c){const k=c==='#c04a38'?c:
          ['#d8b47e','#c49a68','#c9a878'].includes(c)?'#d8b47e':
          ['#8a6238','#7a5636'].includes(c)?'#8a6238':'#b98a5c';
        if(!this.woodMats.has(k))this.woodMats.set(k,
          new T.MeshStandardMaterial({color:k,map:woodTex,roughness:.78}));
        return this.woodMats.get(k)},
      fabricMat(c){const k=['#fff6e6','#ffffff','#f8ecd2'].includes(c)?'#fff6e6':c;
        if(!this.fabricMats.has(k))this.fabricMats.set(k,
          new T.MeshStandardMaterial({color:k,map:fabricTex,roughness:.94}));
        return this.fabricMats.get(k)},
      glowTex:(()=>{const c=document.createElement('canvas');c.width=c.height=128;
        const g=c.getContext('2d'),gr=g.createRadialGradient(64,64,2,64,64,62);
        gr.addColorStop(0,'rgba(255,214,150,.9)');gr.addColorStop(.4,'rgba(255,190,120,.38)');
        gr.addColorStop(1,'rgba(255,180,110,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);
        return new T.CanvasTexture(c)})(),
      winGeo:new T.PlaneGeometry(4.6,3.1),
      winMat:new T.MeshBasicMaterial({map:sunsetTex}),
      roundGeo:new T.CircleGeometry(1.05,28),
      glowGeo:new T.PlaneGeometry(6.4,4.6),
      glowMat:new T.MeshBasicMaterial({color:'#ffb87a',transparent:true,opacity:.16,blending:T.AdditiveBlending,depthWrite:false}),
      lampMats:new Map(),
      lampMat(c){if(!this.lampMats.has(c))this.lampMats.set(c,
        new T.MeshStandardMaterial({color:c,map:lampTex,emissive:c,
          emissiveMap:lampTex,emissiveIntensity:.72,roughness:.6}));
        return this.lampMats.get(c)},
      exitLampMat:new T.MeshStandardMaterial({color:'#ffd76a',emissive:'#f2b84c',emissiveIntensity:.9}),
    };})();
  /* ===== 第23轮 NPC 名字 randomize（按建筑职业）=====
     室内 host 按店名职业命名：随机姓名池（姓+名）+ 职业称号，显示为
     「李青囊 · 大夫」式；百草药房固定李姓（李大夫）、云裳裁缝固定沈姓
     （沈掌柜，与 game.js 裁缝台词对应）。用 Math.random 不动种子 rand
     序列（城镇布局不漂移）；全城 host 姓名去重（dialog 按名查找）。
     标签（mark）与对话（world.dialog 按 userData.name 查找）同源。 */
  const NAME_SURNAMES=['王','刘','陈','杨','周','吴','徐','孙','胡','朱','林','何','郭','罗','梁','宋','郑','谢','韩','唐','冯','董','萧','程','曹','袁','邓','许','傅','曾','彭','吕','苏','卢','蒋','蔡','贾','丁','魏','薛','叶','阎','余','潘','杜','戴','夏','钟','汪','田','任','姜','范','方','石','姚','谭','廖','邹','熊','金','陆','郝','孔','白','崔','康','毛','邱','秦','江','史','顾','侯','邵','孟','龙','万','段','雷','钱','汤','尹','黎','易','常','武','莫','贺','赖','龚','文'];
  const NAME_GIVEN_F=['青囊','晚晴','若兰','映雪','听雨','归雁','采薇','望舒','清晏','扶苏','云舒','月白','栖迟','南枝','北渚','长乐','未央','知夏','半夏','青黛','素问','灵枢','白芷','紫苏','菖蒲','茯苓','雪见','重楼','景天','飞蓬'];
  const NAME_GIVEN_M=['青山','听松','归朴','望岳','临风','栖云','长庚','景行','行止','知远','守拙','怀瑾','握瑜','清晏','明轩','子瞻','伯言','仲谋','叔夜','季长','元直','公瑾','子敬','士元','孔明','子龙','云长','翼德','孟起','汉升'];
  const usedNpcNames=new Set();
  function randomNpcName(gender,surname){
    for(let k=0;k<40;k++){
      const sur=surname||NAME_SURNAMES[Math.floor(Math.random()*NAME_SURNAMES.length)];
      const pool=gender==='f'?NAME_GIVEN_F:NAME_GIVEN_M;
      const full=sur+pool[Math.floor(Math.random()*pool.length)];
      if(!usedNpcNames.has(full)){usedNpcNames.add(full);return full}}
    return (surname||'云')+'客'+usedNpcNames.size;
  }
  const HOST_ROLES={
    innInside:{title:'云来客栈掌柜',gender:'f',dialog:['客官里边请，楼上上房热水都备好了，楼梯在东边。','出门在外，饭要吃热的，觉要睡够的。','云津的屋檐都是灵瓦，听说最近巡捕总在捉拿拆房的灵宠。','若要过夜，记得关好朝街的木门。']},
    teaInside:{title:'茶博士',gender:'f',dialog:['新到的云雾茶，客官尝尝这盏。','忙里偷闲喝盏茶，日子才有滋味。','听雨茶堂的茶，配河边樱花最妙。','灵宠也爱闻茶香，莫让它打翻茶盏。']},
    warehouseInside:{title:'仓管',gender:'f',dialog:['旧仓楼的货都登记在册，阁楼上是陈年灵草。','仓里潮气重，灵草得勤翻晒。','夜里仓门落锁，巡捕都查过了。']},
    eastInside:{title:'临溪小筑主人',gender:'f',dialog:['溪边风凉，客官进来坐坐。','这小筑临水，夜里能听见鱼跃。','河岸樱花开了，沿河走最美。']},
    southInside:{title:'南街民居主人',gender:'f',dialog:['南街热闹，客官随便坐。','街坊们都去河边看樱花了。','听说东门银杏大道又黄了。']},
    shopInside:{title:'织锦坊织娘',gender:'f',dialog:['姑娘看看这匹云锦，灵狐很喜欢在上面打滚。','火浣丝耐烧，霜纹缎清凉，可以装点你的洞天。','新织的樱花纹缎子，刚下机。']},
    tailorInside:{title:'掌柜',gender:'m',surname:'沈',dialog:['来了客官，来换一套新衣裳吧。','这身料子配你的灵宠正好。']},
    pharmacyInside:{title:'大夫',gender:'f',surname:'李',dialog:['客官哪里不舒服？先把个脉。','身子是自己的，累了就歇，别硬撑。','百草药房的灵草都是清晨采的。','灵宠若蔫了，喂点清心散就好。']},
    plantInside:{title:'老板',gender:'m',surname:'沈',dialog:['在忙也要好好吃饭哦，记得去江边钓鱼给听听吃。','新到的稻种，种下去，日子就有了盼头。','听听最近胃口好吗？江边的鱼最鲜，钓两条给它补补。','种田养鱼都是慢功夫，人也一样，慢慢来。']},
    fishInside:{title:'鱼苗店掌柜',gender:'f',dialog:['鱼苗刚到，条条精神。','钓上来的鱼先给听听尝一口，它高兴一整天。','塘里养满五小时，就能收鱼喂宠。','河边钓鱼也行，就是费时。']},
    homeInside:{title:'归心居主人',gender:'m',dialog:['归心阵在屋里，客官自便。','楼上是老夫的书斋，推窗能望见双河。','老夫守这归心居大半辈子了。']},
    houseInside0:{title:'听松居主人',gender:'f',dialog:['寒舍简陋，客官随便坐。','夜里能听见松涛，睡得香。']},
    houseInside1:{title:'望月楼主人',gender:'f',dialog:['客官随便坐，茶在楼上望月阁。','楼上望月，云津夜景最好。']},
    houseInside2:{title:'临风阁主人',gender:'m',dialog:['寒舍简陋，客官随便坐。','这院子是祖上留下的，枫叶红时最美。']},
    houseInside3:{title:'栖云轩主人',gender:'f',dialog:['寒舍简陋，客官随便坐。','听说上京区的四合院又涨价了。']},
    houseInside4:{title:'归朴堂主人',gender:'m',dialog:['寒舍简陋，客官随便坐。','归朴堂不求气派，求个心安。']},
    siheyuanInside:{title:'四合院管家',gender:'m',dialog:['客官请进，内院石榴正开花。','正房在北、厢房在东西，影壁后头是门房。','院里水缸莲叶正盛，狗儿守着院子呢。']},
    koiInside:{title:'园林主人',gender:'f',dialog:['客官请进，锦鲤池边风凉，茶室备了新茶。','西边新修了西湖堤，湖心亭坐坐，看飞鸟掠过小城，最解乏。','这园子是照着苏式园林修的：池、桥、竹泉、石灯，一样不少。','池中锦鲤认人，听见脚步就聚过来讨食。']},
    mansionInside:{title:'豪宅管家',gender:'m',dialog:['老爷回府了，内院都收拾停当。','正房、厢房、抄手游廊，一应俱全。','石榴树下备了茶，客官请坐。']},
  };
  /* ===== 第28轮 室内分级（按建筑气派程度）=====
     grand 大宅：挑高墙+二楼回廊/雅座/上房/书斋/阁楼，东侧楼梯上下；
     courtyard 四合院内院：露天庭院+正房台基+东西厢房+影壁+抄手游廊；
     shop 商铺：柜台货架+幡帘价签+行业小件；house 民居：灶台祭台木柴；
     cottage 我的小屋：壁炉串灯宠物窝，温馨小尺度。
     上下楼机制：楼梯剖面 stairYAt + 回廊地面（curY 区分楼上/楼下，
     栏杆侧/楼梯侧栏 canWalk 拦截防跳楼穿模），障碍带 floor 字段分层。 */
  const INT_TIER={innInside:'grand',teaInside:'grand',homeInside:'grand',
    houseInside1:'grand',warehouseInside:'grand',
    siheyuanInside:'courtyard',mansionInside:'courtyard',koiInside:'garden',
    shopInside:'shop',tailorInside:'shop',pharmacyInside:'shop',
    plantInside:'shop',fishInside:'shop',playerInside:'cottage'};
  const INT_UPPER=new Set(Object.keys(INT_TIER).filter(k=>INT_TIER[k]==='grand'));
  const STAIR={x0:6.55,x1:8.3,zBot:2.8,zTop:-4.2,h:3};
  function stairYAt(z){return STAIR.h*Math.min(1,Math.max(0,(STAIR.zBot-z)/(STAIR.zBot-STAIR.zTop)))}
  function interiorGroundAt(id,x,z,curY){
    if(INT_UPPER.has(id)){
      if(x>=STAIR.x0&&z<=STAIR.zBot&&z>=STAIR.zTop)return stairYAt(z);
      if(z<STAIR.zTop+.12)return curY>1.2?STAIR.h:0; // 回廊下/上（+.12 防栏杆线 z=-4.2 精确落点掉层）
      return 0;
    }
    if(INT_TIER[id]==='garden'){if(Math.abs(x-3.2)<.85&&z>=-.7&&z<=3.9)return .33+Math.sin((z+.6)/4.4*Math.PI)*.55;if(x>-8.1&&x<-1.1&&z>-6.7&&z<-2.1)return .6;return 0}
    if(INT_TIER[id]==='courtyard')return .36*Math.min(1,Math.max(0,(-4.6-z)/.8)); // 正房台基石阶
    if(id==='playerInside'&&x>-1.2&&x<5.6&&z>.4&&z<5.6)return -.42; // 第40轮 下沉客厅坑底
    return 0;
  }
  window.__intTier=INT_TIER;window.__interiorGroundAt=interiorGroundAt;window.__stair=STAIR;
  function interior(id,name,palette='npcHanfu',type='house'){
    const isPlayer=type==='player';
    const tier=INT_TIER[id]||'house',grand=tier==='grand',garden=tier==='garden',court=tier==='courtyard'||garden;
    const root=group(scene);roots[id]=root;homes.set(id,{x:0,z:0});
    beginBatch(); // 家具静态件批处理，函数末尾 endBatch(root)
    const solid=(x,z,w,d,floor=0)=>obstacles.push({zone:id,x,z,w,d,floor});
    // 底座平台（diorama 剖面感）
    box(root,'#8a6a4a',0,-.42,0,18.8,.84,14.8).material=intShared.woodMat('#9a7a52');
    box(root,'#a37c52',0,-.06,0,18.4,.14,14.4).material=intShared.woodMat('#b98a5c');
    const fl=new T.Mesh(intShared.floorGeo,intShared.floorMat);
    fl.rotation.x=-Math.PI/2;fl.position.y=.02;fl.receiveShadow=true;root.add(fl);
    if(court){ // 内院青石板庭院（盖木地板）+ 中央十字甬道
      box(root,'#9aa39a',0,.045,0,18,.05,14).material=intShared.stoneMat;
      box(root,'#b8bcae',0,.075,.6,3.2,.03,12.6);box(root,'#b8bcae',0,.075,.6,16.6,.03,2.6);
      for(let i=-4;i<=4;i++){box(root,'#8a938a',i*1.9,.09,6.2,.14,.03,1.4);
        box(root,'#8a938a',-8.2,.09,i*1.55,1.2,.03,.14);box(root,'#8a938a',8.2,.09,i*1.55,1.2,.03,.14)}
    }else{
      const rug=new T.Mesh(intShared.rugGeo,intShared.rugMat);
      rug.rotation.x=-Math.PI/2;rug.position.set(.4,.045,.6);rug.receiveShadow=true;
      if(grand)rug.scale.set(1.22,1.18,1);if(tier==='cottage')rug.scale.set(.82,.85,1);
      root.add(rug);
    }
    // 室内暖光改场景级常驻 interiorWarm/interiorFill（moveRealm 点亮），此处不再建光源
    root.userData.blob=(x,z,r)=>{const b=new T.Mesh(intShared.blobGeo,intShared.blobMat);
      b.scale.set(r*2,r*2,1);
      b.rotation.x=-Math.PI/2;b.position.set(x,.055,z);b.renderOrder=1;root.add(b)};
    // 墙根 AO 渐变（共享）
    const ao=new T.Mesh(intShared.aoGeo,intShared.aoMat);
    ao.rotation.x=-Math.PI/2;ao.position.set(0,.05,-6.1);ao.renderOrder=1;root.add(ao);
    // 后墙 + 左墙（前/右无墙）；大宅挑高 6.5 容二楼回廊，内院正房 5.6
    const wallMat=intShared.wallMat,wallH=grand?6.5:court?5.6:5.2;
    if(!isPlayer){ // 第41轮 小家整张地图：不建剖面小屋后/左墙（格栅/障子/水墨作隔断，外墙在整图扩展段）
    const back=box(root,'#f2e0bc',0,wallH/2,-7.1,18.4,wallH,.4);back.material=wallMat;
    const left=box(root,'#f2e0bc',-9.1,wallH/2,0,.4,wallH,14.4);left.material=wallMat;
    box(root,'#7a5636',0,wallH+.12,-7.1,18.6,.34,.55).material=intShared.woodMat('#a87c50');
    box(root,'#7a5636',-9.1,wallH+.12,0,.55,.34,14.6).material=intShared.woodMat('#a87c50');
    box(root,'#8a6238',-9.1,wallH/2,-7.1,.55,wallH+.3,.55).material=intShared.woodMat('#b98a5c');}
    // 第30轮 彩画梁带（大宅/内院整幅、商铺民居窄带）+ 踢脚压条
    if(!isPlayer){const bh=grand||court?.62:.4,by=wallH-(grand||court?.55:.42);
     box(root,'#3f6a62',0,by,-6.86,18.3,bh,.1).material=intShared.beamMat;
     const lb=box(root,'#3f6a62',-8.86,by,0,.1,bh,14.3);lb.material=intShared.beamMat;
     box(root,'#7a5636',0,.34,-6.86,18.3,.14,.1).material=intShared.woodMat('#8a6238');
     box(root,'#7a5636',-8.86,.34,0,.1,.14,14.3).material=intShared.woodMat('#8a6238');}
    if(grand){ // 大宅：朱红立柱 + 二楼高窗带（晚霞格窗）+ 藻井横梁
      for(const px of[-8.55,-4.3,0,4.3,8.55]){
        box(root,'#a83224',px,wallH/2,-6.82,.34,wallH,.3).material=intShared.woodMat('#c04a38');
        box(root,'#9aa39a',px,.22,-6.82,.56,.44,.52).material=intShared.stoneMat;}
      for(const px of[-6.4,-2.15,2.15,6.4]){
        const uw=new T.Mesh(intShared.winGeo,intShared.winMat);
        uw.scale.set(.42,.42,1);uw.position.set(px,5.62,-6.86);root.add(uw);
        box(root,'#7a5636',px,6.32,-6.84,2.1,.13,.12);box(root,'#7a5636',px,4.92,-6.84,2.1,.13,.12);
        box(root,'#7a5636',px,5.62,-6.84,.1,1.45,.1);
      }
      // 无横梁：剖面 diorama 相机自东南上方看入，横梁会整幅挡视线（截图眼验）
    }
    if(court&&!garden){ // 正房门面：朱柱+格扇门+檐口（台基/匾额在 courtyardDecor）
      for(const px of[-8.4,-5.6,-2.8,2.8,5.6,8.4]){
        box(root,'#a83224',px,2.5,-6.8,.4,5,.34).material=intShared.woodMat('#c04a38');
        box(root,'#9aa39a',px,.55,-6.8,.62,.4,.56).material=intShared.stoneMat;}
      for(const px of[-4.2,-1.4,1.4,4.2]){
        box(root,'#f6e8cc',px,2.35,-6.84,2.45,3.9,.14).material=intShared.fabricMat('#f8ecd2');
        box(root,'#7a4e2c',px,4.36,-6.8,2.6,.18,.16);box(root,'#7a4e2c',px,.42,-6.8,2.6,.18,.16);
        for(const gx of[-.8,0,.8])box(root,'#a4713e',px+gx,2.35,-6.76,.09,3.9,.08);
        for(const gy of[1.4,2.35,3.3])box(root,'#a4713e',px,gy,-6.76,2.45,.09,.08);
      }
      const eave=box(root,'#5a6a72',0,5.52,-6.35,18.8,.34,2);eave.rotation.x=.16;
      box(root,'#46688c',0,5.82,-6.7,18.8,.26,1.2);
      for(let i=0;i<15;i++)box(root,'#7d8a90',-8.4+i*1.2,5.72,-5.72,.5,.2,.34); // 瓦当
    }
    box(root,'#8a6238',9.05,1.1,-7.1,.4,2.2,.45);   // 右端残柱，提示剖面
    box(root,'#8a6238',-9.1,1.1,7.05,.45,2.2,.4);
    // 后墙大窗：晚霞 + 木格（内院露天无窗，正房格扇代替）
    if(!court){
    const win=new T.Mesh(intShared.winGeo,intShared.winMat);
    win.position.set(4.6,3.15,-6.86);root.add(win);
    const glow=new T.Mesh(intShared.glowGeo,intShared.glowMat);
    glow.position.set(4.6,3.15,-6.8);root.add(glow);
    {const shaftMat=intShared.glowMat.clone();shaftMat.opacity=.07;
     const shaft=new T.Mesh(new T.PlaneGeometry(4.4,7.6),shaftMat);
     shaft.position.set(3.9,1.9,-3.6);shaft.rotation.x=-1.02;shaft.renderOrder=2;
     root.add(shaft)} // 晚霞窗光束斜落地板
    box(root,'#7a5636',4.6,4.78,-6.84,4.95,.18,.14);box(root,'#7a5636',4.6,1.52,-6.84,4.95,.18,.14);
    for(const dx of [-2.38,-.8,.8,2.38])box(root,'#7a5636',4.6+dx,3.15,-6.84,.13,3.3,.12);
    box(root,'#7a5636',4.6,3.15,-6.84,4.9,.11,.12);
    // 左墙圆窗
    const round=new T.Mesh(intShared.roundGeo,intShared.winMat);
    round.position.set(-8.86,3.5,-2.5);round.rotation.y=Math.PI/2;root.add(round);
    const ringM=mesh(root,new T.TorusGeometry(1.08,.09,8,32),'#7a5636',-8.84,3.5,-2.5);ringM.rotation.y=Math.PI/2;
    }
    // 店名匾 + 挂画（大宅大匾金框 / 内院正房匾居中 / 商铺匾+竖幡）
    if(court){
      const cloth=finishes.plaquePlane(name,4.4,1.05);cloth.position.set(0,4.5,-6.7);root.add(cloth);
      box(root,'#8c2a20',0,5.1,-6.74,4.7,.18,.14);box(root,'#8c2a20',0,3.9,-6.74,4.7,.18,.14);
    }else if(grand){
      const cloth=finishes.plaquePlane(name,3.4,1.15);cloth.position.set(-2.15,4.42,-6.62);root.add(cloth);
      box(root,'#c9964c',-2.15,5.06,-6.66,3.65,.16,.12);box(root,'#c9964c',-2.15,3.78,-6.66,3.65,.16,.12);
    }else{
      const cloth=finishes.plaquePlane(name,2.9,1.05);cloth.position.set(-3.4,4.35,-6.86);root.add(cloth);
      box(root,'#7a5636',-3.4,4.95,-6.88,3.1,.14,.1);
      if(tier==='shop'){box(root,'#a83224',-6.9,3.1,-6.82,.62,2.6,.1);
        gem(root,'#ffd76a',-6.9,3.85,-6.74,.17,.22,.1);gem(root,'#ffd76a',-6.9,2.9,-6.74,.17,.22,.1)}
    }
    const scroll=finishes.plaquePlane('山海',1.15,2.5);scroll.position.set(-8.86,3.1,2.6);
    scroll.rotation.y=Math.PI/2;root.add(scroll);
    // 吊灯笼（大宅双排五盏挑高 / 内院檐下红灯 / 小屋串灯 / 其余三盏）
    const lampPts=grand?[[-6,-1.2,'#f28a6a'],[-3,.6,'#ffd76a'],[0,-1.2,'#f6a8c0'],[3,.6,'#ffd76a'],[5.6,-1.2,'#f28a6a']]
      :court?[[-6.2,-5.5,'#e2483d'],[-2.1,-5.5,'#e2483d'],[2.1,-5.5,'#e2483d'],[6.2,-5.5,'#e2483d']]
      :[[-4.5,-2.5,'#f28a6a'],[0,-.5,'#ffd76a'],[4.5,-2.5,'#f6a8c0']];
    {const glowPos=[];
    for(const [x,z,c] of lampPts){
      const ly=court?3.85:grand?5.15:4.25;
      box(root,'#6e5638',x,ly+.62,z,.05,grand?1.3:.9,.05);
      const lamp=gem(root,c,x,ly,z,.34,.42,.34);
      lamp.material=intShared.lampMat(c);
      glowPos.push(x,ly,z+.15);
      box(root,'#c9964c',x,ly-.47,z,.07,.26,.07);
    }
    // 灯笼辉光全屋 1 个 Points drawcall（原逐盏加色面）
    const gg=new T.BufferGeometry();
    gg.setAttribute('position',new T.Float32BufferAttribute(glowPos,3));
    const glowPts=new T.Points(gg,new T.PointsMaterial({size:2.3,map:intShared.glowTex,
      transparent:true,opacity:.5,depthWrite:false,blending:T.AdditiveBlending,
      sizeAttenuation:true}));
    glowPts.renderOrder=3;root.add(glowPts);}
    if(tier==='cottage'){ // 串灯弧（小屋温馨）
      for(let i=0;i<=10;i++){const t=i/10,lx=-6.5+t*13,lz=2.8-Math.sin(t*Math.PI)*1.6;
        const b=gem(root,['#ffd76a','#f6a8c0','#a8dc8e','#8fd0e8'][i%4],lx,4.35-Math.sin(t*Math.PI)*.55,lz,.13,.17,.13);
        b.material=intShared.lampMat(['#ffd76a','#f6a8c0','#a8dc8e','#8fd0e8'][i%4])}
    }
    /* 家具小件 */
    function table(x,z,r=1.05){root.userData.blob(x,z,r*1.25);
      pillar(root,'#a4713e',x,.78,z,r,r,.13,14).material=intShared.woodMat('#c49a68');
      ring(root,'#7a5636',x,.72,z,r*.96,.035);
      pillar(root,'#8a5a34',x,.38,z,.13,.2,.72,9).material=intShared.woodMat('#9a6c42');
      solid(x,z,r*.82,r*.82);
    }
    function stool(x,z,c='#c96a52'){
      pillar(root,c,x,.46,z,.34,.38,.14,11);
      pillar(root,'#8a5a34',x,.2,z,.1,.14,.4,8);
    }
    function shelf(x,z,rot,cols){
      const a=group(root,x,0,z);a.rotation.y=rot;
      for(const s of [-1,1])box(a,'#8a6238',s*1.55,1.5,0,.14,3,.55).material=intShared.woodMat('#9a6c42');
      for(let lvl=0;lvl<4;lvl++){
        box(a,'#a4713e',0,.32+lvl*.82,0,3.3,.11,.6).material=intShared.woodMat('#b98a5c');
        for(let i=0;i<7;i++){
          const c=cols[(lvl*7+i)%cols.length];
          if((lvl+i)%4===3)pillar(a,c,-1.3+i*.44,.62+lvl*.82,0,.15,.18,.5,9);
          else box(a,c,-1.3+i*.44,.6+lvl*.82,0,.34,.46,.42);
        }
      }
      box(a,'#7a5636',0,3.12,0,3.4,.16,.66).material=intShared.woodMat('#8a6238');
      solid(x,z,rot? .5:1.65,rot?1.65:.5);
    }
    function plant(x,z,s=1){
      const a=group(root,x,0,z);a.scale.setScalar(s);
      pillar(a,'#c96a52',0,.3,0,.34,.26,.6,11);
      for(let i=0;i<7;i++){const t=i/7*6.28;
        const leaf=gem(a,i%2?'#5da85e':'#74c268',Math.cos(t)*.34,.85+((i*37)%40)/100,Math.sin(t)*.34,.2,.42,.13);
        leaf.rotation.set(Math.sin(t)*.7,0,Math.cos(t)*.7);
      }
      solid(x,z,.4,.4);
    }
    function counter(x,z,w=4.6){root.userData.blob(x,z,w*.62);
      box(root,'#9a6c42',x,.62,z,w,1.24,1.05).material=intShared.woodMat('#b98a5c');
      box(root,'#c49a68',x,1.3,z,w+.3,.13,1.3).material=intShared.woodMat('#d8b47e');
      for(let i=0;i<Math.floor(w);i++)box(root,'#7a5636',x-w/2+.55+i*1.05,.62,z+.55,.1,1.05,.06);
      solid(x,z,w/2,.62);
    }
    function jars(x,z,n=4){
      for(let i=0;i<n;i++){
        const jx=x+(i%2)*.85,jz=z+Math.floor(i/2)*.85;
        gem(root,i%2?'#a85a44':'#8a6a52',jx,.52,jz,.42,.55,.42);
        pillar(root,'#6e4630',jx,1.1,jz,.2,.24,.16,10);
      }
      solid(x+.4,z+.4,.85,.85);
    }
    function crates(x,z){
      box(root,'#b98a52',x,.55,z,1.1,1.1,1.1).material=intShared.woodMat('#c9a878');
      box(root,'#a4713e',x+1.15,.55,z+.15,1.1,1.1,1.1).material=intShared.woodMat('#b98a5c');
      box(root,'#c99a62',x+.55,1.62,z+.05,1.05,1.05,1.05).material=intShared.woodMat('#d8b47e');
      for(const [cx,cz] of [[x,z],[x+1.15,z+.15],[x+.55,z+.05]])
        box(root,'#8a6238',cx,cz===z+.05?1.62:.55,cz+.57,1.12,.12,.05);
      solid(x+.55,z,.85,.7);
    }
    function bed(x,z,blanket='#7ab8c9'){root.userData.blob(x,z,2.1);
      box(root,'#8a6238',x,.42,z,2.1,.55,3.6).material=intShared.woodMat('#9a6c42');
      box(root,'#fff6e6',x,.78,z,1.95,.24,3.45).material=intShared.fabricMat('#fff6e6');
      box(root,blanket,x,.92,z+.55,1.98,.2,2.35).material=intShared.fabricMat(blanket);
      box(root,'#ffffff',x,1,z-1.35,1.25,.24,.75).material=intShared.fabricMat('#ffffff');
      box(root,'#7a5636',x,1.05,z-1.85,2.15,1.5,.16).material=intShared.woodMat('#8a6238');
      solid(x,z,1.1,1.85);
    }
    function screen(x,z,rot){
      const a=group(root,x,0,z);a.rotation.y=rot;
      for(let i=-1;i<=1;i++){
        const panel=box(a,'#f2e3c2',i*1.05,1.35,Math.abs(i)*.18,1.02,2.5,.08);
        panel.rotation.y=i*.42;panel.material=intShared.paperMat; // 宣纸梅画屏风
      }
      solid(x,z,rot?.5:1.55,rot?1.55:.5);
    }
    let hostAt=[0,-1.2];
    if(type==='garden'){hostAt=[-3.4,-3.4];
    }else if(type==='courtyard'){
      table(0,.6,1.12);stool(-1.35,.6,'#8a938a');stool(1.35,.6,'#8a938a');stool(0,1.95,'#a8b09a');
      gem(root,'#5d7a8a',0,1.02,.6,.22,.18,.22); // 石桌茶壶
      hostAt=[0,-5.55]; // 管家立正房台基
    }else if(type==='inn'){
      counter(-3.6,-5.6,5.2);jars(-7.2,-5.4,4);
      for(let i=0;i<5;i++)gem(root,['#c94f4f','#e8a13c','#7ab8c9'][i%3],-5.4+i*.95,1.62,-5.6,.17,.26,.17);
      table(2.8,-2.6);stool(1.6,-2.6);stool(4,-2.6);stool(2.8,-1.3,'#5d9474');
      table(-2.6,1.4);stool(-3.8,1.4);stool(-1.4,1.4,'#e8a13c');
      table(5.6,2.2,.95);stool(4.6,2.2);stool(6.6,2.2,'#7d6ab0');
      screen(7.6,-4.6,.5);plant(-8,4.8,1.15);plant(5.9,5.9,1); // 东南盆栽避让楼梯口
      hostAt=[-3.6,-3.85];
    }else if(type==='pharmacy'){
      // 百草药房：整面百子柜（小抽屉格+药名签）+ 柜台戥子 + 药架
      box(root,'#7a5636',-2.2,2.1,-6.55,11.6,4.2,.55).material=intShared.woodMat('#8a6238');
      for(let r=0;r<6;r++)for(let cix=0;cix<14;cix++){
        box(root,(r+cix)%2?'#9a6c42':'#a87c4e',-7.35+cix*.8,.62+r*.62,-6.24,.68,.5,.08);
        box(root,'#f6e8cc',-7.35+cix*.8,.62+r*.62,-6.19,.3,.2,.04);
      }
      solid(-2.2,-6.55,5.9,.45);
      counter(2.6,-3.6,5.4);
      box(root,'#c9964c',1.2,1.48,-3.6,1.15,.06,.1);          // 戥子秤杆
      gem(root,'#e8b64c',1.75,1.34,-3.6,.17,.12,.17);        // 秤盘
      for(let i=0;i<4;i++)gem(root,['#5da85e','#a8cc5e','#e8dcc0','#c9a878'][i],3.1+i*.72,1.55,-3.6,.2,.24,.2);
      table(-3.4,1.6,1.05);stool(-4.6,1.6);stool(-2.2,1.6,'#5d9474');
      shelf(-8.35,1.2,Math.PI/2,['#5da85e','#a8cc5e','#e8dcc0','#7ab8c9']);
      plant(8.1,5.2,1.15);jars(7.2,-5.6,4);
      hostAt=[2.6,-4.95];
    }else if(type==='tea'){
      for(const [x,z] of [[-3.4,-2.8],[2.6,-3.2],[-.4,1.8]]){
        box(root,'#8a6238',x,.34,z,2.3,.16,1.5);solid(x,z,1.2,.85);
        for(const s of [-1,1])pillar(root,'#a8c8a0',x+s*1.55,.22,z,.42,.46,.3,11);
        gem(root,'#5d7a8a',x,.58,z,.24,.2,.24);
        for(const s of [-1,1])pillar(root,'#ffffff',x+s*.55,.5,z+.3,.13,.1,.12,10);
      }
      shelf(-7.9,-3.4,Math.PI/2,['#a8c8a0','#e8dcc0','#7ab8c9','#c9a878']);
      screen(6.8,-4.8,.45);plant(8,5.2,1.25);plant(-8,5,1.1); // 盆栽避让楼梯
      hostAt=[5,-3.3]; // 茶博士立屏风旁（原位被茶桌/回廊占）
    }else if(type==='shop'){
      shelf(-4.6,-6.35,0,['#e86a8a','#7ad0c8','#ffd76a','#a8c8e8','#c99ae8','#f28a6a']);
      shelf(.6,-6.35,0,['#a8dc8e','#f6a8c0','#8fd0e8','#f2d492','#e8a87a']);
      shelf(-8.35,.6,Math.PI/2,['#c99ae8','#7ad0c8','#e86a8a','#ffd76a']);
      counter(3.8,-3.4,4.2);
      for(let i=0;i<4;i++)box(root,['#e86a8a','#7ad0c8','#ffd76a','#a8c8e8'][i],2.6+i*.85,1.52,-3.4,.72,.3,.9);
      if(id==='plantInside'){ // 种苗架：层架花盆
        for(const sd of[-1,1])box(root,'#8a6238',6.9+sd*1.25,1.35,1.2,.12,2.7,.7);
        for(let lvl=0;lvl<3;lvl++){box(root,'#a4713e',6.9,.45+lvl*.92,1.2,2.7,.1,.8);
          for(let i=0;i<4;i++){pillar(root,'#c96a52',5.95+i*.64,.72+lvl*.92,1.2,.24,.19,.42,10);
            gem(root,['#5da85e','#74c268','#e86a8a','#ffd76a'][(lvl+i)%4],5.95+i*.64,1.12+lvl*.92,1.2,.28,.34,.28)}}
        solid(6.9,1.2,1.4,.55);
      }else if(id==='fishInside'){ // 鱼篓+渔网架
        for(let i=0;i<3;i++){pillar(root,'#b98a52',6.1+i*.85,.5,1.2,.42,.34,1,12);
          pillar(root,'#7fc8dc',6.1+i*.85,1.02,1.2,.36,.36,.06,12); // 篓中清水（原鱼 gem 移除）
          gem(root,'#5da85e',6.1+i*.85,1.1,1.2,.2,.06,.2)}
        box(root,'#7a5636',7.6,1.9,3.1,.1,2.8,.1);
        for(let i=0;i<4;i++)box(root,'#d8e4dc',6.75,2.9-i*.55,3.1,1.75,.05,.05);
        for(let i=0;i<4;i++)box(root,'#d8e4dc',6.05+i*.47,2.05,3.1,.05,1.75,.05);
        solid(6.9,1.2,1.35,.55);solid(6.9,3.1,.95,.35);
      }else{ // 衣架上的成衣（织锦坊/裁缝店）
        box(root,'#7a5636',6.9,1.9,1.2,.1,2.6,.1);box(root,'#7a5636',6.9,3.05,1.2,2.6,.1,.1);
        for(let i=0;i<3;i++){
          const robe=box(root,['#d95f6a','#5d9474','#7d6ab0'][i],6.15+i*.78,2.05,1.2,.58,1.5,.09); // 第41轮 扁平布匹非人形
          robe.rotation.z=(i-1)*.04;
          robe.material=intShared.fabricMat(['#e88a94','#7ab894','#9a8ac8'][i]);
        }
        solid(6.9,1.2,1.3,.4);
      }
      plant(8.1,5.4,1);table(-2.8,2.6,.9);stool(-3.9,2.6);stool(-1.7,2.6,'#e86a8a');
      hostAt=[1.1,-4.7];
    }else if(type==='warehouse'){
      crates(-6.6,-5);crates(-3.4,-5.6);crates(4.8,-5.4);crates(-3.4,4.6); // 货箱避让楼梯
      jars(-7.4,.4,4);jars(7.1,5.3,4);
      shelf(-8.35,-2.6,Math.PI/2,['#c9a878','#a4713e','#8a9ab2','#b98a52']);
      for(let i=0;i<4;i++)gem(root,'#d8c8a8',-1.5+i*1.05,.5,3.4,.5,.55,.5);
      solid(0,3.4,2.1,.6);
      table(1.8,-1.6,.95);stool(.8,-1.6);stool(2.8,-1.6,'#8a9ab2');
      hostAt=[1.8,-3.2];
    }else if(type==='home'){
      bed(-6.4,-4.2,'#7ab8c9');
      shelf(-8.35,1.8,Math.PI/2,['#c94f4f','#3f8a94','#e8a13c','#5d9474','#7d6ab0']);
      box(root,'#9a6c42',3.4,.72,-5.7,3.6,.14,1.3);solid(3.4,-5.7,1.85,.75);
      for(const s of [-1,1])box(root,'#8a5a34',3.4+s*1.6,.36,-5.7,.14,.72,1.1);
      for(let i=0;i<4;i++)box(root,['#c94f4f','#3f8a94','#e8a13c','#5d9474'][i],2.3+i*.55,.95,-5.85,.42,.3,.6);
      gem(root,'#f6d9a0',4.9,1.15,-5.7,.2,.28,.2);
      table(.4,.8,1.1);stool(-.9,.8);stool(1.7,.8,'#5d9474');
      plant(8,-5.6,1.3);plant(-8.1,5.6,1.1);
      const cushX=grand?5.1:6.2,cushZ=grand?3.6:2.6; // 大宅蒲团避让楼梯口
      pillar(root,'#f2b8c6',cushX,.24,cushZ,.85,.9,.36,14);solid(cushX,cushZ,.8,.8);
      hostAt=[.4,-.9];
    }else if(isPlayer){
      bed(-6.4,-4.2,'#c94f6a');
      shelf(-8.35,1.8,Math.PI/2,['#c94f4f','#3f8a94','#e8a13c','#5d9474','#7d6ab0']);
      table(-2.6,2.4,1);stool(-3.8,2.4);stool(-1.4,2.4,'#e86a8a');
      plant(8,-5.6,1.3);plant(-8.1,5.6,1.1);
      pillar(root,'#f2b8c6',-5.6,.24,3.4,.85,.9,.36,14);solid(-5.6,3.4,.8,.8);
      hostAt=[0,-99];
    }else{ // 民居
      bed(-6.4,-4.2,type==='east'?'#a8c8a0':'#e8a87a');
      table(1.2,-2.2,1.05);stool(0,-2.2);stool(2.4,-2.2,'#e8a13c');stool(1.2,-.9,'#5d9474');
      counter(5.6,-5.8,4);
      gem(root,'#5a5a66',4.6,1.62,-5.8,.42,.34,.42);
      for(let i=0;i<3;i++)gem(root,['#e86a5a','#a8cc5e','#ffd76a'][i],5.9+i*.6,1.55,-5.8,.17,.17,.17);
      shelf(-8.35,1.6,Math.PI/2,['#e8dcc0','#c9a878','#a8c8a0','#e8a87a']);
      if(grand){plant(5.8,5.9,1.15);crates(-6.7,4.3)}else{plant(8.1,4.6,1.15);crates(7,-1.2)} // 望月楼避让楼梯
      hostAt=[1.2,-3.9];
    }
    /* ===== 第28轮 分级装饰 ===== */
    function upTable(x,z,r=1){const Y=STAIR.h;
      pillar(root,'#a4713e',x,Y+.78,z,r,r,.13,14);
      pillar(root,'#8a5a34',x,Y+.38,z,.13,.2,.72,9);
      solid(x,z,r*.82,r*.82,1);}
    function upStool(x,z,c='#c96a52'){const Y=STAIR.h;
      pillar(root,c,x,Y+.46,z,.34,.38,.14,11);
      pillar(root,'#8a5a34',x,Y+.2,z,.1,.14,.4,8);}
    function upBed(x,z,blanket){const Y=STAIR.h;
      box(root,'#8a6238',x,Y+.34,z,3.3,.5,1.85);
      box(root,'#fff6e6',x,Y+.68,z,3.15,.22,1.72);
      box(root,blanket,x+.42,Y+.82,z,2.25,.18,1.76);
      box(root,'#ffffff',x-1.22,Y+.88,z,.78,.22,1.15);
      box(root,'#7a5636',x-1.72,Y+.85,z,.16,1.55,1.9);
      solid(x,z,1.7,.98,1);}
    function upPlant(x,z){const Y=STAIR.h;
      pillar(root,'#c96a52',x,Y+.3,z,.34,.26,.6,11);
      for(let i=0;i<6;i++){const t=i/6*6.28;
        gem(root,i%2?'#5da85e':'#74c268',x+Math.cos(t)*.32,Y+.9+((i*37)%35)/100,z+Math.sin(t)*.32,.2,.42,.13)}
      solid(x,z,.4,.4,1);}
    function upScreen(x,z){const Y=STAIR.h;
      for(let i=-1;i<=1;i++){const p=box(root,'#f2e3c2',x,Y+1.3,z+i*.82,.08,2.45,.82);
        p.rotation.y=i*.3;p.material=intShared.paperMat}
      solid(x,z,.45,1.05,1); // 碰撞不南伸堵回廊通道（屏风在床间，通道在南缘）
    }
    function buildUpper(){
      const Y=STAIR.h;
      // 回廊楼板（后墙一带）+ 朱红 fascia + 金线 + 支柱
      box(root,'#6e4a2e',0,Y-.1,-5.55,18.2,.2,2.75).material=intShared.woodMat('#8a6238');
      box(root,'#b98a5c',0,Y+.02,-5.55,18.2,.06,2.75).material=intShared.woodMat('#c49a68');
      box(root,'#a83224',0,Y-.28,-4.16,18.2,.34,.14);
      box(root,'#c9964c',0,Y-.48,-4.16,18.2,.07,.16);
      for(const px of[-7.4,-4.8,-1.8,1.2,4.2]){ // 西柱避茶堂/仓楼左墙货架
        box(root,'#a83224',px,1.4,-4.35,.26,2.8,.26);
        box(root,'#c9964c',px,2.68,-4.35,.42,.18,.42);
        solid(px,-4.35,.2,.2,0);
      }
      // 栏杆（南缘，楼梯口留空 x>6.55）
      box(root,'#7a4e2c',-1.18,Y+.94,-4.28,15.45,.1,.13);
      box(root,'#8a6238',-1.18,Y+.52,-4.28,15.45,.07,.09);
      for(let x=-8.7;x<=6.45;x+=.63)box(root,'#9a6c42',x,Y+.47,-4.28,.07,.88,.07);
      box(root,'#7a4e2c',6.55,Y+.55,-4.28,.2,1.1,.2);
      // 东侧楼梯：14 级实心踏步 + 红毯 runner + 西侧扶手/栏杆柱
      for(let i=0;i<14;i++){
        const top=(i+1)*Y/14,z=2.55-i*.5;
        box(root,'#8a6238',7.42,top/2,z,1.75,top,.54).material=intShared.woodMat('#9a6c42');
        box(root,'#c49a68',7.42,top+.03,z,1.84,.07,.58).material=intShared.woodMat('#d8b47e');
        box(root,'#b8524c',7.42,top+.075,z,.84,.03,.56).material=intShared.fabricMat('#c05a52');
      }
      const stringer=box(root,'#6e4a2e',6.5,1.55,-.7,.12,.6,7.7);stringer.rotation.x=Math.atan2(Y,7);
      const rail=box(root,'#7a4e2c',6.58,2.62,-.7,.1,.1,7.7);rail.rotation.x=Math.atan2(Y,7);
      for(let z=2.3;z>=-3.95;z-=.62)box(root,'#9a6c42',6.58,stairYAt(z)+.48,z,.07,.92,.07);
      box(root,'#7a4e2c',6.58,.55,2.98,.22,1.1,.22);
      const nl=gem(root,'#ffd76a',6.58,1.32,2.98,.2,.26,.2);nl.material=intShared.lampMat('#ffd76a');
      box(root,'#7a4e2c',6.58,Y+.55,-4.28,.22,1.1,.22);
      // 楼上陈设（按建筑）
      let sign='二楼';
      if(id==='innInside'){sign='上房';
        upBed(-6.3,-6,'#c94f6a');upBed(-2.1,-6,'#7ab8c9');upScreen(-4.2,-5.95);
        upTable(2.3,-5.88);upStool(1.25,-5.88);upStool(3.35,-5.88,'#5d9474');upPlant(5.3,-6.25);
      }else if(id==='teaInside'){sign='雅间';
        for(const x of[-5.6,-1.2,3.2]){
          box(root,'#8a6238',x,Y+.37,-5.95,2.3,.15,1.5);solid(x,-5.95,1.2,.82,1);
          for(const sd of[-1,1])pillar(root,'#a8c8a0',x+sd*1.55,Y+.22,-5.95,.42,.46,.3,11);
          gem(root,'#5d7a8a',x,Y+.6,-5.95,.24,.2,.24);
          pillar(root,'#ffffff',x+.55,Y+.52,-5.65,.13,.1,.12,10);
        }
        upScreen(-7.9,-5.95);
        box(root,'#5a4632',5.7,Y+.55,-5.9,1.9,.12,.55); // 古琴案
        for(const sd of[-1,1])box(root,'#7a5636',5.7+sd*.8,Y+.26,-5.9,.12,.52,.45);
        solid(5.7,-5.9,1,.4,1);upPlant(7.6,-6.3);
      }else if(id==='homeInside'){sign='书斋';
        for(const sd of[-1,1])box(root,'#8a6238',-6.2+sd*1.55,Y+1.5,-6.45,.14,3,.55);
        for(let lvl=0;lvl<4;lvl++){box(root,'#a4713e',-6.2,Y+.32+lvl*.82,-6.45,3.3,.11,.6);
          for(let i=0;i<7;i++)box(root,['#c94f4f','#3f8a94','#e8a13c','#5d9474','#7d6ab0'][(lvl*7+i)%5],
            -7.5+i*.44,Y+.6+lvl*.82,-6.45,.34,.46,.42)}
        solid(-6.2,-6.45,1.7,.45,1);
        box(root,'#9a6c42',-1.7,Y+.74,-6.05,3.1,.14,1.15);solid(-1.7,-6.05,1.6,.65,1);
        for(const sd of[-1,1])box(root,'#8a5a34',-1.7+sd*1.4,Y+.37,-6.05,.14,.74,.95);
        box(root,'#f6e8cc',-2.2,Y+.86,-6.05,.85,.05,.6); // 宣纸
        gem(root,'#33302c',-1,Y+.9,-6.2,.14,.16,.14);   // 砚台
        upStool(-1.7,-5.05,'#5d9474');
        upBed(3.7,-6,'#5d9474');upPlant(6,-6.3);
      }else if(id==='warehouseInside'){sign='阁楼';
        for(const [x,z] of[[-6.6,-5.9],[-3.6,-6],[.2,-5.9]]){
          box(root,'#b98a52',x,Y+.55,z,1.15,1.1,1.1);box(root,'#a4713e',x+1.2,Y+.55,z+.1,1.15,1.1,1.1);
          box(root,'#c99a62',x+.6,Y+1.62,z+.05,1.05,1.05,1.05);solid(x+.6,z,.95,.75,1);}
        for(let i=0;i<4;i++)gem(root,i%2?'#a85a44':'#8a6a52',4.3+(i%2)*.9,Y+.52,-6.15+Math.floor(i/2)*.9,.42,.55,.42);
        solid(4.75,-5.7,.95,.6,1); // 碰撞贴坛身，不南伸堵回廊
        for(let i=0;i<3;i++)gem(root,'#d8c8a8',6.2,Y+.5,-5.2+i*.02,.5,.55,.5);
      }else{sign='望月阁'; // houseInside1 望月楼
        upBed(-5.9,-6,'#a794dd');upScreen(-3.6,-5.95);
        upTable(.3,-5.88);upStool(-.75,-5.88,'#7d6ab0');upStool(1.35,-5.88);
        gem(root,'#5d7a8a',.3,Y+.98,-5.88,.22,.18,.22);
        const tel=pillar(root,'#c9964c',4.7,Y+1.18,-5.95,.15,.23,1.8,10);
        tel.rotation.z=1.02;tel.rotation.x=-.42;                    // 望远镜望月
        pillar(root,'#7a5636',4.7,Y+.45,-5.95,.09,.13,.9,8);
        solid(4.7,-5.95,.55,.55,1);upPlant(6.1,-6.3);
      }
      const sp=finishes.plaquePlane(sign,1.55,.58);sp.position.set(-1.2,Y+.55,-4.06);root.add(sp);
      const hl=gem(root,'#ffd76a',.4,Y+2.35,-5.4,.3,.38,.3);hl.material=intShared.lampMat('#ffd76a');
      box(root,'#6e5638',.4,Y+2.95,-5.4,.05,.85,.05);
    }
    function gardenDecor(){ // 第32轮 锦鲤池园林内景（照模型：池/拱桥/竹泉/石灯/松枫/茶室）
      // 苔地 + 白砂枯山水（盖青石板）
      box(root,'#6e8c53',0,.07,0,18,.05,14);
      for(let i=0;i<26;i++){const gx=-8.4+(i*3.7)%16.8,gz=-6.4+(i*2.9)%12.8;
        gem(root,i%2?'#77975c':'#64824e',gx,.1,gz,1.1,.07,.8)}
      box(root,'#e8dcc0',5.6,.1,-4.6,5.6,.05,3.6); // 白砂
      ring(root,'#cbb894',5.6,.14,-4.6,1.1,.05);ring(root,'#cbb894',5.6,.14,-4.6,1.9,.05);
      // 竹篱（遮后/左墙，园林围合感）
      for(let x=-8.8;x<=8.8;x+=.55)box(root,(Math.round(x*2)%2)?'#a8b06a':'#98a25e',x,1.5,-6.82,.34,3,.14);
      box(root,'#7a8a4e',0,2.6,-6.8,18,.16,.18);box(root,'#7a8a4e',0,.7,-6.8,18,.16,.18);
      for(let z=-6.8;z<=6.8;z+=.55)box(root,(Math.round(z*2)%2)?'#a8b06a':'#98a25e',-8.82,1.5,z,.14,3,.34);
      box(root,'#7a8a4e',-8.8,2.6,0,.18,.16,14);box(root,'#7a8a4e',-8.8,.7,0,.18,.16,14);
      // 锦鲤池（南中椭圆，深水+反光+莲叶+涟漪+锦鲤影游动）
      const pond=pillar(root,'#2e5a66',-.6,.1,1.6,4.6,3.1,.16,36);
      pond.scale.z=.68;
      const water=pillar(root,'#4e8a9a',-.6,.2,1.6,4.35,2.9,.06,36);water.scale.z=.68;
      water.material=new T.MeshStandardMaterial({color:'#5e9aaa',roughness:.12,metalness:.5,envMap:window.__skyEnv,envMapIntensity:1.1,transparent:true,opacity:.92});
      for(let i=0;i<22;i++){const a=i/22*6.283,rx=-.6+Math.cos(a)*4.55,rz=1.6+Math.sin(a)*3.05;
        if(Math.abs(rx-3.2)<1&&rz<1.8)continue; // 桥口留空
        const rk=gem(root,i%2?'#8a938a':'#7a8478',rx,.32,rz,.55+((i*37)%40)/100,.5,.5);
        rk.rotation.y=a;}
      const kois=[];
      for(let i=0;i<7;i++){const k=gem(root,['#e86a3c','#f2e8dc','#d9382a','#f2a65a'][i%4],0,.24,0,.42,.05,.15);
        kois.push({m:k,ph:i*1.7,r:1.2+(i%3)*.9,sp:.25+(i%3)*.08});}
      for(const [lx,lz] of [[-2.8,.6],[-1.8,2.8],[.8,3.2]]){
        gem(root,'#5da85e',lx,.26,lz,.5,.06,.5);gem(root,'#f6a8c0',lx,.4,lz,.16,.18,.16);}
      const ripples=[];
      for(let i=0;i<3;i++){const r=ring(root,'#cfeef4',-1.5+i*1.4,.27,1.2+i*.7,.4,.02);ripples.push(r)}
      solid(-2.2,1.6,2.4,2.6,0);solid(1.2,2.6,1.2,1.6,0); // 池体阻挡（桥廊 x≈3.2 可过）
      // 石拱桥（东侧跨池，桥面可走，groundAt 拱高）
      for(let i=0;i<7;i++){const t=i/6,bz=-.6+t*4.4,by=.25+Math.sin(t*Math.PI)*.55;
        box(root,'#9aa39a',3.2,by,bz,1.7,.16,.72).material=intShared.stoneMat;
        for(const sd of[-1,1])box(root,'#8a938a',3.2+sd*.78,by+.32,bz,.14,.5,.14);}
      for(const sd of[-1,1]){const rail=box(root,'#7a8478',3.2+sd*.78,.95,1.6,.1,.1,4.6);rail.rotation.x=0;}
      // 茶室（西北：木平台+障子+瓦顶+榻榻米+矮桌）
      box(root,'#8a6238',-4.6,.28,-4.4,7,.5,4.6).material=intShared.woodMat('#9a6c42');
      box(root,'#d8c8a0',-4.6,.56,-4.4,6.6,.08,4.2);
      for(let i=0;i<3;i++)box(root,'#b8a878',-6.7+i*2.1,.62,-4.4,.08,.04,4.1);
      for(const [px,pz] of [[-7.9,-6.4],[-1.3,-6.4],[-7.9,-2.4],[-1.3,-2.4]])
        box(root,'#6e4a2e',px,2,pz,.26,3.4,.26);
      for(let i=0;i<4;i++){box(root,'#f6e8cc',-7+i*1.65,2.1,-6.55,1.5,2.9,.1).material=intShared.fabricMat('#f8ecd2');
        box(root,'#7a4e2c',-7+i*1.65,3.6,-6.5,1.6,.14,.12);}
      const roof=box(root,'#5a6a72',-4.6,4.15,-4.4,8,.32,5.6);roof.rotation.x=.1;
      box(root,'#46688c',-4.6,4.45,-4.9,8,.24,3.4);
      for(let i=0;i<13;i++)box(root,'#7d8a90',-8.2+i*.62,4.02,-1.85,.34,.18,.3);
      box(root,'#8a6238',-4.6,.95,-4.6,2.2,.14,1.2);solid(-4.6,-4.6,1.15,.65,0);
      for(const sd of[-1,1])pillar(root,'#a8c8a0',-4.6+sd*1.7,.72,-4.6,.42,.46,.28,11);
      gem(root,'#5d7a8a',-4.6,1.18,-4.6,.24,.2,.24);
      pillar(root,'#ffffff',-4.05,1.08,-4.3,.13,.1,.12,10);
      const tsign=finishes.plaquePlane('听泉茶室',2.2,.7);tsign.position.set(-4.6,3.35,-2.28);root.add(tsign);
      // 石灯笼（西）+ 竹筒流水 shishi-odoshi（东）
      pillar(root,'#9aa39a',-7.6,.25,1.2,.55,.7,.5,10);
      pillar(root,'#8a938a',-7.6,.95,1.2,.2,.26,1,8);
      box(root,'#a8b09a',-7.6,1.65,1.2,.85,.6,.85);
      const lw=gem(root,'#ffd76a',-7.6,1.65,1.2,.3,.34,.3);lw.material=intShared.lampMat('#ffd76a');
      const lroof=pillar(root,'#7a8478',-7.6,2.2,1.2,.95,.15,.55,4);lroof.rotation.y=.78;
      gem(root,'#8a938a',-7.6,2.62,1.2,.2,.24,.2);solid(-7.6,1.2,.6,.6,0);
      const bamboo=group(root,6.4,0,1.8);
      pillar(bamboo,'#a8b06a',0,.5,0,.5,.6,1,12); // 石钵
      pillar(bamboo,'#7fc8dc',0,1.02,0,.42,.42,.07,12);
      const spout=box(bamboo,'#98a25e',-.55,1.75,-.3,.16,.16,1.5);spout.rotation.x=.5;
      box(bamboo,'#8a9a52',-.55,1.1,-.85,.14,1.6,.14);
      const stream=box(bamboo,'#bfe8f4',-.55,1.05,.28,.07,1.1,.07);
      stream.material=new T.MeshStandardMaterial({color:'#bfe8f4',transparent:true,opacity:.75,roughness:.1});
      solid(6.4,1.8,.75,.75,0);
      // 松（东北）+ 红枫（东南）+ 灌木花丛
      function gtree(x,z,cols,s=1){
        const tr=pillar(root,'#6e4a34',x,1.1*s,z,.22*s,.4*s,2.2*s,9);tr.rotation.z=.12;
        for(let i=0;i<9;i++){const a=i/9*6.28;
          gem(root,cols[i%cols.length],x+Math.cos(a)*1.05*s,(2.5+((i*53)%70)/100)*s,z+Math.sin(a)*.95*s,.95*s,.55*s,.95*s)}
        gem(root,cols[0],x,3.45*s,z,1.2*s,.7*s,1.2*s);solid(x,z,.5,.5,0);}
      gtree(7.3,-5.2,['#3f7a4e','#5da85e','#4e8a5e'],1.15);
      gtree(7.6,4.6,['#c94f38','#e86a4c','#d9382a'],1);
      gtree(-8,-.8,['#3f7a4e','#5da85e'],.85);
      for(const [bx,bz] of [[-6.8,4.8],[5.2,5.6],[-.5,-2.2],[6.8,-1.6]]){
        gem(root,'#5da85e',bx,.5,bz,.8,.6,.8);
        for(let i=0;i<5;i++)gem(root,['#f6a8c0','#ffd76a','#ffffff'][i%3],bx-.5+i*.25,.95,bz+((i*37)%50)/100-.25,.14,.16,.14);
        solid(bx,bz,.65,.65,0);}
      // 踏脚石小径（出口→桥→茶室）
      for(let i=0;i<6;i++)pillar(root,'#b8bcae',.4+i*.55,.12,5.6-i*.75,.52,.6,.14,9);
      for(let i=0;i<5;i++)pillar(root,'#b8bcae',2.6-i*1.35,.12,-1.5-i*.35,.52,.6,.14,9);
      // 落英（粉瓣飘落，动画）
      const petalGeo=new T.BufferGeometry();const pp=[];
      for(let i=0;i<90;i++)pp.push(-8.5+((i*3.13)%17),1+((i*1.71)%4.5),-6.5+((i*2.39)%13));
      petalGeo.setAttribute('position',new T.Float32BufferAttribute(pp,3));
      const petals=new T.Points(petalGeo,new T.PointsMaterial({color:'#f6b8cc',size:.16,transparent:true,opacity:.9}));
      root.add(petals);
      const anim=t=>{ // 锦鲤游动+涟漪+竹泉水流+落英（仅本 realm）
        for(const k of kois){const a=t*k.sp+k.ph;
          k.m.position.set(-.6+Math.cos(a)*k.r*1.35,.24,1.6+Math.sin(a)*k.r*.85);
          k.m.rotation.y=-a;}
        ripples.forEach((r,i)=>{const u=((t*.4)+i*.33)%1;r.scale.setScalar(.6+u*1.8);
          r.material.transparent=true;r.material.opacity=.8*(1-u)});
        stream.scale.y=.85+Math.sin(t*7)*.15;
        petals.rotation.y=t*.03;petals.position.y=-((t*.35)%1.2);};
      anim.realm=id;animators.push(anim);
    }
    function courtyardDecor(){
      const rich=id==='mansionInside';
      // 正房台基 + 石阶
      box(root,'#8a938a',0,.18,-5.95,17.6,.36,1.95).material=intShared.stoneMat;
      box(root,'#a8b09a',0,.38,-5.95,17.6,.06,1.95).material=intShared.stoneMat;
      box(root,'#9aa39a',0,.12,-4.82,3.6,.24,.5);
      box(root,'#aeb6a6',0,.05,-4.42,4,.1,.42);
      // 东西厢房 + 抄手游廊（柱+廊顶+格窗）
      for(const sd of[-1,1]){
        box(root,'#f2e0bc',sd*8.78,1.9,-.5,.5,3.8,9.6).material=wallMat;
        const roof=box(root,'#5a6a72',sd*8.3,4.02,-.5,1.9,.28,10.1);roof.rotation.z=sd*-.15;
        const croof=box(root,'#7a5636',sd*7.95,3.68,-.25,1.6,.15,9.7);croof.rotation.z=sd*-.1;
        for(const wz of[-3.6,-.5,2.6]){
          box(root,'#f6e8cc',sd*8.48,2.15,wz,.12,1.55,1.75);
          box(root,'#7a4e2c',sd*8.42,2.15,wz,.1,1.7,.12);
          box(root,'#7a4e2c',sd*8.42,2.15,wz,.1,.12,1.9);
        }
        for(const cz of[-4,-1.5,1,3.5]){
          box(root,'#a83224',sd*7.65,1.8,cz,.26,3.6,.26);solid(sd*7.65,cz,.2,.2,0);
          const cl=gem(root,'#e2483d',sd*7.65,3.15,cz+.55,.2,.26,.2);
          cl.material=intShared.lampMat('#e2483d');
        }
      }
      // 影壁（错开出口）
      box(root,'#f6e8cc',3.4,1.28,4.55,3.1,2.56,.36).material=intShared.fabricMat('#f8ecd2');
      box(root,'#8c2a20',3.4,2.62,4.55,3.35,.16,.5);
      const sroof=box(root,'#5a6a72',3.4,2.86,4.55,3.6,.26,.85);sroof.rotation.x=.12;
      gem(root,'#c94f38',3.4,1.45,4.32,.52,.62,.14);
      gem(root,'#ffd76a',3.4,1.45,4.26,.3,.38,.1);
      solid(3.4,4.55,1.6,.32,0);
      // 石榴树（西院）+ 石圈花坛
      pillar(root,'#9aa39a',-5.7,.2,1.1,1.12,1.25,.4,16);
      pillar(root,'#6e4a34',-5.7,1.25,1.1,.2,.34,2.3,9);
      for(const [bx,by,bz,rz] of[[-6.3,2.5,.7,.7],[-5.1,2.6,1.5,-.7],[-5.7,2.8,.4,.2]]){
        const br=box(root,'#6e4a34',bx,by,bz,.16,1.5,.16);br.rotation.z=rz;}
      for(let i=0;i<10;i++){const a=i/10*6.28;
        gem(root,i%2?'#5da85e':'#74c268',-5.7+Math.cos(a)*.95,3.15+((i*53)%60)/100,1.1+Math.sin(a)*.85,.78,.62,.78)}
      gem(root,'#6db856',-5.7,3.75,1.1,1.05,.8,1.05);
      for(let i=0;i<13;i++){const a=i*2.4;
        gem(root,'#d9382a',-5.7+Math.cos(a)*1.25,2.75+((i*37)%80)/100,1.1+Math.sin(a)*1.1,.17,.21,.17)}
      solid(-5.7,1.1,.55,.55,0);
      // 水缸锦鲤（东院）+ 假山
      pillar(root,'#8a6a52',5.9,.55,1.7,.88,.7,1.1,15).material=intShared.stoneMat;
      pillar(root,'#7fc8dc',5.9,1.12,1.7,.78,.78,.07,15)
        .material=new T.MeshStandardMaterial({color:'#7fc8dc',roughness:.14,metalness:.45,
          envMap:window.__skyEnv,envMapIntensity:1.05}); // 缸水反天光
      // 第30轮 水缸锦鲤 gem 自建模动物移除：只留莲叶莲花+涟漪环，宠物走 mesh 狗
      gem(root,'#5da85e',6.05,1.22,1.35,.3,.07,.3);gem(root,'#f6a8c0',6.05,1.36,1.35,.14,.16,.14);
      gem(root,'#74c268',5.6,1.2,1.95,.24,.06,.24);ring(root,'#cfeef4',5.95,1.17,1.72,.3,.018);
      solid(5.9,1.7,.95,.95,0);
      gem(root,'#9aa39a',6.4,.85,-2.9,.95,1.35,.85);gem(root,'#8a938a',5.6,.55,-2.3,.65,.85,.6);
      gem(root,'#aeb6a6',6.9,.5,-2.1,.55,.7,.5);gem(root,'#5da85e',6.4,1.85,-2.9,.5,.34,.5);
      solid(6.3,-2.6,.95,.8,0);
      // 台基前花盆列（避开石阶与管家）
      for(const px of[-7.2,-5.6,5.6,7.2]){
        pillar(root,'#c96a52',px,.28,-4.15,.36,.28,.56,11);
        gem(root,['#e86a8a','#ffd76a','#c99ae8','#f28a6a'][Math.abs(px*10|0)%4],px,.78,-4.15,.4,.42,.4);
      }
      // 西廊晾衣绳 + 东廊鸟笼
      box(root,'#6e5638',-7.65,2.95,.25,.04,.04,3.1);
      ['#e86a8a','#7ad0c8','#f6e8cc'].forEach((c,i)=>
        box(root,c,-7.65,2.42,-.85+i*1.1,.07,.98,.85));
      ring(root,'#c9964c',7.65,2.75,2.3,.42,.045);
      // 第30轮 鸟笼小鸟 gem 自建模动物移除：空笼+栖木+食罐（宠物走 mesh）
      box(root,'#7a5636',7.65,2.42,2.3,.62,.06,.08);
      pillar(root,'#e8dcc0',7.9,2.28,2.3,.11,.09,.16,9);
      if(rich){ // 豪宅：红毯+石狮+金灯
        box(root,'#b8524c',0,.1,4.1,2.15,.045,3.6);
        box(root,'#f2d492',0,.125,4.1,1.7,.02,3.6);
        for(const sd of[-1,1]){
          box(root,'#9aa39a',sd*2.65,.3,-4.3,.85,.6,.85);
          box(root,'#aeb6a6',sd*2.65,.95,-4.3,.72,.75,.95);
          gem(root,'#aeb6a6',sd*2.65,1.62,-4.3,.46,.5,.46);
          gem(root,'#8a938a',sd*2.65,1.95,-4.3,.34,.3,.34);
          solid(sd*2.65,-4.3,.5,.5,0);
          pillar(root,'#7a5636',sd*4.6,.75,-4.25,.13,.17,1.5,9);
          const gl=gem(root,'#ffd76a',sd*4.6,1.72,-4.25,.3,.4,.3);
          gl.material=intShared.lampMat('#ffd76a');
        }
      }else{ // 普通四合院：菜篮+柴堆
        for(let i=0;i<3;i++)gem(root,['#a8cc5e','#e86a5a','#ffd76a'][i],-3.4+i*.55,.32,4.9,.26,.3,.26);
        pillar(root,'#b98a52',-3.85,.3,4.9,.62,.5,.6,12);solid(-3.6,4.9,.75,.5,0);
        for(let i=0;i<5;i++){const log=pillar(root,'#8a6238',6.9,.24+(i>2?.42:0),4.6+(i%3)*.44,.19,.19,1.5,8);
          log.rotation.z=Math.PI/2}
        solid(6.9,5,.85,.75,0);
      }
    }
    function shopDecor(){
      // 门口暖帘 + 梁
      box(root,'#7a5636',0,3.32,6.35,6.4,.18,.15);
      for(const sd of[-1,1]){
        box(root,'#3f5a7a',sd*2.65,2.72,6.35,1.05,1.05,.08);
        gem(root,'#f6e8cc',sd*2.65,2.86,6.29,.26,.26,.06);
      }
      // 价签串（后墙货架上方）
      for(let x=-6;x<=6;x+=1.2){const tag=box(root,'#f6e8cc',x,3.48,-6.7,.42,.58,.05);tag.rotation.z=(x%2.4?.06:-.06)}
      box(root,'#6e5638',0,3.82,-6.7,13,.05,.05);
      if(id==='pharmacyInside'){ // 药草束+药碾
        for(let i=0;i<5;i++){const x=-4+i*2;
          box(root,'#6e5638',x,3.9,-4.7,.04,.7,.04);
          gem(root,i%2?'#5da85e':'#74c268',x,3.32,-4.7,.25,.48,.25);gem(root,'#c94f4f',x,3.62,-4.7,.12,.1,.12)}
        pillar(root,'#8a938a',3.6,.32,3.1,.62,.5,.64,12);
        gem(root,'#5da85e',3.6,.72,3.1,.4,.18,.4);solid(3.6,3.1,.7,.7,0);
      }else if(id==='tailorInside'){ // 成衣架模特+布匹
        for(const x of[-6,6.1]){
          pillar(root,'#7a5636',x,.55,3.6,.09,.13,1.1,8);
          const dress=box(root,x<0?'#d95f6a':'#5d9474',x,1.72,3.6,.72,1.35,.34);
          dress.rotation.x=.04; // 第41轮 布匹卷架（非人形，清除模特观感）
          pillar(root,'#8a6238',x,2.42,3.6,.07,.07,.3,8);
          gem(root,'#c9964c',x,2.62,3.6,.1,.1,.1);solid(x,3.6,.55,.5,0);}
        for(let i=0;i<4;i++){const bolt=box(root,['#e86a8a','#7ad0c8','#ffd76a','#c99ae8'][i],
          -7.6+i*.5,1.05,5.5,.4,2.1,.4);bolt.rotation.z=.16}
        solid(-6.85,5.5,1.1,.55,0);
      }else if(id==='shopInside'){ // 织机
        for(const sd of[-1,1])box(root,'#7a5636',-6.3+sd*1.15,.95,3.8,.14,1.9,.9);
        box(root,'#8a6238',-6.3,1.85,3.8,2.5,.14,.95);
        for(let i=0;i<6;i++)box(root,['#e86a8a','#f6a8c0','#7ad0c8','#ffd76a','#c99ae8','#a8dc8e'][i],
          -7.25+i*.38,1.05,3.8,.3,1.45,.06);
        solid(-6.3,3.8,1.35,.6,0);
      }else if(id==='plantInside'){ // 花盆列+种子袋
        for(let i=0;i<5;i++){const x=-6.4+i*1.15;
          pillar(root,'#c96a52',x,.3,5.65,.38,.3,.6,11);
          gem(root,['#e86a8a','#ffd76a','#c99ae8','#f28a6a','#ffffff'][i],x,.85,5.65,.42,.45,.42)}
        solid(-4.1,5.65,2.9,.55,0);
        for(let i=0;i<3;i++)gem(root,'#d8c8a8',6.6,.5,4.4+i*.95,.52,.58,.52);
        solid(6.6,5.35,.7,1.5,0);
      }else if(id==='fishInside'){ // 鱼缸+水桶
        box(root,'#7fc8dc',-5.6,1.02,3.2,3.4,1.5,1.12);
        box(root,'#7a5636',-5.6,1.82,3.2,3.6,.14,1.3);
        box(root,'#7a5636',-5.6,.22,3.2,3.6,.44,1.3);
        // 第30轮 鱼缸鱼 gem 自建模动物移除：水草+气泡+莲叶，缸边 mesh 猫守着
        for(let i=0;i<5;i++){gem(root,i%2?'#5da85e':'#74c268',-6.8+i*.62,.62+(i%3)*.18,3.78,.13,.5,.06);
          gem(root,'#dff4fa',-6.55+i*.62,1.15+(i%2)*.3,3.84,.07,.07,.04)}
        gem(root,'#5da85e',-4.6,1.55,3.8,.34,.2,.07);
        solid(-5.6,3.2,1.8,.7,0);
        for(const x of[6.4,7.5]){pillar(root,'#8a9ab2',x,.42,4.9,.46,.38,.84,12);
          pillar(root,'#7fc8dc',x,.86,4.9,.42,.42,.06,12)}
        solid(6.95,4.9,.95,.6,0);
      }
    }
    function houseDecor(){
      // 家祭台+香炉（后墙）
      box(root,'#7a5636',-3.4,2.52,-6.72,2.3,.12,.52);
      const jp=finishes.plaquePlane('家',.85,1.05);jp.position.set(-3.4,3.35,-6.84);root.add(jp);
      for(const sd of[-1,1]){pillar(root,'#c94f4f',-3.4+sd*.75,2.82,-6.68,.09,.11,.48,8);
        const fl=gem(root,'#ffd76a',-3.4+sd*.75,3.14,-6.68,.09,.16,.09);
        fl.material=intShared.lampMat('#ffd76a')}
      gem(root,'#8a6a52',-3.4,2.72,-6.62,.24,.18,.24);
      // 柴堆+扫帚+猫窝（东南角）
      for(let i=0;i<6;i++){const log=pillar(root,'#8a6238',7.55,.22+(i>2?.4:0),5.15+(i%3)*.42,.18,.18,1.45,8);
        log.rotation.z=Math.PI/2}
      solid(7.55,5.55,.8,.75,0);
      const broom=box(root,'#c9a35c',-8.55,1.05,5.6,.09,2.1,.09);broom.rotation.z=.22;
      gem(root,'#d8b46a',-8.78,.32,5.6,.24,.55,.24);
      pillar(root,'#a8c8a0',-6.9,.18,5.7,.62,.68,.3,13);
      gem(root,'#f6e8cc',-6.9,.4,5.7,.42,.2,.42);
      if(id==='eastInside'){ // 临溪：鱼竿+鱼篓
        const rod=box(root,'#7a5636',-8.5,1.7,-.6,.06,3.4,.06);rod.rotation.z=.42;
        pillar(root,'#b98a52',-7.9,.42,-.2,.5,.4,.84,12);solid(-7.9,-.2,.6,.6,0);
      }
      if(id==='houseInside0'){ // 听松居：松 bonsai + 琴案
        pillar(root,'#8a6a52',5.9,.35,3.4,.62,.5,.7,12);
        const trunk=pillar(root,'#6e4a34',5.9,1.15,3.4,.13,.22,1.5,8);trunk.rotation.z=.28;
        gem(root,'#4e8a5e',5.45,2.05,3.4,.85,.5,.85);gem(root,'#5da85e',6.35,2.4,3.4,.7,.44,.7);
        gem(root,'#74c268',5.9,2.75,3.4,.58,.4,.58);solid(5.9,3.4,.7,.7,0);
        box(root,'#5a4632',-2.9,.62,4.9,2.5,.14,.6);
        for(const sd of[-1,1])box(root,'#7a5636',-2.9+sd*1.05,.3,4.9,.13,.6,.5);
        solid(-2.9,4.9,1.35,.45,0); // 琴案避入口/出口通道
      }
      if(id==='houseInside2'){ // 临风阁：风铃串 + 纸鸢
        for(let i=0;i<4;i++){const x=-3.6+i*2.4;
          box(root,'#6e5638',x,4.35,3.2,.04,.75,.04);
          gem(root,['#ffd76a','#8fd0e8','#f6a8c0','#a8dc8e'][i],x,3.82,3.2,.17,.24,.17);
          box(root,'#f6e8cc',x,3.42,3.2,.3,.42,.04)}
        const kite=box(root,'#e86a8a',6.4,2.5,-3.4,.95,1.25,.05);kite.rotation.z=.5;
        box(root,'#f2d492',6.4,2.5,-3.36,.6,.8,.04).rotation.z=.5;
      }
      if(id==='houseInside4'){ // 归朴堂：粮缸+农具（朴素）
        jars(6.9,4.9,4);
        for(let i=0;i<3;i++){const tool=box(root,'#8a6238',-8.45,1.15,-3.6+i*.75,.08,2.3,.08);
          tool.rotation.z=.24;box(root,'#9aa39a',-8.72,.22,-3.6+i*.75,.3,.42,.05)}
        gem(root,'#d8c8a8',-6.6,.5,4.9,.55,.6,.55);gem(root,'#c9b896',-5.5,.5,5.2,.5,.55,.5);
        solid(-6.05,5.05,.95,.6,0);
      }
      if(id==='southInside'){ // 南街：门前灯笼柱
        pillar(root,'#7a5636',3.1,1.15,5.9,.1,.14,2.3,8);
        const sl=gem(root,'#e2483d',3.1,2.55,5.9,.34,.44,.34);
        sl.material=intShared.lampMat('#e2483d');solid(3.1,5.9,.3,.3,0);
      }
    }
    function cottageDecor(){
      // 石壁炉（东墙）+ 火光 + 壁炉台小物
      box(root,'#9aa39a',8.2,1.15,-1.2,1.15,2.3,2.7).material=intShared.stoneMat;
      box(root,'#8a938a',8.35,3.55,-1.2,.85,2.6,1.25).material=intShared.stoneMat;
      {const fg=new T.Mesh(intShared.glowGeo,intShared.glowMat); // 炉火辉光
       fg.scale.set(.42,.42,1);fg.position.set(7.5,.75,-1.2);
       fg.rotation.y=-Math.PI/2;fg.renderOrder=3;root.add(fg)}
      box(root,'#3a2e28',7.66,.68,-1.2,.18,1.05,1.35);
      for(let i=0;i<4;i++){const f=gem(root,i%2?'#ff9a4c':'#ffd76a',7.58,.42+(i%2)*.3,-1.55+i*.24,.2,.42,.2);
        f.material=intShared.lampMat(i%2?'#ff9a4c':'#ffd76a')}
      box(root,'#7a5636',8.05,2.42,-1.2,1.35,.14,3).material=intShared.woodMat('#8a6238');
      gem(root,'#c94f6a',8.05,2.72,-2.15,.2,.3,.2);gem(root,'#7ab8c9',8.05,2.7,-.3,.18,.26,.18);
      solid(8.2,-1.2,.7,1.45,0);
      // 窗帘 + 茶具 + 书堆 + 宠物窝食盆
      for(const cx of[2.45,6.75])box(root,'#f2b8c6',cx,3.15,-6.7,.75,3.2,.1).material=intShared.fabricMat('#f6c8d4');
      gem(root,'#5d7a8a',-2.6,1.02,2.4,.22,.18,.22);
      pillar(root,'#ffffff',-3.15,.92,2.7,.13,.1,.12,10);
      pillar(root,'#ffffff',-2.05,.92,2.15,.13,.1,.12,10);
      for(let i=0;i<3;i++)box(root,['#c94f4f','#3f8a94','#e8a13c'][i],-4.9,.16+i*.17,4.6,.85,.15,.62);
      pillar(root,'#f2b8c6',3.1,.2,1.6,.78,.84,.34,14);
      gem(root,'#f6e8cc',3.1,.42,1.6,.52,.2,.52);solid(3.1,1.6,.85,.85,0);
      pillar(root,'#7ab8c9',4.35,.14,2.15,.34,.26,.26,12);
      const mp=finishes.plaquePlane('归心',1.5,.8);mp.position.set(-8.86,4.35,-2.5);
      mp.rotation.y=Math.PI/2;root.add(mp);
    }
    if(grand){
      buildUpper();
      // 大宅吊灯环（中央）
      ring(root,'#c9964c',0,4.85,.9,1.05,.06);
      box(root,'#6e5638',0,5.7,.9,.05,1.7,.05);
      for(let i=0;i<6;i++){const a=i/6*6.28;
        const cl=gem(root,i%2?'#ffd76a':'#f28a6a',Math.cos(a)*1.05,4.58,.9+Math.sin(a)*1.05,.24,.32,.24);
        cl.material=intShared.lampMat(i%2?'#ffd76a':'#f28a6a')}
    }
    else if(garden)gardenDecor();
    else if(court)courtyardDecor();
    else if(tier==='shop')shopDecor();
    else if(tier==='cottage')cottageDecor();
    else houseDecor();
    // 出口：南边门框 + 门垫（无墙，剖面开口）
    box(root,'#c96a52',0,.06,6.15,2.6,.09,1.5);
    box(root,'#f2d492',0,.09,6.15,2.2,.05,1.15);
    for(const s of [-1,1]){box(root,'#7a5636',s*1.5,.5,6.55,.22,1,.22);
      const gl=gem(root,'#ffd76a',s*1.5,1.18,6.55,.17,.22,.17);
      gl.material=intShared.exitLampMat;}
    mark(id,'exit','返回云津镇',0,5.5,.9);
    const host=person(root,palette);host.position.set(hostAt[0],court?.36:0,hostAt[1]);host.rotation.y=0;
    if(isPlayer){host.visible=false;pad(root,4.6,-2.6);mark(id,'portal','后门 · 去后院',4.6,-2.6,1.1)}
    const role=HOST_ROLES[id]||{title:name+'主人',gender:'f',
      dialog:['客官里边请，坐下来喝杯灵茶。','云津的屋檐都是灵瓦，听说最近巡捕总在捉拿拆房的灵宠。']};
    host.userData.name=randomNpcName(role.gender,role.surname)+' · '+role.title;
    host.userData.dialog=role.dialog;
    if(!isPlayer){npcs.push(host);mark(id,'host',host.userData.name,hostAt[0],hostAt[1],3.1)}
    /* 第30轮 室内主人宠物全 mesh 化（用户：室内很多人的宠物是自建模动物）：
       19 间各一只可爱 mesh 宠物（cat/dog/ember，真 GLB + idle 变体随机
       轮换，animateActor idleRotate），守在主人/柜台/猫窝/鱼缸旁，
       小半径缓步溜达（窝里猫除外）、可左键轻抚。装饰性自建模动物
       （水缸锦鲤 gem、鸟笼小鸟 gem、鱼缸/鱼篓鱼 gem）已全部移除，
       石狮为石雕保留。创建不消耗全局 rand 种子（防城镇布局漂移），
       phase 按 id 确定性赋值。 */
    const INT_PET={innInside:['cat',-.8,-4.6,0],teaInside:['cat',6.7,-2.1,-.6],
      homeInside:['dog',2.5,-.7,-.8],warehouseInside:['dog',-5.1,1.9,.7],
      eastInside:['dog',4.3,2.9,-.9],southInside:['cat',-4.6,2.9,.8],
      playerInside:['cat',6.9,1.9,.4,.36],shopInside:['ember',-5.9,2.7,.9],
      tailorInside:['cat',4.7,2.5,-.7],pharmacyInside:['cat',-5.7,-1.9,1.1],
      plantInside:['ember',4.8,3.5,-1],fishInside:['cat',-3.1,3.2,-1.57],
      houseInside0:['cat',-6.9,5.7,.5,.36],houseInside1:['ember',4.8,3.3,-.8],
      houseInside2:['dog',-4.8,3.5,.9],houseInside3:['cat',4.6,3.1,-.6],
      houseInside4:['dog',-4.6,2.7,.7],siheyuanInside:['dog',3.9,2.3,-.5],
      mansionInside:['cat',-3.7,2.9,.6],koiInside:['cat',-5.6,-2.6,.8]}[id];
    if(INT_PET){
      const seedSave=seed;
      const pet=creature(root,INT_PET[0]);
      seed=seedSave; // 不扰城镇布局种子序列
      pet.userData.phase=(id.length*1.37)%6;
      pet.scale.setScalar(.8);
      pet.position.set(INT_PET[1],INT_PET[4]||0,INT_PET[2]);
      pet.rotation.y=INT_PET[3];
      pet.userData.interiorPet=id;pet.userData.homeName=name;
      pet.userData.idleClip='idle';
      interiorPets.push({a:pet,realm:id,kind:INT_PET[0],
        ax:INT_PET[1],az:INT_PET[2],ay:INT_PET[4]||0,rot:INT_PET[3],
        nest:!!INT_PET[4],ph:(id.length*2.11)%6.28});
    }
    endBatch(root,'interior-'+id);
    return {root,host,returnZone:'town'};
  }
  const innerInn=interior('innInside','云来客栈','npcLotus','inn');innerInn.host.userData.idleClip='idle2';
  const innerTea=interior('teaInside','听雨茶堂','npcHanfu','tea');innerTea.host.userData.idleClip='idle2';
  interior('homeInside','归心居','hostHome','home');
  const innerWh=interior('warehouseInside','旧仓楼','npcLotus','warehouse');innerWh.host.userData.idleClip='idle4';
  const innerEast=interior('eastInside','临溪小筑','npcHanfu','east');
  const innerSouth=interior('southInside','南街民居','npcHanfu','south');innerSouth.host.userData.idleClip='idle3';
  const playerInner=interior('playerInside','我的小家','hostHome','player');
  const innerShop=interior('shopInside','织锦坊','npcHanfu','shop');innerShop.host.userData.idleClip='idle3';
  const innerTailor=interior('tailorInside','云裳裁缝店','heroM','shop');
  const innerPharm=interior('pharmacyInside','百草药房','npcLotus','pharmacy');innerPharm.host.userData.idleClip='idle3';
  // 第23轮 植物店/鱼苗店独立室内（原复用 houseInside2/3，host 名与店对不上）
  const innerPlant=interior('plantInside','植物店','npcHanfu2','shop');innerPlant.host.userData.idleClip='idle3';
  const innerFish=interior('fishInside','鱼苗店','npcHanfu','shop');innerFish.host.userData.idleClip='idle2';
  // 第28轮 民居按名分档（望月楼 grand 二楼；归朴堂独立室内，host 名对齐）
  ['听松居','望月楼','临风阁','栖云轩','归朴堂'].forEach((nm,i)=>
    interior('houseInside'+i,nm,['npcHanfu','npcLotus'][i%2],['home','east','south','tea','home'][i]));
  // 第28轮 四合院内院（沈/苏府共用内院）+ 在售/自建豪宅内院（更气派）
  const innerCourt=interior('siheyuanInside','四合院','npcSage','courtyard');innerCourt.host.userData.idleClip='idle2';
  const innerMansion=interior('mansionInside','豪宅内院','npcSage','courtyard');innerMansion.host.userData.idleClip='idle2';
  const innerKoi=interior('koiInside','锦鲤池园林','npcHanfu2','garden');innerKoi.host.userData.idleClip='idle2';
  window.__npcs=npcs;window.__interiorPets=interiorPets;
  window.__interiorAudit=()=>({count:interiorPets.length,
    pets:interiorPets.map(ip=>({realm:ip.realm,kind:ip.kind,scale:ip.a.scale.x,
      procedural:!!ip.a.userData.__procedural,procHeight:ip.a.userData.__procHeight||null,
      mesh:!!ip.a.userData.mixer})),
    playerPet:{kind:fox.userData.kind,procedural:!!fox.userData.__procedural,
      procHeight:fox.userData.__procHeight||null,scale:fox.scale.x}}); // 诊断暴露（host 命名/室内宠物审计）
  /* ===== 第36轮 小家重设计 + 第37轮 大平层精美重做（现代中式）=====
     参考现代中式大平层：深灰鱼鳞瓦坡顶+瓦楞/屋脊/翘檐、石材墙面
     （灰米石砌贴图）+暖白墙、落地玻璃暖光（室内剪影贴图+深色窗框
     分格）、深檐口（檐下椽尾+铜色檐沟）、门廊石阶+石柱、庭院石径/
     草坪/灌木球/景石/小松/石灯笼，画风与城镇 mesh 同色温。整片小家
     无可购地皮（grid:9 已移除），门前小田 grid:8 在门前台面。静态件全入
     batch 合并（牌匾/瓦楞合并件除外），drawcall 不增。 */
  (function myHome(){
    const [hx,hz]=cityPos('我的小家',15,38),hy=terraceLiftAt(hx,hz);
    const a=group(town,hx,hy,hz);a.userData.procHouse={x:hx,z:hz};
    (window.__procHouses=window.__procHouses||[]).push(a);
    const hr=(()=>{let sd=20261217;return()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296}})();
    // 石材墙面贴图：灰米石砌大板+错缝+石纹斑点（现代中式石墙）
    const stoneTex=canvasTex(512,256,(g,w,h)=>{
      g.fillStyle='#b9b2a2';g.fillRect(0,0,w,h);
      const rows=4,bh=h/rows;
      for(let r=0;r<rows;r++)for(let cx=-1;cx<5;cx++){
        const bw=w/4,x=cx*bw+(r%2)*bw/2,y=r*bh;
        const gr=g.createLinearGradient(x,y,x,y+bh);
        const tone=['#c6bfae','#bdb4a0','#cbc3b0','#b3aa97'][(r+cx+4)%4];
        gr.addColorStop(0,tone);gr.addColorStop(1,'#a39a86');
        g.fillStyle=gr;g.fillRect(x+2,y+2,bw-4,bh-4);
        g.fillStyle='rgba(255,250,235,.28)';g.fillRect(x+2,y+2,bw-4,3);
      }
      g.strokeStyle='rgba(90,82,66,.65)';g.lineWidth=3;
      for(let r=0;r<=rows;r++){g.beginPath();g.moveTo(0,r*bh);g.lineTo(w,r*bh);g.stroke()}
      for(let i=0;i<2600;i++){g.fillStyle=hr()<.5?'rgba(80,72,58,.20)':'rgba(255,252,240,.22)';
        g.fillRect(hr()*w,hr()*h,2,1.4)}
    });
    stoneTex.wrapS=stoneTex.wrapT=T.RepeatWrapping;
    const stoneMat=new T.MeshStandardMaterial({map:stoneTex,roughness:.94});
    // 落地玻璃暖光贴图：暖黄室内+窗帘+沙发/茶几/台灯/绿植剪影
    const glassTex=canvasTex(256,256,(g,w,h)=>{
      const gr=g.createLinearGradient(0,0,0,h);
      gr.addColorStop(0,'#ffe9b8');gr.addColorStop(.55,'#ffd98f');gr.addColorStop(1,'#f2b96e');
      g.fillStyle=gr;g.fillRect(0,0,w,h);
      g.fillStyle='rgba(255,255,244,.75)';g.fillRect(0,0,w,26); // 天花灯带
      g.fillStyle='rgba(146,96,58,.55)'; // 两侧窗帘
      for(const cx of[0,w-34])for(let i=0;i<5;i++)g.fillRect(cx+i*7,0,4,h);
      g.fillStyle='rgba(110,72,44,.72)'; // 沙发+茶几剪影
      g.fillRect(38,168,180,42);g.fillRect(30,148,26,62);g.fillRect(200,148,26,62);
      g.fillRect(92,216,72,10);g.fillRect(102,226,6,22);g.fillRect(148,226,6,22);
      g.fillStyle='rgba(90,58,36,.8)';g.fillRect(196,120,5,52); // 台灯
      g.fillStyle='#fff3cf';g.beginPath();g.moveTo(182,122);g.lineTo(216,122);g.lineTo(208,96);g.lineTo(190,96);g.closePath();g.fill();
      g.strokeStyle='rgba(74,110,66,.85)';g.lineWidth=5; // 绿植
      for(let i=0;i<6;i++){g.beginPath();g.moveTo(52,196);
        g.quadraticCurveTo(38+i*7,150-i*4,30+i*11,116+((i*13)%22));g.stroke()}
      g.fillStyle='rgba(255,255,255,.20)'; // 玻璃反光斜带
      g.beginPath();g.moveTo(30,256);g.lineTo(130,0);g.lineTo(180,0);g.lineTo(80,256);g.closePath();g.fill();
    });
    const glassMat=new T.MeshStandardMaterial({map:glassTex,emissive:'#ffffff',
      emissiveMap:glassTex,emissiveIntensity:.5,roughness:.32,metalness:.12});
    const lampMat=new T.MeshStandardMaterial({color:'#ffdf9e',emissive:'#ffb85c',
      emissiveIntensity:.85,roughness:.4});
    const darkFrame='#37312c',bronze='#8a6a42',tileCol='#46545a';
    beginBatch();
    // 台基：石砌双层 + 压边
    box(a,'#a89c84',0,.17,0,15.2,.34,10.2).material=stoneMat;
    box(a,'#c9bda2',0,.4,0,14.3,.16,9.3).material=stoneMat;
    // 主体墙：暖白墙 + 石材端 bay（正/侧立面）
    box(a,'#f2e4c8',0,2.05,0,13.6,3.3,8.6).material=finishes.wall;
    for(const sx of[-6.05,6.05])box(a,'#b9b2a2',sx,2.05,4.34,1.55,3.3,.16).material=stoneMat;
    for(const sx of[-6.84,6.84])box(a,'#b9b2a2',sx,2.05,0,.16,3.3,8.6).material=stoneMat;
    box(a,'#8a7a5e',0,3.78,4.36,13.7,.2,.18); // 檐下木梁带
    box(a,'#8a7a5e',0,3.78,-4.36,13.7,.2,.18);
    // 落地玻璃（正 4 bay + 背 3 bay + 侧窗）：深框/分格/石窗台/铜眉
    const glassBay=(x,z,rotY)=>{
      const bay=group(a,x,0,z);bay.rotation.y=rotY;
      box(bay,darkFrame,0,2.02,0,2.66,2.62,.14);
      box(bay,'#ffdf9e',0,2.02,.06,2.42,2.4,.08).material=glassMat;
      for(const mx of[-.41,.41])box(bay,darkFrame,mx,2.02,.12,.07,2.4,.05);
      box(bay,darkFrame,0,2.62,.12,2.42,.07,.05);
      box(bay,'#c9bda2',0,.66,.1,2.8,.14,.3).material=stoneMat;
      box(bay,bronze,0,3.42,.08,2.8,.13,.22);
    };
    for(const sx of[-4.95,-1.65,1.65,4.95])glassBay(sx,4.36,0);
    for(const sx of[-4.4,0,4.4])glassBay(sx,-4.36,Math.PI);
    glassBay(-6.9,0,-Math.PI/2);glassBay(6.9,0,Math.PI/2);
    // 朱红双开大门：石门套+木门扇+暖玻璃芯+铜环
    box(a,'#b9b2a2',0,2.0,4.4,2.3,3.35,.18).material=stoneMat;
    for(const sx of[-.44,.44]){
      box(a,'#7a3b2e',sx,1.95,4.52,.84,3.05,.12).material=finishes.wood;
      box(a,'#ffdf9e',sx,2.55,4.6,.44,1.25,.05).material=glassMat;
      gem(a,'#d8a84e',sx*.28,1.85,4.64,.11,.15,.07);
    }
    box(a,bronze,0,3.62,4.55,2.5,.16,.2);
    // 门廊：石台+三级石阶+石柱（石基/木柱身/柱头）+柱灯
    box(a,'#c9bda2',0,.3,5.55,5.8,.3,2.5).material=stoneMat;
    for(let i=0;i<3;i++)box(a,i%2?'#bdb098':'#cfc2a6',0,.34-i*.13,6.95+i*.42,3.7,.15,.46).material=stoneMat;
    for(const sx of[-2.55,2.55]){
      box(a,'#a89c84',sx,.62,6.55,.62,.55,.62).material=stoneMat;
      box(a,'#6e4f36',sx,2.25,6.55,.34,2.75,.34);
      box(a,bronze,sx,3.7,6.55,.58,.18,.58);
      gem(a,'#ffdf9e',sx*.82,2.75,6.82,.17,.23,.17).material=lampMat;
      box(a,'#37312c',sx*.82,3.02,6.82,.34,.08,.34);
    }
    {const pm=finishes.plaquePlane('我的小家',2.7,.78);pm.position.set(0,3.28,6.78);a.add(pm)}
    /* 屋顶：现代中式低坡大屋面——深灰鱼鳞瓦（finishes.roof 瓦纹贴图）
       + 瓦楞 Tube 合并 + 屋脊/脊端翘角 + 山墙圆窗 + 深檐口下檐裙/
       椽尾/铜檐沟。 */
    const wp=7.95,dp=5.55;
    const roofPt=(x,v)=>[x,3.98+1.92*Math.pow(1-Math.abs(v),1.35)+
      .4*Math.pow(Math.abs(x)/wp,4)*v*v,v*dp];
    {const verts=[],uvs=[];
     for(let i=-8;i<8;i++)for(let j=-4;j<4;j++){
       const p=[roofPt(i/8*wp,j/4),roofPt((i+1)/8*wp,j/4),
                roofPt((i+1)/8*wp,(j+1)/4),roofPt(i/8*wp,(j+1)/4)];
       verts.push(...p[0],...p[3],...p[2],...p[0],...p[2],...p[1]);
       const u0=i/8*3,u1=(i+1)/8*3,v0=Math.abs(j/4)*1.7,v1=Math.abs((j+1)/4)*1.7;
       uvs.push(u0,v0,u0,v1,u1,v1,u0,v0,u1,v1,u1,v0);}
     const rg=new T.BufferGeometry();
     rg.setAttribute('position',new T.Float32BufferAttribute(verts,3));
     rg.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
     rg.computeVertexNormals();
     const roofMat=finishes.roof(tileCol);
     if(roofMat.map){roofMat.map.wrapS=roofMat.map.wrapT=T.RepeatWrapping}
     mesh(a,rg,tileCol,0,0,0).material=roofMat;
     // 瓦楞：沿坡面竖向凸棱（合并为 1 mesh，与 house() 同法）
     const parts=[];
     for(let x=-7.7;x<=7.75;x+=.55)for(const side of[-1,1]){
       const pts=[0,.33,.66,1].map(v=>V(...roofPt(x,side*v)).add(V(0,.035,0)));
       parts.push({geo:new T.TubeGeometry(new T.CatmullRomCurve3(pts),6,.05,4,false),
         matrix:new T.Matrix4(),color:new T.Color(side<0?'#3c494f':'#55666d')});}
     const seams=new T.Mesh(mergePlainGeos(parts),
       plainVcMat(new T.MeshStandardMaterial({color:'#ffffff',roughness:.9})));
     seams.castShadow=true;seams.receiveShadow=true;a.add(seams);
    }
    // 屋脊：脊梁+逐段脊瓦+两端翘角兽
    box(a,'#39464b',0,5.98,0,15.9,.3,.55);
    for(let i=0;i<19;i++)box(a,i%2?'#46545a':'#505f66',-7.2+i*.8,6.16,0,.72,.14,.62);
    for(const sx of[-7.95,7.95]){
      const fin=box(a,'#39464b',sx,6.28,0,.85,.34,.5);fin.rotation.z=sx<0?-.5:.5;
      gem(a,'#8a6a42',sx,6.55,0,.17,.24,.17);
    }
    // 山墙（两端三角墙+圆窗）
    for(const sx of[-6.82,6.82]){
      const gv=[sx,3.6,-4.32,sx,3.6,4.32,sx,5.86,0,sx,3.6,4.32,sx,3.6,-4.32,sx,5.86,0];
      const gg=new T.BufferGeometry();
      gg.setAttribute('position',new T.Float32BufferAttribute(gv,3));
      gg.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,.5,1,1,0,0,0,.5,1],2));
      gg.computeVertexNormals();
      mesh(a,gg,'#f2e4c8',0,0,0).material=finishes.wall;
      const ringM=mesh(a,new T.TorusGeometry(.58,.1,8,26),bronze,sx+(sx<0?-.06:.06),4.55,0);
      ringM.rotation.y=Math.PI/2;
      const disc=mesh(a,new T.CircleGeometry(.54,26),'#ffdf9e',sx+(sx<0?-.04:.04),4.55,0);
      disc.rotation.y=sx<0?-Math.PI/2:Math.PI/2;disc.material=glassMat;
      box(a,darkFrame,sx+(sx<0?-.08:.08),4.55,0,.05,1.04,.07);
      box(a,darkFrame,sx+(sx<0?-.08:.08),4.55,0,.05,.07,1.04);
    }
    // 深檐口：下檐裙（四向斜板）+ 檐口封板 + 铜檐沟 + 椽尾排
    for(const side of[-1,1]){
      const skirt=box(a,tileCol,0,3.82,side*5.28,16.1,.14,1.55);skirt.rotation.x=side*.3;
      box(a,'#39464b',0,3.6,side*5.95,16.1,.3,.14);
      box(a,bronze,0,3.44,side*5.95,16.1,.09,.2);
      const skirtS=box(a,tileCol,side*7.68,3.82,0,1.35,.14,10.6);skirtS.rotation.z=-side*.3;
      box(a,'#39464b',side*8.28,3.6,0,.14,.3,10.6);
      for(let i=0;i<18;i++)box(a,'#8a6a4a',-7.25+i*.85,3.62,side*5.55,.13,.11,.85);
    }
    /* 庭院（原 grid:9 地皮处改自家庭院）：石径+草坪+灌木球+景石+
       小松+花坛+石灯笼+水钵，门廊→院门贯通。庭院子组抬升 .52 落
       小家台地台面（屋基 hy=.5、台面高 1.0，不抬草坪/石径被埋）。 */
    const yard=group(a,0,.52,0);
    for(const sx of[-4.7,4.7]){
      box(yard,'#7aa95e',sx,.06,11.6,6.6,.1,9.6);
      box(yard,'#86b468',sx,.09,11.6,5.9,.06,8.9);
    }
    for(let i=0;i<9;i++){ // 石径板（错缝+石纹）
      const slab=box(yard,i%2?'#c4b696':'#d2c6aa',(i%2?.14:-.14),.1,8.15+i*1.02,2.35,.13,.9);
      slab.material=stoneMat;
      for(const sx of[-1.38,1.38])gem(yard,'#9aa39a',sx,.12,8.15+i*1.02,.2,.16,.24);
    }
    const shrub=(x,z,s=1)=>{
      const cols=['#4e7d46','#5d9455','#6da35e','#7db06a'];
      [[0,.42,0,.62],[-.45,.34,.15,.45],[.45,.36,-.1,.48],[.1,.64,.25,.42],[-.15,.55,-.3,.4]]
        .forEach(([cx,cy,cz,r],i)=>gem(yard,cols[i%4],x+cx*s,cy*s,z+cz*s,r*s,r*.78*s,r*s));
      for(let i=0;i<5;i++)gem(yard,['#f28ab0','#ffd76a','#ffffff'][i%3],
        x+(hr()-.5)*1.1*s,(.62+hr()*.3)*s,z+(hr()-.5)*.8*s,.09,.09,.09);
    };
    const rock=(x,z,s=1)=>{
      const r1=gem(yard,'#8f968c',x,.34*s,z,.72*s,.62*s,.55*s);r1.rotation.y=hr()*3;
      const r2=gem(yard,'#7d857c',x+.55*s,.24*s,z+.3*s,.45*s,.42*s,.4*s);r2.rotation.y=hr()*3;
      gem(yard,'#a8b0a2',x-.4*s,.18*s,z+.42*s,.34*s,.3*s,.3*s);
    };
    const pine=(x,z,s=1)=>{
      box(yard,'#6e4f36',x,.75*s,z,.2*s,1.5*s,.2*s);
      const coneGeo=new T.ConeGeometry(1,1,9);
      [[1.15,1.75],[.88,2.45],[.58,3.1]].forEach(([r,y],i)=>
        mesh(yard,coneGeo,i%2?'#4e7d46':'#5d8a52',x,y*s,z,r*s,1.05*s,r*s));
    };
    /* 第38轮 门前小田 (8,58) 占庭院西草坪（yard 相对 x-9..-3,z9..15）：
       落入田内的灌木/景石移至田外，装饰菜畦退场由真农田替代；
       石径/门廊/凉亭/秋千/听听小窝不动。 */
    shrub(-6.2,11.8,1.1);rock(-4.6,13.8,.9);pine(-8.6,14.6,.85);shrub(-3.4,8.6,1.05);shrub(3.5,8.7,.95);shrub(-10.6,9.2,1.2);shrub(7,12.2,1.15);
    shrub(-2.2,15.9,.9);shrub(3.7,14.8,1);shrub(-10.4,15.6,.85);shrub(7.3,9.2,.8);
    rock(-10.8,13.8,1.15);rock(5.8,13.6,1.3);rock(-2.6,12.4,.7);rock(2.7,10.6,.65);
    pine(-7.6,8.2,1.05);pine(7.7,15.2,.95);
    for(const [lx,lz] of[[-2.25,10.2],[2.25,13.2]]){ // 石灯笼
      pillar(yard,'#9aa39a',lx,.45,lz,.3,.42,.9,8);
      gem(yard,'#ffdf9e',lx,1.08,lz,.3,.36,.3).material=lampMat;
      box(yard,'#7d7263',lx,1.42,lz,.82,.16,.82);
      gem(yard,'#8a938a',lx,1.6,lz,.16,.2,.16);
    }
    // 水钵（东庭院）：石钵+清水+竹筒
    pillar(yard,'#9aa39a',6.1,.42,10.4,.62,.78,.84,12);
    pillar(yard,'#7ec8d8',6.1,.86,10.4,.5,.5,.07,16);
    const spout=box(yard,'#a8b86a',5.55,1.25,10.4,.95,.11,.11);spout.rotation.z=.35;
    // 听听小窝（精修：木纹墙+瓦顶+门洞+牌匾）+ 饭盆
    box(yard,'#c98a5c',5.6,.55,6.2,1.9,1.1,1.6).material=finishes.wood;
    const droof=mesh(yard,new T.ConeGeometry(1.55,.95,4),tileCol,5.6,1.6,6.2);droof.rotation.y=Math.PI/4;
    box(yard,'#5a4632',5.6,.5,7.05,.85,.85,.12);
    gem(yard,'#f2d492',5.6,1.02,7.08,.3,.12,.06);
    pillar(yard,'#7ab8c9',4.2,.16,7.3,.42,.3,.3,12);
    {const pm=finishes.plaquePlane('听听的窝',1.3,.45);pm.position.set(5.6,1.22,7.14);yard.add(pm)}
    // 晾衣绳 + 菜畦 + 花篱院门 + 秋千（保留温馨生活气，颗粒度加密）
    box(yard,'#8a5f3c',-9.5,1.5,4,.16,3,.16);box(yard,'#8a5f3c',-9.5,1.5,10,.16,3,.16);
    box(yard,'#e8dcc0',-9.5,2.95,7,.05,.05,6);
    for(let i=0;i<4;i++)box(yard,['#f6a8c0','#a8d4f0','#fdf6e0','#f2d492'][i],-9.5,2.35,4.9+i*1.4,.06,1.15,1.05);
    /* 装饰菜畦已退场：此处即门前小田真农田（dev:grid:8 渲染作物） */
    for(let i=0;i<16;i++){const x=-11+i*1.5;if(Math.abs(x)<1.9)continue;
      box(yard,'#a8763e',x,.55,16.5,.14,1.1,.14);
      box(yard,'#b98a52',x,.82,16.5,1.45,.09,.07);
      gem(yard,['#f6a8c0','#e86a8a','#ffd76a'][i%3],x,1.2,16.5,.2,.24,.2)}
    for(const sx of[-1.65,1.65]){ // 院门柱+灯
      box(yard,'#a89c84',sx,.75,16.5,.42,1.5,.42).material=stoneMat;
      gem(yard,'#ffdf9e',sx,1.72,16.5,.2,.26,.2).material=lampMat;
      box(yard,'#39464b',sx,2.02,16.5,.62,.14,.62);
    }
    box(yard,'#8a5f3c',9.8,1.6,11,.18,3.2,.18);box(yard,'#8a5f3c',12.2,1.6,11,.18,3.2,.18);
    box(yard,'#8a5f3c',11,3.25,11,2.8,.18,.18);
    box(yard,'#e8dcc0',10.55,1.9,11,.05,2.4,.05);box(yard,'#e8dcc0',11.45,1.9,11,.05,2.4,.05);
    box(yard,'#c98a5c',11,.68,11,1.3,.14,.55);
    box(yard,'#f6a8c0',11,.8,11,1.05,.1,.42);
    endBatch(town,'my-home');
    obstacles.push({zone:'town',x:hx,z:hz,w:7.1,d:4.6});
    mark('town','door:player','进入 我的小家',hx,hz+6.4,3.4);
    window.__myHome={x:hx,z:hz,y:hy,detail:{style:'modern-chinese-flat',
      roof:'dark-tile-gable',glassBays:9,stoneWalls:true,courtyard:true,noParcels:true,starterFarm:[8,58],pathX:hx,gateX:hx,gateZ:hz+16.5}};
  })();
  for(const [id,nm,dx,dz] of [['inn','云来客栈',11,-13],['tea','听雨茶堂',-11,-13],['manor','归心居',-45,-33],['workshop','织锦坊',-11,19],['east','临溪小筑',48,44],['south','南街民居',-28,46],['warehouse','旧仓楼',11,19]]){const [x,z]=cityPos(nm,dx,dz);const cb=CITYB.find(b=>b.name===nm);mark('town','door:'+id,'进入 '+structures[id].name,x,z+((cb&&cb.d)||5.5)/2+1.65,3.2)}
  // 裁缝店 / 药房（不可拆）+ 城镇扩充新区（面积约原 3 倍）
  for(const [nm,dx,dz,roof,door] of [['云裳裁缝店',11,6,'#c96a8a','door:tailor'],['百草药房',-11,6,'#4e8a5e','door:pharmacy']]){const [x,z]=cityPos(nm,dx,dz);
    const h=house(town,x,z,5.4,4.4,roof,nm);h.scale.setScalar(1.0);
    const cb=CITYB.find(b=>b.name===nm);
    obstacles.push({zone:'town',x,z,w:2.8,d:2.3});mark('town',door,'进入 '+nm,x,z+((cb&&cb.d)||5.5)/2+1.65,3.4);
  }
  // 民居按数据逐栋建（名字/门/屋顶色都用数据），排除旧屋栖云轩（上面单独建）
  let districtHouses=CITYB.filter(b=>b.type==='house'&&/^door:house\d+$/.test(b.door||'')&&!(b.name==='栖云轩'&&b.door==='door:house9'));
  if(!districtHouses.length)districtHouses=[[-52,54],[-70,54],[-52,38],[74,-33],[20,-33],[74,-51],[70,54],[36,54],[22,11],[22,-6]]
    .map(([x,z],i)=>({x,z,name:['听松居','望月楼','临风阁','栖云轩','归朴堂'][i%5],door:'door:house'+i,roof:['#7a6aa8','#5a84b8','#c96a4a','#5da06e','#a86a7a'][i%5]}));
  districtHouses.forEach((b,i)=>{
    const {x,z}=b,nm=b.name||'民居';
    const h=house(town,x,z,5,4.2,b.roof||'#7a6aa8',nm);
    h.scale.setScalar(1.0);obstacles.push({zone:'town',x,z,w:2.6,d:2.25});
    mark('town',b.door||('door:house'+i),'进入 '+nm,x,z+(b.d||5.5)/2+1.65,3.4);
    bush(town,x-5.5,z+4,.95);lantern(town,x,z+6.5);
  });
  // ===== 模型库（复用登记：地皮建造/新区域直接调用）=====
  window.MODEL_LIBRARY={
    siheyuan:{name:'大户四合院',desc:'院墙+门楼+正房+东西厢房+大庭院',build:(x,z,roof,name,door)=>siheyuan(x,z,24,19,roof||'#46688c',name||'四合院',door||'door:house0')},
    house:{name:'一般民居',desc:'半木结构翘檐瓦顶+窗台花箱',build:(x,z,roof)=>{const h=house(town,x,z,5,4.2,roof||'#7a6aa8','民居');h.scale.setScalar(1.0);return h}},
    zenPlaza:{name:'禅意公共区',desc:'张灯结彩+喷泉+枯山水+竹林+石灯笼'},
    treeMaple:{name:'红枫 GLB',key:'maple'},treeGinkgo:{name:'黄银杏 GLB',key:'ginkgo'},
    treeGolden:{name:'金秋树 GLB',key:'golden'},leaves:{name:'枫叶堆 GLB',key:'leaves'},
    fountain:{name:'城中心喷泉',desc:'三层金红石环+8花坛+灯笼串'},
    farm:{name:'农田'},wall:{name:'城墙+敌楼'},gate:{name:'云津东门'},
    bridge:{name:'石桥'},zoneSign:{name:'区名牌坊'},lantern:{name:'石灯笼/红灯笼'},
  };
  let mansionSign=null;
  function setMansionOwned(owned){if(mansionSign)mansionSign.visible=!owned;
    for(const o of obstacles)if(o.role==='gate')o.gateOff=!!owned;}
  // 自建模大户四合院：院墙+门楼+正房+东西厢房+大庭院
  function siheyuan(x,z,W,D,roof,name,doorId){
    const a=group(town,x,0,z);a.userData.procHouse={x,z,r:Math.max(W,D)/2};(window.__procHouses=window.__procHouses||[]).push(a);
    box(a,'#d8cbb0',0,.12,0,W,.24,D);                       // 庭院石板地
    box(a,'#c9b896',0,.26,0,W*.55,.06,D*.5);                // 中央庭院
    ring(a,'#b8a67e',0,.3,1.5,2.6,.12);
    pillar(a,'#7abcb7',0,.32,1.5,2.2,2.4,.1,18);            // 庭院小池
    // 院墙（南墙留门）
    const wallC='#e8dcc4',capC='#5a6a72';
    box(a,wallC,0,1.5,-D/2,W,3,.45);box(a,capC,0,3.15,-D/2,W+.3,.35,.8);
    box(a,wallC,-W/2,1.5,0,.45,3,D);box(a,capC,-W/2,3.15,0,.8,.35,D+.3);
    box(a,wallC,W/2,1.5,0,.45,3,D);box(a,capC,W/2,3.15,0,.8,.35,D+.3);
    box(a,wallC,-(W/4+1.6),1.5,D/2,W/2-3.2,3,.45);box(a,capC,-(W/4+1.6),3.15,D/2,W/2-2.9,.35,.8);
    box(a,wallC,(W/4+1.6),1.5,D/2,W/2-3.2,3,.45);box(a,capC,(W/4+1.6),3.15,D/2,W/2-2.9,.35,.8);
    // 门楼
    for(const sx of [-1,1])box(a,'#8a4a42',sx*1.9,2.1,D/2,.42,4.2,.42);
    const gr=box(a,roof,0,4.6,D/2,6.4,.4,2.6);gr.rotation.x=.18;
    box(a,'#a84a38',0,4.15,D/2+.2,3.6,.75,.16);
    for(const sx of [-1,1]){gem(a,'#d9382a',sx*1.9,3.3,D/2+.7,.42,.52,.42)}
    // 正房（北）+ 东西厢房
    const main=house(a,0,-D/2+3.4,8.5,4.6,roof,name);main.scale.setScalar(1.45);
    const west=house(a,-W/2+3.2,0,4.6,3.6,roof,'');west.scale.setScalar(1.25);west.rotation.y=Math.PI/2;
    const east=house(a,W/2-3.2,0,4.6,3.6,roof,'');east.scale.setScalar(1.25);east.rotation.y=-Math.PI/2;
    // 庭院造景：石灯笼、花坛、假山
    for(const [lx,lz] of [[-4,-2],[4,-2],[-4,5],[4,5]]){
      pillar(a,'#9aa39a',lx,.5,lz,.28,.36,1,8);gem(a,'#ffd76a',lx,1.25,lz,.3,.36,.3);
      box(a,'#7d7263',lx,1.65,lz,.85,.18,.85);}
    for(let i=0;i<10;i++){const fx=(rand()-.5)*(W-6),fz=(rand()-.5)*(D-8);
      if(Math.abs(fx)<3.4&&Math.abs(fz-1.5)<3.4)continue;
      gem(a,['#f6a8c0','#ffd76a','#e86a8a'][i%3],fx,.45,fz,.26,.34,.26)}
    gem(a,'#9aa39a',-W/2+5,.9,D/2-3.4,1.3,1.9,1.1);gem(a,'#8a938a',W/2-5,.7,D/2-3,1,1.4,.9);
    // 院墙碰撞：只能从南正门进。owner/role 供 GLB 到达后按真实占地重排
    // （GLB 四合院 24×15 目标实际只占约 16.5×15，原院墙 x±12 是空气墙）
    const own=[x,z],seg=(role,ox,oz,w,d)=>obstacles.push({zone:'town',x:ox,z:oz,w,d,owner:own,role});
    seg('wallN',x,z-D/2,W/2,.45);seg('wallW',x-W/2,z,.45,D/2);seg('wallE',x+W/2,z,.45,D/2);
    seg('wallSL',x-(W/4+1.6),z+D/2,W/4-1.6,.45);seg('wallSR',x+(W/4+1.6),z+D/2,W/4-1.6,.45);
    seg('main',x,z-D/2+3.4,6.4,3.6);seg('wingW',x-W/2+3.2,z,3,4.4);seg('wingE',x+W/2-3.2,z,3,4.4);
    if(name.includes('在售')){ // 在售豪宅：未购买前正门落锁（gate 碰撞），购买后 setMansionOwned 放行
      // 自建模门洞半宽 3.2，门锁碰撞须全覆盖（原 1.6 两侧各留 1.38 缝可溜入；
      // GLB 到达后 fitCollider 按真实门洞半宽 1.6 收窄）
      seg('gate',x,z+D/2,3.2,.45);
      const sign=finishes.plaquePlane('在售豪宅',2.2,1.1);sign.position.set(x+2.6,2.2,z+D/2+.35);town.add(sign); // 挂 town 不挂自建模组，GLB 替换隐藏自建模时牌子仍在
      mansionSign=sign;
    }
    // 第28轮 四合院门分流内院（原 door:house0/1/2 与民居撞号，进沈府却见听松居主人）
    mark('town',name.includes('在售')?'door:mansion':'door:siheyuan','进入 '+name,x,z+D/2+1.6,3.6);
    return a;
  }
  for(const b of (window.CITY_DATA&&window.CITY_DATA.buildings||[]).filter(b=>b.type==='siheyuan'))
    siheyuan(b.x,b.z,b.w||24,b.d||15,b.roof,b.name,b.door);
  // 小凉亭模型（复用登记 pavilion）：空绿地填充
  function pavilion(x,z,roof,y=0){
    const a=group(town,x,y,z);a.userData.procHouse={x,z,r:3};(window.__procHouses=window.__procHouses||[]).push(a);
    pillar(a,'#e8dcc0',0,.16,0,2.6,2.8,.32,6);
    for(let i=0;i<6;i++){const an=i*Math.PI/3;box(a,'#8a4a42',Math.cos(an)*2.0,1.9,Math.sin(an)*2.0,.24,3.5,.24);
      gem(a,'#d9382a',Math.cos(an)*2.0,3.2,Math.sin(an)*2.0,.3,.38,.3)}
    const r1=mesh(a,new T.ConeGeometry(3.0,1.5,6),roof,0,4.4,0);
    const r2=mesh(a,new T.ConeGeometry(1.7,1.1,6),roof,0,5.5,0);
    gem(a,'#f2c84b',0,6.25,0,.26,.36,.26);
    box(a,'#a8763e',0,.75,0,2.6,.16,.6);box(a,'#a8763e',0,.75,-1.4,2.6,.16,.5);
    for(let i=0;i<8;i++)gem(a,['#f6a8c0','#ffd76a','#e86a8a'][i%3],(rand()-.5)*5.4,.4,(rand()-.5)*5.4,.24,.32,.24);
    obstacles.push({zone:'town',x,z,w:1.9,d:1.7}); // 凉亭柱群/座椅区（GLB 占地 6×5.2，园景边缘可走、亭心不可穿）
    return a;
  }
  window.MODEL_LIBRARY.pavilion={name:'小凉亭',desc:'六角亭+红灯笼+花坛',build:pavilion};
  // 空绿地凉亭填充（道路格子中央）
  const pavilionSpots=(window.CITY_DATA&&window.CITY_DATA.pavilions)
    ||((window.CITY_DATA&&window.CITY_DATA.buildings)||[]).filter(b=>b.type==='pavilion').map(b=>[b.x,b.z,b.roof]);
  for(const [px,pz,pr] of (pavilionSpots.length?pavilionSpots:[[-75,-34,'#4e8a72'],[-15,-34,'#a84a38'],
      [45,-51,'#4e8a72'],[75,-51,'#46688c'],[-75,54,'#a84a38'],[75,10,'#46688c'],[-75,10,'#4e8a72'],[25,38,'#a84a38']]))
    pavilion(px,pz,pr||'#a84a38');
  // 上京区禅意公共区：张灯结彩 + 小喷泉 + 枯山水 + 竹林 + 凉亭
  (function zenPlaza(cx,cz){
    // 第19轮 禅意花园静态件批处理：原整组未入 batch（灯笼串 Tube/竹林/
    // 石灯笼/枯山水约 150 mesh 全 other）；水珠动画件标 noBatch 除外。
    beginBatch();
    const a=group(town,cx,terraceLiftAt(cx,cz),cz); // 禅意台地加高：整园同步抬升，喷泉不没入台面
    pillar(a,'#e8dcc0',0,.14,0,7.6,7.9,.28,24);
    ring(a,'#c9a86a',0,.3,0,7.3,.14);ring(a,'#a84a38',0,.3,0,5.8,.1);
    pillar(a,'#b8c4bc',0,.5,0,2.3,2.5,.6,16);pillar(a,'#3fb6cf',0,.85,0,1.95,1.95,.22,16);
    pillar(a,'#c9d4c4',0,1.5,0,.26,.5,1.3,10);pillar(a,'#e8d8b4',0,2.3,0,1,.34,.4,12);
    gem(a,'#8fd8e8',0,2.85,0,.24,.34,.24);
    const drops=[];
    for(let i=0;i<8;i++){const an=i*Math.PI/4;
      for(let j=0;j<6;j++){const d=gem(a,'#aee8f2',0,0,0,.09,.13,.09);d.userData.noBatch=true;drops.push({d,an,ph:j/6})}}
    pushTown(t=>{for(const {d,an,ph} of drops){const u=(t*.55+ph)%1;
      d.position.set(Math.cos(an)*(.15+u*1.55),2.55+u*1.15-u*u*1.75,Math.sin(an)*(.15+u*1.55))}});
    // 灯笼柱 + 红灯笼串
    const poles=[[-7.5,-7.5],[7.5,-7.5],[-7.5,7.5],[7.5,7.5]];
    for(const [px,pz] of poles){box(a,'#7a4a3a',px,2.55,pz,.2,6.5,.2);box(a,'#a84a38',px,5.95,pz,1.3,.18,.34); // 柱脚向下延长：整园抬升后园外四柱不悬空
      gem(a,'#d9382a',px,5.2,pz,.5,.62,.5)}
    function string(x1,z1,x2,z2){
      const pts=[];for(let i=0;i<=12;i++){const u=i/12;pts.push(V(x1+(x2-x1)*u,5.85-Math.sin(u*Math.PI)*.8,z1+(z2-z1)*u))}
      mesh(a,new T.TubeGeometry(new T.CatmullRomCurve3(pts),20,.035,4,false),'#5a3a2a',0,0,0);
      for(let i=1;i<7;i++){const u=i/7,sag=Math.sin(u*Math.PI)*.8,lx=x1+(x2-x1)*u,lz=z1+(z2-z1)*u,ly=5.85-sag;
        box(a,'#f2c84b',lx,ly-.05,lz,.3,.09,.3);
        const lg=gem(a,'#d9382a',lx,ly-.42,lz,.34,.42,.34);
        lg.material=new T.MeshStandardMaterial({color:'#d9382a',emissive:'#a81f14',emissiveIntensity:.55});
        box(a,'#f2c84b',lx,ly-.82,lz,.07,.22,.07)}}
    string(-7.5,-7.5,7.5,-7.5);string(-7.5,7.5,7.5,7.5);string(-7.5,-7.5,-7.5,7.5);string(7.5,-7.5,7.5,7.5);
    string(-7.5,-7.5,7.5,7.5);string(7.5,-7.5,-7.5,7.5);
    // 枯山水 + 竹林 + 石灯笼
    for(const [rx,rz] of [[-5.2,4.6],[5.2,-4.6]]){
      pillar(a,'#f2ead2',rx,.16,rz,2.4,2.6,.3,18);
      ring(a,'#d8cba8',rx,.34,rz,1.8,.09);ring(a,'#c9b896',rx,.34,rz,1.15,.08);
      gem(a,'#9aa39a',rx,.8,rz,.9,1.3,.8);gem(a,'#8a938a',rx+1.2,.55,rz+.8,.6,.85,.55);}
    // 第23轮 程序竹林清除（城市程序植物退场，rand 消耗保留防布局漂移）；
    // 禅园改种 2 棵 mesh 樱花（treeSpots 段登记，zen 标记）
    for(let i=0;i<16;i++){rand();rand()}
    for(const [lx,lz] of [[-5.5,0],[5.5,0],[0,-5.5],[0,5.5]]){
      pillar(a,'#9aa39a',lx,.55,lz,.3,.38,1.1,8);gem(a,'#ffd76a',lx,1.4,lz,.32,.38,.32);box(a,'#7d7263',lx,1.82,lz,.9,.18,.9)}
    obstacles.push({zone:'town',x:cx,z:cz,w:2.6,d:2.6});
    endBatch(town,'zen-plaza');
  })(...cityPos('禅意花园',-34,3));   // 左京中央·两河之间
  // 左京区多彩花毯：整片花地
  // 第18轮 drawcall 再审计：花毯约 1764 个 gem 未进批处理（城镇 other 类大头，
  // 每帧逐个视锥剔除）；纳入 beginBatch 后按格+instanceColor 合并为个位数 drawcall
  beginBatch();
  (function flowerCarpet(){
    const cols=['#f6a8c0','#ffd76a','#c9a8e8','#ffffff','#f28a6a'];
    for(let i=0;i<((window.GAME_CONFIG||{}).flowerCarpet||650);i++){
      const x=-90+rand()*86,z=-22+rand()*50;
      const zb=CITYB.find(b=>b.name==='禅意花园');if(zb&&Math.abs(x-zb.x)<9&&Math.abs(z-zb.z)<9)continue;
      if(lakeQ(x,z)<1.05)continue; // 第35轮 西湖水面不铺花毯
      if([0,-30,-60].some(r=>Math.abs(x-r)<2.4))continue;
      if([-13,3,19].some(r=>Math.abs(z-r)<2.2))continue;
      const f=gem(town,cols[i%5],x,.07,z,.34,.1,.34);
      gem(town,'#f7c948',x,.13,z,.13,.08,.13);
      if(i%3===0)gem(town,'#69b84e',x+.4,.16,z+.3,.2,.3,.2);
    }
    for(let i=0;i<260;i++){ // 左京南北两区也铺
      const x=-90+rand()*86,z=rand()<.5?-68+rand()*40:34+rand()*34;
      gem(town,cols[i%5],x,.07,z,.34,.1,.34);gem(town,'#f7c948',x,.13,z,.13,.08,.13);
    }
  })();
  endBatch(town,'flower-carpet');
  /* ===== 第35轮 西湖堤建模 + 第37轮 扩大多元重做 =====
     多瓣大湖（主湖+南北两湾）+ 环湖石岸/芦苇/荷花 + S 曲桥堤道 +
     南湾横跨石拱桥（拱肋/栏杆望柱/石灯/桥墩）+ 湖心岛 mesh 凉亭
     （bPavilion GLB 与东岸凉亭同款，程序亭作回退、GLB 到达自动隐藏）。
     静态件全入 batch；水面每瓣单 mesh 涟漪贴图半频滚动；锦鲤
     instanced 半频。画风与亭子同等：石材/朱红/暖灯/青瓦色温一致。 */
  (function westLake(){
    const L=LAKE,lr=(()=>{let sd=20261216;return()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296}})();
    const a=group(town,0,0,0);
    // 湖床深色 + 沙石岸圈 + 水面（涟漪 canvas 贴图，env 反天光），逐瓣叠放
    const waterTex=(()=>{const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');
      g.fillStyle='#5fb2c9';g.fillRect(0,0,512,512);
      for(let i=0;i<220;i++){g.strokeStyle=['rgba(255,255,255,.35)','rgba(190,235,245,.4)','rgba(70,150,175,.35)'][i%3];
        g.lineWidth=1.6;const x=lr()*512,y=lr()*512,w=18+lr()*46;
        g.beginPath();g.moveTo(x-w/2,y);g.quadraticCurveTo(x,y-3-lr()*4,x+w/2,y);g.stroke()}
      for(let i=0;i<60;i++){g.fillStyle='rgba(255,240,210,.5)';g.beginPath();
        g.ellipse(lr()*512,lr()*512,8+lr()*20,2+lr()*3,0,0,7);g.fill()}
      const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(16,maxAniso);
      t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,6);return t})();
    LAKE_LOBES.forEach((lobe,li)=>{
      const bed=mesh(a,new T.CircleGeometry(1,56),'#2e5a66',lobe.x,.03+li*.012,lobe.z);
      bed.scale.set(lobe.rx+1.15,lobe.rz+1.15,1);bed.rotation.x=-Math.PI/2;bed.castShadow=false;
      const shore=mesh(a,new T.CircleGeometry(1,56),'#d8c9a3',lobe.x,.09+li*.012,lobe.z);
      shore.scale.set(lobe.rx+.88,lobe.rz+.88,1);shore.rotation.x=-Math.PI/2;shore.castShadow=false;
      const water=mesh(a,new T.CircleGeometry(1,64),'#6fc3d8',lobe.x,.18+li*.012,lobe.z);
      water.scale.set(lobe.rx,lobe.rz,1);water.rotation.x=-Math.PI/2;water.castShadow=false;
      water.material=new T.MeshStandardMaterial({map:waterTex,color:'#bfe6ef',roughness:.1,metalness:.45,
        envMap:window.__skyEnv,envMapIntensity:1.15,transparent:true,opacity:.96});
      water.userData.noBatch=true;
    });
    pushTown(t=>{waterTex.offset.set((t*.008)%1,(t*.013)%1)},2,0); // 半频涟漪流动
    beginBatch();
    // 环湖石岸（逐瓣、双层错石）+ 芦苇 + 荷叶荷花（避曲桥/拱桥/湖心岛）
    for(const lobe of LAKE_LOBES){
      const n=Math.round((lobe.rx+lobe.rz)*7);
      for(let i=0;i<n;i++){const an=i/n*Math.PI*2;
        const x=lobe.x+Math.cos(an)*(lobe.rx+.45),z=lobe.z+Math.sin(an)*(lobe.rz+.45);
        if(lakeQ(x,z)<.9)continue; // 瓣间内岸不重复砌石（水下）
        if(x>L.x+L.rx-1.6&&Math.abs(z-L.z)<2.8)continue; // 曲桥口留空
        if(onArchBridge(x,z))continue; // 拱桥桥面不砌岸石
        gem(a,['#9aa39a','#8a938a','#b0b8a8'][i%3],x,.17,z,.44+lr()*.32,.32+lr()*.24,.42+lr()*.32);
        if(i%2===0)gem(a,['#8a938a','#a8b0a2'][i%4===0?0:1],
          lobe.x+Math.cos(an)*(lobe.rx+.95),.13,lobe.z+Math.sin(an)*(lobe.rz+.95),
          .36+lr()*.24,.24+lr()*.16,.34+lr()*.24);
        if(i%3===0)for(let j=0;j<3;j++){
          const rx2=lobe.x+Math.cos(an)*(lobe.rx-.5-lr()*.8),rz2=lobe.z+Math.sin(an)*(lobe.rz-.8-lr()*1.2);
          if(lakeWalkable(rx2,rz2))continue;
          box(a,'#6d9a5a',rx2,.65,rz2,.07,1.15,.07);gem(a,'#c9a35c',rx2,1.32,rz2,.11,.24,.11)}}
    }
    for(let i=0;i<70;i++){const lobe=LAKE_LOBES[i%LAKE_LOBES.length];
      const an=lr()*Math.PI*2,rr=.3+lr()*.62;
      const x=lobe.x+Math.cos(an)*lobe.rx*rr,z=lobe.z+Math.sin(an)*lobe.rz*rr;
      if(lakeWalkable(x,z)||Math.hypot(x-L.x,z-L.z)<L.islandR+.6)continue;
      const pad=mesh(a,new T.CircleGeometry(.42+lr()*.42,10),'#5d9a62',x,.21,z);
      pad.rotation.x=-Math.PI/2;pad.castShadow=false;
      if(i%4===0){gem(a,'#f2a8c0',x,.4,z,.2,.27,.2);gem(a,'#ffd76a',x,.53,z,.09,.13,.09)}}
    // 曲桥堤道：S 形石板面 + 两段拱 + 木栏杆 + 石灯笼（西湖曲桥感）
    const east=L.x+L.rx+1.5;
    for(let i=0;i<=26;i++){const t=i/26,x=east-(east-L.x)*t,z=causewayZ(x),y=lakeGroundAt(x,z);
      const dz=(causewayZ(x-.4)-causewayZ(x+.4))/.8,ang=Math.atan2(dz,1);
      const deck=box(a,i%2?'#d8cbb0':'#cdbb98',x,y-.08,z,1.05,.24,3.1);deck.rotation.y=ang;
      for(const side of[-1,1]){const px=x-Math.sin(ang)*side*1.42,pz=z+Math.cos(ang)*side*1.42;
        if(i%2===0)box(a,'#8a5f3c',px,y+.42,pz,.13,.85,.13);
        const rail=box(a,'#a8763e',px,y+.82,pz,1.0,.11,.13);rail.rotation.y=ang}
      if(i%6===3){const lx=x,lz=z+1.9; // 堤上石灯笼
        pillar(a,'#9aa39a',lx,y+.5,lz,.3,.4,1.05,8);gem(a,'#ffd76a',lx,y+1.3,lz,.34,.42,.34);
        box(a,'#7d7263',lx,y+1.72,lz,.95,.2,.95)}}
    /* 南湾横跨石拱桥：单拱跨湖（东岸 -74.2 ↔ 西岸观景台 -91.2），
       石板桥面逐段随拱剖面、双侧拱肋+腹石、望柱栏板、桥头石狮/
       石灯笼、两座水中桥墩。与 mesh 亭同色温（青石/朱红/暖灯）。 */
    {const BR=archBridge,span=BR.x0-BR.x1,seg=30;
     const deckY=x=>lakeGroundAt(x,BR.z);
     for(let i=0;i<seg;i++){
       const x=BR.x0-(i+.5)/seg*span,y=deckY(x);
       const slope=(deckY(x-.5)-deckY(x+.5));
       const deck=box(a,i%2?'#d8cbb0':'#c9b896',x,y-.13,BR.z,span/seg+.06,.26,BR.width*2+.5);
       deck.rotation.z=Math.atan(slope);
       // 桥面石板缝 + 两侧拱肋（随拱下弯的石带）
       for(const side of[-1,1]){
         const rib=box(a,'#8f968c',x,y-.52,BR.z+side*(BR.width+.18),span/seg+.04,.55,.3);
         rib.rotation.z=Math.atan(slope);
         const curb=box(a,'#a8b0a2',x,y+.1,BR.z+side*(BR.width+.12),span/seg+.04,.22,.26);
         curb.rotation.z=Math.atan(slope);
       }
       if(i%3===0)for(const side of[-1,1]){ // 望柱+石球
         const px=x,pz=BR.z+side*(BR.width+.12);
         box(a,'#9aa39a',px,y+.62,pz,.2,1.0,.2);
         gem(a,'#b0b8a8',px,y+1.24,pz,.17,.2,.17);
       }
       if(i<seg-1)for(const side of[-1,1]){ // 栏板（望柱间）
         const x2=BR.x0-(i+1.5)/seg*span,y2=deckY(x2);
         const rail=box(a,'#c9b896',(x+x2)/2,(y+y2)/2+.78,BR.z+side*(BR.width+.12),
           span/seg,.13,.13);
         rail.rotation.z=Math.atan((y-y2)/(span/seg));
         const panel=box(a,'#d8cbb0',(x+x2)/2,(y+y2)/2+.42,BR.z+side*(BR.width+.12),
           span/seg-.15,.42,.08);
         panel.rotation.z=Math.atan((y-y2)/(span/seg));
       }
     }
     for(const fx of[.33,.67]){ // 水中桥墩（石砌双柱+承台）
       const px=BR.x0-fx*span,py=deckY(px);
       for(const side of[-1,1])box(a,'#8a938a',px,py/2-.3,BR.z+side*.95,.85,py+.7,.85);
       box(a,'#9aa39a',px,py-.62,BR.z,1.15,.4,BR.width*2+.7);
     }
     for(const endX of[BR.x0+.55,BR.x1-.55])for(const side of[-1,1]){ // 桥头石灯笼+石狮
       const lz=BR.z+side*(BR.width+.85);
       pillar(a,'#9aa39a',endX,.5,lz,.3,.42,1.05,8);
       gem(a,'#ffd76a',endX,1.32,lz,.34,.42,.34);
       box(a,'#7d7263',endX,1.74,lz,.95,.2,.95);
       gem(a,'#a8b0a2',endX+(endX>BR.x0-1?.9:-.9),.42,lz,.42,.5,.38);
       gem(a,'#9aa39a',endX+(endX>BR.x0-1?.9:-.9),.92,lz,.3,.32,.3);
     }
     // 西岸观景台：石台+栏杆+长椅+牌匾（拱桥落点，不困死可原路返回）
     pillar(a,'#cdbb98',BR.x1-.4,.16,BR.z,1.9,2.15,.34,20);
     for(let i=0;i<7;i++){const an=Math.PI*.55+i*.3;
       box(a,'#9aa39a',BR.x1-.4+Math.cos(an)*1.75,.72,BR.z+Math.sin(an)*1.75,.16,.85,.16)}
     box(a,'#a8763e',BR.x1-.9,.55,BR.z+1.05,1.7,.14,.55);
     {const pm=finishes.plaquePlane('西湖拱桥',1.9,.6);
      pm.position.set(BR.x0+.7,2.15,BR.z-BR.width-1.15);pm.rotation.y=Math.PI/2;a.add(pm);
      box(a,'#8a5f3c',BR.x0+.7,1.15,BR.z-BR.width-1.25,.16,2.3,.16);}
    }
    /* 湖心岛：石砌驳岸双层+东侧石阶+环岛石径；亭子用 mesh GLB
       （placeGLB bPavilion 追加湖心一栋，lift=.42 落岛面），此处程序
       亭仅作 GLB 未达时回退（hideProc 在 GLB 到达后隐藏）。 */
    pillar(a,'#b8a67e',L.x,.14,L.z,L.islandR+.35,L.islandR+.7,.3,32);
    pillar(a,'#cdbb98',L.x,.32,L.z,L.islandR,L.islandR+.3,.28,32);
    ring(a,'#a89878',L.x,.47,L.z,L.islandR-.55,.09);
    for(let i=0;i<3;i++)box(a,'#d8cbb0',L.x+L.islandR-.25+i*.42,.36-i*.13,L.z,.5,.14,2.2);
    for(let i=0;i<18;i++){const an=lr()*Math.PI*2; // 岛边花草+景石
      const fx=L.x+Math.cos(an)*(L.islandR-.5),fz=L.z+Math.sin(an)*(L.islandR-.5);
      if(fx>L.x+L.islandR-1.3&&Math.abs(fz-L.z)<1.5)continue; // 石阶口留空
      if(i%4===0)gem(a,'#9aa39a',fx,.58,fz,.34,.4,.3);
      else gem(a,['#f6a8c0','#ffd76a','#e86a8a'][i%3],fx,.58,fz,.24,.3,.24)}
    for(const [lx,lz] of[[L.x+3.1,L.z-2.2],[L.x+3.1,L.z+2.2],[L.x-3.4,L.z]]){ // 岛上石灯笼
      pillar(a,'#9aa39a',lx,.85,lz,.28,.38,.9,8);
      gem(a,'#ffd76a',lx,1.55,lz,.3,.38,.3);
      box(a,'#7d7263',lx,1.92,lz,.85,.18,.85);
    }
    box(a,'#a8763e',L.x+2.6,.68,L.z-1.5,1.6,.14,.55); // 环岛长椅（休息位）
    {const pm=finishes.plaquePlane('湖心亭',1.7,.55);
     pm.position.set(L.x+L.islandR-.15,2.3,L.z+1.9);pm.rotation.y=Math.PI/2;a.add(pm);
     box(a,'#8a5f3c',L.x+L.islandR-.25,1.35,L.z+1.9,.15,1.9,.15);}
    endBatch(town,'west-lake');
    pavilion(L.x,L.z,'#a84a38',.42); // 程序回退亭（GLB 到达 hideProc 隐藏）
    // 锦鲤游动（instanced，半频更新，多瓣湖面下透出橙红影）
    const kois=Array.from({length:18},(_,i)=>({ph:lr()*6.28,r:.35+lr()*.5,sp:.05+lr()*.05,c:i%3,
      lobe:LAKE_LOBES[i%LAKE_LOBES.length]}));
    const koiIm=new T.InstancedMesh(shapes.gem,new T.MeshStandardMaterial({roughness:.6,transparent:true,opacity:.85}),kois.length);
    koiIm.frustumCulled=false;town.add(koiIm);
    const KM=new T.Matrix4(),KQ=new T.Quaternion(),KP=new T.Vector3(),KS=new T.Vector3(.55,.12,.2),KE=new T.Euler();
    kois.forEach((k,i)=>koiIm.setColorAt(i,new T.Color(['#e86a3a','#f2f2ea','#d94f38'][k.c])));
    if(koiIm.instanceColor)koiIm.instanceColor.needsUpdate=true;
    pushTown(t=>{kois.forEach((k,i)=>{const an=k.ph+t*k.sp;
        KP.set(k.lobe.x+Math.cos(an)*k.lobe.rx*k.r,.1,k.lobe.z+Math.sin(an)*k.lobe.rz*k.r);
        KE.set(0,-an,0);KQ.setFromEuler(KE);
        koiIm.setMatrixAt(i,KM.compose(KP,KQ,KS))});
      koiIm.instanceMatrix.needsUpdate=true},2,1);
    mark('town','lakeRest','湖心亭休息',L.x+2.7,L.z,3.2);
    window.__westLake={x:L.x,z:L.z,rx:L.rx,rz:L.rz,lobes:LAKE_LOBES.length,
      bridge:archBridge,islandR:L.islandR,meshPavilion:true};
  })();
  // 双河流水动画：波光条带流动
  (function riverFlow(){
    const waves=[];
    for(const cz of [-24,30])for(let i=0;i<46;i++)
      waves.push({x:-92+rand()*184,z:cz+(rand()-.5)*2.2,w:1.6+rand()*1.8,sp:.9+rand()*1.1});
    const im=new T.InstancedMesh(shapes.box,
      new T.MeshStandardMaterial({color:'#cfeef7',transparent:true,opacity:.75,emissive:'#7ec8e8',emissiveIntensity:.35}),
      waves.length);
    im.frustumCulled=false;town.add(im);
    const M=new T.Matrix4(),Q=new T.Quaternion(),P=new T.Vector3(),SC=new T.Vector3();
    pushTown(()=>{waves.forEach((w,j)=>{w.x+=w.sp*.09;if(w.x>94)w.x=-94; // 第19轮 半频+双倍步长，流速不变
      P.set(w.x,.34,w.z);SC.set(w.w,.05,.22);im.setMatrixAt(j,M.compose(P,Q,SC))});
      im.instanceMatrix.needsUpdate=true;},2,0);
  })();
  /* 第22轮 樱花河岸带/银杏大道净空判定：两河两岸（|z+24|<5.6、|z-30|<5.6）
     只留樱花 GLB，东门大道走廊（x 21..94、|z-3|<7.2）只留银杏 GLB；
     程序树/灌木/建筑周边花草落入净空区一律不种（原外围随机树可压河岸与
     大道、北岸灯笼甚至落进农田/凉亭）。农田与台地（含空中花园）同样净空。 */
  const inTreeBelt=(x,z)=>
    lakeQ(x,z)<1.12|| // 第35轮 西湖水面/岸圈不种杂树灌木
    Math.abs(z+24)<5.6||Math.abs(z-30)<5.6||
    (x>20&&x<94&&Math.abs(z-3)<7.2)||
    CITYB.some(b=>b.type==='farm'&&Math.abs(x-b.x)<(b.w||12)/2+1&&Math.abs(z-b.z)<(b.d||9)/2+1)||
    ((window.CITY_DATA&&window.CITY_DATA.terraces)||[]).some(t=>Math.hypot(x-t.x,z-t.z)<t.r+.6);
  const buildingClear=(x,z,margin=1)=>!CITYB.some(b=>
    Math.abs(x-b.x)<(b.w||7)/2+margin&&Math.abs(z-b.z)<(b.d||5.5)/2+margin);
  // 第24轮回归审计：树不压可购买地皮（原混排 2 棵落进 sale:2:3/grid:6，
  // 开发民房后树干穿屋；parcels 缺失时按 plots 四等分+gridPlots 推导）
  const parcelClear=(x,z)=>{const cd=window.CITY_DATA||{};
    const ps=Array.isArray(cd.parcels)&&cd.parcels.length?cd.parcels:
      [...(cd.plots||[]).flatMap(g=>[[-3,-3],[3,-3],[-3,3],[3,3]].map(([dx,dz])=>({x:g.x+dx,z:g.z+dz}))),
       ...(cd.gridPlots||[]).map(g=>Array.isArray(g)?{x:g[0],z:g[1]}:g)];
    return !ps.some(p=>Math.abs(x-p.x)<3.4&&Math.abs(z-p.z)<3.4)};
  beginBatch();
  for(let i=0;i<70;i++){const a=rand()*6.28,r=58+rand()*30;
    const tx=Math.cos(a)*r,tz=Math.sin(a)*r*.78,ts=.85+rand()*.7;
    if(inTreeBelt(tx,tz)||!buildingClear(tx,tz,1.2))continue; // 净空区不种程序树
    tree(town,tx,tz,ts,i%6===0)}
  // 北岸灯笼线 z=-34（避农田/凉亭）；南岸改樱花树间灯笼（原 z=34 与樱花干重合）
  for(let i=0;i<20;i++){const lx=-80+i*8.2;
    if(buildingClear(lx,-34,.7))lantern(town,lx,-34)}
  for(let lx=-81.25;lx<=85;lx+=13){
    if([0,-30,30,-60,60].some(b=>Math.abs(lx-b)<3))continue;
    if(buildingClear(lx,34.2,.7))lantern(town,lx,34.2)}
  endBatch(town,'outer-trees');
  // 建筑 GLB：fancy 大户（上京区，大比例）/ cheap（右京区）/ 园林造景（苏式园林）
  function placeBuilding(key,x,z,targetW,rotY=0){
    const data=window.BUILDINGS3D&&window.BUILDINGS3D[key];if(!data)return;
    const bin=atob(data),bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    new GLTFLoader().setMeshoptDecoder(window.MeshoptDecoder).parse(bytes.buffer,'',gltf=>{
      const m=gltf.scene;
      const bb=new T.Box3().setFromObject(m),size=bb.getSize(new T.Vector3());
      const sc=targetW/Math.max(size.x,size.z);
      m.scale.setScalar(sc);m.rotation.y=rotY;
      m.position.set(x,-bb.min.y*sc,z);
      m.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
      town.add(m);
    },e=>console.warn('building',key,e));
    obstacles.push({zone:'town',x,z,w:targetW*.34,d:targetW*.34});
  }
  // 建筑群落小花小草复用：每栋 GLB 建筑周围花坛+草丛+小花
  beginBatch();
  for(const [bx,bz,bw] of [[-62,-42,24],[-38,-60,21],[20,-36,13],[74,-58,13],[70,46,13],[36,62,12],[20,19,12],[-20,-13,12],[-52,46,9],[-70,46,9],[74,-36,9],[15,54,9],[48,44,9],[-28,46,9]]){
    for(let i=0;i<14;i++){
      const a=rand()*6.28,r=bw*.55+rand()*2.5,x=bx+Math.cos(a)*r,z=bz+Math.sin(a)*r*.8;
      if(inTreeBelt(x,z))continue; // 第22轮 河岸/大道净空：灌木花草不入樱花带与银杏大道
      if(i%3===0)bush(town,x,z,.6+rand()*.5);
      else gem(town,['#f6a8c0','#ffd76a','#e86a8a','#ffffff'][i%4],x,.22,z,.2,.26,.2);
    }
    for(let i=0;i<8;i++){const gx=bx+(rand()-.5)*bw*1.3,gz=bz+bw*.62+rand()*2;
      if(!inTreeBelt(gx,gz))gem(town,'#69b84e',gx,.14,gz,.3,.28,.3)}
  }
  endBatch(town,'building-decor');
  // 红枫 + 黄银杏：城市色调。GLB 树木成排种植 + 枫叶洒街道
  function loadModel(key,cb){
    const data=window.BUILDINGS3D&&window.BUILDINGS3D[key];
    if(!data){const sh=KEY_SHARD[key]; // 分片未到：登记等待，队列按优先级注入后重试（不并行抢跑）
      if(sh&&!shardDone.has(sh))whenShard(sh,()=>loadModel(key,cb));return}
    const bin=atob(data),bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    delete window.BUILDINGS3D[key]; // 字节已拷贝，释放 base64 大字符串
    new GLTFLoader().setMeshoptDecoder(window.MeshoptDecoder).parse(bytes.buffer,'',g=>cb(g.scene),e=>console.warn(key,e));
  }
  /* ===== 第22轮 typed treeSpots：樱花河岸带 + 东门银杏大道 + 混排区 =====
     原 treeSpots 无类型、按 i%3 分枫/银杏/金秋，河岸每 12 一棵三色混排。
     现按 city-data treeBelts（planner 一比一登记）生成 typed spots：
     - 樱花带：双河（z=-24/30）两岸 cz±3.4 全樱花，间距 12→6.5 加密成
       樱花树海（两岸错相半距），桥 x=0,±30,±60 与建筑 1 单位边距留空；
     - 银杏大道：东门横路 z=3 两侧 z=3±4.6、x 24..90 全银杏（栖云轩
       (23,8) 路口为终点），纵路 x=30/60 路口、凉亭(49,-5)、栖云轩本体
       占地与城门石狮留空，走廊内原混排树（33.2,6 / 63.2,6）移除；
     - 其余区域保持红枫/银杏/金秋混排（主街/横路/纵路原排布不变）。
     樱花无独立 GLB（源文件 312MB 未接入）：复用 golden 原始几何 +
     运行时贴图重染粉色树冠（见下方 sakuraTex），实例化/LOD 同树系统。 */
  const TREE_BELTS=(window.CITY_DATA&&window.CITY_DATA.treeBelts)||[
    {type:'cherry',name:'北河樱花带',riverZ:-24,x0:-87.5,x1:87.5,offset:3.4,spacing:6.5},
    {type:'cherry',name:'南河樱花带',riverZ:30,x0:-87.5,x1:87.5,offset:3.4,spacing:6.5},
    {type:'ginkgo',name:'东门银杏大道',z:3,x0:24,x1:90,offset:4.6,spacing:6.5}];
  window.__treeBelts=TREE_BELTS;
  const treeSpots=[]; // {x,z,type,y?} y 仅空中花园樱花（台面高）
  const BRIDGE_X=[0,-30,30,-60,60];
  {const mixSpots=[];
   for(let z=-64;z<=64;z+=8){ if(Math.abs(z+24)<4||Math.abs(z-30)<4||Math.abs(z-3)<7)continue;
     mixSpots.push([-4.6,z],[4.6,z+4]); }
   for(const z of [-42,46])for(let x=-84;x<=84;x+=14){ if(Math.abs(x)<5)continue; mixSpots.push([x,z-3.2]); }
   for(const x of [-60,-30,30,60])for(let z=-64;z<=64;z+=14){
     if(Math.abs(z+24)<4||Math.abs(z-30)<4)continue; mixSpots.push([x+3.2,z]); }
   const noTree=[[-75,-51,14,10],[-45,-51,14,10],[-15,-51,14,10],[-45,-33,6,5],[-34,3,13,11],
     [-11,-13,6,5],[11,-13,6,5],[-11,6,6,5],[11,6,6,5],[-11,19,6,5],[11,19,6,5],[15,54,6,5],[15,38,7,6],[25,38,5,5],[48,44,6,5],[-28,46,6,5],
     [-52,46,6,5],[-70,46,6,5],[-52,62,6,5],[74,-36,6,5],[20,-36,6,5],[74,-58,6,5],[70,46,6,5],[36,62,6,5],[22,11,6,5],[-18,-6,6,5],
     [34,-46,9,7],[60,-46,9,7],[47,-63,9,7],[0,4,10,9],[-66,-60,11,9]];
   const roadClear=(x,z)=> // 树干不压井字路（原混排有 9 棵落在横路面上）
     ![0,-30,30,-60,60].some(rx=>Math.abs(x-rx)<(rx===0?3:2)&&Math.abs(z)<=68)&&
     ![-60,-42,-13,3,19,46,62].some(rz=>Math.abs(z-rz)<(rz===3?2.5:1.9)&&Math.abs(x)<=88);
   const kept=mixSpots.filter(([x,z])=>
     !noTree.some(([bx,bz,hw,hd])=>Math.abs(x-bx)<hw&&Math.abs(z-bz)<hd)&&
     !(x>20&&Math.abs(z-3)<7.2)&& // 银杏大道走廊内混排树移除
     Math.abs(z+24)>=7&&Math.abs(z-30)>=7&& // 河岸其它树移除（樱花带净空）
     roadClear(x,z)&&buildingClear(x,z,.6)&&parcelClear(x,z)&&lakeQ(x,z)>=1.12);
   kept.forEach(([x,z],i)=>treeSpots.push({x,z,type:['maple','ginkgo','golden'][i%3]}));
  }
  for(const belt of TREE_BELTS){
    const spacing=belt.spacing||6.5,offset=belt.offset||3.4;
    if(belt.type==='cherry'){
      for(const side of [-1,1]){
        const z=belt.riverZ+side*offset;
        for(let x=(belt.x0??-87.5)+(side>0?spacing/2:0);x<=(belt.x1??87.5);x+=spacing){
          if(BRIDGE_X.some(b=>Math.abs(x-b)<(b===0?3.2:2.9)))continue; // 桥面/纵路留空
          if(!buildingClear(x,z,1))continue; // 不压建筑（河岸商铺/凉亭边）
          treeSpots.push({x,z,type:'cherry'});
        }
      }
    }else if(belt.type==='ginkgo'){
      for(const side of [-1,1]){
        const z=(belt.z??3)+side*offset;
        for(let x=(belt.x0??24)+(side>0?spacing/2:0);x<=(belt.x1??90);x+=spacing){
          if([0,30,60].some(b=>Math.abs(x-b)<2.6))continue; // 纵路路口留空
          if(!buildingClear(x,z,1))continue; // 栖云轩/凉亭占地留空
          if(Math.hypot(x-91.6,z-(3+side*4.2))<2.2)continue; // 城门石狮
          treeSpots.push({x,z,type:'ginkgo',avenue:true});
        }
      }
    }
  }
  {const sg=((window.CITY_DATA&&window.CITY_DATA.terraces)||[]).find(t=>t.name==='空中花园');
   if(sg)treeSpots.push({x:sg.x-2.5,z:sg.z-2,type:'cherry',y:(sg.h||2.36)+.1});} // 空中花园台面樱花
  /* 第23轮 外围程序树（原 70 次尝试的随机环）换 mesh：tree() 登记的城镇树位
     在此并入 treeSpots（同实例化/LOD/预算系统）；压建筑/井字路/河岸净空的
     树位丢弃（重叠审计=0），其余保留原坐标与高度。禅园程序竹林换 2 棵
     mesh 樱花（zenPlaza 为开放园林占地，树在园内为设计意图）。 */
  {let kept=0,dropped=0;
   const roadClear23=(x,z)=> // 同混排 roadClear 口径（原函数块作用域，此处复刻）
     ![0,-30,30,-60,60].some(rx=>Math.abs(x-rx)<(rx===0?3:2)&&Math.abs(z)<=68)&&
     ![-60,-42,-13,3,19,46,62].some(rz=>Math.abs(z-rz)<(rz===3?2.5:1.9)&&Math.abs(x)<=88);
   for(const q of meshTreeQueue){
     if(q.root!==roots.town)continue;
     if(!buildingClear(q.x,q.z,.8)||!roadClear23(q.x,q.z)||inTreeBelt(q.x,q.z)||!parcelClear(q.x,q.z)){dropped++;continue}
     treeSpots.push({x:q.x,z:q.z,type:q.type,h:q.h,outer:true});kept++}
   procTreeAudit.townKept=kept;procTreeAudit.townDropped=dropped;
   const zb=CITYB.find(b=>b.name==='禅意花园');
   if(zb){treeSpots.push({x:zb.x-6.2,z:zb.z-5.2,type:'cherry',h:5.6,zen:true});
     treeSpots.push({x:zb.x+6.4,z:zb.z+5.4,type:'cherry',h:5.2,zen:true})}
   console.log('proc trees -> mesh spots kept',kept,'dropped',dropped)}
  // 第35轮 西湖东岸樱花/银杏点缀（湖畔落瓣模块复用：地面粉瓣随树池）
  for(const [x,z,type] of [[-73.5,-11,'cherry'],[-72.8,15.8,'cherry'],[-71.5,-16.5,'ginkgo'],[-71.5,22.5,'cherry'],[-73.8,-19.5,'cherry'],[-73.2,24.8,'ginkgo']])
    if(buildingClear(x,z,.6)&&parcelClear(x,z)&&lakeQ(x,z)>=1.12&&!onArchBridge(x,z))
      treeSpots.push({x,z,type,lake:true});
  /* 第47轮 小家鱼塘挪位（14,58→21,58，东移避开南阶轴 x=15/梯脚）：
     原塘边樱花移进院内——东庭院草坪 (22,50.5) 台面高 y=1.0 一棵 mesh
     樱花（落瓣池自动覆盖）；新塘 6×6 范围内树位一律清除（parcelClear
     已按新 city-data 净空，此处再兜底审计）。 */
  {const before=treeSpots.length;
   for(let i=treeSpots.length-1;i>=0;i--)
     if(Math.abs(treeSpots[i].x-21)<3.4&&Math.abs(treeSpots[i].z-58)<3.4)treeSpots.splice(i,1);
   const removedNearPond=before-treeSpots.length;
   treeSpots.push({x:22,z:50.5,type:'cherry',y:1.0,h:4.6,home:true});
   window.__homePondSakura={pond:{x:21,z:58},courtyardSakura:{x:22,z:50.5,y:1.0},
     removedNearPond};}
  treeSpots.forEach((sp,i)=>sp.i=i);
  window.__treeSpots=treeSpots;
  console.log('tree spots',treeSpots.length,
    ['maple','ginkgo','golden','cherry'].map(t=>t+':'+treeSpots.filter(sp=>sp.type===t).length).join(' '));
  /* 树池 + 河岸/大道植被边缘（第22轮）：樱花与大道银杏逐棵土池+石圈+
     草簇+落瓣/落叶点，河岸两线草簇、 大道外缘草簇；全部 beginBatch
     实例化/烘焙合并，本地种子 RNG 不扰全局布局序列。 */
  beginBatch();
  {let sd=20261215;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
   const tuftCols=['#5d9455','#6da35e','#7db06a','#4e7d46'];
   for(const sp of treeSpots){
     if(sp.y||!(sp.type==='cherry'||sp.avenue))continue;
     pillar(town,'#6e5638',sp.x,.05,sp.z,.82,.92,.1,14); // 土池
     ring(town,'#b8ac92',sp.x,.1,sp.z,.95,.07); // 石圈
     for(let k=0;k<4;k++){const a=sr()*6.28;
       gem(town,tuftCols[k%4],sp.x+Math.cos(a)*1.15,.2,sp.z+Math.sin(a)*1.15,.2,.36,.2)}
     const petalCols=sp.type==='cherry'?['#f7cdd6','#f2b8c6','#fbe3e8']:['#f2c84b','#e8b83a','#f7d774'];
     for(let k=0;k<5;k++){const a=sr()*6.28,r=.5+sr()*1.1;
       gem(town,petalCols[k%3],sp.x+Math.cos(a)*r,.07,sp.z+Math.sin(a)*r,.2,.045,.15)}
   }
   for(const cz of [-24,30])for(let x=-88;x<=88;x+=3.25){ // 河岸草簇线（桥头留空）
     if(BRIDGE_X.some(b=>Math.abs(x-b)<2.2))continue;
     for(const side of [-1,1]){
       gem(town,tuftCols[Math.floor(sr()*4)],x+sr()*.8,.2,cz+side*2.15,.22,.4,.22);
       gem(town,tuftCols[Math.floor(sr()*4)],x+1.6+sr()*.8,.18,cz+side*4.75,.2,.34,.2);
     }
   }
   for(let x=24;x<=90;x+=3.25)for(const side of [-1,1]){ // 大道外缘草簇
     const z=3+side*6.15;
     if(!buildingClear(x,z,.4))continue;
     gem(town,tuftCols[Math.floor(sr()*4)],x+sr()*.8,.19,z,.21,.37,.21);
   }
  }
  endBatch(town,'tree-belts');
  /* 落英缤纷（第22轮）：粒子按树种着色与加权出生——主系统 720 片
     55% 樱花粉瓣（河岸）、15% 大道银杏黄叶、30% 混排红/橙/黄；
     另加樱花专属 420 片粉瓣慢飘（河岸+空中花园），落速/摆幅更柔。
     FPS 降级 perf.fx 同口径缩放两系统。 */
  (function fallingLeaves(){
    const pools={cherry:treeSpots.filter(sp=>sp.type==='cherry'),
      avenue:treeSpots.filter(sp=>sp.avenue),all:treeSpots};
    const PAL={cherry:[[1,.72,.82],[1,.85,.9],[.98,.6,.72],[1,.78,.86]],
      ginkgo:[[.95,.78,.25],[.98,.7,.2],[.92,.82,.35]],
      maple:[[.85,.16,.12],[.95,.55,.15],[.8,.22,.14]],
      golden:[[.95,.62,.18],[.98,.72,.28],[.9,.5,.16]]};
    function makeFall(N,pickSpot,size,fallMul,sway){
      const pos=new Float32Array(N*3),col=new Float32Array(N*3),meta=[];
      function respawn(m,init){
        /* 第23轮 粒子本地化：原全城均匀出生，多数花瓣在视野外白算顶点/填充；
           现重生时在候选里挑距相机 42 内的树位（试 6 次取最近），同等粒子数
           近景密度反而更高。init 首帧同样本地化（出生点附近）。 */
        let spot=null,bestD=1e9;
        for(let k=0;k<6;k++){const cand=pickSpot();if(!cand)break;
          const d=Math.hypot(cand.x-camera.position.x,cand.z-camera.position.z);
          if(d<bestD){bestD=d;spot=cand}if(d<42)break}
        spot=spot||{x:0,z:0,type:'cherry'};
        m.x=spot.x+(rand()-.5)*5;m.z=spot.z+(rand()-.5)*5;
        m.y=(spot.y||0)+(init?rand()*7:5.5+rand()*2.5);
        const pal=PAL[spot.type]||PAL.cherry,c=pal[Math.floor(rand()*pal.length)];
        col.set(c,m.idx*3);
      }
      for(let i=0;i<N;i++){const m={idx:i,ph:rand()*6.28,sp:(.5+rand()*.7)*fallMul};
        respawn(m,true);meta.push(m)}
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(pos,3));
      geo.setAttribute('color',new T.BufferAttribute(col,3));
      const lc=document.createElement('canvas');lc.width=64;lc.height=64;
      const lg=lc.getContext('2d');lg.fillStyle='#ffffff';
      lg.beginPath();lg.moveTo(32,2);lg.quadraticCurveTo(46,26,40,44);lg.lineTo(32,62);
      lg.lineTo(24,44);lg.quadraticCurveTo(18,26,32,2);lg.fill();
      const ltex=new T.CanvasTexture(lc);
      const pts=new T.Points(geo,new T.PointsMaterial({size,map:ltex,alphaTest:.35,
        vertexColors:true,transparent:true,opacity:.95,depthWrite:false}));
      pts.frustumCulled=false; // 位置每帧变，初始包围球在原点会误剔除
      town.add(pts);
      pushTown(t=>{
        const active=Math.max(60,Math.floor(N*perf.fx));
        if(geo.drawRange.count!==active)geo.setDrawRange(0,active);
        let colDirty=false;
        for(let i=0;i<active;i++){const m=meta[i];
          m.y-=0.032*m.sp; // 第19轮 半频+双倍步长，落速不变
          if(m.y<.1){respawn(m,false);colDirty=true}
          pos[i*3]=m.x+Math.sin(t*1.6+m.ph)*sway;
          pos[i*3+1]=m.y;
          pos[i*3+2]=m.z+Math.cos(t*1.3+m.ph)*sway*.78;}
        geo.attributes.position.needsUpdate=true;
        if(colDirty)geo.attributes.color.needsUpdate=true;
      },2,1);
    }
    makeFall((window.GAME_CONFIG||{}).fallingLeaves||720,()=>{
      const r=rand();
      if(r<.55&&pools.cherry.length)return pools.cherry[Math.floor(rand()*pools.cherry.length)];
      if(r<.7&&pools.avenue.length)return pools.avenue[Math.floor(rand()*pools.avenue.length)];
      return pools.all[Math.floor(rand()*pools.all.length)];
    },.58,1,.9);
    makeFall(320,()=>pools.cherry[Math.floor(rand()*pools.cherry.length)],.5,.62,1.25); // 第23轮 樱花专属瓣 420→320（本地化后近景密度不降）
  })();
  /* ===== 第12轮 树木远距 LOD（帧率大头：maple 202万面/棵×35、golden 95万×33、ginkgo 31万×35）=====
     近景（相机距区块心 <32）原始几何不变；中远景（32–70）顶点聚类简化几何实例化；
     >70 隐藏（雾 82 起）。聚类：按包围盒 maxDim/42 的空间格合并顶点，位置/法线/UV 取均值。
     UV 安全性已离线核验：树木贴图为近纯色冠层（红/黄）+左下角树干灰绿，UV 只在 0–1/16
     区间（textureTransform×16），同一空间格内 UV 虽跨度大但落在同一色区，均值仍是冠层色/
     树干色，不产生彩虹糊色；仅冠层-树干交界格可能轻微串色，32 单位外不可辨。
     LOD 不投影（阴影相机 ±30 本就覆盖不到中远景，原版却每帧在阴影 pass 重画全部可见树）。
     区块 30→15 单位细化分级粒度；FPS 自适应已降档时近景半径 32→27→22、远隐 70→60。
     三档化（用户：靠近才好看、远处粗糙，要求目光所及都精美且不卡）：近档全几何
     （nearR 26 不变、预算 6.5M 不变）→ 中档 div72/80 高聚类 + 1024 原贴图共享
     （实测枫 82.8k/樱花金秋 57.5k/银杏 44.3k 面/棵，仍比全几何便宜 7–24 倍，
     覆盖视野主体 26–58，面数预算封顶防河岸樱花海爆量，超预算最远者降远档）
     → 远档 div42 + 512 贴图（58–80，雾 82 起，旧版 62 外直接隐藏会切掉画面
     上缘树冠）→ >80 隐藏。阴影代理仍用远档几何、实例化/区块粒度不变。 */
  function clusterLOD(geo,div,uvB=0,repUV=false){
    const posA=geo.attributes.position,norA=geo.attributes.normal,uvA=geo.attributes.uv;
    const idx=geo.index?geo.index.array:null,n=posA.count;
    geo.computeBoundingBox();
    const bb=geo.boundingBox,size=new T.Vector3();bb.getSize(size);
    const cell=Math.max(size.x,size.y,size.z)/div,inv=1/cell;
    const map=new Map(),remap=new Uint32Array(n),sums=[]; // 每簇 [x,y,z,nx,ny,nz,u,v,count]
    for(let i=0;i<n;i++){
      const x=posA.getX(i),y=posA.getY(i),z=posA.getZ(i);
      let cx=((x-bb.min.x)*inv)|0,cy=((y-bb.min.y)*inv)|0,cz=((z-bb.min.z)*inv)|0;
      // 格坐标 8 位打包（旧 6 位上限 63，div>64 时外层格被钳合并、聚类失真；
      // 中档 div72/80 须放宽。div≤42 的建筑/远档分组结果不变）
      if(cx>255)cx=255;if(cy>255)cy=255;if(cz>255)cz=255;
      let key=(cx<<16)|(cy<<8)|cz;
      if(uvB&&uvA){ // UV 分桶：只合并贴图位置相近的顶点，防立面图集均值采样糊色
        const u=Math.min(uvB-1,Math.max(0,(uvA.getX(i)*uvB)|0)),
              v=Math.min(uvB-1,Math.max(0,(uvA.getY(i)*uvB)|0));
        key=key*uvB*uvB+u*uvB+v}
      let ci=map.get(key);
      if(ci===undefined){ci=map.size;map.set(key,ci);sums.push(0,0,0,0,0,0,0,0,0)}
      remap[i]=ci;const o=ci*9;
      sums[o]+=x;sums[o+1]+=y;sums[o+2]+=z;
      if(norA){sums[o+3]+=norA.getX(i);sums[o+4]+=norA.getY(i);sums[o+5]+=norA.getZ(i)}
      if(uvA){sums[o+6]+=uvA.getX(i);sums[o+7]+=uvA.getY(i)}
      sums[o+8]++;
    }
    /* 第29轮 树木 LOD 代表 UV/法线（repUV）：叶簇顶点 UV 在 1/16 图块内
       随机相位，均值≈图块中心同一 texel——中远档整冠同色平涂=用户说的
       「树经常模糊很丑」主因（贴图本身 1024/aniso 并非瓶颈）。改取距簇
       质心最近的真实顶点 UV+法线，簇间 texel/光照各异，远看保留叶簇
       斑驳锐度；位置仍取质心保轮廓。建筑 LOD 不启用（立面均值防串色）。 */
    const vc0=map.size;let repIdx=null;
    if(repUV){repIdx=new Int32Array(vc0).fill(-1);const best=new Float32Array(vc0).fill(1e18);
      for(let i=0;i<n;i++){const ci=remap[i],o=ci*9,invN=1/sums[o+8];
        const dx=posA.getX(i)-sums[o]*invN,dy=posA.getY(i)-sums[o+1]*invN,dz=posA.getZ(i)-sums[o+2]*invN;
        const d=dx*dx+dy*dy+dz*dz;
        if(d<best[ci]){best[ci]=d;repIdx[ci]=i}}}
    const vc=map.size,outPos=new Float32Array(vc*3),outNor=new Float32Array(vc*3),outUv=new Float32Array(vc*2);
    for(let c=0;c<vc;c++){const o=c*9,invN=1/sums[o+8];
      outPos[c*3]=sums[o]*invN;outPos[c*3+1]=sums[o+1]*invN;outPos[c*3+2]=sums[o+2]*invN;
      let nx=sums[o+3],ny=sums[o+4],nz=sums[o+5];const nl=Math.hypot(nx,ny,nz)||1;
      outNor[c*3]=nx/nl;outNor[c*3+1]=ny/nl;outNor[c*3+2]=nz/nl;
      outUv[c*2]=sums[o+6]*invN;outUv[c*2+1]=sums[o+7]*invN;
      if(repIdx&&repIdx[c]>=0){const ri=repIdx[c];
        if(uvA){outUv[c*2]=uvA.getX(ri);outUv[c*2+1]=uvA.getY(ri)}
        if(norA){let nx=norA.getX(ri),ny=norA.getY(ri),nz=norA.getZ(ri);
          const nl=Math.hypot(nx,ny,nz)||1;
          outNor[c*3]=nx/nl;outNor[c*3+1]=ny/nl;outNor[c*3+2]=nz/nl}}
    }
    const outIdx=[],seen=new Set(),triCount=idx?idx.length/3:n/3;
    for(let t=0;t<triCount;t++){
      const a=remap[idx?idx[t*3]:t*3],b=remap[idx?idx[t*3+1]:t*3+1],c=remap[idx?idx[t*3+2]:t*3+2];
      if(a===b||b===c||a===c)continue;
      const s0=Math.min(a,b,c),s2=Math.max(a,b,c),s1=a+b+c-s0-s2;
      const dk=(s0*vc+s1)*vc+s2; // vc 为乘数（旧写死 65536，中档顶点 >65536 时去重键碰撞）
      if(seen.has(dk))continue;seen.add(dk);
      outIdx.push(a,b,c);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(outPos,3));
    g.setAttribute('normal',new T.BufferAttribute(outNor,3));
    if(uvA)g.setAttribute('uv',new T.BufferAttribute(outUv,2));
    g.setIndex(outIdx);
    return {geo:g,tris:outIdx.length/3,verts:vc};
  }
  const treeChunks=[];window.__treeChunks=treeChunks;
  const treeLodStats={};window.__treeLodStats=treeLodStats; // 三档审计：逐种 div/面数/构建耗时
  // 三档显隐统一入口：中档几何未建成前中档区块暂显远档（无空洞），远档未建成暂隐
  function applyTreeTier(c){
    // 第49轮 中/远档几何未建成时暂显近档全几何，杜绝 trailer 入城/鸟瞰树木空洞
    const noLodYet=!c.midReady&&!c.lodReady;
    c.nearGrp.visible=c.tier==='near'||(noLodYet&&c.tier!=='hide');
    c.midGrp.visible=c.tier==='mid'&&c.midReady;
    c.lodGrp.visible=c.lodReady&&(c.tier==='far'||(c.tier==='mid'&&!c.midReady));
  }
  /* 第22轮 樱花贴图重染：樱花源 GLB 312MB 未接入，复用 golden 原始几何，
     树冠色在贴图里（材质 color 乘法染粉只会得到暗橙），故运行时把
     golden base 贴图逐像素重染：高饱和冠层像素（金黄）按明度映射为
     粉樱色阶（保留原明暗/斑驳），低饱和树干像素保留并微暖压暗；
     alpha 不动。贴图 clone 后换新 Source（同 downTexCopy 口径），
     UV transform（repeat/offset）随 clone 保留。失败时回退材质染粉。 */
  function sakuraTex(src){
    try{
      const im=src&&src.image;
      if(!im||!im.width)return null;
      const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;
      const g=cv.getContext('2d');g.drawImage(im,0,0);
      const img=g.getImageData(0,0,cv.width,cv.height),d=img.data;
      for(let i=0;i<d.length;i+=4){
        const r=d[i],gg=d[i+1],b=d[i+2];
        const mx=Math.max(r,gg,b),mn=Math.min(r,gg,b),sat=mx?(mx-mn)/mx:0;
        let t=(sat-.16)/.22;t=t<0?0:t>1?1:t;t=t*t*(3-2*t); // 冠层/树干平滑过渡
        const lum=.299*r+.587*gg+.114*b;
        // 粉樱色阶：亮部近白粉、暗部深粉，保留原冠层明度层次
        const pr=Math.min(255,lum*1.18+52),pg=lum*.62+34,pb=lum*.82+58;
        d[i]=r*(1-t)+pr*t;
        d[i+1]=gg*(1-t)*.94+pg*t;
        d[i+2]=b*(1-t)*.92+pb*t;
      }
      g.putImageData(img,0,0);
      const tex=src.clone();
      if(T.Source)tex.source=new T.Source(cv);else tex.image=cv;
      tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=Math.min(16,maxAniso);
      tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;
      tex.needsUpdate=true;
      return tex;
    }catch(e){console.warn('sakuraTex fallback',e);return null}
  }
  /* typed 树种加载（第22轮）：几何只 loadModel 一次（loadModel 会删
     base64 串，同 key 二次调用拿不到数据），golden 几何同时供 golden
     原色与 cherry 粉冠两种材质变体，LOD 聚类几何两变体共享一份。 */
  [['maple',0,[{type:'maple'}]],['ginkgo',1,[{type:'ginkgo'}]],
   ['golden',2,[{type:'golden'},{type:'cherry',sakura:true}]]].forEach(([key,mod,types])=>{
    loadModel(key,proto=>{
      const bb=new T.Box3().setFromObject(proto),size=bb.getSize(new T.Vector3());
      proto.updateMatrixWorld(true);
      const parts=[];proto.traverse(o=>{if(o.isMesh)parts.push(o)});
      gradeProtoTextures(proto); // 第16轮：副贴图分级 + 主贴图 aniso 8（近档 1024 原图不降）
      // 第14轮 色温最终校准（树木）：逐种 clone 材质——暖白微染压过饱和红/黄冠层、
      // envMapIntensity .4 减少蓝天反射冷却、emissiveMap .08 抬暗部；整种淡入防 pop
      for(const part of parts){
        part.material=part.material.clone();
        const mt=part.material;
        if(mt.isMeshStandardMaterial){mt.envMapIntensity=.4;
          if(mt.color&&mt.color.r>.95&&mt.color.g>.95&&mt.color.b>.95)mt.color.set('#f7ead9');
          if(mt.emissive&&mt.map){mt.emissive.set(0xffffff);mt.emissiveMap=mt.map;mt.emissiveIntensity=.04}} // 第29轮 .08→.04 减平涂保叶簇明暗
      }
      const typeRecs=types.map(t=>{
        let mats;
        if(t.sakura){
          mats=parts.map(part=>{
            const m=part.material.clone(),st=m.map?sakuraTex(m.map):null;
            if(st){m.map=st;m.emissiveMap=st;m.emissive.set(0xffffff);
              m.emissiveIntensity=.08;m.color.set('#fff5f7')} // 粉冠微辉光，落英氛围
            else{m.color.set('#f7a8c0');m.emissive.set('#e86a9a');m.emissiveIntensity=.35}
            m.envMapIntensity=.35;
            return m;
          });
        }else mats=parts.map(part=>part.material);
        let spots=treeSpots.filter(sp=>sp.type===t.type);
        if(t.type==='golden')spots=spots.filter(sp=>Math.hypot(sp.x-15,sp.z-38)>16);
        return {type:t.type,mats,spots,chunkRecs:[]};
      });
      registerFade(typeRecs.flatMap(r=>r.mats),.9);
      const fullTris=parts.reduce((a,pt)=>a+(pt.geometry.index?pt.geometry.index.count/3:pt.geometry.attributes.position.count/3),0);
      const M=new T.Matrix4(),Q=new T.Quaternion(),E=new T.Euler(),P=new T.Vector3(),SC=new T.Vector3();
      const spotMatrix=o=>{
        const targetH=o.h||(o.type==='cherry'?4.9+((o.i*37)%10)/7:5.2+((o.i*37)%10)/6);
        const sc=targetH/size.y;
        E.set(0,(o.i*2.39)%6.28,0);Q.setFromEuler(E);
        P.set(o.x,(o.y||0)-bb.min.y*sc,o.z);SC.setScalar(sc);
        return M.compose(P,Q,SC).clone();
      };
      for(const tr of typeRecs){
        /* 第23轮 区块粒度按面数分级（原统一 15）：樱花/金秋 95 万面/棵、枫
           202 万面/棵，15 格区块整块进出近档（樱花最大区块 3.82M 面、枫
           4.04M 面，且区块心 <14 时整块豁免预算——河边模拟豁免面达 7.11M，
           是河边卡顿主因）。现樱花/金秋 7.5 格、枫 8 格、银杏（31 万/棵）
           12 格：预算分配与视锥剔除都更细，最近树仍全几何、远树更早降 LOD。
           代价 LOD 区块 drawcall 略增（每区块 1 drawcall、面数小）。 */
        const cell=tr.type==='maple'?8:tr.type==='ginkgo'?12:7.5;
        const chunks=new Map();
        for(const o of tr.spots){const ck=Math.floor(o.x/cell)+','+Math.floor(o.z/cell);
          if(!chunks.has(ck))chunks.set(ck,[]);chunks.get(ck).push(o)}
        for(const list of chunks.values()){
          const nearGrp=new T.Group(),midGrp=new T.Group(),lodGrp=new T.Group();
          midGrp.visible=false;lodGrp.visible=false;
          const cx=list.reduce((a,o)=>a+o.x,0)/list.length,cz=list.reduce((a,o)=>a+o.z,0)/list.length;
          const mats=list.map(spotMatrix);
          /* 第30轮 近档树逐棵视锥剔除：原区块 InstancedMesh 整块进出
             视锥（樱花区块 2-4 棵、整块 1.9-3.8M 面，镜头朝向河岸时
             侧后方近树整块白画）。近档改逐棵 Mesh（共享几何/材质，
             每棵独立包围球剔除；近档可见树约 10-20 棵，drawcall
             与区块版同量级，面数按实际入镜计）。中/远档与阴影代理
             保持区块实例化。近景全几何/1024 原图不变。 */
          parts.forEach((part,pi)=>{
            mats.forEach(m=>{
              const im=new T.Mesh(part.geometry,tr.mats[pi]);
              im.castShadow=true;im.userData.cat='treeNear';
              new T.Matrix4().multiplyMatrices(m,part.matrixWorld)
                .decompose(im.position,im.quaternion,im.scale);
              nearGrp.add(im);
            });
          });
          // 第14轮 初始 tier 按相机距立即分级（原全 near 等首个 15 帧 tick，远树全几何
          // 先画数帧——无头审计 97 区块全 near、场景可见 1.13 亿面投阴影即此因）
          const d0=Math.hypot(camera.position.x-cx,camera.position.z-cz);
          const tier0=d0<24?'near':d0<64?'mid':d0<88?'far':'hide'; // 第29轮 30fps 预算中远档外扩 // 第15/23轮初始近档收紧+三档化，首个 tick 按预算分配
          nearGrp.visible=tier0==='near';
          town.add(nearGrp);town.add(midGrp);town.add(lodGrp);
          // midTris/farTris 先按实测比例估算供预算分配，几何建成后换真实值
          const midRatio=key==='maple'?.041:key==='ginkgo'?.141:.060;
          const rec={nearGrp,midGrp,lodGrp,cx,cz,tier:tier0,lodReady:false,midReady:false,list,
            type:tr.type,proxy:false,fullTris:fullTris*list.length,
            midTris:fullTris*midRatio*list.length,farTris:fullTris*.02*list.length}; // 预算分配用
          treeChunks.push(rec);tr.chunkRecs.push(rec);
        }
        console.log('trees instanced',tr.type,tr.spots.length,'parts',parts.length,
          'chunks',tr.chunkRecs.length,'fullTris/tree',Math.round(fullTris));
      }
      /* LOD 几何延迟构建两阶段错峰（避免三棵树×两档聚类同帧卡顿）：
         阶段1 远档 div42+512 贴图（阴影代理/野外树同旧口径，先建成保底）；
         阶段2 中档 div72（枫）/80（樱花金秋/银杏）+1024 原贴图共享（不复制、
         零新增贴图内存；材质 clone 只换透明度，map/emissiveMap 与近档同源）。
         建成前中档区块暂显远档、远档未建成暂隐，近景不受影响。 */
      const midDiv=key==='maple'?72:80;
      const buildTier=(div,isMid)=>{
        const t0=performance.now();let tierTris=0,tierVerts=0;
        parts.forEach((part,pi)=>{
          const lod=clusterLOD(part.geometry,div,0,true); // repUV 代表 texel（见 clusterLOD）
          lod.geo.scale(1.025,1.01,1.025); // 质心聚类冠幅内缩补偿
          tierTris+=lod.tris;tierVerts+=lod.verts;
          for(const tr of typeRecs){
            const lodMat=tr.mats[pi].clone();lodMat.transparent=false;lodMat.opacity=1;
            if(!isMid&&lodMat.map){const hiMap=lodMat.map;lodMat.map=downTexCopy(hiMap,768); // 第29轮 远档贴图 512→768+aniso16（64-88 雾前仍可见，30fps 预算内）
              lodMat.map.anisotropy=Math.min(16,maxAniso);
              if(lodMat.emissiveMap===hiMap)lodMat.emissiveMap=lodMat.map;texTierStats.treeLo++}
            /* 第23轮 野外/洞天/竞技场程序树换 mesh：排队树位以远档几何
               （樱花/金秋 15.3k、枫 26.9k、银杏 12.5k 面/棵）实例化放入
               对应 root，随 realm 显隐；不进城镇预算（异 realm 不渲染）。
               野外无区块分级、整 root 一次绘制，故不升中档防整片爆量。 */
            if(!isMid){const byRoot=new Map();
             for(const q of meshTreeQueue){
               if(q.root===roots.town||q.type!==tr.type)continue;
               if(!byRoot.has(q.root))byRoot.set(q.root,[]);
               byRoot.get(q.root).push(q)}
             for(const [root,list] of byRoot){
               const im=new T.InstancedMesh(lod.geo,lodMat,list.length);
               im.castShadow=true;im.receiveShadow=false;im.userData.cat='treeLod';
               list.forEach((q,j)=>{
                 const sc=(q.h||5.2)/size.y;
                 const mm=new T.Matrix4().compose(
                   new T.Vector3(q.x,-bb.min.y*sc,q.z),
                   new T.Quaternion().setFromEuler(new T.Euler(0,(j*2.39)%6.28,0)),
                   new T.Vector3(sc,sc,sc)).multiply(part.matrixWorld);
                 im.setMatrixAt(j,mm)});
               im.instanceMatrix.needsUpdate=true;
               im.instanceMatrix.setUsage(T.StaticDrawUsage);
               if(im.computeBoundingSphere)im.computeBoundingSphere();
               root.add(im);
               procTreeAudit.wildPlaced=(procTreeAudit.wildPlaced||0)+list.length;
               console.log('wild mesh trees',tr.type,list.length)}}
            for(const rec of tr.chunkRecs){
              const list=rec.list;
              const im=new T.InstancedMesh(lod.geo,lodMat,list.length);
              im.castShadow=false;im.receiveShadow=false;
              im.userData.cat=isMid?'treeMid':'treeLod';
              // 第14轮 阴影代理：近景全几何关投影，改由同矩阵远档几何代理投阴影
              // （maple 阴影 pass 202万→2.7万面/棵，轮廓在 1024 阴影图+柔边下不可辨）
              const proxy=isMid?null:new T.InstancedMesh(lod.geo,shadowProxyMat,list.length);
              if(proxy){proxy.castShadow=true;proxy.receiveShadow=false;proxy.userData.cat='shadowProxy'}
              list.forEach((o,j)=>{
                const mm=spotMatrix(o).multiply(part.matrixWorld);
                im.setMatrixAt(j,mm);if(proxy)proxy.setMatrixAt(j,mm);
              });
              for(const x of (proxy?[im,proxy]:[im])){
                x.instanceMatrix.needsUpdate=true;x.instanceMatrix.setUsage(T.StaticDrawUsage);
                if(x.computeBoundingSphere)x.computeBoundingSphere();
                if(!x.boundingSphere||!isFinite(x.boundingSphere.radius))x.frustumCulled=false;
              }
              (isMid?rec.midGrp:rec.lodGrp).add(im);
              if(proxy){rec.nearGrp.add(proxy);rec.proxy=true}
              if(isMid)rec.midTris=tierTris*list.length;else rec.farTris=tierTris*list.length;
            }
          }
        });
        for(const tr of typeRecs)for(const rec of tr.chunkRecs){
          if(isMid)rec.midReady=true;
          else{rec.lodReady=true;
            rec.nearGrp.traverse(o=>{if(o.isMesh&&o.userData.cat==='treeNear')o.castShadow=false})}
          applyTreeTier(rec)}
        const st=treeLodStats[key]=treeLodStats[key]||{fullTris:Math.round(fullTris)};
        st[isMid?'mid':'far']={div,tris:tierTris,verts:tierVerts,
          buildMs:Math.round(performance.now()-t0)};
        console.log('tree',isMid?'MID':'LOD','ready',key,'div',div,'tris/tree',tierTris,
          'vs full',Math.round(fullTris),'buildMs',st[isMid?'mid':'far'].buildMs);
      };
      setTimeout(()=>buildTier(42,false),80+mod*300);
      setTimeout(()=>buildTier(midDiv,true),780+mod*300);
    });
  });
  let treeTick=0;
  const treeFrustum=new T.Frustum(),treeProjView=new T.Matrix4(),treeSphere=new T.Sphere(new T.Vector3(),8);
  /* 第15轮 近档树主 pass 面数优化（近景画质不降）：
     基线审计：近档 16 区块/18 棵场景面数 2082万，但视锥内仅 329万（其余被
     InstancedMesh 包围球剔除）——真正的主 pass 成本随朝向/位置波动，静态半径
     32 在树木密集朝向可同时入镜多棵枫树（202万/棵）。现改为：
     1) 近半径动态：FPS 健康 32、FPS<50 收 28、pixelRatio 已降 27、fx 降级 22；
     2) 数量/面数上限：候选区块按距相机排序（已近档 -4 迟滞优先防抖），
        视锥内全额计入 perf.treeBudget（9M，降档 7M/5M）、视锥外按 25% 预留
        （转身 15 帧内不爆），超预算的最远候选降 LOD（32 单位外本就是 LOD 档）；
     3) 相机 14 单位内最近树永不降级（近景全几何铁律）。 */
  pushTown(()=>{ if(++treeTick%15)return; // 每15帧查一次分级
    /* 三档半径（健康/帧率<50/pr已降/fx降级）：近 26/24/22/18（第23轮不变）、
       中 58/52/46/38、远隐 80/74/68/58（雾 82 起；旧远隐 62 切画面上缘树冠）。
       屏幕占比：树高≈5.5、FOV40，中档外缘 58 处树高≈13% 屏高、div72/80
       聚类格≈0.07–0.08 世界单位≈1.5px@1080p，轮廓与近档基本同级；
       远档 80 处≈9% 屏高，div42 格≈3px，雾前最后一档。 */
    /* 第29轮 半径只随已降档状态收紧，不再看 fps<50——稳定 30fps 时
       fps<50 恒真，旧口径把近/中/远档永久压在 24/52/74（树远处糊的
       一环）。健康档 28/64/88，pr 已降 24/54/76，fx 已降 20/44/64。 */
    const nearR=perf.fx<1?20:(perf.pr<perf.prMax?24:28);
    const midR=perf.fx<1?44:(perf.pr<perf.prMax?54:64);
    const farR=trailer?190:vista?112:(perf.fx<1?64:(perf.pr<perf.prMax?76:88)); // 第49轮 trailer 全程强制树木可见（入城银杏/鸟瞰全镇），远档几何便宜
    perf.nearR=nearR;perf.midR=midR;perf.farR=farR;
    camera.updateMatrixWorld();
    treeProjView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    treeFrustum.setFromProjectionMatrix(treeProjView);
    const cand=[],midCand=[];
    for(const c of treeChunks){
      const d=Math.hypot(camera.position.x-c.cx,camera.position.z-c.cz);
      c._d=d;
      treeSphere.center.set(c.cx,3,c.cz);
      c._inF=treeFrustum.intersectsSphere(treeSphere);
      if(d<nearR+4)cand.push(c);
      else if(d<midR+4)midCand.push(c);
    }
    cand.sort((a,b)=>(a._d-(a.tier==='near'?4:0))-(b._d-(b.tier==='near'?4:0)));
    let spent=0,nearTris=0,nearCount=0;
    const nearSet=new Set();
    for(const c of cand){
      const cost=c.fullTris*(c._inF?1:.25);
      if(c._d<10||spent+cost<=perf.treeBudget){ // 第23轮 豁免半径 14→10：14 内整块豁免曾达 6.68M 面超预算；10 内最近树仍全几何，10-26 按距优先分配预算
        nearSet.add(c);spent+=cost;nearCount++;
        if(c._inF)nearTris+=c.fullTris;
      }else midCand.push(c); // 近档预算外溢出区块转入中档候选（旧版直接远档 div42）
    }
    perf.treeNearTris=Math.round(nearTris);perf.treeNearChunks=nearCount;
    /* 中档预算分配：候选按距排序（已中档 -4 迟滞优先），视锥内全额、
       视锥外 25% 预留（同近档口径），预算 treeBudget×0.26（健康 1.7M，
       随近档降档同步收紧）；超预算的最远候选降远档 div42（不隐藏）。
       河岸樱花海中档需求最坏可达数 M 面，封顶后总树面数增量有界。 */
    midCand.sort((a,b)=>(a._d-(a.tier==='mid'?4:0))-(b._d-(b.tier==='mid'?4:0)));
    const midBudget=perf.treeBudget*.34; // 第29轮 中档预算 .26→.34（30fps 预算，视野主体精美优先）
    let midSpent=0,midTris=0,midCount=0;
    const midSet=new Set();
    for(const c of midCand){
      const cost=c.midTris*(c._inF?1:.25);
      if(midSpent+cost<=midBudget){
        midSet.add(c);midSpent+=cost;midCount++;
        if(c._inF)midTris+=c.midTris;
      }
    }
    perf.treeMidTris=Math.round(midTris);perf.treeMidChunks=midCount;
    let farTris=0;
    for(const c of treeChunks){
      const d=c._d;
      let tier;
      if(nearSet.has(c)&&(d<nearR||(c.tier==='near'&&d<nearR+4)))tier='near';
      else if(midSet.has(c)&&(d<midR||(c.tier==='mid'&&d<midR+4)))tier='mid';
      else if(d<farR||((c.tier==='far'||c.tier==='mid')&&d<farR+4))tier='far';
      else tier='hide';
      if(trailer){ // 第49轮 trailer 强制渲染：入城银杏大道近/中档、鸟瞰全镇至少远档，绝不 hide
        if(trailer.seg<=1&&c.type==='ginkgo'&&c.cx>=16&&Math.abs(c.cz-3)<16)
          tier=d<36?'near':'mid';
        else if(trailer.seg===3)tier=d<48?'mid':'far';
        else if(tier==='hide')tier='far';
      }
      if(tier==='far'&&c._inF)farTris+=c.farTris;
      if(tier!==c.tier){c.tier=tier;applyTreeTier(c)}
      else if((tier==='mid'&&c.midReady&&!c.midGrp.visible)||
              (tier==='far'&&c.lodReady&&!c.lodGrp.visible))applyTreeTier(c);
    }
    perf.treeFarTris=Math.round(farTris);
  });
  // 地面落叶：细长菱形小叶洒街道（替代怪异的枫叶马赛克模型）
  (function groundLeaves(){
    const shape=new T.Shape();
    shape.moveTo(0,.42);shape.quadraticCurveTo(.16,.1,.1,-.2);shape.lineTo(0,-.46);
    shape.lineTo(-.1,-.2);shape.quadraticCurveTo(-.16,.1,0,.42);
    const geo=new T.ShapeGeometry(shape);
    const cols=['#d9382a','#e86a2a','#f2a83b','#c94f2a','#f2c84b'];
    const mats=cols.map(c=>new T.MeshStandardMaterial({color:c,side:T.DoubleSide,roughness:.9}));
    // 实例化：原 ~420 个独立 Mesh = ~420 draw call，现按 5 色各 1 个 InstancedMesh，视觉不变；
    // rand 调用顺序/次数与原版完全一致（种子随机，城镇布局不漂移）
    const byCol=cols.map(()=>[]);
    for(let i=0;i<((window.GAME_CONFIG||{}).groundLeaves||420);i++){
      const vert=rand()<.5;
      const x=vert?[0,-30,30,-60,60][Math.floor(rand()*5)]+(rand()-.5)*3.4:rand()*172-86;
      const z=vert?rand()*132-66:[-42,-13,3,19,46,62][Math.floor(rand()*6)]+(rand()-.5)*2.8;
      if(Math.abs(z+24)<2||Math.abs(z-30)<2)continue;
      const rot=rand()*6.28,sc=.8+rand()*.9,y=.045+rand()*.02;
      byCol[i%5].push([x,y,z,rot,sc]);
    }
    const M=new T.Matrix4(),Q=new T.Quaternion(),E=new T.Euler(),P=new T.Vector3(),SC=new T.Vector3();
    byCol.forEach((list,ci)=>{
      if(!list.length)return;
      const im=new T.InstancedMesh(geo,mats[ci],list.length);
      im.frustumCulled=false; // 散布全城，包围球必在屏内，跳过剔除判断
      list.forEach(([x,y,z,rot,sc],j)=>{
        E.set(-Math.PI/2,0,rot);Q.setFromEuler(E);P.set(x,y,z);SC.setScalar(sc);
        im.setMatrixAt(j,M.compose(P,Q,SC));
      });
      im.instanceMatrix.needsUpdate=true;town.add(im);
    });
  })();
  // 四区规划：上京区苏式花园 / 下京区银杏小叶枫 / 门区农田 / 区名牌
  function zoneSign(x,z,name){
    box(town,'#7a4a3a',x,1.6,z,.22,3.2,.22);
    const c=document.createElement('canvas');c.width=384;c.height=128;const g=c.getContext('2d');
    g.fillStyle='#3f5552';g.fillRect(0,0,384,128);g.strokeStyle='#e8c87a';g.lineWidth=5;g.strokeRect(8,8,368,112);
    g.fillStyle='#f2d492';g.font='700 62px "PingFang SC","Microsoft YaHei",serif';g.textAlign='center';g.textBaseline='middle';g.fillText(name,192,68);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    const m=new T.Mesh(new T.PlaneGeometry(4.6,1.55),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));
    m.position.set(x,3.4,z);town.add(m);
  }
  /* ===== 第22轮 程序材质：石砌/土壤/草皮（农田·台地·空中花园共用）=====
     原台地是纯色 pillar 圆台、农田是纯色盒+单球作物，近看发假。现统一
     canvas 纹理：石块（分层错缝+倒角高光+斑点+苔痕）、土壤（颗粒+犁沟）、
     草皮（草叶笔画+三叶草点）。材质共用、件走 beginBatch 实例化合并
     （带贴图材质按 map 分组，box 件整区一格），不增 drawcall 大头。 */
  const stoneBlockTex=canvasTex(256,128,(g,w,h)=>{
    let sd=41;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    g.fillStyle='#6e6252';g.fillRect(0,0,w,h); // 灰缝
    for(let row=0;row<2;row++)for(let col=-1;col<3;col++){
      const bw=w/2,bh=h/2,x=col*bw+(row%2)*bw/2,y=row*bh;
      const l=58+sr()*14;
      g.fillStyle='hsl('+(36+sr()*10)+','+(14+sr()*10)+'%,'+l+'%)';
      g.beginPath();g.roundRect(x+3,y+3,bw-6,bh-6,7);g.fill();
      g.strokeStyle='rgba(255,246,224,.55)';g.lineWidth=3;
      g.beginPath();g.moveTo(x+8,y+6);g.lineTo(x+bw-8,y+6);g.stroke();
      g.strokeStyle='rgba(70,58,42,.6)';
      g.beginPath();g.moveTo(x+8,y+bh-6);g.lineTo(x+bw-8,y+bh-6);g.stroke();
      for(let i=0;i<46;i++){g.fillStyle=sr()<.5?'rgba(90,76,56,.35)':'rgba(246,236,212,.35)';
        g.beginPath();g.ellipse(x+8+sr()*(bw-16),y+8+sr()*(bh-16),1.5+sr()*3.5,1+sr()*2.2,sr()*3,0,7);g.fill()}
      if(sr()<.55)for(let i=0;i<7;i++){g.fillStyle='rgba(96,122,82,.5)'; // 苔痕贴底边
        g.beginPath();g.ellipse(x+10+sr()*(bw-20),y+bh-8-sr()*7,3+sr()*5,2+sr()*3,sr()*3,0,7);g.fill()}
    }
  });
  stoneBlockTex.wrapS=stoneBlockTex.wrapT=T.RepeatWrapping;
  const soilTex=canvasTex(256,256,(g,w,h)=>{
    let sd=97;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    g.fillStyle='#6b4e34';g.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=32){ // 犁沟明暗带
      g.fillStyle='rgba(52,38,24,.55)';g.fillRect(0,y+20,w,9);
      g.fillStyle='rgba(214,182,138,.30)';g.fillRect(0,y+4,w,6);
    }
    for(let i=0;i<2600;i++){g.fillStyle=['#7d5c3e','#59402a','#8f6f4a','#4c3620'][i%4]+'aa';
      g.beginPath();g.ellipse(sr()*w,sr()*h,1.4+sr()*3.4,1+sr()*2.4,sr()*3,0,7);g.fill()}
    for(let i=0;i<130;i++){g.fillStyle='rgba(190,170,140,.5)'; // 小石子
      g.beginPath();g.ellipse(sr()*w,sr()*h,1.6+sr()*2.4,1.2+sr()*1.8,sr()*3,0,7);g.fill()}
  });
  soilTex.wrapS=soilTex.wrapT=T.RepeatWrapping;soilTex.repeat.set(3,2.2);
  const grassTex=canvasTex(256,256,(g,w,h)=>{
    let sd=61;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    g.fillStyle='#6d8a52';g.fillRect(0,0,w,h);
    for(let i=0;i<90;i++){g.fillStyle=['#5f7f4a','#7a945e','#65804c'][i%3]+'55';
      g.beginPath();g.ellipse(sr()*w,sr()*h,14+sr()*34,9+sr()*20,sr()*3,0,7);g.fill()}
    for(let i=0;i<5200;i++){g.strokeStyle=['#4c6838','#8aa86e','#5f7f4a','#a8c484'][i%4]+'99';
      g.lineWidth=1.7;const x=sr()*w,y=sr()*h;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+(sr()-.5)*5,y-3.5-sr()*5);g.stroke()}
    for(let i=0;i<180;i++){const x=sr()*w,y=sr()*h;g.fillStyle='rgba(126,168,110,.8)'; // 三叶草
      for(let k=0;k<3;k++){g.beginPath();g.arc(x+Math.cos(k*2.1)*2.6,y+Math.sin(k*2.1)*2.6,2.3,0,7);g.fill()}}
    for(let i=0;i<70;i++){g.fillStyle=['#e3b3c4','#e8d89a','#f2ead8'][i%3]+'cc';
      g.beginPath();g.arc(sr()*w,sr()*h,1.9,0,7);g.fill()}
  });
  grassTex.wrapS=grassTex.wrapT=T.RepeatWrapping;grassTex.repeat.set(3,3);
  const stoneMats=['#d8cdb6','#c9bca0','#e2d8c2'].map(c=>
    new T.MeshStandardMaterial({map:stoneBlockTex,color:c,roughness:.95}));
  const stoneDarkMat=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#9a8c74',roughness:.97});
  const pavingMat=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#efe4c8',roughness:.92,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const soilMat=new T.MeshStandardMaterial({map:soilTex,roughness:1});
  const grassMat=new T.MeshStandardMaterial({map:grassTex,roughness:.96});
  const farmWaterMat=new T.MeshStandardMaterial({color:'#4a96b0',roughness:.14,metalness:.45,
    envMap:window.__skyEnv,envMapIntensity:1.0,emissive:'#1d5f78',emissiveIntensity:.14});
  const angDiff=(a,b)=>{let d=Math.abs(a-b)%(Math.PI*2);return d>Math.PI?Math.PI*2-d:d};
  /* 石砌挡墙环：逐段石块盒沿圆周排布（真实分块+错缝相位+微抖），
     gapA/gapHalf 为台阶开口（南侧 a=π/2，z 正向；gapA 可为多向数组，
     广场四向石阶四处开口同口径）。 */
  const inGap=(a,gapA,gapHalf)=>gapA!==null&&gapA!==undefined&&
    (Array.isArray(gapA)?gapA:[gapA]).some(g=>angDiff(a,g)<gapHalf);
  function stoneRing(x,z,r,y0,h,segLen=1.7,gapA=null,gapHalf=0,phase=0,seed=7){
    let sd=seed;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    const n=Math.max(10,Math.round(2*Math.PI*r/segLen));
    for(let k=0;k<n;k++){
      const a=phase+k/n*Math.PI*2;
      if(inGap(a,gapA,gapHalf))continue;
      const rr=r+(sr()-.5)*.05;
      const seg=box(town,'#cfc4ae',x+Math.cos(a)*rr,y0+h/2,z+Math.sin(a)*rr,
        (2*Math.PI*r/n)*.97,h,.55);
      seg.rotation.y=-a-Math.PI/2+(sr()-.5)*.02;
      seg.material=stoneMats[k%3];
    }
  }
  function copingRing(x,z,r,y,gapA=null,gapHalf=0){ // 压顶石：略宽出墙面
    const n=Math.max(10,Math.round(2*Math.PI*r/1.7));
    for(let k=0;k<n;k++){
      const a=k/n*Math.PI*2;
      if(inGap(a,gapA,gapHalf))continue;
      const seg=box(town,'#e8dcc0',x+Math.cos(a)*r,y+.075,z+Math.sin(a)*r,
        (2*Math.PI*r/n)*.96,.15,.8);
      seg.rotation.y=-a-Math.PI/2;seg.material=pavingMat;
    }
  }
  function railingRing(x,z,r,yBase,gapA,gapHalf){ // 石柱+双道木扶手，台阶口留空
    const n=Math.max(12,Math.round(2*Math.PI*r/1.65)),posts=[];
    for(let k=0;k<n;k++){
      const a=k/n*Math.PI*2;
      if(inGap(a,gapA,gapHalf))continue;
      const px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;
      pillar(town,'#d8cbb2',px,yBase+.42,pz,.085,.115,.84,8);
      gem(town,'#e8dcc0',px,yBase+.9,pz,.11,.11,.11);
      posts.push([a,px,pz]);
    }
    for(let k=0;k<posts.length;k++){
      const [a1,x1,z1]=posts[k],[a2,x2,z2]=posts[(k+1)%posts.length];
      if(angDiff(a1,a2)>Math.PI*2/n*1.8)continue; // 不跨台阶口
      for(const ry of [.8,.45]){
        const len=Math.hypot(x2-x1,z2-z1);
        const rail=box(town,ry>.6?'#7a5636':'#8a6a4a',(x1+x2)/2,yBase+ry,(z1+z2)/2,len,.07,.07);
        rail.rotation.y=-Math.atan2(z2-z1,x2-x1);
      }
    }
  }
  function flowerEdge(x,z,r,y,n,seed=13,gapA=null,gapHalf=0){ // 植被边缘：花/草簇交替
    let sd=seed;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    for(let i=0;i<n;i++){
      const a=i/n*Math.PI*2+sr()*.12;
      if(inGap(a,gapA,gapHalf))continue;
      const px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;
      if(!buildingClear(px,pz,.2))continue; // 花草不压建筑占地
      if(i%2===0)gem(town,['#f28ab0','#ffd76a','#ffffff','#e86a8a'][i%4],px,y+.16,pz,.2,.28,.2);
      else gem(town,['#5d9455','#6da35e','#7db06a'][i%3],px,y+.15,pz,.22,.36,.22);
    }
  }
  beginBatch();
  zoneSign(-16,-29,'上京区');zoneSign(-16,35,'下京区');zoneSign(16,-29,'门 区');zoneSign(16,35,'新右区');
  // 苏式花园（上京区 -66,-60）
  pillar(town,'#7abcb7',-66,.1,-60,4.6,5,.14,20);ring(town,'#c9b896',-66,.16,-60,4.9,.2);
  for(const [px,pz] of [[-69,-63],[-63,-63],[-69,-57],[-63,-57]])box(town,'#8a4a42',px,1.5,pz,.24,3,.24);
  const pav=box(town,'#4e8a72',-66,3.5,-60,7.5,.35,7.5);pav.rotation.y=.0;
  const pav2=box(town,'#3e7a62',-66,4.15,-60,5,.3,5);
  gem(town,'#e8c87a',-66,4.7,-60,.35,.5,.35);
  for(let i=0;i<7;i++){const a=i*.9;gem(town,'#9aa39a',-66+Math.cos(a)*6.5,.7,-60+Math.sin(a)*5.5,1.1,1.5+((i*37)%10)/6,1)}
  // 第23轮 苏式花园 5 棵程序树清除：坐标 (-74..-58,-52.5) 实际压在沈府四合院
  // 占地内，不换 mesh（重叠审计=0）；tree() 调用保留 rand 序列、登记后不放置
  for(let i=0;i<5;i++){tree(town,-74+i*4,-52.5,.9,i%2===0);meshTreeQueue.pop();procTreeAudit.townQueued--}
  obstacles.push({zone:'town',x:-66,z:-60,w:4.6,d:4.6});
  // 第23轮 colorTree 程序树函数删除（原已无调用）
  // 门区农田（第22轮润色：石砌田埂/土壤纹理/作物簇/灌溉渠/木栅栏/
  // 稻草人/草垛/石板路；占地与碰撞不变，全部批处理合并）
  function farm(x,z,W=12,D=9,idx=0){ // 实际占地 = planner 色块 w×d
    let sd=300+idx*77;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    const base=box(town,'#b8ac92',x,.15,z,W+.55,.3,D+.55);base.material=stoneDarkMat; // 石砌田埂基座
    const soil=box(town,'#6b4e34',x,.36,z,W-.15,.16,D-.15);soil.material=soilMat; // 土壤面
    // 灌溉渠：内圈水带 + 竹筒引水
    for(const side of [-1,1]){
      box(town,'#4a96b0',x,.45,z+side*(D/2-.42),W-1,.05,.34).material=farmWaterMat;
      box(town,'#4a96b0',x+side*(W/2-.42),.45,z,.34,.05,D-1).material=farmWaterMat;
    }
    pillar(town,'#8aa86e',x-W/2+.4,.75,z-D/2+.4,.09,.11,1.1,8);
    const pipe=pillar(town,'#8aa86e',x-W/2+1.05,1.22,z-D/2+.4,.08,.08,1.3,8);
    pipe.rotation.z=Math.PI/2;
    // 作物行：垄 + 作物簇（三块田轮作稻/菜/花）
    const crop=['rice','greens','flowers'][idx%3];
    const rows=Math.max(2,Math.round(D/1.76)),cols=Math.max(2,Math.round(W/1.5));
    for(let r=0;r<rows;r++){const rz=z-D/2+(r+.5)*(D/rows);
      const ridge=box(town,'#7a5c3e',x,.5,rz,W-1.5,.2,.95);ridge.material=soilMat;
      for(let c=0;c<cols;c++){
        const cx=x-W/2+(c+.5)*(W/cols)+(sr()-.5)*.24,cz=rz+(sr()-.5)*.3;
        if(crop==='rice'){ // 稻穗：高秆+金穗
          for(let k=0;k<3;k++)gem(town,k%2?'#a8b85e':'#c2c46e',
            cx+(sr()-.5)*.4,.88,cz+(sr()-.5)*.4,.15,.6,.15);
          gem(town,'#f2c84b',cx,1.22,cz,.17,.26,.17);
        }else if(crop==='greens'){ // 菜畦：叶簇
          for(let k=0;k<3;k++)gem(town,['#5d9455','#74a866','#8ab877'][k],
            cx+(sr()-.5)*.42,.66,cz+(sr()-.5)*.42,.3,.3,.3);
        }else{ // 花田：绿丛+花头
          gem(town,'#5d9455',cx,.62,cz,.36,.34,.36);
          for(let k=0;k<3;k++)gem(town,['#f28ab0','#ffd76a','#e86a8a','#ffffff'][(r+c+k)%4],
            cx+(sr()-.5)*.44,.86,cz+(sr()-.5)*.44,.13,.15,.13);
        }
      }
    }
    // 木栅栏：立柱+双横杆，南侧留门洞
    const fence=(x1,z1,x2,z2)=>{
      const len=Math.hypot(x2-x1,z2-z1),n=Math.max(2,Math.round(len/1.7));
      for(let i=0;i<=n;i++){
        const u=i/n,px=x1+(x2-x1)*u,pz=z1+(z2-z1)*u;
        if(Math.abs(pz-(z+D/2))<.1&&Math.abs(px-x)<1.15)continue; // 南门洞
        box(town,i%2?'#a4713e':'#8a5f3c',px,.72,pz,.14,1.05,.14);
        if(i<n){
          const mx=x1+(x2-x1)*(u+.5/n),mz=z1+(z2-z1)*(u+.5/n);
          if(Math.abs(mz-(z+D/2))<.1&&Math.abs(mx-x)<1.15)continue;
          for(const ry of [.98,.58]){
            const rail=box(town,'#b98a52',mx,ry,mz,len/n,.09,.06);
            rail.rotation.y=-Math.atan2(z2-z1,x2-x1);
          }
        }
      }
    };
    fence(x-W/2,z-D/2,x+W/2,z-D/2);fence(x-W/2,z+D/2,x+W/2,z+D/2);
    fence(x-W/2,z-D/2,x-W/2,z+D/2);fence(x+W/2,z-D/2,x+W/2,z+D/2);
    // 稻草人（田角）
    const sx=x+W/2-1.5,sz=z-D/2+1.5;
    box(town,'#7a5636',sx,1.05,sz,.13,2.1,.13);
    box(town,'#7a5636',sx,1.62,sz,1.5,.11,.11);
    box(town,'#c96a4a',sx,1.28,sz,.62,.78,.34); // 衣衫
    gem(town,'#e8c87a',sx,2.02,sz,.3,.34,.3); // 草帽头
    pillar(town,'#d8a84c',sx,2.3,sz,.06,.5,.3,10); // 斗笠
    // 草垛 + 木桶/板条箱（南门边）
    for(const [hx,hz] of [[x-W/2+1.3,z+D/2-1.2],[x-W/2+2.6,z+D/2-1.05]]){
      const bale=pillar(town,'#d8b45e',hx,.48,hz,.48,.48,.85,12);
      bale.rotation.z=Math.PI/2;
      box(town,'#a8843f',hx,.48,hz,.9,.1,1.0);
    }
    pillar(town,'#9a6c42',x+2.1,.5,z+D/2+.75,.4,.48,1,10);
    box(town,'#b08954',x+3.1,.42,z+D/2+.8,.95,.84,.95);
    // 门前石板路 + 田边花草
    for(let j=0;j<3;j++)pillar(town,'#d8cbb2',x,.07,z+D/2+.75+j*.85,.55,.62,.12,9);
    for(let i=0;i<16;i++){
      const side=i%2?1:-1,px=x+side*(W/2+.75),pz=z-D/2+sr()*D;
      gem(town,i%3?['#5d9455','#6da35e'][i%2]:'#f28ab0',px,.2,pz,.22,.36,.22);
    }
    // 栅栏碰撞：四周成墙、南侧留门洞（原整块实心，门洞是假的）
    obstacles.push({zone:'town',x,z:z-D/2,w:W/2,d:.3});
    obstacles.push({zone:'town',x:x-W/2,z,w:.3,d:D/2});
    obstacles.push({zone:'town',x:x+W/2,z,w:.3,d:D/2});
    obstacles.push({zone:'town',x:x-(W/4+.6),z:z+D/2,w:W/4-.6,d:.3});
    obstacles.push({zone:'town',x:x+(W/4+.6),z:z+D/2,w:W/4-.6,d:.3});
  }
  const farmData=(window.CITY_DATA&&window.CITY_DATA.buildings||[]).filter(b=>b.type==='farm');
  if(farmData.length)farmData.forEach((b,i)=>farm(b.x,b.z,b.w||12,b.d||9,i));
  else{farm(34,-46,12,9,0);farm(60,-46,12,9,1);farm(47,-63,12,9,2)}
  // 东门 -> 野外；河边钓鱼点
  box(town,'#8a6a4a',52,2.6,0,.5,5.2,.5);box(town,'#8a6a4a',52,2.6,6,.5,5.2,.5);
  box(town,'#6e4f36',52,5.1,3,.6,.7,7.4);
  endBatch(town,'zones-farms');
  mark('town','door:wild','出东门 · 野外',88,3,3.6);
  /* 第31轮 钓点：两条河每间隔两块绿地（24 单位）一个，两岸交替，
     city-data.fishingSpots 登记、planner 同步绘制。木栈道+鱼篓+钓点牌。 */
  const FISHING_SPOTS=((window.CITY_DATA&&window.CITY_DATA.fishingSpots)||
    [-24,30].flatMap(riverZ=>[-72,-48,-24,24,48,72].map((x,i)=>{
      const bank=i%2===0?1:-1;
      return{x,z:riverZ+bank*2.2,riverZ,bank,name:riverZ<0?'北河钓点':'南河钓点'}})));
  window.__fishingSpots=FISHING_SPOTS;
  beginBatch();
  for(const f of FISHING_SPOTS){
    for(let j=0;j<4;j++)box(town,j%2?'#a8843f':'#b98a52',f.x,.2,f.riverZ+f.bank*(1.9-j*.62),1.9,.14,.58);
    for(const px of [-0.8,0.8])pillar(town,'#6e4f36',f.x+px,.32,f.riverZ+f.bank*.45,.09,.11,.85,7);
    pillar(town,'#8a6238',f.x+1.35,.3,f.z,.34,.28,.6,10); // 鱼篓
    pillar(town,'#6e4f36',f.x-1.35,.75,f.z,.07,.09,1.5,7); // 钓点牌柱
    box(town,'#3f7a8a',f.x-1.35,1.62,f.z,1.15,.5,.09);
    gem(town,'#f2cd72',f.x-1.35,1.62,f.z+f.bank*.07,.16,.16,.08);
    mark('town','fish',f.name+' · 钓鱼',f.x,f.z,1.7);
  }
  endBatch(town,'fishing-spots');
  // 野外地图：林地、岩石、池塘、强盗与野兽
  // 第16轮 wild drawcall：原野外静态件（岩石/石板径/花草/池塘）不在批处理内，
  // 约 150 个独立 Mesh；现整段 beginBatch（树/灌木仍走 foliage 合并跳过），
  // 按几何+颜色+56 格烘焙。新增路缘石/池岸芦苇/草丛细节用本地种子 RNG，
  // 不扰动全局 rand 序列（城镇布局不漂移），同批合并零额外 drawcall 量级。
  beginBatch();
  for(let i=0;i<46;i++){const x=rand()*88-44,z=rand()*64-32;if(Math.hypot(x+40,z)<7||x<-33.5)continue;tree(wild,x,z,.9+rand()*.8,i%8===0)} // x<-33.5 城门/护城河/桥区不种树
  for(let i=0;i<26;i++){const rx=rand()*88-44,rz=rand()*64-32,rw=.8+rand(),rh=.7+rand()*.8;if(rx<-33.5)continue;gem(wild,'#9aa39a',rx,.5,rz,rw,rh,.8)}
  const wildPond=pillar(wild,'#3fb6cf',14,.08,16,5,5.4,.12,22);
  wildPond.material=new T.MeshStandardMaterial({color:'#4aabbe',roughness:.14,metalness:.5,envMap:window.__skyEnv,envMapIntensity:1.05,emissive:'#1d5f78',emissiveIntensity:.13});
  ring(wild,'#c9b896',14,.14,16,5.3,.18);
  // 野外小径石板 + 花草密度（RO 野外层次）
  for(let i=0;i<22;i++){const px=-27+i*3.4,pz=Math.sin(i*.7)*2.2; // 小径自桥东大道续接（原 -42 起石板压护城河/门洞）
    pillar(wild,i%2?'#e2d8bc':'#d2c6a4',px,.05,pz,1.15,1.3,.1,9)}
  for(let i=0;i<130;i++){const x=rand()*90-45,z=rand()*66-33;
    if(Math.hypot(x-14,z-16)<6.5||x<-33.5)continue;
    if(i%4===0)bush(wild,x,z,.5+rand()*.5);else gem(wild,['#f6a8c0','#ffd76a','#ffffff','#a5dc7e'][i%4],x,.16,z,.17,.22,.17)}
  {let sd=31;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
   for(let i=0;i<70;i++){const px=-42+sr()*84,pz=Math.sin((px+42)/3.4*.7)*2.2+(sr()<.5?-1:1)*(1.3+sr()*.7);
     gem(wild,i%2?'#9aa39a':'#8a9484',px,.12,pz,.22+sr()*.2,.16+sr()*.14,.22)}
   for(let i=0;i<36;i++){const a=sr()*6.28,rx=14+Math.cos(a)*(5.5+sr()*.7),rz=16+Math.sin(a)*(5.9+sr()*.7);
     pillar(wild,['#5f7a56','#7d9a6a','#4e6a4a'][i%3],rx,.42,rz,.03,.05,.85,5)}
   for(let i=0;i<48;i++){const x=sr()*88-44,z=sr()*64-32;if(Math.hypot(x-14,z-16)<6.5)continue;
     gem(wild,['#5f7f4a','#6d8a52','#7a945e'][i%3],x,.14,z,.42,.26,.42)}}
  endBatch(wild,'wild-static',999);
  mark('wild','fish','野外池塘钓鱼',14,10.5,1.6);
  mark('wild','door:town','回云津镇 · 东城门',-40.5,0,3.6);
  beginBatch();
  const wildInn=house(wild,-30,20,5.4,4.4,'#c96a4a','野外客栈');wildInn.scale.setScalar(1.0);
  endBatch(wild,'wild-inn',999);
  // 客栈静态件已烘焙进 wild root，退出 procHouses 防城镇 GLB hideProc 误隐组
  // （组隐了烘焙件不隐、灌木 foliage 却隐，会不一致；客栈本就不被替换）
  {const ph=window.__procHouses||[];const ix=ph.indexOf(wildInn);if(ix>=0)ph.splice(ix,1)}
  obstacles.push({zone:'wild',x:-30,z:20,w:2.8,d:2.3});
  mark('wild','door:wildinn','野外客栈 · 休息恢复（30 灵钱）',-30,24.6,3.4);
  const wildActors=[];
  [['bandit',-8,-14],['bandit',16,-6],['bandit',4,20]].forEach(([t,x,z],i)=>{
    const a=person(wild,'villain');a.position.set(x,0,z);a.rotation.y=rand()*6;
    const pet=creature(wild,i%2?'stone':'tiger');pet.position.set(x+1.8,0,z+1);
    wildActors.push({a,pet,x,z,ph:rand()*6,id:'wildbandit'+i,coolUntil:0});mark('wild','wildbandit'+i,'强盗 · 迎战',x,z,3.1);
  });
  [['tiger',-18,12],['sprout',22,8],['stone',-2,-24]].forEach(([t,x,z],i)=>{
    const a=creature(wild,t);a.position.set(x,0,z);wildActors.push({a,pet:null,x,z,ph:rand()*6,id:'wildbeast'+i,coolUntil:0});
    mark('wild','wildbeast'+i,['野外山君','野外草精','野外石灵'][i]+' · 挑战',x,z,2.4);
  });
  pad(home,0,4); // 第41轮 旧归途阵只作装饰，后院门标记唯一在 (0,12)
  for(const [x,z] of [[-3,-6],[3,-6],[-7,2],[9,2],[-2,8],[3,1]])lantern(town,x,z);
  prop(town,'crate',7,14);prop(town,'crate2',-7,-17);
  mark('town','job','镇务悬赏',6.5,-6,3);const clerk=person(town,'npcLotus');clerk.position.set(6.5,0,-6);clerk.rotation.y=.4;clerk.userData.name=randomNpcName('f')+' · 镇务执事';clerk.userData.idleClip='idle2';npcs.push(clerk); // 第23轮 随机姓名+职业
  const enemyTypes=['sprout','stone','tiger'];
  const townSprites=[];[[18,-16],[40,10],[-40,14]].forEach(([x,z],i)=>{const o=creature(town,enemyTypes[i]);townSprites.push(o);o.position.set(x,0,z);o.rotation.y=-.3+i*.3;mark('town','foe'+i,['草精 · Lv.1','石灵 · Lv.5','山君 · Lv.9'][i],x,z,2.2)});
  // 功能建筑：植物店 / 鱼苗店（主街东侧格子）
  for(const [nm,dx,dz,roof,door] of [['植物店',-18,-6,'#5da06e','door:plantshop'],['鱼苗店',22,38,'#4e8ab8','door:fishshop']]){const [x,z]=cityPos(nm,dx,dz); // 第37轮B 植物店与归朴堂(house9)换位置
    const h=house(town,x,z,5.4,4.4,roof,nm);h.scale.setScalar(1.0);
    const cb=CITYB.find(b=>b.name===nm);
    obstacles.push({zone:'town',x,z,w:2.8,d:2.3});mark('town',door,'进入 '+nm,x,z+((cb&&cb.d)||5.5)/2+1.65,3.4);
    if(nm==='植物店'){ // 第37轮B 沈记门面：大招牌+暖灯笼+花盆列+粮种袋，路过就想进去（挂 town，GLB 替换不丢；固定件不耗 rand）
      const sg=group(town,x,0,z);
      box(sg,'#3f5a3a',0,3.78,2.62,3.9,.92,.14);
      {const pm=finishes.plaquePlane('沈记 · 粮食花草',3.6,.8);pm.position.set(0,3.78,2.72);sg.add(pm)}
      box(sg,'#8a5f3c',-2.05,2.2,2.62,.16,4.4,.16);box(sg,'#8a5f3c',2.05,2.2,2.62,.16,4.4,.16);
      for(const sx of[-1.55,1.55]){gem(sg,'#e86a4a',sx,3.05,2.85,.34,.44,.34);box(sg,'#f2c84b',sx,2.6,2.85,.08,.22,.08)} // 暖红灯笼
      for(const sx of[-2.3,-1.45,1.45,2.3]){box(sg,'#a85f3c',sx,.32,3.05,.62,.64,.62); // 门前花盆列
        gem(sg,'#5da85e',sx,.82,3.05,.3,.36,.3);
        for(let j=0;j<4;j++)gem(sg,['#f28ab0','#ffd76a','#e86a5a','#ffffff'][j],sx-.18+(j%2)*.36,.98,3.05+((j/2)|0)*.2-.1,.1,.1,.1)}
      for(const sx of[-.95,.95]){pillar(sg,'#d8c49a',sx,.42,3.0,.34,.4,.84,10);box(sg,'#b89a68',sx,.88,3.0,.5,.12,.5)} // 粮种麻袋
      {const pm=finishes.plaquePlane('好好吃饭',1.15,.5);pm.position.set(2.62,1.9,2.9);pm.rotation.y=.5;sg.add(pm)} // 门边小木牌
      box(sg,'#8a5f3c',2.62,.85,2.9,.1,1.7,.1);
      window.__plantShopSign={x,z,text:'沈记 · 粮食花草'};
    }
  }
  /* ===== 统一地皮（land parcel）=====
     一块地皮 = 6×6 单位 = 1/4 块绿地（12×12）。在售地皮（浅绿）与
     网格地皮（浅蓝）是同一种 parcel，仅 visual 不同、购买/开发机制完全一致：
     先买地皮，再开发民房/小别墅/农田/鱼塘；四块相邻地皮（2×2=整块绿地）
     全部买下且未开发时可合并建四合院。city-data.parcels 为登记表，
     缺失时按 plots（整块绿地拆四等分）+ gridPlots 推导，planner 同步登记。 */
  const PARCEL_SIZE=6;
  const PARCEL_DEFS=(()=>{
    const cd=window.CITY_DATA||{};
    if(Array.isArray(cd.parcels)&&cd.parcels.length)
      return cd.parcels.map(p=>({id:p.id,kind:p.kind,x:p.x,z:p.z,size:p.size||PARCEL_SIZE,green:p.green,q:p.q}));
    const out=[];
    (cd.plots||[]).forEach((g,i)=>{
      [[-3,-3],[3,-3],[-3,3],[3,3]].forEach(([dx,dz],q)=>
        out.push({id:'sale:'+i+':'+q,kind:'sale',x:g.x+dx,z:g.z+dz,size:PARCEL_SIZE,green:i,q}));
    });
    (cd.gridPlots||[]).forEach((g,i)=>{
      const [x,z]=Array.isArray(g)?g:[g.x,g.z];
      out.push({id:'grid:'+i,kind:'grid',x,z,size:PARCEL_SIZE});
    });
    return out;
  })();
  /* 第37轮 整片小家不设可购地皮：city-data/planner 已移除 grid:9，
     此处再做防御过滤——旧 planner 草稿导出/旧数据里小家范围
     (homePlot r15) 内的地皮一律不登记，只保留门前小田 grid:8(8,58，小家台面下方)。 */
  const HOME_PLOT=(window.CITY_DATA&&window.CITY_DATA.homePlot)||{x:19,z:38,r:17};
  const inHomePlot=(x,z)=>Math.hypot(x-HOME_PLOT.x,z-HOME_PLOT.z)<=(HOME_PLOT.r||15);
  for(let i=PARCEL_DEFS.length-1;i>=0;i--){
    const p=PARCEL_DEFS[i];
    if(p.id==='grid:0'||p.id==='grid:1'||((p.x===-75||p.x===75)&&p.z===-5)){PARCEL_DEFS.splice(i,1);continue} // 第48轮 西湖边/银杏大道边地皮已删，旧数据防御
    if(p.id!=='grid:8'&&p.id!=='grid:10'&&inHomePlot(p.x,p.z)){PARCEL_DEFS.splice(i,1);continue}
    /* 第40轮 地皮与建筑重叠全部删除（旧草稿防御）：6×6 地皮矩形与
       任一建筑 footprint 相交即不登记（沈府/凉亭/禅意花园/鱼苗店等）。 */
    if(p.id!=='grid:8'&&p.id!=='grid:10'&&((window.CITY_DATA||{}).buildings||[]).some(b=>
      Math.abs(p.x-b.x)<(p.size+(b.w||7))/2&&Math.abs(p.z-b.z)<(p.size+(b.d||5.5))/2))
      PARCEL_DEFS.splice(i,1);
  }
  window.__parcelOverlapAudit=()=>PARCEL_DEFS.filter(p=>p.id!=='grid:8'&&p.id!=='grid:10'&&
    ((window.CITY_DATA||{}).buildings||[]).some(b=>
      Math.abs(p.x-b.x)<(p.size+(b.w||7))/2&&Math.abs(p.z-b.z)<(p.size+(b.d||5.5))/2))
    .map(p=>p.id);
  window.__parcels=PARCEL_DEFS;
  const parcelViews=new Map(),devViews=new Map();
  function parcelPad(def){
    const g=group(town,def.x,terraceGroundAt(def.x,def.z),def.z),S=def.size;
    const col=def.kind==='sale'?'#8cdc8c':'#7ec8e8';
    const pad=box(g,col,0,.07,0,S-.25,.12,S-.25);
    pad.material=new T.MeshStandardMaterial({color:col,transparent:true,opacity:.30,
      emissive:def.kind==='sale'?'#3a9a4a':'#3a9ad8',emissiveIntensity:.45,depthWrite:false});
    for(const [ex,ez,w,d] of [[0,-S/2,S,.14],[0,S/2,S,.14],[-S/2,0,.14,S],[S/2,0,.14,S]])
      box(g,def.kind==='sale'?'#5da85e':'#4a9ac8',ex,.1,ez,w,.16,d);
    parcelViews.set(def.id,{def,g,pad});
    mark('town','parcel:'+def.id,def.id==='grid:8'?'门前小田 · 已种粮食':def.id==='grid:10'?'门前鱼塘 · 放苗养鱼':(def.kind==='sale'?'在售地皮':'网格地皮')+' · 1/4绿地',def.x,def.z,2.6);
    return g;
  }
  for(const def of PARCEL_DEFS)if(def.kind==='grid')parcelPad(def); // sale 四等分 pad 在地皮段随绿地一起建
  function setParcelState(id,state){ // sale | owned | developed
    const v=parcelViews.get(id);if(!v)return;
    v.pad.visible=state!=='developed';
    if(state==='owned'){v.pad.material.color.set('#f2c84b');v.pad.material.emissive.set('#c98a2e');v.pad.material.opacity=.38}
    else{const col=v.def.kind==='sale'?'#8cdc8c':'#7ec8e8';
      v.pad.material.color.set(col);v.pad.material.emissive.set(v.def.kind==='sale'?'#3a9a4a':'#3a9ad8');v.pad.material.opacity=.30}
  }
  function addMark(id,name,x,z,y){
    mark('town',id,name,x,z,y);
    try{const m=landmarks[landmarks.length-1],el=document.createElement('span');
      el.textContent=name;document.getElementById('labels').append(el);labels.push({m,el});}catch(e){}
  }
  /* 开发物：dev={id,type:'house1'|'house2'|'siheyuan'|'farm'|'pond',x,z,
     parcelIds,cells,fishT0,animate,green}。重复调用只刷新农田作物/鱼塘鱼群，
     不重复建模（原 buildGrid 四合院分支删 builtGrids 标记，syncFarm 每次叠一栋）。 */
  function setDevelopment(dev){
    let v=devViews.get(dev.id);
    if(!v){
      const g=group(town,dev.x,terraceGroundAt(dev.x,dev.z),dev.z);
      v={dev,g,cropGroup:null,fishGroup:null,scaffold:null,buildT:0};
      devViews.set(dev.id,v);
      if(dev.type==='house1'||dev.type==='house2'||dev.type==='siheyuan'){
        const tier=dev.type==='house1'?1:dev.type==='house2'?2:3;
        const built=buildTierHouse(g,tier);
        if(tier===2)built.scale.setScalar(.82); // 小别墅原宽 7 > 地皮 6，缩进地皮内
        v.built=built;
        obstacles.push({zone:'town',x:dev.x,z:dev.z,
          w:tier===3?4.4:2.7,d:tier===3?3.9:2.4,dev:dev.id});
        addMark(tier===3?'door:mansion':'door:house0',
          '进入 '+(tier===3?'我的四合院':tier===2?'我的小别墅':'我的民房'),
          dev.x,dev.z+(tier===3?5.2:3.9),3.4);
        if(dev.animate){
          v.buildT=clock;v.scaffold=scaffold(g,tier===3?9:6,tier===3?8.4:5.4,tier===2?6.2:4.6);
          built.scale.y=.04;
        }
      }else if(dev.type==='farm'){
        box(g,'#7a5a3c',0,.14,0,5.8,.28,5.8);
        for(let i=0;i<3;i++)for(let j=0;j<3;j++)
          box(g,'#8a6a44',(i-1)*1.95,.3,(j-1)*1.95,1.8,.1,1.8);
        v.cropGroup=group(g,0,0,0);
      }else if(dev.type==='pond'){
        // 第41轮 精美功能鱼塘：石砌岸圈+清澈水面+荷叶莲花+芦苇+石灯笼+踏石
        pillar(g,'#8a7d68',0,.12,0,2.95,3.1,.24,24);
        const water=pillar(g,'#3fb6cf',0,.26,0,2.62,2.62,.3,24);
        water.material=new T.MeshStandardMaterial({color:'#35a8c8',transparent:true,opacity:.82,roughness:.15,metalness:.1,emissive:'#0e4a5e',emissiveIntensity:.35});
        ring(g,'#c9b896',0,.44,0,2.78,.26);
        for(let k=0;k<14;k++){const a=k/14*Math.PI*2;
          gem(g,k%2?'#9a8d76':'#b8ac92',Math.cos(a)*2.86,.34,Math.sin(a)*2.86,.42,.34,.42)}
        for(const [lx,lz,lr] of [[-1.4,-.9,.62],[1.2,-1.3,.5],[-.4,1.5,.55],[1.6,.8,.42]]){
          const leaf=pillar(g,'#4e9a5e',lx,.44,lz,lr,lr,.05,14);leaf.scale.z=.82;
          gem(g,'#f2a8c0',lx+.18,.58,lz-.1,.16,.2,.16)}
        for(let k=0;k<7;k++){const a=2.4+k*.16;
          pillar(g,'#6fa843',Math.cos(a)*2.45,.75,Math.sin(a)*2.45,.035,.05,1.1,6);
          gem(g,'#c9a35c',Math.cos(a)*2.45,1.36,Math.sin(a)*2.45,.09,.22,.09)}
        pillar(g,'#9aa39a',2.55,.42,2.35,.2,.28,.84,8);
        gem(g,'#ffd76a',2.55,.98,2.35,.22,.28,.22);
        box(g,'#7d7263',2.55,1.22,2.35,.6,.13,.6);
        for(const [sx,sz] of [[-2.2,1.9],[-1.3,2.35],[.2,2.6]])
          pillar(g,'#b8ac92',sx,.1,sz,.55,.65,.2,10);
        obstacles.push({zone:'town',x:dev.x,z:dev.z,w:2.4,d:2.4,dev:dev.id});
        v.fishGroup=group(g,0,0,0);
      }
    }
    v.dev=dev;
    if(dev.type==='farm'&&v.cropGroup){
      const cg=v.cropGroup;
      while(cg.children.length)cg.remove(cg.children[0]);
      (dev.cells||[]).forEach((c,ci)=>{
        if(!c.crop)return;
        const cx=(ci%3-1)*1.95,cz=(Math.floor(ci/3)-1)*1.95;
        const cfgH=(window.GAME_CONFIG&&window.GAME_CONFIG.growth)||{};
        const hours=c.crop==='rice'?(cfgH.riceHours||3):(cfgH.flowerHours||5);
        const pct=Math.min(1,(Date.now()-c.t0)/(hours*3600e3)),ready=pct>=1;
        const col=ready?(c.crop==='rice'?'#f2c84b':{peony:'#f28ab0',chrys:'#ffd76a',lotus:'#f6a8c0'}[c.crop]||'#f28ab0')
          :pct>.55?'#8fce62':'#6db85a'; // 成长阶段：幼苗矮绿→抽穗→成熟金黄/开花
        const hh=.22+pct*.68;
        for(let k=0;k<5;k++)gem(cg,col,cx+(rand()-.5)*1.2,.3+hh/2,cz+(rand()-.5)*1.2,.24+pct*.12,hh,.24+pct*.12);
      });
    }
    if(dev.type==='pond'&&v.fishGroup){
      const fg=v.fishGroup;
      while(fg.children.length)fg.remove(fg.children[0]);
      const ready=dev.fishT0&&Date.now()-dev.fishT0>=5*3600e3;
      const nFish=dev.fishT0?(ready?7:3):2; // 空塘亦有两尾锦鲤点缀，放苗后鱼群渐多
      for(let k=0;k<nFish;k++){
        const f=gem(fg,['#f28a3b','#ffffff','#e86a8a','#f2c84b'][k%4],0,.42,0,.52,.2,.24);
        f.userData.koi={r:.8+(k%3)*.55,sp:.35+(k%4)*.11,ph:k*2.4}}
    }
    return v;
  }
  function syncDevelopments(list){for(const dev of list||[]){
    // 第37轮 旧存档里小家范围内开发物（原 grid:9 扩田/鱼塘等）不再渲染，
    // 庭院保持完整；门前小田 grid:8 开发物保留
    if(dev&&!(dev.parcelIds||[]).includes('grid:8')&&!(dev.parcelIds||[]).includes('grid:10')&&inHomePlot(dev.x,dev.z))continue;
    setDevelopment(dev)}}
  /* 旧接口兼容（旧存档/外部调用）：grid 开发物映射到统一 development */
  pushTown(t=>{for(const v of devViews.values()){
    if(!v.fishGroup)continue;
    for(const f of v.fishGroup.children){const k=f.userData.koi;if(!k)continue;
      const a=t*k.sp+k.ph;f.position.set(Math.cos(a)*k.r,.42+Math.sin(t*2+k.ph)*.03,Math.sin(a)*k.r);
      f.rotation.y=-a}}});
  function buildGrid(p){
    const type={house:'house1',goodHouse:'house2',siheyuan:'siheyuan',farm:'farm',pond:'pond'}[p.type]||p.type;
    setDevelopment({id:'legacy-grid:'+p.id,type,x:p.x,z:p.z,parcelIds:['grid:'+p.id],cells:p.cells,fishT0:p.fishT0});
    setParcelState('grid:'+p.id,'developed');
  }
  function syncFarm(plots){for(const p of plots||[])buildGrid(p)}
  /* 地图层次：台地/平台/台阶（第22轮石砌精美化；第25轮加高+石阶加宽
     3.6→5.2；第27轮低台地全向可上下、广场四向石阶视觉，挡墙/压顶/
     植被开口对准石阶方向，逻辑见 terraceGroundAt/terraceBlock）。
     位置/半径/高度/stairA/stairAs 与 planner 一比一，style 区分缘石/栏杆。
     空中花园单独建模，见下方 skyGarden。） */
  beginBatch();
  TERRACES.forEach((t,ti)=>{
    if(isSkyTerrace(t))return; // 空中花园单独建模，避免双层
    const gapHalf=Math.atan2(STAIR_W/2+.25,t.r); // 石阶开口半角（随阶宽同步）
    // 第46轮 南阶轴向对齐（stairSouthX）：南阶不再按台心径向布置，改与
    // 庭院石径/院门同轴（小家 x=15）；挡墙/压顶/植被开口随之移到对齐角
    const southAlign=(typeof t.stairSouthX==='number'&&Math.abs(t.stairSouthX-t.x)<t.r-2)?t.stairSouthX:null;
    const alignEdgeZ=southAlign!==null?t.z+Math.sqrt(t.r*t.r-(southAlign-t.x)*(southAlign-t.x)):null;
    const alignA=southAlign!==null?Math.atan2(alignEdgeZ-t.z,southAlign-t.x):null;
    const isSouth=a=>Math.abs(a-Math.PI/2)<.01;
    const gapAs=southAlign!==null?t.stairAs.map(a=>isSouth(a)?alignA:a):t.stairAs;
    // 基座石裙（接地阴影线）+ 石砌挡墙 + 压顶石（开口对准全部石阶方向）
    pillar(town,'#8a7d68',t.x,.09,t.z,t.r+.75,t.r+.95,.18,36).material=stoneDarkMat;
    stoneRing(t.x,t.z,t.r+.22,0,t.h,1.7,gapAs,gapHalf,0,100+ti*31);
    copingRing(t.x,t.z,t.r+.22,t.h,gapAs,gapHalf);
    // 石板台面 + 同心铺装纹 + 草皮内圈（广场/禅园台面可见处）
    pillar(town,'#e8dcc0',t.x,t.h+.01,t.z,t.r+.12,t.r+.12,.08,36).material=pavingMat; // 台面顶 h+.05 与顶阶 h+.1 拉开 .05 防共面
    for(const fr of [.82,.58]){
      const rg=ring(town,'#b3a284',t.x,t.h+.14,t.z,t.r*fr,.055);
      rg.scale.z=t.r*fr*.32; // 压扁成铺装嵌线
    }
    if(t.r<=10)pillar(town,'#7aa95e',t.x,t.h+.09,t.z,t.r*.5,t.r*.5,.05,28).material=grassMat;
    /* 宽石阶（每向一份，广场四向）：级数随台高（阶高约 .17），顶 1.1 为
       台内落台、梯脚外伸；两侧 cheek 分三段随剖面下降，阶旁石灯笼守梯脚。 */
    const steps=terraceSteps(t),toe=terraceToeD(t),topY=t.h+.1,run=steps*STAIR_TREAD;
    for(const a of t.stairAs){
      if(southAlign!==null&&isSouth(a)){
        // 轴向南阶：中心线 x=southAlign 与石径/院门/门廊同轴，宽 3.4；
        // 踏步顶高贴合地面剖面（terraceGroundAt）+0.06，脚不陷阶
        const W=3.4,topZ=alignEdgeZ-.55;
        for(let k=0;k<steps;k++){
          const z=topZ+(k+.5)*STAIR_TREAD;
          const sh=Math.max(.12,terraceGroundAt(southAlign,z)+.06);
          const st=box(town,'#d9c49a',southAlign,sh/2,z,W,sh,STAIR_TREAD+.16);
          st.material=stoneMats[k%3];
        }
        for(const side of [-1,1]){
          for(let s2=0;s2<3;s2++){
            const z=topZ+(s2+.5)*run/3;
            const cheekH=terraceGroundAt(southAlign,z)+.42;
            const cheek=box(town,'#b8ac92',southAlign+side*(W/2+.18),cheekH/2,z,.36,cheekH,run/3+.12);
            cheek.material=stoneDarkMat;
          }
          // 梯头石灯笼守院门两侧（梯脚临鱼塘，不落水）
          const lx=southAlign+side*(W/2+.85),lz=alignEdgeZ-.45;
          const ly=terraceGroundAt(lx,lz);
          pillar(town,'#9aa39a',lx,ly+.42,lz,.24,.32,.84,8);
          gem(town,'#ffd76a',lx,ly+1.02,lz,.24,.3,.24);
          box(town,'#7d7263',lx,ly+1.3,lz,.66,.14,.66);
        }
        window.__homeStairAlign={terrace:t.name,pathX:southAlign,gateX:southAlign,
          stairX:southAlign,stairW:W,edgeZ:+alignEdgeZ.toFixed(2),
          topZ:+topZ.toFixed(2),toeZ:+(topZ+run).toFixed(2),radialSouthRemoved:true};
        continue;
      }
      const dirX=Math.cos(a),dirZ=Math.sin(a),perpX=-Math.sin(a),perpZ=Math.cos(a);
      for(let i=0;i<steps;i++){
        const d=toe-(i+.5)*STAIR_TREAD,sh=topY*(i+1)/steps;
        const st=box(town,'#d9c49a',t.x+dirX*d,sh/2,t.z+dirZ*d,STAIR_W,sh,STAIR_TREAD+.16);
        st.rotation.y=-a-Math.PI/2;st.material=stoneMats[i%3];
      }
      for(const side of [-1,1]){
        for(let s=0;s<3;s++){
          const d=toe-(s+.5)*run/3,cheekH=topY*(toe-d)/run+.42;
          const cheek=box(town,'#b8ac92',
            t.x+dirX*d+perpX*side*(STAIR_W/2+.18),cheekH/2,
            t.z+dirZ*d+perpZ*side*(STAIR_W/2+.18),.36,cheekH,run/3+.12);
          cheek.rotation.y=-a-Math.PI/2;cheek.material=stoneDarkMat;
        }
        const lx=t.x+dirX*(toe+.35)+perpX*side*(STAIR_W/2+.85);
        const lz=t.z+dirZ*(toe+.35)+perpZ*side*(STAIR_W/2+.85);
        if(buildingClear(lx,lz,.4)&&Math.abs(lz+24)>2.2&&Math.abs(lz-30)>2.2){
          pillar(town,'#9aa39a',lx,.42,lz,.24,.32,.84,8);
          gem(town,'#ffd76a',lx,1.02,lz,.24,.3,.24);
          box(town,'#7d7263',lx,1.3,lz,.66,.14,.66);
        }
      }
    }
    // 植被边缘：台面花草环 + 台脚草簇环（全部石阶口留空）
    flowerEdge(t.x,t.z,t.r-.62,t.h+.1,Math.round(t.r*3.2),200+ti*17,gapAs,gapHalf);
    flowerEdge(t.x,t.z,t.r+1.12,0,Math.round(t.r*2.6),400+ti*19,gapAs,gapHalf+.04);
  });
  endBatch(town,'terraces');
  // 真建筑模型流式加载（服务器模式 http 下生效，file:// 自动回退自建模）
  (function externalBuildings(){
    return; // art分支内嵌GLB已替换，禁用http流式避免双重放置
    const map=(window.GAME_CONFIG&&window.GAME_CONFIG.buildingModels)||{};
    for(const [type,file] of Object.entries(map)){
      new GLTFLoader().load('models/'+file,g=>{
        const proto=g.scene;
        const bb=new T.Box3().setFromObject(proto),size=bb.getSize(new T.Vector3());
        for(const b of CITYB.filter(b=>b.type===type)){
          const m=proto.clone(true);
          const sc=Math.min((b.w||7)/size.x,(b.d||5.5)/size.z);
          m.scale.setScalar(sc);
          m.position.set(b.x,-bb.min.y*sc,b.z);
          m.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
          town.add(m);
        }
        console.log('building model loaded',type,file);
      },undefined,e=>console.warn('building model',type,e));
    }
  })();
  // 画质分支：真建筑 GLB 按区域替换（富人 fancy/商业 teahouse/中产 courtyard/园林 blossom·koi），彻底隐藏自建模
  function hideProc(x,z,r){ // 只隐藏最近的一栋对应自建模（原半径内全隐，planner 挪近时会误隐邻居）
    let best=null,bd=1e9;
    for(const ph of (window.__procHouses||[])){
      if(ph.userData.replaced)continue;
      const wp=new T.Vector3();ph.getWorldPosition(wp);
      const d=Math.hypot(wp.x-x,wp.z-z);
      if(d<bd){bd=d;best=ph}}
    if(best&&bd<(r||3)){best.visible=false;best.userData.replaced=true;}}
  const placedGLBs=[];window.__placedGLBs=placedGLBs; // 诊断暴露（?audit/实测核对）
  /* 建筑 clone 审计（第12轮）：每栋 GLB 仅 1 mesh/1 material，clone 共享几何+材质，
     36 栋 = 36 drawcall（+36 AO 面），drawcall 不是建筑问题；面数才是第二大头：
     siheyuan 51.8万×3 / pavilion 47.5万×8 / blossom 42万×2 / koi 39.3万 / zenhouse 29.4万×4 /
     shop 18.3万×8 / courtyard 13.9万×10。建筑贴图是空间连贯的立面图集，顶点聚类会糊立面，
     故不做几何 LOD；靠 >95 隐藏（降档时 78）+ >45 关影控制。AO 改共享贴图/材质/单位面。 */
  const aoShared=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=128;
    const g=cv.getContext('2d'),gr=g.createRadialGradient(64,64,8,64,64,64);
    gr.addColorStop(0,'rgba(46,38,26,.42)');gr.addColorStop(.72,'rgba(46,38,26,.20)');gr.addColorStop(1,'rgba(46,38,26,0)');
    g.fillStyle=gr;g.fillRect(0,0,128,128);
    return {geo:new T.PlaneGeometry(1,1),
      mat:new T.MeshBasicMaterial({map:new T.CanvasTexture(cv),transparent:true,depthWrite:false})}})();
  /* 第13轮 地面-建筑接触带一致性：原只有径向 AO 面，墙根与草地硬切。现每栋加碎石/土裙边
     石台（实际占地+1.1 边距、高 .14，墙体从台面升起），全城共 1 个 InstancedMesh；
     AO 抬至台面之上。随拆除/远距 LOD 同步显隐（实例矩阵缩放 0）。我的小屋（自建模）同款。 */
  const skirt=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=128;
    const g=cv.getContext('2d');g.fillStyle='#85755e';g.fillRect(0,0,128,128);
    let sd=7;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    for(let i=0;i<900;i++){g.fillStyle=['#77684f','#9c8a6e','#6b5c46','#7d8a5e','#6d7a5c'][i%5];
      g.beginPath();g.ellipse(sr()*128,sr()*128,1+sr()*2.6,1+sr()*1.8,sr()*3,0,7);g.fill()}
    const tex=new T.CanvasTexture(cv);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(5,5);
    tex.colorSpace=T.SRGBColorSpace;
    const im=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
      new T.MeshStandardMaterial({map:tex,roughness:1}),48);
    im.count=0;im.receiveShadow=true;im.frustumCulled=false;town.add(im);
    return {im,mats:[],next:0};
  })();
  function addSkirt(x,z,w,d,lift=0){const idx=skirt.next++;
    const m=new T.Matrix4().compose(new T.Vector3(x,.07+lift,z),new T.Quaternion(),
      new T.Vector3(w+1.1,.14,d+1.1));
    skirt.mats[idx]=m;skirt.im.setMatrixAt(idx,m);
    skirt.im.count=skirt.next;skirt.im.instanceMatrix.needsUpdate=true;return idx}
  function skirtShow(idx,on){if(idx===undefined||!skirt.mats[idx])return;
    skirt.im.setMatrixAt(idx,on?skirt.mats[idx]:new T.Matrix4().makeScale(0,0,0));
    skirt.im.instanceMatrix.needsUpdate=true}
  /* GLB 真实占地碰撞：placeGLB 按 bbox 缩放后，把对应碰撞盒改到实际
     footprint（house 7×4.5 / zen 5.9×5.5 / shop 6.1×5.5 / siheyuan 16.5×15，
     均小于 planner 色块，只按色块设碰撞会有空气墙、只按自建模设会穿模）。
     pavilion/园林只挡亭心/池心/树心，边缘园景可走。无现成碰撞（blossom/koi）则新建。 */
  function fitCollider(b,footW,footD,label){
    const hw=footW/2,hd=footD/2;
    if(label==='siheyuan'){
      for(const o of obstacles){
        if(!o.owner||o.owner[0]!==b.x||o.owner[1]!==b.z)continue;
        if(o.role==='wallN'){o.x=b.x;o.z=b.z-hd;o.w=hw;o.d=.45}
        else if(o.role==='wallW'){o.x=b.x-hw;o.z=b.z;o.w=.45;o.d=hd}
        else if(o.role==='wallE'){o.x=b.x+hw;o.z=b.z;o.w=.45;o.d=hd}
        else if(o.role==='wallSL'){o.x=b.x-(hw+1.6)/2;o.z=b.z+hd;o.w=Math.max(.3,(hw-1.6)/2);o.d=.45}
        else if(o.role==='wallSR'){o.x=b.x+(hw+1.6)/2;o.z=b.z+hd;o.w=Math.max(.3,(hw-1.6)/2);o.d=.45}
        else if(o.role==='gate'){o.x=b.x;o.z=b.z+hd;o.w=1.6;o.d=.45}
        else if(o.role==='main'){o.x=b.x;o.z=b.z-hd+3.4*hd/7.5;o.w=hw*.53;o.d=3.6*hd/7.5}
        else if(o.role==='wingW'){o.x=b.x-hw+3.2*hw/12;o.z=b.z;o.w=3*hw/12;o.d=4.4*hd/7.5}
        else if(o.role==='wingE'){o.x=b.x+hw-3.2*hw/12;o.z=b.z;o.w=3*hw/12;o.d=4.4*hd/7.5}
      }
      return;
    }
    if(label==='garden-koi')return; // 锦鲤池园林碰撞手工布置（见下），不走中心 30% 缩放
    const f=b.lakePavilion?.62:label==='pavilion'?.32:label.startsWith('garden')?.30:1; // 湖心亭亭心碰撞加大（环岛步道可走、亭内不穿柱）
    let o=obstacles.find(o=>!o.plot&&!o.owner&&(o.zone||'town')==='town'&&Math.abs(o.x-b.x)<.01&&Math.abs(o.z-b.z)<.01);
    if(!o){o={zone:'town',x:b.x,z:b.z,w:0,d:0,garden:label};obstacles.push(o)}
    o.w=Math.max(.3,hw*f-.12);o.d=Math.max(.3,hd*f-.12);
  }
  window.__obstacles=obstacles;window.__landmarks=landmarks; // 离线/实机审计暴露
  function placeGLB(key,list,label,lodCfg){
    lodCfg=lodCfg||{}; // 逐调用唯一对象，阴影 LOD 建成时按 lodCfg 匹配本批 entry
    loadModel(key,proto=>{
      const bb=new T.Box3().setFromObject(proto),size=bb.getSize(new T.Vector3());
      gradeProtoTextures(proto); // 第16轮：副贴图分级 + aniso（base 近景原图不降）
      // 第16轮 base 距离分级组：同类建筑共享 hi/lo 贴图对，远栋换 lo、
      // 全类远距时 dispose hi 释放 VRAM（见 lodTick）
      const texGroup={label,pairs:new Map(),rev:new Map(),entries:[],hiResident:true};
      proto.traverse(o=>{if(o.isMesh&&o.material&&o.material.map&&!texGroup.pairs.has(o.material.map))
        texGroup.pairs.set(o.material.map,null)});
      texGroups.push(texGroup);texTierStats.groups=texGroups.length;
      let protoTris=0;
      proto.traverse(o=>{if(o.isMesh){protoTris+=o.geometry.index?o.geometry.index.count/3:o.geometry.attributes.position.count/3;
        // 第14轮 色温最终校准（建筑）：envMapIntensity .55→.45、emissive .14→.10，
        // 减少蓝天反射冷却与自发光洗白，暖阳主导色温，与橄榄地面统一
        const mt=o.material;if(mt&&mt.isMeshStandardMaterial){mt.envMapIntensity=.45;mt.roughness=Math.min(1,(mt.roughness??.8)*1.05);
          if(mt.emissive&&mt.map){mt.emissive.set(0xffffff);mt.emissiveMap=mt.map;mt.emissiveIntensity=.10}}}});
      for(const b of list){
        const m=proto.clone(true);
        const sc=Math.min((b.w||7)/size.x,(b.d||5.5)/size.z);
        m.scale.setScalar(sc);
        // 台上建筑（苏府/栖云轩）随台地加高抬升；凉亭/园林在农田内不抬（免悬空）；
        // 第37轮 湖心 mesh 亭 lift=.42 落岛面（b.lift 显式指定优先）
        const lift=typeof b.lift==='number'?b.lift:
          (label==='pavilion'||label.startsWith('garden'))?0:terraceLiftAt(b.x,b.z);
        // bbox 中心对齐建筑中心（原直接放原点，bbox 偏心时整栋错位穿模）
        m.position.set(b.x-(bb.min.x+bb.max.x)/2*sc,lift-bb.min.y*sc,b.z-(bb.min.z+bb.max.z)/2*sc);
        fitCollider(b,size.x*sc,size.z*sc,label);
        m.userData.cat='building';
        // 逐栋 clone 材质（1 mesh/栋）供淡入；初始投影按相机距分级（原全开等 tick）
        const d0=Math.hypot(camera.position.x-b.x,camera.position.z-b.z);
        const fadeMats=[];
        m.traverse(o=>{if(o.isMesh){o.material=o.material.clone();fadeMats.push(o.material);
          o.castShadow=false;o.receiveShadow=true}});
        town.add(m);
        const entry={m,x:b.x,z:b.z,shadowOn:d0<45,lodCfg,meshes:[],lodOn:false,proxy:null,
          texGroup,texTier:'hi'};
        m.traverse(o=>{if(o.isMesh)entry.meshes.push({mesh:o,full:o.geometry,lod:null})});
        texGroup.entries.push(entry);
        if(d0>52)applyTexTier(entry,'lo'); // 初始远栋直接 lo，高清不上传
        registerFade(fadeMats,.8,()=>{ // 淡入完成才投阴影（代理就绪则主几何永不投）
          if(!entry.proxy&&entry.shadowOn&&!entry.lodOn)
            for(const rec of entry.meshes)rec.mesh.castShadow=true});
        entry.skirtIdx=addSkirt(b.x,b.z,size.x*sc,size.z*sc,lift);m.userData.skirtIdx=entry.skirtIdx;
        placedGLBs.push(entry);
        {const ao=new T.Mesh(aoShared.geo,aoShared.mat);
         ao.scale.set(size.x*sc+1.7,size.z*sc+1.7,1);
         ao.rotation.x=-Math.PI/2;ao.position.set(b.x,.16+lift,b.z);ao.renderOrder=1;town.add(ao);m.userData.ao=ao}hideProc(b.x,b.z,Math.max(b.w||7,b.d||5.5)/2+1);
        // 拆除同步：GLB 挂到最近 breakable，sync/ruins 控制显隐（只动画质层）
        let best=null,bd=1e9;
        for(const it of breakables){if(!it.building)continue;
          const d=Math.hypot(it.x-b.x,it.z-b.z);if(d<bd){bd=d;best=it}}
        if(best&&bd<Math.max(b.w||7,b.d||5.5)){best.glb=m;m.userData.breakId=best.id}
      }
      console.log('GLB building ok',label,list.length,'tris/each',Math.round(protoTris));
      /* 第13轮 建筑远距几何 LOD 试点（仅 pavilion/blossom 非立面关键模型）：
         离线试点实测（贴图采样色差）：朴素空间聚类均值 UV 色差 pavilion .167/blossom .214
         = 立面糊成色块，放弃；UV 分桶聚类（uvB=256，即 1/16 图块内再分 16×16 桶，只合并
         贴图位置相近顶点）pavilion div32: 47.5万→1.65万面、色差 .064；blossom div42:
         42万→2.0万面、色差 .113（花瓣高频纹理，远距+雾下可接受）。近距全几何不变。 */
      /* 第14轮 全建筑阴影 LOD 代理：阴影只需轮廓、不用 UV——非几何 LOD 类型
         （siheyuan/shop/zen/courtyard/koi）也做 div28 朴素聚类只供阴影代理，
         主几何 castShadow 关闭（siheyuan 阴影 pass 51.8万→约1-2万面/栋）。
         pavilion/blossom 复用其 UV 分桶 LOD 几何作代理。建成时远栋立即换 LOD。 */
      setTimeout(()=>{const t0=performance.now();let lodTris=0;
        const geoMap=new Map();
        proto.traverse(o=>{if(o.isMesh&&!geoMap.has(o.geometry)){
          const r=lodCfg.div?clusterLOD(o.geometry,lodCfg.div,256):clusterLOD(o.geometry,28);
          geoMap.set(o.geometry,r.geo);lodTris+=r.tris}});
        for(const e of placedGLBs)if(e.lodCfg===lodCfg){
          for(const rec of e.meshes){
            if(lodCfg.div)rec.lod=geoMap.get(rec.full);
            const proxy=new T.Mesh(geoMap.get(rec.full),shadowProxyMat);
            proxy.position.copy(rec.mesh.position);proxy.quaternion.copy(rec.mesh.quaternion);
            proxy.scale.copy(rec.mesh.scale);proxy.userData.cat='shadowProxy';
            proxy.castShadow=e.shadowOn&&!e.lodOn;proxy.receiveShadow=false;
            rec.mesh.parent.add(proxy);e.proxy=proxy;rec.mesh.castShadow=false;
          }
          if(lodCfg.div){const d=Math.hypot(camera.position.x-e.x,camera.position.z-e.z);
            if(d>lodCfg.dist&&!e.lodOn){e.lodOn=true;
              for(const rec of e.meshes)rec.mesh.geometry=rec.lod;
              if(e.proxy)e.proxy.castShadow=false}}
        }
        console.log('building LOD ready',label,'lodTris/each',lodTris,'vs full',Math.round(protoTris),
          'buildMs',Math.round(performance.now()-t0));
      },lodCfg.delay||(600+placedGLBs.length*12));
    });
  }
  const houses=CITYB.filter(b=>b.type==='house'&&b.name!=='我的小家');
  /* 第30轮 建筑远距几何 LOD 全类型扩展（mesh 密集处卡顿主因之一）：
     第13轮 UV 分桶聚类试点（pavilion/blossom 色差 .064/.113）证明
     远距换聚类几何可行；其余类型此前远距仍全几何（siheyuan 51.8万
     ×3/zen 29.4万×4/shop 18.3万×8/courtyard 13.9万×10/koi 39.3万，
     出生点建筑场景面数约 6.1M）。现按体量给更远的切换距离（大宅
     64/zen 58/shop 54/courtyard 52/koi 60，迟滞 6），近距全几何+
     2048 原图不变，远栋换 UV 分桶 LOD（约全几何 3.5% 面数）+
     1024 lo 贴图（第16轮已有）。离线按 city-data 坐标估算：出生点
     建筑面数 6.09M→3.83M（-37%）、南河岸 -39%、银杏大道 -35%、
     观景机位 -45%~-55%。阴影代理复用同一 LOD 几何。构建错峰延迟，
     避免多类聚类同帧卡顿。 */
  placeGLB('bSiheyuan',CITYB.filter(b=>b.type==='siheyuan'),'siheyuan',{div:36,dist:64,delay:650});
  placeGLB('bShop',CITYB.filter(b=>b.type==='shop'),'shop-teahouse',{div:32,dist:54,delay:850});
  placeGLB('bPavilion',[...CITYB.filter(b=>b.type==='pavilion'),
    // 第37轮 湖心亭用同款 mesh 凉亭 GLB（东岸凉亭保留不动），落湖心岛面
    {x:LAKE.x,z:LAKE.z,w:(LAKE.pavilion&&LAKE.pavilion.w)||6.4,d:(LAKE.pavilion&&LAKE.pavilion.d)||6.4,
     lift:(LAKE.pavilion&&LAKE.pavilion.lift)||.42,lakePavilion:true,name:'湖心亭'}],
    'pavilion',{div:32,dist:42,delay:400});
  // 富人区（左京 x<-30）zenhouse，中产 courtyard，园林点缀 blossom/koi 交替
  placeGLB('bZenhouse',houses.filter(b=>b.x<-30),'house-zen-rich',{div:34,dist:58,delay:1050});
  placeGLB('bHouse',houses.filter(b=>b.x>=-30),'house-courtyard',{div:30,dist:52,delay:1250});
  // 建筑远距 LOD：>95 隐藏整栋（原125），>45 关投影（原62，阴影相机 ±30 外本无意义）；clone 共享几何/材质即实例化收益
  let lodTick=0;
  // 昼夜氛围：10分钟周期，晨金→正午粉蓝→黄昏暖橙→夜蓝，灯笼黄昏增亮
  const sunRef=sun,hemiRef=scene.children.find(o=>o.isHemisphereLight);
  const dayNightFn=t=>{ // 第19轮 昼夜 10 分钟周期，每 12 帧更新一次足够（步进不可辨）
    // 第15轮 室内色温一致：室内不随昼夜变色（原阳光/雾/曝光全变，夜里室内发蓝发暗），
    // 固定暖色 diorama 光照 + 常驻暖点光；野外/洞天/城镇共用同一昼夜曲线
    if(homes.has(realm)){
      sunRef.intensity=1.55;sunRef.color.setHSL(.08,.55,.68);
      if(hemiRef)hemiRef.intensity=.82;
      scene.fog.color.setHSL(.09,.32,.86);
      renderer.toneMappingExposure=1.10;
      return;
    }
    const ph=(t%600)/600,ang=ph*Math.PI*2;
    const day=trailer?1:Math.max(0,Math.sin(ang))*.5+.5; // 第49轮 trailer 定格白天蓝天（昼夜不入夜）
    sunRef.intensity=1.1+day*2.0;
    // 饱和补偿（替代已移除的 CSS saturate1.14）：阳光饱和 .75→.82 起、半球光微升、曝光整体 +0.06
    sunRef.color.setHSL(.09+day*.035,.82-day*.27,.62+day*.14);
    if(hemiRef)hemiRef.intensity=.58+day*.74;
    // 第14轮 色温最终校准：雾色相蓝绿 .55→黄绿 .26（暖霾与橄榄地面/暖奶油建筑统一）、
    // 饱和 .30→.24、曝光微降防洗白
    scene.fog.color.setHSL(.26-day*.03,.24,.68+day*.10);
    renderer.toneMappingExposure=1.04+day*.14;
  };
  dayNightFn.every=12;dayNightFn.phase=3;animators.push(dayNightFn);
  pushTown(()=>{if(++lodTick%6)return;
    for(const o of placedGLBs){
      const d=Math.hypot(camera.position.x-o.x,camera.position.z-o.z);
      const farR=trailer?200:vista?150:(perf.fx<1?78:95); // 第49轮 trailer 鸟瞰建筑全渲染（关远距隐藏，几何 LOD 保留保帧率）
      const far=o.m.userData.lodFar?d>farR-5:d>farR; // 95 隐藏 / 90 迟滞恢复（降档 78/73），防边界闪烁
      if(far!==!!o.m.userData.lodFar){o.m.userData.lodFar=far;
        if(far){o.m.visible=false;if(o.m.userData.ao)o.m.userData.ao.visible=false;skirtShow(o.skirtIdx,false)}
        else{const bb=breakables.find(b=>b.glb===o.m);o.m.visible=!(bb&&bb.rubble.visible);if(o.m.userData.ao)o.m.userData.ao.visible=o.m.visible;skirtShow(o.skirtIdx,o.m.visible)}}
      // 几何 LOD 层级（pavilion >42 / blossom >48 换聚类几何，迟滞 6；建成前保持全几何）
      if(o.lodCfg&&o.meshes[0]&&o.meshes[0].lod){
        const wantLod=o.lodOn?d>o.lodCfg.dist-6:d>o.lodCfg.dist;
        if(wantLod!==o.lodOn){o.lodOn=wantLod;
          for(const rec of o.meshes){rec.mesh.geometry=wantLod?rec.lod:rec.full;
            if(wantLod)rec.mesh.castShadow=false}}}
      const sh=!o.lodOn&&(o.shadowOn?d<48:d<45); // 45 开投影 / 48 迟滞关闭；LOD 层不投影
      if(sh!==o.shadowOn){o.shadowOn=sh;
        if(o.proxy)o.proxy.castShadow=sh; // 第14轮：投影只走 LOD 代理，主几何不投
        else for(const rec of o.meshes)rec.mesh.castShadow=sh}
      // 第16轮 base 贴图距离档：>52 换 1024 副本（koi 512）、<46 恢复 2048 原图，
      // 迟滞防边界反复上传；近景（<46）永远原图，画质不降
      const wantLo=o.texTier==='lo'?d>46:d>52;
      if(wantLo!==(o.texTier==='lo'))applyTexTier(o,wantLo?'lo':'hi');
    }
    // 全类远距 → dispose 高清 base 释放 VRAM；有近栋 → 标记驻留（渲染自动重传）
    let hiRes=0,hiN=0,loN=0;
    for(const grp of texGroups){
      const anyHi=grp.entries.some(e=>e.texTier==='hi');
      if(anyHi){if(!grp.hiResident)grp.hiResident=true;hiRes++}
      else if(grp.hiResident&&grp.entries.length){
        for(const hi of grp.pairs.keys())hi.dispose();
        grp.hiResident=false;texTierStats.disposes++;}
      for(const e of grp.entries)(e.texTier==='hi'?hiN++:loN++);
    }
    texTierStats.hiResident=hiRes;texTierStats.entriesHi=hiN;texTierStats.entriesLo=loN;
  });
  const zenB=CITYB.find(b=>b.name==='禅意花园');
  if(zenB){const kx=zenB.x-14,kz=zenB.z+11;
    placeGLB('bKoi',[{x:kx,z:kz,w:9,d:9}],'garden-koi',{div:36,dist:60,delay:1450});
    /* 第31轮 锦鲤池园林可入园（原 fitCollider 只留中心 30% 碰撞，
       人可穿池塘/小屋/围栏穿模且无入口）：手工碰撞——四周基座/围栏
       阻挡，东南留 1.6 宽园门，池塘/北小屋/石灯/竹泉/树木各自阻挡，
       园内东侧石桥路+北侧屋前路+西侧环路可走。同步登记不依赖 GLB
       加载（自建模回退口径同样生效）。坐标相对园心，半幅 4.5。 */
    const ko=(dx,dz,w,d,role)=>obstacles.push({zone:'town',x:kx+dx,z:kz+dz,w,d,garden:'garden-koi',role});
    ko(0,-4.5,4.5,.35,'wallN');ko(-4.5,0,.35,4.5,'wallW');ko(4.5,0,.35,4.5,'wallE');
    ko(-1.05,4.5,3.45,.35,'wallSL');ko(4.25,4.5,.25,.35,'wallSR'); // 南墙留门洞 dx∈[2.4,4.0]
    ko(-.8,1.25,2.65,1.75,'pond');        // 锦鲤池（南中）
    ko(-.3,-3.05,1.95,1.35,'hut');        // 北小屋
    ko(-3.85,-.5,.55,.55,'lantern');      // 西石灯笼
    ko(3.45,1.7,.75,.75,'fountain');      // 东竹泉
    ko(-3.7,-3.6,.6,.6,'treeNW');ko(3.6,-1.2,.55,.55,'treeE');ko(2.9,-3.7,.5,.5,'treeNE');
    mark('town','door:koi','进入 锦鲤池园林',kx+3.2,kz+5.6,3.4);
    window.__koiGarden={x:kx,z:kz,gateX:kx+3.2,gateZ:kz+4.5};
    // 园门视觉（门柱+横梁+牌匾+红灯笼，E 进入提示对齐门洞）
    for(const sd of[-1,1]){box(town,'#6e4a2e',kx+3.2+sd*.95,1.5,kz+4.55,.24,3,.24);
      const gl=gem(town,'#e2483d',kx+3.2+sd*.95,2.55,kz+4.85,.26,.34,.26);}
    box(town,'#7a4e2c',kx+3.2,3.05,kz+4.55,2.5,.24,.3);
    const ksign=finishes.plaquePlane('锦鲤池园林',2.1,.62);ksign.position.set(kx+3.2,2.55,kz+4.78);town.add(ksign);
  }
  placeGLB('bBlossom',[{x:-62,z:-34,w:10,d:10},{x:62,z:38,w:10,d:10}],'garden-blossom',{div:42,dist:48,delay:900});
  addSkirt(window.__myHome.x,window.__myHome.z,14.6,9.6,terraceLiftAt(window.__myHome.x,window.__myHome.z)); // 我的小家大平层接触带
  /* 空中花园（第22轮石砌精美化；第25轮加高 2.36→3.10、弧梯加宽
     径向 1.3→2.2 且 11→15 级、非弧梯侧挡墙/栏杆不可直上。
     三层石砌挡墙错缝+扶壁墩+压顶石+石柱木扶手栏杆+沿台体弧形石阶
     （南侧横路/北侧河岸无直梯空间，弧梯贴东南至东北台面）+墙面藤蔓
     +台面草皮/石板环路/花坛/石灯笼+台面樱花。位置/半径/高度与
     planner 一比一（-52,38,r6.6,h3.1）。） */
  beginBatch();
  (function skyGarden(){
    const sgT=TERRACES.find(isSkyTerrace)||{x:-52,z:38,r:6.6,h:3.1};
    const x=sgT.x,z=sgT.z,r=sgT.r||6.6,h=sgT.h||3.1;
    let sd=777;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    // 基座石裙 + 三层石砌挡墙（逐层错缝相位）+ 压顶石
    pillar(town,'#8a7d68',x,.15,z,r+.95,r+1.2,.3,36).material=stoneDarkMat;
    for(let course=0;course<3;course++)
      stoneRing(x,z,r+.25,course*h/3,h/3,1.55,null,0,course*Math.PI/14,500+course*43);
    copingRing(x,z,r+.25,h);
    // 扶壁墩（弧梯扇区 -0.2..1.15 rad 跳过）+ 墩帽石球
    for(let k=0;k<8;k++){
      const a=k*Math.PI/4;
      if(a>Math.PI*1.9||a<1.15)continue;
      const px=x+Math.cos(a)*(r+.42),pz=z+Math.sin(a)*(r+.42);
      const pier=box(town,'#b8ac92',px,h/2,pz,.78,h,.95);
      pier.rotation.y=-a-Math.PI/2;pier.material=stoneDarkMat;
      const cap=box(town,'#e8dcc0',px,h+.1,pz,.95,.2,1.12);
      cap.rotation.y=-a-Math.PI/2;cap.material=pavingMat;
      gem(town,'#e8dcc0',px,h+.38,pz,.2,.2,.2);
    }
    // 墙面藤蔓：贴墙绿簇+零星小花（弧梯扇区跳过）
    for(let i=0;i<96;i++){
      const a=sr()*Math.PI*2;
      if(a>Math.PI*1.9||a<1.15)continue;
      const px=x+Math.cos(a)*(r+.58),pz=z+Math.sin(a)*(r+.58),py=.35+sr()*(h-.55);
      const ivy=gem(town,['#4e7d46','#5d9455','#6da35e','#7db06a'][i%4],px,py,pz,.3,.4,.14);
      ivy.rotation.y=-a-Math.PI/2;
      if(i%6===0)gem(town,'#f2b8c6',px,py+.22,pz,.1,.12,.1);
    }
    // 台面：草皮盘 + 石板环路 + 内草皮 + 中心花坛 + 石灯笼
    pillar(town,'#7aa95e',x,h+.07,z,r+.1,r+.1,.14,36).material=grassMat;
    pillar(town,'#e8dcc0',x,h+.17,z,r-1.05,r-1.05,.05,32).material=pavingMat;
    pillar(town,'#7aa95e',x,h+.22,z,r-2.25,r-2.25,.05,28).material=grassMat;
    pillar(town,'#6b4e34',x+.6,h+.24,z+.4,1.45,1.6,.18,20).material=soilMat;
    ring(town,'#b8ac92',x+.6,h+.34,z+.4,1.52,.09);
    for(let i=0;i<42;i++){
      const a=sr()*6.28,rr=sr()*1.25;
      gem(town,['#f28ab0','#ffd76a','#ffffff','#e86a8a','#c99ae8'][i%5],
        x+.6+Math.cos(a)*rr,h+.48+sr()*.16,z+.4+Math.sin(a)*rr,.15,.2,.15);
    }
    pillar(town,'#9aa39a',x+.6,h+.75,z+.4,.2,.3,.9,8);
    gem(town,'#ffd76a',x+.6,h+1.38,z+.4,.26,.34,.26);
    box(town,'#7d7263',x+.6,h+1.68,z+.4,.78,.16,.78);
    gem(town,'#e8c87a',x+.6,h+1.88,z+.4,.13,.18,.13);
    // 台面边缘花草环 + 台脚花草环（弧梯/南横路侧留空）
    flowerEdge(x,z,r-.72,h+.14,44,900,-.35,.46);
    for(let i=0;i<40;i++){
      const a=i/40*Math.PI*2,px=x+Math.cos(a)*(r+1.35),pz=z+Math.sin(a)*(r+1.35);
      if((a>Math.PI*1.9||a<1.15)||pz>44.1)continue;
      gem(town,i%2?['#5d9455','#6da35e'][i%2]:['#f28ab0','#ffd76a'][i%4],px,.2,pz,.24,.38,.24);
    }
    // 栏杆（弧梯顶口 a=-0.35 留空，开口随弧梯加宽放宽）
    railingRing(x,z,r-.08,h+.14,-.35,.46);
    /* 弧形石阶：15 级实心石砌踏步贴台体东南→东北，径向宽 2.2
       （内缘贴台体、外缘 r+2.15），底步落在东南草地（避南横路 z=46），
       顶步接台面东口；外侧石柱+斜扶手随外缘外移。 */
    const steps=15,a0=1.02,a1=-.35,posts=[];
    for(let i=0;i<steps;i++){
      const a=a0+(a1-a0)*(i+.5)/steps,sh=(h+.14)*(i+1)/steps;
      const px=x+Math.cos(a)*(r+1.05),pz=z+Math.sin(a)*(r+1.05);
      const st=box(town,'#d9c49a',px,sh/2,pz,1.9,sh,2.2);
      st.rotation.y=-a-Math.PI/2;st.material=stoneMats[i%3];
      if(i%2===0||i===steps-1){
        const qx=x+Math.cos(a)*(r+2.28),qz=z+Math.sin(a)*(r+2.28);
        pillar(town,'#d8cbb2',qx,sh+.4,qz,.085,.115,.8,8);
        gem(town,'#e8dcc0',qx,sh+.86,qz,.11,.11,.11);
        posts.push([qx,sh+.8,qz]);
      }
    }
    for(let k=0;k+1<posts.length;k++){
      const [x1,y1,z1]=posts[k],[x2,y2,z2]=posts[k+1];
      const dir=V(x2-x1,y2-y1,z2-z1),len=dir.length();
      const rail=box(town,'#7a5636',(x1+x2)/2,(y1+y2)/2,(z1+z2)/2,len,.07,.07);
      rail.quaternion.setFromUnitVectors(V(1,0,0),dir.normalize());
    }
    window.__skyGarden={x,z,r,h};
  })();
  // RO 街道道具：欧式路灯+花坛+彩旗串（商业主街/广场）
  (function streetProps(){
    function lamp(x,z){
      pillar(town,'#3a4a5a',x,1.7,z,.09,.16,3.4,8);
      pillar(town,'#3a4a5a',x,3.55,z,.34,.12,.35,8);
      const bulb=gem(town,'#fff3c8',x,3.32,z,.24,.3,.24);
      bulb.material=new T.MeshStandardMaterial({color:'#fff3c8',emissive:'#ffca6a',emissiveIntensity:.85});
      ring(town,'#c9a86a',x,.18,z,.3,.05);
    }
    for(let z=-60;z<=60;z+=10){if(Math.abs(z+24)<4||Math.abs(z-30)<4||Math.abs(z-3)<8)continue;lamp(-3.4,z);lamp(3.4,z+6)}
    for(const z of [-42,-13,19,46])for(let x=-72;x<=72;x+=24){if(Math.abs(x)<6)continue;lamp(x,z-2.4)}
    function planter(x,z){
      box(town,'#c9b896',x,.32,z,2.4,.64,.9);box(town,'#4e7d3c',x,.72,z,2.24,.22,.74);
      for(let i=0;i<16;i++)gem(town,['#f28ab0','#ffd76a','#ffffff','#e86a5a','#c9a8e8'][i%5],
        x-1+rand()*2,.92+rand()*.14,z-.26+rand()*.52,.11,.12,.11);
    }
    for(let z=-54;z<=54;z+=7.5){if(Math.abs(z+24)<4||Math.abs(z-30)<4||Math.abs(z-3)<9)continue;planter(-4.4,z);planter(4.4,z+4.5)}
    // 彩旗串横跨主街
    for(const z of [-18,-6,12,24,42]){
      const pts=[];for(let i=0;i<=14;i++){const u=i/14;pts.push(V(-5+u*10,5.4-Math.sin(u*Math.PI)*.9,z))}
      mesh(town,new T.TubeGeometry(new T.CatmullRomCurve3(pts),20,.03,4,false),'#7a5a3a',0,0,0);
      for(let i=1;i<10;i++){const u=i/10,fx=-5+u*10,fy=5.4-Math.sin(u*Math.PI)*.9;
        const flag=box(town,['#e86a5a','#f2c84b','#5da8d8','#7ec85e','#f28ab0'][i%5],fx,fy-.32,z,.42,.62,.04);
        flag.rotation.z=(rand()-.5)*.24;}
    }
    // 木桶/板条箱/长椅（主街两侧，避开河与广场）
    for(let z=-56;z<=56;z+=8){if(Math.abs(z+24)<5||Math.abs(z-30)<5||Math.abs(z-3)<10)continue;
      const sx=(z/8)%2?5.6:-5.6;
      pillar(town,'#9a6c42',sx,.55,z,.42,.5,1.1,10);ring(town,'#6e4f36',sx,.85,z,.44,.05);ring(town,'#6e4f36',sx,.3,z,.44,.05);
      box(town,'#b08954',-sx,.4,z+3,1.1,.8,1.1);box(town,'#8a6a42',-sx,.82,z+3,1.16,.08,1.16);}
    for(const [bx,bz] of [[-6,-34],[6,-34],[-6,40],[6,40],[-14,3],[14,3]]){
      box(town,'#8a6238',bx,.55,bz,2.6,.14,.8);box(town,'#7a5636',bx-1.1,.28,bz,.16,.55,.7);box(town,'#7a5636',bx+1.1,.28,bz,.16,.55,.7);}
    // 气球簇（广场/商业街，RO 节庆感）
    for(const [bx,bz] of [[-7,-2],[7,10],[-7,14],[8,-14]]){
      box(town,'#8a6a4a',bx,.5,bz,.7,1,.7);
      for(let i=0;i<5;i++){const a=i*1.26,px=bx+Math.cos(a)*.55,pz=bz+Math.sin(a)*.55,py=3.4+(i%3)*.55;
        const bal=gem(town,['#e84a4a','#3fa8e8','#57c84e','#f28ab0','#f2a83b'][i],px,py,pz,.42,.52,.42);
        bal.material=new T.MeshStandardMaterial({color:['#e84a4a','#3fa8e8','#57c84e','#f28ab0','#f2a83b'][i],roughness:.25});
        box(town,'#8a7a62',px,(py+1)/2,pz,.025,py-1,.025);}
    }
  })();
  endBatch(town,'street-props');
  /* ===== 第34轮 NPC 不穿模：统一可走判定 + 绕道步进 =====
     npcWalkable 是 NPC 版 canWalk（不带主角「已在盒内向外逃逸」条款，
     否则 NPC 会借条款穿楼）：城镇双河只走桥、楼房/园林/农田障碍盒
     （含 GLB 真实占地 fitCollider）、空中花园挡墙、城界；野外护城河
     只走流水桥、城墙只穿门洞。npcMove 朝目标步进，受阻按 ±29°/±57°/
     ±92°/±137° 试探绕道，并与主角/灵宠/其他行人保持间距——NPC 绕开
     主角，永不推主角。所有城镇/野外移动型 NPC（行人/动物/恶徒/巡捕/
     野外强盗灵兽/室内宠物）统一走此门控。 */
  let npcObsCache=null;
  function npcObstacles(zone){
    if(!npcObsCache||npcObsCache.len!==obstacles.length)
      npcObsCache={len:obstacles.length,town:obstacles.filter(o=>(o.zone||'town')==='town'),
        wild:obstacles.filter(o=>o.zone==='wild')};
    return zone==='wild'?npcObsCache.wild:npcObsCache.town;
  }
  function npcWalkable(x,z,zone='town'){
    if(zone==='town'){
      if(x>88&&Math.abs(z-3)<3.4)return x<104; // 东城门走廊（恶徒东逃）
      if(Math.abs(x)>92||Math.abs(z)>70)return false;
      if((Math.abs(z+24)<1.3||Math.abs(z-30)<1.3)&&
         ![0,-30,30,-60,60].some(b=>Math.abs(x-b)<1.5))return false; // 双河只走桥
      // 空中花园：NPC 不上高台（terraceBlock 是主角相对穿越判定，
      // 此处用点判定：台体+弧梯带全阻挡，防 NPC 穿挡墙/爬弧梯）
      for(const t of TERRACES)if(isSkyTerrace(t)&&
        Math.hypot(x-t.x,z-t.z)<t.r+2.3)return false;
      if(lakeBlocked(x,z))return false; // 第35轮 NPC 不走湖面（堤道可走）
    }else if(zone==='wild'){
      if(x>-41.2&&x<-35.8&&Math.abs(z)>=2.55)return false; // 护城河只走桥
      if(x>-44.1&&x<-41.9&&Math.abs(z)>=3.05)return false; // 城墙只穿门洞
      if(x<-40&&Math.abs(z)<4)return x>-48;
      if(Math.abs(x)>46||Math.abs(z)>34)return false;
    }else if(zone==='home'){
      if(Math.abs(x)>11||Math.abs(z)>8)return false;
    }
    if(zone==='town'||zone==='wild')
      for(const o of npcObstacles(zone)){
        if(o.ruined||o.gateOff||(o.a&&!(o.a.visible||o.a.userData.replaced)))continue;
        if(Math.abs(x-o.x)<o.w+.45&&Math.abs(z-o.z)<o.d+.45)return false;
      }
    return true;
  }
  window.__npcWalkable=npcWalkable;
  /* 撞人台词随宠物喜欢度分级：低 negative 抱怨 → 高 positive 喜爱。
     pet 为当前灵宠名（云团听听/奶糖布布/青丘西西）。 */
  function bumpLines(lv,pet){
    pet=pet||'灵宠';
    if(lv>=25)return['没事没事，'+pet+'可是我们镇的宝贝！','全镇最喜欢'+pet+'啦，撞一下算什么！','能和'+pet+'打个招呼，今天真荣幸！','小心些，别撞着'+pet+'呀！'];
    if(lv>=20)return[pet+'！我天天盼着见它呢！','撞我没关系，别撞着'+pet+'！','它冲我摇尾巴啦，真可爱！','哎呀，'+pet+'今天好精神！'];
    if(lv>=15)return['能碰见'+pet+'真好，没事没事！','哎哟——看见'+pet+'就不疼了！','我正想看看'+pet+'呢，真巧！','没关系，'+pet+'养得真好！'];
    if(lv>=10)return['哎呀没事，'+pet+'真可爱！','哈哈没关系，摸摸'+pet+'就好！','撞一下不打紧，看在'+pet+'面子上！','小心点呀，'+pet+'都被吓到了。'];
    if(lv>=5)return['哎哟……算了，看在'+pet+'面子上。','小心点走，'+pet+'还挺乖的。','没事没事，下次慢点。','啧……'+pet+'倒是挺可爱的。'];
    return['哎哟！你撞我干嘛！','走路看着点！','再撞我可不客气了！','你故意的吧！','让开让开，赶着去茶堂呢！'];
  }
  window.__bumpLines=bumpLines;
  /* ===== 第37轮 NPC 卡死修复（用户：很多 NPC 卡在一地方动不了）=====
     根因：npcWalkable 是硬门控且无逃逸条款——NPC 一旦落入障碍盒/
     河带/湖面/空中花园盘内（出生压盒、GLB fitCollider 扩盒、被挤入、
     恐慌逃跑落点），每帧小步进（约 .03）仍在盒内，9 个试探方向全被
     拒，moved 恒 0；行人换航点也救不回（位置本身不可走），永久卡死。
     凹角贪心绕行还会原地抖动（moved>0 但无进展）无超时。
     修复三层：
     1) npcPenalty 惩罚函数（0=可走，>0=陷入深度近似：障碍盒出盒距/
        河带岸距/湖面岸距/台盘半径差/城界外距之和）；
     2) npcMove 逃逸步进：当前位置不可走时，允许朝惩罚严格减小的
        方向步进（16 向 × 多步长试探，优先落回可走区）——只出不进，
        不是穿模条款：可走位置仍走原硬门控，绝不主动进盒/下河；
     3) updateAmbient 卡死看门狗：2.5s 窗口位移+朝目标进展双检，
        卡住依次 侧向绕行点 → 换最近可达航点 → 回路线最近可走点，
        动物同理重选圈点/回中心。统计 window.__npcStuckStats。 */
  const npcStuckStats={escapes:0,detours:0,waypointSkips:0,routeResets:0,animalResets:0};
  window.__npcStuckStats=npcStuckStats;
  function npcPenalty(x,z,zone='town'){
    let pen=0;
    if(zone==='town'){
      if(!(x>88&&Math.abs(z-3)<3.4)){
        pen+=Math.max(0,Math.abs(x)-92)+Math.max(0,Math.abs(z)-70);
      }
      for(const rz of[-24,30]){ // 河带：到岸/到桥的较小者
        if(Math.abs(z-rz)<1.3&&![0,-30,30,-60,60].some(b=>Math.abs(x-b)<1.5))
          pen+=Math.min(1.3-Math.abs(z-rz),
            Math.min(...[0,-30,30,-60,60].map(b=>Math.abs(x-b)-1.5))+0.001);
      }
      for(const t of TERRACES)if(isSkyTerrace(t)){
        const d=Math.hypot(x-t.x,z-t.z);
        if(d<t.r+2.3)pen+=(t.r+2.3-d);
      }
      if(lakeBlocked(x,z)){ // 湖面：椭圆近似岸距（sqrt(q) 径向比例）
        const q=lakeQ(x,z);
        pen+=Math.max(.05,(1-Math.sqrt(Math.max(0,q)))*6);
      }
    }else if(zone==='wild'){
      pen+=Math.max(0,Math.abs(x)-46)+Math.max(0,Math.abs(z)-34);
      if(x>-41.2&&x<-35.8&&Math.abs(z)>=2.55)pen+=Math.min(x+41.2,-35.8-x,Math.abs(z)-2.55+.1);
      if(x>-44.1&&x<-41.9&&Math.abs(z)>=3.05)pen+=Math.min(x+44.1,-41.9-x,Math.abs(z)-3.05+.1);
    }else if(zone==='home'){
      pen+=Math.max(0,Math.abs(x)-11)+Math.max(0,Math.abs(z)-8);
    }
    if(zone==='town'||zone==='wild')
      for(const o of npcObstacles(zone)){
        if(o.ruined||o.gateOff||(o.a&&!(o.a.visible||o.a.userData.replaced)))continue;
        const ex=o.w+.45-Math.abs(x-o.x),ez=o.d+.45-Math.abs(z-o.z);
        if(ex>0&&ez>0)pen+=Math.min(ex,ez); // 出盒最短距
      }
    return pen;
  }
  window.__npcPenalty=npcPenalty;
  /* 朝 (tx,tz) 步进一帧：硬门控 + 绕道试探 + 与主角/灵宠间距；
     当前位置不可走时走逃逸步进（惩罚严格减小）。返回实际移动距离。 */
  function npcMove(a,tx,tz,dt,speed,zone='town',avoid=true){
    const px=a.position.x,pz=a.position.z;
    let dx=tx-px,dz=tz-pz;const dist=Math.hypot(dx,dz);
    if(dist<.05)return 0;
    dx/=dist;dz/=dist;
    const curPen=npcPenalty(px,pz,zone);
    if(curPen>0){ // 逃逸：16 向 × 步长阶梯，选惩罚最小（并列取朝目标者）
      let best=null,bestPen=curPen-1e-4,bestScore=1e9;
      for(let k=0;k<16;k++){
        const ang=k*Math.PI/8,c=Math.cos(ang),sn=Math.sin(ang);
        for(const len of[Math.max(speed*dt,.12),.3,.55,.9]){
          const nx=px+c*len,nz=pz+sn*len;
          const pen=npcPenalty(nx,nz,zone);
          const score=pen*10+Math.hypot(tx-nx,tz-nz)*.15+len*1.2; // 步长重罚：优先小步脱困不瞬移
          if(pen<bestPen-1e-4||(pen<curPen&&score<bestScore&&pen<=bestPen+1e-4)){
            if(pen<bestPen)bestPen=pen;
            bestScore=score;best=[nx,nz];
          }
        }
      }
      if(best){
        a.position.x=best[0];a.position.z=best[1];
        const mx=best[0]-px,mz=best[1]-pz,moved=Math.hypot(mx,mz);
        if(moved>.01)a.rotation.y=turnToward(a.rotation.y,Math.atan2(mx,mz),dt*7);
        npcStuckStats.escapes++;
        return moved;
      }
      return 0;
    }
    if(avoid&&zone==='town'&&hero){ // 绕开主角与灵宠：近身强排斥，NPC 让路不推人
      for(const o of [hero,fox]){
        if(!o||o===a)continue;
        const ox=px-o.position.x,oz=pz-o.position.z,od=Math.hypot(ox,oz);
        if(od<1.9&&od>.01){const k=(1.9-od)*1.6;dx+=ox/od*k;dz+=oz/od*k}
      }
      const l=Math.hypot(dx,dz);if(l>0){dx/=l;dz/=l}
    }
    const step=Math.min(speed*dt,dist);
    /* 贴墙绕行侧向锁定（第37轮）：直行受阻时锁定一侧滑行绕过障碍，
       防拐角两步振荡（北滑一步→东南回一步，原地打转实测卡死）。
       直行恢复可走满 1.5s 才解锁，防边缘反复横跳换侧。 */
    const directOk=npcWalkable(px+dx*step,pz+dz*step,zone);
    if(directOk){
      a.userData.__wallClearT=(a.userData.__wallClearT||0)+dt;
      if(a.userData.__wallClearT>1.5)a.userData.__wallSide=0;
    }else{
      a.userData.__wallClearT=0;
      if(!a.userData.__wallSide){
        // 选先能滑行的一侧（±57° 试探），都行选朝目标距离小者
        let bs=0,bScore=1e9;
        for(const side of[1,-1]){
          const c=Math.cos(side),sn=Math.sin(side);
          const nx=px+(dx*c-dz*sn)*step,nz=pz+(dx*sn+dz*c)*step;
          if(!npcWalkable(nx,nz,zone))continue;
          const sc=Math.hypot(tx-nx,tz-nz);
          if(sc<bScore){bScore=sc;bs=side}
        }
        a.userData.__wallSide=bs||1;
      }
    }
    const wallSide=directOk?0:(a.userData.__wallSide||0);
    let best=null,bestScore=1e9;
    for(const ang of [0,.5,-.5,1,-1,1.6,-1.6,2.4,-2.4,3,-3]){
      if(wallSide&&ang!==0&&Math.sign(ang)!==wallSide)continue; // 锁定侧滑行
      const c=Math.cos(ang),sn=Math.sin(ang);
      const hx=dx*c-dz*sn,hz=dx*sn+dz*c;
      const nx=px+hx*step,nz=pz+hz*step;
      if(!npcWalkable(nx,nz,zone))continue;
      if(avoid&&zone==='town'&&hero&&Math.hypot(nx-hero.position.x,nz-hero.position.z)<.8&&
         Math.hypot(px-hero.position.x,pz-hero.position.z)>=.8)continue; // 不主动贴上主角
      // 航向惯性：偏好延续当前朝向，防拐角/迎面时左右抖动原地打转
      let hd=Math.atan2(hx,hz)-a.rotation.y;
      hd=Math.atan2(Math.sin(hd),Math.cos(hd));
      const score=Math.hypot(tx-nx,tz-nz)+Math.abs(ang)*.35+Math.abs(hd)*.3;
      if(score<bestScore){bestScore=score;best=[nx,nz]}
    }
    if(!best&&wallSide){a.userData.__wallSide=-wallSide;return 0} // 锁定侧全堵：换侧重试
    if(!best)return 0;
    a.position.x=best[0];a.position.z=best[1];
    const mx=best[0]-px,mz=best[1]-pz,moved=Math.hypot(mx,mz);
    if(moved>dt*.2)a.rotation.y=turnToward(a.rotation.y,Math.atan2(mx,mz),dt*7);
    return moved;
  }
  window.__npcMove=npcMove;
  /* 卡死看门狗（行人）：每 2.5s 结算窗口——位移<.35 且朝当前目标
     距离未缩短 .3 以上判卡死（暂停/逃跑期不计）。升级处置：
     1 侧向绕行点（垂直目标方向 ±3.2，可走校验，左右交替）；
     窗口 1.8s、位移≥1.0 或朝目标缩短≥.8 才算进展（拐角蠕动
     .35/2.5s 的旧阈值永不升级，是实测卡死主因）；
     2 换航点（选距当前位置最近且可走的航点，跳过卡住目标）；
     3 回路线（移到路线段上最近可走采样点，最后手段，距离通常<8）。
     处置后重置窗口，绝不长期原地不动。 */
  function walkerWatchdog(w,dt,tx,tz){
    if(w.pause>0||w.fleeT>0){w.stuckT=0;w.stuckX=w.a.position.x;w.stuckZ=w.a.position.z;
      w.stuckD=Math.hypot(tx-w.a.position.x,tz-w.a.position.z);return}
    if(w.stuckT===undefined){w.stuckT=0;w.stuckX=w.a.position.x;w.stuckZ=w.a.position.z;
      w.stuckD=Math.hypot(tx-w.a.position.x,tz-w.a.position.z);w.stuckLevel=0;return}
    w.stuckT+=dt;
    if(w.stuckT<1.8)return;
    const px=w.a.position.x,pz=w.a.position.z;
    const disp=Math.hypot(px-w.stuckX,pz-w.stuckZ);
    const dNow=Math.hypot(tx-px,tz-pz);
    const progressed=disp>=1.0||(w.stuckD-dNow)>=.8||dNow<1.2;
    w.stuckT=0;w.stuckX=px;w.stuckZ=pz;w.stuckD=dNow;
    if(progressed){w.stuckLevel=0;return}
    w.stuckLevel=(w.stuckLevel||0)+1;
    if(w.stuckLevel===1){ // 侧向绕行
      const dx=tx-px,dz=tz-pz,dl=Math.hypot(dx,dz)||1;
      for(const side of[(w.stuckSide=-(w.stuckSide||1)),-w.stuckSide]){
        const ddx=px-dz/dl*3.2*side+dx/dl*.8,ddz=pz+dx/dl*3.2*side+dz/dl*.8;
        if(npcWalkable(ddx,ddz,'town')){w.detour={x:ddx,z:ddz,t:4};
          npcStuckStats.detours++;return}
      }
      w.stuckLevel=2; // 两侧都不可走，直接升级换航点
    }
    if(w.stuckLevel===2){ // 换最近可达航点（排除当前目标航点）
      let bi=-1,bd=1e9;
      w.route.forEach(([rx,rz],i)=>{
        if(i===w.wp)return;
        if(!npcWalkable(rx,rz,'town'))return;
        const d=Math.hypot(rx-px,rz-pz);
        if(d<bd){bd=d;bi=i}});
      if(bi>=0){w.wp=bi;w.detour=null;npcStuckStats.waypointSkips++;return}
      w.stuckLevel=3;
    }
    // 回路线最近可走采样点（沿各段采样，取离当前位置最近者）
    let bx=null,bz=null,bd=1e9;
    for(let i=0;i<w.route.length;i++){
      const [x1,z1]=w.route[i],[x2,z2]=w.route[(i+1)%w.route.length];
      const segLen=Math.hypot(x2-x1,z2-z1),steps=Math.max(2,Math.ceil(segLen/1.2));
      for(let k=0;k<=steps;k++){
        const sx=x1+(x2-x1)*k/steps,sz=z1+(z2-z1)*k/steps;
        if(!npcWalkable(sx,sz,'town'))continue;
        const d=Math.hypot(sx-px,sz-pz);
        if(d<bd){bd=d;bx=sx;bz=sz;w.wp=(i+1)%w.route.length}
      }
    }
    if(bx!==null){w.a.position.x=bx;w.a.position.z=bz;w.detour=null;
      w.stuckX=bx;w.stuckZ=bz;npcStuckStats.routeResets++}
    w.stuckLevel=0;
  }
  // 环境 NPC：街道行人（非主角模型）、长椅静坐、散步小动物、洞天陪伴
  const ambient=[];
  const npcPals=['npcHanfu','npcLotus','heroM','npcSage','npcHanfu2','npcHanfu','npcLotus','npcSage'],pick=arr=>arr[Math.floor(rand()*arr.length)]; // 第23轮 heroF2 主角造型禁 NPC，换 heroM 道士
  /* 第34轮 NPC 寻路：旧直线路线 x=24/-36/8 穿河（非桥）、穿楼且移动
     无碰撞门控。改道路网航点环：纵路 x=±30/±60/主街±3.5 过河只走
     桥（桥 x=0,±30,±60），横路 z=-60/-42/-13/3/19/46/62；移动一律
     过 npcWalkable 硬门控（河/楼/台地挡墙），受阻自动绕道。 */
  const walkerRoutes=[
    [[3.5,-13],[30,-13],[30,19],[3.5,19]],
    [[-30,-42],[30,-42],[30,-13],[-30,-13]],
    [[-60,3],[60,3],[60,46],[-60,46]],
    [[3.5,-60],[3.5,-28],[0,-24],[3.5,-20],[3.5,26],[0,30],[3.5,34],[3.5,62],
     [-3.5,62],[-3.5,34],[0,30],[-3.5,26],[-3.5,-20],[0,-24],[-3.5,-28],[-3.5,-60]], // 主街过河漏斗到桥心 x=0
    [[-60,-60],[60,-60],[60,-42],[-60,-42]],
    [[-60,46],[60,46],[60,62],[-60,62]],
    [[-30,-60],[-30,46],[-60,46],[-60,-60]],
    [[30,-60],[60,-60],[60,46],[30,46]],
    [[-80,3],[-30,3],[-30,-42],[-60,-42],[-60,3]], // 西湖堤道口（湖心亭不巡逻）
    [[84,3],[60,3],[60,-42],[30,-42],[30,3]],
    [[-30,19],[30,19],[30,46],[-30,46]],
    [[-60,-13],[60,-13],[60,19],[-60,19]]];
  window.__walkerRoutes=walkerRoutes;
  Array.from({length:(window.GAME_CONFIG||{}).npcWalkers||12},(_,i)=>walkerRoutes[i%walkerRoutes.length]).forEach(route=>{
    const pal=pick(npcPals),a=person(town,pal);
    a.userData.walkClip=pal==='npcHanfu'?pick(['walk','walk2']):'walk'; // 第31轮 npcHanfu2 只用 walk（walk2 语义未验，疑似倒走 clip）
    a.userData.idleClip=pick(['idle','idle2','idle3']);
    const seg=Math.floor(rand()*route.length),[ax,az]=route[seg],[bx,bz]=route[(seg+1)%route.length],tt=rand();
    let sx=ax+(bx-ax)*tt,sz=az+(bz-az)*tt;
    if(!npcWalkable(sx,sz,'town')){sx=ax;sz=az} // 航点本身在路上，段上偶压障碍时回航点
    a.position.set(sx,terraceGroundAt(sx,sz),sz);
    ambient.push({a,kind:'walker',route,wp:(seg+1)%route.length,dir:1,
      speedU:1.5+rand()*.7,px:sx,pz:sz});
  });
  for(const [x,z,pal,ic] of [[6,8.5,'npcHanfu','sit'],[-6,8.5,'npcLotus','sit']]){
    const gy=terraceGroundAt(x,z); // 广场台地台面高：长椅+静坐者整体落台面，不被台面埋住
    box(town,'#8a6238',x,gy+.55,z,2.6,.14,.8);box(town,'#7a5636',x-1.1,gy+.28,z,.16,.55,.7);box(town,'#7a5636',x+1.1,gy+.28,z,.16,.55,.7);
    box(town,'#8a6238',x,gy+1.05,z-.42,2.6,.5,.1);
    const a=person(town,pal);a.position.set(x,gy+.08,z+.1);a.rotation.y=0;a.userData.idleClip=ic;ambient.push({a,kind:'sitter'});
  }
  const animalSpots=[[10,-8],[-14,6],[20,12],[-24,-12],[34,6],[-8,16],[-45,8],[52,-8],[-58,52]];
  Array.from({length:(window.GAME_CONFIG||{}).streetAnimals||9},(_,i)=>{const p=animalSpots[i%animalSpots.length];return[p[0]+Math.floor(i/animalSpots.length)*4,p[1]+Math.floor(i/animalSpots.length)*3]}).forEach(([x,z])=>{
    const k=pick(['cat','fox','dog','ember','cat']),a=creature(town,k);a.scale.setScalar(.75+rand()*.2); // 第23轮 panda 无 mesh，街道动物换 cat
    a.userData.idleClip=pick(['idle','idle2','sajiao']);
    a.position.set(x,terraceGroundAt(x,z),z);
    if(!npcWalkable(x,z,'town'))for(let rr=.8;rr<6;rr+=.8){let done=false;
      for(let aa=0;aa<6.28;aa+=.52){const nx=x+Math.cos(aa)*rr,nz=z+Math.sin(aa)*rr;
        if(npcWalkable(nx,nz,'town')){a.position.set(nx,terraceGroundAt(nx,nz),nz);done=true;break}}
      if(done)break}
    ambient.push({a,kind:'animal',animalKind:k,cx:a.position.x,cz:a.position.z,r:2.2+rand()*1.8,ph:rand()*6.28,sp:.25+rand()*.2});
  });
  /* 第29轮 某户人家宠物：5 只 mesh 小动物守在自家院边（听松居猫/临溪
     小筑犬/南街民居猫/归心居犬/栖云轩小灵狐），小半径院内溜达、idle
     变体轮换、可左键轻抚（ambient animal 同路）。点位避门洞/井字路/
     河岸带/银杏大道走廊，障碍推离同街道动物。 */
  for(const [homeName,k,x,z] of [['听松居','cat',-41.8,52.5],['临溪小筑','dog',41.8,40.5],
      ['南街民居','cat',-20.8,42.5],['归心居','dog',-39.8,-30.5],['栖云轩','ember',27.8,10.5]]){
    const a=creature(town,k);a.scale.setScalar(.72+rand()*.14);
    a.userData.homeName=homeName;a.userData.idleClip=pick(['idle','idle2','sajiao']);
    a.position.set(x,terraceGroundAt(x,z),z);
    ambient.push({a,kind:'animal',animalKind:k,homeName,cx:x,cz:z,r:1.1+rand()*.5,
      ph:rand()*6.28,sp:.3+rand()*.18});
  }
  window.__ambient=ambient; // 诊断暴露（街道/院宠审计）
  /* 第38轮 后院动物构成定版：只出现云团听听(狗)/奶糖布布(猫)/
     青丘西西(狐) + 额外一只小熊猫，移除多余的狗与随机陪伴池。
     三宠 breed 与 game.js breeds 下标一致；小熊猫 breed=-1、
     selectable=false，只陪伴不可选作出战（选宠弹窗仍只有三宠）。
     随行宠召唤时其 companion 本体隐藏（syncCompanionVisibility），
     后院可见动物恒为四只，不出现两只听听。idle 变化：mesh 三宠
     clip 轮换（animateActor idleRotate），小熊猫程序三式轮换。 */
  const companions=[];window.__companions=companions;
  const COMPANION_DEFS=[
    {name:'云团听听',short:'听听',kind:'dog',breed:1,x:14,z:4},
    {name:'奶糖布布',short:'布布',kind:'cat',breed:2,x:-4,z:8},
    {name:'青丘西西',short:'西西',kind:'fox',breed:0,x:4,z:-9},
    {name:'小熊猫',short:'小熊猫',kind:'ember',breed:-1,x:-18,z:10} // 第41轮 无小熊猫 GLB，用现有 ember mesh 替代，禁止程序模型,
  ];
  for(const def of COMPANION_DEFS){
    const a=creature(home,def.kind);a.scale.setScalar(.85);a.position.set(def.x,0,def.z);
    a.userData.idleClip=pick(['idle','idle2','sajiao']);
    a.userData.companionName=def.name;
    companions.push({a,animalKind:def.kind,name:def.name,short:def.short,
      breed:def.breed,selectable:def.breed>=0,ph:rand()*6.28});
  }
  window.__backyardAnimals=()=>companions.map(c=>({name:c.name,kind:c.animalKind,
    breed:c.breed,selectable:c.selectable,visible:c.a.visible,
    mesh:!!c.a.userData.mixer,procedural:!!c.a.userData.__procedural,
    bodyVisible:c.a.userData.body?c.a.userData.body.visible:null,
    x:+c.a.position.x.toFixed(1),z:+c.a.position.z.toFixed(1)}));
  function syncCompanionVisibility(){
    for(const c of companions)
      c.a.visible=!(following&&c.breed>=0&&c.breed===petColor);
  }
  window.__syncCompanionVisibility=syncCompanionVisibility;
  function curseBubble(actor,text){
    const c=document.createElement('canvas');c.width=512;c.height=128;
    const g=c.getContext('2d');g.fillStyle='rgba(255,252,244,.95)';
    g.beginPath();g.roundRect(6,6,500,92,26);g.fill();
    g.beginPath();g.moveTo(236,98);g.lineTo(256,124);g.lineTo(276,98);g.fill();
    g.fillStyle='#5a3a2a';g.font='bold 40px sans-serif';g.textAlign='center';
    g.fillText(text,256,64);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    // 第50轮 气泡置顶：depthTest 关+renderOrder 最高，灯笼/建筑不再遮挡穿插
    const sp=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,depthTest:false}));
    sp.renderOrder=999;
    sp.scale.set(3.4,.85,1);sp.position.set(0,3.6,0);actor.add(sp);
    setTimeout(()=>{actor.remove(sp);tex.dispose()},2600);
  }
  /* 第31轮 破坏恐慌：开始拆房时附近镇民吓得四处跑+喊报官气泡；
     屋里主人若在镇上可见亦然。逃跑 3.2s 后恢复巡逻。 */
  let lastPanic=null;window.__panicAudit=()=>lastPanic;
  function panicAt(x,z){
    const lines=['报官！有人拆房！','快跑！房子要塌了！','救命啊！报官报官！','拆房啦！巡捕快来！','天哪！有人砸店！快报官！'];
    let fled=0,shouted=0;
    for(const w of ambient){
      if(w.kind!=='walker')continue;
      const dx=w.a.position.x-x,dz=w.a.position.z-z,d=Math.hypot(dx,dz);
      if(d>20)continue;
      w.fleeT=3.2;w.fleeDx=d>.1?dx/d:(rand()-.5);w.fleeDz=d>.1?dz/d:(rand()-.5);
      w.pause=0;fled++;
      if(shouted<4&&d<15){curseBubble(w.a,lines[Math.floor(rand()*lines.length)]);shouted++}
    }
    lastPanic={x,z,fled,shouted,at:clock};
    return lastPanic;
  }
  window.__panicAt=panicAt;
  let townObstaclesCache=null;
  function updateAmbient(dt){
    // 第15轮 realm 门控：街道行人/动物只在城镇更新（原室内/野外/洞天也逐帧
    // 跑障碍推离+mixer，纯浪费）；洞天伙伴仍在 home 更新（下方）
    if(realm==='town'){
     /* 第30轮 城镇 NPC/动物远距剔除：>76 隐藏+跳 mixer（雾 82 起、
        屏高占比 <4%），<70 恢复（迟滞防闪）；逻辑位置照常更新，
        走近即现。观景鸟瞰时街道生活在镜头下，剔除半径放宽至 130。 */
     if((frameNo%15)===0)for(const w of ambient){
       const d=Math.hypot(camera.position.x-w.a.position.x,camera.position.z-w.a.position.z);
       const lim=vista?130:76;
       if(w.a.userData.__farCulled){if(d<lim-6){w.a.userData.__farCulled=false;w.a.visible=true}}
       else if(d>lim){w.a.userData.__farCulled=true;w.a.visible=false}
     }
     // 第19轮：others 数组原每 walker 每帧 filter/map/spread 分配，
     // obstacles 原每 walker 全表扫（含异 zone）；现每帧预构建一次、
     // town 障碍按长度缓存（地皮建房新增时自动重建）
     if(!townObstaclesCache||townObstaclesCache.len!==obstacles.length)
       townObstaclesCache={len:obstacles.length,list:obstacles.filter(o=>o.zone==='town')};
     for(const w of ambient){
      if(w.kind==='walker'){
        if(w.curseCd>0)w.curseCd-=dt;
        if(w.bumpCd>0)w.bumpCd-=dt;
        if(w.fleeT>0){w.fleeT-=dt; // 恐慌逃跑：门控步进，不穿河不穿楼
          npcMove(w.a,w.a.position.x+w.fleeDx*6,w.a.position.z+w.fleeDz*6,dt,4.6,'town');
          w.px=w.a.position.x;w.pz=w.a.position.z;
          w.a.position.y=terraceGroundAt(w.a.position.x,w.a.position.z);
          animateActor(w.a,1,clock);continue}
        if(w.pause>0){w.pause-=dt;animateActor(w.a,0,clock);
          w.a.position.y=terraceGroundAt(w.a.position.x,w.a.position.z);continue}
        /* 第34轮 航点巡逻+绕道：目标=当前航点（撞人后先走 detour 绕行点）；
           与其他行人近身偶尔抱怨并各自绕行，不再推挤/穿模。 */
        let tx,tz;
        if(w.detour){tx=w.detour.x;tz=w.detour.z;
          if(Math.hypot(tx-w.a.position.x,tz-w.a.position.z)<.6||(w.detour.t-=dt)<=0)w.detour=null;}
        if(!w.detour){[tx,tz]=w.route[w.wp];
          if(Math.hypot(tx-w.a.position.x,tz-w.a.position.z)<.8){
            w.wp=(w.wp+1)%w.route.length;[tx,tz]=w.route[w.wp];}}
        // 行人互避：近身排斥改目标点（抱怨保留，台词随喜欢度）
        for(const o of ambient){if(o===w||o.kind!=='walker')continue;
          const dx=w.a.position.x-o.a.position.x,dz=w.a.position.z-o.a.position.z,d=Math.hypot(dx,dz);
          if(d<1.15&&d>.01){
            if(rand()<.01&&!w.curseCd){w.curseCd=8;w.pause=1.2;
              const lv=bindings.loveLevel?bindings.loveLevel():1;
              const lines=bumpLines(lv,bindings.petName?bindings.petName():'灵宠');
              curseBubble(w.a,lines[Math.floor(rand()*lines.length)]);}
            tx+=dx/d*1.6;tz+=dz/d*1.6;}}
        const moved=npcMove(w.a,tx,tz,dt,w.speedU||1.8,'town');
        walkerWatchdog(w,dt,tx,tz); // 第37轮 卡死看门狗（绕行→换航点→回路线）
        w.px=w.a.position.x;w.pz=w.a.position.z;
        w.a.position.y=terraceGroundAt(w.px,w.pz);
        animateActor(w.a,moved>.001?.45:0,clock);
      }else if(w.kind==='animal'){
        const moving=Math.sin(clock*.35+w.ph)>-0.2;
        if(moving)w.ph+=dt*w.sp*(w.phDir||1);
        const tx=w.cx+Math.cos(w.ph)*w.r,tz=w.cz+Math.sin(w.ph)*w.r*.7;
        if(w.a.position.x===0&&w.a.position.z===0)w.a.position.set(w.cx,0,w.cz);
        const moved=moving?npcMove(w.a,tx,tz,dt,1.7,'town'):0;
        if(moving&&!moved){ // 圈点压建筑/河岸：反向绕圈（带冷却防逐帧翻转抖动）
          if(clock-(w.flipAt||-9)>1.2){w.phDir=-(w.phDir||1);w.flipAt=clock}}
        // 第37轮 动物卡死看门狗：3s 位移<.3 则重选可走圈点，皆不可走回中心
        if(moving){
          if(w.stuckT===undefined){w.stuckT=0;w.stuckX=w.a.position.x;w.stuckZ=w.a.position.z}
          w.stuckT+=dt;
          if(w.stuckT>=3){
            const disp=Math.hypot(w.a.position.x-w.stuckX,w.a.position.z-w.stuckZ);
            w.stuckT=0;w.stuckX=w.a.position.x;w.stuckZ=w.a.position.z;
            if(disp<.3){
              let found=false;
              for(let k=0;k<12;k++){const ph2=w.ph+k*Math.PI/6;
                const cx2=w.cx+Math.cos(ph2)*w.r,cz2=w.cz+Math.sin(ph2)*w.r*.7;
                if(npcWalkable(cx2,cz2,'town')){w.ph=ph2;found=true;break}}
              if(!found&&npcWalkable(w.cx,w.cz,'town')){
                w.a.position.x=w.cx;w.a.position.z=w.cz}
              else if(!found){w.cx=w.a.position.x;w.cz=w.a.position.z}
              npcStuckStats.animalResets++;
            }
          }
        }
        w.a.position.y=terraceGroundAt(w.a.position.x,w.a.position.z);
        animateActor(w.a,moved>.001?.5:0,clock);
      }else animateActor(w.a,0,clock);
    }}
    if(realm==='home'){
      for(const c of companions){
        c.t=(c.t||0)-dt;
        if(c.t<=0){
          const roll=rand();
          c.state=roll<.3?'chase':roll<.55?'wander':roll<.7?'sleep':roll<.85?'sajiao':'play';
          c.t=2.5+rand()*4;
          c.tx=(rand()*16-8);c.tz=(rand()*12-6);
          c.target=companions[Math.floor(rand()*companions.length)];
          if(c.state==='sajiao'){c.tx=hero.position.x+(rand()*2-1);c.tz=hero.position.z+1.6}
        }
        let step=0;
        if(c.state==='sleep'){c.a.userData.idleClip=c.animalKind==='cat'?'shuijiao':'sajiao';c.a.userData.idleHold=clock+1}
        else if(c.state==='sajiao'&&Math.hypot(c.tx-c.a.position.x,c.tz-c.a.position.z)<.8){c.a.userData.idleClip='sajiao';c.a.userData.idleHold=clock+1;c.a.rotation.y=Math.atan2(hero.position.x-c.a.position.x,hero.position.z-c.a.position.z)}
        else{
          if(c.state==='chase'&&c.target&&c.target!==c){c.tx=c.target.a.position.x;c.tz=c.target.a.position.z}
          const dx=c.tx-c.a.position.x,dz=c.tz-c.a.position.z,dist=Math.hypot(dx,dz);
          if(dist>.7){c.a.rotation.y=Math.atan2(dx,dz);const sp=c.state==='chase'||c.state==='play'?3.4:1.8;c.a.position.x+=dx/dist*sp*dt;c.a.position.z+=dz/dist*sp*dt;step=sp>2.5?.85:.45}
          else if(c.state==='play'){c.a.userData.idleClip='sajiao';c.a.userData.idleHold=clock+1}
        }
        animateActor(c.a,step,clock);
      }
    }
  }
  window.__updateAmbient=updateAmbient; // 深测长时间模拟 NPC 移动不卡死
  const map=document.getElementById('map'),mc=map.getContext('2d');
  function mini(){
    // 第33轮：主体小地图=新城镇地图（game.js drawTownMap），点击展开大地图
    if(window.__drawTownMap){window.__drawTownMap(map,false);return}
    mc.clearRect(0,0,map.width,map.height);mc.fillStyle='#a8dc8e';mc.fillRect(0,0,map.width,map.height);
  }
  let frameNo=0,labelRect=null;const labelV=new T.Vector3();
  function updateWorld(dt,t){for(const fn of animators){
      if(fn.realm&&fn.realm!==realm)continue;
      if(fn.every&&(frameNo+(fn.phase||0))%fn.every)continue;
      fn(t);}
    const pos=hero.position,openDialog=document.querySelector('dialog[open]');let dx=0,dz=0;
    if(trailer){ // 第48轮 trailer 过场：输入锁定，自动播放
      for(const {el} of labels)el.hidden=true;
      updateTrailer(dt,t);
      if((miniTick=(miniTick+1)%5)===0)mini();
      return;
    }
    if(vista){ // 观景期：主角/灵宠原地 idle、标签全隐、相机走巡游曲线
      animateActor(hero,0,t);animateActor(fox,.1,t);
      for(const {el} of labels)el.hidden=true;
      updateVista(dt);
      if((miniTick=(miniTick+1)%5)===0)mini();
      return;
    }
    if(introWalk){ // 第47轮 引导开场：女主+听听东门入城沿银杏大道步行，输入锁定
      for(const {el} of labels)el.hidden=true;
      updateIntroWalk(dt,t);
      if((miniTick=(miniTick+1)%5)===0)mini();
      return;
    }
    if(!busy&&!openDialog){ // 第19轮 免 Set 分配：直接查 keys/held
      const has=k=>keys.has(k)||[...held.values()].includes(k);
      dx=Number(has('d'))-Number(has('a'));dz=Number(has('s'))-Number(has('w'));
      if(!dx&&!dz&&targetPosition){dx=targetPosition.x-pos.x;dz=targetPosition.z-pos.z;if(Math.hypot(dx,dz)<.22){dx=dz=0;targetPosition=null}}}
    const len=Math.hypot(dx,dz);if(len){dx=dx/len*dt*6;dz=dz/len*dt*6;const oldX=pos.x,oldZ=pos.z;if(canWalk(pos.x+dx,pos.z))pos.x+=dx;if(canWalk(pos.x,pos.z+dz))pos.z+=dz;if(pos.x===oldX&&pos.z===oldZ)targetPosition=null;playerAngle=Math.atan2(dx,dz)}
    if(realm==='town'&&pos.x>100&&Math.abs(pos.z-3)<3.4&&bindings.exitTown){bindings.exitTown();return}
    if(realm==='wild'&&pos.x<-44&&Math.abs(pos.z)<4&&bindings.enterTown){bindings.enterTown();return}
    /* 第34轮 主角撞人：NPC 不再推着主角走（原逐帧把主角推到 1.05 外）。
       保留抱怨对话（台词随宠物喜欢度 negative→positive），NPC 停步
       说话后绕道行走（detour 侧向绕行点）；喜欢度<10 时连撞 3 次仍
       触发战斗，喜欢度高时镇民只会笑着让路、不再动手。主角位置不动。 */
    if(realm==='town')for(const w of ambient){if(w.kind!=='walker')continue;
      const dx=pos.x-w.a.position.x,dz=pos.z-w.a.position.z,dist=Math.hypot(dx,dz);
      if(dist<1.05&&dist>.01&&!w.bumpCd){
        w.bumpCd=2.5;w.bumps=(w.bumps||0)+1;w.pause=1.3;
        const lv=bindings.loveLevel?bindings.loveLevel():1;
        const pet=bindings.petName?bindings.petName():'灵宠';
        const fight=lv<10&&w.bumps>=3;
        const lines=bumpLines(lv,pet);
        curseBubble(w.a,fight?'忍无可忍！来战！':lines[Math.floor(rand()*lines.length)]);
        w.lastBump={lv,pet,fight,at:clock};window.__lastBump=w.lastBump;
        // 绕道：朝主角侧后方绕行（垂直于连线方向，选可走一侧）
        const ux=dx/dist,uz=dz/dist;
        for(const side of [1,-1]){
          const ddx=w.a.position.x-ux*1.2-uz*2.4*side,ddz=w.a.position.z-uz*1.2+ux*2.4*side;
          if(npcWalkable(ddx,ddz,'town')){w.detour={x:ddx,z:ddz,t:3.5};break}
        }
        if(fight){w.bumps=0;bindings.npcFight&&bindings.npcFight()}
        else if(lv>=10)w.bumps=0;
      }
    }
    let ground=realm==='town'&&(Math.abs(pos.z+24)<1.8||Math.abs(pos.z-30)<1.8)?.24:0;
    // 高台高度：低台地全向径向平滑升降；空中花园只沿弧梯剖面升高
    if(realm==='town')ground=Math.max(ground,terraceGroundAt(pos.x,pos.z));
    // 第28轮 室内楼层高度：楼梯剖面/二楼回廊/正房台基（curY 区分回廊上下）
    if(homes.has(realm))ground=interiorGroundAt(realm,pos.x,pos.z,pos.y);
    pos.y+=(ground-pos.y)*Math.min(1,dt*(homes.has(realm)?16:7));hero.rotation.y=playerAngle;animateActor(hero,len?1:0,t);
    const dest=pos.clone().add(V(Math.cos(playerAngle)*1.35-Math.sin(playerAngle)*.5,0,-Math.sin(playerAngle)*1.35-Math.cos(playerAngle)*.5));const delta=dest.sub(fox.position);
    if(delta.length()>.2&&!busy&&!frisbeeAnim){petAngle=Math.atan2(delta.x,delta.z);fox.position.addScaledVector(delta,Math.min(1,dt*3.5));fox.position.y=pos.y;fox.rotation.y=petAngle}animateActor(fox,len?1:.1,t);updateKitchenAnim(dt,t);
    const off=homes.has(realm)&&realm!=='playerInside'?V(7.6,10.8,12.6):V(4.6,11.5,13.5); // 第41轮 小家相机同野外/后院大地图
    const cam=pos.clone().add(off);camera.position.lerp(cam,1-Math.exp(-dt*8));camera.lookAt(pos.x,pos.y+1,pos.z-1.9); // 楼上/台地相机视点随高度
    // 第19轮 标签循环优化：rect 每 30 帧刷新（原每帧 getBoundingClientRect
    // 强制布局）、door/foe/job 先距筛再投影、broken 走帧缓存集合、向量复用
    if(frameNo%30===0||!labelRect)labelRect=canvas.getBoundingClientRect();
    {const bs=brokenSet();
     for(const {m,el} of labels){
      if(m.zone!==realm){el.hidden=true;continue} // 第15轮：异 realm 标签不做投影
      if((m.id.startsWith('door:')||m.id.startsWith('foe')||m.id==='job')&&
         Math.hypot(pos.x-m.x,pos.z-m.z)>9.5){el.hidden=true;continue}
      if(isBrokenId(m.id,bs)){el.hidden=true;continue}
      const v=labelV.set(m.x,m.y,m.z).project(camera);
      el.hidden=Math.abs(v.x)>.9||Math.abs(v.y)>.88||v.z>1;
      if(!el.hidden){el.style.left=(v.x*.5+.5)*labelRect.width+'px';el.style.top=(.5-v.y*.5)*labelRect.height+'px'}}}
    const near=nearby();if(guide!==near?.id){guide=near?.id;bindings.near(near)}
    if((miniTick=(miniTick+1)%5)===0)mini(); // 小地图 12fps 足够（原每帧全量重绘）
  }
  const friends=new Map();
  function appearance(actor,gender){actor.userData.setPalette(gender==='女'?'heroF2':'heroM')}
  function peers(list,messages){
    for(const [id,v] of friends){if(!list.some(q=>q.id===id)){scene.remove(v.actor,v.pet);v.label.remove();friends.delete(id)}}
    for(const q of list){
      let v=friends.get(q.id);if(!v){const actor=person(scene);appearance(actor,q.gender);const pet=creature(scene,breeds[q.breed].kind);
        const label=document.createElement('div');label.className='peerLabel';canvas.parentElement.append(label);
        actor.position.set(q.x,0,q.z);pet.position.set(q.x+1,0,q.z+.6);v={actor,pet,label};friends.set(q.id,v)}
      v.target=V(q.x,0,q.z);v.called=q.called;v.pet.visible=q.called;
      if(v.breed!==q.breed){v.breed=q.breed;v.pet.userData.setKind(breeds[q.breed].kind)}
      const msg=messages.slice().reverse().find(m=>m.id===q.id&&Date.now()-m.at<4500);
      v.label.textContent=q.name+(msg?' · '+msg.text:'')
    }
  }
  function animatePeers(dt){
    for(const v of friends.values()){
      const delta=v.target.clone().sub(v.actor.position),step=Math.min(1,dt*9);
      if(delta.length()>.04)v.actor.rotation.y=Math.atan2(delta.x,delta.z);
      const show=realm==='town';v.actor.visible=show;v.pet.visible=show&&v.pet.visible!==false&&v.called!==false;
      v.actor.position.addScaledVector(delta,step);v.pet.position.lerp(v.target.clone().add(V(1,0,.8)),step);v.pet.rotation.y=v.actor.rotation.y;
      animateActor(v.actor,Math.min(1,delta.length()),clock);animateActor(v.pet,Math.min(1,delta.length()),clock);
      const q=v.actor.position.clone().add(V(0,3,0)).project(camera);
      v.label.hidden=realm!=='town'||Math.abs(q.x)>1||Math.abs(q.y)>1||q.z>1;
      v.label.style.left=(q.x*.5+.5)*canvas.clientWidth+'px';v.label.style.top=(.5-q.y*.5)*canvas.clientHeight+'px'
    }
  }
  const officer=person(scene,'officer');officer.visible=false;
  let trail=[],tracking=false,officerZone='';
  /* 第22轮 城墙润色：砖纹重绘（错缝大石块+倒角+斑点+水渍+墙脚苔痕），
     且按墙段长度定贴图重复（原 repeat 24 写死，65 长的东墙与 190 长的
     南北墙砖块大小差 3 倍、城门柱面砖纹细如马赛克）。每段 clone 贴图
     只改 repeat（共享 source 图像），材质入 wallRoofs 随近墙淡出。 */
  const brickC=document.createElement('canvas');brickC.width=512;brickC.height=256;
  {const g=brickC.getContext('2d');
   let sd=53;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
   g.fillStyle='#6e6252';g.fillRect(0,0,512,256); // 灰缝
   for(let r=0;r<4;r++)for(let c=-1;c<4;c++){
     const bw=170,bh=64,x=c*bw+(r%2)*bw/2,y=r*bh;
     g.fillStyle='hsl('+(34+sr()*10)+','+(13+sr()*9)+'%,'+(52+sr()*15)+'%)';
     g.beginPath();g.roundRect(x+3,y+3,bw-6,bh-6,8);g.fill();
     g.strokeStyle='rgba(255,246,224,.5)';g.lineWidth=3;
     g.beginPath();g.moveTo(x+9,y+7);g.lineTo(x+bw-9,y+7);g.stroke();
     g.strokeStyle='rgba(66,54,40,.6)';
     g.beginPath();g.moveTo(x+9,y+bh-7);g.lineTo(x+bw-9,y+bh-7);g.stroke();
     for(let i=0;i<60;i++){g.fillStyle=sr()<.5?'rgba(88,74,54,.32)':'rgba(246,236,212,.3)';
       g.beginPath();g.ellipse(x+10+sr()*(bw-20),y+10+sr()*(bh-20),2+sr()*4.5,1.4+sr()*2.8,sr()*3,0,7);g.fill()}
     if(sr()<.4){g.fillStyle='rgba(70,60,46,.28)'; // 水渍竖痕
       g.fillRect(x+20+sr()*(bw-50),y+8,5+sr()*9,bh-14)}
     if(r===3)for(let i=0;i<10;i++){g.fillStyle='rgba(96,122,82,.55)'; // 墙脚苔痕
       g.beginPath();g.ellipse(x+12+sr()*(bw-24),y+bh-9-sr()*8,4+sr()*6,2.5+sr()*3.5,sr()*3,0,7);g.fill()}
   }}
  const brickTex=new T.CanvasTexture(brickC);brickTex.wrapS=brickTex.wrapT=T.RepeatWrapping;
  brickTex.repeat.set(42,3);brickTex.colorSpace=T.SRGBColorSpace;brickTex.anisotropy=16;
  brickTex.generateMipmaps=true;brickTex.minFilter=T.LinearMipmapLinearFilter;brickTex.magFilter=T.LinearFilter;
  const wallMat=new T.MeshStandardMaterial({map:brickTex,roughness:.95,transparent:true});
  function wallMatFor(len){
    // 第29轮 砖块尺度统一：原 tile 9×2.3 单位、单砖 3×0.57（城外大面积
    // 墙面像巨型平涂块=割裂感主因之一）。现 tile 4.5×1.53、单砖
    // 1.5×0.38 与石砌台地/裙边同尺度，内外墙同一 repeat 口径。
    const tex=brickTex.clone();tex.repeat.set(Math.max(1,len/4.5),3);tex.needsUpdate=true;
    const m=new T.MeshStandardMaterial({map:tex,roughness:.95,transparent:true});
    wallRoofs.push(m);return m;
  }
  // 第29轮 垛口/压顶/扶壁原纯色平涂（城外看整排素面块），改石块纹理
  const wallMat2=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#cbbc9e',roughness:.95,transparent:true});
  const towerBrickTex=brickTex.clone();towerBrickTex.repeat.set(.67,4.2);towerBrickTex.needsUpdate=true;
  const towerMat=new T.MeshStandardMaterial({map:towerBrickTex,roughness:.95,transparent:true});
  const wallRoofs=[towerMat];const cityWall=group(town);
  const wallInst={merlon:[],cap:[],post:[],ball:[],tower:[],towerRoof:[],win:[],eave:[],curb:[],buttress:[],ivy:[]};
  const wallIvyColors=[];
  const wallConeGeo=new T.ConeGeometry(2.6,1.6,4);
  const towerRoofMat=new T.MeshStandardMaterial({color:'#5a7a8a',roughness:.9,transparent:true});wallRoofs.push(towerRoofMat); // 第12轮：~540 个重复小件合并为 4 drawcall
  function bakeWallInst(list,geo,mat,label,colors){
    if(!list.length)return;
    town.updateMatrixWorld(true);
    const im=new T.InstancedMesh(geo,mat,list.length);
    list.forEach((m,j)=>{im.setMatrixAt(j,m.matrixWorld);m.parent.remove(m)});
    if(colors){colors.forEach((c,j)=>im.setColorAt(j,c));
      if(im.instanceColor)im.instanceColor.needsUpdate=true}
    im.instanceMatrix.needsUpdate=true;im.instanceMatrix.setUsage(T.StaticDrawUsage);
    if(im.computeBoundingSphere)im.computeBoundingSphere();
    if(!im.boundingSphere||!isFinite(im.boundingSphere.radius))im.frustumCulled=false;
    town.add(im);console.log('batch',label,list.length,'-> 1 drawcall');
  }
  // outer: 本地 +z 指向城外为 +1（垛口在外缘、内侧压顶与藤蔓在内面）
  function wallSeg(x,z,len,rot,outer){
    const a=group(cityWall,x,0,z);a.rotation.y=rot;
    const base=new T.Mesh(new T.BoxGeometry(len,4.6,1.6),wallMatFor(len));
    base.position.y=2.3;base.castShadow=true;base.receiveShadow=true;a.add(base);
    const top=new T.Mesh(new T.BoxGeometry(len,.5,2),wallMat2);top.position.y=4.85;a.add(top);
    let sd=len*7+((x+z)|0);const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
    for(let i=-len/2+1;i<len/2;i+=2.4){
      const m=new T.Mesh(shapes.box,wallMat2);m.scale.set(1.2,.9,.5);
      m.position.set(i,5.5,outer*.7);a.add(m);wallInst.merlon.push(m);
      const curb=new T.Mesh(shapes.box,wallMat2);curb.scale.set(2.25,.38,.34); // 内侧压顶缘石
      curb.position.set(i,5.28,-outer*.8);a.add(curb);wallInst.curb.push(curb);
    }
    for(let i=-len/2+12;i<len/2-2;i+=12){ // 外侧扶壁墩（与敌楼错开半距）
      const b=new T.Mesh(shapes.box,wallMat2);b.scale.set(1.15,4.4,.8);
      b.position.set(i,2.2,outer*1.08);a.add(b);wallInst.buttress.push(b);
    }
    for(let i=-len/2+3;i<len/2-2;i+=6.5){ // 内墙面藤蔓簇
      for(let k=0;k<3;k++){
        const ivy=new T.Mesh(shapes.gem,wallMat2);
        ivy.scale.set(.42+sr()*.3,.55+sr()*.45,.16);
        ivy.position.set(i+(sr()-.5)*1.6,.55+sr()*1.9,-outer*.88);
        a.add(ivy);wallInst.ivy.push(ivy);
        wallIvyColors.push(new T.Color(['#4e7d46','#5d9455','#6da35e','#7db06a'][(i+k)%4<0?0:Math.floor(sr()*4)]));
      }
    }
    for(let i=-len/2+5;i<len/2-2;i+=8.5){ // 第29轮 外墙面藤蔓（原只有内墙，城外整面光墙）
      for(let k=0;k<2;k++){
        const ivy=new T.Mesh(shapes.gem,wallMat2);
        ivy.scale.set(.5+sr()*.35,.7+sr()*.6,.16);
        ivy.position.set(i+(sr()-.5)*2,.7+sr()*2.4,outer*.88);
        a.add(ivy);wallInst.ivy.push(ivy);
        wallIvyColors.push(new T.Color(['#4e7d46','#5d9455','#6da35e','#7db06a'][Math.floor(sr()*4)]));
      }
    }
    for(let i=-len/2+6;i<len/2;i+=12){const t=new T.Mesh(shapes.box,towerMat);t.scale.set(3,6.4,3);t.position.set(i,3.2,0);a.add(t);wallInst.tower.push(t);
      const roof=new T.Mesh(wallConeGeo,towerRoofMat);roof.position.set(i,7.2,0);roof.rotation.y=Math.PI/4;a.add(roof);wallInst.towerRoof.push(roof)}
  }
  wallSeg(0,-72,190,0,-1);wallSeg(0,72,190,0,1);wallSeg(-94,0,146,Math.PI/2,-1);
  wallSeg(94,-39.5,65,Math.PI/2,1);wallSeg(94,42.5,59,Math.PI/2,1);
  // 东城门楼：双柱 + 牌匾 + 双层瓦顶 + 红灯笼
  const gate=group(cityWall,94,0,3);
  const gateBrickTex=brickTex.clone();gateBrickTex.repeat.set(.58,4.9); // 与墙面同砖尺度（原 .3 拉出巨砖）gateBrickTex.needsUpdate=true;
  for(const sz of [-1,1]){const p=new T.Mesh(new T.BoxGeometry(2.6,7.5,2.6),new T.MeshStandardMaterial({map:gateBrickTex,roughness:.95}));p.position.set(0,3.75,sz*4.6);p.castShadow=true;gate.add(p);
    const rm=new T.MeshStandardMaterial({color:'#a84a38',roughness:.85});
    const rf=new T.Mesh(new T.ConeGeometry(2.5,1.5,4),rm);rf.position.set(0,8.2,sz*4.6);rf.rotation.y=Math.PI/4;gate.add(rf);
    const fin=new T.Mesh(new T.SphereGeometry(.24,10,8),
      new T.MeshStandardMaterial({color:'#e8c87a',metalness:.65,roughness:.3}));
    fin.position.set(0,9.15,sz*4.6);gate.add(fin)}
  // 城门石阶平台（大道东端收口）
  {const st1=new T.Mesh(new T.BoxGeometry(2.8,.18,7.8),pavingMat);
   st1.position.set(-3.1,.09,0);st1.receiveShadow=true;gate.add(st1);
   const st2=new T.Mesh(new T.BoxGeometry(1.9,.36,7.1),stoneDarkMat);
   st2.position.set(-1.7,.18,0);st2.receiveShadow=true;gate.add(st2);
   // 第29轮 城外侧石阶平台镜像（原只有城内侧，出城即草地断口；
   // 外平台东缘 97.5 与护城河桥桥头相接）
   const st3=new T.Mesh(new T.BoxGeometry(2.8,.18,7.8),pavingMat);
   st3.position.set(3.1,.09,0);st3.receiveShadow=true;gate.add(st3);
   const st4=new T.Mesh(new T.BoxGeometry(1.9,.36,7.1),stoneDarkMat);
   st4.position.set(1.7,.18,0);st4.receiveShadow=true;gate.add(st4)}
  const beamTex=brickTex.clone();beamTex.repeat.set(2.67,.72);beamTex.needsUpdate=true;
  const beamM=new T.Mesh(new T.BoxGeometry(2.2,1.1,12),new T.MeshStandardMaterial({map:beamTex,roughness:.95}));beamM.position.y=6.4;gate.add(beamM);
  const plaqueC=document.createElement('canvas');plaqueC.width=512;plaqueC.height=128;
  {const g=plaqueC.getContext('2d');g.fillStyle='#3f5552';g.fillRect(0,0,512,128);g.strokeStyle='#e8c87a';g.lineWidth=6;g.strokeRect(10,10,492,108);
   g.fillStyle='#f2d492';g.font='700 72px "PingFang SC","Microsoft YaHei",serif';g.textAlign='center';g.textBaseline='middle';g.fillText('云津东门',256,68)}
  const plaqueTex=new T.CanvasTexture(plaqueC);plaqueTex.colorSpace=T.SRGBColorSpace;
  const plaque=new T.Mesh(new T.PlaneGeometry(6.5,1.6),new T.MeshBasicMaterial({map:plaqueTex,side:T.DoubleSide}));
  plaque.position.set(-1.15,6.4,0);plaque.rotation.y=-Math.PI/2;gate.add(plaque);
  // 第29轮 城外侧牌匾（回城第一眼，原外侧只有素面横梁）
  const plaqueOut=new T.Mesh(new T.PlaneGeometry(6.5,1.6),new T.MeshBasicMaterial({map:plaqueTex}));
  plaqueOut.position.set(1.15,6.4,0);plaqueOut.rotation.y=Math.PI/2;gate.add(plaqueOut);
  for(const sz of [-1,1])for(const fx of [-1.4,1.4]){ // 灯笼内外双面
    const lm=new T.MeshStandardMaterial({color:'#d9382a',emissive:'#a01808',emissiveIntensity:.6,roughness:.5});
    const lb=new T.Mesh(new T.SphereGeometry(.55,14,12),lm);lb.scale.y=.82;lb.position.set(fx,5.2,sz*3.4);gate.add(lb)}
  // 第8轮 城墙/城门/桥梁/喷泉精细化
  (function wallDetail(){
    const stone=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#e2d8c2',roughness:.9,transparent:true});
    const dark=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#9a8c74',roughness:.95,transparent:true});
    const roofM=new T.MeshStandardMaterial({color:'#4a6a72',roughness:.85,transparent:true});
    const winMat=new T.MeshStandardMaterial({color:'#2e3438',roughness:.6,transparent:true});
    wallRoofs.push(stone,dark,roofM,winMat);
    // 城墙基座石裙 + 顶部压顶石 + 垛口盖石
    for(const [x,z,len,rot,outer] of [[0,-72,190,0,-1],[0,72,190,0,1],[-94,0,146,Math.PI/2,-1],[94,-39.5,65,Math.PI/2,1],[94,42.5,59,Math.PI/2,1]]){
      const a=group(cityWall,x,0,z);a.rotation.y=rot;
      const skirt=new T.Mesh(new T.BoxGeometry(len,.7,2.1),dark);skirt.position.y=.35;a.add(skirt);
      const cap=new T.Mesh(new T.BoxGeometry(len,.22,2.25),stone);cap.position.y=5.2;a.add(cap);
      for(let i=-len/2+1;i<len/2;i+=2.4){const c=new T.Mesh(shapes.box,stone);c.scale.set(1.35,.16,.65);c.position.set(i,6.02,outer*.7);a.add(c);wallInst.cap.push(c)}
      for(let i=-len/2+6;i<len/2;i+=12){ // 敌楼窗洞（内外双面）+檐口
        for(const fz of [1.53,-1.53]){
          const win=new T.Mesh(shapes.box,winMat);win.scale.set(.7,1,.1);
          win.position.set(i,4.6,fz);a.add(win);wallInst.win.push(win);
        }
        const eave=new T.Mesh(shapes.box,roofM);eave.scale.set(3.7,.18,3.7);eave.position.set(i,6.55,0);a.add(eave);wallInst.eave.push(eave);
      }
    }
    // 城门：双层檐 + 门洞拱券 + 石狮 + 对联
    const gateRoof=new T.Mesh(new T.ConeGeometry(4.6,1.7,4),new T.MeshStandardMaterial({color:'#a84a38',roughness:.85}));
    gateRoof.position.set(94,9.3,3);gateRoof.rotation.y=Math.PI/4;gateRoof.scale.z=1.9;cityWall.add(gateRoof);
    // 第29轮 门洞拱券/石狮/对联内外双面（原全在城内侧，城外回城看
    // 大面积光墙+素横梁，与城内流水桥画面割裂）。face=-1 城内/+1 城外。
    for(const face of [-1,1]){
    const arch=new T.Mesh(new T.TorusGeometry(3.1,.32,8,20,Math.PI),stone);
    arch.position.set(94+face*1.4,3.1,3);arch.rotation.y=Math.PI/2;cityWall.add(arch);
    for(const sz of [-1,1]){
      const lion=group(cityWall,94+face*2.4,0,3+sz*4.2);
      const lm=new T.MeshStandardMaterial({color:'#b8ac92',roughness:.9});
      const body=new T.Mesh(new T.SphereGeometry(.62,12,10),lm);body.position.y=.95;body.scale.set(1,.95,1.25);lion.add(body);
      const head=new T.Mesh(new T.SphereGeometry(.48,12,10),lm);head.position.set(face*.45,1.62,0);lion.add(head);
      const mane=new T.Mesh(new T.TorusGeometry(.5,.2,8,14),lm);mane.position.set(face*.32,1.62,0);mane.rotation.y=Math.PI/2;lion.add(mane);
      const base=new T.Mesh(new T.BoxGeometry(1.5,.5,1.3),dark);base.position.y=.25;lion.add(base);
      const coup=new T.Mesh(new T.BoxGeometry(.08,3.4,.62),new T.MeshStandardMaterial({color:'#c02818',roughness:.6}));
      coup.position.set(94+face*1.45,3.6,3+sz*3.1);cityWall.add(coup);
      const cc=document.createElement('canvas');cc.width=96;cc.height=512;
      const cg=cc.getContext('2d');cg.fillStyle='#c02818';cg.fillRect(0,0,96,512);
      cg.strokeStyle='#e8c87a';cg.lineWidth=5;cg.strokeRect(7,7,82,498);
      cg.fillStyle='#f7dc9a';cg.font='700 62px "PingFang SC","Microsoft YaHei",serif';
      cg.textAlign='center';cg.textBaseline='middle';
      (sz<0?'云津春色':'山海灵光').split('').forEach((ch,ci)=>cg.fillText(ch,48,78+ci*118));
      const ctex=new T.CanvasTexture(cc);ctex.colorSpace=T.SRGBColorSpace;
      const cplane=new T.Mesh(new T.PlaneGeometry(.58,3.3),
        new T.MeshBasicMaterial({map:ctex}));
      cplane.position.set(94+face*1.51,3.6,3+sz*3.1);
      cplane.rotation.y=face*Math.PI/2;cityWall.add(cplane);
    }}
    // 桥梁精细：拱券+桥头石狮墩+栏板雕花点（10座运河桥）
    for(const cz of [-24,30])for(const bx of [0,-30,30,-60,60]){
      for(const side of [-1,1]){
        const archB=new T.Mesh(new T.TorusGeometry(1.55,.2,7,16,Math.PI),stone);
        archB.position.set(bx+side*1.32,.12,cz);archB.rotation.y=Math.PI/2;town.add(archB);
        for(const zz of [-1.75,1.75]){
          const post=new T.Mesh(shapes.box,stone);post.scale.set(.42,.95,.42);post.position.set(bx+side*1.4,.55,cz+zz);town.add(post);wallInst.post.push(post);
          const ball=new T.Mesh(shapes.gem,stone);ball.scale.setScalar(.26);ball.position.set(bx+side*1.4,1.18,cz+zz);town.add(ball);wallInst.ball.push(ball);
        }
      }
    }
    // 喷泉精细：三层水盘+水幕+池底蓝宝石+环绕小喷口
    const fx=0,fz=4;
    const waterM=new T.MeshStandardMaterial({color:'#7fd8e8',transparent:true,opacity:.55,roughness:.1,metalness:.3});
    for(const [y,r] of [[1.62,.8],[.95,1.15]]){
      const disc=new T.Mesh(new T.CylinderGeometry(r,r*.92,.07,24),waterM);disc.position.set(fx,y,fz);town.add(disc);
      const curtain=new T.Mesh(new T.CylinderGeometry(r,r*1.04,.5,24,1,true),
        new T.MeshStandardMaterial({color:'#b8ecf6',transparent:true,opacity:.32,side:T.DoubleSide,roughness:.1}));
      curtain.position.set(fx,y-.28,fz);town.add(curtain);
    }
    const pool=new T.Mesh(new T.CylinderGeometry(1.42,1.42,.05,24),
      new T.MeshStandardMaterial({color:'#3a96b0',roughness:.12,metalness:.5,envMap:window.__skyEnv,envMapIntensity:1.1}));
    pool.position.set(fx,.6,fz);town.add(pool);
    for(let i=0;i<8;i++){const a=i*Math.PI/4;
      const spout=new T.Mesh(new T.SphereGeometry(.11,8,8),new T.MeshStandardMaterial({color:'#e8c87a',metalness:.7,roughness:.3}));
      spout.position.set(fx+Math.cos(a)*1.55,.78,fz+Math.sin(a)*1.55);town.add(spout);}
    const topGem=new T.Mesh(new T.OctahedronGeometry(.24),
      new T.MeshStandardMaterial({color:'#5ac8e8',emissive:'#1a7a9a',emissiveIntensity:.7,roughness:.15,metalness:.4}));
    topGem.position.set(fx,2.3,fz);town.add(topGem);topGem.userData.noBatch=true; // 动画件：第20轮静态扫除合并须跳过
    pushTown(t=>{topGem.rotation.y=t*1.2;topGem.position.y=2.3+Math.sin(t*2)*.07});
    bakeWallInst(wallInst.merlon,shapes.box,wallMat2,'wall-merlons');
    bakeWallInst(wallInst.curb,shapes.box,stone,'wall-inner-curbs');
    bakeWallInst(wallInst.buttress,shapes.box,dark,'wall-buttresses');
    const ivyMat=new T.MeshStandardMaterial({color:'#ffffff',roughness:1,transparent:true});
    wallRoofs.push(ivyMat);
    bakeWallInst(wallInst.ivy,new T.SphereGeometry(1,8,6),ivyMat,'wall-ivy',wallIvyColors);
    bakeWallInst(wallInst.cap,shapes.box,stone,'wall-caps');
    bakeWallInst(wallInst.post,shapes.box,stone,'bridge-posts');
    bakeWallInst(wallInst.ball,shapes.gem,stone,'bridge-balls');
    bakeWallInst(wallInst.tower,shapes.box,towerMat,'wall-towers');
    bakeWallInst(wallInst.towerRoof,wallConeGeo,towerRoofMat,'wall-tower-roofs');
    bakeWallInst(wallInst.win,shapes.box,winMat,'wall-windows');
    bakeWallInst(wallInst.eave,shapes.box,roofM,'wall-eaves');
  })();
  /* ===== 第31轮 野外回城侧城门/护城河/流水桥（与出城同款衔接）=====
     原野外西缘只有草地+「回云津镇」标签+远山大绿墙，与出城时城门/护城河/
     流水桥画面完全割裂。现镜像东城门：城墙段（砖纹/垛口/敌楼/扶壁/藤蔓）
     +门楼（双柱/牌匾东面/双层檐/拱券/石狮/对联/灯笼）+护城河（流水贴图
     动画/石砌驳岸/芦苇荷叶）+流水桥（石板桥面/栏杆/桥台石球/拱券）。
     坐标：墙 x=-43（门洞 |z|<3.1），护城河 x∈[-41,-36]，桥面 x∈[-42.5,-34.5]
     |z|<2.6，warpWild 落桥东 -33,0，回城走桥穿门洞 x<-44 触发 enterTown。 */
  (function wildGate(){
    const wallTex=brickTex.clone();wallTex.repeat.set(30.9/4.5,3);wallTex.needsUpdate=true;
    const wMat=new T.MeshStandardMaterial({map:wallTex,roughness:.95});
    const sMat=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#cbbc9e',roughness:.95});
    const dMat=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#9a8c74',roughness:.97});
    const pMat=new T.MeshStandardMaterial({map:stoneBlockTex,color:'#efe4c8',roughness:.92});
    const roofMat=new T.MeshStandardMaterial({color:'#a84a38',roughness:.85});
    const add=(geo,mat,x,y,z,sx=1,sy=1,sz=1)=>{const m=new T.Mesh(geo,mat);
      m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;wild.add(m);return m};
    // 城墙南北段 + 基座石裙 + 压顶
    for(const side of [-1,1]){
      const cz=side*(3.1+15.45);
      add(shapes.box,wMat,-43,2.3,cz,1.6,4.6,30.9);
      add(shapes.box,dMat,-43,.35,cz,2.1,.7,30.9);
      add(shapes.box,sMat,-43,4.85,cz,2,.5,30.9);
      add(shapes.box,sMat,-43,5.2,cz,2.25,.22,30.9);
    }
    beginBatch();
    for(const side of [-1,1]){
      for(let z=4.2;z<33.5;z+=2.4){ // 垛口+盖石（东缘）
        box(wild,'#cbbc9e',-42.3,5.5,side*z,.5,.9,1.2);
        box(wild,'#e2d8c2',-42.3,6.02,side*z,.65,.16,1.35);
        box(wild,'#cbbc9e',-43.8,5.28,side*z,.34,.38,2.25); // 内侧压顶缘石
      }
      for(let z=9;z<33;z+=12){ // 扶壁墩（东面）
        box(wild,'#9a8c74',-41.92,2.2,side*z,.8,4.4,1.15);
      }
      for(const tz of [12,24]){ // 敌楼+锥顶+窗洞（东面）
        box(wild,'#b8a888',-43,3.2,side*tz,3,6.4,3);
        const roof=new T.Mesh(new T.ConeGeometry(2.6,1.6,4),
          new T.MeshStandardMaterial({color:'#5a7a8a',roughness:.9}));
        roof.position.set(-43,7.2,side*tz);roof.rotation.y=Math.PI/4;
        roof.castShadow=true;wild.add(roof);
        box(wild,'#4a6a72',-43,6.55,side*tz,3.7,.18,3.7);
        box(wild,'#2e3438',-41.47,4.6,side*tz,.1,1,.7);
      }
      let sd=side>0?71:97;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
      for(let i=0;i<42;i++){ // 东墙面藤蔓
        gem(wild,['#4e7d46','#5d9455','#6da35e','#7db06a'][i%4],
          -42.12,.6+sr()*2.6,side*(4+sr()*29),.16,.55+sr()*.6,.42+sr()*.35);
      }
    }
    // 门楼双柱/横梁/双层檐
    for(const side of [-1,1]){
      const pTex=brickTex.clone();pTex.repeat.set(.58,4.9);pTex.needsUpdate=true;
      add(shapes.box,new T.MeshStandardMaterial({map:pTex,roughness:.95}),-43,3.75,side*4.6,2.6,7.5,2.6);
      const rf=new T.Mesh(new T.ConeGeometry(2.5,1.5,4),roofMat);
      rf.position.set(-43,8.2,side*4.6);rf.rotation.y=Math.PI/4;rf.castShadow=true;wild.add(rf);
      gem(wild,'#e8c87a',-43,9.15,side*4.6,.24,.24,.24);
      obstacles.push({zone:'wild',x:-43,z:side*4.6,w:1.3,d:1.3});
    }
    {const bTex=brickTex.clone();bTex.repeat.set(2.67,.72);bTex.needsUpdate=true;
     add(shapes.box,new T.MeshStandardMaterial({map:bTex,roughness:.95}),-43,6.4,0,2.2,1.1,12);}
    const gateRoof=new T.Mesh(new T.ConeGeometry(4.6,1.7,4),roofMat);
    gateRoof.position.set(-43,9.3,0);gateRoof.rotation.y=Math.PI/4;gateRoof.scale.z=1.9;
    gateRoof.castShadow=true;wild.add(gateRoof);
    // 牌匾（东面迎回城者）+ 拱券 + 对联 + 灯笼 + 石狮（东面，与城内侧同款）
    const plaque=new T.Mesh(new T.PlaneGeometry(6.5,1.6),
      new T.MeshBasicMaterial({map:plaqueTex}));
    plaque.position.set(-41.85,6.4,0);plaque.rotation.y=Math.PI/2;wild.add(plaque);
    const arch=new T.Mesh(new T.TorusGeometry(3.1,.32,8,20,Math.PI),sMat);
    arch.position.set(-41.6,3.1,0);arch.rotation.y=Math.PI/2;wild.add(arch);
    for(const side of [-1,1]){
      const cc=document.createElement('canvas');cc.width=96;cc.height=512;
      const cg=cc.getContext('2d');cg.fillStyle='#c02818';cg.fillRect(0,0,96,512);
      cg.strokeStyle='#e8c87a';cg.lineWidth=5;cg.strokeRect(7,7,82,498);
      cg.fillStyle='#f7dc9a';cg.font='700 62px "PingFang SC","Microsoft YaHei",serif';
      cg.textAlign='center';cg.textBaseline='middle';
      (side<0?'云津春色':'山海灵光').split('').forEach((ch,ci)=>cg.fillText(ch,48,78+ci*118));
      const ctex=new T.CanvasTexture(cc);ctex.colorSpace=T.SRGBColorSpace;
      box(wild,'#c02818',-41.55,3.6,side*3.1,.08,3.4,.62);
      const cp=new T.Mesh(new T.PlaneGeometry(.58,3.3),new T.MeshBasicMaterial({map:ctex}));
      cp.position.set(-41.49,3.6,side*3.1);cp.rotation.y=Math.PI/2;wild.add(cp);
      for(const fx of [-41.6,-44.4]){ // 灯笼内外双面
        const lb=new T.Mesh(new T.SphereGeometry(.55,14,12),
          new T.MeshStandardMaterial({color:'#d9382a',emissive:'#a01808',emissiveIntensity:.6,roughness:.5}));
        lb.scale.y=.82;lb.position.set(fx,5.2,side*3.4);wild.add(lb);
      }
      // 石狮（东面朝东迎客）
      const lion=group(wild,-40.6,0,side*4.2);
      const lm=new T.MeshStandardMaterial({color:'#b8ac92',roughness:.9});
      const body=new T.Mesh(new T.SphereGeometry(.62,12,10),lm);
      body.position.y=.95;body.scale.set(1.25,.95,1);body.castShadow=true;lion.add(body);
      const head=new T.Mesh(new T.SphereGeometry(.48,12,10),lm);
      head.position.set(.45,1.62,0);head.castShadow=true;lion.add(head);
      const mane=new T.Mesh(new T.TorusGeometry(.5,.2,8,14),lm);
      mane.position.set(.32,1.62,0);mane.rotation.y=Math.PI/2;lion.add(mane);
      const base=new T.Mesh(new T.BoxGeometry(1.5,.5,1.3),dMat);base.position.y=.25;lion.add(base);
      obstacles.push({zone:'wild',x:-40.6,z:side*4.2,w:.8,d:.7});
    }
    // 城门石阶平台（东/西双面，与城内同款）
    add(shapes.box,pMat,-40.9,.09,0,2.8,.18,7.8);
    add(shapes.box,dMat,-42.3,.18,0,1.9,.36,7.1);
    add(shapes.box,pMat,-45.1,.09,0,2.8,.18,7.8);
    // 护城河：流水贴图（动画 offset）+ 石砌驳岸 + 芦苇荷叶
    const wc=document.createElement('canvas');wc.width=wc.height=256;
    {const g=wc.getContext('2d');
     const gr=g.createLinearGradient(0,0,256,0);
     gr.addColorStop(0,'#2f7f9c');gr.addColorStop(.5,'#55b2c2');gr.addColorStop(1,'#3a96b0');
     g.fillStyle=gr;g.fillRect(0,0,256,256);
     let sd=13;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
     for(let i=0;i<90;i++){g.strokeStyle='rgba(230,250,255,'+(.25+sr()*.4)+')';g.lineWidth=2+sr()*2;
       const y=sr()*256,x=sr()*256;g.beginPath();g.moveTo(x,y);
       g.quadraticCurveTo(x+18,y-5,x+38,y);g.stroke()}}
    const waterTex=new T.CanvasTexture(wc);
    waterTex.wrapS=waterTex.wrapT=T.RepeatWrapping;waterTex.repeat.set(1.4,16);
    waterTex.colorSpace=T.SRGBColorSpace;
    const water=new T.Mesh(new T.BoxGeometry(5,.12,68),
      new T.MeshStandardMaterial({map:waterTex,roughness:.13,metalness:.5,
        envMap:window.__skyEnv,envMapIntensity:1.05,emissive:'#1d5f78',emissiveIntensity:.12}));
    water.position.set(-38.5,.06,0);water.receiveShadow=true;wild.add(water);
    animators.push(t=>{if(realm!=='wild')return;waterTex.offset.y=(t*.045)%1});
    for(const ex of [-41.15,-35.85])for(let z=-33.5;z<34;z+=.82){
      if(Math.abs(z)<3.6)continue; // 桥洞留空
      box(wild,Math.round(z/.82)%2?'#d8cbae':'#c2b28e',ex,.26,z,.34,.44,.8);
    }
    {let sd=29;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
     for(let i=0;i<64;i++){const side=sr()<.5?-1:1,z=(sr()*66-33);
       if(Math.abs(z)<3.8)continue;
       pillar(wild,['#5f7a56','#7d9a6a','#4e6a4a'][i%3],
         side<0?-40.7:-36.3,.42,z,.03,.05,.8+sr()*.5,5)}
     for(let i=0;i<26;i++){const z=sr()*64-32;if(Math.abs(z)<3.6)continue;
       pillar(wild,'#5da85e',-40.4+sr()*3.8,.15,z,.32,.36,.05,10);
       if(i%4===0)gem(wild,'#f6a8c0',-40.4+sr()*3.8,.26,z,.15,.14,.15)}}
    // 流水桥：石板桥面（微拱）+ 栏杆 + 桥台石墩石球 + 桥拱
    for(let j=0;j<10;j++){
      const bx=-42.1+j*.85,by=.3+Math.sin(j/9*Math.PI)*.22;
      const slab=box(wild,j%2?'#d5c6a4':'#e6dabe',bx,by,0,.87,.24,5.2);
      slab.material=j%2?pMat:sMat;
    }
    for(const side of [-1,1]){
      for(let j=0;j<5;j++){
        const bx=-42+j*1.9,by=.42+Math.sin((j*1.9+.4)/8.5*Math.PI)*.22;
        pillar(wild,'#e8dfc4',bx,by+.35,side*2.6,.13,.15,.8,7);
        gem(wild,'#f2e8cc',bx,by+.82,side*2.6,.17,.15,.17);
        if(j<4){const nx=-42+(j+1)*1.9,ny=.42+Math.sin(((j+1)*1.9+.4)/8.5*Math.PI)*.22;
          const rail=pillar(wild,'#d8cba8',(bx+nx)/2,(by+ny)/2+.68,side*2.6,.09,.09,1.95,7);
          rail.rotation.z=Math.PI/2-Math.atan2(ny-by,nx-bx);}
      }
      obstacles.push({zone:'wild',x:-38.5,z:side*2.85,w:4.3,d:.18});
    }
    for(const ax of [-42.6,-34.4]){
      add(shapes.box,sMat,ax,.28,0,1.6,.56,6.4);
      add(shapes.box,pMat,ax,.62,0,1.3,.16,5.9);
      for(const side of [-1,1]){
        pillar(wild,'#e8dfc4',ax,.95,side*2.85,.2,.24,.85,7);
        gem(wild,'#f2e8cc',ax,1.52,side*2.85,.24,.2,.24);
      }
    }
    for(const side of [-1,1]){
      const ba=new T.Mesh(new T.TorusGeometry(2.2,.26,8,20,Math.PI),sMat);
      ba.position.set(-38.5,.1,side*2.62);wild.add(ba);
    }
    // 桥东大道续接野外小径（石板路）+ 路边灯笼柱
    for(let j=0;j<6;j++)box(wild,j%2?'#d5c6a4':'#e6dabe',-33.4+j*1.05,.07,0,1.07,.14,4.6);
    for(const side of [-1,1])for(const lx of [-33,-29]){
      pillar(wild,'#684e41',lx,1.35,side*3.1,.09,.11,2.7,7);
      gem(wild,'#f5bd78',lx,2.35,side*3.1,.3,.38,.3);
      box(wild,'#684e41',lx,2.82,side*3.1,.72,.12,.72);
    }
    endBatch(wild,'wild-gate',999);
    window.__wildGate={wallX:-43,moat:[-41,-36],bridgeZ:2.6,gateZ:3.1};
  })();
  /* ===== 第14轮 foliage 灌木/程序树 drawcall 合并 =====
     基线：313 组 / 4270 mesh / 4270 份 clone 材质（全场景材质 5168 份的大头），
     updateFade 每帧逐组 traverse 改 opacity，batch 也不敢碰（淡出需要）。
     现按 (父级, 几何, 材质签名, 投影, 28 单位空间格) 烘焙为 InstancedMesh：
     父级保留——嵌在自建模房屋内的灌木随房屋显隐/拆除/升起，不会浮空；
     淡出改 shader：每实例带组中心 aCenter，距主角 <2.6 淡至 .35、>3.8 全显
     （原 <3.2 硬切 .35，现平滑过渡），uniform 每帧只更新一个 Vector3。
     小花果件（世界缩放 <.16）关投影。之后动态新建的 foliage（地皮建房）走旧路径。 */
  const foliageFadeU={value:new T.Vector3(999,0,999)};
  const foliageStats=(()=>{ 
    scene.updateMatrixWorld(true);
    const groups=new Map();let parts=0,groupCount=0;
    const inv=new T.Matrix4(),wp=new T.Vector3(),ws=new T.Vector3();
    for(const f of foliage){
      const parent=f.parent;if(!parent)continue;
      groupCount++;
      f.getWorldPosition(wp);
      const cx=wp.x,cz=wp.z;
      // 第16轮 wild/home/arena foliage drawcall：三 realm 幅面小（≤90×66），
      // 28 格把同色同几何切成上百组（wild 254 组）且视锥剔除收益近零；
      // 非城镇 realm 整区一格按颜色/几何合并，城镇保持 28 格剔除粒度。
      // 淡出 aCenter 逐实例不变，父级保留（房屋内灌木随显隐不变）。
      let rootAnc=parent;while(rootAnc.parent&&rootAnc.parent!==scene)rootAnc=rootAnc.parent;
      const cell=rootAnc===roots.town?Math.floor(cx/28)+','+Math.floor(cz/28):'all';
      inv.copy(parent.matrixWorld).invert();
      const meshes=[];f.traverse(o=>{if(o.isMesh)meshes.push(o)});
      for(const o of meshes){
        o.getWorldScale(ws);
        const cast=o.castShadow&&Math.max(Math.abs(ws.x),Math.abs(ws.y),Math.abs(ws.z))>=.16;
        const plain=isPlainMat(o.material); // 第18轮 纯色跨色合并（instanceColor，同 batch）
        const key=parent.uuid+'#'+o.geometry.uuid+'#'+matSig(o.material,plain)+'#'+(cast?1:0)+'#'+cell;
        if(!groups.has(key))groups.set(key,{parent,geo:o.geometry,mat:o.material,plain,cast,mats:[],centers:[],colors:plain?[]:null});
        const g=groups.get(key);
        g.mats.push(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld));
        if(g.colors)g.colors.push(o.material.color);
        g.centers.push(cx,cz);parts++;
        o.parent.remove(o);
      }
      if(!f.children.length)parent.remove(f);
    }
    foliage.length=0; // 已烘焙组退出逐帧淡出列表；动态新组之后 push 走旧路径
    const matCache=new Map();
    for(const g of groups.values()){
      const mk=matSig(g.mat,g.plain);
      if(!matCache.has(mk)){
        const m=g.mat.clone();m.transparent=true;
        if(g.plain)m.color.set(0xffffff); // 颜色走 instanceColor，基础材质置白
        m.onBeforeCompile=sh=>{sh.uniforms.uHero=foliageFadeU;
          sh.vertexShader=sh.vertexShader
            .replace('#include <common>','#include <common>\nattribute vec2 aCenter;uniform vec3 uHero;varying float vFolFade;')
            .replace('#include <begin_vertex>','#include <begin_vertex>\nvFolFade=mix(.35,1.,smoothstep(2.6,3.8,distance(aCenter,uHero.xz)));');
          sh.fragmentShader=sh.fragmentShader
            .replace('#include <common>','#include <common>\nvarying float vFolFade;')
            .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vFolFade;');};
        m.customProgramCacheKey=()=>'foliageFade1';
        matCache.set(mk,m);
      }
      const geo=g.geo.clone(); // 克隆几何挂 aCenter，避免污染共享 shapes.gem 等
      geo.setAttribute('aCenter',new T.InstancedBufferAttribute(new Float32Array(g.centers),2));
      const im=new T.InstancedMesh(geo,matCache.get(mk),g.mats.length);
      g.mats.forEach((m,j)=>im.setMatrixAt(j,m));
      if(g.colors){g.colors.forEach((c,j)=>im.setColorAt(j,c));
        if(im.instanceColor)im.instanceColor.needsUpdate=true;}
      im.instanceMatrix.needsUpdate=true;im.instanceMatrix.setUsage(T.StaticDrawUsage);
      im.castShadow=g.cast;im.receiveShadow=true;im.userData.cat='foliage';
      if(im.computeBoundingSphere)im.computeBoundingSphere();
      if(!im.boundingSphere||!isFinite(im.boundingSphere.radius))im.frustumCulled=false;
      g.parent.add(im);
    }
    const stats={groups:groupCount,parts,instanced:groups.size,mats:matCache.size};
    console.log('foliage merged',stats.groups,'groups',stats.parts,'parts ->',
      stats.instanced,'drawcalls',stats.mats,'materials');
    return stats;
  })();
  window.__foliageStats=foliageStats;
  /* ===== 第20轮 other 嵌套件静态扫除合并（最终轮）=====
     基线城镇 other 663 件：嵌套组 397（灯笼串灯体/城门石狮/摊棚外件等
     直接 new Mesh 或在 batch 窗口外创建、从未入批处理）+ town-direct 179
     + 我的小屋 procHouse 85。城镇静态建设至此已全部完成（此后只有 GLB
     异步放置 cat=building/tree 与 NPC actor），做一次全 root 扫除：
     无贴图、非透明、非顶点色的静态件按 (材质签名忽略颜色, 阴影, renderOrder)
     顶点烘焙为顶点色 mesh（颜色写 diffuse 线性值、emissive/金属度等
     保留在签名材质里，渲染等价），整区一格（other 全城约 12 万面）。
     严格跳过：InstancedMesh/SkinnedMesh、cat 标记件（batch/foliage/npc/
     building/tree/shadowProxy）、noBatch 动画件（喷泉水珠/禅园水珠/蓝宝石）、
     procHouse 子树（我的小屋+已被 GLB 替换的自建模，显隐由 hideProc/sync 管）、
     breakable 的 a/scars/rubble（拆除显隐）、任一祖先不可见（scars/rubble/
     隐藏组）、透明材质（城墙淡出 wallMat/wallRoofs、水面、网格高亮——
     材质会被逐帧改 opacity，烘焙克隆会断淡出）、带贴图材质（地面/牌匾/
     砖墙/屋顶 finishes）。玩法零改动：只换渲染载体，几何逐顶点不变。 */
  function staticSweep(root,label,excludeRoots){
    const excl=new Set(excludeRoots||[]),groups=new Map();let kept=0;
    root.updateMatrixWorld(true);
    const list=[];root.traverse(o=>{if(o.isMesh)list.push(o)});
    for(const o of list){
      if(o.isInstancedMesh||o.isSkinnedMesh||o.userData.noBatch||o.userData.cat)continue;
      let anc=o,skip=false;
      while(anc&&anc!==root){
        if(excl.has(anc)||!anc.visible||anc.userData.cat||anc.userData.procHouse){skip=true;break}
        anc=anc.parent;
      }
      if(skip||anc!==root)continue;
      const m=o.material;
      if(!m||Array.isArray(m)||m.transparent||m.map||m.normalMap||m.emissiveMap||
         m.alphaMap||m.vertexColors||!m.color)continue;
      const gTris=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;
      if(gTris>2000)continue; // 安全阀：大几何（GLB 已由 cat 排除）不烘焙
      const wp=new T.Vector3().setFromMatrixPosition(o.matrixWorld);
      const cell=root===roots.town?Math.floor(wp.x/28)+','+Math.floor(wp.z/28):'all'; // 第41轮 空间分格视锥剔除（空中花园俯瞰全镇时远格整格剔除）
      const key=matSig(m,true)+(m.envMap?'#env':'')+'#'+(o.castShadow?1:0)+
        (o.receiveShadow?1:0)+'#'+(o.renderOrder||0)+'#'+cell;
      if(!groups.has(key))groups.set(key,{mat:plainVcMat(m),cast:o.castShadow,
        recv:o.receiveShadow,ro:o.renderOrder||0,parts:[]});
      groups.get(key).parts.push({geo:o.geometry,matrix:o.matrixWorld.clone(),color:m.color});
      o.parent.remove(o);kept++;
    }
    for(const g of groups.values()){
      const mesh=new T.Mesh(mergePlainGeos(g.parts),g.mat);
      mesh.castShadow=g.cast;mesh.receiveShadow=g.recv;mesh.renderOrder=g.ro;
      mesh.userData.cat='sweep';root.add(mesh);
    }
    if(kept)console.log('sweep',label,kept,'->',groups.size,'drawcalls');
    return kept;
  }
  staticSweep(roots.town,'town',breakables.flatMap(b=>[b.a,b.scars,b.rubble]));
  const fadeTmp=new T.Vector3();
  function updateFade(){
    const hx=hero.position.x,hz=hero.position.z;
    foliageFadeU.value.set(hx,0,hz);
    if(realm!=='town')return; // 城墙淡出/动态 foliage 淡出仅城镇（第15轮门控）
    /* 第29轮 城墙淡出只限城内：原 nearWall=94-|x| 在城外（x>94）为负
       <14 恒成立，出城回望整面城墙被淡到 .18 半透明幽灵墙——用户说的
       「城外回城大面积墙体割裂」主因。现城外恒实墙；城内近墙 14→6
       平滑淡至 .18（原硬切），相机不被墙挡且无跳变。 */
    const insideCity=Math.abs(hx)<94&&Math.abs(hz)<72;
    const nearWall=Math.min(94-Math.abs(hx),72-Math.abs(hz));
    const op=!insideCity?1:nearWall>=14?1:nearWall<=6?.18:.18+.82*(nearWall-6)/8;
    window.__wallOpacity=op;
    wallMat.opacity=op;wallMat2.opacity=op;wallRoofs.forEach(m=>m.opacity=op);
    for(const f of foliage){ // 仅烘焙后动态新建的组（地皮建房花木）
      if(!f.userData.__fadeInit){f.userData.__fadeInit=1;
        f.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true}})}
      f.getWorldPosition(fadeTmp);
      const o=Math.hypot(fadeTmp.x-hx,fadeTmp.z-hz)<3.2?.35:1;
      f.traverse(m=>{if(m.isMesh)m.material.opacity=o});
    }
  }
  {const blobFn=()=>{for(const w of ambient)if(!w.a.userData.__blob){w.a.userData.__blob=1;window.__addBlob&&window.__addBlob(w.a,w.kind==='animal'?.65:.85)}
    for(const c of companions)if(!c.a.userData.__blob){c.a.userData.__blob=1;window.__addBlob&&window.__addBlob(c.a,.65)}};
   blobFn.every=30;blobFn.phase=7;animators.push(blobFn);} // 第19轮 挂载检查每30帧（原每帧遍历 ambient+companions 查标志）
  // NPC/主角接触阴影（柔边blob，贴地跟随）
  const blobTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
    const gr=g.createRadialGradient(64,64,4,64,64,62);gr.addColorStop(0,'rgba(30,40,25,.5)');gr.addColorStop(.65,'rgba(30,40,25,.28)');gr.addColorStop(1,'rgba(30,40,25,0)');
    g.fillStyle=gr;g.fillRect(0,0,128,128);return new T.CanvasTexture(c)})();
  window.__blobTex=blobTex;
  const blobGeo=new T.PlaneGeometry(1,1);
  const blobMat=new T.MeshBasicMaterial({map:blobTex,transparent:true,depthWrite:false});
  function addBlob(actor,r=.85){
    const m=new T.Mesh(blobGeo,blobMat);m.scale.set(r*2,r*1.5,1);
    m.rotation.x=-Math.PI/2;m.position.y=.045;m.renderOrder=2;actor.add(m);
    actor.userData.__blob=m;
    if(actor.userData.__awaitMesh)m.visible=false; // 第47轮 mesh 未到不留孤影
    return m;
  }
  window.__addBlob=addBlob;
  actors=group(scene);hero=person(actors,'heroM');fox=creature(actors,breeds[0].kind);addBlob(hero,.95);addBlob(fox,.7);
  window.__hero=hero;window.__fox=fox;window.__camera=camera;
  let visitStart=0,visitPhase='enter',visitDwell=16;
  const interiorBg=new T.Color('#f3e2c4');
  function clearTransientFx(){ // 切场景清轨迹/粒子/爱心，绝不跨 realm 残留
    for(const p of particles)scene.remove(p.o);particles.length=0;
    for(const ps of petShots)releasePetShot(ps);petShots.length=0;
    for(const h of hearts)scene.remove(h.o);hearts.length=0;}
  window.__clearFx=clearTransientFx;
  function moveRealm(n){
    if(vista&&n!=='town')cancelVista();
    if(n!==realm)clearTransientFx();
    realm=n;
    for(const [name,g] of Object.entries(roots))g.visible=name===n;
    actors.visible=true;
    // 第15轮 室内一致性：隐藏天空穹顶/云朵（与晚霞窗冲突）、暖奶油底色、
    // 点亮常驻室内暖光/补光（室外强度 0，光源数恒定不重编 shader）
    const inside=homes.has(n),court=INT_TIER[n]==='courtyard';
    if(skyDome)skyDome.visible=!inside||court;      // 四合院内院露天见天
    if(skyClouds)skyClouds.visible=!inside||court;
    scene.background=inside&&!court?interiorBg:null;
    // 第41/47轮：主角/灵宠程序兜底全域隐藏（城镇同室内），mesh 到达才显示
    for(const a of [hero,fox])if(a&&a.userData.body){
      a.userData.body.visible=!a.userData.__awaitMesh;
      if(a.userData.__blob)a.userData.__blob.visible=a.userData.body.visible;}
    const bigHome=n==='playerInside'; // 第41轮 整张小家地图：暖光覆盖全图
    interiorWarm.intensity=court?9:bigHome?60:inside?26:0;
    interiorWarm.distance=bigHome?62:17;interiorWarm.position.set(0,bigHome?7:4.3,bigHome?0:-.5);
    interiorFill.intensity=court?3:bigHome?16:inside?5.5:0;
    interiorFill.distance=bigHome?55:15;interiorFill.position.set(bigHome?-14:5,bigHome?6:3.4,bigHome?10:3.5);
  }
  window.__moveRealm=moveRealm;window.__realm=()=>realm; // 诊断暴露（回归审计 realm 巡游）
  const labels=landmarks.map(m=>{
    const el=document.createElement('span');el.textContent=m.name;
    document.getElementById('labels').append(el);return {m,el};
  });
  // 地皮段在 labels 之后才登记 sale parcel 标记，补齐浮动标签（原 plot 标记无标签）
  window.__syncLabels=()=>{const have=new Set(labels.map(l=>l.m));
    for(const m of landmarks)if(!have.has(m)){const el=document.createElement('span');
      el.textContent=m.name;document.getElementById('labels').append(el);labels.push({m,el})}};
  const pond=group(home,-11,0,-7);
  const homePond=pillar(pond,'#3fb6cf',0,.08,0,4.9,5.2,.14,28);
  homePond.material=new T.MeshStandardMaterial({color:'#52b4c2',roughness:.12,metalness:.5,envMap:window.__skyEnv,envMapIntensity:1.05,emissive:'#1d5f78',emissiveIntensity:.13});
  ring(pond,'#c9b896',0,.15,0,5.15,.16);
  for(let i=0;i<7;i++){const a=rand()*6.28,r=rand()*1.5;
    pillar(pond,'#5da85e',Math.cos(a)*r,.17,Math.sin(a)*r,.3,.3,.035,10);
    if(i%3===0)gem(pond,'#f6a8c0',Math.cos(a)*r,.3,Math.sin(a)*r,.14,.16,.14)}
  // 洞天花环 + 灵气光点（与城镇 RO 粉彩统一）
  for(let i=0;i<70;i++){const a=rand()*6.28,r=4+rand()*7;
    gem(home,['#f6a8c0','#ffd76a','#ffffff','#c99ae8'][i%4],Math.cos(a)*r,.18,Math.sin(a)*r*.72,.15,.2,.15)}
  (function homeSparkles(){
    const N=90,pos=new Float32Array(N*3),meta=[];
    for(let i=0;i<N;i++)meta.push({x:(rand()-.5)*20,z:(rand()-.5)*14,y:rand()*4,ph:rand()*6.28});
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));
    const pts=new T.Points(geo,new T.PointsMaterial({color:'#ffe8a8',size:.16,transparent:true,opacity:.85,depthWrite:false,blending:T.AdditiveBlending}));
    home.add(pts);
    animators.push(t=>{if(realm!=='home')return;
      for(let i=0;i<N;i++){const m=meta[i];
        pos[i*3]=m.x+Math.sin(t*.7+m.ph)*.7;pos[i*3+1]=.5+((m.y+t*.24)%4);pos[i*3+2]=m.z+Math.cos(t*.6+m.ph)*.7}
      geo.attributes.position.needsUpdate=true;});
  })();
  const kite=group(home,3.5,0,-4);
  box(kite,'#e86a8a',0,3.4,0,.7,.9,.05);box(kite,'#f2d492',0,3.4,.03,.45,.6,.05);
  /* ===== 第36轮 小家后院（原养育洞天机制保留，表述改为后院）=====
     可走动大地图（类野外，边界 ±34/±24）：红叶枫树林、小池塘、
     池边樱花落樱缤纷、石径、秋千、听听小窝、菜畦、花篱、石灯笼。
     飞盘草坪在东侧（仅听听互动，见 playFrisbee）。 */
  (function backyard(){
    const a=group(home,0,0,0);
    // 石径：后门(0,10) → 池边 → 飞盘草坪
    for(let i=0;i<16;i++){const t=i/15,x=Math.sin(t*2.2)*3.2,z=12-t*20;
      pillar(a,'#d8cbb0',x,.07,z,1.15,1.3,.14,9)}
    for(let i=0;i<10;i++)pillar(a,'#d8cbb0',2+i*1.9,.07,-2+Math.sin(i)*.5,1.05,1.2,.14,9);
    // 围篱 + 花篱
    for(let x=-33;x<=33;x+=2.2){box(a,'#a8763e',x,.6,-23,.16,1.2,.16);box(a,'#a8763e',x,.6,23,.16,1.2,.16);
      if(Math.abs(x)%6.6<2.2){gem(a,'#f6a8c0',x,1.3,-23,.24,.28,.24);gem(a,'#e86a8a',x,1.3,23,.24,.28,.24)}}
    for(let z=-21;z<=21;z+=2.2){box(a,'#a8763e',-33,.6,z,.16,1.2,.16);box(a,'#a8763e',33,.6,z,.16,1.2,.16)}
    box(a,'#c98a5c',0,1.02,-23,66,.12,.12);box(a,'#c98a5c',0,1.02,23,66,.12,.12);
    // 红叶枫 + 池边樱花（mesh 树，tree 队列）
    for(const [x,z,sc] of [[-24,-16,1.25],[-18,-19,1.1],[22,-17,1.2],[28,-10,1.05],[-27,6,1.15],[26,14,1.1],[-20,17,1.0]])
      tree(home,x,z,sc,false);
    for(const [x,z,sc] of [[-17,-4,1.15],[-6,-13,1.05],[-16,3,1.0],[8,-16,1.1],[18,6,.95]])
      tree(home,x,z,sc,true);
    // 地面红叶/落樱（复用落瓣模块口径：池边粉瓣、枫下红叶）
    for(let i=0;i<130;i++){const an=rand()*6.28,r=5.6+rand()*3.4;
      gem(a,'#f6c8d8',-11+Math.cos(an)*r,.06,-7+Math.sin(an)*r,.34,.05,.26)}
    for(const [tx,tz] of [[-24,-16],[22,-17],[-27,6],[26,14]])
      for(let i=0;i<36;i++)gem(a,['#c94f38','#e86a3a','#d94f5a'][i%3],
        tx+(rand()-.5)*7,.06,tz+(rand()-.5)*7,.36,.05,.28);
    // 飞盘草坪圈 + 听听小窝 + 秋千 + 石灯笼 + 菜畦
    ring(a,'#fdf6e0',16,.09,-2,5.6,.09);
    ring(a,'#f6a8c0',16,.1,-2,2.2,.07);
    box(a,'#c98a5c',24,.55,4,2.1,1.1,1.8);
    const dr=mesh(a,new T.ConeGeometry(1.7,1,4),'#a84a38',24,1.6,4);dr.rotation.y=Math.PI/4;
    box(a,'#5a4632',24,.5,4.95,.95,.9,.12);
    {const pm=finishes.plaquePlane('听听的窝',1.4,.5);pm.position.set(24,1.2,5.02);a.add(pm)}
    box(a,'#8a5f3c',6,1.7,14,.18,3.4,.18);box(a,'#8a5f3c',9.4,1.7,14,.18,3.4,.18);
    box(a,'#8a5f3c',7.7,3.45,14,3.9,.18,.18);
    box(a,'#e8dcc0',7.15,2,14,.05,2.6,.05);box(a,'#e8dcc0',8.25,2,14,.05,2.6,.05);
    box(a,'#c98a5c',7.7,.68,14,1.5,.14,.6);
    for(const [x,z] of [[-4,-13],[3,9],[21,-9],[-19,-11]]){
      pillar(a,'#9aa39a',x,.55,z,.32,.42,1.1,8);gem(a,'#ffd76a',x,1.38,z,.36,.44,.36);
      box(a,'#7d7263',x,1.82,z,1,.2,1)}
    for(let i=0;i<3;i++){box(a,'#7a5a3c',-26,.28,12+i*2.4,5.2,.5,1.8);
      for(let j=0;j<7;j++)gem(a,'#6db85a',-28.1+j*.72,.72,12+i*2.4,.3,.44,.3)}
    mark('home','frisbee','和听听玩飞盘',16,-2,3.6);
    mark('home','portal','回小家屋内',0,12,2.6);
    window.__backyard={pond:[-11,-7],lawn:[16,-2],bounds:[34,24]};
  })();
  // 落樱缤纷：池边樱花粉瓣飘落（home 专属，半频）
  (function backyardPetals(){
    const N=260,pos=new Float32Array(N*3),meta=[];
    for(let i=0;i<N;i++)meta.push({x:-11+(rand()-.5)*22,z:-7+(rand()-.5)*20,
      y:rand()*6,ph:rand()*6.28,sp:.35+rand()*.4});
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));
    const pts=new T.Points(geo,new T.PointsMaterial({color:'#f6b8d0',size:.22,transparent:true,opacity:.9,depthWrite:false}));
    home.add(pts);
    let tick=0;
    animators.push(t=>{if(realm!=='home'||(tick++%2))return;
      for(let i=0;i<N;i++){const m=meta[i];
        pos[i*3]=m.x+Math.sin(t*.8+m.ph)*1.1;
        pos[i*3+1]=.25+((m.y-t*m.sp)%6+6)%6;
        pos[i*3+2]=m.z+Math.cos(t*.6+m.ph)*.8}
      geo.attributes.position.needsUpdate=true});
  })();
  /* 飞盘小游戏动画：抛出弧线→听听追逐跃起衔住→叼回→爱心。
     仅听听（game.js 校验 breed），scene 只负责精致动画。 */
  const frisbeeDisc=(()=>{const g=group(home,16,.35,-2);
    /* 第39轮 飞盘不可见根因：disc 在 staticSweep(home) 之前创建且未标
       noBatch，两个 mesh 被烘焙进静态合并体并从 group 移除，动画只剩
       空 group 在动。现整组 noBatch+透明发光材质双保险，尺寸放大。 */
    g.userData.noBatch=true;
    const d=pillar(g,'#ff4d7d',0,0,0,.58,.64,.12,24);
    d.material=new T.MeshStandardMaterial({color:'#ff4d7d',emissive:'#c2184f',
      emissiveIntensity:.85,transparent:true,opacity:.97,roughness:.35});
    const r=ring(g,'#ffffff',0,.08,0,.42,.07);
    r.material=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.95});
    const dot=gem(g,'#ffe45e',0,.12,0,.16,.1,.16);
    dot.material=new T.MeshBasicMaterial({color:'#ffe45e',transparent:true,opacity:.98});
    g.traverse(o=>{o.userData.noBatch=true;o.castShadow=false});
    g.visible=true;return g})();
  let frisbeeAnim=null;
  function playFrisbee(done){
    if(frisbeeAnim||realm!=='home')return false;
    const hp=hero.position.clone(),fp=fox.position.clone();
    const dir=V(Math.sin(playerAngle),0,Math.cos(playerAngle));
    const target=V(hp.x+dir.x*11,.35,hp.z+dir.z*11);
    target.x=Math.max(-30,Math.min(30,target.x));target.z=Math.max(-20,Math.min(20,target.z));
    frisbeeAnim={t0:performance.now()/1000,phase:'throw',from:V(hp.x,1.5,hp.z),target,foxFrom:fp,done,caught:false};
    frisbeeDisc.visible=true;
    return true;
  }
  window.__playFrisbee=playFrisbee;
  window.__frisbeeState=()=>({anim:frisbeeAnim?{phase:frisbeeAnim.phase,caught:frisbeeAnim.caught}:null,disc:{visible:frisbeeDisc.visible,children:frisbeeDisc.children.length,x:+frisbeeDisc.position.x.toFixed(2),y:+frisbeeDisc.position.y.toFixed(2),z:+frisbeeDisc.position.z.toFixed(2)},fox:{x:+fox.position.x.toFixed(2),y:+fox.position.y.toFixed(2),z:+fox.position.z.toFixed(2)}});
  animators.push(t=>{
    if(!frisbeeAnim)return;
    const A=frisbeeAnim,u=(performance.now()/1000-A.t0);
    if(A.phase==='throw'){const k=Math.min(1,u/1.5);
      frisbeeDisc.position.lerpVectors(A.from,A.target,k);
      frisbeeDisc.position.y=1.5+Math.sin(k*Math.PI)*2.2-k*1.15;
      frisbeeDisc.rotation.y=t*14;frisbeeDisc.rotation.x=Math.sin(k*Math.PI)*.5;
      fox.position.lerpVectors(A.foxFrom,V(A.target.x,0,A.target.z),Math.min(1,k*1.08));
      fox.rotation.y=Math.atan2(A.target.x-A.foxFrom.x,A.target.z-A.foxFrom.z);
      if(k>.82)fox.position.y=Math.sin((k-.82)/.18*Math.PI)*.85; // 跃起衔盘
      if(k>=1){A.phase='return';A.t0=performance.now()/1000;A.caught=true;
        burst(A.target.x,1,A.target.z,'#f6a8c0',16)}}
    else{const k=Math.min(1,u/1.7),back=V(hero.position.x,0,hero.position.z);
      fox.position.lerpVectors(A.target,back,k);fox.position.y=Math.abs(Math.sin(k*14))*.14;
      fox.rotation.y=Math.atan2(back.x-A.target.x,back.z-A.target.z);
      frisbeeDisc.position.set(fox.position.x,.72+fox.position.y,fox.position.z+.35);
      frisbeeDisc.rotation.set(.4,t*3,0);
      if(k>=1){frisbeeAnim=null;fox.position.y=0;
        frisbeeDisc.position.set(16,.35,-2);frisbeeDisc.rotation.set(0,0,0);
        burst(hero.position.x,1.4,hero.position.z,'#f26a8a',20);
        patState={t0:clock,mode:'hop',actor:fox};
        if(A.done)A.done()}}
  });
  /* ===== 第40轮 我的小家内饰升级 + 做饭/吃饭可见动画 =====
     内饰契合外部大平层：现代中式——胡桃木格栅墙、落地窗暖光+纱帘、
     石材灶台台面、布艺沙发区、听听窝精修（软垫/毯/小屋顶/饭盆/玩具）。
     做饭：女主角走到灶台前搅拌（勺子绕锅转、锅盖跳动、火焰跳动、
     蒸汽升腾、食材入锅），灵宠在旁期待蹦跳；吃饭：女主角坐餐桌边
     筷子夹菜点头咀嚼、饭团渐小、碗上蒸汽，灵宠低头吃自己碗。
     全部 noBatch（飞盘教训：动画件绝不进静态合并）。 */
  const kitchen=(()=>{const root=roots.playerInside;const g=group(root,0,0,0);
    g.userData.noBatch=true;
    const M=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:o.r??.65,
      metalness:o.m??0,emissive:o.e||'#000000',emissiveIntensity:o.ei??0,
      transparent:!!o.t,opacity:o.o??1});
    const put=(o,mat)=>{if(mat)o.material=mat;o.userData.noBatch=true;o.castShadow=false;return o};
    // 胡桃木格栅墙（后墙西段，现代中式）
    for(let i=0;i<17;i++)put(box(g,i%2?'#8a6238':'#7a5636',-4.6+i*.34,2.6,-6.84,.17,5.2,.07),
      M(i%2?'#966f42':'#845c34',{r:.55}));
    put(box(g,'#5d4632',-1.9,5.05,-6.8,5.9,.22,.14),M('#6b4f36'));
    // 落地窗强化：深框+纱帘+暖光+窗台绿植（与外部落地玻璃呼应）
    put(box(g,'#4a3b2c',4.6,4.86,-6.8,5.1,.18,.16),M('#54432f'));
    put(box(g,'#4a3b2c',4.6,1.44,-6.8,5.1,.18,.16),M('#54432f'));
    for(const sd of[-1,1]){const cur=put(box(g,'#fff3e0',4.6+sd*2.28,3.15,-6.72,.62,3.3,.05),
      M('#fff6e8',{t:true,o:.55,r:.9}));cur.renderOrder=2}
    {const glow=new T.Mesh(new T.PlaneGeometry(4.7,3.2),
      new T.MeshBasicMaterial({color:'#ffca7a',transparent:true,opacity:.16,
        blending:T.AdditiveBlending,depthWrite:false}));
     glow.position.set(4.6,3.15,-6.66);glow.renderOrder=2;glow.userData.noBatch=true;g.add(glow)}
    put(pillar(g,'#c96a52',6.55,1.68,-6.55,.2,.16,.34,10),M('#c96a52'));
    for(let i=0;i<6;i++){const lf=put(gem(g,'#5da85e',6.55+Math.cos(i)*.16,2.05,-6.55+Math.sin(i)*.1,.11,.3,.07),M('#5da85e'));}
    // 层叠地毯（客厅区）
    put(box(g,'#e8dcc4',.6,.055,1.4,7.6,.035,4.6),M('#e8dcc4',{r:.95}));
    put(box(g,'#d8c4a4',.6,.075,1.4,7,.03,4),M('#dcc8a8',{r:.95}));
    put(box(g,'#c96a6a',.6,.09,1.4,6.2,.025,3.3),M('#e2cdb2',{r:.95}));
    // 灶台：石材台面+深木柜体+铜把手+抽油烟机暖光条
    const stove=group(g,1.8,0,-5.85);stove.userData.noBatch=true;
    put(box(stove,'#6b4f36',0,.52,0,3.6,1.04,1.15),M('#74563a',{r:.5}));
    put(box(stove,'#d8d2c4',0,1.1,0,3.8,.13,1.32),M('#ddd6c8',{r:.28}));
    for(let i=0;i<3;i++){put(box(stove,'#5d4632',-1.18+i*1.18,.52,.6,1.02,.88,.04),M('#63492f',{r:.5}));
      put(box(stove,'#c9964c',-1.18+i*1.18,.86,.64,.42,.05,.05),M('#c9964c',{m:.7,r:.3}))}
    put(box(stove,'#8a938a',0,3.55,-.28,2.6,.16,.95),M('#7d8a90',{m:.45,r:.35}));
    put(box(stove,'#6e7a80',0,4.25,-.42,1.1,1.3,.6),M('#75828a',{m:.45,r:.35}));
    put(box(stove,'#ffd98a',0,3.45,.12,2.3,.06,.08),M('#ffd98a',{e:'#ffb84c',ei:1.6}));
    obstacles.push({zone:'playerInside',x:1.8,z:-5.85,w:1.95,d:.72,floor:0});
    // 灶眼+火焰（动画件）
    put(pillar(stove,'#3a3a42',-.45,1.19,0,.58,.58,.05,20),M('#3a3a42',{r:.4}));
    put(pillar(stove,'#3a3a42',.85,1.19,0,.4,.4,.05,18),M('#3a3a42',{r:.4}));
    const flames=[];
    for(let i=0;i<7;i++){const a=i/7*6.28;
      const f=put(mesh(stove,new T.ConeGeometry(.11,.42,8),i%2?'#ff9a4c':'#5ab8e8',
        -.45+Math.cos(a)*.34,1.32,Math.sin(a)*.34),
        M(i%2?'#ff9a4c':'#5ab8e8',{e:i%2?'#ff7a2e':'#2e8ac9',ei:1.8,t:true,o:.92}));
      f.visible=false;flames.push(f)}
    // 锅+锅盖+汤面泡泡+勺子（动画件）
    const pot=group(stove,-.45,1.22,0);pot.userData.noBatch=true;
    put(pillar(pot,'#8a8f96',0,.24,0,.56,.44,.48,22),M('#9aa0a8',{m:.75,r:.3}));
    put(ring(pot,'#c9964c',0,.48,0,.56,.045),M('#c9964c',{m:.7,r:.3}));
    const soup=put(pillar(pot,'#f2c96a',0,.47,0,.5,.5,.05,22),
      M('#f2c96a',{e:'#c98a2e',ei:.35,r:.25}));
    const bubbles=[];
    for(let i=0;i<8;i++){const b=put(gem(pot,'#fff2cc',(i%3-1)*.24,.52,((i/3)|0-1)*.2,.09,.06,.09),
      M('#fff6dc',{e:'#e8b64c',ei:.5}));b.visible=false;bubbles.push(b)}
    const lid=group(pot,.18,.56,-.1);lid.userData.noBatch=true;
    put(pillar(lid,'#b8bec6',0,.05,0,.2,.56,.14,22),M('#c2c8d0',{m:.75,r:.28}));
    put(gem(lid,'#8a6238',0,.2,0,.11,.1,.11),M('#8a6238'));
    const ladle=group(pot,0,.5,0);ladle.userData.noBatch=true;ladle.visible=false;
    {const handle=put(box(ladle,'#a4713e',.34,.42,0,.07,1.05,.07),M('#a4713e'));
     handle.rotation.z=-.55;
     put(gem(ladle,'#c9ced6',.08,.02,0,.17,.07,.17),M('#c9ced6',{m:.7,r:.3}))}
    // 水壶+调料罐+砧板蔬菜（灶台生活气）
    put(gem(stove,'#7ab8c9',.85,1.48,0,.34,.36,.34),M('#7ab8c9',{m:.4,r:.35}));
    put(box(stove,'#5a7a8a',1.18,1.62,0,.3,.09,.09),M('#5a7a8a')).rotation.z=.6;
    for(let i=0;i<3;i++){put(pillar(stove,['#c94f4f','#e8a13c','#5da85e'][i],-1.55+i*.42,1.36,-.42,.13,.13,.4,10),
      M(['#c94f4f','#e8a13c','#5da85e'][i],{r:.4}));
      put(pillar(stove,'#8a6238',-1.55+i*.42,1.6,-.42,.14,.14,.08,10),M('#8a6238'))}
    put(box(stove,'#d8b47e',1.5,1.2,.28,.75,.06,.55),M('#d8b47e',{r:.6}));
    for(let i=0;i<4;i++)put(gem(stove,['#5da85e','#e86a5a','#f28a4c','#a8cc5e'][i],
      1.32+(i%2)*.34,1.32,.16+((i/2)|0)*.26,.14,.12,.14),M(['#5da85e','#e86a5a','#f28a4c','#a8cc5e'][i]));
    // 挂杆厨具（后墙）
    put(box(g,'#c9964c',1.8,2.85,-6.78,3.2,.06,.06),M('#c9964c',{m:.7,r:.3}));
    for(let i=0;i<4;i++){put(box(g,'#8a8f96',.7+i*.72,2.5,-6.76,.09,.62,.04),M('#9aa0a8',{m:.6,r:.35}));
      put(gem(g,'#c9ced6',.7+i*.72,2.14,-6.76,.15,.17,.05),M('#c9ced6',{m:.6,r:.35}))}
    // 蒸汽精灵（锅/碗共用池）
    const steamTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;
      const x=c.getContext('2d'),gr=x.createRadialGradient(32,32,2,32,32,30);
      gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(.55,'rgba(255,255,255,.45)');
      gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.fillRect(0,0,64,64);
      return new T.CanvasTexture(c)})();
    const steams=[];
    for(let i=0;i<16;i++){const sp=new T.Sprite(new T.SpriteMaterial({map:steamTex,
      transparent:true,opacity:0,depthWrite:false}));
      sp.userData.noBatch=true;sp.visible=false;g.add(sp);
      steams.push({sp,ph:i/16,off:(i%5-2)*.13})}
    // 食材入锅小件
    const ings=[];
    for(let i=0;i<7;i++){const o=put(gem(g,['#ffffff','#5da85e','#e86a5a','#f2c96a'][i%4],0,-9,0,.1,.09,.1),
      M(['#ffffff','#5da85e','#e86a5a','#f2c96a'][i%4]));o.visible=false;ings.push(o)}
    // 餐桌碗筷（桌 -2.6,2.4）：女主角碗+饭团+筷子，灵宠碗在桌边地面
    const heroBowl=group(g,-2.0,.86,2.4);heroBowl.userData.noBatch=true;
    put(pillar(heroBowl,'#7ab8c9',0,.09,0,.3,.18,.18,18),M('#7ab8c9',{r:.3}));
    const rice=put(gem(heroBowl,'#ffffff',0,.2,0,.24,.13,.24),M('#ffffff',{r:.9}));
    put(gem(heroBowl,'#5da85e',.1,.28,.06,.08,.06,.08),M('#5da85e'));
    const petBowl=group(g,-2.6,.02,3.85);petBowl.userData.noBatch=true;
    put(pillar(petBowl,'#f2a8b8',0,.1,0,.36,.24,.2,18),M('#f2a8b8',{r:.35}));
    const petFood=put(gem(petBowl,'#e8b87a',0,.22,0,.28,.12,.28),M('#e8b87a',{r:.9}));
    const chop=group(g,-1.75,1.25,2.4);chop.userData.noBatch=true;chop.visible=false;
    for(const sd of[-1,1]){const st=put(box(chop,'#8a5a34',0,0,sd*.055,.62,.035,.035),M('#8a5a34'));
      st.rotation.z=.5}
    put(gem(chop,'#ffffff',-.26,-.14,0,.09,.07,.09),M('#ffffff'));
    // 餐桌吊灯（暖光）
    put(box(g,'#6e5638',-2.6,4.55,2.4,.05,1.3,.05),M('#6e5638'));
    put(mesh(g,new T.ConeGeometry(.62,.55,18),'#c96a52',-2.6,3.85,2.4),M('#c96a52',{r:.45}));
    put(gem(g,'#ffd98a',-2.6,3.62,2.4,.17,.2,.17),M('#ffd98a',{e:'#ffb84c',ei:1.8}));
    // 沙发区（东南）：布艺沙发+抱枕+茶几+落地灯+书
    const sofa=group(g,0,-.42,3.05);sofa.rotation.y=Math.PI/2;sofa.userData.noBatch=true;
    put(box(sofa,'#8a8f96',0,.42,0,3.1,.62,1.25),M('#8a8f96',{r:.95}));
    put(box(sofa,'#7d828a',0,.95,.52,3.1,1.05,.32),M('#7d828a',{r:.95}));
    for(const sd of[-1,1])put(box(sofa,'#7d828a',sd*1.45,.72,0,.34,1.05,1.25),M('#7d828a',{r:.95}));
    for(let i=0;i<3;i++)put(box(sofa,['#a8cc3c','#3aa8c9','#e86a5a'][i],-1+i,0.82,.28,.62,.62,.18),
      M(['#a8cc3c','#3aa8c9','#e86a5a'][i],{r:.95})).rotation.x=-.18;
    put(box(sofa,'#e86a8a',-.95,.78,-.28,.85,.1,.72),M('#e88aa0',{r:.95})).rotation.y=.25;
    obstacles.push({zone:'playerInside',x:0,z:3.05,w:.55,d:1.65,floor:0});
    put(box(g,'#8a6238',1.55,-.06,3.05,1.5,.12,1.9),M('#966f42',{r:.45}));
    for(const sd of[-1,1])put(box(g,'#7a5636',1.55,-.25,3.05+sd*.8,.7,.34,.12),M('#7a5636'));
    obstacles.push({zone:'playerInside',x:1.55,z:3.05,w:.85,d:1,floor:0});
    for(let i=0;i<3;i++)put(box(g,['#c94f4f','#3f8a94','#e8a13c'][i],1.55,.06+i*.11,3.05,.62,.09,.45),
      M(['#c94f4f','#3f8a94','#e8a13c'][i],{r:.7})).rotation.y=i*.22;
    put(pillar(g,'#7ab8c9',1.95,.13,3.55,.16,.12,.26,12),M('#7ab8c9',{r:.35}));
    put(pillar(g,'#5d4632',-.6,1.05,5.9,.06,.09,2.1,8),M('#5d4632'));
    put(mesh(g,new T.ConeGeometry(.46,.55,16),'#f2d492',-.6,2.3,5.9),M('#f2d492',{e:'#e8a13c',ei:.55,r:.8}));
    // 听听窝精修（原窝 3.1,1.6）：软垫+毯+小屋顶+饭盆+玩具球+牌
    const nest=group(g,6.9,0,1.9);nest.userData.noBatch=true;
    put(pillar(nest,'#f6c8d4',0,.16,0,1.02,1.1,.3,22),M('#f6c8d4',{r:.95}));
    put(pillar(nest,'#fff6e6',0,.3,0,.82,.9,.16,22),M('#fff6e6',{r:.95}));
    put(box(nest,'#a8d8e8',.42,.42,.3,.72,.09,.55),M('#a8d8e8',{r:.95})).rotation.y=.4;
    for(const [px,pz] of [[-.95,-.75],[.95,-.75],[-.95,.75],[.95,.75]])
      put(box(nest,'#a4713e',px,.85,pz,.11,1.7,.11),M('#a4713e',{r:.55}));
    const nestRoof=put(mesh(nest,new T.ConeGeometry(1.65,.72,4),'#c96a52',0,2.05,0),M('#c96a52',{r:.6}));
    nestRoof.rotation.y=Math.PI/4;nestRoof.scale.set(1,1,.82);
    {const pm=finishes.plaquePlane('听听的窝',1.25,.44);pm.position.set(0,1.62,.86);
     pm.userData.noBatch=true;nest.add(pm)}
    put(pillar(nest,'#7ab8c9',1.35,.13,.55,.3,.2,.24,16),M('#7ab8c9',{r:.35}));
    put(gem(nest,'#e86a8a',-1.3,.24,.75,.24,.24,.24),M('#e86a8a',{r:.5}));
    put(ring(nest,'#ffffff',-1.3,.24,.75,.24,.045),M('#ffffff'));
    // 墙面装饰画（左墙）+ 玄关绿植
    for(let i=0;i<2;i++){put(box(g,'#7a5636',-8.84,3.1,-.6+i*2.1,.08,1.5,1.15),M('#7a5636'));
      const art=finishes.plaquePlane(i?'家和':'山水',.95,1.3);
      art.position.set(-8.78,3.1,-.6+i*2.1);art.rotation.y=Math.PI/2;
      art.userData.noBatch=true;g.add(art)}
    /* ===== 第40轮追加 小家可走动新地图（按参考图）=====
       下沉式客厅（灰沙发/彩抱枕/壁炉/书墙）+ 厨房 + 卧室，
       全屋日系浅木：格栅屏风、水墨三联画、榻榻米茶桌、围炉吊壶。
       下沉区地面 -0.42（interiorGroundAt 同步），四边木台阶可上下。 */
    const PIT={x0:-1.2,x1:5.6,z0:.4,z1:5.6,y:-.42};
    // 全屋浅木地板条（日系木质感，盖原地板）
    for(let i=0;i<24;i++)put(box(g,i%2?'#d8b47e':'#e0bc88',0,.035,-6.9+i*.6,18,.03,.56),
      M(i%2?'#dbb57f':'#e3c08a',{r:.62}));
    // 下沉客厅：坑底深木地板+四边台阶+坑壁
    put(box(g,'#a4713e',(PIT.x0+PIT.x1)/2,PIT.y+.03,(PIT.z0+PIT.z1)/2,
      PIT.x1-PIT.x0,.06,PIT.z1-PIT.z0),M('#a87a48',{r:.55}));
    for(let i=0;i<9;i++)put(box(g,i%2?'#966f42':'#a87a48',(PIT.x0+PIT.x1)/2,PIT.y+.075,
      PIT.z0+.35+i*.62,PIT.x1-PIT.x0-.2,.03,.56),M(i%2?'#9a7444':'#ac7f4c',{r:.55}));
    put(box(g,'#8a6238',PIT.x0-.12,PIT.y/2,(PIT.z0+PIT.z1)/2,.24,-PIT.y,PIT.z1-PIT.z0),M('#8a6238'));
    put(box(g,'#8a6238',PIT.x1+.12,PIT.y/2,(PIT.z0+PIT.z1)/2,.24,-PIT.y,PIT.z1-PIT.z0),M('#8a6238'));
    put(box(g,'#8a6238',(PIT.x0+PIT.x1)/2,PIT.y/2,PIT.z0-.12,PIT.x1-PIT.x0,-PIT.y,.24),M('#8a6238'));
    // 南/西两级台阶（进出下沉区）
    put(box(g,'#c49a68',2.2,-.14,PIT.z1+.28,2.6,.28,.55),M('#c49a68',{r:.55}));
    put(box(g,'#b98a52',2.2,-.3,PIT.z1-.05,2.6,.24,.4),M('#b98a52',{r:.55}));
    put(box(g,'#c49a68',PIT.x0-.42,-.14,3,.6,.28,2.2),M('#c49a68',{r:.55}));
    // 书墙（下沉区北缘低书架+彩色书脊，图一）
    const bookWall=group(g,2.2,PIT.y,PIT.z0+.42);bookWall.userData.noBatch=true;
    put(box(bookWall,'#7a5636',0,.55,0,5.6,1.1,.42),M('#7a5636',{r:.5}));
    for(let lvl=0;lvl<2;lvl++)for(let i=0;i<22;i++)
      put(box(bookWall,['#c94f4f','#3f8a94','#e8a13c','#5d9474','#7d6ab0','#e8dcc0'][(i+lvl*3)%6],
        -2.55+i*.24,.32+lvl*.5,.24,.17,.42,.06),
        M(['#c94f4f','#3f8a94','#e8a13c','#5d9474','#7d6ab0','#e8dcc0'][(i+lvl*3)%6],{r:.8}));
    obstacles.push({zone:'playerInside',x:2.2,z:PIT.z0+.42,w:2.85,d:.35,floor:0});
    // 红鼓凳（图一壁炉旁）+ 橙垫
    put(pillar(g,'#b83a2e',6.6,.42,-.6,.55,.6,.84,18),M('#b83a2e',{r:.45}));
    put(pillar(g,'#f2d492',6.6,.88,-.6,.56,.56,.08,18),M('#f2d492',{r:.7}));
    obstacles.push({zone:'playerInside',x:6.6,z:-.6,w:.65,d:.65,floor:0});
    // 围炉 irori（下沉区东南）：灰坑+柴+吊壶+黑圆垫
    const irori=group(g,4.35,PIT.y,4.35);irori.userData.noBatch=true;
    put(box(irori,'#8a7a68',0,.05,0,1.7,.1,1.15),M('#8a7a68',{r:.95}));
    put(box(irori,'#6e5f4e',0,.11,0,1.45,.04,.92),M('#6e5f4e',{r:1}));
    for(let i=0;i<4;i++){const log=put(pillar(irori,'#4a3828',(i%2-.5)*.4,.2,(i<2?-.18:.18),.07,.07,.85,7),M('#4a3828'));
      log.rotation.z=Math.PI/2;log.rotation.y=i*.7}
    for(let i=0;i<3;i++)put(gem(irori,i%2?'#ff9a4c':'#ffd76a',(i-1)*.22,.3,(i%2)*.16-.08,.13,.3,.13),
      M(i%2?'#ff9a4c':'#ffd76a',{e:'#ff7a2e',ei:1.5,t:true,o:.9}));
    put(pillar(irori,'#5a5a66',0,2.5,0,.045,.045,3.4,8),M('#5a5a66',{m:.6,r:.4}));
    put(gem(irori,'#2e2e34',0,.82,0,.3,.34,.3),M('#2e2e34',{m:.5,r:.45}));
    put(ring(irori,'#2e2e34',0,1.22,0,.2,.035),M('#2e2e34',{m:.5,r:.45}));
    for(const [cx,cz] of [[-1.35,0],[1.35,0],[0,-1.05],[0,1.05]])
      put(pillar(irori,'#2e2e34',cx,.14,cz,.42,.46,.26,16),M('#33333a',{r:.85}));
    obstacles.push({zone:'playerInside',x:4.35,z:4.35,w:.95,d:.7,floor:0});
    // 格栅屏风（卧室隔断，图二/三）：浅木竖格+横档
    function shoji(x,z,rot,w=3.4,h=3.6){
      const sc=group(g,x,0,z);sc.rotation.y=rot;sc.userData.noBatch=true;
      const n=Math.floor(w/.28);
      for(let i=0;i<=n;i++)put(box(sc,'#d8b47e',-w/2+i*.28,h/2,0,.07,h,.07),M('#dbb57f',{r:.55}));
      for(const yy of[.12,h*.36,h*.64,h-.12])put(box(sc,'#c49a68',0,yy,0,w,.1,.09),M('#c49a68',{r:.55}));
      put(box(sc,'#fff6e6',0,h/2,-.045,w,h,.02),M('#fff8ec',{t:true,o:.34,r:.95}));
      sc.traverse(o=>o.userData.noBatch=true);return sc;
    }
    shoji(-3.6,-4.2,Math.PI/2,3.2); // 南端留门洞          // 卧室东隔断
    obstacles.push({zone:'playerInside',x:-3.6,z:-4.2,w:.18,d:1.65,floor:0});
    shoji(-7,-.9,0,3); // 东侧留 0.9 门洞进卧室                    // 卧室南隔断（留门洞在东侧）
    obstacles.push({zone:'playerInside',x:-7,z:-.9,w:1.55,d:.18,floor:0});
    shoji(5.9,-3.6,Math.PI/2,3.2);            // 厨房东格栅（后门侧留通路）
    obstacles.push({zone:'playerInside',x:5.9,z:-3.6,w:.18,d:1.65,floor:0});
    // 障子拉门（后墙西段，图四榻榻米房背景）
    for(let d=0;d<3;d++){const dx=-7.6+d*1.85;
      put(box(g,'#fff8ec',dx,2.1,-6.8,1.7,4.2,.06),M('#fff8ec',{r:.95}));
      for(let i=0;i<5;i++)put(box(g,'#c49a68',dx-.68+i*.34,2.1,-6.75,.05,4.2,.04),M('#c49a68'));
      for(let i=0;i<7;i++)put(box(g,'#c49a68',dx,.35+i*.58,-6.75,1.7,.05,.04),M('#c49a68'));
      put(box(g,'#8a6238',dx,4.24,-6.74,1.78,.1,.08),M('#8a6238'))}
    // 水墨三联画（后墙中段，图二）：程序水墨山峦贴图
    const inkTex=(()=>{const c=document.createElement('canvas');c.width=256;c.height=384;
      const x=c.getContext('2d');x.fillStyle='#f6f0e2';x.fillRect(0,0,256,384);
      for(let layer=0;layer<4;layer++){x.fillStyle=['rgba(90,120,125,.35)','rgba(60,90,95,.5)',
        'rgba(40,65,70,.68)','rgba(25,45,50,.85)'][layer];
        x.beginPath();x.moveTo(0,384);
        for(let px=0;px<=256;px+=16)x.lineTo(px,120+layer*55+Math.sin(px*.045+layer*2.2)*42+Math.sin(px*.13+layer)*14);
        x.lineTo(256,384);x.fill()}
      x.fillStyle='rgba(200,70,50,.85)';x.beginPath();x.arc(196,72,17,0,6.3);x.fill();
      const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;return tx})();
    for(let i=0;i<3;i++){const px=-2.9+i*1.35;
      put(box(g,'#8a6238',px,3.15,-6.82,1.22,2.5,.07),M('#8a6238'));
      const art=new T.Mesh(new T.PlaneGeometry(1.08,2.36),
        new T.MeshStandardMaterial({map:inkTex,roughness:.9}));
      art.position.set(px,3.15,-6.77);art.userData.noBatch=true;g.add(art)}
    // 榻榻米区（西侧餐茶区，图四）：席面网格+灰坐垫+球形吊灯组
    for(let ix=0;ix<3;ix++)for(let iz=0;iz<3;iz++)
      put(box(g,(ix+iz)%2?'#dcc894':'#e4d2a2',-4.6+ix*1.85,.075,.9+iz*1.85,1.78,.05,1.78),
        M((ix+iz)%2?'#dcc894':'#e4d2a2',{r:.95}));
    for(const [cx,cz] of [[-3.9,2.4],[-1.3,3.6],[-3.9,3.6],[-1.3,1.2]])
      put(box(g,'#9a9aa2',cx,.2,cz,.78,.3,.78),M('#9a9aa2',{r:.95}));
    put(box(g,'#6e5638',-2.6,4.9,2.4,.05,.9,.05),M('#6e5638'));
    for(let i=0;i<7;i++){const a=i/6*6.28;
      put(gem(g,'#fff6e6',-2.6+(i?Math.cos(a)*.55:0),4.35+(i?Math.sin(a*2)*.14:.22),
        2.4+(i?Math.sin(a)*.55:0),.19,.19,.19),M('#fff6e6',{e:'#ffca7a',ei:.8,r:.6}))}
    // 卧室精修：低床头软包+床尾凳+衣柜+床头灯（西北）
    put(box(g,'#e8dcc4',-6.4,1.15,-6.55,2.5,1.7,.22),M('#e8dcc4',{r:.95}));
    for(let i=0;i<4;i++)put(box(g,'#d8c4a4',-7.35+i*.63,1.15,-6.42,.5,1.5,.08),M('#d8c4a4',{r:.95}));
    put(box(g,'#c9a878',-6.4,.42,-1.95,2.2,.5,.55),M('#c9a878',{r:.8}));
    put(box(g,'#f2b8c6',-6.4,.72,-1.95,2,.14,.5),M('#f2b8c6',{r:.95}));
    obstacles.push({zone:'playerInside',x:-6.4,z:-1.95,w:1.15,d:.35,floor:0});
    put(box(g,'#d8b47e',-8.45,1.9,-4.6,.75,3.8,2.6),M('#dbb57f',{r:.55}));
    for(let i=0;i<3;i++)put(box(g,'#b98a52',-8.05,1.9,-5.45+i*.85,.05,3.5,.06),M('#b98a52'));
    put(pillar(g,'#5d4632',-4.9,.75,-5.9,.05,.08,1.5,8),M('#5d4632'));
    put(mesh(g,new T.ConeGeometry(.4,.5,14),'#f2d492',-4.9,1.72,-5.9),M('#f2d492',{e:'#e8a13c',ei:.6,r:.8}));
    // 玄关（南出口）：台阶+鞋柜+挂包钩
    put(box(g,'#c49a68',0,.1,6.35,3.4,.2,1.1),M('#c49a68',{r:.55}));
    put(box(g,'#d8b47e',-2.6,.55,6.3,1.9,1.1,.6),M('#dbb57f',{r:.55}));
    put(box(g,'#fff6e6',-2.6,1.14,6.3,1.95,.09,.65),M('#fff6e6',{r:.9}));
    obstacles.push({zone:'playerInside',x:-2.6,z:6.3,w:1,d:.4,floor:0});
    // 电视低柜（东墙，图三/四）
    put(box(g,'#d8b47e',8.45,.5,3.6,.7,1,4.2),M('#dbb57f',{r:.55}));
    put(box(g,'#2e2e34',8.72,2.15,3.6,.12,1.7,3),M('#2e2e34',{r:.3}));
    put(box(g,'#7ab8c9',8.65,2.15,3.6,.05,1.5,2.8),M('#8fc8dc',{e:'#4a7a9a',ei:.55,r:.25}));
    obstacles.push({zone:'playerInside',x:8.45,z:3.6,w:.45,d:2.15,floor:0});
    window.__homeZones={pit:PIT,kitchen:[1.8,-5.85],bedroom:[-6.4,-4.2],
      tatami:[-2.6,2.4],living:[2.2,3],irori:[4.35,4.35],nest:[6.9,1.9]};
    g.traverse(o=>{o.userData.noBatch=true});
    return {g,stove,pot,lid,ladle,flames,bubbles,steams,ings,heroBowl,rice,petBowl,petFood,chop,nest};
  })();
  let kitchenAnim=null;
  function startKitchenAnim(kind){
    if(realm!=='playerInside')return false;
    const cook=kind==='cook';
    kitchenAnim={kind,t0:performance.now()/1000,dur:cook?3.8:3.4,
      heroFrom:hero.position.clone(),foxFrom:fox.position.clone(),
      heroTo:cook?V(1.35,0,-4.3):V(-1.3,0,2.4),
      foxTo:cook?V(3.05,0,-4.15):V(-2.6,0,4.55),
      face:cook?Math.PI:-Math.PI/2,foxFace:cook?Math.atan2(1.35-3.05,-5.85+4.15):Math.PI,
      heartsAt:0};
    kitchen.ladle.visible=cook;kitchen.chop.visible=!cook;
    kitchen.flames.forEach(f=>f.visible=cook);
    kitchen.bubbles.forEach(b=>b.visible=cook);
    kitchen.ings.forEach(o=>o.visible=cook);
    kitchen.rice.scale.set(1,1,1);kitchen.petFood.scale.set(1,1,1);
    if(!cook)feedState={t0:clock};
    return true;
  }
  function endKitchenAnim(){
    kitchenAnim=null;
    kitchen.ladle.visible=false;kitchen.chop.visible=false;
    kitchen.flames.forEach(f=>f.visible=false);
    kitchen.bubbles.forEach(b=>b.visible=false);
    kitchen.ings.forEach(o=>o.visible=false);
    kitchen.steams.forEach(s=>{s.sp.visible=false;s.sp.material.opacity=0});
    kitchen.lid.position.set(.18,.56,-.1);kitchen.lid.rotation.set(0,0,0);
    if(hero.userData.body){hero.userData.body.rotation.x=0;hero.userData.body.rotation.z=0}
    if(fox.userData.body){fox.userData.body.rotation.x=0}
    hero.position.y=0;fox.position.y=0;
  }
  function updateKitchenAnim(dt,t){
    if(!kitchenAnim)return;
    if(realm!=='playerInside'){endKitchenAnim();return}
    const A=kitchenAnim,u=performance.now()/1000-A.t0,k=Math.min(1,u/A.dur);
    const moveK=Math.min(1,u/.75),ease=moveK*moveK*(3-2*moveK);
    hero.position.lerpVectors(A.heroFrom,A.heroTo,ease);
    fox.position.lerpVectors(A.foxFrom,A.foxTo,ease);
    playerAngle=A.face;hero.rotation.y=A.face;petAngle=A.foxFace;fox.rotation.y=A.foxFace;
    const hb=hero.userData.body,fb=fox.userData.body;
    if(moveK<1){ // 走过去：小步蹦跳
      if(hb)hb.position.y=Math.abs(Math.sin(u*11))*.09;
      if(fb)fb.position.y=Math.abs(Math.sin(u*13+1))*.07;
      return;
    }
    const a=u-.75; // 动作期
    if(A.kind==='cook'){
      // 女主角搅拌：身体前倾画圈摇摆
      if(hb){hb.position.y=Math.abs(Math.sin(a*5.2))*.05;
        hb.rotation.x=.22+Math.sin(a*5.2)*.09;hb.rotation.z=Math.cos(a*5.2)*.1}
      kitchen.ladle.position.set(Math.cos(a*5.2)*.22,.5,Math.sin(a*5.2)*.22);
      kitchen.ladle.rotation.y=-a*5.2;
      // 锅盖跳动冒汽
      const lift=Math.max(0,Math.sin(a*3.4))*.16;
      kitchen.lid.position.set(.18+lift*.5,.56+lift,-.1);
      kitchen.lid.rotation.z=lift*1.4;
      kitchen.flames.forEach((f,i)=>{const s=.85+Math.sin(t*17+i*2.1)*.3;
        f.scale.set(s,s*(1.1+Math.sin(t*23+i)*.35),s)});
      kitchen.bubbles.forEach((b,i)=>{const s=.7+Math.abs(Math.sin(t*6+i*1.7))*.8;
        b.scale.set(s,s,s)});
      // 食材弧线入锅（前 1.1s）
      kitchen.ings.forEach((o,i)=>{const ik=Math.min(1,Math.max(0,(a-i*.1)/.55));
        o.visible=ik<1;
        o.position.set(1.35+(1.35-1.35)*ik,1.7+Math.sin(ik*Math.PI)*.8-ik*.55,
          -4.55+(-5.85+4.55)*ik)});
      // 灵宠在旁期待蹦跳
      if(fb){fb.position.y=Math.abs(Math.sin(a*6.5))*.13;fb.rotation.x=-.08}
      fox.position.y=Math.abs(Math.sin(a*6.5))*.05;
      steamAt(1.35,1.95,-5.85,t,1);
    }else{
      // 女主角坐下吃饭：降低身位+点头咀嚼+筷子碗↔嘴
      hero.position.y=-.34;
      const chew=Math.sin(a*7.5);
      if(hb){hb.position.y=chew*.025;hb.rotation.x=.16+Math.max(0,chew)*.13;
        hb.rotation.z=Math.sin(a*3.75)*.045}
      const bite=(a%1.15)/1.15,reach=Math.sin(bite*Math.PI);
      kitchen.chop.position.set(-1.78-reach*.22,1.28+reach*.62,2.4);
      kitchen.chop.rotation.z=-reach*.55;
      const shrink=Math.max(.25,1-k*.85);
      kitchen.rice.scale.set(shrink,shrink,shrink);
      kitchen.petFood.scale.set(shrink,shrink,shrink);
      // 灵宠低头吃自己碗（eat clip 由 feedState 驱动）+ 身体起伏
      if(fb){fb.position.y=Math.abs(Math.sin(a*8))*.045;fb.rotation.x=.18+Math.sin(a*8)*.07}
      steamAt(-2.0,1.25,2.4,t,.55);
      if(a>A.heartsAt){A.heartsAt=a+1.1;
        burst(hero.position.x,2.1,hero.position.z,'#f6a8c0',7);
        burst(fox.position.x,1.15,fox.position.z,'#ffd166',6)}
    }
    if(k>=1)endKitchenAnim();
  }
  function steamAt(x,y,z,t,scale){
    kitchen.steams.forEach((s,i)=>{
      const cyc=(t*.42+s.ph)%1;
      s.sp.visible=true;
      s.sp.position.set(x+s.off+Math.sin((t+s.ph*6)*2.4)*.14*cyc,
        y+cyc*1.55*scale,z+Math.cos((t+s.ph*5)*2)*.08*cyc);
      const sc=(.34+cyc*.95)*scale;s.sp.scale.set(sc,sc*1.25,1);
      s.sp.material.opacity=Math.sin(cyc*Math.PI)*.62;
    });
  }
  window.__kitchen=kitchen;
  window.__kitchenState=()=>({anim:kitchenAnim?{kind:kitchenAnim.kind,
    u:+(performance.now()/1000-kitchenAnim.t0).toFixed(2)}:null,
    hero:{x:+hero.position.x.toFixed(2),y:+hero.position.y.toFixed(2),z:+hero.position.z.toFixed(2),
      bodyRx:+(hero.userData.body?.rotation.x||0).toFixed(3)},
    fox:{x:+fox.position.x.toFixed(2),z:+fox.position.z.toFixed(2),
      clip:fox.userData.curAnim||null,bodyRx:+(fox.userData.body?.rotation.x||0).toFixed(3)},
    ladle:{visible:kitchen.ladle.visible,x:+kitchen.ladle.position.x.toFixed(2),
      z:+kitchen.ladle.position.z.toFixed(2)},
    lidY:+kitchen.lid.position.y.toFixed(3),
    flames:kitchen.flames.filter(f=>f.visible).length,
    steam:kitchen.steams.filter(s=>s.sp.visible&&s.sp.material.opacity>.05).length,
    chop:{visible:kitchen.chop.visible,y:+kitchen.chop.position.y.toFixed(2)},
    riceScale:+kitchen.rice.scale.x.toFixed(2),
    nestChildren:kitchen.nest.children.length});
  /* ===== 第41轮 我的小家 = 独立整张可走动地图（类野外/后院）=====
     用户：屋内设计不错，但要一整张可以走动的新地图。原 18×14 剖面
     小屋核心（下沉客厅/厨房灶台/卧室/榻榻米/围炉/听听窝）保留，
     外扩为 52×36 整图（可走边界 ±24.6/±16.6）：西卧室翼、西南
     榻榻米茶室、北厨房岛台、东阳光房（听听玩耍区）、东南阅读角、
     南玄关前门（回城镇）、东北后门（去后院）。北/西高墙+落地窗，
     南/东低玻璃栏（相机东南上方，视线不挡）。静态件全入 batch。 */
  const homeMap=(()=>{const root=roots.playerInside;const g=group(root,0,0,0);
    beginBatch();
    const solid=(x,z,w,d)=>obstacles.push({zone:'playerInside',x,z,w,d,floor:0});
    const B=(c,x,y,z,w,h,d)=>box(g,c,x,y,z,w,h,d);
    const P=(c,x,y,z,t,b,h,n=14)=>pillar(g,c,x,y,z,t,b,h,n);
    const G=(c,x,y,z,w,h,d)=>gem(g,c,x,y,z,w,h,d);
    // 整图地基 + 全屋浅木地板（日系木质，核心区原地板在其上叠纹）
    B('#8a6a4a',0,-.34,0,53.4,.68,37.4);
    for(let i=0;i<30;i++)B(i%2?'#dcb87f':'#e4c28c',0,.015,-17.4+i*1.2,52,.05,1.14);
    for(let i=0;i<13;i++)B('#c49a68',-24+i*4,.045,0,.07,.02,36); // 板缝拼花线
    // 北墙（z=-17.6）+ 西墙（x=-25.6）：暖白墙+木裙+落地窗暖光格
    B('#f4e6c8',0,2.6,-17.6,52.4,5.2,.45);B('#f4e6c8',-25.6,2.6,0,.45,5.2,36.4);
    B('#b98a52',0,.55,-17.32,52.4,1.1,.1);B('#b98a52',-25.32,.55,0,.1,1.1,36.4);
    B('#7a5636',0,5.32,-17.6,52.6,.3,.6);B('#7a5636',-25.6,5.32,0,.6,.3,36.6);
    for(let i=0;i<9;i++){const x=-22+i*5.5;if(x>17)continue; // 北落地窗（后门段留空）
      B('#ffdfae',x,3.1,-17.34,4.2,3.3,.08);B('#5d4632',x,4.82,-17.3,4.4,.16,.12);
      B('#5d4632',x,1.38,-17.3,4.4,.16,.12);B('#5d4632',x,3.1,-17.3,.12,3.3,.12)}
    for(let i=0;i<6;i++){const z=-14+i*5.6; // 西落地窗
      B('#ffdfae',-25.34,3.1,z,.08,3.3,4.2);B('#5d4632',-25.3,4.82,z,.12,.16,4.4);
      B('#5d4632',-25.3,1.38,z,.12,.16,4.4);B('#5d4632',-25.3,3.1,z,.12,3.3,.12)}
    // 南/东低玻璃栏 + 木柱（整图围合感，相机不挡）
    B('#c9a878',0,.5,17.6,52.4,1,.35);B('#c9a878',25.6,.5,0,.35,1,36.4);
    B('#7a5636',0,1.06,17.6,52.6,.14,.5);B('#7a5636',25.6,1.06,0,.5,.14,36.6);
    for(let x=-24;x<=24;x+=6)B('#8a6238',x,1.9,17.6,.22,3.8,.22);
    for(let z=-15;z<=15;z+=6)B('#8a6238',25.6,1.9,z,.22,3.8,.22);
    B('#7a5636',0,3.85,17.6,52.6,.22,.4);B('#7a5636',25.6,3.85,0,.4,.22,36.6);
    // 核心隔断横梁（挂原牌匾/障子/水墨，墙已撤）
    B('#7a5636',0,5.28,-6.8,18.6,.26,.34);B('#7a5636',-9.1,5.28,0,.34,.26,14.6);
    for(const px of[-9.1,9.1])B('#8a6238',px,2.6,-6.8,.34,5.2,.34);
    // —— 玄关（南）：前门框+牌匾+鞋柜长凳+地垫 ——
    for(const sd of[-1,1])B('#6b4f36',sd*1.9,2.1,17.45,.4,4.2,.4);
    B('#6b4f36',0,4.35,17.45,4.4,.4,.45);
    B('#c96a52',0,.07,15.9,3.6,.06,2.2);B('#f2d492',0,.1,15.9,3,.04,1.7);
    B('#d8b47e',-4.6,.55,16.6,3.4,1.1,.9);B('#fff6e6',-4.6,1.14,16.6,3.5,.09,.95);
    solid(-4.6,16.6,1.75,.55);
    B('#c9a878',4.6,.42,16.6,3,.84,.8);solid(4.6,16.6,1.55,.5); // 换鞋长凳
    for(let i=0;i<4;i++)G(['#e86a5a','#7ab8c9','#f2d492','#5da85e'][i],3.6+i*.65,.18,15.9,.22,.14,.34);
    {const pm=finishes.plaquePlane('我的小家',2.6,.72);pm.position.set(0,3.55,17.2);
     pm.rotation.y=Math.PI;pm.userData.noBatch=true;g.add(pm)}
    // —— 后门（东北）：门框+通后院石径垫 ——
    for(const sd of[-1,1])B('#6b4f36',21+sd*1.7,2.1,-17.35,.4,4.2,.4);
    B('#6b4f36',21,4.35,-17.35,4,.4,.45);
    B('#a8cc9a',21,.07,-15.9,3.2,.06,2.4);B('#fdf6e0',21,.1,-15.9,2.5,.04,1.8);
    {const pm=finishes.plaquePlane('后院',1.5,.55);pm.position.set(21,3.6,-17.08);
     pm.userData.noBatch=true;g.add(pm)}
    // —— 西卧室翼（x -24..-11, z -16..-2）：大床+衣柜墙+书桌+阅读椅 ——
    B('#e8dcc4',-18,.06,-10,11,.05,9); // 卧室地毯
    B('#8a6238',-19,.4,-11.5,5.6,.55,3.6);B('#fff6e6',-19,.78,-11.5,5.3,.24,3.35);
    B('#f2b8c6',-18.2,.95,-11.5,3.6,.2,3.4);B('#ffffff',-21.2,1,-12.4,1.1,.24,1.3);
    B('#ffffff',-21.2,1,-10.6,1.1,.24,1.3);B('#e8dcc4',-22.2,1.5,-11.5,.35,2.6,3.8);
    solid(-19,-11.5,2.9,1.9);
    B('#d8b47e',-24.6,2,-5,1.1,4,9);solid(-24.6,-5,.65,4.6); // 衣柜墙
    for(let i=0;i<5;i++)B('#b98a52',-24.02,2,-8.6+i*1.8,.06,3.6,.08);
    B('#c49a68',-13.5,.78,-15.9,4.6,.14,1.5);solid(-13.5,-15.9,2.35,.85); // 书桌
    for(const sd of[-1,1])B('#8a5a34',-13.5+sd*2,.38,-15.9,.16,.76,1.3);
    B('#fff6e6',-14.2,.9,-15.9,1.1,.06,.8);G('#5da85e',-12.2,1.15,-16,.3,.42,.3);
    P('#5d4632',-15.6,1,-16,.05,.08,2,8);G('#ffd98a',-15.6,2.15,-16,.3,.36,.3);
    B('#9a9aa2',-13,.5,-8,1.7,.7,1.7);B('#8a8f96',-13,1.05,-8.75,1.7,1.1,.3);
    G('#e8a13c',-13,.95,-8.2,.42,.42,.2);solid(-13,-8,.95,.95); // 阅读椅
    P('#5d4632',-11.6,1.05,-9.6,.06,.09,2.1,8);
    {const sh=mesh(g,new T.ConeGeometry(.5,.6,16),'#f2d492',-11.6,2.35,-9.6);}
    // —— 西南榻榻米茶室（x -24..-12, z 3..15）——
    for(let ix=0;ix<4;ix++)for(let iz=0;iz<4;iz++)
      B((ix+iz)%2?'#dcc894':'#e4d2a2',-21.5+ix*2.9,.07,5+iz*2.9,2.8,.06,2.8);
    B('#8a6238',-18,.52,9.4,3.6,.16,2.2);solid(-18,9.4,1.85,1.15); // 茶桌
    for(const sd of[-1,1])B('#7a5636',-18+sd*1.55,.25,9.4,.18,.5,1.9);
    P('#5d7a8a',-18,.78,9.4,.34,.4,.3,14);P('#ffffff',-18.8,.68,8.8,.16,.13,.14,10);
    P('#ffffff',-17.2,.68,10,.16,.13,.14,10);G('#5da85e',-17.4,.85,9,.26,.36,.26);
    for(const [cx,cz] of [[-20.6,9.4],[-15.4,9.4],[-18,6.9],[-18,11.9]])
      B('#9a9aa2',cx,.22,cz,1,.34,1);
    B('#7a5636',-24.9,1.6,9.4,.5,3.2,4.6);solid(-24.9,9.4,.35,2.4); // 床之间壁龛
    G('#c94f6a',-24.55,1.5,9.4,.4,.62,.4);B('#f6e8cc',-24.55,2.55,9.4,.08,1.5,1.1);
    for(let i=0;i<6;i++)B('#d8b47e',-23.5+i*2.1,1.8,2.6,.09,3.6,.09); // 茶室北格栅（东留门洞）
    B('#c49a68',-18.2,3.55,2.6,12.6,.12,.12);solid(-18.2,2.6,6.4,.16);
    // —— 北厨房扩展（x 8..24, z -16..-6）：岛台+橱柜+冰箱+餐边柜 ——
    B('#6b4f36',14,.55,-10.5,6.4,1.1,2.2);B('#ddd6c8',14,1.16,-10.5,6.8,.14,2.5);
    solid(14,-10.5,3.45,1.35);
    for(let i=0;i<4;i++){B('#5d4632',11.6+i*1.6,.55,-9.36,1.3,.9,.05);
      B('#c9964c',11.6+i*1.6,.9,-9.32,.5,.06,.05)}
    for(let i=0;i<3;i++)P('#8a8f96',12.2+i*1.7,1.55,-10.5,.3,.36,.55,12); // 岛台吊灯
    for(let i=0;i<3;i++){B('#6e5638',12.2+i*1.7,3.4,-10.5,.05,3.2,.05);
      G('#ffd98a',12.2+i*1.7,1.95,-10.5,.24,.28,.24)}
    G('#e86a5a',15.8,1.45,-10.2,.3,.26,.3);G('#f2c96a',16.4,1.45,-10.8,.28,.24,.28);
    B('#d8b47e',12,.55,-16.7,13,1.1,1.1);B('#ddd6c8',12,1.16,-16.7,13.3,.14,1.3);
    solid(12,-16.7,6.7,.75); // 北橱柜（后门 x21 留通路）
    for(let i=0;i<6;i++)B('#b98a52',6.8+i*2.1,.55,-16.12,1.7,.9,.05);
    B('#c9ced6',6.2,1.5,-15.9,1.7,3,1.5);solid(6.2,-15.9,.95,.85); // 冰箱
    B('#8a8f96',6.2,2.15,-15.12,1.5,.07,.05);
    B('#8a6238',24.3,.9,-10,1.3,1.8,7);solid(24.3,-10,.75,3.6); // 东餐边柜/水槽柜
    for(let i=0;i<4;i++)P(['#c94f4f','#e8a13c','#5da85e','#7ab8c9'][i],24.3,2.05,-12.4+i*1.6,.2,.24,.42,10);
    // —— 东阳光房（x 13..24, z -3..8）：听听玩耍区 ——
    B('#b8dcb0',18.5,.06,2.5,10.5,.05,10);B('#fdf6e0',18.5,.09,2.5,8.6,.04,8.2);
    P('#f6c8d4',20.5,.22,4.5,1.25,1.35,.4,22);P('#fff6e6',20.5,.4,4.5,1,1.1,.18,22);
    solid(20.5,4.5,1.35,1.35); // 听听阳光窝
    B('#c98a5c',23.2,.6,-1.5,2.2,1.2,1.6);solid(23.2,-1.5,1.2,.9); // 玩具箱
    G('#e86a8a',22.7,1.4,-1.8,.34,.34,.34);G('#7ab8c9',23.6,1.38,-1.2,.3,.3,.3);
    G('#ffd166',16.5,.3,.5,.3,.3,.3);G('#e86a8a',15.2,.26,3.4,.26,.26,.26);
    ring(g,'#ffffff',16.5,.3,.5,.3,.05);
    B('#e8dcc4',17.5,.45,7.6,5.4,.6,1.9);B('#d8c4a4',17.5,1,8.35,5.4,1.1,.35);
    G('#a8cc3c',15.8,.9,7.4,.5,.5,.24);G('#3aa8c9',19.2,.9,7.4,.5,.5,.24);
    solid(17.5,7.6,2.8,1.05); // 阳光榻
    for(const [px,pz,sc] of [[23.8,7.8,1.2],[13.6,-2.2,1],[23.8,-3.4,.9]]){
      P('#c96a52',px,.4,pz,.42*sc,.52*sc,.8*sc,12);
      G('#5da85e',px,1.35*sc,pz,.75*sc,.95*sc,.75*sc);
      G('#6db85a',px+.45*sc,1.05*sc,pz+.3,.5*sc,.65*sc,.5*sc);
      solid(px,pz,.55*sc,.55*sc)}
    // —— 东南阅读角（x 10..24, z 10..16）+ 南走廊地毯 ——
    B('#e2cdb2',17,.06,13,11,.05,5.6);
    B('#7a5636',20,1.5,16.7,8,3,.8);solid(20,16.7,4.1,.55); // 南书墙
    for(let lvl=0;lvl<3;lvl++)for(let i=0;i<16;i++)
      B(['#c94f4f','#3f8a94','#e8a13c','#5d9474','#7d6ab0','#e8dcc0'][(i+lvl*2)%6],
        16.6+i*.46,.62+lvl*.92,16.24,.32,.68,.08);
    B('#8a8f96',13.5,.5,12.8,1.9,.7,1.9);B('#7d828a',13.5,1.05,13.65,1.9,1.1,.32);
    G('#e86a5a',13.5,.95,13.1,.46,.46,.22);solid(13.5,12.8,1.05,1.05);
    P('#5d4632',11.4,1.05,14.2,.06,.09,2.1,8);
    {const sh=mesh(g,new T.ConeGeometry(.52,.62,16),'#f2d492',11.4,2.38,14.2);}
    B('#c96a52',0,.06,11.5,13,.05,2.6);B('#f2d492',0,.085,11.5,12.2,.03,2); // 走廊毯
    // 分区地毯/通路点缀：厨房垫、卧室廊垫
    B('#a8d8e8',14,.06,-7.2,7,.05,1.8);B('#e8dcc4',-13,.06,-3.4,7,.05,2);
    endBatch(g,'home-map',999);
    // 门标记迁移：前门南玄关、后门东北、灶台点位（做饭吃饭在新地图）
    for(const m of landmarks){if(m.zone!=='playerInside')continue;
      if(m.id==='exit'){m.x=0;m.z=15.8;m.name='前门 · 回云津镇'}
      if(m.id==='portal'){m.x=21;m.z=-15.8;m.name='后门 · 去后院'}}
    for(const {m,el} of labels)if(m.zone==='playerInside')el.textContent=m.name;
    mark('playerInside','kitchen','灶台 · 做饭吃饭',1.8,-3.9,2.2);
    if(window.__syncLabels)window.__syncLabels();
    window.__homeMap={bounds:[24.6,16.6],size:[52,36],entry:[0,14.2],backDoor:[21,-15.8],
      zones:{bedroom:[-18,-10],teaRoom:[-18,9.4],kitchen:[14,-10.5],stove:[1.8,-5.85],
        living:[2.2,3],sunroom:[18.5,2.5],reading:[17,13],entry:[0,14.2],nest:[6.9,1.9]}};
    return g})();
  // 第20轮 洞天静态扫除：花环 70 花点+池塘荷叶等 other 81 件烘焙合并；
  // 结界环 art.ward 旋转动画子树排除，访客 NPC 由 cat 排除。
  staticSweep(roots.home,'home',[art.ward,frisbeeDisc]);
  const visitor=person(home,'visitor');visitor.position.set(0,0,4);visitor.visible=false;
  const bubbleTexC=document.createElement('canvas');bubbleTexC.width=512;bubbleTexC.height=128;
  const bubbleTex=new T.CanvasTexture(bubbleTexC);bubbleTex.colorSpace=T.SRGBColorSpace;
  const bubble=new T.Mesh(new T.PlaneGeometry(2.6,.65),new T.MeshBasicMaterial({map:bubbleTex,transparent:true,depthWrite:false,depthTest:false,side:T.DoubleSide}));bubble.renderOrder=999; // 第50轮 气泡置顶不被遮挡
  bubble.position.set(0,3.1,0);bubble.visible=false;visitor.add(bubble);
  let bubbleText='';
  function setBubble(text){
    if(text===bubbleText)return;bubbleText=text;
    const g=bubbleTexC.getContext('2d');g.clearRect(0,0,512,128);
    g.fillStyle='rgba(255,250,238,.95)';g.strokeStyle='#c9a86a';g.lineWidth=4;
    g.beginPath();g.roundRect(8,8,496,88,26);g.fill();g.stroke();
    g.beginPath();g.moveTo(226,94);g.lineTo(256,124);g.lineTo(286,94);g.closePath();g.fill();g.stroke();
    g.fillStyle='#5a4632';g.font='600 34px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign='center';g.textBaseline='middle';g.fillText(text,256,54);
    bubbleTex.needsUpdate=true;
  }
  const VISIT_LINES=['你的灵宠养得真好，毛都发亮。','洞天里的灵气比镇上浓多了。','听说镇上最近有恶徒拆房，小心些。','这株灵草长势喜人，卖我一株？','我云游四方，就属你这儿最惬意。','它刚才是不是对我眨眼了？','归心阵的阵纹画得真稳。','下次来，我带山里的灵果给你。'];
  function broken(id){const key=id.startsWith('door:')?id.slice(5):id;return breakables.some(b=>b.id===key&&(b.ruined||b.rubble.visible))} // 同 brokenSet 口径（a.visible 被 GLB 替换污染）
  /* 第19轮 主线程优化：broken() 原被标签循环（~80 landmark）+nearby+小地图
     每帧调用，每次线性扫 breakables；nearby 原 filter/map/spread/sort
     每帧分配数十对象。现 broken 集合按帧缓存（frameNo 变化重建一次），
     nearby 改单趟无分配扫描（语义不变：dist<3.5 中 talk 类 dist<2.9
     按 dist 升序优先，其次最近者；同距保持 landmark 原序）。 */
  let brokenSetCache=null,brokenSetFrame=-1;
  function brokenSet(){
    if(brokenSetFrame===frameNo&&brokenSetCache)return brokenSetCache;
    brokenSetFrame=frameNo;brokenSetCache=new Set();
    for(const b of breakables)if(b.ruined||b.rubble.visible)brokenSetCache.add(b.id); // GLB 替换后 a.visible=false 不是拆毁，原判定会把门标记全吞掉
    return brokenSetCache;
  }
  function isBrokenId(id,bs){return bs.has(id.startsWith('door:')?id.slice(5):id)}
  function nearby(){
    const bs=brokenSet();let best=null,bestDist=3.5,talk=null,talkDist=2.9;
    for(const m of landmarks){
      if(m.zone!==realm||isBrokenId(m.id,bs))continue;
      if(realm==='wild'&&wildActors.some(w=>w.id===m.id&&w.coolUntil&&clock<w.coolUntil))continue;
      if(homes.has(realm)&&hero.position.y>1.2&&(m.id==='host'||m.id==='exit'||m.id==='portal'))continue; // 二楼不隔楼对话/出门
      const dx=Math.abs(hero.position.x-m.x),dz=Math.abs(hero.position.z-m.z);
      if(dx>8||dz>8)continue; // dist 必 ≥3.5 的粗筛（house.w≤4.1，dx>8 时 dist>4.8）
      let house=null;
      for(const b of breakables)if(b.id===m.id&&b.building){house=b;break}
      const dist=house?Math.hypot(Math.max(0,dx-house.w),Math.max(0,dz-house.d))+.9:Math.hypot(dx,dz);
      if(dist>=3.5)continue;
      if(dist<bestDist){bestDist=dist;best={...m,dist}}
      if(dist<talkDist&&(m.id.startsWith('door:')||m.id==='host'||m.id==='exit')){
        talkDist=dist;talk={...m,dist}}
    }
    if(talk)return talk;
    if(best&&bestDist<2.4)return best; // 贴身互动（悬赏/钓鱼/迎战/地皮）优先于观景
    const vt=terraceAtHero();
    if(vt)return {id:'vista:'+vt.name,name:vt.name,zone:'town',
      x:hero.position.x,z:hero.position.z,y:hero.position.y+2.4,dist:0};
    return best||undefined;
  }
  /* ===== 第30轮 高台观景（用户新要求）=====
     站上台地/空中花园台顶 → nearby 给出 vista 互动（E 按钮/按键 V），
     触发后真实城镇街景鸟瞰巡游：拉远环绕主角 → 广场喷泉 → 南河樱花
     → 银杏大道 → 东城门 → 北河樱花 → 上京四合院 → 空中花园/禅园 →
     全镇高空全景 → 回到原机位。主角全程原地不动（只锁输入），任意
     时刻 E/V/Esc/Enter/空格/点击/跳过按钮可跳过并平滑回原机位，
     不困玩家；恶徒计时暂停，街道生活照常。观景期雾距放宽、FOV 微
     张、建筑/树远档隐藏半径放宽（远档几何便宜，防鸟瞰边缘 pop-out），
     近/中档预算与画质不变。 */
  /* 第35轮 飞鸟群：观景/湖心亭休息过场时飞鸟掠过小城（平时隐藏零开销） */
  const birds=(()=>{const g=group(town,0,0,0);g.visible=false;const list=[];
    for(let i=0;i<14;i++){const b=group(g,0,0,0);
      const body=gem(b,'#4a5566',0,0,0,.32,.16,.16);body.castShadow=false;
      const wl=box(b,'#6a7a8c',0,.05,-.42,.5,.05,.8),wr=box(b,'#6a7a8c',0,.05,.42,.5,.05,.8);
      wl.castShadow=wr.castShadow=false;
      list.push({b,wl,wr,ph:i*.7,off:(i%5-2)*2.2,back:Math.floor(i/5)*3.2})}
    return {g,list}})();
  function updateBirds(t){
    if(!vista){birds.g.visible=false;return}
    birds.g.visible=true;
    const u=((performance.now()-vista.t0ms)/1000)/Math.max(1,vista.dur);
    const cx=-95+u*190,cz=3+Math.sin(u*Math.PI*2)*16,cy=17+Math.sin(u*Math.PI)*7;
    for(const bd of birds.list){
      bd.b.position.set(cx-bd.back,cy+Math.sin(t*2+bd.ph)*.5,cz+bd.off);
      bd.b.rotation.y=Math.PI/2;
      const flap=Math.sin(t*9+bd.ph)*.75;
      bd.wl.rotation.x=flap;bd.wr.rotation.x=-flap;}
  }
  function terraceAtHero(){
    if(realm!=='town'||vista)return null;
    for(const t of TERRACES){
      const d=Math.hypot(hero.position.x-t.x,hero.position.z-t.z);
      if(d<(isSkyTerrace(t)?t.r-.4:t.r-.7)&&hero.position.y>=terraceTopY(t)-.2)return t;
    }
    return null;
  }
  let vistaEl=null;
  function vistaOverlay(){
    if(vistaEl)return vistaEl;
    vistaEl=document.createElement('div');vistaEl.className='vistaOverlay';vistaEl.hidden=true;
    vistaEl.innerHTML='<div class="vistaBar top"></div><div class="vistaBar bottom"></div>'+
      '<div class="vistaCaption"></div><button class="vistaSkip" type="button">跳过观景 ✕</button>'+
      '<div class="vistaProgress"><i></i></div>';
    vistaEl.querySelector('.vistaSkip').addEventListener('click',e=>{
      e.stopPropagation();if(trailer)endTrailer(true);else if(introWalk)endIntroWalk();else endVista(true)});
    (canvas.parentElement||document.body).appendChild(vistaEl);
    return vistaEl;
  }
  function startTour(keys,segDur,name,onDone){
    if(vista||busy||realm!=='town')return false;
    const hp=hero.position.clone(),savedCam=camera.position.clone();
    const heroLook=V(hp.x,hp.y+1,hp.z-1.9);
    keys=[[savedCam,heroLook,keys[0][2]],...keys.slice(1,-1),[savedCam.clone(),heroLook.clone(),keys[keys.length-1][2]]];
    const t={name};
    segDur=segDur||[2,2.6,3,3,2.6,2.6,3,2.6,2.6,2.6,2.6,1.6,1.6];
    vista={t:0,t0ms:performance.now(),dur:segDur.reduce((a,b)=>a+b,0),segDur,
      terrace:t.name,heroPos:hp,savedCam,heroLook,
      posCurve:new T.CatmullRomCurve3(keys.map(k=>k[0]),false,'centripetal',.5),
      lookCurve:new T.CatmullRomCurve3(keys.map(k=>k[1]),false,'centripetal',.5),
      captions:keys.map(k=>k[2]),lookTarget:heroLook.clone(),ending:null,skip:false,onDone:onDone||null};
    keysClearVista();targetPosition=null;guide='vista-playing';
    if(bindings.near)bindings.near(null);
    const el=vistaOverlay();el.hidden=false;
    if(canvas.parentElement)canvas.parentElement.classList.add('vistaing');
    el.querySelector('.vistaCaption').textContent=keys[0][2];
    scene.fog.near=95;scene.fog.far=265; // 鸟瞰放宽雾距（结束恢复 82/205）
    return true;
  }
  function startVista(){
    const t=terraceAtHero();if(!t)return false;
    const hp=hero.position;
    return startTour([
      [null,null,t.name+' · 登高观景'],
      [V(hp.x+13,hp.y+11,hp.z+15),V(hp.x,hp.y+1,hp.z),t.name],
      [V(0,26,40),V(0,2,0),'中心广场 · 喷泉与商业主街'],
      [V(-58,13,39),V(-28,3,29),'南河两岸 · 樱花海'],
      [V(16,12,41),V(48,3,29),'南河樱花 · 落英缤纷'],
      [V(26,9.5,15),V(72,4,3),'东门大道 · 银杏成行'],
      [V(70,15,-13),V(93,5,3),'东城门 · 出镇长桥'],
      [V(54,15,-39),V(8,3,-24),'北河两岸 · 樱花海'],
      [V(-16,24,-32),V(-52,3,-50),'上京区 · 四合院'],
      [V(-62,15,26),V(-84,1,3),'西湖堤 · 湖心亭'],
      [V(-68,18,14),V(-47,3,33),'空中花园 · 禅意花园'],
      [V(-32,44,60),V(6,0,-6),'云津镇 · 全景'],
      [V(hp.x+10,hp.y+9,hp.z+12),V(hp.x,hp.y+1,hp.z),'回到'+t.name],
      [null,null,t.name],
    ],null,t.name);
  }
  /* 第35轮 湖心亭休息：惬意过场——湖面曲桥→飞鸟掠城→樱花河岸→
     广场人来人往安居乐业→回到湖心亭（可跳过，主角原地不动） */
  function startLakeRest(){
    if(realm!=='town'||vista||busy)return false;
    if(Math.hypot(hero.position.x-LAKE.x,hero.position.z-LAKE.z)>LAKE.islandR+1.2)return false;
    return startTour([
      [null,null,'湖心亭 · 小憩'],
      [V(LAKE.x+16,7,LAKE.z+17),V(LAKE.x,2,LAKE.z),'西湖堤 · 曲桥入湖心'],
      [V(-62,15,26),V(-84,1,3),'湖光山色 · 荷风送香'],
      [V(-30,20,34),V(0,2,10),'飞鸟掠过云津镇'],
      [V(0,22,38),V(0,2,0),'中心广场 · 人来人往'],
      [V(30,14,36),V(55,3,28),'南河樱花 · 安居乐业'],
      [V(-20,26,-34),V(-50,3,-45),'上京四合院 · 炊烟袅袅'],
      [V(-58,16,22),V(-84,2,3),'归舟湖心 · 心静如水'],
      [null,null,'湖心亭'],
    ],[2,3.2,3.2,3.2,3,3,3,2.2],'湖心亭休息');
  }
  window.__startLakeRest=startLakeRest;
  /* 第47轮 新手引导分镜（定版）：
     1) 女主+听听东城门走进城，沿银杏大道往镇里走（startIntroWalk）；
     2) 西湖赏景；3) 全镇鸟瞰（startIntroTour 前两段）；
     之后 game.js 接 NPC 关心→战斗展示→养成展示，交玩家操作。全程可跳过。 */
  let introWalk=null;
  function startIntroWalk(onDone){
    if(realm!=='town'||vista||busy||introWalk)return false;
    hero.position.set(97,0,3);playerAngle=-Math.PI/2;hero.rotation.y=playerAngle;
    fox.position.set(95.7,0,4.7);fox.visible=true;petAngle=-Math.PI/2;fox.rotation.y=petAngle;
    targetPosition=null;keysClearVista();
    introWalk={t0ms:performance.now(),dur:8,fromX:97,toX:64,onDone:onDone||null};
    camera.position.set(104,1.6,13.5);camera.lookAt(94,1.5,3.4); // trailer 低机位开场
    const el=vistaOverlay();el.hidden=false;
    if(canvas.parentElement)canvas.parentElement.classList.add('vistaing');
    el.querySelector('.vistaCaption').textContent='东城门 · 听听，我们回家啦';
    el.querySelector('.vistaProgress i').style.width='0%';
    return true;
  }
  function endIntroWalk(){
    if(!introWalk)return;
    const onDone=introWalk.onDone;introWalk=null;
    if(vistaEl)vistaEl.hidden=true;
    if(canvas.parentElement)canvas.parentElement.classList.remove('vistaing');
    keysClearVista();
    if(onDone)try{onDone()}catch(e){console.error(e)}
  }
  function updateIntroWalk(dt,t){
    const w=introWalk;if(!w)return;
    const u=Math.min(1,(performance.now()-w.t0ms)/1000/w.dur);
    const e=u<.12?u*u/.12:u; // 起步轻缓、之后匀速步行
    const x=w.fromX+(w.toX-w.fromX)*Math.min(1,e);
    hero.position.set(x,terraceGroundAt(x,3),3+Math.sin(u*9)*.12);
    hero.rotation.y=-Math.PI/2+Math.sin(u*9)*.04;
    fox.position.set(x+1.35,terraceGroundAt(x,3)+Math.abs(Math.sin(t*7))*.07,4.65+Math.sin(u*9+1)*.15);
    fox.rotation.y=-Math.PI/2;
    animateActor(hero,1,t);animateActor(fox,1,t);
    /* 第47轮 trailer 镜头语言：低机位跟拍（贴地仰拍入城）→ 侧面横移
       dolly（银杏大道摇移）→ 升镜拉远 crane（镇景展开），段间平滑插值 */
    const seg=(a,b,k)=>a+(b-a)*Math.max(0,Math.min(1,k));
    let cam,look;
    if(u<.34){const k=u/.34; // 低机位跟拍：镜头贴近地面跟随，缓推
      cam=V(x+seg(7,5.2,k),seg(1.6,2.6,k),seg(10.5,8.6,k));look=V(x-3,1.5,3.4);
    }else if(u<.72){const k=(u-.34)/.38; // 侧面横移摇移：与步行同速横移，视线扫过银杏
      cam=V(x+seg(5.2,1.5,k),seg(2.6,4.6,k),seg(8.6,13.5,k));look=V(x-seg(3,7,k),1.4,3);
    }else{const k=(u-.72)/.28; // 升镜拉远：crane up + pull back，城镇展开
      cam=V(x+seg(1.5,10,k),seg(4.6,11,k),seg(13.5,19,k));look=V(x-seg(7,12,k),1.2,2);
    }
    camera.position.lerp(cam,1-Math.exp(-dt*4.2));
    camera.lookAt(look);
    const el=vistaOverlay();
    const cap=u<.3?'东城门 · 听听，我们回家啦':u<.78?'银杏大道 · 听听走在前面，回头等你':'云津镇 · 往镇里走';
    const capEl=el.querySelector('.vistaCaption');
    if(capEl.textContent!==cap)capEl.textContent=cap;
    el.querySelector('.vistaProgress i').style.width=(u*100).toFixed(1)+'%';
    if(u>=1)endIntroWalk();
  }
  window.__startIntroWalk=startIntroWalk;window.__endIntroWalk=endIntroWalk;
  window.__introWalk=()=>introWalk?{u:+Math.min(1,(performance.now()-introWalk.t0ms)/1000/introWalk.dur).toFixed(2),
    heroX:+hero.position.x.toFixed(1),foxX:+fox.position.x.toFixed(1)}:null;
  /* 引导巡游：西湖赏景→全镇鸟瞰→小家→广场，vista 机制复用，
     观景音乐（箫+飞鸟+孩童笑声）自动切换，结束/跳过回调 onDone。 */
  function startIntroTour(onDone){
    if(realm!=='town'||vista||busy||introWalk)return false;
    const hp=hero.position;
    return startTour([
      [null,null,'去西湖边坐坐'],
      [V(-60,15,28),V(-84,1,3),'西湖堤 · 湖心亭，听听最爱趴在这儿'],
      [V(-30,44,60),V(6,0,-6),'云津镇 · 全镇鸟瞰'],
      [V(2,15,66),V(17,2,46),'我的小家 · 听听的家，院里新栽了樱花'],
      [V(0,22,40),V(0,2,2),'中心广场 · 以后每天从这里出发'],
      [V(hp.x+10,hp.y+9,hp.z+12),V(hp.x,hp.y+1,hp.z),'听听在银杏大道等你'],
      [null,null,'云津镇'],
    ],[1.6,3.4,3.6,3,2.8,1.8],'新手巡游',onDone);
  }
  window.__startIntroTour=startIntroTour;
  /* ===== 第48轮 新手引导重做：完整 trailer 过场动画 =====
     全程自动播放零点击（仅跳过），无大 UI 卡片，字幕只小字标题卡；
     真实场景动画：欢迎→东门银杏大道入城→西湖赏景→全镇鸟瞰→
     真实 NPC 头顶气泡关心→战斗实景→养成实景→交玩家操作。 */
  let trailer=null;
  const TRAILER_DUR=[3.2,16,6,6,12.6,7,10.4]; // welcome/enter/lake/aerial/npc/battle/grow 第51轮 入城银杏大道 8→16s 走完整条大道再过渡西湖
  const TRAILER_NPC=[
    {who:'沈老板 · 粮食花草店',line:'在忙也要好好吃饭哦，记得去江边钓鱼给听听吃。',
     hero:[-15.2,-3.2],npc:[-18,-5.4]},
    {who:'李大夫 · 百草药房',line:'是药三分毒，还是要好好照顾自己，好好吃饭哦。',
     hero:[-14.2,11.8],npc:[-17.2,11.2]},
    {who:'街坊',line:'哎呀听听来啦，今天精神真好。累了就去湖心亭坐坐，听听趴在脚边，什么烦恼都没了。',
     hero:[2.6,10.6],npc:[5.6,8.6]}];
  function trailerCaption(text){
    const el=vistaOverlay(),cap=el.querySelector('.vistaCaption');
    if(cap.textContent!==text)cap.textContent=text;
  }
  function trailerBubble(actor,text){
    trailerClearBubble();
    const c=document.createElement('canvas');c.width=768;c.height=210;
    const g=c.getContext('2d');
    g.fillStyle='rgba(255,252,244,.96)';
    g.beginPath();g.roundRect(8,8,752,158,34);g.fill();
    g.beginPath();g.moveTo(348,166);g.lineTo(384,204);g.lineTo(420,166);g.fill();
    g.strokeStyle='#d9b96a';g.lineWidth=5;g.stroke();
    g.fillStyle='#5a3a2a';g.font='bold 44px sans-serif';g.textAlign='center';
    const lines=[];let cur='';
    for(const ch of text){cur+=ch;if(cur.length>=15){lines.push(cur);cur=''}}
    if(cur)lines.push(cur);
    lines.slice(0,3).forEach((ln,i)=>g.fillText(ln,384,66+i*52));
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    // 第50轮 trailer 气泡置顶（截图 image-57a505af 被灯笼/建筑遮挡穿模）：
    // depthTest 关+renderOrder 最高，完整可读
    const sp=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,depthTest:false}));
    sp.renderOrder=999;
    sp.scale.set(6.4,1.75,1);sp.position.set(0,3.9,0);actor.add(sp);
    if(trailer)trailer.bubble={sp,tex,actor,text};
    return sp;
  }
  function trailerClearBubble(){
    if(trailer&&trailer.bubble){const b=trailer.bubble;
      b.actor.remove(b.sp);b.tex.dispose();trailer.bubble=null}
  }
  function trailerPlace(x,z,fx,fz,face){
    hero.position.set(x,terraceGroundAt(x,z),z);
    fox.position.set(fx,terraceGroundAt(fx,fz),fz);fox.visible=true;
    hero.rotation.y=face;fox.rotation.y=face;playerAngle=face;petAngle=face;
  }
  function trailerCam(dt,cam,look,snap){
    if(snap)camera.position.copy(cam);
    else camera.position.lerp(cam,1-Math.exp(-dt*3.2));
    camera.lookAt(look);
  }
  function startTrailer(onDone){
    if(realm!=='town'||vista||busy||introWalk||trailer)return false;
    const walkers=ambient.filter(w=>w.kind==='walker').slice(0,3);
    trailer={t0ms:performance.now(),seg:-1,sub:-1,onDone:onDone||null,bubble:null,
      foes:[],ring:null,fxAt:0,backyard:false,
      savedWalkers:walkers.map(w=>({w,x:w.a.position.x,z:w.a.position.z,pause:w.pause||0}))};
    keysClearVista();targetPosition=null;
    const el=vistaOverlay();el.hidden=false;
    el.querySelector('.vistaSkip').textContent='跳过引导 ✕';
    if(canvas.parentElement)canvas.parentElement.classList.add('vistaing');
    scene.fog.near=95;scene.fog.far=265;
    // 第49轮 天空黑修复：穹顶半径200以原点为心，入城机位 x≈104 时远侧穹顶
    // 距相机 >300 超 far215 被裁→黑底。trailer 期间穹顶/云跟随相机+蓝天底色兜底
    scene.background=new T.Color('#a8dcf5');
    if(skyDome)skyDome.visible=true;
    if(skyClouds)skyClouds.visible=true;
    return true;
  }
  function trailerCleanup(){
    if(!trailer)return;
    if(window.ShanHaiBattle&&window.ShanHaiBattle.stopDemo)window.ShanHaiBattle.stopDemo();
    trailer.battleDemo=false;
    trailerClearBubble();
    for(const f of trailer.foes)town.remove(f);
    if(trailer.ring)town.remove(trailer.ring);
    // 第50轮 后院飞盘段收尾：取消未完飞盘动画、复位真飞盘、恢复 companion
    // 可见性并切回城镇（跳过/播完都走这里，交操作时不在后院）
    if(frisbeeAnim){frisbeeAnim=null;fox.position.y=0;
      frisbeeDisc.position.set(16,.35,-2);frisbeeDisc.rotation.set(0,0,0)}
    if(trailer.backyard){trailer.backyard=false;syncCompanionVisibility();
      if(realm==='home')moveRealm('town')}
    for(const s of trailer.savedWalkers){
      s.w.a.position.set(s.x,terraceGroundAt(s.x,s.z),s.z);s.w.pause=s.pause;
      s.w.px=s.x;s.w.pz=s.z;s.w.a.visible=true}
    birds.g.visible=false;
  }
  function endTrailer(skipped){
    if(!trailer)return;
    const onDone=trailer.onDone;trailerCleanup();trailer=null;
    if(vistaEl){vistaEl.hidden=true;
      vistaEl.querySelector('.vistaSkip').textContent='跳过观景 ✕'}
    if(canvas.parentElement)canvas.parentElement.classList.remove('vistaing');
    scene.fog.near=82;scene.fog.far=205;camera.fov=40;camera.updateProjectionMatrix();
    scene.background=null;
    if(skyDome)skyDome.position.set(0,0,0);
    if(skyClouds)skyClouds.position.set(0,0,0);
    keysClearVista();
    if(onDone)try{onDone(!!skipped)}catch(e){console.error(e)}
  }
  function updateTrailer(dt,t){
    const tr=trailer;if(!tr)return;
    const el=(performance.now()-tr.t0ms)/1000;
    const total=TRAILER_DUR.reduce((a,b)=>a+b,0);
    let seg=0,acc=0;
    while(seg<TRAILER_DUR.length-1&&el>acc+TRAILER_DUR[seg]){acc+=TRAILER_DUR[seg];seg++}
    const lt=Math.min(TRAILER_DUR[seg],Math.max(0,el-acc)),u=lt/TRAILER_DUR[seg];
    const fresh=seg!==tr.seg;if(fresh){tr.seg=seg;tr.sub=-1;trailerClearBubble()}
    const ease=u*u*(3-2*u),lerp=(a,b,k)=>a+(b-a)*k;
    if(skyDome)skyDome.position.set(camera.position.x,0,camera.position.z);
    if(skyClouds)skyClouds.position.set(camera.position.x,0,camera.position.z);
    vistaOverlay().querySelector('.vistaProgress i').style.width=
      (Math.min(1,el/total)*100).toFixed(1)+'%';
    if(seg===0){ // 欢迎：东城门外，听听等她
      if(fresh)trailerPlace(96,3,94.6,4.6,-Math.PI/2);
      trailerCaption('欢迎来到听听和他的朋友的世界');
      trailerCam(dt,V(lerp(104,101,ease),lerp(2.4,3.2,ease),lerp(12,10,ease)),V(93,1.6,3.4),fresh);
      animateActor(hero,0,t);animateActor(fox,.1,t);
    }else if(seg===1){ // 入城：第51轮 16s 走完整条银杏大道（东门 x97→大道西端 x26，
      // 银杏成行 x24..90 全程展示）再过渡西湖，不直接跳。镜头四段：
      // 低机位入城→南侧横移跟拍→前方回望整条大道→升镜拉远收尾
      const x=lerp(97,26,u-.035*Math.sin(u*Math.PI*2)); // 起步/收尾微缓，步速平滑
      hero.position.set(x,terraceGroundAt(x,3),3+Math.sin(u*18)*.12);
      hero.rotation.y=-Math.PI/2+Math.sin(u*18)*.04;
      fox.position.set(x+1.35,terraceGroundAt(x,3)+Math.abs(Math.sin(t*7))*.07,4.65+Math.sin(u*18+1)*.15);
      fox.rotation.y=-Math.PI/2;
      animateActor(hero,1,t);animateActor(fox,1,t);
      trailerCaption(u<.16?'东城门 · 听听，我们回家啦':u<.55?'银杏大道 · 听听走在前面，回头等你':u<.86?'银杏成行 · 一整条大道都是秋天':'云津镇 · 往镇里走');
      let cam,look;
      if(u<.2){const k=u/.2;cam=V(x+lerp(7,5.2,k),lerp(1.6,2.6,k),lerp(10.5,8.6,k));look=V(x-3,1.5,3.4)}
      else if(u<.52){const k=(u-.2)/.32;cam=V(x+lerp(5.2,1.5,k),lerp(2.6,4.6,k),lerp(8.6,13.5,k));look=V(x-lerp(3,8,k),1.4,3)}
      else if(u<.8){const k=(u-.52)/.28; // 前方回望：镜头移到主角前方西侧，回望东门方向整条银杏大道
        cam=V(x-lerp(2,11,k),lerp(4.6,6.5,k),lerp(13.5,10,k));look=V(x+lerp(4,14,k),1.3,3)}
      else{const k=(u-.8)/.2; // 升镜拉远：大道全景收尾，平滑过渡西湖
        cam=V(x-lerp(11,4,k),lerp(6.5,13,k),lerp(10,21,k));look=V(x+lerp(14,18,k),1,2)}
      trailerCam(dt,cam,look,fresh);
    }else if(seg===2){ // 西湖赏景：东岸陪听听看湖心亭
      if(fresh)trailerPlace(-72.5,9,-71.2,10.2,Math.atan2(-85+72.5,3-9));
      trailerCaption('西湖堤 · 湖心亭，听听最爱趴在这儿');
      birds.g.visible=true;updateBirds(t);
      trailerCam(dt,V(lerp(-60,-68,ease),lerp(11,6,ease),lerp(26,17,ease)),V(-84,1.6,3),fresh);
      animateActor(hero,0,t);animateActor(fox,.1,t);
    }else if(seg===3){ // 全镇鸟瞰
      trailerCaption('云津镇 · 全镇鸟瞰');
      birds.g.visible=true;updateBirds(t);
      trailerCam(dt,V(lerp(-36,34,ease),lerp(46,40,ease),lerp(62,56,ease)),V(0,0,-4),fresh);
    }else if(seg===4){ // NPC 关心：真实人物头顶气泡，自动逐句
      const idx=Math.min(2,Math.floor(lt/4.2)),stop=TRAILER_NPC[idx];
      if(idx!==tr.sub){tr.sub=idx;
        trailerPlace(stop.hero[0],stop.hero[1],stop.hero[0]+1.3,stop.hero[1]+1.1,
          Math.atan2(stop.npc[0]-stop.hero[0],stop.npc[1]-stop.hero[1]));
        const w=tr.savedWalkers[idx].w;
        w.a.visible=true;w.pause=99;
        w.a.position.set(stop.npc[0],terraceGroundAt(stop.npc[0],stop.npc[1]),stop.npc[1]);
        w.a.rotation.y=Math.atan2(stop.hero[0]-stop.npc[0],stop.hero[1]-stop.npc[1]);
        trailerBubble(w.a,stop.line);
        trailerCaption(stop.who);
        tr.camSnap=true; // 第49轮 NPC 切镜硬切到位，不从鸟瞰高空慢慢飘下出界
      }
      const su=(lt-idx*4.2)/4.2;
      const mid=V((stop.hero[0]+stop.npc[0])/2,1.6,(stop.hero[1]+stop.npc[1])/2);
      trailerCam(dt,V(stop.hero[0]+lerp(8.6,7.2,su),lerp(7.6,6.4,su),stop.hero[1]+lerp(10.5,9,su)),mid,tr.camSnap||su<.02);tr.camSnap=false; // 第49轮 NPC 镜头抬高拉远
      animateActor(hero,0,t);animateActor(fox,.1,t);
      animateActor(tr.savedWalkers[idx].w.a,0,t);
    }else if(seg===5){ // 战斗实景：第49轮 真实战斗系统演示（battle.js 真敌人/真技能/真伤害）
      if(fresh){trailerPlace(0,13,1.7,11.4,Math.PI);
        tr.battleDemo=!!(window.ShanHaiBattle&&window.ShanHaiBattle.startDemo&&
          window.ShanHaiBattle.startDemo({zone:'town',enemyLv:2,petLv:3,petKind:'dog',
            petName:'云团听听',enemyName:'草精',enemyType:'sprout',appearance:'heroF2'}));
      }
      trailerCaption(u<.55?'战斗 · WASD 走位 · 鼠标瞄准 · 听听自动冰锥':'绝技 Space · 每 5 秒充能 · R 召唤收回');
      animateActor(hero,.4,t);animateActor(fox,1,t);
      trailerCam(dt,V(9,7,24),V(0,1.2,9.5),fresh);
    }else{ // 养成实景：种田→钓鱼喂听听→后院真飞盘（第50轮切 home realm 实景）
      if(fresh){if(window.ShanHaiBattle&&window.ShanHaiBattle.stopDemo)window.ShanHaiBattle.stopDemo();tr.battleDemo=false;for(const f of tr.foes)town.remove(f);tr.foes=[];if(tr.ring){town.remove(tr.ring);tr.ring=null}}
      const idx=Math.min(2,Math.floor(lt/3.47));
      if(idx!==tr.sub){tr.sub=idx;trailerClearBubble();
        if(idx===0){trailerPlace(8,61.5,9.5,60.6,Math.PI);
          trailerCaption('种田做饭 · 小田种稻，回家和听听一起吃饭')}
        else if(idx===1){trailerPlace(17.8,61.5,19.2,60.4,Math.PI);
          trailerCaption('钓鱼养鱼 · 鱼喂听听，信任和攻击一起涨')}
        else{ // 第50轮 飞盘演示改后院实景：切 home realm（真后院地图/飞盘草坪/
          // 池塘红叶），用真 playFrisbee 动画（抛出→听听追逐跃起衔住→叼回）
          moveRealm('home');tr.backyard=true;
          scene.background=new T.Color('#a8dcf5'); // moveRealm 清底色，trailer 蓝天兜底恢复
          if(skyDome)skyDome.visible=true;
          if(skyClouds)skyClouds.visible=true;
          hero.position.set(9,0,-2);hero.rotation.y=Math.PI/2;playerAngle=Math.PI/2;
          fox.position.set(10.2,0,-0.7);fox.rotation.y=Math.PI/2;petAngle=Math.PI/2;
          fox.visible=true;
          // 后院 companion 里的听听本体隐藏，避免两只听听（布布/西西/小熊猫保留陪伴）
          for(const c of companions)if(c.breed===1)c.a.visible=false;
          trailerCaption('小家后院 · 飞盘只和听听玩，它累了就在家休养');
          playFrisbee();}
        tr.fxAt=0;
      }
      const su=(lt-idx*3.47)/3.47;
      if(idx===0){
        hero.rotation.y=Math.PI+Math.sin(t*2)*.25;
        if(lt-tr.fxAt>.8){tr.fxAt=lt;burst(8+(rand()-.5)*4,1,58+(rand()-.5)*4,'#b9e29a',10,{life:.7,scale:.12})}
        trailerCam(dt,V(lerp(16,13,su),lerp(7,5.5,su),lerp(70,67,su)),V(8,1,58),su<.02);
      }else if(idx===1){
        fox.position.y=terraceGroundAt(fox.position.x,fox.position.z)+Math.abs(Math.sin(t*5))*.15;
        if(lt-tr.fxAt>.9){tr.fxAt=lt;burst(21+(rand()-.5)*3,1,58+(rand()-.5)*3,'#9fdcff',12,{life:.6,scale:.12});
          burst(fox.position.x,1.4,fox.position.z,'#f6a8c0',8,{life:.7,scale:.12})}
        trailerCam(dt,V(lerp(27,24,su),lerp(7,5.5,su),lerp(70,67,su)),V(20,1,58),su<.02);
      }else{ // 后院飞盘：fox/disc 全由真 playFrisbee 动画驱动，这里只运镜
        hero.rotation.y=Math.PI/2+Math.sin(Math.min(1,su*3)*Math.PI)*.35; // 抛出挥臂感
        trailerCam(dt,V(lerp(3.5,6.5,su),lerp(6.8,5.2,su),lerp(9.5,11,su)),V(15,1,-2),su<.02);
      }
      animateActor(hero,.3,t);animateActor(fox,idx===2?1:.1,t);
    }
    if(skyDome)skyDome.position.set(camera.position.x,0,camera.position.z);
    if(skyClouds)skyClouds.position.set(camera.position.x,0,camera.position.z);
    if(el>=total)endTrailer();
  }
  window.__startTrailer=startTrailer;window.__endTrailer=endTrailer;
  window.__trailerSeek=sec=>{if(trailer)trailer.t0ms=performance.now()-sec*1000}; // 深测快进分镜
  function trailerAssetsReady(){
    const ginkgo=treeChunks.filter(c=>c.type==='ginkgo');
    const avenue=ginkgo.filter(c=>c.cx>=16&&Math.abs(c.cz-3)<16);
    const avenueVisible=avenue.filter(c=>c.nearGrp.visible||c.midGrp.visible||c.lodGrp.visible).length;
    const buildingsVisible=placedGLBs.filter(o=>o.m.visible).length;
    const allShards=['models3d','b0','b1','b2','b3'].every(n=>shardDone.has(n));
    const progress=Math.min(100,Math.round(shardDone.size/5*70+
      Math.min(1,placedGLBs.length/30)*15+Math.min(1,treeChunks.length/60)*15));
    return {ready:shardDone.has('b1')&&shardDone.has('b2')&&avenue.length>0&&placedGLBs.length>=20,
      allReady:allShards&&avenue.length>0&&placedGLBs.length>=20&&treeChunks.length>=40,
      progress:allShards?100:progress,
      shards:[...shardDone],ginkgoChunks:ginkgo.length,avenueChunks:avenue.length,
      avenueVisible,buildings:placedGLBs.length,buildingsVisible,
      treesVisible:treeChunks.filter(c=>c.nearGrp.visible||c.midGrp.visible||c.lodGrp.visible).length,
      treeChunks:treeChunks.length};
  }
  window.__trailerAssetsReady=trailerAssetsReady;window.__loadingState=trailerAssetsReady;
  window.__trailer=()=>trailer?{seg:trailer.seg,sub:trailer.sub,
    t:+((performance.now()-trailer.t0ms)/1000).toFixed(2),
    total:TRAILER_DUR.reduce((a,b)=>a+b,0),dur:[...TRAILER_DUR],heroX:+hero.position.x.toFixed(1),
    caption:vistaEl?vistaEl.querySelector('.vistaCaption').textContent:'',
    bubble:trailer.bubble?trailer.bubble.text:null,
    bubbleDepthTest:trailer.bubble?trailer.bubble.sp.material.depthTest:null,
    bubbleRenderOrder:trailer.bubble?trailer.bubble.sp.renderOrder:null,
    foes:trailer.foes.length,battleDemo:!!trailer.battleDemo,realm,backyard:!!trailer.backyard,
    frisbee:window.__frisbeeState?__frisbeeState():null,
    dogCompanionVisible:companions.filter(c=>c.breed===1).map(c=>c.a.visible),assets:trailerAssetsReady(),camY:+camera.position.y.toFixed(1),skyBg:scene.background?'#'+scene.background.getHexString():null,skyDomeX:skyDome?+skyDome.position.x.toFixed(1):null,camX:+camera.position.x.toFixed(1)}:null;
  function keysClearVista(){keys.clear();held.clear()}
  function finishVista(){
    if(!vista)return;
    const onDone=vista.onDone;
    camera.position.copy(vista.savedCam);camera.lookAt(vista.heroLook);
    camera.fov=40;camera.updateProjectionMatrix();
    scene.fog.near=82;scene.fog.far=205;
    if(vistaEl)vistaEl.hidden=true;
    if(canvas.parentElement)canvas.parentElement.classList.remove('vistaing');
    vista=null;birds.g.visible=false;keysClearVista();guide=null;
    if(onDone)try{onDone()}catch(e){console.error(e)} // 第47轮 新手巡游结束回调（跳过同样触发）
  }
  function endVista(skip){
    if(!vista||vista.ending)return;
    if(!skip){finishVista();return}
    vista.skip=true;
    vista.ending={t:0,t0ms:performance.now(),dur:.75,fromPos:camera.position.clone(),
      fromLook:vista.lookTarget.clone(),fromFov:camera.fov};
  }
  function cancelVista(){ // realm 切换/外部锁定：立即收尾，不回机位（新 realm 自设相机）
    if(!vista)return;
    camera.fov=40;camera.updateProjectionMatrix();
    scene.fog.near=82;scene.fog.far=205;
    if(vistaEl)vistaEl.hidden=true;
    if(canvas.parentElement)canvas.parentElement.classList.remove('vistaing');
    vista=null;guide=null;
  }
  function updateVista(dt){
    if(!vista)return;
    const el=vistaOverlay();
    if(vista.ending){
      const e=vista.ending;e.t=(performance.now()-e.t0ms)/1000; // 墙钟计时：慢设备不拖长过场
      const u=Math.min(1,e.t/e.dur),s=u*u*(3-2*u);
      camera.position.lerpVectors(e.fromPos,vista.savedCam,s);
      vista.lookTarget.lerpVectors(e.fromLook,vista.heroLook,s);
      camera.lookAt(vista.lookTarget);
      camera.fov=e.fromFov+(40-e.fromFov)*s;camera.updateProjectionMatrix();
      if(u>=1)finishVista();
      return;
    }
    vista.t=(performance.now()-vista.t0ms)/1000; // 墙钟计时（dt 上限 .08，低帧时游戏钟会慢于真实时间）
    const raw=Math.min(1,vista.t/vista.dur);
    // 分段时长参数化：机位/注视点同一 segment u（弧长参数会让注视点
    // 跑在相机前面）；段内 easeInOut 在每个景点轻微驻留
    let seg=0,acc=0;
    while(seg<vista.segDur.length-1&&vista.t>acc+vista.segDur[seg]){acc+=vista.segDur[seg];seg++}
    const lu=Math.min(1,Math.max(0,(vista.t-acc)/vista.segDur[seg]));
    const eu=lu<.5?2*lu*lu:1-Math.pow(-2*lu+2,2)/2;
    const u=(seg+eu)/(vista.captions.length-1);
    const pos=vista.posCurve.getPoint(u);
    if(raw>.04&&raw<.96)pos.y=Math.max(pos.y,8); // 巡游段不钻屋顶/树冠
    camera.position.copy(pos);
    vista.lookTarget.copy(vista.lookCurve.getPoint(u));
    camera.lookAt(vista.lookTarget);
    const fov=40+6*Math.sin(Math.PI*Math.min(1,raw*1.15));
    if(Math.abs(camera.fov-fov)>.05){camera.fov=fov;camera.updateProjectionMatrix()}
    updateBirds(vista.t);
    const cap=vista.captions[lu>.35?seg+1:seg];
    const capEl=el.querySelector('.vistaCaption');
    if(capEl.textContent!==cap)capEl.textContent=cap;
    el.querySelector('.vistaProgress i').style.width=(raw*100).toFixed(1)+'%';
    if(raw>=1)finishVista();
  }
  window.__vista=()=>vista?{terrace:vista.terrace,t:+((performance.now()-vista.t0ms)/1000).toFixed(2),dur:vista.dur,
    ending:!!vista.ending,cam:camera.position.toArray().map(v=>+v.toFixed(1)),
    look:vista.lookTarget.toArray().map(v=>+v.toFixed(1)),
    caption:vistaEl?vistaEl.querySelector('.vistaCaption').textContent:''}:null;
  window.__startVista=startVista;window.__endVista=endVista;
  function canWalk(x,z){
    if(homes.has(realm)){
      const HB=realm==='playerInside';if(Math.abs(x)>(HB?24.6:8)||Math.abs(z)>(HB?16.6:6.7))return false; // 第41轮 小家整图边界 ±24.6/±16.6
      const hy=hero.position.y,up=hy>1.2;
      if(INT_UPPER.has(realm)){ // 第28轮 上下楼栏杆：回廊南缘/楼梯西侧不可跳楼，楼梯侧面不可半空切入
        if(up&&hero.position.z<=STAIR.zTop+.02&&z>STAIR.zTop+.02&&x<STAIR.x0)return false;
        if(hy>.55&&hero.position.x>=STAIR.x0&&x<STAIR.x0&&hero.position.z<2.3&&hero.position.z>STAIR.zTop)return false; // 梯顶 z<=zTop 已入回廊，西出放行
        if(x>=STAIR.x0&&z<2.3&&z>STAIR.zTop&&hero.position.x<STAIR.x0&&hy<stairYAt(z)-.55)return false;
      }
      return !obstacles.some(o=>o.zone===realm&&(o.floor===1?up:!up)&&
        Math.abs(x-o.x)<o.w+.3&&Math.abs(z-o.z)<o.d+.3);
    }
    const BX=realm==='home'?34:realm==='wild'?46:92,BZ=realm==='home'?24:realm==='wild'?34:70; // 后院大地图（类野外）
    if(realm==='town'&&x>88&&Math.abs(z-3)<3.4)return x<104; // 东城门走廊：直接走出城
    if(realm==='wild'){
      if(x>-41.2&&x<-35.8&&Math.abs(z)>=2.55)return false; // 护城河：只许走流水桥
      if(x>-44.1&&x<-41.9&&Math.abs(z)>=3.05)return false; // 城墙：只许穿门洞
      if(x<-40&&Math.abs(z)<4)return x>-48;
    }
    if(Math.abs(x)>BX||Math.abs(z)>BZ)return false;
    if(realm==='town'&&(Math.abs(z+24)<1.3||Math.abs(z-30)<1.3)&&![0,-30,30,-60,60].some(b=>Math.abs(x-b)<1.5))return false;
    if(realm==='town'&&terraceBlock(x,z))return false; // 空中花园挡墙：必须走弧梯（低台地全向可上下）
    if(realm==='town'&&lakeBlocked(x,z))return false; // 第35轮 西湖：只许走曲桥堤道/湖心岛
    if(realm==='home'&&Math.hypot(x+11,z+7)<5.2)return false; // 后院小池塘不可走（池边樱花可绕行）
    // 碰撞生效条件：未拆毁、非已购豪宅门锁、自建模未被 GLB 替换隐藏
    // （原 !o.a||o.a.visible 在 GLB 隐藏自建模后把商铺碰撞一并关掉=穿楼主因）。
    // 主角已在盒内时只放行「向外退出」的移动（归一化距心度量递增，
    // 中心 0→边 1），避免 GLB 到达扩盒/出生点把人困死；原整盒放行
    // 可从一侧穿到另一侧（穿楼），向深处/横穿的步进一律拦截。
    return !obstacles.some(o=>{if((o.zone||'town')!==realm||o.ruined||o.gateOff||(o.a&&!(o.a.visible||o.a.userData.replaced)))return false;
      const hw=o.w+.22,hd=o.d+.22;
      if(Math.abs(x-o.x)>=hw||Math.abs(z-o.z)>=hd)return false;
      const pen=(px,pz)=>Math.max(Math.abs(px-o.x)/hw,Math.abs(pz-o.z)/hd);
      return !(pen(hero.position.x,hero.position.z)<1&&pen(x,z)>pen(hero.position.x,hero.position.z));});
  }
  window.__canWalk=canWalk;window.__groundHeightAt=terraceGroundAt; // 高台深测诊断暴露
  function burst(x,y,z,color,count=16,opts={}){count=Math.max(1,Math.round(count*perf.fx)); // 粒子按 FPS 降级（perf.fx）
    const life0=opts.life??.4,sc=opts.scale??.1;
    for(let i=0;i<count;i++){
      if(particles.length>=420){const old=particles.shift();scene.remove(old.o)} // 硬上限防残留堆积
      const o=gem(scene,color,x,y,z,sc,sc*1.3,sc*1.2);o.castShadow=false;
      const life=life0+rand()*.45*(opts.life?.6:1);
      particles.push({o,v:V((rand()*6-3)*(opts.spread??1),(opts.vy??2)+rand()*4*(opts.spread??1),(rand()*6-3)*(opts.spread??1)),
        life,maxLife:life,born:performance.now(),ttl:life*1000,baseScale:[sc,sc*1.3,sc*1.2],grav:opts.grav})}}
  function animateActor(o,step,t){
    if(o.userData.__farCulled)return; // 第30轮 远距剔除：跳 mixer/肢体动画
    const u=o.userData,pet=u.kind!=='person',L=u.limbs||{};
    const walking=step>.25,swing=walking?Math.sin(t*9+u.phase)*.65*step:0;
    let y=0,tilt=walking?Math.sin(t*9+u.phase)*.04:Math.sin(t*1.8+u.phase)*.015;
    if(u.mixer&&u.actions){
      const A=u.actions;let want=null,rate=1;
      if(feedState&&o===fox&&clock-feedState.t0<3){want=A.chigouliang?'chigouliang':(A.eat?'eat':(A.sajiao?'sajiao':(A.squat?'squat':null)));rate=1.6}
      else if(patState&&o===(patState.actor||fox)){
        if(!patState.clip){const extras=Object.keys(A).filter(n=>!['idle','walk','run','chigouliang','eat'].includes(n));patState.clip=extras.length?extras[Math.floor(Math.random()*extras.length)]:null}
        want=patState.clip;rate=2.2}
      else if(attackState&&o===fox){want=A.attack?'attack':(A.run?'run':null);rate=1.6}
      else if(walking){want=step>.55?(A.run?'run':'walk'):(u.walkClip&&A[u.walkClip]?u.walkClip:(A.walk?'walk':'run'));rate=want==='run'?1.25:1.15}
      else{
        /* 第29轮 mesh 宠物 idle 随机变体轮换：原 idleClip 出生时定死一只
           一个动作到底。现每 3.5-7s 在该种族可用 idle 变体间随机换
           （不重复上一支、.35s crossfade）；洞天伙伴 sleep/sajiao/play
           状态期 idleHold 锁定不抢；人物/静坐者不轮换。clip 清单按
           GLB 实测：cat idle/idle2/sajiao/shuijiao、dog idle/idle1/
           squat/petting/beifumo/over、fox/ember idle/idle2/sajiao。 */
        if(u.idleRotate&&clock>(u.idleHold||0)){
          if(u.__idleNext==null)u.__idleNext=clock+2+Math.random()*4;
          else if(clock>=u.__idleNext){
            const pool=({cat:['idle','idle2','sajiao','idle','idle2','shuijiao'],
              dog:['idle','idle1','squat','idle','petting','beifumo','over'],
              fox:['idle','idle2','sajiao','idle'],ember:['idle','idle2','sajiao','idle']}
              [u.kind]||['idle']).filter(n=>A[n]&&n!==u.idleClip);
            if(pool.length)u.idleClip=pool[Math.floor(Math.random()*pool.length)];
            u.__idleNext=clock+3.5+Math.random()*3.5;
            u.__idleRot=(u.__idleRot||0)+1;
          }
        }
        want=u.idleClip&&A[u.idleClip]?u.idleClip:(A.idle?'idle':(A.idle1?'idle1':null));rate=u.idleClip?.45:1}
      if(want&&A[want]&&u.curAnim!==want){
        const prev=u.curAnim&&A[u.curAnim];
        A[want].reset().setLoop(T.LoopRepeat).fadeIn(.25).play();
        if(prev)prev.fadeOut(.25);
        u.curAnim=want;
      }
      // 第19轮 远距 mixer 节流：距相机 >38 的 actor（屏高占比 <10%）
      // 每 3 帧更新一次并补 3 倍步长，动作相位不漂移；主角/灵宠恒近不节流。
      const farMix=o!==hero&&o!==fox&&
        Math.hypot(camera.position.x-o.position.x,camera.position.z-o.position.z)>38;
      if(!farMix){u.mixer.update(rate/60);u.__mixAcc=0}
      else{u.__mixAcc=(u.__mixAcc||0)+rate/60;
        if(((frameNo+(u.__mixPhase??(u.__mixPhase=(u.phase*10)|0)))%3)===0){
          u.mixer.update(u.__mixAcc);u.__mixAcc=0}}
    }
    const breath=Math.sin(t*2.2+u.phase)*.02;
    if(L.arms){L.arms[0].rotation.x=swing;L.arms[1].rotation.x=-swing;L.arms[0].rotation.z=.12+breath;L.arms[1].rotation.z=-.12-breath}
    if(L.legs&&!pet){L.legs[0].rotation.x=-swing;L.legs[1].rotation.x=swing}
    if(pet&&L.legs){
      const offs=[0,Math.PI,Math.PI,0];
      L.legs.forEach((leg,i)=>{leg.rotation.x=walking?Math.sin(t*10.5+u.phase+offs[i])*.8*step:0});
      if(L.tail)L.tail.rotation.y=Math.sin(t*(walking?9:5.6)+u.phase)*(walking?.5:.42);
      if(L.head)L.head.rotation.z=Math.sin(t*2.4+u.phase)*.06;
      /* 第29轮 自建模敌人 idle 变体轮换（无 clip，程序动作）：每只按
         phase 错开周期轮换 蹦跳/压扁伸展/歪头快摇尾 三式，不再全员
         同步小跳。mesh 宠物走上方 clip 轮换，此处 limbs 为空不触发。 */
      const cyc=3.7+(u.phase%1.3),ct=(t+u.phase)%cyc,act=Math.floor((t+u.phase)/cyc)%3;
      if(!walking&&act===0&&ct<.45)y+=Math.sin(ct/.45*Math.PI)*.15;
      if(!walking&&act===1&&ct<.7){const e=Math.sin(ct/.7*Math.PI);
        if(u.body)u.body.scale.set(1+.1*e,1-.14*e,1+.1*e)}
      else if(u.body&&!(patState&&o===(patState.actor||fox)))u.body.scale.set(1,1,1);
      if(!walking&&act===2){if(L.head)L.head.rotation.z=Math.sin(t*3.1+u.phase)*.22;
        if(L.tail)L.tail.rotation.y=Math.sin(t*11+u.phase)*.6}
    }
    if(walking)y+=Math.abs(Math.sin(t*9+u.phase))*.07*step;
    if(L.head&&!pet)L.head.rotation.y=Math.sin(t*.7+u.phase)*.14;
    if(attackState&&o===fox){
      const at=(clock-attackState.t0)/.55;
      if(at>=1)attackState=null;
      else{u.body.position.z=Math.sin(at*Math.PI)*.7;y+=Math.sin(at*Math.PI)*.25;u.body.rotation.x=-Math.sin(at*Math.PI)*.3}
    }else if(u.body)u.body.position.z=0;
    if(patState&&o===(patState.actor||fox)){
      const pt=(clock-patState.t0)/1.7;
      if(pt>=1){patState=null;u.body.rotation.y=0;u.body.scale.set(1,1,1)}
      else{
        const e=Math.sin(pt*Math.PI);
        if(patState.mode==='spin')u.body.rotation.y=pt*Math.PI*2;
        else if(patState.mode==='hop')y+=Math.abs(Math.sin(pt*Math.PI*3))*.36*e;
        else if(patState.mode==='roll')u.body.rotation.z=Math.sin(pt*Math.PI*2)*.55*e;
        else if(patState.mode==='wiggle')u.body.rotation.z=Math.sin(clock*26)*.14*e;
        else if(patState.mode==='stretch')u.body.scale.set(1-.08*e,1+.2*e,1);
      }
    }
    if(u.body){u.body.position.y=y;if(!(patState&&o===(patState.actor||fox)))u.body.rotation.z=tilt}
  }
  window.__animateActor=animateActor; // 诊断暴露（idle 轮换深测）
  function shatter(id,final,durMs){
    const item=breakables.find(b=>b.id===id);if(!item)return Promise.resolve();
    const dur=durMs||380;
    /* 破坏飞溅（第31轮）：木屑/瓦片/尘土多波粒子 + 震屏 + 建筑抖动，
       时长随建筑体量（game.js demolishMs 传入），大房子拆得久、溅得久 */
    const waves=final?5:3;
    for(let w=0;w<waves;w++)setTimeout(()=>{
      burst(item.x+(rand()-.5)*2.4,1.2+rand()*1.6,item.z+(rand()-.5)*2.4,'#c9a86a',final?22:14); // 木屑
      burst(item.x+(rand()-.5)*3,.7,item.z+(rand()-.5)*3,'#b8a88e',final?16:10);               // 尘土
      burst(item.x+(rand()-.5)*2,2.2,item.z+(rand()-.5)*2,'#8a7a68',final?12:7);                 // 瓦砾
      cameraKick=Math.max(cameraKick,final?.22:.13);
    },w*dur/waves);
    let shakeT=0;const shakeIv=setInterval(()=>{shakeT+=50;
      if(item.a){item.a.position.x+=(rand()-.5)*.09;item.a.position.z+=(rand()-.5)*.09}
      if(shakeT>=dur){clearInterval(shakeIv)}},50);
    window.__lastShatter={id,final,dur,at:clock};
    return new Promise(r=>setTimeout(()=>{clearInterval(shakeIv);r()},dur));
  }
  function hit(attacker,defender,color,mode){
    motion={t:0,from:attacker,to:defender,color,mode,impact:false,done:null};
    return new Promise(r=>motion.done=r);
  }
  function updateMotion(dt){
    if(!motion)return;motion.t+=dt*1.6;const m=motion;
    if(m.t>.42&&!m.impact){m.impact=true;burst(m.to.position.x,1.2,m.to.position.z,m.color,18);cameraKick=.1}
    if(m.from.userData.body)m.from.userData.body.position.z=m.t<.42?Math.sin(m.t/.42*Math.PI)*.8:0;
    if(m.t>=1){if(m.from.userData.body)m.from.userData.body.position.z=0;const d=m.done;motion=null;d&&d()}
  }
  function eventKeys(e){
    if(trailer){ // 第48轮 trailer 零点击自动播放，仅 Esc/跳过按钮可跳过
      if(e.type==='keydown'&&!e.repeat&&e.key.toLowerCase()==='escape'){e.preventDefault();endTrailer(true)}
      if(e.type==='keyup')keys.clear();
      return;
    }
    if(introWalk){ // 引导入城步行跳过：E/V/Esc/Enter/空格
      if(e.type==='keydown'&&!e.repeat&&
        ['e','v','escape','enter',' '].includes(e.key.toLowerCase())){e.preventDefault();endIntroWalk()}
      if(e.type==='keyup')keys.clear();
      return;
    }
    if(vista){ // 观景跳过：E/V/Esc/Enter/空格；移动键不排队（结束不窜步）
      if(e.type==='keydown'&&!e.repeat&&
        ['e','v','escape','enter',' '].includes(e.key.toLowerCase())){e.preventDefault();endVista(true)}
      if(e.type==='keyup')keys.clear();
      return;
    }
    if(document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select')){if(e.type==='keyup')keys.clear();return}
    const k=({ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'})[e.key]||e.key.toLowerCase();
    if(k==='v'){if(e.type==='keydown'&&!e.repeat&&!busy&&realm==='town'){e.preventDefault();startVista()}return}
    if(!['w','a','s','d','e','q','r'].includes(k))return;e.preventDefault();
    if(e.type==='keyup'){keys.delete(k);return}if(busy||realm==='arena')return;
    if(k==='e'||k==='q'||k==='r'){if(!e.repeat)bindings.command(k);return}keys.add(k);targetPosition=null;
  }
  window.addEventListener('keydown',eventKeys);window.addEventListener('keyup',eventKeys);window.addEventListener('blur',()=>{keys.clear();held.clear()});
  document.querySelectorAll('[data-key]').forEach(b=>{b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);held.set(e.pointerId,b.dataset.key);targetPosition=null};b.onlostpointercapture=e=>held.delete(e.pointerId)});
  canvas.oncontextmenu=e=>{e.preventDefault();bindings.feedOwn&&bindings.feedOwn()};
  canvas.onpointerdown=e=>{if(trailer)return;if(introWalk){if(e.button===0)endIntroWalk();return}if(vista){if(e.button===0)endVista(true);return}if(e.button!==0||busy||realm==='arena')return;const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera({x:(e.clientX-rect.left)/rect.width*2-1,y:1-(e.clientY-rect.top)/rect.height*2},camera);
    const petTargets=[...(fox.visible?[{a:fox,own:true}]:[]),...ambient.filter(w=>w.kind==='animal'&&w.a.visible).map(w=>({a:w.a,kind:w.animalKind})),...(realm==='home'?companions.filter(c=>c.a.visible).map(c=>({a:c.a,kind:c.animalKind})):[]),...interiorPets.filter(ip=>ip.realm===realm).map(ip=>({a:ip.a,kind:ip.kind}))];
    for(const t of petTargets)if(ray.intersectObject(t.a,true).length){patState={t0:clock,mode:['spin','hop','roll','wiggle','stretch'][Math.floor(rand()*5)],actor:t.a};burst(t.a.position.x,1.2,t.a.position.z,'#f6a8c0',10);bindings.petAnimal&&bindings.petAnimal(!!t.own,t.kind||fox.userData.kind);return}
    const at=ray.ray.intersectPlane(new T.Plane(V(0,1,0),0),V());if(at)targetPosition=at};
  function track(dt){
    if(!tracking||!officer.visible)return;
    trail.push(hero.position.clone());if(trail.length>90)trail.shift();
    const goal=trail[0]||hero.position;
    const gd=Math.hypot(goal.x-officer.position.x,goal.z-officer.position.z);
    if(gd>.3){ // 第34轮 巡捕追踪过门控：沿主角轨迹但切角不穿楼不下河
      const zone=(realm==='town'||realm==='wild')?realm:'home';
      const moved=npcMove(officer,goal.x,goal.z,dt,4.2,zone,false);
      officer.position.y=realm==='town'?terraceGroundAt(officer.position.x,officer.position.z):0;
      animateActor(officer,moved>.001?1:0,clock)}
    else animateActor(officer,0,clock);
  }
  let cameraKick=0,last=0,shadowTime=0,perfLast=0,shadowCellX=1e9,shadowCellZ=1e9,shadowHeroX=0,shadowHeroZ=0,miniTick=0;
  // ===== FPS 自适应（第29轮 30fps 预算）：1.2s 窗口，<26 降一档（稳定
  // 30 不动）、>40 升一档（33% 余量防抖），每档冷却数窗。降级顺序
  // 树木最后：阴影2048→1024 → fx 粒子 .5→.25 → pixelRatio 逐级至
  // 1.0 下限 → 树预算 6.5M→5M→3.5M。升档先恢复树预算、再 pr/fx，
  // 阴影 2048 最后（降过后锁 60s 防反复重分配）。 ======
  function applyPr(){renderer.setPixelRatio(perf.pr);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w>0&&h>0)renderer.setSize(w,h,false);}
  function setShadow(size){if(perf.shadow===size)return;perf.shadow=size;
    sun.shadow.mapSize.set(size,size);
    if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}
    renderer.shadowMap.needsUpdate=true;}
  function perfTick(ms){
    perf.draws=renderer.info.render.calls;perf.tris=renderer.info.render.triangles; // 上一帧实测，供 __perf 核对
    if(location.search.includes('perf')&&ms-(perf._logAt||0)>4000){perf._logAt=ms;
      console.log('PERFLOG',JSON.stringify({draws:perf.draws,tris:perf.tris,fps:Math.round(perf.fps),pr:perf.pr,fx:perf.fx,shadow:perf.shadow,
        nearR:perf.nearR,midR:perf.midR,farR:perf.farR,treeBudget:perf.treeBudget,treeNearTris:perf.treeNearTris,treeNearChunks:perf.treeNearChunks,treeMidTris:perf.treeMidTris,treeFarTris:perf.treeFarTris,
        frameProf:window.__frameProf?window.__frameProf():null}))}
    if(!perfLast){perfLast=ms;return;}
    const raw=ms-perfLast;perfLast=ms;
    if(raw<=0||raw>250)return; // 切页/长卡顿不计入，避免误降级
    perf.ema=perf.ema*.92+raw*.08;perf.fps=1000/perf.ema;
    perf.acc+=raw;perf.frames++;
    if(perf.acc<1200)return;
    const fps=1000/(perf.acc/perf.frames);perf.acc=0;perf.frames=0;perf.fps=fps;
    if(perf.cool>0){perf.cool--;return;}
    if(fps<26){
      if(perf.shadow>1024){setShadow(1024);perf.shadowLockUntil=ms+60000;perf.cool=3;}
      else if(perf.fx>0.25){perf.fx=Math.max(.25,perf.fx/2);perf.cool=2;}
      else if(perf.pr>1.01){perf.pr=Math.max(1,+(perf.pr-.25).toFixed(2));applyPr();perf.cool=2;}
      else if(perf.treeBudget>3500000){perf.treeBudget=perf.treeBudget>5000000?5000000:3500000;perf.cool=2;}
    }else if(fps>40){
      if(perf.treeBudget<6500000){perf.treeBudget=perf.treeBudget<5000000?5000000:6500000;perf.cool=2;}
      else if(perf.pr<perf.prMax){perf.pr=Math.min(perf.prMax,+(perf.pr+.25).toFixed(2));applyPr();perf.cool=2;}
      else if(perf.fx<1){perf.fx=Math.min(1,perf.fx*2);perf.cool=2;}
      else if(perf.shadow<2048&&fps>42&&ms>perf.shadowLockUntil){setShadow(2048);perf.cool=4;}
    }
  }
  /* 第19轮 帧时间剖析：分段 EMA 计时（art/world/actors/render/total JS），
     window.__frameProf() 读数、?perf=1 随 PERFLOG 打印。render 段为
     renderer.render CPU 提交耗时（SwiftShader 下含软件光栅，不作帧率结论；
     实机看 world/actors 占比定位主线程热点）。每帧约 8 次 performance.now，
     开销可忽略。 */
  const frameProf={frames:0,art:0,world:0,actors:0,render:0,total:0,renderMax:0,worldMax:0};
  window.__frameProf=()=>({frames:frameProf.frames,
    artMs:+frameProf.art.toFixed(3),worldMs:+frameProf.world.toFixed(3),
    actorsMs:+frameProf.actors.toFixed(3),renderMs:+frameProf.render.toFixed(3),
    totalJsMs:+frameProf.total.toFixed(3),
    worldMaxMs:+frameProf.worldMax.toFixed(2),renderMaxMs:+frameProf.renderMax.toFixed(2)});
  const profEma=(k,v)=>{frameProf[k]=frameProf.frames<2?v:frameProf[k]*.95+v*.05};
  function frame(ms){const dt=Math.min(.08,(ms-last)/1000);last=ms;clock+=dt;
    // 双摇杆战斗 canvas 不透明全覆盖 .scene：主场景渲染纯浪费 GPU，且
    // 战斗期高帧会让 perfTick 误升档、回镇再降档卡顿。战斗中跳过
    // perfTick 自适应（perfLast 陈旧，恢复时 raw>250 被忽略）与 render。
    const battleOn=realm==='arena'&&window.ShanHaiBattle&&window.ShanHaiBattle.active;
    if(!battleOn)perfTick(ms);
    frameNo++;const profT0=performance.now();let profT=profT0;
    if(realm==='town'||realm==='home')art.update(clock,hero.position,realm); // 城镇水面/喷泉 + 洞天结界环 + 地面贴图分级
    {const now=performance.now();profEma('art',now-profT);profT=now}
    updateFades();
    if(visitor.visible){
      const vt=clock-visitStart;
      if(visitPhase==='enter'){
        const u=Math.min(1,vt/3);visitor.position.set(-2.7*u,0,4-3.1*u);visitor.rotation.y=-2.4;
        animateActor(visitor,u<1?1:0,clock);
        if(u>=1){visitPhase='dwell';visitStart=clock;bubble.visible=true}
      }else if(visitPhase==='dwell'){
        visitor.rotation.y=Math.atan2(fox.position.x-visitor.position.x,fox.position.z-visitor.position.z);
        animateActor(visitor,0,clock);
        setBubble((bindings.visitorLine&&bindings.visitorLine(Math.floor(vt/4)))||VISIT_LINES[Math.floor(vt/4)%VISIT_LINES.length]);
        bubble.rotation.y=Math.atan2(camera.position.x-visitor.position.x,camera.position.z-visitor.position.z)-visitor.rotation.y;
        if(vt>visitDwell){visitPhase='leave';visitStart=clock;bubble.visible=false}
      }else{
        const u=Math.min(1,vt/3);visitor.position.set(-2.7+2.7*u,0,.9+3.1*u);visitor.rotation.y=.6;
        animateActor(visitor,1,clock);
        if(u>=1){visitor.visible=false;visitPhase='enter';bindings.visitorDone&&bindings.visitorDone()}
      }
    }
    if(realm==='arena'){animateActor(fox,.12,clock);if(rival)animateActor(rival,.13,clock+.6);camera.position.set(.5,3.4,Math.max(8.6,8.4/camera.aspect));camera.lookAt(0,1.05,0)}
    else updateWorld(dt,clock);track(dt);animatePeers(dt);
    {const now=performance.now();const wms=now-profT;profEma('world',wms);
     if(wms>frameProf.worldMax)frameProf.worldMax=wms;profT=now}
    for(let i=hearts.length-1;i>=0;i--){const hh=hearts[i];hh.life-=dt;
      hh.o.position.y+=hh.v*dt;hh.o.position.x+=Math.sin(clock*4+hh.ph)*dt*.5;
      hh.o.rotation.y=Math.atan2(camera.position.x-hh.o.position.x,camera.position.z-hh.o.position.z);
      hh.o.material.opacity=Math.min(1,hh.life);hh.o.material.transparent=true;
      const hs=1+Math.sin(clock*9+hh.ph)*.18;hh.o.scale.set(hs,hs,1);
      if(hh.life<=0){scene.remove(hh.o);hearts.splice(i,1)}}
    for(let i=petShots.length-1;i>=0;i--){const ps=petShots[i];ps.life-=dt;if(ps.born&&performance.now()-ps.born>900)ps.life=Math.min(ps.life,0);
      ps.o.position.x+=ps.dx*dt*10.5;ps.o.position.z+=ps.dz*dt*10.5;
      ps.o.position.y=1.12+Math.sin((.62-ps.life)*9)*.1;
      const u=ps.o.userData;
      if(u.spin)u.spin.rotation.z+=dt*(ps.kind==='fox'?12:5);
      if(u.orbiters)u.orbiters.forEach((g,gi)=>{const a=clock*9+gi*2.09;
        g.position.set(Math.cos(a)*.62,Math.sin(a)*.62,-.15)});
      if(u.glow)u.glow.material.opacity=.55+.3*Math.sin(clock*18+ps.ph);
      const fadeK=ps.life<.16?Math.max(.15,ps.life/.16):1; // 末段渐缩消失，不硬切
      const pulse=ps.kind==='cat'?1+Math.sin(clock*30+ps.ph)*.14:1;
      ps.o.scale.setScalar(fadeK*pulse);
      ps.trailT-=dt;
      if(ps.trailT<=0){ps.trailT=.03; // 拖尾粒子短命渐缩（burst 生命周期回收）
        burst(ps.o.position.x-ps.dx*.4,ps.o.position.y,ps.o.position.z-ps.dz*.4,
          ps.kind==='dog'?'#aee6ff':ps.kind==='cat'?'#ff9a4c':'#d9c8ff',2,
          {life:.3,scale:.09,spread:.35,vy:.4,grav:2.5})}
      if(ps.life<=0){burst(ps.o.position.x,ps.o.position.y,ps.o.position.z,
        ps.kind==='dog'?'#c8f2ff':ps.kind==='cat'?'#ffb26b':'#e8ddff',10,
        {life:.38,scale:.11,spread:.8,vy:1.2,grav:5});
        releasePetShot(ps);petShots.splice(i,1)}}
    if(realm==='wild')wildActors.forEach((w,wi)=>{
      if(w.coolUntil&&clock<w.coolUntil){w.a.visible=false;if(w.pet)w.pet.visible=false;return}
      if(w.coolUntil){w.coolUntil=0;w.a.visible=true;if(w.pet)w.pet.visible=true;w.a.position.set(w.x,0,w.z)}
      const dx=hero.position.x-w.a.position.x,dz=hero.position.z-w.a.position.z,dist=Math.hypot(dx,dz);
      if(dist<9&&!busy){ // 主动进攻：追击主角，贴身触发战斗
        w.a.rotation.y=Math.atan2(dx,dz);
        if(dist>1.5)npcMove(w.a,hero.position.x,hero.position.z,dt,3.1,'wild',false);
        animateActor(w.a,1,clock);
        if(w.pet){npcMove(w.pet,w.a.position.x+1.8,w.a.position.z+1,dt,4.2,'wild',false);animateActor(w.pet,1,clock)}
        if(dist<1.6&&bindings.wildAggro)bindings.wildAggro(w.pet?'wildbandit'+wi:'wildbeast'+(wi-3));
      }else{
        const nx=w.x+Math.sin(clock*.24+w.ph)*3.2,nz=w.z+Math.cos(clock*.19+w.ph)*2.6;
        npcMove(w.a,nx,nz,dt,1.6,'wild',false);animateActor(w.a,.6,clock);
        if(w.pet){npcMove(w.pet,w.a.position.x+1.8,w.a.position.z+1,dt,2.4,'wild',false);animateActor(w.pet,.6,clock)}
      }
    });
    // 第15轮 realm 门控：NPC 只动画当前可见 root 内的（原 14 间室内主人+城镇 NPC
    // 在任何 realm 全动画 mixer）；城镇精灵仅城镇。恶徒/地皮涉及玩法计时不门控。
    for(const n of npcs){let v=n,vis=true;while(v){if(!v.visible){vis=false;break}v=v.parent}
      if(vis)animateActor(n,0,clock)}
    // 第30轮 室内宠物：仅当前室内动画（idle 轮换+小半径溜达/窝里静卧）
    for(const ip of interiorPets){if(ip.realm!==realm)continue;
      if(!ip.nest){const w=Math.sin(clock*.21+ip.ph);
        const tx=ip.ax+Math.sin(clock*.16+ip.ph)*.55,tz=ip.az+Math.cos(clock*.13+ip.ph*1.7)*.4;
        // 第34轮 室内宠物不穿家具：目标点压障碍则停步
        const blocked=obstacles.some(o=>o.zone===realm&&Math.abs(tx-o.x)<o.w+.3&&Math.abs(tz-o.z)<o.d+.3);
        if(!blocked){ip.a.position.x=tx;ip.a.position.z=tz}
        ip.a.rotation.y=ip.rot+w*.7;}
      animateActor(ip.a,0,clock)}
    updateAmbient(dt);updateFade();
    if(realm==='town')townSprites.forEach(n=>animateActor(n,0,clock));
    if(!vista)updateVillains(dt); // 观景期恶徒暂停，不罚玩家看风景
    /* 第38轮 轨迹残留修复：原 updatePlots/updateSprites/updateMotion/
       粒子更新整段被上一行 // 注释吞掉，burst 粒子（Q 拖尾/拆房/命中）
       永不回收、轨迹不消失。现拆行恢复，并给粒子加寿命渐缩。 */
    updatePlots();updateSprites();updateMotion(dt);
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;if(p.born&&performance.now()-p.born>p.ttl)p.life=0; // 墙钟过期：低帧/dt 截断也不残留
      p.o.position.addScaledVector(p.v,dt);
      if(p.ripple){p.o.scale.multiplyScalar(1+dt*5)}
      else{p.v.y-=dt*(p.grav??10);p.o.rotation.z+=dt*3;
        if(p.solid&&p.o.position.y<.23){p.o.position.y=.23;p.v.y=Math.abs(p.v.y)*.23;p.v.x*=.68;p.v.z*=.68}
        if(p.baseScale){const k=Math.max(0,p.life/(p.maxLife||p.life));
          p.o.scale.set(p.baseScale[0]*k,p.baseScale[1]*k,p.baseScale[2]*k)}}
      if(p.life<=0){scene.remove(p.o);if(p.ripple)p.o.geometry.dispose();particles.splice(i,1)}}
    if(cameraKick>0){camera.position.x+=cameraKick*Math.sin(clock*72);cameraKick=Math.max(0,cameraKick-dt*.6)}
    // 第14轮 阴影 pass 自适应重绘：吸附格变化立即重绘；主角移动中 .22s、静止 .45s
    // （静止时只有 NPC/灵宠影子微动，blob 接触影兜底，省近半阴影 pass）
    {const focus=vista?vista.lookTarget:hero.position; // 观景阴影跟随镜头注视点
     const sx=Math.round(focus.x/2)*2,sz=Math.round(focus.z/2)*2;
     const moved=Math.hypot(focus.x-shadowHeroX,focus.z-shadowHeroZ)>.35;
     if(sx!==shadowCellX||sz!==shadowCellZ||clock-shadowTime>(moved?.3:.5)){ // 第23轮 阴影重绘 .22/.45→.3/.5s（blob 接触影兜底）
       renderer.shadowMap.needsUpdate=true;shadowTime=clock;
       shadowCellX=sx;shadowCellZ=sz;shadowHeroX=focus.x;shadowHeroZ=focus.z;
       // 阴影相机跟随主角（2单位网格吸附防抖动）：全城/野外/洞天都有柔影，不再只有中心
       sun.position.set(sx-16,30,sz+18);sun.target.position.set(sx,0,sz);sun.target.updateMatrixWorld();}}
    {const now=performance.now();profEma('actors',now-profT);profT=now}
    if(!battleOn)renderer.render(scene,camera);
    {const now=performance.now();const rms=now-profT;profEma('render',rms);
     if(rms>frameProf.renderMax)frameProf.renderMax=rms;
     profEma('total',now-profT0);frameProf.frames++}
    requestAnimationFrame(frame)
  }
  const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()};
  new ResizeObserver(resize).observe(canvas);resize();moveRealm('town');requestAnimationFrame(frame);
  console.log('realm ready at',Math.round(performance.now())+'ms');
  // 首帧后按优先级顺序注入数据分片（见顶部说明），片间留 30ms 喘息
  (async()=>{for(const n of ['models3d','b2','b0','b1','b3']){
    await loadShard(n);await new Promise(r=>setTimeout(r,30))}})();
  if(location.search.includes('audit'))for(const at of [15000,45000])setTimeout(()=>{
    // 第14轮 近景面数审计：按类别（building/treeNear/treeLod/foliage/npc/batch/
    // shadowProxy/other）统计场景可见面数与阴影投射面数（不含视锥剔除，帧实测看 PERFLOG）
    let meshes=0,inst=0,visTris=0,castTris=0;const mats=new Set(),geos=new Set(),catVis={},catCast={};
    const catOf=o=>{let v=o;while(v){if(v.userData&&v.userData.cat)return v.userData.cat;v=v.parent}return 'other'};
    scene.traverse(o=>{if(o.isMesh){meshes++;if(o.isInstancedMesh)inst++;
      if(o.material)mats.add(o.material);geos.add(o.geometry);
      let v=o,vis=true;while(v){if(!v.visible){vis=false;break}v=v.parent}
      if(vis){const g=o.geometry,t=(g.index?g.index.count:g.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);
        visTris+=t;const c=catOf(o);catVis[c]=(catVis[c]||0)+t;
        if(o.castShadow){castTris+=t;catCast[c]=(catCast[c]||0)+t}}}});
    const round=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Math.round(v)]));
    // 第15轮 材质/几何内存审计：唯一几何字节（属性+索引）、唯一贴图估算
    // （RGBA+mip ×1.34；WebP 解码后同此）、材质类型分布、renderer.info 实测
    let geoBytes=0;for(const g of geos){for(const k in g.attributes){
      const a=g.attributes[k];geoBytes+=a.array?a.array.byteLength:(a.data?a.data.array.byteLength:0)}
      if(g.index&&g.index.array)geoBytes+=g.index.array.byteLength}
    const texs=new Set(),matTypes={};let texBytes=0;
    for(const m of mats){matTypes[m.type]=(matTypes[m.type]||0)+1;
      for(const k of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','alphaMap','aoMap','envMap']){
        const t=m[k];if(t&&!texs.has(t)){texs.add(t);const im=t.image||{};
          texBytes+=(im.width||0)*(im.height||0)*4*1.34}}}
    console.log('AUDIT',JSON.stringify({at,meshes,instanced:inst,materials:mats.size,matTypes,
      geometries:geos.size,geoMB:Math.round(geoBytes/104857.6)/10,
      textures:texs.size,texMB:Math.round(texBytes/104857.6)/10,
      rendererMemory:renderer.info.memory,programs:(renderer.info.programs||[]).length,
      treeBudget:perf.treeBudget,treeNearTris:perf.treeNearTris,treeNearChunks:perf.treeNearChunks,nearR:perf.nearR,midR:perf.midR,farR:perf.farR,treeMidTris:perf.treeMidTris,treeFarTris:perf.treeFarTris,
      visibleTrisEst:Math.round(visTris),castTrisEst:Math.round(castTris),
      catVis:round(catVis),catCast:round(catCast),foliage:foliageStats,texTier:texTierStats,
      placedGLBs:placedGLBs.length,
      lodOn:placedGLBs.filter(o=>o.lodOn).length,skirts:skirt.next,
      shards:[...shardDone]}));
  },at);
  /* ===== 在售绿地：整块 12×12 分四块 6×6 地皮出售 ===== */
  const PLOT_DEFS=((window.CITY_DATA&&window.CITY_DATA.plots)||[]).length
    ?window.CITY_DATA.plots.map(p=>({x:p.x,z:p.z,gw:p.gw||4,gd:p.gd||4}))
    :[[-80,-42],[-80,-60],[-28,62],[64,62]].map(([x,z])=>({x,z,gw:4,gd:4}));
  function scaffold(parent,w,d,h){
    const a=group(parent);
    for(const sx of [-1,1])for(const sz of [-1,1])
      box(a,'#a4713e',sx*(w/2+.3),h/2,sz*(d/2+.3),.14,h,.14);
    for(let lvl=1;lvl<=3;lvl++){
      box(a,'#b98a52',0,h*lvl/3,d/2+.3,w+.7,.1,.1);
      box(a,'#b98a52',0,h*lvl/3,-d/2-.3,w+.7,.1,.1);
      box(a,'#c49a68',0,h*lvl/3+.06,0,w+.6,.07,d+.6);
    }
    return a;
  }
  function buildTierHouse(parent,tier){
    const a=group(parent);
    if(tier===1){ // 民房（单块地皮 6×6 内）
      const h=house(a,0,0,4.4,3.8,'#8a6a52','民房');h.scale.setScalar(1.3);
    }else if(tier===2){ // 小别墅：两层 + 阳台 + 花园（调用方缩至地皮内）
      const vh=house(a,0,0,5.6,4.6,'#7a5a6a','小别墅');vh.scale.setScalar(1.25);
      box(a,'#f2e3c2',0,4.6,-.4,4.4,1.9,3.6);
      box(a,'#7a5a6a',0,5.75,-.4,5.1,.35,4.3);
      box(a,'#8a6a4a',0,3.85,2.15,4.6,.16,1.1);              // 阳台板
      for(let i=0;i<7;i++)box(a,'#a4713e',-2.1+i*.7,4.3,2.65,.09,.8,.09);
      box(a,'#a4713e',0,4.72,2.65,4.6,.09,.09);
      pillar(a,'#8fd8e8',3.6,.08,.6,1.15,1.3,.12,16);        // 小水池
    }else{ // 四合院：四块相邻地皮=整块绿地 12×12，四翼围合 + 院墙 + 门楼
      house(a,0,-3.4,6.4,3.4,'#6a4a3c','四合院');
      for(const sx of [-1,1]){
        const wing=house(a,sx*3.9,0,3.2,5.2,'#6a4a3c','厢房');
        wing.rotation.y=sx*Math.PI/2;
      }
      box(a,'#dfcba5',0,1.15,3.9,8.6,2.3,.35);               // 南墙
      box(a,'#6a4a3c',0,2.5,3.9,8.9,.35,.7);
      box(a,'#7a5a40',0,1.1,3.9,1.7,2.2,.5);                 // 大门
      box(a,'#6a4a3c',0,2.75,3.9,2.7,.3,1.1);                // 门楼
      for(const sx of [-1,1])gem(a,'#e86a5a',sx*1.15,2.25,4.25,.2,.26,.2);
      pillar(a,'#c9b896',0,.07,1.2,1.3,1.45,.12,14);
    }
    return a;
  }
  const plots=PLOT_DEFS.map(({x,z,gw,gd},i)=>{
    const root=group(town,x,0,z),PW=gw*3,PD=gd*3;   // 整块绿地垫 = planner gw×gd 格
    box(root,'#cfe8b8',0,.05,0,PW,.1,PD);
    // 四等分界线：整块绿地 = 4 块 6×6 地皮
    box(root,'#5da85e',0,.09,0,.16,.06,PD);box(root,'#5da85e',0,.09,0,PW,.06,.16);
    for(let fx=-PW/2;fx<=PW/2;fx+=1.5){box(root,'#a4713e',fx,.4,PD/2-.05,.11,.8,.11);box(root,'#a4713e',fx,.4,-PD/2+.05,.11,.8,.11)}
    for(let fz=-PD/2;fz<=PD/2;fz+=1.5){box(root,'#a4713e',-PW/2+.05,.4,fz,.11,.8,.11);box(root,'#a4713e',PW/2-.05,.4,fz,.11,.8,.11)}
    box(root,'#7a5a40',PW/2-.9,1,PD/2+.1,.14,2,.14);
    const sign=finishes.plaquePlane('在售地皮',1.7,.85);sign.position.set(PW/2-.9,1.85,PD/2+.18);root.add(sign);
    for(const def of PARCEL_DEFS)if(def.kind==='sale'&&def.green===i)parcelPad(def);
    return {i,x,z,root,sign};
  });
  /* 旧接口兼容：整块绿地 state/tier 映射到四块地皮 + 开发物 */
  function setPlot(i,state,tier,animate){
    const pl=plots[i];if(!pl)return;
    pl.sign.visible=state==='sale';
    for(const def of PARCEL_DEFS)if(def.kind==='sale'&&def.green===i)
      setParcelState(def.id,tier?'developed':state==='sale'?'sale':'owned');
    if(tier)setDevelopment({id:'legacy-sale:'+i,type:'house'+tier==='house3'?'siheyuan':'house'+tier,
      x:pl.x,z:pl.z,parcelIds:PARCEL_DEFS.filter(d=>d.kind==='sale'&&d.green===i).map(d=>d.id),
      animate,green:i});
  }
  function updatePlots(){
    for(const v of devViews.values()){
      if(!v.scaffold)continue;
      const u=Math.min(1,(clock-v.buildT)/6);
      const base=v.dev.type==='house2'?.82:1;
      v.built.scale.y=base*(.04+.96*u);
      if(Math.random()<.3)burst(v.dev.x+(rand()-.5)*6,.6,v.dev.z+(rand()-.5)*5,'#e8d8b8',3);
      if(u>=1){
        v.g.remove(v.scaffold);v.scaffold=null;v.built.scale.y=base;
        burst(v.dev.x,2.4,v.dev.z,'#ffe2a8',26);
        if(v.dev.green!=null)bindings.plotBuilt&&bindings.plotBuilt(v.dev.green,
          v.dev.type==='siheyuan'?3:Number(v.dev.type.slice(5))||1);
        else bindings.devBuilt&&bindings.devBuilt(v.dev);
      }
    }
  }

  window.__syncLabels&&window.__syncLabels();
  /* ===== 恶徒袭镇：拆房 / 偷窃，玩家阻止 ===== */
  const villains=[];let nextVillain=clock+22;window.__villains=villains;
  function spawnVillain(){
    const targets=breakables.filter(b=>b.zone==='town'&&!b.ruined); // GLB替换后a.visible=false，须按ruined选目标
    if(!targets.length)return;
    const target=targets[Math.floor(Math.random()*targets.length)];
    const mode=Math.random()<.55?'demolish':'steal';
    const actor=person(town,'villain');
    const edge=Math.random()<.5?-88:88;
    let spawnZ=target.z+(Math.random()-.5)*8;
    if(Math.abs(spawnZ+24)<3)spawnZ=-20.5; // 不生在河里
    if(Math.abs(spawnZ-30)<3)spawnZ=33.5;
    actor.position.set(edge,0,spawnZ);
    if(!npcWalkable(edge,spawnZ,'town'))for(const dz of [4,-4,8,-8,12,-12])
      if(npcWalkable(edge,spawnZ+dz,'town')){actor.position.z=spawnZ+dz;break}
    const sack=gem(actor,'#8a7a5a',0,1.55,-.42,.34,.42,.3);sack.visible=false;
    const vpet=creature(town,Math.random()<.5?'tiger':'stone');
    vpet.position.set(edge+(edge<0?1.6:-1.6),0,actor.position.z+1.2);
    if(!npcWalkable(vpet.position.x,vpet.position.z,'town'))vpet.position.set(actor.position.x,0,actor.position.z+1.6);
    const v={actor,vpet,target,mode,phase:'go',hitT:0,id:villains.length,sack};
    villains.push(v);
    mark('town','villain:'+v.id,'阻止恶徒',actor.position.x,actor.position.z,3.1);
    bindings.villainArrive&&bindings.villainArrive(mode,structures[target.id]?.name||'房屋');
  }
  function updateVillains(dt){
    if(realm==='town'&&clock>nextVillain&&villains.length<2){
      const threat=bindings.threat?bindings.threat():50;
      if(Math.random()*100<threat)spawnVillain();
      nextVillain=clock+(140-threat)*.55+Math.random()*25;
    }
    for(let i=villains.length-1;i>=0;i--){
      const v=villains[i],a=v.actor;
      const lm=landmarks.find(m=>m.id==='villain:'+v.id);
      if(lm){lm.x=a.position.x;lm.z=a.position.z}
      let dest=null,speed=3.4,step=1;
      if(v.phase==='go'){
        dest=V(v.target.x+(v.target.w+.9),0,v.target.z+1);
        if(a.position.distanceTo(dest)<.5){v.phase=v.mode;v.hitT=clock}
      }else if(v.phase==='demolish'||v.phase==='steal'){
        a.rotation.y=Math.atan2(v.target.x-a.position.x,v.target.z-a.position.z);
        step=.25;
        a.userData.body.rotation.z=Math.sin(clock*7)*.16;    // 砸房动作
        if(a.userData.limbs?.arms){
          a.userData.limbs.arms[0].rotation.x=-2.2+Math.sin(clock*7)*.9;
          a.userData.limbs.arms[1].rotation.x=-2.2+Math.cos(clock*7)*.9;
        }
        if(clock-v.hitT>1.25){
          v.hitT=clock;
          burst(v.target.x,1.6,v.target.z+1,'#c9b896',8);
          v.target.a.position.x=(Math.random()-.5)*.07;       // 房屋震动
          setTimeout(()=>{v.target.a.position.x=0},140);
          if(v.phase==='demolish'){
            bindings.villainDamage&&bindings.villainDamage(v.target.id,7+Math.random()*6);
            if(v.target.ruined)v.phase='flee'; // GLB 替换后 a.visible 恒 false，原判定恶徒打一下就逃
          }else{
            v.sack.visible=true;v.phase='flee';
            bindings.villainStole&&bindings.villainStole(v.target.id);
          }
        }
      }else if(v.phase==='flee'){
        dest=V(a.position.x<0?-92:92,0,a.position.z);speed=5.2;
        if(Math.abs(a.position.x)>90){
          town.remove(a);town.remove(v.vpet);villains.splice(i,1);
          const li=landmarks.findIndex(m=>m.id==='villain:'+v.id);
          if(li>=0)landmarks.splice(li,1);
          continue;
        }
      }
      if(dest){
        /* 第34轮 恶徒寻路：跨河先去最近桥头（桥 x=0,±30,±60），
           步进过 npcMove 门控——不走河面、不穿楼房。逃跑同理。 */
        let tx=dest.x,tz=dest.z;
        for(const rz of [-24,30]){
          const side=v=>v<rz-1.3?-1:v>rz+1.3?1:0;
          const sa=side(a.position.z),sd=side(tz);
          if(sa&&sd&&sa!==sd){
            const bx=[0,-30,30,-60,60].reduce((b,x)=>Math.abs(x-a.position.x)<Math.abs(b-a.position.x)?x:b,0);
            if(Math.abs(a.position.x-bx)>1.2){tx=bx;tz=rz+(sa<0?-2.6:2.6)}
            else{tx=bx;tz=rz+(sd<0?-2.6:2.6)}
          }else if(!sa&&Math.abs(a.position.x)>1.5&&
              ![0,-30,30,-60,60].some(b=>Math.abs(a.position.x-b)<1.5)){
            tx=a.position.x;tz=rz+(tz<rz?-2.6:2.6); // 已在河带非桥处：先上岸
          }
        }
        npcMove(a,tx,tz,dt,speed,'town',false);
        a.position.y=terraceGroundAt(a.position.x,a.position.z);
      }
      animateActor(a,step,clock);
      // 恶徒灵宠：跟随主人，拆房时扑咬建筑
      const vp=v.vpet;
      if(v.phase==='demolish'||v.phase==='steal'){
        const lunge=Math.max(0,Math.sin(clock*3.2));
        const bx=v.target.x+(v.target.w+.55),bz=v.target.z+.6;
        vp.position.set(bx+1.5-lunge*1.35,Math.sin(lunge*Math.PI)*.5,bz); // 扑咬止于墙外不穿模
        vp.rotation.y=Math.atan2(v.target.x-vp.position.x,v.target.z-vp.position.z);
        animateActor(vp,1,clock);
      }else{
        const fd=Math.hypot(a.position.x+1.7-vp.position.x,a.position.z+1.1-vp.position.z);
        if(fd>.3){npcMove(vp,a.position.x+1.7,a.position.z+1.1,dt,4.6,'town',false);
          vp.position.y=terraceGroundAt(vp.position.x,vp.position.z);
          animateActor(vp,1,clock);
        }else animateActor(vp,0,clock);
      }
    }
  }
  window.__spawnVillain=()=>{spawnVillain();return villains.length};
  function repelVillain(id){
    const v=villains.find(x=>x.id===id);
    if(!v||v.phase==='flee')return false;
    v.phase='flee';v.sack.visible=false;
    burst(v.actor.position.x,1.8,v.actor.position.z,'#ffd76a',18);
    return true;
  }

  /* ===== 房屋修复：按大小随机时长，脚手架 + 工匠 + 房屋升起 ===== */
  const repairs=new Map();
  function updateRepairs(s){
    for(const b of breakables){
      const ruined=s.ruins.includes(b.id);
      if(ruined&&!repairs.has(b.id)){
        const size=b.building?(b.w>2.6?3:b.w>2?2:1):1;
        const dur=size===3?110+Math.random()*90:size===2?55+Math.random()*45:25+Math.random()*25;
        const sc=scaffold(b.a.parent,b.w*2+.6,b.d*2+.6,size===3?5.6:4.4);
        sc.position.set(b.x,0,b.z);
        const worker=person(b.a.parent,'clerk');
        worker.position.set(b.x+b.w+1.1,0,b.z+1);
        worker.rotation.y=Math.atan2(b.x-worker.position.x,b.z-worker.position.z);
        repairs.set(b.id,{t0:clock,dur,sc,worker,b});
        bindings.repairStart&&bindings.repairStart(b.id,Math.round(dur));
      }
      if(!ruined&&repairs.has(b.id)){
        const r=repairs.get(b.id);
        r.sc.parent.remove(r.sc);r.worker.parent.remove(r.worker);
        repairs.delete(b.id);
      }
    }
    for(const [id,r] of repairs){
      const u=Math.min(1,(clock-r.t0)/r.dur);
      animateActor(r.worker,.2,clock);
      if(r.worker.userData.limbs?.arms)
        r.worker.userData.limbs.arms[0].rotation.x=-1.8+Math.sin(clock*8)*.8;
      if(u>.72){ // 最后阶段房屋升起
        r.b.rubble.visible=false;
        const rise=r.b.glb||r.b.a;rise.visible=true;
        if(!r.b.glb)r.b.a.visible=true;
        if(rise.userData.baseScaleY===undefined)rise.userData.baseScaleY=rise.scale.y;
        rise.scale.y=rise.userData.baseScaleY*(.15+.85*((u-.72)/.28));
        if(Math.random()<.25)burst(r.b.x,1.4,r.b.z,'#e8d8b8',3);
      }
      if(u>=1){
        r.b.a.scale.y=1;
        if(r.b.glb&&r.b.glb.userData.baseScaleY!==undefined)r.b.glb.scale.y=r.b.glb.userData.baseScaleY;
        burst(r.b.x,2.6,r.b.z,'#b2ffe0',24);
        bindings.repaired&&bindings.repaired(id);
      }
    }
  }

  /* 第31轮 钓鱼动画：抛竿(cast 弧线入水)->浮漂等待(wait 轻 bob)->
     上钩(bite 浮漂沉+竿震+涟漪+相机微震)->收竿(catch/miss 浮漂跃出)。
     phase 切换时刻由 game.js 与判定窗口同一时间戳触发，严格 align。 */
  let fishFx=null;
  function setFishingFx(phase,spot){
    if(!fishFx){
      const g=group(scene);g.visible=false;
      const rod=new T.Mesh(new T.CylinderGeometry(.025,.045,3.4,7),
        new T.MeshStandardMaterial({color:'#6e4f36',roughness:.8}));
      rod.castShadow=true;g.add(rod);
      const bobber=new T.Mesh(new T.SphereGeometry(.16,12,10),
        new T.MeshStandardMaterial({color:'#e86a5a',emissive:'#a83224',emissiveIntensity:.35,roughness:.4}));
      bobber.castShadow=true;g.add(bobber);
      const bobTop=new T.Mesh(new T.SphereGeometry(.09,10,8),
        new T.MeshStandardMaterial({color:'#fffdf4',roughness:.4}));
      g.add(bobTop);
      const lineGeo=new T.BufferGeometry().setFromPoints([V(0,0,0),V(0,0,0),V(0,0,0)]);
      const line=new T.Line(lineGeo,new T.LineBasicMaterial({color:'#fff8e2',transparent:true,opacity:.9}));
      g.add(line);
      const ripples=[0,1].map(i=>{
        const r=new T.Mesh(new T.TorusGeometry(.4,.035,6,28),
          new T.MeshBasicMaterial({color:'#dff6ff',transparent:true,opacity:.75}));
        r.rotation.x=Math.PI/2;g.add(r);return r});
      fishFx={g,rod,bobber,bobTop,line,ripples,phase:'idle',spot:null,t0:clock};
      animators.push(t=>{
        if(!fishFx||fishFx.phase==='idle'||!fishFx.spot)return;
        const sp=fishFx.spot,hp=hero.position;
        const dirZ=sp.riverZ!==undefined?Math.sign(sp.riverZ-hp.z)||1:(sp.z>hp.z?1:-1);
        const castU=fishFx.phase==='cast'?Math.min(1,(t-fishFx.t0)/.55):1;
        const bite=fishFx.phase==='bite';
        const shake=bite?Math.sin(t*55)*.09:0;
        const base=V(hp.x+.35,hp.y+1.15,hp.z);
        const tip=V(hp.x+.35+shake,hp.y+2.5+shake*.6,hp.z+dirZ*2.3);
        const waterZ=sp.riverZ!==undefined?sp.riverZ:sp.z+dirZ*2.2;
        const bobTarget=V(hp.x+.35,.16,waterZ);
        const bobPos=base.clone().lerp(bobTarget,castU);
        bobPos.y+=Math.sin(castU*Math.PI)*1.5*(1-castU);
        if(fishFx.phase==='wait')bobPos.y=.16+Math.sin(t*2.6)*.045;
        if(bite)bobPos.y=.02+Math.sin(t*30)*.05; // 浮漂沉水+抖动
        if(fishFx.phase==='catch'||fishFx.phase==='miss')
          bobPos.y=.16+Math.sin(Math.min(1,(t-fishFx.t0)/.5)*Math.PI)*1.1;
        fishFx.bobber.position.copy(bobPos);
        fishFx.bobTop.position.copy(bobPos).y+=.13;
        const rodMid=base.clone().add(tip).multiplyScalar(.5);
        fishFx.rod.position.copy(rodMid);
        fishFx.rod.quaternion.setFromUnitVectors(V(0,1,0),
          tip.clone().sub(base).normalize());
        const sag=bite?.12:.3;
        const mid=tip.clone().add(bobPos).multiplyScalar(.5);mid.y-=sag;
        fishFx.line.geometry.setFromPoints([tip,mid,bobPos]);
        fishFx.ripples.forEach((r,i)=>{
          const u=((t*(bite?1.6:.55))+i*.5)%1;
          r.position.set(bobPos.x,.14,bobPos.z);
          const sc=.5+u*(bite?2.6:1.5);r.scale.set(sc,sc,1);
          r.material.opacity=(1-u)*(bite?.9:.5);});
        if(bite)cameraKick=Math.max(cameraKick,.14); // 上钩画面震动
      });
    }
    fishFx.phase=phase;fishFx.t0=clock;
    if(spot)fishFx.spot=spot;
    if(phase==='bite'){fishFx.bobber.position.y=.02;fishFx.bobTop.position.y=.15;
      cameraKick=Math.max(cameraKick,.14)} // 上钩瞬间浮漂即沉（不等下一帧，判定/画面严格 align）
    fishFx.g.visible=phase!=='idle';
    window.__fishFx=()=>({phase:fishFx.phase,visible:fishFx.g.visible,
      bobY:+fishFx.bobber.position.y.toFixed(3)});
  }
  /* ===== 第38轮追加 灵宠攻击特效精美化（城镇 Q）=====
     三宠分型多层造型：月牙=双层弯月+金星核+环绕星屑；冰锥=棱面主锥
     +白芯+五碎冰+冰环；火焰=三层火锥+亮芯+余烬。辉光 sprite 加色
     混合与城镇粉彩画风同色温。几何/材质全共享缓存，弹体走对象池
     回收（上限 8/种，超额 dispose），拖尾粒子短命渐缩——轨迹必消失。 */
  const fxGeoCache={},fxMatCache={},petShotPool={fox:[],dog:[],cat:[]};
  let fxGlowTexture=null;
  function fxGlowTex(){if(fxGlowTexture)return fxGlowTexture;
    const cv=document.createElement('canvas');cv.width=cv.height=128;
    const g=cv.getContext('2d'),gr=g.createRadialGradient(64,64,2,64,64,64);
    gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(.35,'rgba(255,255,255,.42)');
    gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);
    fxGlowTexture=new T.CanvasTexture(cv);return fxGlowTexture}
  function fxGeo(key,make){return fxGeoCache[key]??(fxGeoCache[key]=make())}
  function fxMat(key,make){return fxMatCache[key]??(fxMatCache[key]=make())}
  function buildPetShot(kind){
    const g=new T.Group(),spin=new T.Group();g.add(spin);
    const glowCol=kind==='dog'?'#7fd4f2':kind==='cat'?'#ff9a4c':'#b79aff';
    const glow=new T.Sprite(new T.SpriteMaterial({map:fxGlowTex(),color:glowCol,
      transparent:true,opacity:.75,blending:T.AdditiveBlending,depthWrite:false}));
    glow.scale.set(2.3,2.3,1);g.add(glow);g.userData.glow=glow;g.userData.spin=spin;
    const add=(parent,geo,mat,x=0,y=0,z=0)=>{const m=new T.Mesh(geo,mat);
      m.position.set(x,y,z);m.castShadow=false;m.receiveShadow=false;parent.add(m);return m};
    if(kind==='dog'){ /* 冰锥：棱面主锥+白芯+碎冰+冰环 */
      const ice=fxMat('ice',()=>new T.MeshStandardMaterial({color:'#aee6ff',emissive:'#3d9ec9',
        emissiveIntensity:.9,transparent:true,opacity:.94,roughness:.12,metalness:.1,flatShading:true}));
      const iceCore=fxMat('iceCore',()=>new T.MeshBasicMaterial({color:'#ffffff',
        transparent:true,opacity:.92,blending:T.AdditiveBlending,depthWrite:false}));
      const main=add(spin,fxGeo('iceCone',()=>new T.ConeGeometry(.27,1.3,6)),ice,0,0,.18);
      main.rotation.x=Math.PI/2;
      const core=add(spin,fxGeo('iceCoreCone',()=>new T.ConeGeometry(.14,.95,6)),iceCore,0,0,.3);
      core.rotation.x=Math.PI/2;
      for(let i=0;i<5;i++){const a=i/5*Math.PI*2;
        const sh=add(spin,fxGeo('iceShard',()=>new T.ConeGeometry(.09,.46,5)),ice,
          Math.cos(a)*.34,Math.sin(a)*.34,-.5-(i%2)*.18);
        sh.rotation.x=Math.PI/2;sh.rotation.z=a}
      const halo=add(spin,fxGeo('iceHalo',()=>new T.TorusGeometry(.44,.035,8,32)),iceCore,0,0,-.28);
      g.userData.orbiters=[];
    }else if(kind==='cat'){ /* 火焰：三层火锥+亮芯+余烬 */
      const flame=(key,color,op)=>fxMat(key,()=>new T.MeshBasicMaterial({color,
        transparent:true,opacity:op,blending:T.AdditiveBlending,depthWrite:false}));
      const outer=add(spin,fxGeo('flameOuter',()=>new T.ConeGeometry(.44,1.55,12)),
        flame('flameOuter','#ff7a2e',.5),0,0,-.05);outer.rotation.x=Math.PI/2;
      const mid=add(spin,fxGeo('flameMid',()=>new T.ConeGeometry(.31,1.25,12)),
        flame('flameMid','#ffa04c',.72),0,0,.08);mid.rotation.x=Math.PI/2;
      const inner=add(spin,fxGeo('flameInner',()=>new T.ConeGeometry(.18,.9,10)),
        flame('flameInner','#ffd98a',.9),0,0,.22);inner.rotation.x=Math.PI/2;
      const core=add(spin,fxGeo('flameCore',()=>new T.SphereGeometry(.2,12,10)),
        flame('flameCore','#fff6dc',.96),0,0,.42);core.scale.set(1,1,1.5);
      g.userData.orbiters=[];
      for(let i=0;i<4;i++){const e=add(g,fxGeo('emberGem',()=>new T.OctahedronGeometry(.07)),
        flame('ember','#ffcf7d',.95));g.userData.orbiters.push(e)}
    }else{ /* 月牙刃：双层弯月+金星核+环绕星屑 */
      const moon=fxMat('moon',()=>new T.MeshStandardMaterial({color:'#e8ddff',emissive:'#8a6fe0',
        emissiveIntensity:1.15,roughness:.22,metalness:.15}));
      const moonEdge=fxMat('moonEdge',()=>new T.MeshBasicMaterial({color:'#fff8e6',
        transparent:true,opacity:.95,blending:T.AdditiveBlending,depthWrite:false}));
      add(spin,fxGeo('moonOuter',()=>new T.TorusGeometry(.52,.17,10,28,Math.PI*1.35)),moon);
      const inner=add(spin,fxGeo('moonInner',()=>new T.TorusGeometry(.4,.08,8,24,Math.PI*1.35)),
        moonEdge,.1,0,.05);
      const star=add(spin,fxGeo('moonStar',()=>new T.OctahedronGeometry(.16)),
        fxMat('moonStar',()=>new T.MeshStandardMaterial({color:'#ffd98a',emissive:'#c98a2e',
          emissiveIntensity:1.1,roughness:.3})),.42,0,.06);
      star.scale.set(1,1.6,.6);
      g.userData.orbiters=[];
      for(let i=0;i<3;i++){const s=add(g,fxGeo('moonSpark',()=>new T.OctahedronGeometry(.075)),
        moonEdge);g.userData.orbiters.push(s)}
    }
    return g;
  }
  function obtainPetShot(kind){
    const g=petShotPool[kind].pop()||buildPetShot(kind);
    g.visible=true;g.scale.setScalar(1);scene.add(g);return g;
  }
  function releasePetShot(ps){scene.remove(ps.o);ps.o.visible=false;
    const pool=petShotPool[ps.kind];
    if(pool.length<8)pool.push(ps.o);
    else ps.o.traverse(o=>{if(o.isSprite)o.material.dispose()}); // 共享几何/材质不 dispose
  }
  window.__fxAudit=()=>({petShots:petShots.length,particles:particles.length,
    hearts:hearts.length,pool:Object.fromEntries(Object.entries(petShotPool).map(([k,v])=>[k,v.length]))});
  return {
    zone:moveRealm, zoneName(){return realm}, nearby, peers, startVista, startLakeRest, startIntroTour, startIntroWalk, endIntroWalk, startTrailer, endTrailer, trailerAssetsReady, get trailerActive(){return !!trailer}, playFrisbee, endVista, get vistaActive(){return !!vista}, get introWalkActive(){return !!introWalk}, appearance(gender){appearance(hero,gender)}, appearanceKey(key){hero.userData.setPalette(key)},
    playerLabel(name){hero.userData.name=name},
    door(id){
      const target=homes.get(id);if(!target)return;
      interiorReturn={id,position:hero.position.clone(),angle:playerAngle};moveRealm(id);
      if(id==='playerInside'){hero.position.set(0,0,14.2);fox.position.set(1.3,0,14.7);playerAngle=Math.PI;hero.rotation.y=Math.PI;
        camera.position.copy(hero.position).add(V(4.6,11.5,13.5))} // 第41轮 玄关进门，整图在前
      else{hero.position.set(0,0,4.5);fox.position.set(1,0,4);camera.position.copy(hero.position).add(V(7.6,10.8,12.6))}
      hero.visible=true;fox.visible=following;
    },
    toBackyard(){moveRealm('home');hero.position.set(0,0,10.4);hero.visible=true;fox.position.set(1.3,0,11);fox.visible=following;playerAngle=Math.PI;hero.rotation.y=Math.PI;camera.position.copy(hero.position).add(V(4.6,11.5,13.5))},
    toHomeInside(){moveRealm('playerInside');hero.position.set(21,0,-14.1);hero.visible=true;fox.position.set(19.8,0,-13.6);fox.visible=following;playerAngle=0;hero.rotation.y=0;camera.position.copy(hero.position).add(V(4.6,11.5,13.5))},
    exitInterior(){if(!interiorReturn){moveRealm('town');hero.position.set(15,0,42.8);hero.visible=true;fox.position.set(16,0,43);fox.visible=following;camera.position.copy(hero.position).add(V(4.6,11.5,13.5));return}const saved=interiorReturn;interiorReturn=null;moveRealm('town');hero.position.copy(saved.position);hero.visible=true;hero.rotation.y=saved.angle;fox.position.copy(saved.position).add(V(1,0,1));fox.visible=following;camera.position.copy(hero.position).add(V(4.6,11.5,13.5))},
    dialog(id){if(bindings.npcLine){const line=bindings.npcLine(id);if(line)return line}const actor=npcs.find(v=>v.userData.name===id);if(!actor)return '街坊向你点头致意。';const choices=actor.userData.dialog||[];const line=choices[actor.userData.line=(actor.userData.line||0)+1]||choices[0]||'欢迎进来坐坐。';return line},
    get interior(){return realm!=='town'&&realm!=='home'&&realm!=='arena'},
    
    patrol(active,arrived){if(active&&!tracking){trail=[];officerZone=realm;officer.position.copy(hero.position).add(V(0,0,2.8))}tracking=active;officer.visible=active&&arrived&&realm!=='arena';return officer.visible&&officer.position.distanceTo(hero.position)<1.55},
    ward(visible){art.ward.visible=visible},
    visitor(on){if(on&&!visitor.visible){visitor.userData.setPalette(pick(['npcHanfu','npcLotus','heroM','npcSage','npcHanfu2']));visitor.userData.idleClip=pick(['idle','idle2','idle3','idle4']);visitStart=clock;visitPhase='enter';visitDwell=10+Math.random()*16;visitor.visible=true}if(!on){visitor.visible=false;bubble.visible=false}}, lock(v){if(v&&vista)cancelVista();busy=v;targetPosition=null;keys.clear();held.clear()},
    buildGrid,syncFarm,visitor(){const v=person(town,pick(['npcHanfu','npcLotus','npcSage','npcHanfu2','heroM']));v.position.set(hero.position.x+3,0,hero.position.z+2);v.rotation.y=Math.atan2(hero.position.x-v.position.x,hero.position.z-v.position.z);curseBubble(v,'花开得真美，送你一顿饭！');setTimeout(()=>town.remove(v),9000)},summon(on){following=on;fox.visible=realm==='arena'||on;syncCompanionVisibility();burst(fox.position.x,1,fox.position.z,'#9decd4')},
    sync(s){pond.visible=s.lake;kite.visible=s.toy;for(const b of breakables){const ruined=s.ruins.includes(b.id);b.ruined=ruined;b.a.visible=!b.a.userData.replaced&&!ruined;if(b.glb){b.glb.visible=!ruined&&!b.glb.userData.lodFar;if(b.glb.userData.ao)b.glb.userData.ao.visible=b.glb.visible;skirtShow(b.glb.userData.skirtIdx,b.glb.visible)}b.rubble.visible=ruined;b.scars.visible=!!s.damage[b.id];b.scars.scale.x=1+2*(s.damage[b.id]||0)/structures[b.id].hp}art.ward.visible=s.wardUntil>Date.now();
      if(petColor!==s.breed){petColor=s.breed;fox.userData.setKind(breeds[s.breed].kind);burst(fox.position.x,1.1,fox.position.z,'#ffe2a8',14)}
      syncCompanionVisibility()},
    arena(type){if(type!==arenaSpecies){if(rival)actors.remove(rival);arenaSpecies=type;rival=creature(actors,type)}
      moveRealm('arena');fox.position.set(-2.1,.12,.6);fox.rotation.y=1.25;fox.scale.setScalar(1.3);rival.position.set(2.1,.12,-.6);rival.scale.setScalar(1.4);rival.rotation.y=-1.25;burst(2,1,0,'#edd2a1')},
    defeatWild(id){const w=wildActors.find(v=>v.id===id);if(w){w.coolUntil=clock+180;w.a.visible=false;if(w.pet)w.pet.visible=false}return !!w}, wildState(){return wildActors.map(w=>({id:w.id,cool:!!(w.coolUntil&&clock<w.coolUntil),visible:w.a.visible}))},
    resume(at,zone='town'){fox.scale.setScalar(1);moveRealm(zone);hero.position.copy(at);fox.position.copy(at).add(V(1,0,1));camera.position.copy(at).add(V(4.6,11.5,13.5))},
    position(){return hero.position.clone()}, warpArrival(){hero.position.set(15,0,42.8);fox.position.set(16,0,43)}, warpWild(){hero.position.set(-33,0,0);fox.position.set(-32,0,.8);camera.position.copy(hero.position).add(V(4.6,11.5,13.5))}, warpGate(){hero.position.set(86,0,3);fox.position.set(85,0,3.8)},
    cast(enemy,guard){return hit(enemy?rival:fox,enemy?fox:rival,guard?'#ffe4a2':enemy?'#f3a382':['#b1efa5','#ffac71','#b2eafb'][petColor], guard?'guard':'battle')},
    clearForRebuild(){if(breakables.some(b=>b.zone===realm&&b.ruined && Math.abs(hero.position.x-b.x)<b.w+.4 && Math.abs(hero.position.z-b.z)<b.d+.4)){hero.position.set(0,0,2);fox.position.set(1,0,2)}},
    feed(){feedState={t0:clock};burst(fox.position.x,1.2,fox.position.z,'#ffd166',16)},
    fishingFx(phase,spot){setFishingFx(phase,spot)},
    panic(x,z){return panicAt(x,z)},
    officerSay(text){curseBubble(officer,text);
      window.__officerLines=(window.__officerLines||[]);window.__officerLines.push(text);return text},
    cook(){return startKitchenAnim('cook')},
    kitchen(kind){return startKitchenAnim(kind)},
    pat(mode,actor){
      patState={t0:clock,mode:mode||'hop',actor:actor||fox};
      const hc=document.createElement('canvas');hc.width=hc.height=64;
      const hg=hc.getContext('2d');hg.fillStyle='#f26a8a';
      hg.beginPath();hg.moveTo(32,56);hg.bezierCurveTo(2,32,8,6,24,10);
      hg.bezierCurveTo(30,12,32,18,32,22);hg.bezierCurveTo(32,18,34,12,40,10);
      hg.bezierCurveTo(56,6,62,32,32,56);hg.fill();
      const htex=new T.CanvasTexture(hc);
      for(let i=0;i<9;i++){
        const heart=new T.Mesh(new T.PlaneGeometry(.42,.42),
          new T.MeshBasicMaterial({map:htex,transparent:true,depthWrite:false,side:T.DoubleSide}));
        heart.position.set(fox.position.x+(rand()-.5)*1.6,1.5+rand()*.7,fox.position.z+(rand()-.5)*1.2);
        scene.add(heart);
        hearts.push({o:heart,life:1.4+rand()*.7,v:.9+rand()*.7,ph:rand()*6});
      }
      burst(fox.position.x,1.8,fox.position.z,'#ffb8cc',10);
    },
    setPlot, setMansionOwned, setParcelState, setDevelopment, syncDevelopments,
    parcelDefs:PARCEL_DEFS, repelVillain, updateRepairs,
    petAttack(){
      attackState={t0:clock};
      /* 城镇 Q 进攻特效按宠物属性区分：狐=月牙刃 / 狗=冰锥 / 猫=火焰
         （与战斗同口径）；弹体对象池复用、拖尾短命渐缩，轨迹必消失。 */
      const kind=(typeof breeds!=='undefined'&&breeds[petColor||0])?breeds[petColor||0].kind:'fox';
      const dirx=Math.sin(petAngle),dirz=Math.cos(petAngle);
      const sx=fox.position.x+dirx*.85,sz=fox.position.z+dirz*.85;
      const mesh=obtainPetShot(kind);
      mesh.position.set(sx,1.12,sz);mesh.rotation.set(0,petAngle,0);
      burst(sx,1.12,sz,kind==='dog'?'#aee6ff':kind==='cat'?'#ff9a4c':'#d9c8ff',10,
        {life:.32,scale:.1,spread:.7,vy:.8,grav:3});
      petShots.push({o:mesh,kind,dx:dirx,dz:dirz,life:.62,born:performance.now(),trailT:0,ph:rand()*6.28});
      lastPetFx={kind,element:kind==='dog'?'ice':kind==='cat'?'flame':'moon',at:clock};
    },
    punch:shatter, portal(){burst(hero.position.x,1,hero.position.z,'#b2ffe0',35)}
  }
}
