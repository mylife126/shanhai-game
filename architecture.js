// Local, seeded material painting keeps the standalone build independent of image servers.
function architecturalMaterials(T) {
  const cache=new Map();
  function paint(key,draw){
    if(cache.has(key))return cache.get(key);
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
    const g=canvas.getContext('2d');let seed=976;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
    draw(g,random);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    const material=new T.MeshStandardMaterial({map:tex,roughness:.88});cache.set(key,material);return material;
  }
  const wall=paint('limewash',(g,r)=>{
    const wash=g.createLinearGradient(0,0,0,256);wash.addColorStop(0,'#c9b48e');wash.addColorStop(.15,'#fdf3da');wash.addColorStop(.76,'#f6e6c2');wash.addColorStop(1,'#d8c096');g.fillStyle=wash;g.fillRect(0,0,512,256);
    for(let i=0;i<5700;i++){g.fillStyle=i%2?'#725b4320':'#fff4db66';g.fillRect(r()*512,r()*256,r()*3+1,r()*2+.5)}
    for(let row=0;row<3;row++)for(let x=-35;x<520;x+=45){const dx=x+(row%2)*22,y=216+row*15;g.fillStyle='hsl(36,18%,'+(58+r()*16)+'%)';g.fillRect(dx,y,44,14);g.fillStyle='#cabda3';g.fillRect(dx,y,43,1)}
    for(let x=40;x<512;x+=106){g.fillStyle='#75604b55';g.fillRect(x,12,3,204)}
  });
  const wood=paint('cedar',(g,r)=>{g.fillStyle='#916748';g.fillRect(0,0,512,256);for(let x=0;x<512;x+=47){g.fillStyle='#534536';g.fillRect(x,0,4,256)}
    for(let i=0;i<650;i++){const x=r()*512,y=r()*256;g.strokeStyle=i%2?'#5136265c':'#d9a27677';g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+6,y+18,x-4,y+24,x+1,y+44);g.stroke()}
  });
  function roof(color){return paint(color,(g,r)=>{g.fillStyle=color;g.fillRect(0,0,512,256);
    // 鱼鳞瓦：逐行错位半圆瓦片 + 高光
    for(let j=0;j<11;j++)for(let i=-1;i<15;i++){
      const x=i*38+(j%2)*19,y=j*25-8;
      const glaze=g.createLinearGradient(x,y,x,y+34);
      glaze.addColorStop(0,'#ffffff38');glaze.addColorStop(.5,'#00000000');glaze.addColorStop(1,'#10181e55');
      g.fillStyle=glaze;g.strokeStyle='#10181e66';g.lineWidth=2.5;
      g.beginPath();g.arc(x+19,y+12,19,0,Math.PI);g.lineTo(x,y+12);g.closePath();g.fill();g.stroke();
      g.fillStyle='#ffffff2e';g.beginPath();g.ellipse(x+13,y+16,7,4,-.5,0,7);g.fill();
    }
  })}
  /* 第17轮 牌匾贴图图集（内存/共享）：原每块牌匾一张独立 512×256 canvas 贴图
     （全城 30 余个店名/室内匾，512×256×4×1.34≈0.7MB/张，合计约 21MB VRAM；
     牌面实际仅 1.55×0.48 世界单位、屏上约 120px 宽，512 严重过剩）。
     现所有牌匾拼进图集页（1024×1024，槽位 256×128，4×8=32 槽/页，满页才开
     第二页 1024×512），几何 UV 重映射到槽位、全页共用 1 材质 1 贴图。
     注意不能用 texture.offset/repeat 做图集：three 按 source+cacheKey（含
     offset）缓存 GL 贴图，clone 改 offset 会整页重复上传，图集收益归零——
     故必须改几何 UV。槽位底色与牌面同色，mip 远距串色只串同色底、不串字。
     同名牌匾共用槽位（原 cache 语义保留）。 */
  const SLOT_W=256,SLOT_H=128,COLS=4;
  const plaqueSlots=new Map(); // name -> {page,col,row}
  const plaquePages=[];        // {canvas,tex,mat,rows,next}
  function plaquePage(rows){
    const canvas=document.createElement('canvas');canvas.width=COLS*SLOT_W;canvas.height=rows*SLOT_H;
    const g=canvas.getContext('2d');g.fillStyle='#3c5a52';g.fillRect(0,0,canvas.width,canvas.height);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    const page={canvas,tex,rows,next:0,
      mat:new T.MeshStandardMaterial({map:tex,roughness:.88})};
    plaquePages.push(page);return page;
  }
  function plaqueSlot(name){
    if(plaqueSlots.has(name))return plaqueSlots.get(name);
    let page=plaquePages[plaquePages.length-1];
    if(!page||page.next>=COLS*page.rows)page=plaquePage(plaquePages.length?4:8);
    const col=page.next%COLS,row=Math.floor(page.next/COLS);page.next++;
    const g=page.canvas.getContext('2d'),x0=col*SLOT_W,y0=row*SLOT_H;
    g.fillStyle='#3c5a52';g.fillRect(x0,y0,SLOT_W,SLOT_H);
    g.strokeStyle='#c79e58';g.lineWidth=5;g.strokeRect(x0+5,y0+6,SLOT_W-10,SLOT_H-12);
    g.font='bold 52px "Songti SC",serif';g.textAlign='center';g.textBaseline='middle';
    g.fillStyle='#f4d99e';g.fillText(name,x0+SLOT_W/2,y0+SLOT_H/2+2,SLOT_W-18);
    page.tex.needsUpdate=true; // 新槽位写入后整页重传（建城期批量、运行期罕见）
    const slot={page,col,row};plaqueSlots.set(name,slot);return slot;
  }
  // 返回带图集 UV 的牌匾面片（调用方设 position/rotation 后 add 到父级）
  function plaquePlane(name,w,h){
    const {page,col,row}=plaqueSlot(name);
    const geo=new T.PlaneGeometry(w,h),uv=geo.attributes.uv;
    const u0=col/COLS,v0=1-(row+1)/page.rows; // flipY：canvas 顶行对应 v 高端
    for(let i=0;i<uv.count;i++)uv.setXY(i,u0+uv.getX(i)/COLS,v0+uv.getY(i)/page.rows);
    const m=new T.Mesh(geo,page.mat);m.castShadow=true;m.receiveShadow=true;return m;
  }
  if(typeof window!=='undefined')window.__plaqueStats=()=>({
    names:plaqueSlots.size,
    pages:plaquePages.map(p=>({w:p.canvas.width,h:p.canvas.height,used:p.next,cap:COLS*p.rows})),
    texMB:Math.round(plaquePages.reduce((s,p)=>s+p.canvas.width*p.canvas.height,0)*4*1.34/104857.6)/10});
  return {wall,wood,roof,plaquePlane}
}
