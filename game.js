'use strict';
const $=id=>document.getElementById(id);
/* 三宠全部解锁（第31轮）：洞天内弹窗选择带哪只出门，存档持久（s.breed）。
   攻击属性：狐=月牙刃 / 狗=冰锥 / 猫=火焰，战斗弹道/AOE 与城镇 Q 特效同口径区分。 */
const breeds=[
  {name:'青丘西西',kind:'fox',element:'月',skill:'月牙刃',icon:'🌙',desc:'大尾巴的橙毛灵狐，额有灵纹 · 放银紫月牙刃',colors:['#f09644','#fff3e0','#e8873c']},
  {name:'云团听听',kind:'dog',element:'冰',skill:'冰锥',icon:'❄️',desc:'萨摩耶式的蓬松白犬，爱笑爱扑人 · 喷青蓝冰锥',colors:['#ffffff','#f2ede6','#e8e2da']},
  {name:'奶糖布布',kind:'cat',element:'火',skill:'火焰',icon:'🔥',desc:'奶油条纹猫，脖子上挂着小铃铛 · 喷橙红火焰',colors:['#f2e3c8','#fff8ec','#c9a878']}
];
const tiers=['普通','青铜','黄金','白金','钻石','神兽'];
const foes=[{name:'山野草精',lv:1},{name:'雾谷石灵',lv:5},{name:'云岭山君',lv:9}];
const goods={
 food:{name:'云露灵果',price:12,desc:'购买并喂食 · 基础经验 +18'},
 stone:{name:'温玉灵石',price:28,desc:'炼化灵气 · 基础经验 +48'},
 toy:{name:'听风纸鸢',price:45,desc:'布置洞天 · 成长倍率 +0.5'},
 lake:{name:'灵气湖泊',price:85,desc:'布置洞天 · 成长倍率 +1.0'}
};
const KEY='shanhai-demo-v1', blank=()=>({money:35,role:'巡捕',breed:1, /* 第47轮 新档默认云团听听随行 */lv:1,xp:0,toy:false,lake:false,last:Date.now(),home:true,gender:'女',appearance:'heroF2',logs:['灵宠与你结契，一同抵达云津镇。']});
let s=blank(),canSave=true,hadSave=false;
try{const saved=typeof Room==="undefined" && JSON.parse(localStorage.getItem(KEY));if(saved && breeds[saved.breed] && Number.isInteger(saved.lv) && saved.lv>0 && Array.isArray(saved.logs)){s={...s,...saved};hadSave=true}}catch{}
let fight=null,timer,locked=false,away,world,fightZone='town',heroName='',insideName='';
s.ruins=Array.isArray(s.ruins)?s.ruins:[];s.called=s.called!==false;

/* 破坏系统（第31轮）：size=建筑体量档，耐久随体量放大、每击伤害随体量衰减、
   单击破坏时长随体量拉长——房子越大拆得越久。货箱 size1 约 3 击，
   大客栈 size5 约 20+ 击。巡捕联动（reportDamage）不变。 */
const structures={
  crate:{name:'货箱',size:1,hp:32,loot:18},crate2:{name:'货箱',size:1.2,hp:42,loot:24},
  warehouse:{name:'旧仓楼',size:3.4,hp:160,loot:80},workshop:{name:'织锦坊',size:3,hp:150,loot:105},inn:{name:'云来客栈',size:5,hp:240,loot:145},
  manor:{name:'归心居',size:4.2,hp:210,loot:90},tea:{name:'听雨茶堂',size:2.6,hp:125,loot:62},
  east:{name:'临溪小筑',size:2,hp:100,loot:49},south:{name:'南街民居',size:1.8,hp:90,loot:40},retreat:{name:'静修庐',size:1.6,hp:80,loot:30}
};
const demolishHit=spec=>Math.max(3,Math.round((9+5*s.lv)/Math.sqrt(spec.size||1)));
const demolishMs=spec=>Math.round(420+(spec.size||1)*260); // 单击破坏时长 ms
/* ===== 第31轮 右侧指数系统：城镇安全 / 通货膨胀 / 宠物喜欢度(30级) =====
   破坏抢钱(玩家/强盗)→通胀升、安全降、喜欢度降；阻止强盗/野外剿匪→
   安全升、威胁(来犯频率)降、喜欢度升。喜欢度复活梯队见 revivePlan。
   存档持久：s.safety/s.inflation/s.loveXp/s.reviveDay/s.reviveUsed。 */
s.safety??=70;s.inflation??=Math.min(90,8+Math.round((s.pricePenalty||0)*220));
s.loveXp??=0;s.reviveDay??='';s.reviveUsed??=0;
const clampIdx=v=>Math.max(0,Math.min(100,Math.round(v)));
const loveLevel=()=>Math.min(30,1+Math.floor(Math.sqrt(Math.max(0,s.loveXp)/15)));
const loveNeed=lv=>lv>=30?Infinity:(lv*lv)*15; // 升到 lv+1 需累计 xp
function addLove(xp){const before=loveLevel();s.loveXp=Math.max(0,s.loveXp+xp);
  const after=loveLevel();if(after>before)log('镇民更喜欢你的灵宠了！喜欢度升至 '+after+' 级。');return after}
function bumpIndices(d){if(d.safety)s.safety=clampIdx(s.safety+d.safety);
  if(d.inflation){s.inflation=clampIdx(s.inflation+d.inflation);
    s.pricePenalty=Math.max(0,(s.inflation-8)/220)} // 与物价联动
  if(d.love)addLove(d.love)}
/* 复活梯队（每日次数，NPC 喂饭复活）：5级1次50% / 10级1次满血 /
   15级2次(满,50) / 20级2次满血 / 25级3次(满,满,50) / 30级3次满血 */
function revivePlan(lv){lv=lv??loveLevel();
  if(lv>=30)return[1,1,1];if(lv>=25)return[1,1,.5];if(lv>=20)return[1,1];
  if(lv>=15)return[1,.5];if(lv>=10)return[1];if(lv>=5)return[.5];return[]}
function tryNpcRevive(){
  const today=new Date().toDateString();
  if(s.reviveDay!==today){s.reviveDay=today;s.reviveUsed=0}
  const plan=revivePlan();
  if(s.reviveUsed>=plan.length)return null;
  const pct=plan[s.reviveUsed++];setCurPetHp(Math.round(maxHp()*pct)); /* 第38轮 复活只回出战宠 */
  return{pct,left:plan.length-s.reviveUsed,level:loveLevel()};
}
function indicesPanel(){
  const lv=loveLevel(),cur=(lv-1)*(lv-1)*15,next=loveNeed(lv);
  const lovePct=lv>=30?100:Math.round((s.loveXp-cur)/(next-cur)*100);
  const bar=(label,val,icon)=>'<div class="idxRow"><span>'+icon+' '+label+' <b>'+val+'</b></span>'
    +'<div class="growBar"><i style="width:'+val+'%"></i></div></div>';
  return '<h3>城镇指数</h3>'+bar('安全指数',s.safety,'🛡️')+bar('通货膨胀',s.inflation,'📈')
    +'<div class="idxRow"><span>💗 宠物喜欢度 <b>'+lv+' / 30 级</b>'
    +(lv>=30?'（满级）':' · 距下一级 '+(next-s.loveXp)+' 点')+'</span>'
    +'<div class="growBar"><i style="width:'+lovePct+'%"></i></div></div>'
    +'<p class="note">喜欢度复活：'+(revivePlan().length
      ?'每日 '+revivePlan().length+' 次（'+revivePlan().map(p=>Math.round(p*100)+'%').join(' / ')+' HP），战斗失败时镇民喂饭复活'
      :'5 级解锁（战斗失败镇民喂饭复活 50% HP）')+'。详见系统菜单。</p>';
}
const wards=[{name:'纸符',price:15,seconds:18},{name:'玉符',price:42,seconds:48},{name:'金篆符',price:85,seconds:100}];
s.damage??={};s.wardUntil??=0;s.hunt??=null;
s.plots=Array.isArray(s.plots)&&s.plots.length===4?s.plots:[0,1,2,3].map(()=>({owned:false,tier:0}));
const PLOT_PRICES=[300,450,600,750];
const HOUSE_TIERS=[null,{name:'民房',price:800,desc:'青瓦小院，温馨宜居'},{name:'小别墅',price:2500,desc:'两层洋楼，阳台花园小池'},{name:'四合院',price:6000,desc:'四翼围合，门楼院墙花木'}];
s.appearance=s.appearance||(s.gender==='女'?'heroF2':'heroM');
if(!s.heroF2Migrated){s.heroF2Migrated=1;
s.petsUnlocked=[0,1,2]; /* 三宠使用权全解锁 */
  if(!s.lookChosen&&s.gender!=='男'&&(s.appearance==='heroF'||!s.appearance)){s.gender='女';s.appearance='heroF2'}}
s.reputation??=0;s.kills??=0;s.threat??=55;s.trust??=0;s.fish??=0;s.demolished??=0;s.pricePenalty??=0;
s.herbs=s.herbs&&typeof s.herbs==='object'?s.herbs:{};
const maxHp=()=>24+4*s.lv;
/* ===== 第38轮 三宠血量独立（不共享）=====
   s.petHps=[青丘西西,云团听听,奶糖布布] 按 breed 下标各存一份；
   旧存档只有共享 s.petHp 时三宠同值迁移（不惩罚、状态不丢），
   之后各宠独立扣/回。s.petHp 保留为当前宠镜像（旧代码/旧测试
   直接写 s.petHp 时 curPetHp 采纳为当前宠血量）。等级/经验仍共享（maxHp 由共享等级决定，三宠上限相同）。
   休息同理 s.restingPets 按宠，s.resting 为当前宠镜像。 */
function clampPetHp(v){v=typeof v==='number'&&isFinite(v)?v:maxHp();
  return Math.max(1,Math.min(maxHp(),v))}
if(!Array.isArray(s.petHps)||s.petHps.length!==3)
  s.petHps=[0,1,2].map(()=>clampPetHp(s.petHp)); // 旧存档迁移：共享血量三宠同值
s.petHps=s.petHps.map(clampPetHp);
/* 第40轮 召唤 bug 修复：旧版共享血量存档迁移时三宠同值——若败宠血量剩 1，
   三只全被迁成 1/28，别的健康宠也全被 <三成门控挡住无法召唤。
   一次性修复：三宠血量完全相同且低于三成（共享遗留特征）时，
   非当前宠恢复满血（失败只影响出战宠），当前败宠保留伤势休养。 */
if(!s.petHpRepair40){s.petHpRepair40=true;
  if(s.petHps[0]===s.petHps[1]&&s.petHps[1]===s.petHps[2]&&s.petHps[0]<maxHp()*.3)
    s.petHps=s.petHps.map((v,i)=>i===s.breed?v:maxHp());
  if(Array.isArray(s.restingPets)&&s.restingPets.every(Boolean))
    s.restingPets=s.restingPets.map((v,i)=>i===s.breed)}
if(!Array.isArray(s.restingPets)||s.restingPets.length!==3)
  s.restingPets=[0,1,2].map(i=>i===s.breed&&!!s.resting); // 旧 resting 归当前宠
s.restingPets=s.restingPets.map(Boolean);
/* 第38轮追加 信任度按宠：s.trusts=[西西,听听,布布]，旧共享 s.trust
   三宠同值迁移；喂食/吃饭/飞盘等只涨当前宠，攻击加成按当前宠算，
   s.trust 为当前宠镜像（外部直写采纳）。等级/经验仍共享。 */
if(!Array.isArray(s.trusts)||s.trusts.length!==3)
  s.trusts=[0,1,2].map(()=>Math.max(0,s.trust||0));
s.trusts=s.trusts.map(v=>Math.max(0,typeof v==='number'&&isFinite(v)?v:0));
const TRUST_TIERS=[[0,'初识'],[5,'亲近'],[10,'信赖'],[20,'默契'],[35,'心意相通'],[50,'灵契圆满']];
function trustOf(i){return s.trusts[i]}
/* 镜像采纳只认「自上次同步后被改写」的标量，避免数组直写被旧镜像覆盖 */
let lastHpMirror,lastTrustMirror,lastRestingMirror;
function curTrust(){if(typeof s.trust==='number'&&s.trust!==lastTrustMirror
    &&s.trust!==s.trusts[s.breed])s.trusts[s.breed]=Math.max(0,s.trust);
  s.trust=lastTrustMirror=s.trusts[s.breed];return s.trust}
function addTrust(n,i=s.breed){curTrust();s.trusts[i]=Math.max(0,s.trusts[i]+n);
  s.trust=lastTrustMirror=s.trusts[s.breed];return s.trusts[i]}
function trustInfo(i=s.breed){const v=trustOf(i);let cur=TRUST_TIERS[0],next=null;
  for(const tier of TRUST_TIERS){if(v>=tier[0])cur=tier;else{next=tier;break}}
  const pct=next?Math.round((v-cur[0])/(next[0]-cur[0])*100):100;
  return{value:v,tier:cur[1],next:next?next[1]:null,nextAt:next?next[0]:null,pct,
    atkBonus:Math.min(50,v)}}
function syncPetMirror(){s.petHp=lastHpMirror=s.petHps[s.breed];
  s.resting=lastRestingMirror=!!s.restingPets[s.breed];
  s.trust=lastTrustMirror=s.trusts[s.breed]}
function petHpOf(i){return clampPetHp(s.petHps[i])}
function curPetHp(){ // 镜像被外部改写（旧存档/测试直写）时采纳为当前宠
  if(typeof s.petHp==='number'&&s.petHp!==lastHpMirror&&s.petHp!==s.petHps[s.breed])
    s.petHps[s.breed]=clampPetHp(s.petHp);
  s.petHp=lastHpMirror=s.petHps[s.breed];return s.petHp}
function setPetHp(i,v){s.petHps[i]=clampPetHp(v);syncPetMirror();return s.petHps[i]}
function setCurPetHp(v){return setPetHp(s.breed,v)}
function healCurPet(n){return setCurPetHp(curPetHp()+n)}
function petRestingOf(i){return !!s.restingPets[i]}
function setPetResting(i,v){s.restingPets[i]=!!v;syncPetMirror()}
function syncRestingMirror(){ // 外部直写 s.resting 时采纳为当前宠
  if(!!s.resting!==lastRestingMirror&&!!s.resting!==!!s.restingPets[s.breed])
    s.restingPets[s.breed]=!!s.resting;
  s.resting=lastRestingMirror=!!s.restingPets[s.breed]}
syncPetMirror();
const RATINGS=[[0,'初来乍到',0],[20,'小有侠名',.03],[60,'云津义士',.06],[120,'一方豪侠',.1],[220,'名动山海',.15]];
const rating=()=>{let r=RATINGS[0];for(const x of RATINGS)if(s.reputation>=x[0])r=x;return r};
const priceMult=()=>(1-rating()[2])*(1+s.pricePenalty);
const price=p=>Math.max(1,Math.round(p*priceMult()));
const HERBS=[{id:'herb1',name:'止血草',price:10,heal:15},{id:'herb2',name:'回春丹',price:28,heal:40},{id:'herb3',name:'九转灵芝',price:70,heal:999}];
let nearParcelId=null,fishState=null;
let nextVisitor=Date.now()+25000,visitUntil=0;
function reportDamage(amount){
  const now=Date.now();
  const h=s.hunt??{severity:0,arrival:now+15000,end:now+35000,engaged:false};
  h.severity+=amount;
  h.arrival=Math.max(now,Math.min(h.arrival,now+Math.max(2200,15000-h.severity*85))-amount*35);
  h.end=Math.max(h.end,now+Math.min(90000,22000+h.severity*235));s.hunt=h;
}
const sec=ms=>Math.max(0,Math.ceil(ms/1000));
function surveillance(){
  const now=Date.now(), h=s.hunt, shield=s.wardUntil>now, panel=$('pursuit');
  world.ward(shield);
  if(!s.home||fight||shield||h){if(visitUntil){visitUntil=0;world.visitor(false)}nextVisitor=now+20000}
  else if(now>=nextVisitor&&!visitUntil){visitUntil=now+60000;log('一位云游修士循阵来访，在洞天驻足闲谈。');world.visitor(true);save();render()}
  world.updateRepairs(s);
  const barred=s.home&&shield;
  const contact=world.patrol(!!h&&!fight,!!h&&now>=h.arrival&&!barred);
  if(h&&now>=h.arrival&&!h.shouted&&!barred){h.shouted=true;
    const lines=['贼人别跑！','站住！巡捕在此！','拆房的贼人，哪里走！','报官的人来了，还不束手就擒！','云津镇巡捕，拿下拆房贼！'];
    if(world.officerSay)world.officerSay(lines[Math.floor(Math.random()*lines.length)]);
    log('巡捕赶到现场追缉！');}
  panel.hidden=!h&&!(s.home&&shield);
  if(h){panel.textContent=(h.engaged?'巡捕截查':now<h.arrival?'镇警将至 · '+sec(h.arrival-now)+' 秒':barred?'护符阻拦巡捕':'巡捕追缉中')+'　|　破坏 '+h.severity+' · 追缉剩余 '+sec(h.end-now)+' 秒'+(barred?' · 护符 '+sec(s.wardUntil-now)+' 秒':'')}
  else if(shield)panel.textContent='洞天受护 · '+sec(s.wardUntil-now)+' 秒';
  if(!h||fight||locked)return;
  if(h.engaged){beginArrest();return}
  if(now>=h.end){s.hunt=null;world.patrol(false,false);log('搜捕结束，云津镇恢复平静。');save();render();return}
  if(contact){h.engaged=true;if(world.officerSay)world.officerSay('抓到你了！跟我回衙门！');save();beginArrest()}
}
function beginArrest(){
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  startFight('arrest');
}
function settleArrest(won){
  const fine=won?0:Math.min(s.money,10+Math.floor(s.hunt.severity*.45));
  s.money-=fine;s.hunt=null;if(won)gain(12);
  finish(won?'击败巡捕的镇灵獒，本次追缉解除。经验 +12。':'被巡捕抓获，罚没 '+fine+' 灵钱，本案结清。');
}
const need=()=>30+15*(s.lv-1), mult=()=>1+(s.toy?.5:0)+(s.lake?1:0);
const tier=()=>tiers[Math.min(5,Math.floor((s.lv-1)/3))];
function save(){curPetHp();curTrust();syncRestingMirror();syncPetMirror();if(typeof Room!=="undefined"){Room.record();return}try{localStorage.setItem(KEY,JSON.stringify(s))}catch{canSave=false}if(!canSave)$('saveInfo').textContent='浏览器存储不可用，本次进度仅在当前页面保留'}
function log(line){s.logs.unshift(line);s.logs=s.logs.slice(0,5)}
function gain(points){s.xp+=points;const before=s.lv;while(s.xp>=need()){s.xp-=need();s.lv++}if(before!==s.lv)log('灵光流转，突破至 Lv.'+s.lv+' · '+tier()+'！')}
function rest(){const now=Date.now(),ticks=Math.min(120,Math.max(0,Math.floor((now-s.last)/10000)));if(!s.home||!ticks)return false;s.last=now-(now-s.last)%10000;gain(ticks*Math.floor(2*mult()));save();return true}
function say(msg,ms){$('bubble').textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$('bubble').textContent='',ms||2600)}
/* ===== 第37轮B NPC 温情对话：先气泡说话，再弹购买/换装/灶台菜单 =====
   规则：听听专属句（ting 池）仅当前灵宠是云团听听(kind=dog)时才说；
   换布布/西西时只说 care 池（可用 {pet} 指当前灵宠，绝不提听听）。
   各店/各户台词按 insideName 分布，轮换不重复连说同一句。 */
const NPC_CARE={
 '植物店':{who:'沈老板',ting:['哎呀，听听来啦！尾巴摇得这么欢，今天也要好好吃饭哦。','听听来啦，江边的鱼最鲜，记得钓两条给它补补。','哎呀听听，慢点跑，店里新到了稻种，种下去日子就有盼头。'],
   care:['在忙也要好好吃饭哦，记得去江边钓鱼，钓条鲜的回来炖汤。','新到的稻种，种下去，日子就有了盼头。','种田养鱼都是慢功夫，人也一样，慢慢来，别累着。','花开的时候带{pet}来店门口坐坐，我给你留把椅子。']},
 '百草药房':{who:'李大夫',ting:['哎呀，听听来啦，精神真好，看来最近吃得香睡得好。','听听来啦，毛都发亮，你把它照顾得真好。'],
   care:['是药三分毒，还是要好好照顾自己，好好吃饭哦。','身子是自己的，累了就歇，别硬撑，药再好不如一顿热饭。','夜里凉，记得加件衣裳，{pet}也别在风口睡。','胃口不好就来坐坐，我给你配点山楂陈皮，开开胃。']},
 '鱼苗店':{who:'鱼苗店掌柜',ting:['哎呀，听听来啦，今天的鱼苗条条精神，它看了准高兴。','听听来啦，钓上来的鱼先给它尝一口，它能高兴一整天。'],
   care:['塘里养满五小时就能收鱼，慢慢养，不着急。','你也别光顾着喂{pet}，自己也要吃条热乎的鱼。','河边风大，钓鱼记得带件外套，坐久了起来走走。']},
 '云来客栈':{who:'云来客栈掌柜',ting:['哎呀，听听来啦，楼上上房热水都备好了，它也能歇歇脚。','听听来啦，出门在外，它陪着你，我看着都安心。'],
   care:['出门在外，饭要吃热的，觉要睡够的，别亏待自己。','赶路累了吧，先坐下喝碗热汤，房钱的事不急。','夜里关好朝街的木门，{pet}睡个好觉，明天才有精神。']},
 '听雨茶堂':{who:'茶博士',ting:['哎呀，听听来啦，给它也闻闻新到的云雾茶香。','听听来啦，趴在窗边晒太阳的样子，最治愈了。'],
   care:['忙里偷闲喝盏茶，日子才有滋味，别总绷着。','这盏茶配块茶点，慢慢吃，{pet}在旁边陪着，多好。','下雨天就别赶路了，在茶堂坐到雨停再走。']},
 '旧仓楼':{who:'仓管',ting:['哎呀，听听来啦，仓里的灵草都晒好了，它闻着都打喷嚏。','听听来啦，慢点跑，阁楼上是陈年灵草，可别碰翻了。'],
   care:['仓里潮气重，灵草得勤翻晒，人也一样，多晒晒太阳。','搬货别逞强，腰闪了可没人替你疼，先吃饭再干活。','卖了鱼换了钱，也给自己留一份，买点好吃的。']},
 '织锦坊':{who:'织娘',ting:['哎呀，听听来啦，这匹云锦它最爱在上面打滚了。','听听来啦，给它围条小围巾吧，冬天就不冷啦。'],
   care:['新织的樱花纹缎子刚下机，你摸摸，软和得很。','织布费眼睛，你也一样，看久了就望望远处歇歇。','给{pet}做件小衣裳吧，天冷了它也怕冻。']},
 '云裳裁缝店':{who:'沈掌柜',ting:['哎呀，听听来啦，来了客官，先给听听量量，再给你换新衣裳。','听听来啦，这身料子配它正好，你也试试新造型。'],
   care:['来了客官，来换一套新衣裳吧，穿得精神，心情也亮堂。','天冷了记得添衣，别光顾着给{pet}打扮，忘了自己。','衣裳合身最重要，日子也是，舒舒服服就好。']},
 '沈府四合院':{who:'沈老爷',ting:['哎呀，听听来啦，快进来歇歇脚，院里石榴正甜。','最近打算进一批海鲜，有空带着听听来吃饭，家里就爱热闹。','听听来啦，院里狗儿守着门呢，它们俩准能玩到一块。'],
   care:['最近打算进一批海鲜，有空带着{pet}来吃饭，家里就爱热闹。','我是这沈府的主人，姓沈，街坊都叫我沈老爷，进来喝杯茶。','正房在北、厢房在东西，影壁后头是门房，随便逛逛。','年轻人别总忙，饭要按时吃，觉要按时睡，身体是本钱。']},
 '苏府四合院':{who:'苏老爷',ting:['哎呀，听听来啦，院里水缸莲叶正盛，它最爱看锦鲤了。','听听来啦，进来吃块糕，苏府的糕点镇上都有名。'],
   care:['我是苏府的主人，姓苏，客官请进，内院石榴正开花。','有空带{pet}来院里坐坐，喝茶聊天，日子就慢下来了。','家里新腌了咸菜，配粥最香，走时给你带一小坛。']},
 '归朴堂':{who:'归朴堂主人',ting:['哎呀，听听来啦，寒舍简陋，它倒是不嫌弃，趴下就不走了。','听听来啦，灶上炖着汤，给它也盛一碗。'],
   care:['寒舍简陋，客官随便坐，归朴堂不求气派，求个心安。','粗茶淡饭也是饭，吃饱了心里就踏实，你也别将就。','带{pet}常来坐坐，街坊之间，就该这样热乎。']},
 '听松居':{who:'听松居主人',ting:['哎呀，听听来啦，夜里能听见松涛，它睡得可香了。'],
   care:['寒舍简陋，客官随便坐，听松涛，心就静了。','累了就早点睡，{pet}陪着你，梦都是甜的。']},
 '望月楼':{who:'望月楼主人',ting:['哎呀，听听来啦，楼上望月，云津夜景最好，它也爱看。'],
   care:['客官随便坐，茶在楼上望月阁，慢慢喝不着急。','月亮圆的时候带{pet}来楼上坐坐，看看咱们的镇子。']},
 '临风阁':{who:'临风阁主人',ting:['哎呀，听听来啦，这院子枫叶红时最美，它最爱在树下打滚。'],
   care:['寒舍简陋，客官随便坐，这院子是祖上留下的。','风凉了记得关窗，{pet}年纪小，别着了凉。']},
 '栖云轩':{who:'栖云轩主人',ting:['哎呀，听听来啦，听说上京区的四合院又涨价了，它倒是不操心。'],
   care:['寒舍简陋，客官随便坐，喝杯热茶暖暖手。','日子再忙，也要陪{pet}散散步，它等的就是这一会儿。']},
 '归心居':{who:'归心居主人',ting:['哎呀，听听来啦，老夫守这归心居大半辈子，就爱看它摇尾巴。'],
   care:['楼上是老夫的书斋，推窗能望见双河，客官自便。','年轻人，路要一步步走，饭要一口口吃，急不得。']},
 '临溪小筑':{who:'临溪小筑主人',ting:['哎呀，听听来啦，溪边风凉，它最爱在水边玩。'],
   care:['溪边风凉，客官进来坐坐，这小筑临水，夜里能听见鱼跃。','河岸樱花开了，沿河走最美，带{pet}慢慢走。']},
 '南街民居':{who:'南街民居主人',ting:['哎呀，听听来啦，街坊们都去河边看樱花了，它也去凑热闹吧。'],
   care:['南街热闹，客官随便坐，东门银杏大道又黄了。','吃饭了没？没吃就在这儿对付一口，家常菜管够。']},
 '锦鲤池园林':{who:'园林主人',ting:['哎呀，听听来啦，池中锦鲤认人，听见它的脚步就聚过来。'],
   care:['客官请进，锦鲤池边风凉，茶室备了新茶。','西边新修了西湖堤，湖心亭坐坐，看飞鸟掠过小城，最解乏。','带{pet}在园里慢慢逛，累了就坐下歇歇。']},
 '在售四合院':{who:'豪宅管家',ting:['哎呀，听听来啦，老爷回府了，内院都收拾停当，它也有地方撒欢。'],
   care:['老爷回府了，正房、厢房、抄手游廊，一应俱全。','石榴树下备了茶，客官请坐，带{pet}歇歇脚再走。']},
 '我的四合院':{who:'管家',ting:['哎呀，听听来啦，院里都收拾停当，它最爱在石榴树下趴着。'],
   care:['院里都收拾停当，石榴树下备了茶，请坐。','饭菜已经备好，带{pet}一起吃，热热闹闹的。']},
 '我的民房':{who:'管家',ting:['哎呀，听听来啦，屋里暖和，快进来歇歇。'],
   care:['屋里暖和，快进来歇歇，茶刚沏好。','灶上炖着汤，带{pet}一起喝一碗。']},
 '我的小别墅':{who:'管家',ting:['哎呀，听听来啦，阳台花园都打理好了，它最爱在那儿晒太阳。'],
   care:['阳台花园都打理好了，坐下喝杯茶吧。','晚饭备好了，带{pet}一起吃，别饿着。']},
 '我的小家':{who:'屋里人',ting:['哎呀，听听回来啦，灶台还热着，先吃饭再说。'],
   care:['回来啦，灶台还热着，先和{pet}一起吃顿热饭。','在外头累了吧，回家就歇着，饭我来做。']},
};
/* 提示性（hint：指路/建议去哪做什么）+ 其余（rest：店况闲聊）台词，
   与 NPC_CARE 关心类（care，含听听专属 ting）共同组成每个 NPC 的全部对话。
   hint/rest 一律用 {pet} 指当前灵宠、绝不提听听，换宠也不穿帮。 */
const NPC_EXTRA={
 '植物店':{hint:['买点稻种回去种在小田里，成熟了回屋做饭，{pet}就有热饭吃了。','种完田去西湖堤湖心亭坐坐，看看飞鸟，解乏得很。'],
   rest:['店里新到了牡丹和菊花种子，开花能吸引访客上门。','这盆莲花是今早刚分株的，养在池塘边最合适。']},
 '百草药房':{hint:['家里没粮食了就去沈老板那儿买点稻种，种下去就有盼头。','身子乏了去湖心亭坐坐，吹吹湖风，比闷在屋里强。'],
   rest:['百草药房的灵草都是清晨采的，药性最足。','柜台上新晒了陈皮，泡水喝最养胃。']},
 '鱼苗店':{hint:['还没有鱼塘的话，先去小家南侧买块地皮开发鱼塘，再来买苗。','钓上来的鱼别全卖了，留一条给{pet}，一条自己炖汤。'],
   rest:['鱼苗刚到，条条精神，鲤鱼苗和锦鲤苗都有。','塘里水别太满，鱼苗怕闷，留点空隙透气。']},
 '云来客栈':{hint:['累了就去中心广场喷泉边坐坐，听水声，心就静了。','家里没饭食了，去沈老板店里买稻种，自己种最踏实。'],
   rest:['楼上上房热水都备好了，楼梯在东边。','云津的屋檐都是灵瓦，夜里听雨最舒服。']},
 '听雨茶堂':{hint:['喝完茶带{pet}去河边樱花下走走，花瓣落一身也不怕。','想吃热饭就去沈老板那儿买粮食种子，种田做饭最香。'],
   rest:['新到的云雾茶，客官尝尝这盏。','茶堂的窗正对着河，雨天看樱花最妙。']},
 '旧仓楼':{hint:['卖鱼卖粮换了钱，去沈老板店里补点种子，别断了茬。','搬完货去凉亭坐坐，歇歇腰再走。'],
   rest:['旧仓楼的货都登记在册，阁楼上是陈年灵草。','夜里仓门落锁，巡捕都查过了，放心。']},
 '织锦坊':{hint:['天冷了去云裳裁缝店找沈掌柜，给自己也添件新衣裳。','织完这匹就去湖心亭坐坐，眼睛也该歇歇了。'],
   rest:['火浣丝耐烧，霜纹缎清凉，可以装点你的小家。','这匹云锦刚下机，摸上去像云一样软。']},
 '云裳裁缝店':{hint:['换完衣裳带{pet}去银杏大道走走，金黄一片，拍照最美。','家里缺粮食就去沈老板那儿买稻种，他人实在，不坑人。'],
   rest:['店里新到了樱花纹的料子，做裙子正好。','量体裁衣要合身，日子也要过得合身。']},
 '沈府四合院':{hint:['有空去西湖堤湖心亭坐坐，我常带家里人去那儿看飞鸟。','家里没粮食了就去沈老板店里买，他是我本家，报我名字。'],
   rest:['院里石榴正开花，秋天结了果，给你留两个。','正房在北、厢房在东西，影壁后头是门房。']},
 '苏府四合院':{hint:['去禅意花园走走吧，那儿的枯山水看着就让人静心。','想种点什么就去沈老板那儿买种子，粮食花草都有。'],
   rest:['院里水缸莲叶正盛，锦鲤都认人了。','苏府的糕点是祖传方子，镇上都有名。']},
 '归朴堂':{hint:['去凉亭坐坐吧，风凉快，{pet}也能趴着歇歇。','家里没粮食了去沈老板那儿买点稻种，种下去就有饭吃。'],
   rest:['归朴堂不求气派，求个心安，茶是粗茶，心是热的。','院里的菜畦刚浇过水，青菜长得正好。']},
 '听松居':{hint:['去空中花园登高看看，云津镇全景都在脚下。','想吃自己种的饭，就去沈老板店里买稻种。'],
   rest:['夜里能听见松涛，睡得香，梦都带着松香。','窗台上晒着松子，冬天炒着吃最香。']},
 '望月楼':{hint:['月亮圆的时候去湖心亭，湖光月色一起看。','去沈老板那儿买点花种子，种在窗下，开花迎客。'],
   rest:['楼上望月阁的茶是陈年普洱，越陈越香。','云津夜景最好看的时候，是灯笼刚亮起来那会儿。']},
 '临风阁':{hint:['枫叶红时去小家后院走走，红叶落一地，美得很。','家里缺粮就去沈老板店里买种子，别饿着{pet}。'],
   rest:['这院子是祖上留下的，枫树比我年纪都大。','阁楼上存着去年的枫叶标本，夹在书里。']},
 '栖云轩':{hint:['去东门银杏大道散散步，金黄的叶子落满肩。','想养鱼就去鱼苗店买苗，塘里养五小时就能收鱼。'],
   rest:['听说上京区的四合院又涨价了，还是小院子住着踏实。','轩里新换了窗纸，透光又挡风。']},
 '归心居':{who:'归心居主人',hint:['去中心广场喷泉边坐坐，年轻人多，热闹。','种田养鱼去沈老板和鱼苗店，日子就有了着落。'],
   rest:['老夫守这归心居大半辈子了，推窗能望见双河。','书斋里新添了幅字：饭要一口口吃，路要一步步走。']},
 '临溪小筑':{hint:['沿河走去西湖堤，曲桥湖心亭，值得一去。','钓条鱼回来炖汤，再去沈老板那儿买点稻种种上。'],
   rest:['这小筑临水，夜里能听见鱼跃。','溪边的石头被水冲得圆圆的，{pet}最爱踩。']},
 '南街民居':{hint:['去河边看樱花吧，街坊们都在那儿，热闹。','家里没粮食了去沈老板那儿买稻种，他会教你怎么种。'],
   rest:['南街热闹，卖糖葫芦的刚过去。','东门银杏大道又黄了，一年就等这一阵。']},
 '锦鲤池园林':{hint:['逛完园子去西湖堤湖心亭坐坐，两处风景不一样。','想在家里也种点花，去沈老板那儿买花种子。'],
   rest:['这园子是照着苏式园林修的：池、桥、竹泉、石灯，一样不少。','池中锦鲤认人，听见脚步就聚过来讨食。']},
 '在售四合院':{hint:['买下这院子，记得去沈老板那儿买花种子，把庭院种满。','先去湖心亭坐坐想清楚，买房是大事，不急。'],
   rest:['正房、厢房、抄手游廊，一应俱全。','石榴树下备了茶，客官请坐。']},
 '我的四合院':{hint:['庭院空着可惜，去沈老板那儿买花种子种满它。','有空去湖心亭坐坐，别总闷在院里。'],
   rest:['院里石榴正开花，秋天就能吃上了。','抄手游廊下挂了新灯笼，夜里亮堂堂的。']},
 '我的民房':{hint:['小院种点菜，去沈老板那儿买种子最方便。','累了去凉亭坐坐，{pet}陪着你。'],
   rest:['屋里暖和，茶刚沏好。','窗台的花开了，屋里都是香的。']},
 '我的小别墅':{hint:['阳台种点花，去沈老板那儿挑花种子。','去银杏大道走走，回来再喝下午茶。'],
   rest:['阳台花园都打理好了，坐下喝杯茶吧。','楼上看出去，半个云津镇都在眼里。']},
 '我的小家':{hint:['小田的稻子熟了就采摘做饭，没种子了去沈老板那儿买。','吃完饭带{pet}去后院玩飞盘，或者去湖心亭坐坐。'],
   rest:['灶台还热着，饭香飘了满屋。','后院的红叶落了一地，踩上去沙沙响。']},
};
/* 对话概率（第37轮B续）：与每个 NPC 的第一次对话加权随机——
   关心类 55% 优先、提示性 30%、其余 15%；之后持续按 E，
   按关心→提示→其余轮换逐条出现全部对话，一轮说完再开新一轮，
   不连说同一句。听听专属句只在听听随行时进入关心类队列。 */
const NPC_FIRST_WEIGHTS={care:.55,hint:.30,rest:.15};
const npcTalkState={};
function npcPools(place){
  const pool=NPC_CARE[place];if(!pool)return null;
  const extra=NPC_EXTRA[place]||{hint:[],rest:[]};
  const isTing=breeds[s.breed].kind==='dog';
  return{who:pool.who,
    care:[...(isTing?pool.ting.map(text=>({cat:'care',text,ting:true})):[]),
          ...pool.care.map(text=>({cat:'care',text}))],
    hint:extra.hint.map(text=>({cat:'hint',text})),
    rest:extra.rest.map(text=>({cat:'rest',text}))};
}
function npcInterleave(pools,startCat){
  const order=['care','hint','rest'],si=Math.max(0,order.indexOf(startCat));
  const cats=[...order.slice(si),...order.slice(0,si)];
  const queues=cats.map(c=>[...pools[c]]),out=[];
  while(queues.some(q=>q.length))for(const q of queues)if(q.length)out.push(q.shift());
  return out;
}
function npcGreeting(place,randFn){
  const pools=npcPools(place);if(!pools)return null;
  const rand=randFn||Math.random;
  const st=npcTalkState[place]||(npcTalkState[place]={queue:[],started:false,last:'',lastCat:''});
  let item=null;
  if(!st.started){
    st.started=true;
    const r=rand();
    const cat=r<NPC_FIRST_WEIGHTS.care?'care':r<NPC_FIRST_WEIGHTS.care+NPC_FIRST_WEIGHTS.hint?'hint':'rest';
    const inCat=pools[cat].length?pools[cat]:pools.care;
    item=inCat[Math.min(inCat.length-1,Math.floor(rand()*inCat.length))];
    const restPools={care:pools.care.filter(i=>i!==item),hint:pools.hint.filter(i=>i!==item),rest:pools.rest.filter(i=>i!==item)};
    st.queue=npcInterleave(restPools,cat==='care'?'hint':cat==='hint'?'rest':'care');
  }else{
    const isTing=breeds[s.breed].kind==='dog';
    for(let guard=0;guard<3&&!item;guard++){
      if(!st.queue.length){
        st.queue=npcInterleave(pools,'care');
        if(st.queue.length>1&&st.queue[0].text===st.last)st.queue.push(st.queue.shift());
      }
      const idx=st.queue.findIndex(i=>isTing||!i.ting);
      if(idx>=0)item=st.queue.splice(idx,1)[0];
      else st.queue=[]; // 队列只剩听听专属句但已换宠：开新一轮（不含听听句）
    }
    if(!item)item=pools.care[0];
  }
  st.last=item.text;st.lastCat=item.cat;
  const petShort={dog:'听听',cat:'布布',fox:'西西'}[breeds[s.breed].kind]||breeds[s.breed].name;
  return pools.who+'：「'+item.text.replaceAll('{pet}',petShort)+'」';
}
function resetNpcTalk(place){if(place)delete npcTalkState[place];else for(const k of Object.keys(npcTalkState))delete npcTalkState[k]}
function npcTalkInfo(place){const st=npcTalkState[place];
  return st?{started:st.started,lastCat:st.lastCat,queued:st.queue.length}:null}
let pendingTalk=null;
function talkThen(openFn){
  /* 先 NPC 气泡说话（约1.8秒），再弹菜单；期间再按 E 立即打开；
     走开/换屋/开战则取消，不在别处误弹菜单。 */
  const place=insideName;
  const arm=open=>setTimeout(()=>{if(pendingTalk&&pendingTalk.place===place)pendingTalk=null;
    if(insideName===place&&!fight&&!locked&&!sceneDialogState)open()},1800);
  if(pendingTalk&&pendingTalk.place===place){ // 连按 E 逐条读对话，停按约1.8秒才弹菜单
    const p=pendingTalk;clearTimeout(p.timer);
    say(npcGreeting(place),4500);p.timer=arm(p.open);return}
  const line=npcGreeting(place);
  if(!line){openFn();return}
  say(line,4500);
  pendingTalk={place,open:openFn,timer:arm(openFn)};
}
function card(id,name,desc,foot,disabled=false){return '<button class="card" data-act="'+id+'" '+(disabled?'disabled':'')+'><b>'+name+'</b><span>'+desc+'</span><em>'+foot+'</em></button>'}
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const doors={
  'door:inn':'innInside','door:tea':'teaInside','door:manor':'homeInside','door:workshop':'shopInside','door:warehouse':'warehouseInside','door:east':'eastInside','door:south':'southInside','door:player':'playerInside','door:tailor':'tailorInside','door:pharmacy':'pharmacyInside','door:house0':'houseInside0','door:house1':'houseInside1','door:house2':'houseInside2','door:house3':'houseInside3','door:house4':'houseInside4','door:house5':'houseInside0','door:house6':'houseInside1','door:house7':'houseInside2','door:house8':'houseInside3','door:house9':'houseInside4','door:plantshop':'plantInside','door:fishshop':'fishInside','door:siheyuan':'siheyuanInside','door:koi':'koiInside','door:mansion':'mansionInside','exit':'town'
};
const labels={fish:'钓鱼',portal:'后门 · 去后院',job:'领取差事',foe0:'挑战草精',foe1:'挑战石灵',foe2:'挑战山君',crate:'击碎货箱',crate2:'击碎货箱',warehouse:'攻击旧仓楼',inn:'攻击云来客栈',workshop:'攻击织锦坊'};
function context(near=world?.nearby()){
  const e=$('interact');e.disabled=locked||!!fight||!near;
  nearParcelId=near&&near.id.startsWith('parcel:')?near.id.slice(7):null;
  const parcelAct=nearParcelId?parcelContextLabel(nearParcelId):'';
  const mansionAct=near&&near.name.includes('在售四合院')&&!s.mansionOwned;
  const act=!near?'':near.id==='portal'&&s.home?'回小家屋内':near.id==='frisbee'?'和听听玩飞盘':mansionAct?'购买在售四合院 · 豪宅 '+price(MANSION_PRICE)+' 灵钱':near.id.startsWith('door:')?near.name:near.id==='host'?'与'+near.name+'交谈':near.id==='exit'?'离开屋子':near.id==='kitchen'?'灶台 · 做饭吃饭':near.id==='lakeRest'?'湖心亭休息 · 看湖光山色':near.id.startsWith('vista:')?'登高观景 · '+near.name:near.id.startsWith('villain:')?'阻止恶徒！':near.id==='fish'?'钓鱼':near.id.startsWith('wild')?near.name:nearParcelId?parcelAct:structures[near.id]?'攻击'+near.name:(labels[near.id]||near.name);
  const key=!near?'E':structures[near.id]?'Q' /* 第41轮 攻击/拆房是 Q 不是 E */
    :near.id.startsWith('vista:')?'V':'E';
  e.textContent=near?key+' · '+act:'靠近地点互动';
  if(near&&structures[near.id])e.textContent+=' · 耐久 '+(structures[near.id].hp-(s.damage[near.id]||0))+'/'+structures[near.id].hp;
}
function lock(value){locked=value;world.lock(value);render()}
function realmNow(){try{return world&&world.zoneName?world.zoneName():(s.home?'home':'town')}catch(e){return s.home?'home':'town'}}
function placeInfo(){
  const realm=realmNow(),pos=(()=>{try{return world&&world.position?world.position():null}catch(e){return null}})();
  if(fight)return{title:'灵宠斗法',kicker:'灵宠斗法',place:'斗法场 · 双摇杆生存',realm};
  if(realm==='home')return{title:'小家后院',kicker:'我的小家 · 后院',place:'小家后院 · 红叶池塘与飞盘草坪',realm};
  if(realm==='playerInside'){ // 第41轮 整张小家地图分区名
    let zone='玄关';if(pos){const{x,z}=pos;
      if(z<-6&&x<-10)zone='卧室';else if(z<-5)zone='厨房';else if(x<-11&&z>2)zone='榻榻米茶室';
      else if(x>12&&z<9)zone='阳光房 · 听听玩耍区';else if(x>9&&z>=9)zone='阅读角';
      else if(x>-2&&x<7&&z>0&&z<7)zone='下沉式客厅';else if(z>9)zone='玄关';else zone='客厅 · 餐茶区'}
    return{title:'我的小家',kicker:'我的小家 · 屋内整图',place:'我的小家 · '+zone,realm}}
  if(realm==='wild'){
    const nearGate=pos&&pos.x<-28;
    return{title:'野外试炼',kicker:'云津东门外',place:nearGate?'野外 · 护城河桥 · 回云津镇':'野外 · 强盗与灵兽出没',realm};}
  if(realm!=='town'&&realm!=='arena')return{title:insideName||'云津镇',kicker:'山间古镇',place:(insideName||'屋内')+' · 室内',realm};
  let place='云津镇';
  if(pos){
    const near=(x,z,r)=>Math.hypot(pos.x-x,pos.z-z)<r;
    if(pos.x>80&&Math.abs(pos.z-3)<9)place='云津镇 · 东城门';
    else if(near(8,58,8))place='云津镇 · 门前小田';
    else if(near(15,38,13))place='云津镇 · 我的小家';
    else if(near(0,4,12))place='云津镇 · 中心广场';
    else if(near(-52,38,9))place='云津镇 · 空中花园';
    else if(near(-40,3,13))place='云津镇 · 禅意花园';
  }
  return{title:'云津镇',kicker:'山间古镇',place,realm};
}
function updatePlaceLabel(){const p=placeInfo();
  if($('title').textContent!==p.title)$('title').textContent=p.title;
  if($('kicker').textContent!==p.kicker)$('kicker').textContent=p.kicker;
  if($('place').textContent!==p.place)$('place').textContent=p.place;
  return p}
function render(){
 if(typeof Room!=='undefined' && Room.profile?.())heroName=Room.profile().name;
 const b=breeds[s.breed];updatePlaceLabel();
 $('roleBtn').textContent=s.role+' · 切换身份';$('roleBtn').disabled=$('bookBtn').disabled=locked||!!fight;
 $('money').textContent=s.money;$('petName').textContent=b.name;$('details').textContent=b.element+'属 · '+tier()+' · 血量 '+Math.ceil(curPetHp())+'/'+maxHp()+' · 信任 '+curTrust()+' · '+rating()[1]+' · 恶徒威胁 '+Math.round(s.threat)+'%';
 $('level').textContent='Lv.'+s.lv;$('fill').style.width=(100*s.xp/need())+'%';$('xp').textContent=s.xp+' / '+need();$('mult').textContent=mult().toFixed(1)+' 倍';$('decor').textContent=(Number(s.toy)+Number(s.lake))+' / 2';
 {const hp=curPetHp(),mh=maxHp(),pct=Math.max(0,Math.min(100,hp/mh*100));
  $('hpLabel').textContent='♥ '+b.name+'血量';
  $('hpValue').textContent=Math.ceil(hp)+' / '+mh;
  const hf=$('hpFill');hf.style.width=pct+'%';
  hf.className=pct<30?'hpLow':pct<60?'hpMid':'hpHigh';
  $('hpNote').textContent=pct<30?'伤势未愈 · 后院休养中（按 R 换健康宠）'
    :breeds.map((bb,i)=>bb.name.replace('云团','').replace('奶糖','').replace('青丘','')+' '+Math.ceil(petHpOf(i))).join(' · ')+'（各宠独立）'}
 {const ti=trustInfo(); // 右侧信任度条：当前宠信任/等级进度，切换宠同步
  $('trustLabel').textContent='♡ '+b.name+'信任度';
  $('trustTier').textContent=ti.tier+' · '+ti.value;
  $('trustFill').style.width=ti.pct+'%';
  $('trustNext').textContent=ti.next?('距「'+ti.next+'」还差 '+(ti.nextAt-ti.value)+' · 攻击 +'+ti.atkBonus+'%')
    :('灵契圆满 · 攻击 +'+ti.atkBonus+'%（上限）')}
 $('log').replaceChildren(...s.logs.map(line=>{const li=document.createElement('li');li.textContent=line;return li}));
 $('release').hidden=!s.home;syncRestingMirror();$('release').textContent=s.resting?b.name+'在后院休养 · HP '+Math.ceil(curPetHp())+'/'+maxHp():'让'+b.name+'在后院休息';$('call').disabled=locked;$('call').textContent=s.called?'R · 收回':'R · 召唤';document.querySelector('.scene').classList.toggle('battling',!!fight);
 context();let out='';
 if(fight){
   const hp=(name,v,max)=>'<label>'+name+'　'+v+' / '+max+'<div class="hp"><i style="width:'+v/max*100+'%"></i></div></label>';
   out='<h3>'+fight.name+' · Lv.'+fight.lv+'</h3><div class="vitals">'+hp(b.name,fight.hp,fight.max)+hp(fight.name,fight.enemy,fight.enemyMax)+'</div><p class="note" aria-live="polite">'+fight.message+'</p><div class="grid">';
   if(fight.over)out+=card('return',s.home?'返回后院':'回到山道','返回相遇地点','结束对战');
   else out+='<div class="card"><b>双摇杆斗法</b><span>WASD/方向键走位，鼠标瞄准，'+b.name+'自动喷'+b.skill+'（按住鼠标亦可，F 开关自动）。敌人一波波来袭，碰到扣血；绝技每 5 秒充能，就绪时按 Space 全屏清场。</span></div>'
     +card('leave',fight.arrest?'接受拘捕':'撤离',fight.arrest?'缴纳罚金并结案':'本场无收益（也可按 Esc）',fight.arrest?'认罚':'撤退',locked);
   out+='</div>';
 }else if(s.home){
   out='<h3>小家后院</h3><p class="note">红叶、池塘、落樱与飞盘草坪。每 10 秒修得 '+Math.floor(2*mult())+' 经验。走到后院门可回小家前院。后院布置在弹窗选择。</p>'
   +'<button data-act="openpets">🐾 选择带出门的灵宠（'+breeds[s.breed].icon+' '+breeds[s.breed].name+'随行）</button>'
   +'<button data-act="openhomeshop">打开后院布置弹窗</button>';
   out+='<button data-act="pet" '+(!s.called?'disabled':'')+'>♡ 轻抚灵宠</button>'+indicesPanel()+growthPanel();
 }else{
   out=indicesPanel()+growthPanel()+cookPanel();
   if(nearParcelId)out+='<p class="note">地皮（1/4 绿地）：按 E 在游戏画面弹窗中购买 / 开发。买齐四块相邻地皮（整块绿地）可建四合院。</p>';
 }
 if(!fight&&SHOP_BY_INSIDE[insideName]){
   out='<h3>'+insideName+'</h3><p class="note">与掌柜交谈（E）或点下方入口，在游戏弹窗中选择购买。右侧只展示状态。</p>'
     +'<button data-act="openshop">打开'+insideName+'商店弹窗</button>'+out;
 }
 if(!fight&&insideName.includes('裁缝')){
   out='<h3>云裳裁缝店</h3><p class="note">'+(s.tailorUnlocked?'与沈掌柜交谈（E）在换装弹窗选造型：月兔为固定形象，红衣在此换。':'先与沈掌柜交谈（靠近按 E），他才会为你量体换装。')+'</p>'+out;
 }
 if(!fight&&!s.home)out+=gridPanel();
 if(!fight&&s.ruins.length)out+='<button data-act="rebuild" '+(locked?'disabled':'')+'>重建受损房屋与货箱（'+s.ruins.length+' 处）</button>';
 $('actions').innerHTML=out;
 drawTownMap($('map'),false);
 if(sceneDialogState&&sceneDialogState.kind==='map')drawTownMap($('bigMap'),true);
}
async function travel(){ // 第41轮 后门双向：屋内整图 ↔ 后院（不再回城镇前院）
 const from=realmNow(),toBackyard=from!=='home';
 lock(true);world.portal();const v=$('veil');v.firstElementChild.textContent=toBackyard?'去后院':'回小家屋内';v.classList.add('travel');
 await sleep(720);rest();s.last=Date.now();
 if(toBackyard){s.home=true;insideName='';world.toBackyard?world.toBackyard():world.zone('home');
   log('推开后门，来到小家后院：红叶池塘，落樱缤纷。')}
 else{s.home=false;insideName='我的小家';world.toHomeInside?world.toHomeInside():world.zone('playerInside');
   log('推开后门回到屋内：下沉客厅、厨房、卧室、榻榻米茶室整张地图随便走。')}
 world.portal();save();render();
 await sleep(900);v.classList.remove('travel');lock(false);
}
function finish(message){
 fight.message=message;fight.over=true;log(message);save();lock(false);
}
async function startFight(id){
 say('');const job=id==='job',cop=s.role==='巡捕';
 const arrest=id==='arrest';
 const villainId=id.startsWith('villain:')?Number(id.slice(8)):-1;
 const wildBandit=id.startsWith('wildbandit'),wildBeast=id.startsWith('wildbeast');
 const opponent=id==='npc'?{name:'愤怒的镇民 · 灵犬',lv:s.lv}:wildBandit?{name:'野外强盗 · 山君',lv:s.lv+1}:wildBeast?{name:['野外山君','野外草精','野外石灵'][Number(id.slice(9))]||'野外灵兽',lv:s.lv+2}:villainId>=0?{name:'恶徒 · 山君',lv:s.lv+1}:arrest?{name:'巡捕 · 镇灵獒',lv:s.lv+Math.min(3,Math.floor(s.hunt.severity/85))}:job?{name:cop?'山贼灵犬':'护镖石傀',lv:s.lv}:foes[Number(id.slice(3))];
 const type=id==='npc'?'hound':wildBandit?'tiger':wildBeast?['tiger','sprout','stone'][Number(id.slice(9))]||'tiger':villainId>=0?'tiger':arrest?'hound':job?(cop?'hound':'stone'):['sprout','stone','tiger'][Number(id.slice(3))];
 const max=maxHp(),enemyMax=16+4*opponent.lv;
 away=world.position();fightZone=realmNow()==='playerInside'?'playerInside':insideName?'town':(s.home?'home':(world.zoneName?world.zoneName():'town'));fight={...opponent,job,arrest,villainId,wildBandit,wildBeast,breed:s.breed,max,enemyMax,hp:curPetHp(),enemy:enemyMax,turn:1,message:opponent.lv>s.lv+3?'对手境界高出许多，波次凶险、火焰难破防——走位拉扯，绝技留给包围圈！':'敌潮来袭！WASD 走位，鼠标瞄准喷火，绝技就绪按 Space。'};
 world.arena(type);render();
 /* 俯视角双摇杆战斗（battle.js）：全部触发源统一走这里；城镇/野外贴图按 fightZone 区分，
    胜负只回报 hp，奖励/惩罚仍由 settleBattle 沿用旧 finish/settleArrest 结算。 */
 const atk=(8+s.lv)*(1+Math.min(.5,curTrust()*.01)) /* 攻击加成按出战宠信任 */*(1+(s.fishBonus||0)/100);
 if(window.ShanHaiBattle)ShanHaiBattle.start({zone:fightZone,enemyLv:opponent.lv,petLv:s.lv,petHp:fight.hp,maxHp:max,atk,petName:breeds[s.breed].name,petKind:breeds[s.breed].kind,petColors:breeds[s.breed].colors,enemyName:opponent.name,enemyType:type,appearance:s.appearance,
  onHp(hp){if(fight&&!fight.over){fight.hp=hp;setPetHp(fight.breed,hp);render()}} /* 扣血只扣出战宠 */,
  onProgress(left,total){if(fight&&!fight.over)fight.enemy=Math.round(fight.enemyMax*left/total)},
  onEnd(r){settleBattle(r)},onFlee(){fleeFight()}});
 else finish('战斗模块未加载，斗法取消。');
}
function returnFromFight(){
 if(window.ShanHaiBattle)ShanHaiBattle.stop();
 fight=null;if(fightZone==='wild'||fightZone==='town')insideName='';world.resume(away,fightZone||(s.home?'home':'town'));render();
}
function fleeFight(){
 if(!fight||fight.over)return;
 if(fight.arrest){if(window.ShanHaiBattle)ShanHaiBattle.stop();settleArrest(false);setTimeout(()=>{if(fight&&fight.over)returnFromFight()},1700);return}
 log('撤离斗法，本场无收益。');say('已撤离');returnFromFight();
}
/* 胜负结算：与旧回合制 turn() 的奖励/惩罚完全一致，仅胜负来源改为双摇杆战斗 */
function settleBattle(r){
 const f=fight;if(!f||f.over)return;
 f.hp=r.won?Math.max(1,r.hp):0;f.enemy=r.won?0:f.enemy;
 if(r.won){setPetHp(f.breed??s.breed,f.hp);
 if(f.wildBandit){bumpIndices({safety:5,love:30,inflation:-1});s.kills++;s.threat=Math.max(5,s.threat-12);s.reputation+=15;const cash=40+Math.floor(Math.random()*50),exp=18+Math.floor(Math.random()*12);s.money+=cash;gain(exp);finish('剿灭野外强盗！恶徒威胁降至 '+Math.round(s.threat)+'%，侠名 +15，缴获 +'+cash+' 灵钱，+'+exp+' 经验。')}
 else if(f.wildBeast){bumpIndices({safety:1,love:10});s.reputation+=6;const cash=15+Math.floor(Math.random()*25),exp=14+Math.floor(Math.random()*10);s.money+=cash;gain(exp);finish('战胜野外灵兽！侠名 +6，+'+cash+' 灵钱，+'+exp+' 经验。灵宠血量保留 '+Math.ceil(petHpOf(f.breed??s.breed))+'/'+maxHp()+'。')}
 else if(f.villainId>=0){bumpIndices({safety:4,love:25});world.repelVillain(f.villainId);s.kills++;s.threat=Math.max(5,s.threat-6);s.reputation+=12;const cash=60+Math.floor(Math.random()*60),exp=16+Math.floor(Math.random()*12);s.money+=cash;gain(exp);finish('击退恶徒及其灵宠！侠名 +12，镇民谢礼 +'+cash+' 灵钱，+'+exp+' 经验。')}
 else if(f.arrest)settleArrest(true);
 else{const cash=f.job?30:10+2*f.lv,exp=f.job?8:10+3*f.lv;s.money+=cash;gain(exp);finish((f.job?(s.role==='巡捕'?'缉拿成功':'夺得镖银'):'试炼获胜')+'，+'+cash+' 灵钱，+'+exp+' 经验。')}}
 else{
 const rev=!f.arrest&&tryNpcRevive();
 if(rev){setPetHp(f.breed??s.breed,Math.round(maxHp()*rev.pct));
   finish('灵宠重伤败退，镇民们心疼它（喜欢度 '+rev.level+' 级），围上来喂饭复活：血量恢复至 '
     +Math.ceil(petHpOf(f.breed??s.breed))+'/'+maxHp()+'（'+Math.round(rev.pct*100)+'%），今日还可复活 '+rev.left+' 次。不必回后院休养。');
   setTimeout(()=>{if(fight&&fight.over)returnFromFight()},1700);save();render();return}
 setPetHp(f.breed??s.breed,1);setPetResting(f.breed??s.breed,true); /* 败宠回后院休养，其余两宠不受影响 */
 if(f.arrest)settleArrest(false);
 // 失败自动传回养育洞天休养：接 resting/restSince 后台成长，血量<30% 不能召唤
 s.home=true;s.restSince=Date.now();s.called=false;insideName='';syncPetMirror();
 fightZone='home';if(away&&away.set)away.set(0,0,4);
 const restMsg='灵宠重伤败退（血量剩 1），已自动回到小家后院休养：后台缓慢恢复 HP 与修为，血量恢复到三成以上才能召唤它；其他健康灵宠不受影响，按 R 自动换宠召唤。';
 if(f.arrest){fight.message+=' '+restMsg;log(restMsg)}
 else finish(restMsg)}
 setTimeout(()=>{if(fight&&fight.over)returnFromFight()},1700);
}
function petResting(i=s.breed){return petHpOf(i)<maxHp()*.3} /* 按所选宠判断 */
function summon(){if(locked||fight)return;
 if(!s.called&&petResting()){
   /* 第40轮：败宠休养不连累其他宠——自动换最健康的宠召唤，
      败宠留在后院继续休养（血量/休养各宠独立）。 */
   const healthy=[0,1,2].filter(i=>i!==s.breed&&!petResting(i))
     .sort((a,b)=>petHpOf(b)-petHpOf(a))[0];
   if(healthy===undefined){say(breeds[s.breed].name+'伤势未愈，三只灵宠都在休养，恢复到三成以上才能召唤');return}
   const hurt=breeds[s.breed].name;curPetHp();s.breed=healthy;syncPetMirror();
   s.called=true;setPetResting(s.breed,false);world.sync(s);world.summon(true);
   say(hurt+'在后院休养，'+breeds[s.breed].name+'来陪你 · 血量 '+Math.ceil(curPetHp())+'/'+maxHp());
   log('召唤换宠：'+hurt+'伤势未愈留后院休养，'+breeds[s.breed].name+'健康随行（血量各宠独立）。');
   save();render();return}
 s.called=!s.called;if(s.called)setPetResting(s.breed,false);world.summon(s.called);say(s.called?'灵契回应 · '+breeds[s.breed].name+'随行':'灵宠已收回');save();render()}
async function demolish(){
 if(locked||fight)return;const m=world.nearby();
 if(!s.called){say('先按 R 召唤你的灵宠');return}
 world.petAttack();   // Q 随时攻击：扑击动画+爪光
 if(!m||!structures[m.id])return;
 const spec=structures[m.id];
 if(typeof Room!=='undefined'){await Room.hit(m.id);return}
 const previous=s.damage[m.id]||0,amount=Math.min(spec.hp-previous,demolishHit(spec)),total=previous+amount,finalHit=total>=spec.hp;
 if(previous===0&&world.panic)world.panic(m.x,m.z); // 开始破坏：附近 NPC 吓跑+喊报官
 lock(true);await world.punch(m.id,finalHit,demolishMs(spec));s.damage[m.id]=total;reportDamage(amount);
 if(finalHit){s.ruins.push(m.id);s.money+=spec.loot;s.demolished++;bumpIndices({inflation:6,safety:-5,love:-30});s.reputation=Math.max(0,s.reputation-8);log(m.name+'倒塌，取得 '+spec.loot+' 灵钱。镇民怨声载道，物价上涨 2%。');say('取得资产 · +'+spec.loot+' 灵钱 · 通胀↑ 安全↓ 喜欢度↓')}
 else say(m.name+'　−'+amount+'　耐久 '+(spec.hp-total)+' / '+spec.hp);
 world.sync(s);save();lock(false);render();
}
async function interact(){
 if(locked||fight)return;const m=world.nearby();if(!m)return;
 if(m.id==='lakeRest'){if(world.startLakeRest&&world.startLakeRest()){healCurPet(8);addTrust(1);log('在湖心亭小憩，看飞鸟掠过云津镇，听听趴在脚边晒太阳。灵宠血量 +8、信任 +1。');say('湖心亭小憩 · 飞鸟掠城（E / Esc / 点击跳过）');save();render()}return}
 if(m.id.startsWith('vista:')){if(world.startVista())say('登高观景 · 云津镇鸟瞰巡游（E / Esc / 点击跳过）');return}
 if(m.id==='host'){
   if(insideName.includes('裁缝')){const first=!s.tailorUnlocked;s.tailorUnlocked=true;if(first)log('与沈掌柜交谈，解锁换装。');save();talkThen(()=>openSceneDialog({kind:'tailor'}));return}
   const sid=SHOP_BY_INSIDE[insideName];
   if(sid){talkThen(()=>openSceneDialog({kind:'shop',shopId:sid}));return}
   if(insideName==='我的小家'){talkThen(()=>openSceneDialog({kind:'kitchen'}));return}
   say(npcGreeting(insideName)||world.dialog(m.name),4500);return}
 if(m.id.startsWith('villain:')){
   if(!s.called){say('先按 R 召唤灵宠，再迎战恶徒');return}
   await startFight(m.id);return;
 }
 if(m.id.startsWith('parcel:')){openSceneDialog({kind:'parcel',parcelId:m.id.slice(7)});return}
 if(m.name.includes('在售四合院')&&!s.mansionOwned){openSceneDialog({kind:'mansion'});return}
 if(m.id==='kitchen'){talkThen(()=>openSceneDialog({kind:'kitchen'}));return}
 if(m.id==='exit'){insideName='';world.exitInterior();s.home=false;render();return}
 if(m.id==='door:wild'){insideName='';s.home=false;world.zone('wild');world.warpWild&&world.warpWild();say('出东城门过护城河桥 · 野外（强盗与灵兽出没）');render();return}
 if(m.id==='door:town'){insideName='';s.home=false;world.zone('town');world.warpGate&&world.warpGate();say('过护城河桥回云津镇 · 东城门');render();return}
 if(m.id==='door:wildinn'){
   if(curPetHp()>=maxHp()){say(breeds[s.breed].name+'血量已满，无需休息');return}
   if(s.money<30){say('灵钱不足 30，住不起客栈');return}
   s.money-=30;setCurPetHp(maxHp());log('在野外客栈休息一晚，灵宠血量回满（-30 灵钱）。');say('休息完毕 · 灵宠血量回满');save();render();return}
 if(m.id==='fish'){fishInteract(m);return}
 if(m.id.startsWith('wild')){if(!s.called){say('先按 R 召唤灵宠');return}await startFight(m.id);return}
 if(m.id.startsWith('door:')){insideName=m.name.replace('进入 ','');world.door(doors[m.id]||'innInside');
   if(SHOP_BY_INSIDE[insideName])say('与掌柜交谈按 E，打开'+insideName+'商店弹窗');
   else if(insideName.includes('裁缝'))say('与沈掌柜交谈按 E，打开换装弹窗');
   else if(insideName==='我的小家')say('整张屋内地图随便走：玄关进门，北边厨房灶台做饭，东北后门去后院');
   render();return}
 if(m.id==='frisbee'){
   if(breeds[s.breed].kind!=='dog'){say('这个活动仅限于和听听，切换灵宠，多和听听玩一下吧');log('飞盘是听听的专属游戏。');return}
   if(!s.called){say('先按 R 把听听叫到身边，再一起玩飞盘');return}
   if(world.playFrisbee&&world.playFrisbee(()=>{addTrust(2);gain(4);
     say('听听叼着飞盘跑回来啦 · 信任 +2');log('和听听玩飞盘：它跃起衔住，叼回来蹭你的手。信任 +2。');save();render()}))
     say('飞盘飞出去啦，听听追上去了！');
   return}
 if(m.id==='portal'){await travel();return}
 if(!s.called){say('先按 R 召唤你的灵宠');return}
 if(m.id==='job'||m.id.startsWith('foe')){if(s.hunt){say('追缉期间无法开始其他差事或试炼。');return}await startFight(m.id);return}
 if(structures[m.id]){say('按 Q 指挥灵宠拆毁'+m.name);return}
 const spec=structures[m.id];if(!spec)return;
 if(typeof Room!=='undefined'){await Room.hit(m.id);return}
 const previous=s.damage[m.id]||0,amount=Math.min(spec.hp-previous,demolishHit(spec)),total=previous+amount,finalHit=total>=spec.hp;
 if(previous===0&&world.panic)world.panic(m.x,m.z); // 开始破坏：附近 NPC 吓跑+喊报官
 lock(true);await world.punch(m.id,finalHit,demolishMs(spec));s.damage[m.id]=total;reportDamage(amount);
 if(finalHit){s.ruins.push(m.id);s.money+=spec.loot;s.demolished++;bumpIndices({inflation:6,safety:-5,love:-30});s.reputation=Math.max(0,s.reputation-8);log(m.name+'倒塌，取得 '+spec.loot+' 灵钱。镇民怨声载道，物价上涨 2%。');say('取得资产 · +'+spec.loot+' 灵钱 · 通胀↑ 安全↓ 喜欢度↓')}
 else say(m.name+'　−'+amount+'　耐久 '+(spec.hp-total)+' / '+spec.hp);
 world.sync(s);save();lock(false);surveillance();
}
/* patpat：随机动作演出 + 随机叫声 + 随机反馈 */
let audioCtx=null;
function petSound(kind,mood){
  try{
    audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
    const ctx=audioCtx,t0=ctx.currentTime,pitch=.9+Math.random()*.35;
    function tone(f1,f2,at,dur,type='sine',vol=.16){
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type=type;o.frequency.setValueAtTime(f1*pitch,t0+at);
      o.frequency.exponentialRampToValueAtTime(Math.max(40,f2*pitch),t0+at+dur);
      g.gain.setValueAtTime(0,t0+at);g.gain.linearRampToValueAtTime(vol,t0+at+.03);
      g.gain.exponentialRampToValueAtTime(.001,t0+at+dur);
      o.connect(g).connect(ctx.destination);o.start(t0+at);o.stop(t0+at+dur+.05);
    }
    if(kind==='dog'){ // 汪汪：两声短促
      tone(520,300,0,.13,'square',.07);tone(560,320,.17,.13,'square',.07);
      if(mood==='excited')tone(600,340,.34,.14,'square',.07);
    }else if(kind==='cat'){ // 喵：滑音上扬再落下
      tone(620,980,0,.22,'sine',.15);tone(980,700,.2,.24,'sine',.13);
      if(mood==='purr'){for(let i=0;i<7;i++)tone(58,52,i*.11,.1,'sine',.2)}
    }else{ // 灵狐：清脆啾鸣
      tone(1180,1560,0,.11,'sine',.12);tone(1320,1760,.13,.12,'sine',.12);
      if(mood==='excited')tone(1560,2090,.27,.13,'sine',.11);
    }
  }catch(e){}
}
function feedFish(){if(s.fish<=0){say('没有鱼了，去河边钓鱼吧');return}s.fish--;addTrust(2);s.fishBonus=(s.fishBonus||0)+(window.GAME_CONFIG?.rewards?.fishAtkBonus||.5);healCurPet(8);world.feed();petSound(breeds[s.breed].kind,'excited');gain(6);log('做烤鱼喂灵宠，信任 +2（现 '+curTrust()+'，攻击加成 +'+Math.min(50,curTrust())+'%），血量 +8。');say('灵宠吃得香喷喷 · 信任 '+curTrust()+' · 剩鱼 '+s.fish);save();render()}
let fishDelayOverride=null;
const FISH_WINDOW_MS=1400;let fishWindowOverride=null; // 深测可注入窗口（无头帧率极低时真实1.4s窗口会被定时器延迟吞掉）
function fishFxUi(phase,text){
  const fx=$('fishFx');
  if(phase==='idle'){fx.hidden=true;fx.classList.remove('bite');return}
  fx.hidden=false;fx.classList.toggle('bite',phase==='bite');
  $('fishFxText').textContent=text;
}
function endFishing(phase,msg){
  if(!fishState)return;
  clearTimeout(fishState.biteTimer);clearTimeout(fishState.missTimer);
  clearInterval(fishState.tick);
  const spot=fishState.spot;fishState=null;
  world.fishingFx&&world.fishingFx(phase,spot);
  fishFxUi(phase==='catch'||phase==='miss'?phase:'idle',msg||'');
  if(msg)say(msg);
  setTimeout(()=>{world.fishingFx&&world.fishingFx('idle');
    if(!fishState)fishFxUi('idle')},650);
}
function fishInteract(near){
  const now=Date.now();
  if(!fishState){
    const spot=near&&near.x!==undefined
      ?{x:near.x,z:near.z,riverZ:near.name&&near.name.includes('北河')?-24:near.name&&near.name.includes('南河')?30:undefined}
      :{x:heroPos().x,z:heroPos().z};
    const delay=fishDelayOverride??(1800+Math.random()*3200);
    fishState={spot,castAt:now,biteAt:now+delay,windowEnd:now+delay+(fishWindowOverride??FISH_WINDOW_MS),
      phase:'cast',castPos:heroPos()};
    world.fishingFx&&world.fishingFx('cast',spot);
    fishFxUi('cast','抛竿入水…');
    say('抛竿入水……浮漂沉下、竿子震动时立刻按 E 收竿');
    setTimeout(()=>{if(fishState&&fishState.phase==='cast'){
      fishState.phase='wait';world.fishingFx&&world.fishingFx('wait',spot);
      fishFxUi('wait','等待咬钩…盯住浮漂')}},560);
    fishState.biteTimer=setTimeout(()=>{
      if(!fishState)return;
      fishState.phase='bite';
      world.fishingFx&&world.fishingFx('bite',spot);
      fishFxUi('bite','🐟 鱼上钩了！立刻按 E 收竿！');
      say('鱼上钩了！立刻按 E 收竿！');
      if(navigator.vibrate)navigator.vibrate(120);
    },delay);
    fishState.missTimer=setTimeout(()=>{
      if(fishState&&fishState.phase==='bite')
        endFishing('miss','收竿太迟，鱼挣脱了……再按 E 重新抛竿');
    },delay+(fishWindowOverride??FISH_WINDOW_MS));
    fishState.tick=setInterval(()=>{
      if(!fishState)return;
      const h=heroPos();
      if(Math.hypot(h.x-fishState.castPos.x,h.z-fishState.castPos.z)>1.4){
        endFishing('miss','走动惊走了鱼，钓鱼取消');return}
      const fill=$('fishBarFill');
      if(fishState.phase==='bite')
        fill.style.width=Math.max(0,(fishState.windowEnd-Date.now())/(fishWindowOverride??FISH_WINDOW_MS)*100)+'%';
      else fill.style.width='100%';
    },50);
    return;
  }
  // 判定与动画同一窗口：[biteAt, windowEnd] 内拉中，提前/迟拉脱钩（无容差）
  if(now<fishState.biteAt){endFishing('miss','收竿太早，鱼被惊走了。再按 E 重新抛竿');return}
  if(now>fishState.windowEnd){endFishing('miss','收竿太迟，鱼挣脱了……再按 E 重新抛竿');return}
  s.fish++;
  endFishing('catch','钓到一条灵溪鱼！（鱼 ×'+s.fish+'）灶台弹窗做烤鱼喂灵宠');
  log('钓到灵溪鱼，现有 '+s.fish+' 条。');save();render();
}
function patPet(){
  const b=breeds[s.breed];
  const acts=[
    ['spin','开心地转了个圈，尾巴扫过你的手心。','excited'],
    ['hop','蹦蹦跳跳扑进你怀里，眼睛眯成缝。','excited'],
    ['roll','就地打了个滚，露出软软的肚皮。','happy'],
    ['wiggle','浑身扭来扭去，蹭着你的手不肯停。','purr'],
    ['stretch','伸了个大大的懒腰，打了个小哈欠。','sleepy'],
  ];
  const [mode,text,mood]=acts[Math.floor(Math.random()*acts.length)];
  world.pat(mode);petSound(b.kind,mood);
  const extra=['铃铛轻轻响了一声。','耳朵抖了抖。','鼻尖湿湿的，蹭了蹭你。','发出满足的哼哼声。',''][Math.floor(Math.random()*5)];
  say(b.name+text+extra);log('轻抚'+b.name+'：'+text);
  const exp=2+Math.floor(Math.random()*4);gain(exp);
}
$('actions').onclick=e=>{
 if(e.target.id==='townMap'){openSceneDialog({kind:'map'});return}
 const id=e.target.closest('button')?.dataset.act;if(!id)return;
 if(id==='openmap'){openSceneDialog({kind:'map'});return}
 if(id==='opensystem'){openSceneDialog({kind:'system',tab:'guide'});return}
 if(id==='openshop'){const sid=SHOP_BY_INSIDE[insideName];if(sid)openSceneDialog({kind:'shop',shopId:sid});return}
 if(id==='openhomeshop'){openSceneDialog({kind:'shop',shopId:'homeShop'});return}
 if(id==='openpets'){if(!s.home){say('回小家后院才能换随行灵宠');return}openSceneDialog({kind:'pets'});return}
 if(id==='openkitchen'){openSceneDialog({kind:'kitchen'});return}
 if(id.startsWith('poi:')){mapSel=id.slice(4);render();return}
 if(locked)return;if(farmAction(id))return;
 if(fight){if(id==='leave'&&!fight.over)fleeFight();else if(id==='return'&&fight.over)returnFromFight();return}
 if(s.home&&/^ward[0-2]$/.test(id)){
   const w=wards[Number(id.slice(4))];if(s.money<price(w.price)){say('灵钱不足');return}
   s.money-=price(w.price);s.wardUntil=Math.max(Date.now(),s.wardUntil)+1000*w.seconds;log(w.name+'已启，护持洞天 '+w.seconds+' 秒。');surveillance();
 }else if(s.home&&goods[id]){
   rest();const item=goods[id];if(s[id]===true)return;const gp=price(item.price);if(s.money<gp){say('灵钱不足，去表世界接差事吧');return}s.money-=gp;
   if(id==='toy'||id==='lake'){s[id]=true;log('洞天添置了'+item.name+'。');say('已布置 · 成长倍率提升')}else{if(id==='food'||id==='stone')world.feed();const exp=Math.round((id==='food'?18:48)*mult());log('吸收'+item.name+'，经验 +'+exp+'。');gain(exp);say('成长经验 +'+exp)}
 }else if(id==='tailorTalk'||id==='tailorOpen'){if(!s.tailorUnlocked){say('先与沈掌柜交谈');return}openSceneDialog({kind:'tailor'})}
 else if(id.startsWith('look:')){changeLook(id.slice(5))}
 else if(id.startsWith('buy:')){const h=HERBS.find(x=>x.id===id.slice(4));const p=price(h.price);if(s.money<p){say('灵钱不足');return}s.money-=p;s.herbs[h.id]=(s.herbs[h.id]||0)+1;log('在百草药房买了'+h.name+'（'+p+' 灵钱）。');say('已购买 '+h.name)}
 else if(id.startsWith('use:')){const h=HERBS.find(x=>x.id===id.slice(4));if(!(s.herbs[h.id]>0))return;s.herbs[h.id]--;healCurPet(h.heal);world.feed();log('喂'+breeds[s.breed].name+'吃下'+h.name+'，血量恢复至 '+Math.ceil(curPetHp())+'/'+maxHp()+'。');say('血量 '+Math.ceil(curPetHp())+'/'+maxHp())}
 else if(id==='cook'){cookMeal();return}
 else if(id==='eat'){eatMeal();return}
 else if(id==='harvestall'){harvestAll();return}
 else if(id==='feedfish')feedFish()
 else if(id==='gender'){s.gender=s.gender==='女'?'男':'女';s.appearance=s.gender==='女'?'heroF2':'heroM';world.appearanceKey(s.appearance);log('已切换为'+(s.gender==='女'?'女主角 · 月兔公主（固定形象，红衣去裁缝店换装）':'男主角')+'形象。')}
 else if(id==='pet'&&s.home){patPet()}
 else if(id==='rebuild'){if(typeof Room!=='undefined'){Room.rebuild();return}world.clearForRebuild();s.ruins=[];s.damage={};log('云津街区已重建。');say('街区已重建')}
 world.sync(s);save();render()
};
$('call').onclick=summon;
$('release').onclick=()=>{if(!s.home)return;syncRestingMirror();
 if(s.resting){say(breeds[s.breed].name+'正在后院休养恢复 HP 与修为，血量 '+Math.ceil(curPetHp())+'/'+maxHp());return}
 setPetResting(s.breed,true);s.restSince=Date.now();s.called=false;world.summon(false);
 say('已让'+breeds[s.breed].name+'在后院休养：恢复 HP，并缓慢增长修为（其余灵宠血量各自保留）');save();render()};$('interact').onclick=()=>{const m=world.nearby();
  if(m&&structures[m.id])demolish(); // Q 攻击按钮点击同效
  else interact()};
document.querySelectorAll('#sceneMenu button').forEach(b=>b.onclick=()=>openSceneDialog({kind:'system',tab:b.dataset.menu}));
$('map').title='点击打开大地图';$('map').onclick=()=>openSceneDialog({kind:'map'});
$('roleBtn').onclick=()=>$('roles').showModal();$('close').onclick=()=>$('roles').close();
document.querySelectorAll('[data-role]').forEach(el=>el.onclick=()=>{s.role=el.dataset.role;log('以'+s.role+'身份行走云津镇。');$('roles').close();save();render()});
function book(){ $('species').innerHTML=breeds.map((b,i)=>'<div class="card"><b>'+b.icon+' '+b.name+(s.breed===i?'（随行中）':'')+'</b><span>'+b.element+'属性 · '+b.skill+' — '+b.desc+' · 已解锁</span></div>').join('')
 +'<p>三只灵宠均已解锁，<b>血量各宠独立</b>（'+breeds.map((b,i)=>b.name+' '+Math.ceil(petHpOf(i))+'/'+maxHp()).join(' · ')+'）。回<b>小家后院</b>打开「选择灵宠」弹窗，选带哪只出门（存档保存）；小熊猫只在后院陪伴，不可选作出战。</p><p>'+tiers.join(' · ')+'。每 3 级晋升一档。</p>'}
$('bookBtn').onclick=()=>{book();$('book').showModal()};$('bookClose').onclick=()=>$('book').close();
$('species').onclick=null; /* 选择已挪到洞天弹窗，图鉴只看 */
 /* ===== 养成模块（modularize）：网格地皮 / 种田 / 养鱼 / 访客 =====
   新增植物/鱼类只需在 config.js 的 seeds/fry 加条目，机制自动复用。 */
const CFG=window.GAME_CONFIG||{gridSize:3,gridPrice:120,buildCosts:{},growth:{riceHours:3,flowerHours:5,fishHours:5},rewards:{riceMeals:3,fishCount:3,fishAtkBonus:.5,visitorMealChance:.25},seeds:{},fry:{}};
s.meals??=0;s.grain??=0;s.seeds=s.seeds||{};s.fryStock=s.fryStock||{};s.fishBonus??=0;
s.gridPlots=Array.isArray(s.gridPlots)?s.gridPlots:[]; // {id,x,z,gw,gd,type,cells:[{crop,t0}],fishT0}
let farmSel={plot:-1,cells:new Set(),seed:null};
const GRID_AREAS=(window.CITY_DATA&&window.CITY_DATA.gridPlots)||[[-75,-5],[75,-5],[-45,11],[45,11],[-75,38],[75,38],[-45,-5],[15,-5]];
/* ===== 统一地皮模型（land parcel）=====
   一块地皮 6×6 = 1/4 块绿地（12×12）。在售（浅绿）/网格（浅蓝）同一种
   parcel，仅 visual 不同：先买地皮，再开发民房/小别墅/农田/鱼塘；
   四块相邻（2×2=整块绿地）全买且未开发可合并建四合院。
   存档：s.parcels={id:{owned}} + s.developments=[{id,type,x,z,parcelIds,cells,fishT0}]；
   旧 s.plots（整块）/s.gridPlots（已开发）自动迁移，并持续镜像回写兼容旧版。 */
const MANSION_PRICE=12000;
const PARCEL_DEFS=(()=>{
  const cd=window.CITY_DATA||{},out=[];
  const push=(id,kind,x,z,green,q)=>out.push({id,kind,x,z,size:6,green,q,
    price:kind==='sale'?Math.round((PLOT_PRICES[green]||300)/4):(CFG.gridPrice||120)*4});
  if(Array.isArray(cd.parcels)&&cd.parcels.length){
    for(const p of cd.parcels)push(p.id,p.kind,p.x,p.z,p.green,p.q);
  }else{
    (cd.plots||[]).forEach((g,i)=>[[-3,-3],[3,-3],[-3,3],[3,3]]
      .forEach(([dx,dz],q)=>push('sale:'+i+':'+q,'sale',g.x+dx,g.z+dz,i,q)));
    (cd.gridPlots||[]).forEach((g,i)=>{const [x,z]=Array.isArray(g)?g:[g.x,g.z];
      push('grid:'+i,'grid',x,z);});
  }
  return out;
})();
const parcelById=new Map(PARCEL_DEFS.map(p=>[p.id,p]));
s.parcels=s.parcels&&typeof s.parcels==='object'?s.parcels:{};
s.developments=Array.isArray(s.developments)?s.developments:[];
s.mansionOwned=!!s.mansionOwned;
const DEV_NAMES={house1:'民房',house2:'小别墅',siheyuan:'四合院',farm:'农田',pond:'鱼塘'};
const DEV_COSTS=()=>({house1:CFG.buildCosts.house||800,house2:CFG.buildCosts.goodHouse||2500,
  siheyuan:CFG.buildCosts.siheyuan||6000,farm:CFG.buildCosts.farm||300,pond:CFG.buildCosts.pond||400});
function devOfParcel(id){return s.developments.find(d=>d.parcelIds.includes(id))}
function parcelState(id){return devOfParcel(id)?'developed':s.parcels[id]?.owned?'owned':'sale'}
function parcelContextLabel(id){
  const p=parcelById.get(id),st=parcelState(id);
  if(!p)return '地皮';
  if(st==='sale')return '购买'+(p.kind==='sale'?'在售':'网格')+'地皮 '+price(p.price)+' 灵钱';
  if(st==='owned')return '开发地皮（民房/小别墅/农田/鱼塘）';
  return '我的'+DEV_NAMES[devOfParcel(id).type];
}
function syncLegacyParcels(){
  s.plots=[0,1,2,3].map(i=>{
    const qs=PARCEL_DEFS.filter(p=>p.kind==='sale'&&p.green===i);
    const dev=qs.length?devOfParcel(qs[0].id):null;
    return {owned:qs.length>0&&qs.every(p=>s.parcels[p.id]?.owned),
      tier:dev?({house1:1,house2:2,siheyuan:3}[dev.type]||0):0};
  });
  s.gridPlots=s.developments.filter(d=>d.parcelIds.length===1&&d.parcelIds[0].startsWith('grid:'))
    .map(d=>({id:Number(d.parcelIds[0].slice(5)),x:d.x,z:d.z,gw:2,gd:2,
      type:{house1:'house',house2:'goodHouse'}[d.type]||d.type,cells:d.cells||[],fishT0:d.fishT0||0}));
}
function migrateLegacyParcels(){
  if(s.parcelModel===1)return;
  (s.plots||[]).forEach((pl,i)=>{
    if(!pl.owned)return;
    const qs=PARCEL_DEFS.filter(p=>p.kind==='sale'&&p.green===i);
    for(const q of qs)s.parcels[q.id]={owned:true};
    if(pl.tier&&qs.length){
      const g=(window.CITY_DATA?.plots||[])[i]||{x:qs[0].x+3,z:qs[0].z+3};
      s.developments.push({id:'dev:'+qs.map(q=>q.id).join('+'),
        type:pl.tier===3?'siheyuan':'house'+pl.tier,x:g.x,z:g.z,
        parcelIds:qs.map(q=>q.id),cells:[],fishT0:0,green:i});
    }
  });
  for(const gp of s.gridPlots||[]){
    const id='grid:'+gp.id;
    if(!parcelById.has(id))continue;
    s.parcels[id]={owned:true};
    s.developments.push({id:'dev:'+id,
      type:{house:'house1',goodHouse:'house2'}[gp.type]||gp.type,
      x:gp.x,z:gp.z,parcelIds:[id],
      cells:Array.isArray(gp.cells)&&gp.cells.length?gp.cells:Array.from({length:9},()=>({crop:null,t0:0})),
      fishT0:gp.fishT0||0});
  }
  s.parcelModel=1;syncLegacyParcels();
}
migrateLegacyParcels();
/* 第38轮 门前小田：新手小田 grid:8 由小家西侧 (6,38) 挪到大平层
   门前圆形台面（小家台地 center(16,47) r15）西侧空地 (8,58)——
   台面平坦区内、门前庭院西草坪，不挡朱红大门/门廊(15,44.4)、
   中央石径(x≈15)与东侧凉亭(25,38)。city-data/planner 同步登记
   (homePlot.starterFarm)。旧存档作物状态原样迁移：只改 dev 坐标，
   cells 的 crop/t0 一格不丢；新存档照旧预种 9 格稻。 */
(function ensureStarterFarm(){
  const p=parcelById.get('grid:8');if(!p)return;
  const dev=devOfParcel('grid:8');
  if(dev){ // 旧存档迁移：位置跟随登记表，作物/进度保留
    if(dev.x!==p.x||dev.z!==p.z){dev.x=p.x;dev.z=p.z;dev.starter=true;
      s.parcels['grid:8']={owned:true};syncLegacyParcels();
      log('门前小田已挪到大平层台面下方空地：作物与成长进度原样保留，成熟采摘回屋做饭。')}
    s.starterFarmV1=1;return}
  s.starterFarmV1=1;
  const now=Date.now(),H=3600e3;
  s.parcels['grid:8']={owned:true};
  s.developments.push({id:'dev:grid:8',type:'farm',x:p.x,z:p.z,parcelIds:['grid:8'],
    cells:Array.from({length:9},(_,i)=>({crop:'rice',
      t0:now-(i<3?CFG.growth.riceHours*H+60000:i<6?CFG.growth.riceHours*H/2:60000)})),
    fishT0:0,starter:true});
  syncLegacyParcels();
  log('门前小田已种下粮食种子：就在大平层台面下方空地，成熟的稻子采摘后回屋做饭。');
})();
/* 第41轮 门前鱼塘 grid:10 功能养鱼塘（放苗/成长/收获喂宠走既有 pond
   机制），新旧存档自动拥有，赠鲤鱼苗×2 可立即放苗。第47轮 鱼塘由
   (14,58) 东移 (21,58) 不挡小家南阶，塘边樱花移进院内；旧存档只改
   dev 坐标，fishT0/鱼苗进度原样保留。 */
(function ensureStarterPond(){
  const p=parcelById.get('grid:10');if(!p)return;
  const dev0=devOfParcel('grid:10');
  if(dev0&&(dev0.x!==p.x||dev0.z!==p.z)){dev0.x=p.x;dev0.z=p.z;dev0.starter=true;
    s.parcels['grid:10']={owned:true};syncLegacyParcels();
    log('门前鱼塘已挪到阶梯东侧的樱花树旁：鱼苗与成长进度原样保留，院里新栽了一棵樱花。')}
  if(s.starterPondV1)return;
  s.starterPondV1=1;s.parcels['grid:10']={owned:true};
  if(!devOfParcel('grid:10'))
    s.developments.push({id:'dev:grid:10',type:'pond',x:p.x,z:p.z,
      parcelIds:['grid:10'],cells:[],fishT0:0,starter:true});
  s.fryStock=s.fryStock||{};s.fryStock.carp=(s.fryStock.carp||0)+2;
  syncLegacyParcels();
  log('门前小田边新挖了鱼塘：已备鲤鱼苗×2，靠近鱼塘按 E 放苗，养大收获喂听听。');
})();
/* 四块相邻：包含本块的任一 2×2 组合，四块全 owned 且未开发 */
function quartetFor(id){
  const p=parcelById.get(id);if(!p)return null;
  for(const dx of [0,-6])for(const dz of [0,-6]){
    const ox=p.x+dx,oz=p.z+dz,ids=[];
    for(const [cx,cz] of [[ox,oz],[ox+6,oz],[ox,oz+6],[ox+6,oz+6]]){
      const q=PARCEL_DEFS.find(q=>Math.abs(q.x-cx)<.01&&Math.abs(q.z-cz)<.01);
      if(!q||!s.parcels[q.id]?.owned||devOfParcel(q.id))break;
      ids.push(q.id);
    }
    if(ids.length===4)return {parcelIds:ids,x:ox+3,z:oz+3};
  }
  return null;
}
function buyParcel(id){
  const p=parcelById.get(id);
  if(!p||s.parcels[id]?.owned)return false;
  const cost=price(p.price);
  if(s.money<cost){say('灵钱不足');return false}
  s.money-=cost;s.parcels[id]={owned:true};
  world?.setParcelState(id,'owned');
  log('买下'+(p.kind==='sale'?'在售':'网格')+'地皮（1/4 绿地，'+cost+' 灵钱），可以开发了。');
  say('地皮已购 · 选择开发方式');syncLegacyParcels();save();render();return true;
}
function developParcel(id,type){
  const p=parcelById.get(id);
  if(!p||!s.parcels[id]?.owned||devOfParcel(id))return false;
  let parcelIds=[id],x=p.x,z=p.z;
  if(type==='siheyuan'){
    const q=quartetFor(id);
    if(!q){say('四合院需要四块相邻地皮（整块绿地）全部买下且未开发');return false}
    parcelIds=q.parcelIds;x=q.x;z=q.z;
  }
  const cost=price(DEV_COSTS()[type]);
  if(s.money<cost){say('灵钱不足');return false}
  s.money-=cost;
  const dev={id:'dev:'+parcelIds.join('+'),type,x,z,parcelIds,
    cells:type==='farm'?Array.from({length:9},()=>({crop:null,t0:0})):[],
    fishT0:0,green:p.kind==='sale'?p.green:undefined};
  s.developments.push(dev);
  for(const pid of parcelIds)world?.setParcelState(pid,'developed');
  world?.setDevelopment({...dev,animate:['house1','house2','siheyuan'].includes(type)});
  log('地皮开发：'+DEV_NAMES[type]+'（'+cost+' 灵钱）。');
  say(DEV_NAMES[type]+(type.startsWith('house')||type==='siheyuan'?'施工中 · 脚手架已搭起':'已建成'));
  syncLegacyParcels();save();render();return true;
}
function buyMansion(){
  if(s.mansionOwned)return false;
  const cost=price(MANSION_PRICE);
  if(s.money<cost){say('灵钱不足');return false}
  s.money-=cost;s.mansionOwned=true;
  world?.setMansionOwned(true);
  log('买下在售四合院豪宅（'+cost+' 灵钱），正门落锁已开。');
  say('豪宅已购 · 按 E 进入');save();render();return true;
}
function changeLook(key){
  s.appearance=key;s.gender=key==='heroM'?'男':'女';s.lookChosen=true;s.heroF2Migrated=1;
  world?.appearanceKey(key);
  log('沈掌柜为你换上新造型。');say('造型已切换');save();render();
}
/* ===== 游戏画面内弹窗（overlay in scene area，不在右侧面板）===== */
let sceneDialogState=null;
function openSceneDialog(state){
  sceneDialogState=state;
  renderSceneDialog();
  $('sceneDialog').hidden=false;
  if(state.kind==='map')drawTownMap($('bigMap'),true);
  if(!locked)lock(true); // 弹窗期间锁定移动（world.lock 清按键）
}
function closeSceneDialog(){
  sceneDialogState=null;
  $('sceneDialog').hidden=true;
  if(locked&&!fight)lock(false);
}
/* 弹窗卡片图标（内联 SVG，纯展示）：建筑/地皮/造型 */
const DLG_ICONS={
 land:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 34 24 22l18 12-18 9z" fill="#a8d47a" stroke="#4a7a2a" stroke-width="2" stroke-linejoin="round"/><path d="M6 34 24 22v21M24 22l18 12" fill="none" stroke="#4a7a2a" stroke-width="1.6"/><path d="M15 29.5 33 41M33 29.5 15 41" stroke="#6fa843" stroke-width="1.3" stroke-dasharray="3 3"/><path d="M24 22V10" stroke="#8a6238" stroke-width="2.4" stroke-linecap="round"/><path d="M24 10l11 3.5L24 17z" fill="#c94f38" stroke="#8a2a1c" stroke-width="1.4" stroke-linejoin="round"/></svg>',
 house1:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 22 24 9l19 13-4 2L24 15 9 24z" fill="#5a7a8a" stroke="#3a5566" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 23h24v17H12z" fill="#fdf6e0" stroke="#8a6238" stroke-width="2"/><path d="M20 40V29h8v11z" fill="#8a5f36" stroke="#6b4525" stroke-width="1.6"/><circle cx="26.4" cy="34.5" r="1.1" fill="#f2cd72"/><path d="M14.5 27h4v4h-4zM29.5 27h4v4h-4z" fill="#bfe0ea" stroke="#8a6238" stroke-width="1.3"/><path d="M8 42h32" stroke="#a8d47a" stroke-width="3" stroke-linecap="round"/></svg>',
 house2:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 17 24 6l17 11-4 2L24 11 11 19z" fill="#a85a4a" stroke="#7a3a2c" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 18h24v22H12z" fill="#fff8ec" stroke="#8a6238" stroke-width="2"/><path d="M12 27h24" stroke="#d9b96a" stroke-width="2.4"/><path d="M16 21h5v4h-5zM27 21h5v4h-5z" fill="#bfe0ea" stroke="#8a6238" stroke-width="1.3"/><path d="M20 40V31h8v9z" fill="#6b7a9a" stroke="#4a5566" stroke-width="1.6"/><circle cx="38" cy="38" r="4.4" fill="#a8d47a" stroke="#4a7a2a" stroke-width="1.6"/><path d="M38 42v-5" stroke="#6b4525" stroke-width="2"/></svg>',
 farm:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 40 14 20h20l8 20z" fill="#c9a35c" stroke="#8a6238" stroke-width="2" stroke-linejoin="round"/><path d="M12 40l5-20M20 40l2-20M28 40l-2-20M36 40l-5-20" stroke="#8a6238" stroke-width="1.5"/><path d="M24 20c0-6-3-9-8-10 0 6 3 9 8 10zm0 0c0-6 3-9 8-10 0 6-3 9-8 10z" fill="#7ab85a" stroke="#4a7a2a" stroke-width="1.7" stroke-linejoin="round"/><path d="M24 20V9" stroke="#4a7a2a" stroke-width="2.2" stroke-linecap="round"/><circle cx="38" cy="10" r="4.6" fill="#f2cd72" stroke="#c98a2e" stroke-width="1.6"/></svg>',
 pond:'<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="31" rx="18" ry="10" fill="#9fd4e8" stroke="#4a8aa8" stroke-width="2"/><path d="M12 30c3-2.4 6-2.4 9 0s6 2.4 9 0 5-2 7-.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M17 36c2.4-1.8 4.8-1.8 7.2 0" fill="none" stroke="#dff2fa" stroke-width="1.8" stroke-linecap="round"/><path d="M31 24c3-3.4 7.4-3.6 10-1-2.8 2.6-7 2.8-10 1z" fill="#7ab85a" stroke="#4a7a2a" stroke-width="1.5"/><circle cx="37" cy="21.6" r="2" fill="#f2a8c0" stroke="#c96a8a" stroke-width="1.2"/><path d="M9 27V15M13 28V18" stroke="#6fa843" stroke-width="2.4" stroke-linecap="round"/><path d="M9 15c-2-2.6-2-5 0-7.4 2 2.4 2 4.8 0 7.4z" fill="#c9a35c" stroke="#8a6238" stroke-width="1.3"/></svg>',
 siheyuan:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M4 18 24 7l20 11-4.4 2.2L24 12 8.4 20.2z" fill="#5a6a7a" stroke="#3c4a56" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 19h30v19H9z" fill="#fdf6e0" stroke="#8a6238" stroke-width="2"/><path d="M15 38V27h6v11M27 38V27h6v11" fill="#f3e4c0" stroke="#b08a4a" stroke-width="1.4"/><path d="M21 38V25h6v13z" fill="#a83224" stroke="#7a2418" stroke-width="1.6"/><circle cx="24" cy="31.5" r="1.3" fill="#f2cd72"/><path d="M17.5 22.5h13" stroke="#c98a2e" stroke-width="2.2" stroke-linecap="round"/><path d="M6 42h36" stroke="#a8d47a" stroke-width="3" stroke-linecap="round"/></svg>',
 heroM:'<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="13" r="6.4" fill="#f6d7b8" stroke="#b08a62" stroke-width="1.7"/><path d="M24 5.6c.4-2.6 3-3.4 4.6-2.2" fill="none" stroke="#3c3c44" stroke-width="2.6" stroke-linecap="round"/><path d="M17.6 11c1.4-4.4 11.4-4.4 12.8 0-2-1.6-10.8-1.6-12.8 0z" fill="#3c3c44"/><path d="M15 42c1-9 3.4-15 9-16.4C29.6 27 32 33 33 42z" fill="#7a9a8a" stroke="#4a6a5a" stroke-width="2" stroke-linejoin="round"/><path d="M19 27l10 8M29 27 19 35" stroke="#fdf6e0" stroke-width="2.2" stroke-linecap="round"/><path d="M16.4 38h15.2" stroke="#4a6a5a" stroke-width="2.4"/></svg>',
 heroF:'<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="14" r="6.2" fill="#fbe0c8" stroke="#b08a62" stroke-width="1.7"/><path d="M17.8 13c-.6-6.4 13-6.4 12.4 0-1.8-2.6-10.6-2.6-12.4 0z" fill="#3c2c2c"/><circle cx="24" cy="6.4" r="2.6" fill="#3c2c2c"/><path d="M26 5l6-2.4" stroke="#d9a83c" stroke-width="2" stroke-linecap="round"/><circle cx="32.6" cy="2.4" r="1.5" fill="#c94f38"/><path d="M14.6 42c1.2-9.4 3.8-15.6 9.4-17 5.6 1.4 8.2 7.6 9.4 17z" fill="#c94f38" stroke="#8a2a1c" stroke-width="2" stroke-linejoin="round"/><path d="M19 28l10 7.6M29 28 19 35.6" stroke="#ffe9b8" stroke-width="2.2" stroke-linecap="round"/><path d="M15.8 38.4h16.4" stroke="#8a2a1c" stroke-width="2.4"/></svg>',
 heroF2:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M19 10C15.6 5.6 15.4 1.8 17.6.8c2.4 1.4 3.4 5.4 2.8 9.4zM29 10c3.4-4.4 3.6-8.2 1.4-9.2-2.4 1.4-3.4 5.4-2.8 9.4z" fill="#fdf6ec" stroke="#c9a8b8" stroke-width="1.7" stroke-linejoin="round"/><path d="M19.6 8.6c-1.6-2.4-1.8-4.6-.8-6M28.4 8.6c1.6-2.4 1.8-4.6.8-6" stroke="#f2a8c0" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="24" cy="15" r="6.2" fill="#fbe0c8" stroke="#b08a62" stroke-width="1.7"/><path d="M17.8 14c-.4-6 12.8-6 12.4 0-2-2.4-10.4-2.4-12.4 0z" fill="#e8e0d8"/><path d="M14.2 42c1.4-9.6 4-15.8 9.8-17.2 5.8 1.4 8.4 7.6 9.8 17.2z" fill="#b8a8e0" stroke="#7a68b0" stroke-width="2" stroke-linejoin="round"/><path d="M18.6 29.4c3.6 2.2 7.2 2.2 10.8 0" fill="none" stroke="#fff3dc" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="34" r="2" fill="#f2cd72" stroke="#c98a2e" stroke-width="1.2"/></svg>'
};
const dlgFmt=n=>Number(n).toLocaleString('zh-CN');
function dlgWallet(){return '<span class="dlgWallet"><i class="dlgCoin">◈</i>现有灵钱 <b>'+dlgFmt(s.money)+'</b></span>'}
function dlgMeta(intro,right){return '<div class="dlgMeta"><p class="dlgIntro">'+intro+'</p>'+(right||dlgWallet())+'</div>'}
/* 卡片：act/data-dact 与禁用语义不变，仅结构与文案分层（图标/价格/差额/选中态） */
function dcard(act,o){
  const poor=o.cost!=null&&s.money<o.cost,disabled=!!o.disabled||poor;
  const foot=o.current?'<span class="dlgNow">✓ 当前造型</span>'
    :o.cost!=null?'<span class="dlgPrice"><i class="dlgCoin">◈</i>'+dlgFmt(o.cost)+'<small>灵钱</small></span>'
      +(poor?'':'<span class="dlgAct">'+o.actLabel+'</span>')
    :'<span class="dlgFree">'+o.actLabel+'</span>';
  const inner=(o.current?'<span class="dlgSeal">穿</span>':'')
    +(o.tag?'<span class="dlgTag'+(o.tagGold?' dlgTag--gold':'')+'">'+o.tag+'</span>':'')
    +'<span class="dlgIcon">'+(DLG_ICONS[o.icon]||DLG_ICONS.land)+'</span>'
    +'<span class="dlgMain"><span class="dlgName">'+o.name+'</span>'
    +'<span class="dlgDesc">'+o.desc+'</span>'
    +'<span class="dlgFoot">'+foot+'</span>'
    +(poor?'<span class="dlgShort">灵钱不足 · 还差 '+dlgFmt(o.cost-s.money)+'</span>':'')
    +'</span>';
  return '<button class="card dlgCard'+(o.wide?' dlgCard--wide':'')+(o.look?' dlgCard--look':'')
    +(o.current?' is-current':'')+(poor?' is-poor':'')+'" data-dact="'+act+'"'
    +(o.look?' aria-pressed="'+!!o.current+'"':'')
    +(disabled?' disabled':'')+'>'+inner+'</button>';
}
/* 只读：含本块的 2×2 组合里已买且未开发的最高块数（四合院凑齐进度展示） */
function quartetProgress(id){
  const p=parcelById.get(id);if(!p)return 0;let best=0;
  for(const dx of [0,-6])for(const dz of [0,-6]){
    let n=0;
    for(const [cx,cz] of [[p.x+dx,p.z+dz],[p.x+dx+6,p.z+dz],[p.x+dx,p.z+dz+6],[p.x+dx+6,p.z+dz+6]]){
      const q=PARCEL_DEFS.find(q=>Math.abs(q.x-cx)<.01&&Math.abs(q.z-cz)<.01);
      if(q&&s.parcels[q.id]?.owned&&!devOfParcel(q.id))n++;
    }
    if(n>best)best=n;
  }
  return best;
}
function renderSceneDialog(){
  const st=sceneDialogState;if(!st)return;
  let title='',body='';
  if(st.kind==='parcel'){
    const p=parcelById.get(st.parcelId),state=parcelState(st.parcelId);
    title=st.parcelId==='grid:8'?'门前小田 · 小家台面下方':st.parcelId==='grid:10'?'门前鱼塘 · 农田边养鱼':''
      +((p.kind==='sale'?'在售地皮':'网格地皮')+' · 1/4 绿地');
    if(state==='sale'){
      body=dlgMeta('<b>6×6 地皮</b>（整块绿地的四分之一），浅'+(p.kind==='sale'?'绿':'蓝')+'提示、与另一种地皮同一购买机制。买下后即可开发，买齐四块相邻地皮（整块绿地）还能建四合院。')
        +'<div class="dlgChips"><span class="dlgChip">买下后可开发</span><span class="dlgChip">民房</span><span class="dlgChip">小别墅</span><span class="dlgChip">农田</span><span class="dlgChip">鱼塘</span><span class="dlgChip">四块凑齐 → 四合院</span></div>'
        +'<div class="grid dlgGrid dlgGrid--one">'
        +dcard('buyParcel',{icon:'land',wide:true,name:'购买这块地皮',desc:'落契为凭，这块 1/4 绿地便归你开发经营。',cost:price(p.price),actLabel:'落契购置'})
        +'</div>';
    }else if(state==='owned'){
      const costs=DEV_COSTS(),q=quartetFor(st.parcelId),prog=quartetProgress(st.parcelId);
      body=dlgMeta('<b>已购地皮</b>，择一开发方式落成产业。开发后不可更改，请想好再落锤。')
        +'<div class="dlgHint'+(q?' dlgHint--ready':'')+'"><span class="dlgDots">'
        +[0,1,2,3].map(i=>'<i class="'+(i<prog?'on':'')+'"></i>').join('')
        +'</span><span>'+(q?'四块相邻地皮已凑齐（整块绿地），可建四合院！':'四合院进度 '+prog+'/4 · 需四块相邻地皮全买且未开发。')+'</span></div>'
        +'<div class="grid dlgGrid">'
        +dcard('dev:house1',{icon:'house1',name:'民房',desc:'青瓦小院，温馨宜居',cost:price(costs.house1),actLabel:'开发'})
        +dcard('dev:house2',{icon:'house2',name:'小别墅',desc:'两层洋楼，阳台花园小池',cost:price(costs.house2),actLabel:'开发'})
        +dcard('dev:farm',{icon:'farm',name:'农田',desc:'3×3 格种稻/花，去植物店买种子',cost:price(costs.farm),actLabel:'开发'})
        +dcard('dev:pond',{icon:'pond',name:'鱼塘',desc:'放鱼苗养鱼，去鱼苗店买苗',cost:price(costs.pond),actLabel:'开发'})
        +(q?dcard('dev:siheyuan',{icon:'siheyuan',name:'四合院',desc:'整块绿地 · 四翼围合，门楼院墙花木',cost:price(costs.siheyuan),actLabel:'开发',tag:'整块绿地',tagGold:true}):'')
        +'</div>';
    }else{
      const dev=devOfParcel(st.parcelId);
      title=dev.starter?(dev.type==='pond'?'门前鱼塘 · 农田边养鱼':'门前小田 · 小家台面下方'):'我的'+DEV_NAMES[dev.type];
      body='<div class="dlgInfo"><span class="dlgIcon">'+(DLG_ICONS[dev.type]||DLG_ICONS.land)+'</span><p>已开发为<b>'+DEV_NAMES[dev.type]+'</b>。'
        +(dev.type==='farm'||dev.type==='pond'?'选择都在本弹窗，右侧只看成长进度。':'靠近正门按 E 即可进入。')
        +'</p></div>'+farmManageHtml(dev);
    }
  }else if(st.kind==='mansion'){
    title='在售四合院 · 豪宅';
    body=dlgMeta('<b>上京区大户四合院</b>：院墙门楼、正房东西厢房、大庭院一应俱全。未购买前正门落锁，买下后按 E 进入。')
      +'<div class="dlgChips"><span class="dlgChip">院墙门楼</span><span class="dlgChip">正房 · 东西厢房</span><span class="dlgChip">大庭院</span><span class="dlgChip dlgChip--lock">🔒 正门落锁 · 购后开启</span></div>'
      +'<div class="grid dlgGrid dlgGrid--one">'
      +dcard('buyMansion',{icon:'siheyuan',wide:true,name:'购买豪宅',desc:'在售四合院整院，一步到位的大户人家。',cost:price(MANSION_PRICE),actLabel:'落契购置',tag:'豪宅',tagGold:true})
      +'</div>';
  }else if(st.kind==='tailor'){
    title='云裳裁缝店 · 换造型';
    const look=(key,name,desc)=>dcard('look:'+key,{icon:key,look:true,name,desc,
      current:s.appearance===key,disabled:s.appearance===key,actLabel:'换上这套'});
    body=dlgMeta('沈掌柜：<b>三套造型随心换</b>，量体裁衣已毕，点选即换。',
        '<span class="dlgWallet"><i class="dlgCoin">✂</i>掌柜赠换 · <b>不收灵钱</b></span>')
      +'<div class="grid dlgGrid dlgGrid--look">'
      +look('heroF2','女主角 · 月兔公主','固定形象 · 月下兔耳，华服长裙')
      +look('heroF','女主角 · 红衣','换装 · 红汉服，高髻金簪')
      +look('heroM','男主角 · 道士','青衫道袍，束发簪冠')
      +'</div>';
  }else if(st.kind==='map'){
    title='地图 · 云津镇';
    body='<div class="townMapWrap"><canvas id="bigMap" width="1240" height="900" aria-label="云津镇大地图"></canvas></div>'
      +'<p class="note">当前位置：'+placeInfo().place+'。红点为选中地点，点下方地点查看位置与路线。</p>'
      +poiListHtml().replaceAll('data-act=','data-dact=')+poiDetailHtml();
  }else if(st.kind==='shop'){
    title=SHOP_TITLES[st.shopId]||'商店';
    body=shopDialogHtml(st.shopId);
  }else if(st.kind==='kitchen'){
    title='小屋灶台 · 做饭吃饭';
    body=kitchenHtml();
  }else if(st.kind==='pets'){
    title='小家后院 · 选择灵宠';
    body=dlgMeta('三只灵宠<b>全部解锁</b>，选一只带出门随行（存档保存）。<b>血量各宠独立</b>：战斗扣血、休息恢复都只算出战/休养的那只，切换各自保留。攻击属性：🌙狐·月牙刃 / ❄️狗·冰锥 / 🔥猫·火焰。',
        '<span class="dlgWallet"><i class="dlgCoin">🐾</i>当前随行 <b>'+breeds[s.breed].name+'</b></span>')
      +'<div class="grid dlgGrid dlgGrid--look">'
      +breeds.map((b,i)=>dcard('petselect:'+i,{icon:'land',look:true,
          name:b.icon+' '+b.name,desc:b.element+'属性 · '+b.skill+' · 血量 '+Math.ceil(petHpOf(i))+'/'+maxHp()+' · 信任 '+trustOf(i)+'（'+trustInfo(i).tier+'）'
            +(petRestingOf(i)?' · 后院休养中':'')+(petResting(i)?' · 伤势未愈（<三成不能召唤）':'')+' — '+b.desc,
          current:s.breed===i,disabled:s.breed===i,actLabel:'带它出门'})).join('')
      +'</div><p class="note">换宠只在后院进行；后院还有一只小熊猫陪伴（不可选作出战）。出门后按 Q 进攻、战斗中自动释放对应属性攻击。</p>';
  }else if(st.kind==='system'){
    title='菜单 · '+(MENU_TABS.find(t=>t.id===(st.tab||'guide'))||MENU_TABS[0]).name;
    body=systemHtml(st.tab||'guide');
  }
  document.querySelector('.sceneDialogCard')?.classList.toggle('mapCard',st.kind==='map');
  $('sceneDialogTitle').textContent=title;
  $('sceneDialogBody').innerHTML=body;
}
$('sceneDialog').addEventListener('click',e=>{
  if(e.target.id==='sceneDialog'||e.target.id==='sceneDialogClose'){closeSceneDialog();return}
  const act=e.target.closest('button')?.dataset.dact;if(!act||!sceneDialogState)return;
  if(act==='buyParcel'){if(buyParcel(sceneDialogState.parcelId))renderSceneDialog()}
  else if(act.startsWith('dev:')){if(developParcel(sceneDialogState.parcelId,act.slice(4)))closeSceneDialog()}
  else if(act==='buyMansion'){if(buyMansion())closeSceneDialog()}
  else if(act.startsWith('look:')){changeLook(act.slice(5));renderSceneDialog()}
  else if(act.startsWith('petselect:')){const i=Number(act.slice(10));if(breeds[i]&&s.breed!==i){curPetHp();s.breed=i;syncPetMirror();world.sync(s);save();log('已选择 '+breeds[i].icon+' '+breeds[i].name+' 随行出门（'+breeds[i].element+'属性 · '+breeds[i].skill+'，血量 '+Math.ceil(petHpOf(i))+'/'+maxHp()+'，其余灵宠血量各自保留）。');(()=>{if(petResting(i)){s.called=false;world.summon(false);
        say(breeds[i].name+'伤势未愈在后院休养（血量 '+Math.ceil(petHpOf(i))+'/'+maxHp()+'），选一只健康的或按 R 自动换宠')}
      else{s.called=true;setPetResting(i,false);world.sync(s);world.summon(true);
        say(breeds[i].name+' 已召唤随行 · 血量 '+Math.ceil(petHpOf(i))+'/'+maxHp())}})()}render();renderSceneDialog()}
  else if(act==='onboarding'){closeSceneDialog();startOnboarding(true)}
  else if(act==='gender'){s.gender=s.gender==='女'?'男':'女';s.appearance=s.gender==='女'?'heroF2':'heroM';world.appearanceKey(s.appearance);log('已切换为'+(s.gender==='女'?'女主角 · 月兔公主（固定形象）':'男主角')+'形象。');save();render();renderSceneDialog()}
  else if(act.startsWith('systab:')){sceneDialogState.tab=act.slice(7);renderSceneDialog()}
  else if(act.startsWith('poi:')){mapSel=act.slice(4);renderSceneDialog();drawTownMap($('bigMap'),true);render()}
  else if(act.startsWith('shopbuy:')){buyShopItem(sceneDialogState.shopId,act.slice(8))}
  else if(act==='cook'){closeSceneDialog();cookMeal()}
  else if(act==='eat'){closeSceneDialog();eatMeal()}
  else if(act==='feedfish'){feedFish();renderSceneDialog()}
  else if(/^(farmcell:|plant:|harvest$|harvestall$|clearcrop$|stock:|harvestfish:)/.test(act)){farmAction(act);renderSceneDialog()}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&sceneDialogState)closeSceneDialog();
});
/* ===== 第31轮 地图 / 系统面板 / 成长进度 / 做饭吃饭 =====
   右侧菜单原地点提示卡退场：改可点击地图（标注重要地点+当前位置），
   原提示与全部玩法说明进「系统」面板；粮食/花草/鱼苗成长进度条常驻右侧。 */
const POI_DEFS=(()=>{
  const B=(window.CITY_DATA&&window.CITY_DATA.buildings)||[];
  const at=(name,dx,dz)=>{const b=B.find(b=>b.name===name);return b?[b.x,b.z]:[dx,dz]};
  const mk=(id,name,x,z,desc)=>({id,name,x,z,desc});
  return [
    mk('plaza','中心广场',0,4,'喷泉广场，台地可登高观景（E/V）'),
    mk('cottage','我的小家',...at('我的小家',15,38),'大平层+后院：进屋后推后门去后院（红叶池塘/飞盘草坪）；灶台做饭吃饭'),
    mk('starterFarm','门前小田',8,58,'大平层台面下方空地小田，已种粮食种子，成熟采摘回屋做饭'),
    mk('starterPond','门前鱼塘',21,58,'小家阶梯东侧的养鱼塘：放鱼苗成长，收获鱼喂灵宠（信任+攻击加成）'),
    mk('pavilion','小家凉亭',25,38,'小家东侧凉亭，台地边乘凉看樱花'),
    mk('plantshop','植物店',...at('植物店',-18,-9),'沈老板的沈记粮食花草店：卖粮食种子与花种子（稻/牡丹/菊花/莲花）'),
    mk('fishshop','鱼苗店',...at('鱼苗店',11,-8),'卖鲤鱼苗/锦鲤苗，放进鱼塘养鱼'),
    mk('tailor','云裳裁缝店',...at('云裳裁缝店',12,8),'换装：月兔为固定形象，红衣在此换'),
    mk('pharmacy','百草药房',...at('百草药房',-18,8),'买药喂灵宠恢复血量'),
    mk('inn','云来客栈',...at('云来客栈',11,-18),'镇上客栈'),
    mk('job','镇务悬赏',6.5,-6,'接差事缉拿/劫镖，赚灵钱经验'),
    mk('fishspot','河边钓点',-24,-21.8,'两河每间隔两块绿地一个钓点；浮漂沉+竿震时按 E 收竿'),
    mk('lake','西湖堤 · 湖心亭',-84.5,3,'两河之间西侧大湖：曲桥堤道走进湖心亭，按 E 休息看飞鸟掠城'),
    mk('zen','禅意花园',-40,3,'西侧园林台地'),
    mk('sky','空中花园',-52,38,'高台花园，走弧梯登顶观景'),
    mk('mansion','在售四合院',...at('在售四合院',-15,-51),'豪宅可购买，买下开锁进入'),
    mk('eastgate','东城门',94,3,'出东门过护城河流水桥去野外试炼'),
  ];
})();
let mapSel='cottage';
function heroPos(){try{return world&&world.position?world.position():{x:0,z:4}}catch(e){return{x:0,z:4}}}
function poiDist(p){const h=heroPos();return Math.hypot(p.x-h.x,p.z-h.z)}
function poiDir(p){const h=heroPos(),dx=p.x-h.x,dz=p.z-h.z;
  if(Math.hypot(dx,dz)<4)return'就在附近';
  const dirs=['东','东南','南','西南','西','西北','北','东北'];
  return '向'+dirs[Math.round(((Math.atan2(dz,dx)*180/Math.PI)+360)%360/45)%8]+'约 '+Math.round(Math.hypot(dx,dz))+' 步'}
function drawTownMap(cv,big){
  if(!cv)return;const g=cv.getContext('2d'),W=cv.width,H=cv.height;
  const X=x=>(x+100)/208*W, Z=z=>(z+76)/152*H;
  g.clearRect(0,0,W,H);
  g.fillStyle='#cfe3ae';g.fillRect(0,0,W,H); // 城外草地
  g.fillStyle='#e9f2d8';g.fillRect(X(-94),Z(-72),X(94)-X(-94),Z(72)-Z(-72)); // 城内
  g.strokeStyle='#7fb6c9';g.lineWidth=Math.max(3,W*.012); // 护城河
  g.strokeRect(X(-99),Z(-77),X(99)-X(-99),Z(77)-Z(-77));
  g.strokeStyle='#8a7a68';g.lineWidth=Math.max(2,W*.008); // 城墙
  g.strokeRect(X(-94),Z(-72),X(94)-X(-94),Z(72)-Z(-72));
  g.fillStyle='#d9c49a'; // 井字路+东门大道
  for(const x of [0,-30,30,-60,60])g.fillRect(X(x-1.7),Z(-68),X(x+1.7)-X(x-1.7),Z(68)-Z(-68));
  for(const z of [-13,3,19,46])g.fillRect(X(-88),Z(z-1.6),X(88)-X(-88),Z(z+1.6)-Z(z-1.6));
  g.fillRect(X(88),Z(0.8),X(104)-X(88),Z(5.2)-Z(0.8)); // 护城河桥
  g.fillStyle='#7fd8e8'; // 双河
  for(const cz of [-24,30])g.fillRect(X(-94),Z(cz-1.5),X(94)-X(-94),Z(cz+1.5)-Z(cz-1.5));
  g.fillStyle='#d9c49a';
  for(const cz of [-24,30])for(const x of [0,-30,30,-60,60])g.fillRect(X(x-1.6),Z(cz-1.8),X(x+1.6)-X(x-1.6),Z(cz+1.8)-Z(cz-1.8));
  for(const p of PARCEL_DEFS){ // 地皮状态
    const st=parcelState(p.id);
    g.fillStyle=st==='developed'?'#a8d47a':st==='owned'?'#f2c84b':p.kind==='sale'?'#8cdc8c99':'#7ec8e899';
    g.fillRect(X(p.x-3),Z(p.z-3),X(p.x+3)-X(p.x-3),Z(p.z+3)-Z(p.z-3));}
  g.fillStyle='#5a4632';g.font='700 '+Math.max(10,W*.035)+'px sans-serif';g.textAlign='center';
  g.fillText('北',W/2,Math.max(12,H*.05));
  g.fillStyle='#a83224';g.fillText('野外 →',X(101),Z(-8));
  {const L=(window.CITY_DATA&&window.CITY_DATA.lake)||{x:-84.5,z:3,rx:8.5,rz:17};
   g.beginPath();g.ellipse(X(L.x),Z(L.z),Math.abs(X(L.x+L.rx)-X(L.x)),Math.abs(Z(L.z+L.rz)-Z(L.z)),0,0,7);
   g.fillStyle='#6fc3d8';g.fill();g.strokeStyle='#4a8aa8';g.lineWidth=Math.max(1.5,W*.004);g.stroke();
   g.strokeStyle='#e8dcc0';g.lineWidth=Math.max(3,W*.012);g.beginPath(); // 曲桥堤道
   for(let i=0;i<=24;i++){const t=i/24,x=L.x+L.rx+1.5-(L.rx+1.5)*t,z=L.z+Math.sin(t*Math.PI*2)*1.2;
     i?g.lineTo(X(x),Z(z)):g.moveTo(X(x),Z(z))}g.stroke();
   g.beginPath();g.arc(X(L.x),Z(L.z),Math.max(4,W*.016),0,7);g.fillStyle='#c94f38';g.fill();}
  if(big){g.fillStyle='rgba(120,90,60,.35)'; // 建筑占地（颗粒度）
    for(const b of ((window.CITY_DATA&&window.CITY_DATA.buildings)||[]))
      g.fillRect(X(b.x-(b.w||7)/2),Z(b.z-(b.d||5.5)/2),X(b.x+(b.w||7)/2)-X(b.x-(b.w||7)/2),Z(b.z+(b.d||5.5)/2)-Z(b.z-(b.d||5.5)/2));}
  const labelRects=[];
  for(const p of POI_DEFS){
    const sel=p.id===mapSel;
    g.beginPath();g.arc(X(p.x),Z(p.z),sel?Math.max(7,W*.016):Math.max(5,W*.011),0,7);
    g.fillStyle=sel?'#c94f38':'#c98a2e';g.fill();
    g.strokeStyle='#fffdf4';g.lineWidth=2;g.stroke();
    if(big){ // 标签避让：多候选位选重叠最少者 + 引线，字体放大不挤
      const fs=Math.max(17,W*.021);g.font='700 '+fs+'px sans-serif';
      const tw=g.measureText(p.name).width,th=fs*1.25,cx=X(p.x),cy=Z(p.z);
      const offs=[[0,-16],[0,30],[tw/2+16,6],[-tw/2-16,6],[tw/2+10,-20],[-tw/2-10,-20],[tw/2+10,30],[-tw/2-10,30],[0,-42],[0,56]];
      let best=null;
      for(const [ox,oy] of offs){const lx=cx+ox,ly=cy+oy;
        const r={x:lx-tw/2-4,y:ly-th/2,w:tw+8,h:th};
        if(r.x<4||r.y<4||r.x+r.w>W-4||r.y+r.h>H-4)continue;
        let ov=0;for(const q of labelRects){const ix=Math.max(0,Math.min(r.x+r.w,q.x+q.w)-Math.max(r.x,q.x));
          const iy=Math.max(0,Math.min(r.y+r.h,q.y+q.h)-Math.max(r.y,q.y));ov+=ix*iy}
        if(!best||ov<best.ov)best={lx,ly,r,ov};if(ov===0)break}
      if(best){labelRects.push(best.r);
        g.strokeStyle='rgba(90,70,50,.55)';g.lineWidth=1.4;g.beginPath();
        g.moveTo(cx,cy);g.lineTo(best.lx,best.ly);g.stroke();
        g.fillStyle='rgba(255,253,244,.88)';g.beginPath();g.roundRect(best.r.x,best.r.y,best.r.w,best.r.h,7);g.fill();
        g.fillStyle='#3a3455';g.fillText(p.name,best.lx,best.ly+fs*.36);}
    }
  }
  const h=heroPos(),realm=realmNow();
  const hx=realm==='wild'?X(101):X(Math.max(-94,Math.min(94,h.x)));
  const hz=realm==='wild'?Z(3):Z(Math.max(-72,Math.min(72,h.z)));
  g.beginPath();g.arc(hx,hz,Math.max(6,W*.024),0,7);g.fillStyle='#fff';g.fill();
  g.strokeStyle='#e86a5a';g.lineWidth=3;g.stroke();
  g.fillStyle='#a83224';g.font='700 '+Math.max(11,big?W*.024:W*.032)+'px sans-serif';
  if(big)g.fillText(realm==='wild'?'你·野外':realm==='home'?'你·洞天':'你',hx,hz-Math.max(9,W*.035));
}
window.__drawTownMap=drawTownMap;
function poiListHtml(){
  const realm=realmNow();
  return '<div class="poiList">'+POI_DEFS.map(p=>
    '<button data-act="poi:'+p.id+'" class="'+(poiDist(p)<5&&realm==='town'?'is-here':'')+'">'+p.name+'</button>').join('')+'</div>';
}
function poiDetailHtml(){
  const p=POI_DEFS.find(p=>p.id===mapSel)||POI_DEFS[0],realm=realmNow();
  const where=realm==='wild'?'你现在在野外（东门外），回城先向西过护城河桥进东城门。'
    :realm==='home'?'你现在在养育洞天，归途阵回云津镇后按地图走。'
    :realm!=='town'?'你现在在'+(insideName||'室内')+'，出门后按地图走。'
    :'你现在在'+placeInfo().place+'，去「'+p.name+'」'+poiDir(p)+'。';
  return '<div class="poiDetail"><b>'+p.name+'</b> · '+p.desc+'<br>'+where+'</div>';
}
function growthEntries(){
  const out=[],now=Date.now();
  s.developments.forEach((p,pi)=>{
    if(p.type==='farm'){
      const byCrop={};
      (p.cells||[]).forEach(c=>{if(!c.crop)return;
        const hours=c.crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours;
        const pct=Math.min(1,(now-c.t0)/(hours*3600e3));
        (byCrop[c.crop]=byCrop[c.crop]||[]).push(pct)});
      for(const [crop,pcts] of Object.entries(byCrop)){
        const ready=pcts.filter(v=>v>=1).length;
        const hours=crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours;
        const avg=pcts.reduce((a,b)=>a+b,0)/pcts.length;
        const remain=ready===pcts.length?0:Math.ceil((1-Math.max(...pcts.filter(v=>v<1)))*hours*60);
        out.push({key:'farm'+pi+crop,label:(crop==='rice'?'🌾 粮食（稻）':'🌸 '+(CFG.seeds[crop]?.name||crop))+' ×'+pcts.length,
          pct:avg,ready,total:pcts.length,
          note:ready===pcts.length?'已成熟，可采摘':ready>0?ready+' 格已成熟，其余约 '+remain+' 分钟':'约 '+remain+' 分钟成熟'});
      }
    }
    if(p.type==='pond'&&p.fishT0){
      const pct=Math.min(1,(now-p.fishT0)/(CFG.growth.fishHours*3600e3));
      out.push({key:'pond'+pi,label:'🐟 鱼塘鱼苗',pct,ready:pct>=1?1:0,total:1,
        note:pct>=1?'鱼已成熟，可收获':'约 '+Math.ceil((1-pct)*CFG.growth.fishHours*60)+' 分钟成熟'});
    }
  });
  return out;
}
function growthPanel(){
  const es=growthEntries();
  let out='<h3>养成进度</h3>';
  if(!es.length)out+='<p class="note">还没有在长的作物/鱼苗。门前小田种粮食种子，植物店买花种子，鱼苗店买苗放鱼塘。</p>';
  for(const e of es)
    out+='<div class="growRow" data-grow="'+e.key+'"><div class="growHead"><span>'+e.label+'</span><span data-grow-note>'+e.note+' · '+Math.round(e.pct*100)+'%</span></div>'
      +'<div class="growBar'+(e.ready===e.total?' ready':'')+'"><i data-grow-fill style="width:'+Math.round(e.pct*100)+'%"></i></div></div>';
  const readyCells=s.developments.filter(p=>p.type==='farm')
    .flatMap(p=>p.cells||[]).filter(c=>c.crop&&Date.now()-c.t0>=(c.crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours)*3600e3).length;
  if(readyCells)out+='<p class="note">🌾 '+readyCells+' 格作物已成熟：靠近农田按 E 打开弹窗采摘。</p>';
  return out;
}
function cookPanel(){
  return '<h3>灶台 · 吃饭</h3><p class="note">粮食（稻谷）×'+(s.grain||0)+' · 饭食 ×'+s.meals+' 顿 · 鱼 ×'+s.fish
    +'。采摘粮食后回我的小家做饭吃饭（选择在灶台弹窗）。</p>'
    +'<button data-act="openkitchen">打开灶台 · 做饭/吃饭</button>';
}
let cooking=false;
async function cookMeal(){
  if(cooking)return;
  if(insideName!=='我的小家'){say('回我的小家进屋，到灶台再做饭');return}
  if(!(s.grain>0)){say('没有粮食，去门前小田采摘成熟的稻子');return}
  cooking=true;lock(true);render();
  const fx=$('cookFx');fx.hidden=false;$('cookFxText').textContent='做饭中 · 蒸汽腾腾…';
  world.cook&&world.cook();
  const fill=$('cookBarFill'),t0=Date.now();
  await new Promise(done=>{const tick=()=>{const u=Math.min(1,(Date.now()-t0)/3800);
    $('cookFxText').textContent=u<.25?'洗菜下锅 · 食材入锅…':u<.75?'灶台搅拌 · 蒸汽腾腾…':'掀盖盛饭 · 香气扑鼻…';
    fill.style.width=(u*100)+'%';if(u<1)setTimeout(tick,60);else done()};tick()});
  s.grain--;s.meals+=CFG.rewards.riceMeals;
  fx.hidden=true;cooking=false;lock(false);
  log('在小屋灶台做饭：粮食 -1，饭食 +'+CFG.rewards.riceMeals+' 顿（现有 '+s.meals+' 顿）。');
  say('饭做好了 · 饭食 ×'+s.meals+' 顿');save();render();openSceneDialog({kind:'kitchen'}); // 做饭后重开灶台弹窗，吃饭按钮即时可用
}
async function eatMeal(){
  if(cooking)return;
  if(!(s.meals>0)){say('没有饭食，先采摘粮食回屋做饭');return}
  cooking=true;lock(true);render();
  const fx=$('cookFx');fx.hidden=false;$('cookFxText').textContent='吃饭中 · 灵宠吃得香…';
  if(!(world.kitchen&&world.kitchen('eat')))world.feed&&world.feed();petSound(breeds[s.breed].kind,'happy');
  const fill=$('cookBarFill'),t0=Date.now();
  await new Promise(done=>{const tick=()=>{const u=Math.min(1,(Date.now()-t0)/3400);
    $('cookFxText').textContent=u<.5?'一起吃饭 · 慢慢吃，别着急…':'吃得香喷喷 · 好好吃饭哦';
    fill.style.width=(u*100)+'%';if(u<1)setTimeout(tick,60);else done()};tick()});
  s.meals--;healCurPet(12);addTrust(1);gain(8);
  fx.hidden=true;cooking=false;lock(false);
  log('吃饭：饭食 -1，灵宠血量恢复至 '+Math.ceil(curPetHp())+'/'+maxHp()+'，信任 +1，经验 +8。');
  say('吃饱了 · 血量 '+Math.ceil(curPetHp())+'/'+maxHp()+' · 信任 '+curTrust());save();render();openSceneDialog({kind:'kitchen'});
}
const MENU_TABS=[{id:'guide',name:'玩法说明'},{id:'status',name:'当前状态'},
  {id:'places',name:'重要地点'},{id:'indices',name:'城镇指数'},{id:'growth',name:'养成系统'}];
function systemSections(){
  const secs={};
  secs.status='<div class="sysSec"><h4>当前状态</h4><p>位置：<b>'+placeInfo().place+'</b> · 形象：<b>'
    +({heroF2:'女主角 · 月兔公主（固定形象）',heroF:'女主角 · 红衣（裁缝换装）',heroM:'男主角 · 道士'}[s.appearance]||s.appearance)
    +'</b> · 饭食 '+s.meals+' 顿 · 粮食 '+(s.grain||0)+' · 鱼 '+s.fish+' · 种子 '
    +Object.entries(CFG.seeds).map(([id,sd])=>sd.name+'×'+(s.seeds[id]||0)).join('、')
    +' · 鱼苗 '+Object.entries(CFG.fry).map(([id,f])=>f.name+'×'+(s.fryStock[id]||0)).join('、')+'</p>'
    +'<button data-dact="gender">切换男女形象 · 当前'+(s.gender==='女'?'女主角（月兔）':'男主角')+'</button></div>';
  secs.guide='<div class="sysSec"><h4>操作与核心循环</h4><ul>'
    +'<li><b>WASD/方向键</b>行走，<b>E</b>互动/进门/迎战恶徒，<b>Q</b>指挥灵宠拆建筑，<b>R</b>召唤/收回灵宠；站上台地/空中花园按 <b>E 或 V</b>登高观景；左键点动物轻抚，右键喂鱼；点右上角小地图展开大地图。</li>'
    +'<li><b>核心循环</b>：护镇剿匪与野外战斗赚灵钱、经验与镇民好感 → 种田/钓鱼/养鱼给灵宠补血涨攻击 → 买地皮扩田、挖鱼塘、建房 → 灵宠更强、镇子更安全、物价更稳。反过来拆房抢钱来钱快，但通胀涨、安全降、镇民讨厌你的灵宠，长期处处吃亏。</li>'
    +'<li><b>战斗</b>：任何战斗都是俯视角斗法——WASD 走位、鼠标瞄准、灵宠按属性喷射（青丘西西月牙刃/云团听听冰锥/奶糖布布火焰），<b>Space</b>放绝技（每 5 秒充能，就绪有横幅提醒）。被敌人碰到扣血，敌级越高波次与血量越多，高出 4 级极难取胜。战斗失败先看宠物喜欢度复活（见「指数」页），次数用完自动传回养育洞天休养。</li>'
    +'<li><button data-dact="onboarding">重看新手引导 · 欢迎来到听听和他的朋友的世界</button></li>'
    +'<li><b>撞到镇民</b>：他们会停下说话再绕道走，不会推你。喜欢度低时是抱怨（连撞 3 次还会动手），喜欢度高时变成夸你的灵宠、笑着让路——镇民对灵宠的态度看得见。</li></ul></div>';
  secs.places='<div class="sysSec"><h4>重要地点</h4><ul>'
    +'<li><b>南 · 我的小家</b>：推后门去后院，红叶池塘飞盘草坪；灶台做饭吃饭。</li>'
    +'<li><b>西 · 镇务悬赏</b>：'+(s.role==='巡捕'?'向执事接令，携宠缉拿山贼。':'向线人接头，携宠劫夺镖银。')+'</li>'
    +'<li><b>东 · 东城门/野外试炼</b>：直接走出东门过护城河流水桥，靠近草精/强盗开启俯视角斗法（WASD 走位、鼠标瞄准喷火、Space 绝技，每 5 秒充能）。对手等级越高波次越多，高出 4 级极难取胜。</li>'
    +'<li>带宠靠近货箱或任意房屋连续按 Q 拆毁得资产：<b>房子越大耐久越高、每击越慢、拆得越久</b>（货箱约 3 击，大客栈 20+ 击）；开始拆房附近镇民会吓跑喊报官，损毁越重巡捕来得越快、追得越久，巡捕到场会喊话追缉。</li></ul></div>';
  secs.indices='<div class="sysSec"><h4>城镇指数 · 安全 / 通胀 / 喜欢度（右侧进度条实时看）</h4><ul>'
    +'<li><b>🛡️ 安全指数</b>（当前 '+s.safety+' / 100）：代表云津镇的治安好坏。它和「恶徒威胁 '+Math.round(s.threat)+'%」是一体两面——威胁决定恶徒来犯的频率与概率，安全指数是镇民感受到的太平程度。击退袭镇恶徒（安全 +4、威胁 -6%）、剿灭野外强盗（安全 +5、威胁 -12%）会让镇子越来越太平、恶徒越来越少；你拆房（安全 -5）或恶徒偷窃得手（安全 -3）则治安变差。想少被打扰，就多护镇剿匪。</li>'
    +'<li><b>📈 通货膨胀指数</b>（当前 '+s.inflation+'，物价约 +'+Math.round((s.pricePenalty||0)*100)+'%）：代表镇上物价水平，直接乘在所有商店价格上（种子、鱼苗、药材、住店全涨）。你拆一栋房抢钱，通胀 +6、物价约涨 2.7%；恶徒偷窃得手通胀 +3。剿灭野外强盗可让通胀 -1 缓慢回落，侠名等级的折扣也能对冲一部分。拆房一时爽，之后买什么都贵——这就是代价。</li>'
    +'<li><b>💗 宠物喜欢度</b>（当前 '+loveLevel()+' / 30 级）：镇民有多喜欢你的灵宠。累积方式：击退袭镇恶徒 +25 点、剿灭野外强盗 +30 点、战胜野外灵兽 +10 点；扣减：你拆房 -30 点、恶徒偷窃得手 -8 点。等级越高升级所需点数越多（右侧进度条看距下一级）。</li>'
    +'<li><b>喜欢度有什么用</b>：①撞到镇民的对话从抱怨变成夸奖、笑着让路，10 级起连撞也不再动手；②战斗失败时镇民围上来给灵宠喂饭复活——喜欢度复活梯队（每日次数）：<b>5 级</b> 1 次复活 50% HP；<b>10 级</b> 1 次满血；<b>15 级</b> 2 次（满血、50%）；<b>20 级</b> 2 次满血；<b>25 级</b> 3 次（满血、满血、50%）；<b>30 级</b> 3 次满血。复活次数用完或不足 5 级，失败自动传回养育洞天休养（血量恢复到三成以上才能再召唤）。喜欢度越高，越不用怕打输。</li>'
    +'<li><b>😈 恶徒会干什么</b>：恶徒带灵宠潜入镇子，两种勾当——<b>拆房</b>：对着建筑一下下砸，耐久打空房子倒塌、工匠修复要等几十秒到几分钟，期间那家店/那户人家用不了；<b>偷窃</b>：得手就背着钱袋逃跑，直接扣你的灵钱并推高通胀。靠近恶徒按 E 迎战，击退有谢礼灵钱、经验、侠名，还涨安全与喜欢度；放任不管则安全、通胀、喜欢度一起变差。野外强盗同理，剿灭收益更高。</li></ul></div>';
  secs.growth='<div class="sysSec"><h4>养成系统 · 为什么要种田、做饭、钓鱼养鱼</h4><ul>'
    +'<li><b>🌾 为什么种田</b>：粮食是灵宠的口粮来源。植物店买稻种（'+CFG.seeds.rice.price+' 灵钱，'+CFG.growth.riceHours+' 小时成熟），种在自家农田（小家台面下方已有门前小田，买地皮可扩），成熟采摘得稻谷。花种子（牡丹/菊花/莲花，'+CFG.growth.flowerHours+' 小时开花）开花后吸引访客上门赠饭，采摘花朵还能卖钱涨侠名。农田弹窗可<b>一键收割</b>全部成熟作物；播种先选种子再逐个点空地格子。右侧「养成进度」看粮食/花草成长条与剩余时间。</li>'
    +'<li><b>🍳 为什么烧火做饭</b>：稻谷不能直接吃，要回小屋灶台做饭——1 份粮食做 '+CFG.rewards.riceMeals+' 顿饭（有蒸汽动画）。吃饭恢复灵宠血量 +12、信任 +1、经验 +8，是不用花钱买药/住店的回血手段：战斗打残了、药太贵时，靠自家田里的饭就能把血养回来。信任还会提升灵宠攻击（每点 +1%，上限 +50%）。</li>'
    +'<li><b>🎣 为什么钓鱼</b>：两条河每间隔两块绿地一个钓点（野外池塘也可钓），抛竿盯浮漂、沉漂震竿时窗口内按 E 收竿。鱼是灵宠最爱的食物：右键喂鱼信任 +2、血量 +8、<b>攻击永久 +'+CFG.rewards.fishAtkBonus+'%</b>（可叠加），还能卖给旧仓楼换钱。钓鱼是涨攻击最直接的日常。</li>'
    +'<li><b>🐟 为什么养鱼</b>：鱼苗店买鲤鱼苗/锦鲤苗，买地皮开发鱼塘后放苗，'+CFG.growth.fishHours+' 小时自动收获 '+CFG.rewards.fishCount+' 条鱼——不用守在河边，睡觉/打怪时鱼塘自己产鱼，喂宠涨攻击或卖钱都行。田管口粮、塘管攻击，两种地皮都值得扩。</li>'
    +'<li><b>🏡 地皮与房子</b>：每块地皮是 1/4 绿地，可开发农田/鱼塘/民房/小别墅；四块相邻凑整块绿地可建四合院，在售四合院豪宅也可直接购买。门前小田就在小家台面下方；想扩田/挖塘，去镇上买地皮开发。</li>'
    +'<li><b>🌌 后院与三宠</b>：进屋推后门去小家后院，灵宠在后院休养自动恢复 HP 与修为（离线也结算，上限 24 小时；所选宠血量低于三成不能召唤，可换健康的宠）。<b>三宠血量独立不共享</b>：战斗扣血只扣出战宠、休息只回休养宠、切换各自保留；等级/经验共享，信任度按宠（右侧菜单信任度条显示当前宠）。三只灵宠全解锁，后院弹窗选随行：🌙青丘西西·月牙刃 / ❄️云团听听·冰锥 / 🔥奶糖布布·火焰；后院另有一只小熊猫陪伴，不可选作出战。女主固定月兔形象，红衣去云裳裁缝店找沈掌柜换装。</li></ul></div>';
  return secs;
}
function systemHtml(tab){
  if(!MENU_TABS.some(t=>t.id===tab))tab='guide';
  const secs=systemSections();
  return '<div class="menuTabs" role="tablist">'+MENU_TABS.map(t=>
    '<button role="tab" data-dact="systab:'+t.id+'" class="'+(t.id===tab?'active':'')+'" aria-selected="'+(t.id===tab)+'">'+t.name+'</button>').join('')
    +'</div><div class="menuTabBody">'+secs[tab]+'</div>';
}
/* ===== 第31轮 商店弹窗：所有可购买/互动选择进游戏 UI 弹窗（宣纸木框同购买/换衣），
   右侧菜单只留状态/成长进度/入口。掌柜交谈（E）或右侧入口按钮打开。 ===== */
const SHOP_BY_INSIDE={'百草药房':'pharmacy','植物店':'plant','鱼苗店':'fish',
  '云来客栈':'inn','听雨茶堂':'tea','旧仓楼':'warehouse','织锦坊':'workshop'};
const SHOP_TITLES={pharmacy:'百草药房 · 药材',plant:'植物店 · 种子',fish:'鱼苗店 · 鱼苗',
  inn:'云来客栈 · 住店餐饮',tea:'听雨茶堂 · 茶点',warehouse:'旧仓楼 · 买卖',
  workshop:'织锦坊 · 织物',homeShop:'洞天坊市'};
function shopItems(id){
  const it=(key,name,desc,cost,actLabel,disabled,icon)=>({key,name,desc,cost,actLabel,disabled:!!disabled,icon:icon||'land'});
  if(id==='pharmacy')return [
    ...HERBS.map(h=>it('buy:'+h.id,h.name,'恢复 '+(h.heal>900?'全部':h.heal)+' 血量 · 库存 '+(s.herbs[h.id]||0),price(h.price),'购买',false,'farm')),
    ...HERBS.map(h=>it('use:'+h.id,'喂'+h.name,'给灵宠吃药恢复血量 · 库存 '+(s.herbs[h.id]||0),0,'喂食',!(s.herbs[h.id]>0)||curPetHp()>=maxHp(),'farm'))];
  if(id==='plant')return Object.entries(CFG.seeds).map(([sid,sd])=>
    it('buyseed:'+sid,sd.name,(sid==='rice'?'粮食种子 · '+CFG.growth.riceHours+' 小时成熟，采摘回屋做饭'
      :'花种子 · '+CFG.growth.flowerHours+' 小时开花，吸引访客/采摘卖钱')+' · 库存 '+(s.seeds[sid]||0),
      price(sd.price),'购买',false,sid==='rice'?'farm':'pond'));
  if(id==='fish')return Object.entries(CFG.fry).map(([fid,f])=>
    it('buyfry:'+fid,f.name,'鱼苗 · 放入自家鱼塘 '+CFG.growth.fishHours+' 小时收获 '+CFG.rewards.fishCount+' 条鱼 · 库存 '+(s.fryStock[fid]||0),
      price(f.price),'购买',false,'pond'));
  if(id==='inn')return [
    it('inn:rest','住店休息','灵宠血量回满（现 '+Math.ceil(curPetHp())+'/'+maxHp()+'）',price(30),'住店',curPetHp()>=maxHp(),'house1'),
    it('inn:meal','客栈饭食','打包一顿饭食（现有 '+s.meals+' 顿）',price(18),'购买',false,'house1'),
    it('inn:soup','灵鱼汤','喂灵宠：血量 +10 · 信任 +2',price(25),'喂食',false,'pond')];
  if(id==='tea')return [
    it('tea:cup','听雨清茶','品茶静心：经验 +6 · 信任 +1',price(12),'品茶',false,'pond'),
    it('tea:snack','茶点一盒','打包一顿饭食（现有 '+s.meals+' 顿）',price(20),'购买',false,'farm'),
    it('tea:flower','花茶雅集','以花会友：侠名 +3 · 经验 +10',price(28),'参加',false,'farm')];
  if(id==='warehouse')return [
    it('wh:sellfish','出售灵溪鱼','卖一条鱼给仓楼（现有鱼 ×'+s.fish+'）',0,'出售 +8',!(s.fish>0),'pond'),
    it('wh:sellgrain','出售粮食','卖一份稻谷（现有粮食 ×'+(s.grain||0)+'）',0,'出售 +10',!(s.grain>0),'farm'),
    it('wh:food',goods.food.name,goods.food.desc,price(goods.food.price),'购买',false,'farm'),
    it('wh:stone',goods.stone.name,goods.stone.desc,price(goods.stone.price),'购买',false,'land')];
  if(id==='workshop')return [
    it('ws:toy',goods.toy.name,s.toy?'已布置在洞天':goods.toy.desc,price(goods.toy.price),'购买',s.toy,'land'),
    it('ws:scarf','云锦围巾','给灵宠围上：信任 +3',price(40),'购买',false,'siheyuan'),
    it('ws:embroider','定制刺绣','绣一幅云津风物：侠名 +5 · 经验 +12',price(60),'定制',false,'siheyuan')];
  if(id==='homeShop')return [
    ...Object.entries(goods).map(([gid,g])=>
      it('home:'+gid,g.name,g.desc,s[gid]===true?0:price(g.price),s[gid]===true?'已布置':'购买',s[gid]===true,'land')),
    ...wards.map((w,i)=>it('home:ward'+i,w.name,'洞天护符 · 守护 '+w.seconds+' 秒，阻止来客与巡捕',price(w.price),'购买',false,'siheyuan'))];
  return [];
}
function buyShopItem(shopId,key){
  const item=shopItems(shopId).find(i=>i.key===key);
  if(!item||item.disabled)return false;
  if(item.cost>0&&s.money<item.cost){say('灵钱不足，还差 '+(item.cost-s.money));return false}
  if(item.cost>0)s.money-=item.cost;
  const [cmd,arg]=key.split(':');
  if(cmd==='buy'){s.herbs[arg]=(s.herbs[arg]||0)+1}
  else if(cmd==='use'){const h=HERBS.find(x=>x.id===arg);s.herbs[arg]--;
    healCurPet(h.heal);world.feed()}
  else if(cmd==='buyseed'){s.seeds[arg]=(s.seeds[arg]||0)+1}
  else if(cmd==='buyfry'){s.fryStock[arg]=(s.fryStock[arg]||0)+1}
  else if(key==='inn:rest'){setCurPetHp(maxHp())}
  else if(key==='inn:meal'||key==='tea:snack'){s.meals++}
  else if(key==='inn:soup'){healCurPet(10);addTrust(2);world.feed()}
  else if(key==='tea:cup'){gain(6);addTrust(1)}
  else if(key==='tea:flower'){s.reputation+=3;gain(10)}
  else if(key==='wh:sellfish'){s.fish--;s.money+=8}
  else if(key==='wh:sellgrain'){s.grain--;s.money+=10}
  else if(key==='wh:food'){world.feed();gain(Math.round(18*mult()))}
  else if(key==='wh:stone'){gain(Math.round(48*mult()))}
  else if(key==='ws:toy'){s.toy=true}
  else if(key==='ws:scarf'){addTrust(3);world.pat&&world.pat('wiggle')}
  else if(key==='ws:embroider'){s.reputation+=5;gain(12)}
  else if(cmd==='home'&&arg.startsWith('ward')){
    const w=wards[Number(arg.slice(4))];
    s.wardUntil=Math.max(Date.now(),s.wardUntil)+1000*w.seconds;surveillance&&surveillance()}
  else if(cmd==='home'){const g=goods[arg];
    if(arg==='toy'||arg==='lake')s[arg]=true;
    else{world.feed();gain(Math.round((arg==='food'?18:48)*mult()))}}
  log('在'+(SHOP_TITLES[shopId]||'商店')+'：'+item.name+(item.cost?'（-'+item.cost+' 灵钱）':'')+'。');
  say(item.name+' · 已完成');
  world.sync&&world.sync(s);save();render();renderSceneDialog();
  return true;
}
function shopDialogHtml(shopId){
  const intro={pharmacy:breeds[s.breed].name+'血量 '+Math.ceil(curPetHp())+'/'+maxHp()+'（跨战斗保留）。买药与喂药都在此选择。',
    plant:'沈老板：「在忙也要好好吃饭哦，记得去江边钓鱼'+(breeds[s.breed].kind==='dog'?'给听听吃':'炖汤喝')+'。」<b>粮食种子</b>种出稻谷回屋做饭；<b>花种子</b>开花吸引访客、采摘卖钱。',
    fish:'买苗后靠近自家鱼塘按 E 放苗；还没有鱼塘先买地皮开发鱼塘（镇上网格/在售地皮可购）。',
    inn:'住店恢复、打包饭食、灵鱼汤喂宠。',tea:'品茶静心，茶点打包带走。',
    warehouse:'出售鱼/粮食换灵钱，也可买灵果灵石。',workshop:'织物布置洞天、围巾哄灵宠。',
    homeShop:'洞天布置提升成长倍率，护符阻止来客与巡捕。'}[shopId]||'';
  return dlgMeta(intro)
    +'<div class="grid dlgGrid">'+shopItems(shopId).map(i=>
      dcard('shopbuy:'+i.key,{icon:i.icon,name:i.name,desc:i.desc,
        cost:i.cost>0?i.cost:null,actLabel:i.actLabel,disabled:i.disabled})).join('')+'</div>';
}
function kitchenHtml(){
  const atHome=insideName==='我的小家';
  return dlgMeta('粮食（稻谷）×'+(s.grain||0)+' · 饭食 ×'+s.meals+' 顿 · 鱼 ×'+s.fish
      +'。1 份粮食做 '+CFG.rewards.riceMeals+' 顿饭，吃饭恢复灵宠血量、信任与经验。')
    +'<div class="grid dlgGrid">'
    +dcard('cook',{icon:'farm',name:'做饭',desc:atHome?'在小屋灶台蒸饭，蒸汽腾腾':'先回我的小家进屋再做饭',actLabel:'开火做饭',disabled:!atHome||!(s.grain>0)||cooking})
    +dcard('eat',{icon:'house1',name:'吃饭',desc:'和灵宠一起吃饭：血量 +12 · 信任 +1 · 经验 +8',actLabel:'开饭',disabled:!(s.meals>0)||cooking})
    +dcard('feedfish',{icon:'pond',name:'做烤鱼喂灵宠',desc:'鱼 ×'+s.fish+' · 信任 +2 · 血量 +8 · 攻击加成',actLabel:'烤鱼',disabled:!(s.fish>0)})
    +'</div>';
}
function farmManageHtml(dev){
  const __pi=s.developments.indexOf(dev);if(farmSel.plot!==__pi)farmSel={plot:__pi,cells:new Set(),seed:null}; /* 弹窗打开即绑定地块，未点选格子也可直接播种/采摘全部 */
  const pi=s.developments.indexOf(dev);
  if(dev.type==='farm'){
    const mature=dev.cells.filter(c=>c.crop&&Date.now()-c.t0>=(c.crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours)*3600e3).length;
    const matureAll=s.developments.filter(p=>p.type==='farm').reduce((n,p)=>n+p.cells.filter(c=>c.crop&&Date.now()-c.t0>=(c.crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours)*3600e3).length,0);
    let out='<p class="dlgIntro"><b>一键收割</b>自动收走全部成熟作物（未成熟不动）。<b>播种</b>：先点下方种子，再逐个点空地格子播种，一格一粒。</p>'
      +(farmSel.seed?'<p class="dlgHint dlgHint--ready">🌱 正在播种「'+CFG.seeds[farmSel.seed].name+'」（库存 '+(s.seeds[farmSel.seed]||0)+'）：逐个点空地格子，再点种子卡取消。</p>':'')
      +'<div class="farmCells">';
    dev.cells.forEach((c,ci)=>{
      const hours=c.crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours;
      const pct=c.crop?Math.min(1,(Date.now()-c.t0)/(hours*3600e3)):0;
      const label=!c.crop?(farmSel.seed?'＋ 点此播种':'空地'):pct>=1?(c.crop==='rice'?'🌾成熟':{peony:'🌸牡丹',chrys:'🌼菊花',lotus:'🪷莲花'}[c.crop]||'🌸成熟')
        :({rice:'🌱稻',peony:'🌱牡丹',chrys:'🌱菊',lotus:'🌱莲'}[c.crop]||'🌱')+' '+Math.round(pct*100)+'%';
      out+='<button data-dact="farmcell:'+pi+':'+ci+'" class="farmCell'+(!c.crop&&farmSel.seed?' sowable':'')+(pct>=1?' ripe':'')+'"'
        +(farmSel.plot===pi&&farmSel.cells.has(ci)?' style="border-color:#c98a2e;background:#fbeec4"':'')+'>'+label+'</button>';
    });
    out+='</div><div class="grid dlgGrid">'
      +dcard('harvestall',{icon:'farm',name:'一键收割',desc:'自动收全部农田成熟作物 ×'+matureAll+'（本田 '+mature+'），未成熟保留',actLabel:'一键收割',disabled:!matureAll,tag:matureAll?'可收 '+matureAll:'暂无成熟',tagGold:!!matureAll})
      +Object.entries(CFG.seeds).map(([id,sd])=>
        dcard('plant:'+id,{icon:'farm',name:(farmSel.seed===id?'✓ 播种中 · ':'选种子 · ')+sd.name,desc:'库存 '+(s.seeds[id]||0)+' · '+(id==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours)+'小时成熟 · 选后逐格点空地',actLabel:farmSel.seed===id?'取消播种':'选取种子',disabled:!(s.seeds[id]>0)&&farmSel.seed!==id})).join('')
      +dcard('clearcrop',{icon:'land',name:'清除选中',desc:'先点作物格选中，再清除换种',actLabel:'清除'})
      +'</div>';
    return out;
  }
  if(dev.type==='pond'){
    const ready=dev.fishT0&&Date.now()-dev.fishT0>=CFG.growth.fishHours*3600e3;
    const pct=dev.fishT0?Math.min(1,(Date.now()-dev.fishT0)/(CFG.growth.fishHours*3600e3)):0;
    return '<p class="dlgIntro">'+(dev.fishT0?(ready?'鱼已成熟，可收获 '+CFG.rewards.fishCount+' 条':'鱼苗成长中 '+Math.round(pct*100)+'%…'):'空塘，去鱼苗店买苗放入')+'</p>'
      +'<div class="grid dlgGrid">'
      +Object.entries(CFG.fry).map(([id,f])=>
        dcard('stock:'+pi+':'+id,{icon:'pond',name:'放'+f.name,desc:'库存 '+(s.fryStock[id]||0)+' · '+CFG.growth.fishHours+'小时收获',actLabel:'放苗',disabled:!(s.fryStock[id]>0)||!!dev.fishT0})).join('')
      +dcard('harvestfish:'+pi,{icon:'pond',name:'收获鱼',desc:'得 '+CFG.rewards.fishCount+' 条鱼喂宠',actLabel:'收获',disabled:!ready})
      +'</div>';
  }
  return '';
}
function gridPanel(){
  const owned=PARCEL_DEFS.filter(p=>s.parcels[p.id]?.owned).length;
  const devs=s.developments.map(p=>DEV_NAMES[p.type]+(p.starter?'（门前小田）':'')).join('、')||'暂无';
  return '<h3>我的产业</h3><p class="note">饭食 '+s.meals+' 顿 · 粮食 '+(s.grain||0)
    +' · 鱼攻击加成 +'+s.fishBonus.toFixed(1)+'%<br>地皮 '+owned+' / '+PARCEL_DEFS.length+' 块（每块 1/4 绿地）'
    +(s.mansionOwned?' · 在售四合院豪宅已购':'')
    +'<br>已开发：'+devs
    +'<br>购买/开发/播种/采摘/放苗选择都在游戏弹窗：靠近地皮或农田、鱼塘按 E。</p>';
}
function harvestAll(){
  let grain=0,flowers=0;
  for(const p of s.developments){if(p.type!=='farm')continue;
    (p.cells||[]).forEach((c,ci)=>{if(!c.crop)return;
      const hours=c.crop==='rice'?CFG.growth.riceHours:CFG.growth.flowerHours;
      if(Date.now()-c.t0<hours*3600e3)return;
      if(c.crop==='rice')grain++;else flowers++;
      p.cells[ci]={crop:null,t0:0}});
    world?.setDevelopment(p);}
  if(grain)s.grain=(s.grain||0)+grain;
  if(flowers){s.money+=flowers*15;s.reputation+=flowers*2}
  if(grain||flowers)log('采摘全部成熟作物：粮食 +'+grain+' 份'+(flowers?'，花 ×'+flowers+' 卖 +'+(flowers*15)+' 灵钱':'')+'。回小屋做饭吃饭。');
  say(grain||flowers?'一键收割完成'+(grain?' · 粮食 +'+grain+'（回屋做饭）':'')+(flowers?' · 花 ×'+flowers:''):'暂无成熟作物，看右侧成长进度');
  syncLegacyParcels();save();render();return grain+flowers;
}
function farmAction(act){
  const [cmd,a,b]=act.split(':');
  const refreshDev=p=>{world?.setDevelopment(p);syncLegacyParcels()};
  if(cmd==='harvestall'){harvestAll();return true}
  if(cmd==='farmcell'){const pi=+a,ci=+b,p=s.developments[pi];if(!p)return true;
    if(farmSel.seed&&p.type==='farm'){ // 选种后逐格播种：一格一粒，库存用完自动退出
      const seed=farmSel.seed;
      if(p.cells[ci].crop){say('这格已有作物，点空地格子播种');return true}
      if(!(s.seeds[seed]>0)){farmSel.seed=null;say('种子用完了，去植物店再买');render();return true}
      s.seeds[seed]--;p.cells[ci]={crop:seed,t0:Date.now()};
      say('已播种 '+CFG.seeds[seed].name+'（库存 '+(s.seeds[seed]||0)+'，继续点空地格子）');
      if(!(s.seeds[seed]>0))farmSel.seed=null;
      refreshDev(p);save();render();return true}
    if(farmSel.plot!==pi){farmSel={plot:pi,cells:new Set([ci]),seed:null}}
    else farmSel.cells.has(ci)?farmSel.cells.delete(ci):farmSel.cells.add(ci);
    render();return true}
  if(cmd==='plant'){const p=s.developments[farmSel.plot];if(!p)return true;
    if(farmSel.seed===a){farmSel.seed=null;say('已取消播种');render();return true}
    if(!(s.seeds[a]>0)){say('没有'+(CFG.seeds[a]?.name||a)+'，去植物店买种子');return true}
    farmSel.seed=a;say('已选种子「'+CFG.seeds[a].name+'」，逐个点空地格子播种');
    render();return true}
  if(cmd==='harvest'){harvestAll();return true} // 兼容旧入口：一键收成熟
  if(cmd==='clearcrop'){const p=s.developments[farmSel.plot];if(!p)return true;
    for(const ci of farmSel.cells)p.cells[ci]={crop:null,t0:0};
    farmSel.cells.clear();refreshDev(p);save();render();return true}
  if(cmd==='buyseed'){const sd=CFG.seeds[a];if(s.money<price(sd.price))return true;
    s.money-=price(sd.price);s.seeds[a]=(s.seeds[a]||0)+1;save();render();return true}
  if(cmd==='buyfry'){const f=CFG.fry[a];if(s.money<price(f.price))return true;
    s.money-=price(f.price);s.fryStock[a]=(s.fryStock[a]||0)+1;save();render();return true}
  if(cmd==='stock'){const p=s.developments[+a];if(!p||!(s.fryStock[b]>0))return true;
    s.fryStock[b]--;p.fishT0=Date.now();refreshDev(p);save();render();return true}
  if(cmd==='harvestfish'){const p=s.developments[+a];if(!p)return true;
    s.fish+=CFG.rewards.fishCount;p.fishT0=0;say('收获 '+CFG.rewards.fishCount+' 条鱼');refreshDev(p);save();render();return true}
  return false;
}
/* 成长/地点 tick：地点标签随 realm/位置更新，进度条原地刷新不重渲染按钮；
   作物/鱼苗跨过成熟线时提醒一次并刷新 3D 作物视觉。 */

/* ===== 第47轮 新手引导（首次进入触发，可跳过、可在玩法菜单重看）=====
   分镜：欢迎页→①女主+听听东门入城沿银杏大道步行→②西湖赏景
   ③全镇鸟瞰（箫+飞鸟+孩童笑声）→④NPC 对话里的关心→⑤战斗展示
   →⑥养成展示（种田/钓鱼/喂宠/后院）→交玩家操作。跳过/完成都记
   s.onboarded 存档，旧存档玩家不打扰（hadSave 直接标记）。 */
let onboarding=null;
const ONBOARD_NPC_LINES=[
  {who:'沈老板 · 粮食花草店',line:'在忙也要好好吃饭哦，记得去江边钓鱼给听听吃。'},
  {who:'李大夫 · 百草药房',line:'是药三分毒，还是要好好照顾自己，好好吃饭哦。'},
  {who:'街坊',line:'哎呀听听来啦，今天精神真好。累了就去湖心亭坐坐，听听趴在脚边，什么烦恼都没了。'}];
function onboardingEl(){
  let el=$('onboarding');
  if(el)return el;
  el=document.createElement('div');el.id='onboarding';el.hidden=true;
  el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');
  el.setAttribute('aria-label','新手引导');
  (document.querySelector('.scene')||document.body).appendChild(el);
  el.addEventListener('click',e=>{
    const act=e.target.closest('button')?.dataset.ob;
    if(!act||!onboarding)return;
    if(act==='skip')finishOnboarding(true);
    else if(act==='next')onboardingNext();
    else if(act==='npc-next')onboardingNpcNext();
    else if(act==='tour-skip'){if(world&&world.endVista)world.endVista(true)}
    else if(act==='walk-skip'){if(world&&world.endIntroWalk)world.endIntroWalk()}
    else if(act==='done')finishOnboarding(false);
  });
  return el;
}
function onboardingDots(step){
  return '<div class="obDots" aria-hidden="true">'+[0,1,2,3,4,5].map(i=>
    '<i class="'+(i===step?'on':i<step?'done':'')+'"></i>').join('')+'</div>';
}
function renderOnboarding(){
  if(!onboarding)return;
  const el=onboardingEl(),step=onboarding.step;
  el.hidden=false;
  el.className=step===0?'obWelcome':'obCardMode';
  const skip='<button class="obSkip" data-ob="skip" type="button">跳过引导 ✕</button>';
  if(step===0){
    el.innerHTML='<div class="obVeil"><div class="obWelcomeCard">'+skip
      +'<div class="obKicker">山 海 灵 境</div>'
      +'<h2>欢迎来到听听和他的朋友的世界</h2>'
      +'<p>听听已经在门口等你啦。它想带你看看它生活的小镇：<br>樱花河岸、银杏大道、西湖湖心亭，还有它的小家和后院。</p>'
      +'<p class="obSoft">不赶时间，陪听听慢慢逛，慢慢生活。</p>'
      +onboardingDots(0)
      +'<button class="obPrimary" data-ob="next" type="button">跟着听听逛逛 →</button>'
      +'</div></div>';
  }else if(step===1){
    el.innerHTML='<div class="obCard">'+skip+onboardingDots(1)
      +'<h3>从东城门回家</h3><p>你和听听沿着银杏大道往镇里走，<br>它走在前面，时不时回头看看你有没有跟上。</p>'
      +'<button class="obPrimary" data-ob="walk-skip" type="button">跳过动画 →</button></div>';
  }else if(step===2){
    el.innerHTML='<div class="obCard">'+skip+onboardingDots(2)
      +'<h3>西湖赏景 · 全镇鸟瞰</h3><p>先去西湖边坐坐，再飞高看看整座云津镇——<br>樱花河、银杏大道、小家，都在脚下。</p>'
      +'<button class="obPrimary" data-ob="tour-skip" type="button">跳过动画 →</button></div>';
  }else if(step===3){
    const item=ONBOARD_NPC_LINES[onboarding.npcIdx];
    el.innerHTML='<div class="obCard">'+skip+onboardingDots(3)
      +'<h3>镇上的人，都认得听听</h3>'
      +'<div class="obTalk"><b>'+item.who+'</b><p>「'+item.line+'」</p></div>'
      +'<p class="obSoft">听听在镇上人缘可好了。走近镇民按 E，就能听他们说话——好好吃饭这件事，他们会一直提醒你。</p>'
      +'<button class="obPrimary" data-ob="npc-next" type="button">'
      +(onboarding.npcIdx<ONBOARD_NPC_LINES.length-1?'下一句 →':'知道了 →')+'</button></div>';
  }else if(step===4){
    el.innerHTML='<div class="obCard">'+skip+onboardingDots(4)
      +'<h3>战斗展示：听听陪你一起护着小镇</h3>'
      +'<div class="obShow obShowBattle" aria-hidden="true"><span class="obHero">🧍‍♀️</span>'
      +'<span class="obPet">🐶</span><span class="obIce">❄️❄️❄️</span>'
      +'<span class="obFoe">👹</span><span class="obAoe"></span></div>'
      +'<ul class="obList">'
      +'<li><b>WASD</b> 走位，<b>鼠标</b>瞄准，听听在你身边喷冰锥 ❄️ 护着你</li>'
      +'<li><b>Space</b> 放绝技，每 5 秒充能，就绪有横幅提醒</li>'
      +'<li><b>Q</b> 指挥灵宠攻击，<b>R</b> 召唤/收回，<b>E</b> 互动进门</li>'
      +'<li>打输了不怕：镇民喜欢听听，会围上来喂饭复活；实在不行就带它回后院休息</li></ul>'
      +'<button class="obPrimary" data-ob="next" type="button">继续 →</button></div>';
  }else if(step===5){
    el.innerHTML='<div class="obCard">'+skip+onboardingDots(5)
      +'<h3>养成展示：陪听听把日子过得热气腾腾</h3>'
      +'<div class="obShow obShowGrow" aria-hidden="true"><span>🌾</span><i>→</i><span>🍳</span><i>→</i>'
      +'<span>🍚</span><i>·</i><span>🎣</span><i>→</i><span>🐟</span><i>→</i><span>🐶💗</span>'
      +'<i>·</i><span>🥏</span></div>'
      +'<ul class="obList">'
      +'<li>🌾 <b>种田</b>：小家门前小田种稻，成熟采摘回屋做饭，和听听一起吃饭</li>'
      +'<li>🎣 <b>钓鱼养鱼</b>：河边钓点钓鱼、门前鱼塘放苗，鱼喂听听涨信任与攻击</li>'
      +'<li>🐾 <b>喂宠陪伴</b>：左键轻抚、右键喂鱼；三只灵宠在后院选带出门</li>'
      +'<li>🏡 <b>小家后院</b>：进屋推后门就是后院，飞盘只和听听玩；它累了就在那儿休养，你陪着它</li></ul>'
      +'<button class="obPrimary" data-ob="done" type="button">开始生活 🌸</button></div>';
  }
  const primary=el.querySelector('.obPrimary');
  if(primary)primary.focus({preventScroll:true});
}
function onboardingNext(){
  if(!onboarding)return;
  if(onboarding.step===0){ // ① 东门入城步行 → ②③ 西湖/鸟瞰巡游 → ④ NPC 关心
    onboarding.step=1;renderOnboarding();
    const toTour=()=>{
      if(!onboarding||onboarding.step!==1)return;
      onboarding.step=2;renderOnboarding();
      const started=world&&world.startIntroTour&&world.startIntroTour(()=>{
        if(onboarding&&onboarding.step===2){onboarding.step=3;onboarding.npcIdx=0;
          renderOnboarding();say(ONBOARD_NPC_LINES[0].line,4200)}});
      if(!started){onboarding.step=3;onboarding.npcIdx=0;renderOnboarding()}
    };
    const walked=world&&world.startIntroWalk&&world.startIntroWalk(toTour);
    if(!walked)toTour();
  }else if(onboarding.step<5){onboarding.step++;renderOnboarding()}
}
function onboardingNpcNext(){
  if(!onboarding||onboarding.step!==3)return;
  if(onboarding.npcIdx<ONBOARD_NPC_LINES.length-1){
    onboarding.npcIdx++;renderOnboarding();
    say(ONBOARD_NPC_LINES[onboarding.npcIdx].line,4200);
  }else{onboarding.step=4;renderOnboarding()}
}
function finishOnboarding(skipped){
  if(!onboarding)return;
  const wasStep=onboarding.step;
  onboarding=null; // 先清状态，动画回调不再推进步骤
  if(world&&world.introWalkActive&&world.endIntroWalk)world.endIntroWalk();
  if(world&&world.vistaActive&&world.endVista)world.endVista(false); // 立即收尾，相机交还玩家
  onboarding={step:wasStep}; // 恢复供下方统一收尾（回调已因 step 不匹配被挡）
  onboarding=null;
  const el=$('onboarding');if(el){el.hidden=true;el.innerHTML=''}
  s.onboarded=1;
  if(world&&world.resume)world.resume({x:0,y:0,z:10},'town'); // 交玩家操作：广场出发，听听随行
  save();render();
  if(!skipped){log('新手引导完成：欢迎来到听听和他的朋友的世界。');
    say('欢迎回家。听听摇着尾巴等你一起逛呢 🌸',3600)}
}
function startOnboarding(replay){
  if(onboarding||!world)return false;
  if(world.zoneName&&world.zoneName()!=='town'&&world.resume)world.resume({x:0,y:0,z:10},'town');
  onboarding={step:0,npcIdx:0,replay:!!replay};
  renderOnboarding();
  return true;
}
window.addEventListener('keydown',e=>{
  if(!onboarding)return;
  const k=e.key.toLowerCase();
  if(onboarding.step<=2&&onboarding.step>=1&&['e','v','escape','enter',' '].includes(k))return; // 入城/巡游跳过键放行给 scene
  if(k==='escape'){e.preventDefault();e.stopPropagation();finishOnboarding(true);return}
  if(e.target&&e.target.tagName==='BUTTON'&&(k==='enter'||k===' '))return;
  if(['w','a','s','d','e','q','r','arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)){
    e.preventDefault();e.stopPropagation()}
},true);

const matureNotified=new Set();
setInterval(()=>{
  if(!world||fight)return;
  updatePlaceLabel();
  for(const e of growthEntries()){
    const row=document.querySelector('[data-grow="'+e.key+'"]');
    if(row){const fill=row.querySelector('[data-grow-fill]'),note=row.querySelector('[data-grow-note]');
      if(fill)fill.style.width=Math.round(e.pct*100)+'%';
      if(note)note.textContent=e.note+' · '+Math.round(e.pct*100)+'%';
      row.querySelector('.growBar')?.classList.toggle('ready',e.ready===e.total);}
    if(e.ready>0&&!matureNotified.has(e.key+e.ready)){
      matureNotified.add(e.key+e.ready);
      say('🌾 '+e.label+' 已成熟，右侧采摘后回屋做饭');
      for(const p of s.developments)if(p.type==='farm'||p.type==='pond')world.setDevelopment&&world.setDevelopment(p);
      render();
    }
  }
  drawTownMap($('map'),false);
},1000);
/* 花田访客：花越多越容易来，随机 NPC 现身赠饭（与种田平衡） */
setInterval(()=>{
  const flowers=s.developments.filter(p=>p.type==='farm').flatMap(p=>p.cells)
    .filter(c=>c.crop&&c.crop!=='rice'&&Date.now()-c.t0>=CFG.growth.flowerHours*3600e3).length;
  if(flowers>0&&Math.random()<Math.min(.6,flowers*CFG.rewards.visitorMealChance/4)){
    s.meals+=1;log('花田吸引访客来访，赠送 1 顿饭（现有 '+s.meals+' 顿）。');
    world.visitor&&world.visitor();save();render();
  }
},120000);

(async function launch(){try{
 if(typeof Room!=='undefined')await Room.enter();
 world=createRealm($('art'),{near:context,command:k=>k==='e'?interact():k==='q'?demolish():summon(),
 threat(){return s.threat},loveLevel:()=>loveLevel(),petName:()=>breeds[s.breed].name,petClicked(){feedFish()},feedOwn(){feedFish()},petAnimal(own,kind){petSound(kind==='ember'?'fox':kind,'happy');say(own?'轻抚'+breeds[s.breed].name+'，它开心地蹭了蹭你':'小动物被你摸得眯起了眼睛')},
 npcLine(name){
   // 温情台词池：镇民随口的关心（时段/状态感知，克制自然，约四成概率）
   if(Math.random()<.42){
     const h=new Date().getHours(),pet=breeds[s.breed].name;
     const warm=[];
     if(h<10)warm.push('早啊，吃过早饭没？热乎的才养人。','清晨河边樱花最美，带'+pet+'去走走吧。');
     else if(h<14)warm.push('晌午了，该吃饭啦，别光顾着忙。','太阳正好，陪'+pet+'在银杏大道晒晒太阳吧。');
     else if(h<18)warm.push('下午风凉，去西湖堤湖心亭坐坐，看看飞鸟。','江边钓鱼的人多，给'+pet+'钓条鲜的吧。');
     else warm.push('天黑了早点回家，'+pet+'也该歇歇了。','夜里湖心亭的灯最暖，坐一会儿再走也不迟。');
     if(breeds[s.breed].kind==='dog')warm.push('哎呀，听听来啦，今天精神真好，尾巴摇得像小扇子。',
       '听听年纪大了，走路慢慢的，咱们也陪它慢慢走。',
       '累了就去湖心亭休息，听听趴在脚边，什么烦恼都没了。');
     warm.push('樱花树下许个愿吧，云津镇的樱花很灵的。',
       '好好吃饭，热爱生活，日子一天天就亮起来了。',
       pet+'陪你散步的样子，看着就让人安心。',
       '沈路人说得对：饭要一口口吃，路要一步步走。',
       '累了就去湖心亭休息，'+pet+'趴在脚边，什么烦恼都没了。');
     if(curPetHp()<maxHp()*.5)warm.push(pet+'看着有点累，回家吃顿热饭、睡一觉就好。');
     if(!(s.meals>0))warm.push('家里没饭食了吧？去沈老板那儿买点稻种，种下去就有盼头。');
     return warm[Math.floor(Math.random()*warm.length)];
   }
   if(s.demolished>0&&Math.random()<.6)return '听说有人拆了镇上的房子，物价都涨了 '+Math.round(s.pricePenalty*100)+'%……';
   if(s.kills>=5)return '大侠！你已剿灭 '+s.kills+' 名恶徒，云津镇安宁多了。';
   if(s.reputation>=60)return rating()[1]+'光临小店，蓬荜生辉，价格都给您优惠。';
   if(s.money>=800)return '客官出手阔绰，定是富甲一方的大人物。';
   if(s.threat>=70)return '最近恶徒闹得凶，出东门剿匪能让镇子太平些。';
   return null;
 },
 exitTown(){if(!locked&&!fight){insideName='';s.home=false;world.zone('wild');world.warpWild&&world.warpWild();say('出东城门过护城河桥 · 野外（强盗与灵兽出没）');render()}},
 enterTown(){if(!locked&&!fight){insideName='';s.home=false;world.zone('town');world.warpGate&&world.warpGate();say('过护城河桥回云津镇 · 东城门');render()}},
 npcFight(){if(!locked&&!fight){if(!s.called){say('镇民怒了！先按 R 召唤灵宠');return}say('你屡次撞人，镇民忍无可忍，灵宠斗法！');startFight('npc')}},
 wildAggro(id){if(!locked&&!fight){say(id.startsWith('wildbandit')?'野外强盗主动袭来！':'野兽扑了过来！');startFight(id)}},
 visitorLine(i){
   const lines=[];
   if(s.kills>=3)lines.push('听说你已剿灭 '+s.kills+' 名恶徒，侠名远播啊。');
   if(s.reputation>=30)lines.push(rating()[1]+'的洞天，果然灵气逼人。');
   if(s.demolished>0)lines.push('镇上物价涨了 '+Math.round(s.pricePenalty*100)+'%，是你拆房闹的吧？');
   if(s.threat>=60)lines.push('恶徒威胁 '+s.threat+'%，镇上人心惶惶，你可得加把劲。');
   if(s.threat<=20)lines.push('如今云津镇太平得很，多亏了你。');
   if(curTrust()>=20)lines.push('你的灵宠信任你到这地步，真是难得。');
   if(s.money>=500)lines.push('灵钱 '+s.money+'，你这洞天经营得风生水起。');
   if(curPetHp()<maxHp()*.4)lines.push('你的灵宠伤得不轻，去百草药房买点药吧。');
   lines.push('你的灵宠养得真好，毛都发亮。','洞天里的灵气比镇上浓多了。','它刚才是不是对我眨眼了？','记得好好吃饭，你吃饱了，灵宠才安心。');
   if(breeds[s.breed].kind==='dog')lines.push('哎呀，听听来啦，它老了更黏人了，你陪它的样子真好。','记得好好吃饭，你吃饱了，听听才安心。');
   return lines[i%lines.length];
 },
 visitorDone(){visitUntil=0;nextVisitor=Date.now()+30000+Math.random()*25000;log('云游修士告辞，循阵离去。');save();render()},
 villainArrive(mode,name){log('⚠ 恶徒潜入云津镇，正'+(mode==='demolish'?'拆毁':'偷窃')+name+'！快去阻止（靠近按 E）。');say('恶徒袭镇！');render()},
 villainDamage(id,amt){
   if(s.ruins.includes(id))return;
   s.damage[id]=(s.damage[id]||0)+amt;
   if(s.damage[id]>=structures[id].hp){s.ruins.push(id);log(structures[id].name+'被恶徒拆毁了，工匠正在赶来修复。');say(structures[id].name+'被拆毁！')}
   world.sync(s);save();render();
 },
 villainStole(id){
   const loss=Math.min(s.money,25+Math.floor(Math.random()*45));
   bumpIndices({inflation:3,safety:-3,love:-8});s.money-=loss;log('恶徒从'+structures[id].name+'偷走财物逃走了，损失 '+loss+' 灵钱。');say('被偷了 '+loss+' 灵钱');save();render();
 },
 repairStart(id,dur){log('工匠开始修复'+structures[id].name+'，预计约 '+dur+' 秒。');render()},
 repaired(id){
   s.ruins=s.ruins.filter(r=>r!==id);delete s.damage[id];
   log(structures[id].name+'修复完成，焕然一新。');say(structures[id].name+'已修复');world.sync(s);save();render();
 },
 plotBuilt(i,tier){log('绿地 '+(i+1)+' 的'+HOUSE_TIERS[tier].name+'建成啦！');say(HOUSE_TIERS[tier].name+'建成');save();render()},
 devBuilt(dev){log(DEV_NAMES[dev.type]+'建成啦！');say(DEV_NAMES[dev.type]+'建成');save();render()},
});window.__world=world;
window.__game={state:()=>s,render,placeInfo,insideName:()=>insideName,
  setInside:v=>{insideName=v;render()},cookMeal,eatMeal,harvestAll,growthEntries,
  farmAction,farmSel:()=>({plot:farmSel.plot,seed:farmSel.seed,cells:[...farmSel.cells]}),openMap:()=>openSceneDialog({kind:'map'}),openSystem:()=>openSceneDialog({kind:'system'}),openShop:id=>openSceneDialog({kind:'shop',shopId:id}),buyShopItem,shopItems,SHOP_BY_INSIDE,npcGreeting,NPC_CARE,NPC_EXTRA,NPC_FIRST_WEIGHTS,npcPools,resetNpcTalk,npcTalkInfo,pendingTalk:()=>pendingTalk?{place:pendingTalk.place}:null,openParcel:id=>openSceneDialog({kind:'parcel',parcelId:id}),openKitchen:()=>openSceneDialog({kind:'kitchen'}),openTailor:()=>openSceneDialog({kind:'tailor'}),
  structures,demolishHit,demolishMs,demolish,loveLevel,revivePlan,bumpIndices,addLove,tryNpcRevive,indicesPanel,fishState:()=>fishState&&{phase:fishState.phase,biteAt:fishState.biteAt,windowEnd:fishState.windowEnd},
  setFishDelay:ms=>{fishDelayOverride=ms},setFishWindow:ms=>{fishWindowOverride=ms},breeds,petHpOf,curPetHp,setPetHp,setCurPetHp,maxHp,petResting,petRestingOf,setPetResting,trustOf,curTrust,addTrust,trustInfo,openPets:()=>openSceneDialog({kind:'pets'}),feedFish,fishInteract,settleBattle,startFight,summon,
  startOnboarding,finishOnboarding,onboarding:()=>onboarding?{step:onboarding.step,npcIdx:onboarding.npcIdx}:null};
/* 第38轮 后台休养按宠：每只休养中的宠每 4 秒 +1 HP（互不影响，
   切换随行宠不打断其余宠休养）；修为仍共享只涨一份。 */
setInterval(()=>{syncRestingMirror();const idx=[0,1,2].filter(i=>s.restingPets[i]);
  if(idx.length){s.restSince=Date.now();const done=[];
    for(const i of idx){if(petHpOf(i)<maxHp()){setPetHp(i,petHpOf(i)+1);
      if(petHpOf(i)>=maxHp())done.push(i)}}
    gain(1);save();render();
    if(done.length)say(done.map(i=>breeds[i].name).join('、')+'在后院休养完毕，血量全满！')}},4000);
 if(s.restingPets.some(Boolean)&&s.restSince){const secs=Math.min(86400,Math.floor((Date.now()-s.restSince)/1000));
  const ticks=Math.floor(secs/4);
  if(ticks>0){for(const i of[0,1,2])if(s.restingPets[i])setPetHp(i,petHpOf(i)+ticks);gain(ticks);
    log('灵宠在小家后院休养了 '+Math.round(secs/60)+' 分钟：'
      +[0,1,2].filter(i=>s.restingPets[i]).map(i=>breeds[i].name+' HP '+Math.ceil(petHpOf(i))+'/'+maxHp()).join('、')
      +'，修为增长。')}}
 s.restSince=Date.now();
 rest();if(!s.explored3D){s.home=false;s.explored3D=true;s.last=Date.now()}world.zone(s.home?'home':'town');world.appearanceKey(s.appearance);world.sync(s);world.setMansionOwned(s.mansionOwned);for(const p of PARCEL_DEFS)world.setParcelState(p.id,parcelState(p.id));world.syncDevelopments(s.developments);world.summon(s.called);save();render();
 /* 第47轮 新手引导：新档首次进入触发；旧存档玩家直接标记不打扰；
    无头测试环境（webdriver）不自动弹，测试用 __game.startOnboarding() 显式走全流程 */
 if(hadSave&&!s.onboarded){s.onboarded=1;save()}
 if(!s.onboarded&&!navigator.webdriver)setTimeout(()=>startOnboarding(false),600);
 if(typeof Room!=="undefined")Room.start();
 surveillance();setInterval(surveillance,250);setInterval(()=>{if(rest())render()},1000);
}catch(error){$('place').textContent='无法初始化 3D，请在支持 WebGL 的浏览器开启图形加速后刷新。';console.error(error)}})();
