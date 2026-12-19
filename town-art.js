// 云津镇地面与街景：手绘草地/土路/石板广场、运河石桥、喷泉、摊棚、灯串、花坛、水井。
// 地面是一张按世界坐标绘制的画布贴图（RO 式手绘地表），不是灰色铺装。
function decorateTown({T,town,home,group,box,gem,pillar,ring,mesh,V,rand,obstacles,beginBatch,endBatch}) {
  const W=236,H=192,cv=document.createElement('canvas');cv.width=4096;cv.height=3328;
  const g=cv.getContext('2d'),S=cv.width/W;
  const X=x=>(x+W/2)*S, Z=z=>(z+H/2)*S;
  // 地面色板（与写实建筑统一）：建筑是暖奶油/暖棕/灰绿（#fdf3da/#916748/#3c5a52），
  // 地面随之降饱和、加深、偏暖——橄榄灰绿草地 + 暖灰米石板 + 棕土路肩，不再用高饱和卡通绿。
  // 草地底：橄榄灰绿渐变 + 大色块层次 + 枯草斑 + 草叶
  const grad=g.createLinearGradient(0,0,0,cv.height);
  grad.addColorStop(0,'#6f8a50');grad.addColorStop(.55,'#65804c');grad.addColorStop(1,'#7a945e');
  g.fillStyle=grad;g.fillRect(0,0,cv.width,cv.height);
  // 大面积明暗色块（深苔绿 / 浅灰绿 / 暖橄榄），低透明度叠出层次
  for(let i=0;i<340;i++){
    g.fillStyle=['#577547','#839c64','#6d8a52','#526f42'][i%4]+'3d';
    g.beginPath();g.ellipse(rand()*cv.width,rand()*cv.height,36+rand()*110,20+rand()*58,rand()*3,0,7);g.fill();
  }
  for(let i=0;i<150;i++){ // 细碎小色块，破除平涂感
    g.fillStyle=['#5f7f4a','#8aa86e','#75925a'][i%3]+'30';
    g.beginPath();g.ellipse(rand()*cv.width,rand()*cv.height,10+rand()*26,6+rand()*14,rand()*3,0,7);g.fill();
  }
  // 枯草斑：暖稻草色斑块 + 干草笔画（与建筑暖棕呼应）
  for(let i=0;i<130;i++){
    g.fillStyle=['#b3a06b','#c2b183','#a8945f'][i%3]+'2e';
    g.beginPath();g.ellipse(rand()*cv.width,rand()*cv.height,16+rand()*44,9+rand()*22,rand()*3,0,7);g.fill();
  }
  for(let i=0;i<2800;i++){
    g.strokeStyle=['#c9b98a','#a8945f','#d8c9a0'][i%3]+'66';g.lineWidth=1.6;
    const x=rand()*cv.width,y=rand()*cv.height;
    g.beginPath();g.moveTo(x,y);g.lineTo(x+(rand()-.5)*7,y-3-rand()*4);g.stroke();
  }
  // 草叶：深苔绿/灰绿/浅芽绿，透明度压低避免噪点过艳
  for(let i=0;i<12000;i++){
    g.strokeStyle=['#4c6838','#8aa86e','#5f7f4a'][i%3]+'70';g.lineWidth=2;
    const x=rand()*cv.width,y=rand()*cv.height;
    g.beginPath();g.moveTo(x,y);g.lineTo(x+(rand()-.5)*5,y-4-rand()*5);g.stroke();
  }
  // 野花点：降饱和粉彩，数量收敛
  for(let i=0;i<1000;i++){g.fillStyle=['#e3b3c4','#e8d89a','#f2ead8','#c4b4d8'][i%4]+'cc';
    g.beginPath();g.arc(rand()*cv.width,rand()*cv.height,2,0,7);g.fill()}
  // 河岸湿土过渡：运河（z=-24/30）两岸由深湿泥向草地渐隐 + 泥点 + 芦苇草
  function wetBank(cz){
    for(const side of [-1,1]){
      const y0=Z(cz+side*1.15),y1=Z(cz+side*3.5);
      const wg=g.createLinearGradient(0,y0,0,y1);
      wg.addColorStop(0,'rgba(66,54,40,.88)');wg.addColorStop(.45,'rgba(92,76,54,.5)');wg.addColorStop(1,'rgba(92,76,54,0)');
      g.fillStyle=wg;g.fillRect(0,Math.min(y0,y1),cv.width,Math.abs(y1-y0));
      for(let i=0;i<520;i++){const x=rand()*184-92,dz=1.25+Math.pow(rand(),1.6)*2;
        g.fillStyle=['#4e4232','#6e5a42','#7d6a4e'][i%3]+'99';
        g.beginPath();g.ellipse(X(x),Z(cz+side*dz),2+rand()*5,1.5+rand()*3,rand()*3,0,7);g.fill()}
      for(let i=0;i<650;i++){const x=rand()*184-92,dz=1.3+rand()*.8;
        g.strokeStyle=['#5f7a56','#7d9a6a','#4e6a4a'][i%3]+'aa';g.lineWidth=1.8;
        g.beginPath();g.moveTo(X(x),Z(cz+side*dz));g.lineTo(X(x)+(rand()-.5)*6,Z(cz+side*dz)-5-rand()*6);g.stroke()}
    }
  }
  wetBank(-24);wetBank(30);
  // 护城河内岸湿土（z=±79、x=±101，河宽 7，内缘向城内渐隐）
  function moatBank(x,z,w,d,vertical,flip){
    const a=vertical?Z(z):X(x),b=vertical?Z(z+d):X(x+w);
    const mg=g.createLinearGradient(vertical?0:a,vertical?a:0,vertical?0:b,vertical?b:0);
    const c0='rgba(66,54,40,.8)',c1='rgba(92,76,54,0)';
    mg.addColorStop(0,flip?c1:c0);mg.addColorStop(1,flip?c0:c1);
    g.fillStyle=mg;g.fillRect(X(x),Z(z),w*S,d*S);
  }
  moatBank(-118,72.6,236,2.9,true,true);moatBank(-118,-75.5,236,2.9,true,false);
  moatBank(94.6,-82.5,2.9,165,false,true);moatBank(-97.5,-82.5,2.9,165,false,false);
  // 第29轮 护城河外岸湿土（原只有内岸，城外河岸草地硬切水面）
  moatBank(-118,82.5,236,2.9,true,false);moatBank(-118,-85.4,236,2.9,true,true);
  moatBank(104.5,-82.5,2.9,165,false,false);moatBank(-107.4,-82.5,2.9,165,false,true);
  // 单块石板：逐块明暗 + 边缘阴影/高光 + 裂纹 + 苔藓 + 石面斑点
  function slab(cx,cz,ang,len,wid){
    g.save();g.translate(X(cx),Z(cz));g.rotate(ang);
    const hw=wid*S/2,hl=len*S/2;
    g.fillStyle='rgba(62,50,36,.42)'; // 落影（右下偏移）
    g.beginPath();g.roundRect(-hl+2.5,-hw+3.5,len*S,wid*S,5);g.fill();
    g.fillStyle='hsl('+(38+rand()*8)+','+(12+rand()*8)+'%,'+(55+rand()*11)+'%)';
    g.beginPath();g.roundRect(-hl,-hw,len*S,wid*S,5);g.fill();
    g.strokeStyle='rgba(255,246,224,.5)';g.lineWidth=2; // 上缘受光
    g.beginPath();g.moveTo(-hl+3,-hw+2);g.lineTo(hl-3,-hw+2);g.stroke();
    g.strokeStyle='rgba(84,68,48,.55)'; // 下缘压暗
    g.beginPath();g.moveTo(-hl+3,hw-2);g.lineTo(hl-3,hw-2);g.stroke();
    for(let i=0;i<4;i++){g.fillStyle=['rgba(122,104,76,.35)','rgba(246,236,212,.4)'][i%2];
      g.beginPath();g.ellipse((rand()-.5)*len*S*.8,(rand()-.5)*wid*S*.8,2+rand()*4,1.5+rand()*2.5,rand()*3,0,7);g.fill()}
    if(rand()<.3){ // 裂纹：折线
      g.strokeStyle='rgba(74,60,44,.6)';g.lineWidth=1.4;
      let px=(rand()-.5)*hl,py=-hw+3;g.beginPath();g.moveTo(px,py);
      for(let i=0;i<3;i++){px+=(rand()-.5)*hl*.7;py+=wid*S/3.4;g.lineTo(px,py)}g.stroke();
    }
    if(rand()<.36){ // 苔藓：贴边灰绿斑
      const mx=(rand()-.5)*len*S*.7,my=(rand()<.5?-1:1)*(hw-3-rand()*4);
      for(let i=0;i<4;i++){g.fillStyle=['rgba(96,122,82,.55)','rgba(122,146,96,.5)','rgba(74,100,66,.55)'][i%3];
        g.beginPath();g.ellipse(mx+(rand()-.5)*10,my+(rand()-.5)*5,3+rand()*5,2+rand()*3,rand()*3,0,7);g.fill()}
    }
    g.restore();
  }
  // 土路（保留工具函数）：棕土底 + 双车辙 + 碎石
  function path(x1,z1,x2,z2,w){
    const len=Math.hypot(x2-x1,z2-z1),px=-(z2-z1)/len,pz=(x2-x1)/len;
    g.lineCap='round';
    g.strokeStyle='#8a7150';g.lineWidth=(w+.5)*S;
    g.beginPath();g.moveTo(X(x1),Z(z1));g.lineTo(X(x2),Z(z2));g.stroke();
    g.strokeStyle='#a0865e';g.lineWidth=w*S;
    g.beginPath();g.moveTo(X(x1),Z(z1));g.lineTo(X(x2),Z(z2));g.stroke();
    for(const off of [-w*.22,w*.22]){ // 车辙：深色虚线压痕
      g.strokeStyle='rgba(84,66,44,.5)';g.lineWidth=.3*S;g.setLineDash([30,16]);
      g.beginPath();g.moveTo(X(x1+px*off),Z(z1+pz*off));g.lineTo(X(x2+px*off),Z(z2+pz*off));g.stroke();
    }
    g.setLineDash([]);
    for(let i=0;i<len*7;i++){const u=rand(),o=(rand()-.5)*w*.85;
      g.fillStyle=['#c9b896','#8f7a5a','#e2d4b4','#6e5a42'][i%4]+'bb';
      g.beginPath();g.ellipse(X(x1+(x2-x1)*u+px*o),Z(z1+(z2-z1)*u+pz*o),1.8+rand()*3.4,1.4+rand()*2.2,rand()*3,0,7);g.fill()}
  }
  // 井字石板路网：土路肩 + 深色灰缝底 + 逐块石板 + 车辙磨损 + 碎石/苔边
  function stoneRoad(x1,z1,x2,z2,w){
    const len=Math.hypot(x2-x1,z2-z1),px=-(z2-z1)/len,pz=(x2-x1)/len,ang=Math.atan2(z2-z1,x2-x1);
    g.lineCap='butt';
    g.strokeStyle='#7d6444';g.lineWidth=(w+.85)*S; // 外圈土路肩（草地与石板的过渡）
    g.beginPath();g.moveTo(X(x1),Z(z1));g.lineTo(X(x2),Z(z2));g.stroke();
    g.strokeStyle='#93795a';g.lineWidth=(w+.4)*S;
    g.beginPath();g.moveTo(X(x1),Z(z1));g.lineTo(X(x2),Z(z2));g.stroke();
    g.strokeStyle='#6e5c44';g.lineWidth=w*S; // 灰缝底色，石板间隙透出
    g.beginPath();g.moveTo(X(x1),Z(z1));g.lineTo(X(x2),Z(z2));g.stroke();
    const cols=w>4?3:2,colW=w/cols,step=1.55,n=Math.max(1,Math.round(len/step));
    for(let i=0;i<n;i++)for(let c=0;c<cols;c++){
      const u=(i+.5+(c%2)*.5)/n,o=(c-(cols-1)/2)*colW+(rand()-.5)*.07;
      slab(x1+(x2-x1)*u+px*o,z1+(z2-z1)*u+pz*o,ang+(rand()-.5)*.035,
        step-.13-rand()*.08,colW-.13-rand()*.06);
    }
    for(const off of [-w*.21,w*.21]){ // 车辙磨损带：石面被压暗的双轨
      g.strokeStyle='rgba(88,70,48,.26)';g.lineWidth=.36*S;g.setLineDash([34,20]);
      g.beginPath();g.moveTo(X(x1+px*off),Z(z1+pz*off));g.lineTo(X(x2+px*off),Z(z2+pz*off));g.stroke();
    }
    g.setLineDash([]);
    g.strokeStyle='rgba(242,230,204,.13)';g.lineWidth=.55*S; // 路心磨亮
    g.beginPath();g.moveTo(X(x1),Z(z1));g.lineTo(X(x2),Z(z2));g.stroke();
    for(let i=0;i<len*3.5;i++){const u=rand(),o=(rand()-.5)*(w+.5); // 路面碎石
      g.fillStyle=['#c9b896','#8f7a5a','#e2d4b4','#6e5a42'][i%4]+'a6';
      g.beginPath();g.ellipse(X(x1+(x2-x1)*u+px*o),Z(z1+(z2-z1)*u+pz*o),1.6+rand()*3.2,1.2+rand()*2,rand()*3,0,7);g.fill()}
    for(let i=0;i<len*2.2;i++){const u=rand(),o=(rand()<.5?-1:1)*(w/2+.1+rand()*.35); // 路缘苔藓/泥点
      g.fillStyle=['rgba(96,122,82,.5)','rgba(110,90,62,.55)'][i%2];
      g.beginPath();g.ellipse(X(x1+(x2-x1)*u+px*o),Z(z1+(z2-z1)*u+pz*o),2.5+rand()*4.5,1.8+rand()*2.6,rand()*3,0,7);g.fill()}
  }
  // 纵路（穿双河桥 x=0,±30,±60）+ 横路，组成井字
  for(const x of [0,-30,30,-60,60])stoneRoad(x,-68,x,68,x===0?5.4:3.4);
  for(const z of [-60,-42,-13,3,19,46,62])stoneRoad(-88,z,88,z,z===3?4.4:3.2);
  // 第29轮 东门大道续接：石板路原止于 x=88，88→桥头 97.5 是草地断口
  // （出城画面好、回城割裂的一环）。续画至桥下并过桥延至 x=112，
  // 与城外石阶平台/桥面同宽同石板，路-门-桥-路一条线。
  stoneRoad(88,3,112,3,4.4);
  // 支路连到各建筑门口
  // 支路按 city-data 建筑位置画（拖到哪支路跟到哪），无数据时用默认坐标
  const spurPts=((window.CITY_DATA&&window.CITY_DATA.buildings)||[]).filter(b=>b.door).map(b=>[b.x,b.z]);
  for(const [x,z] of (spurPts.length?spurPts:[[-11,-13],[11,-13],[-11,6],[11,6],[-11,19],[11,19],[15,38],[15,54]]))
    stoneRoad(x,z+3.2,x,[-60,-42,-13,3,19,46,62].reduce((a,b)=>Math.abs(b-(z+3.2))<Math.abs(a-(z+3.2))?b:a),2.2);
  // 中央石板广场（喷泉周围）：放射纹 + 做旧铜金环 + 逐块写实石板
  for(let i=0;i<48;i++){const a=i/48*6.283;
    g.strokeStyle=i%2?'rgba(140,118,84,.8)':'rgba(196,174,132,.8)';g.lineWidth=3;
    g.beginPath();g.moveTo(X(Math.cos(a)*2.2),Z(3+Math.sin(a)*1.7));
    g.lineTo(X(Math.cos(a)*7.6),Z(3+Math.sin(a)*5.6));g.stroke();}
  for(const [rx,rz,col] of [[7.8,5.8,'#9a7c48'],[7.4,5.4,'#c2a15c'],[3.4,2.6,'#a8843f']]){
    g.strokeStyle=col;g.lineWidth=4;g.beginPath();g.ellipse(X(0),Z(3),rx*S,rz*S,0,0,7);g.stroke();}
  for(let row=-7;row<=7;row++)for(let col=-8;col<=8;col++){
    const x=col*.78+(row%2)*.39,z=3+row*.62;
    if(Math.hypot(x/6.4,(z-3)/4.6)>1)continue;
    g.fillStyle='rgba(62,50,36,.4)'; // 块下阴影
    g.beginPath();g.roundRect(X(x)-.36*S+2,Z(z)-.28*S+3,.72*S,.56*S,6);g.fill();
    g.fillStyle='hsl('+(37+rand()*8)+','+(12+rand()*8)+'%,'+(56+rand()*10)+'%)';
    g.strokeStyle='#6e5c44';g.lineWidth=2.5;
    g.beginPath();g.roundRect(X(x)-.36*S,Z(z)-.28*S,.72*S,.56*S,6);g.fill();g.stroke();
    g.strokeStyle='rgba(255,246,224,.45)';g.lineWidth=1.8;
    g.beginPath();g.moveTo(X(x)-.32*S,Z(z)-.24*S);g.lineTo(X(x)+.32*S,Z(z)-.24*S);g.stroke();
    if(rand()<.25){g.strokeStyle='rgba(74,60,44,.55)';g.lineWidth=1.3;
      g.beginPath();g.moveTo(X(x)+(rand()-.5)*8,Z(z)-.24*S);
      g.lineTo(X(x)+(rand()-.5)*10,Z(z));g.lineTo(X(x)+(rand()-.5)*8,Z(z)+.24*S);g.stroke()}
    if(rand()<.2){g.fillStyle='rgba(96,122,82,.5)';
      g.beginPath();g.ellipse(X(x)+(rand()-.5)*.5*S,Z(z)+(rand()<.5?-1:1)*.2*S,3+rand()*4,2+rand()*2.5,rand()*3,0,7);g.fill()}
  }
  // 菜园畦：深棕土 + 犁沟 + 降饱和作物
  function garden(x,z,w,d){
    g.fillStyle='#7d5f42';g.beginPath();g.roundRect(X(x-w/2),Z(z-d/2),w*S,d*S,10);g.fill();
    for(let i=0;i<130;i++){g.fillStyle=['#5f4630','#93795a','#6e5236'][i%3]+'99';
      g.beginPath();g.ellipse(X(x-w/2+rand()*w),Z(z-d/2+rand()*d),2+rand()*3.5,1.5+rand()*2.2,rand()*3,0,7);g.fill()}
    for(let r=0;r<d*2;r++){
      g.strokeStyle='#5f4630';g.lineWidth=5;
      g.beginPath();g.moveTo(X(x-w/2+.3),Z(z-d/2+.4+r*.5));g.lineTo(X(x+w/2-.3),Z(z-d/2+.4+r*.5));g.stroke();
      g.strokeStyle='rgba(200,170,128,.4)';g.lineWidth=2;
      g.beginPath();g.moveTo(X(x-w/2+.3),Z(z-d/2+.32+r*.5));g.lineTo(X(x+w/2-.3),Z(z-d/2+.32+r*.5));g.stroke();
      for(let c=0;c<w*1.6;c++){
        const px=x-w/2+.5+c*.6,pz=z-d/2+.4+r*.5;
        g.fillStyle=r%2?'#5f7f4a':'#d07f42';
        g.beginPath();g.ellipse(X(px),Z(pz),6,8,0,0,7);g.fill();
        g.fillStyle='#7d9c5e';g.beginPath();g.ellipse(X(px),Z(pz)-6,7,5,0,0,7);g.fill();
      }
    }
  }
  garden(-12.5,13,5.4,3.2);garden(16.5,11.5,4.6,3);
  // 野花点缀（降饱和）
  for(let i=0;i<420;i++){
    const x=rand()*44-22,z=rand()*33-16.5;
    if(Math.abs(x)<2.6||Math.abs(z-1.6)<2||Math.abs(z+9.5)<1.8||Math.abs(z+4.55)<1.6)continue;
    g.fillStyle=['#f2ead8','#e8c86a','#e0a8bc','#c4b4d8'][i%4];
    g.beginPath();g.arc(X(x),Z(z),2.6,0,7);g.fill();
    g.fillStyle='#d8a84c';g.beginPath();g.arc(X(x),Z(z),1.2,0,7);g.fill();
  }
  /* 第16轮 地面细节与建筑一致性再校准（本地种子 RNG，不扰动全局 rand 布局序列）：
     建筑占地暖土晕（与碎石裙边/AO 衔接，墙根不再硬切草地）、井字路口磨损暗斑、
     路肩草簇、细颗粒噪点破除大面积平涂。色板与建筑暖奶油/暖棕/灰绿同系。 */
  {let sd=97;const sr=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296};
   for(const b of ((window.CITY_DATA&&window.CITY_DATA.buildings)||[])){
     const bw=(b.w||7)+3.2,bd=(b.d||5.5)+3.2;
     const hg=g.createRadialGradient(X(b.x),Z(b.z),Math.min(bw,bd)*S*.32,X(b.x),Z(b.z),Math.max(bw,bd)*S*.58);
     hg.addColorStop(0,'rgba(110,88,58,.20)');hg.addColorStop(.72,'rgba(110,88,58,.10)');
     hg.addColorStop(1,'rgba(110,88,58,0)');
     g.fillStyle=hg;g.beginPath();g.ellipse(X(b.x),Z(b.z),bw*S/2,bd*S/2,0,0,7);g.fill();
   }
   for(const x of [0,-30,30,-60,60])for(const z of [-60,-42,-13,3,19,46,62]){
     g.fillStyle='rgba(84,66,44,.13)';
     g.beginPath();g.ellipse(X(x),Z(z),3.1*S,2.5*S,0,0,7);g.fill();
   }
   for(let i=0;i<1500;i++){ // 路肩草簇：沿井字路两侧
     const vert=sr()<.5,road=vert?[0,-30,30,-60,60][Math.floor(sr()*5)]:[-60,-42,-13,3,19,46,62][Math.floor(sr()*7)];
     const off=(sr()<.5?-1:1)*(2.1+sr()*1.1),along=vert?sr()*132-66:sr()*172-86;
     const px=vert?road+off:along,pz=vert?along:road+off;
     if(Math.abs(pz+24)<2.2||Math.abs(pz-30)<2.2)continue;
     g.strokeStyle=['#4c6838','#7a945e','#5f7f4a'][i%3]+'88';g.lineWidth=1.7;
     for(let k=0;k<3;k++){g.beginPath();g.moveTo(X(px)+(sr()-.5)*6,Z(pz));
       g.lineTo(X(px)+(sr()-.5)*9,Z(pz)-3-sr()*5);g.stroke()}
   }
   for(let i=0;i<9000;i++){ // 细颗粒：暖砂/苔绿低透明，近看有质感、远看不噪
     g.fillStyle=(i%2?'rgba(201,185,138,':'rgba(76,104,56,')+(.04+sr()*.05)+')';
     g.fillRect(sr()*cv.width,sr()*cv.height,1.6+sr()*2.2,1.2+sr()*1.8);
   }
   /* 第22轮 草地/植被润色（同本地 RNG 续画，不扰全局布局序列）：
      农田土围裙、樱花河岸粉瓣漂积+水面浮瓣、银杏大道黄叶漂积、
      三叶草斑、河岸/大道草簇加密——与 scene.js 樱花带/银杏大道对位。 */
   for(const b of ((window.CITY_DATA&&window.CITY_DATA.buildings)||[])){
     if(b.type!=='farm')continue; // 农田土围裙：田埂外翻土+稻草屑
     const fw=(b.w||12)+2.6,fd=(b.d||9)+2.6;
     g.fillStyle='rgba(107,78,52,.34)';
     g.beginPath();g.roundRect(X(b.x-fw/2),Z(b.z-fd/2),fw*S,fd*S,14);g.fill();
     g.fillStyle='rgba(88,64,40,.30)';
     g.beginPath();g.roundRect(X(b.x-fw/2+.7),Z(b.z-fd/2+.7),(fw-1.4)*S,(fd-1.4)*S,11);g.fill();
     for(let i=0;i<260;i++){
       g.fillStyle=['rgba(216,180,94,.55)','rgba(160,128,78,.5)','rgba(94,70,44,.5)'][i%3];
       g.beginPath();g.ellipse(X(b.x+(sr()-.5)*fw),Z(b.z+(sr()-.5)*fd),
         2+sr()*4,1.2+sr()*2.2,sr()*3,0,7);g.fill();
     }
   }
   for(const cz of [-24,30]){ // 樱花粉瓣漂积：两岸树下最密、向外渐疏
     for(let i=0;i<3000;i++){
       const x=sr()*184-92;
       if([0,-30,30,-60,60].some(bx=>Math.abs(x-bx)<2))continue; // 桥面留空
       const side=sr()<.5?-1:1,dz=1.75+Math.pow(sr(),1.5)*3.6;
       g.fillStyle=['rgba(247,205,214,','rgba(242,184,198,','rgba(251,227,232,','rgba(237,169,188,'][i%4]
         +(.35+sr()*.5)+')';
       g.beginPath();g.ellipse(X(x),Z(cz+side*dz),2.2+sr()*3.6,1.5+sr()*2.4,sr()*3,0,7);g.fill();
     }
     for(let i=0;i<650;i++){ // 水面浮瓣
       const x=sr()*184-92;
       if([0,-30,30,-60,60].some(bx=>Math.abs(x-bx)<2))continue;
       g.fillStyle=['rgba(251,227,232,','rgba(247,205,214,'][i%2]+(.4+sr()*.45)+')';
       g.beginPath();g.ellipse(X(x),Z(cz+(sr()-.5)*2.1),2+sr()*3.2,1.2+sr()*1.8,sr()*3,0,7);g.fill();
     }
   }
   for(let i=0;i<2200;i++){ // 银杏大道黄叶漂积：东门横路 x24..92 两侧
     const x=24+sr()*68,side=sr()<.5?-1:1,dz=2.35+Math.pow(sr(),1.4)*4.1;
     g.fillStyle=['rgba(242,200,75,','rgba(232,184,58,','rgba(247,215,116,','rgba(217,164,44,'][i%4]
       +(.35+sr()*.5)+')';
     g.beginPath();g.ellipse(X(x),Z(3+side*dz),2.2+sr()*3.6,1.5+sr()*2.4,sr()*3,0,7);g.fill();
   }
   for(let i=0;i<750;i++){ // 三叶草斑：全城草地
     const x=sr()*184-92,z=sr()*140-70;
     if(Math.abs(z+24)<2||Math.abs(z-30)<2)continue;
     g.fillStyle='rgba(126,168,110,.65)';
     for(let k=0;k<3;k++){g.beginPath();
       g.arc(X(x)+Math.cos(k*2.1)*3.4,Z(z)+Math.sin(k*2.1)*3.4,2.7,0,7);g.fill()}
   }
   for(let i=0;i<2600;i++){ // 河岸/大道草簇加密
     const river=sr()<.68;
     const px=river?sr()*184-92:24+sr()*68;
     const pz=river?(sr()<.5?-24:30)+(sr()<.5?-1:1)*(2+sr()*3.2)
                   :3+(sr()<.5?-1:1)*(5.4+sr()*1.6);
     g.strokeStyle=['#4c6838','#7a945e','#5f7f4a','#8aa86e'][i%4]+'aa';g.lineWidth=1.8;
     for(let k=0;k<3;k++){g.beginPath();g.moveTo(X(px)+(sr()-.5)*6,Z(pz));
       g.lineTo(X(px)+(sr()-.5)*9,Z(pz)-3.5-sr()*5.5);g.stroke()}
   }
  }
  /* 第17轮 地面贴图分块分级：原整城一张 4096×3328 贴图全时驻留 VRAM
     （4096×3328×4×1.34≈72.6MB，贴图内存最大单项），而相机可见地面仅约
     25×18 单位。现切 4×4 块（每块 59×48 单位 / 1024×832px，近景像素密度
     与原图完全一致），每块备 hi(1024×832) 与 lo(256×208) 两档：块心距主角
     <52 用 hi、>62 换 lo 并 dispose hi 贴图释放 VRAM（迟滞 10 防抖动；
     hi canvas 保留在内存，回近自动重传）。出生点附近 4 块 hi + 12 块 lo
     ≈ 4×4.6+12×0.3 ≈ 21.6MB（-70%）。远块在雾中且 mip 本就取低层级，
     lo 档观感与原图远景一致。块间无重叠、UV 与原整图逐像素对应
     （canvas 顶=z 负向，flipY 与原整图相同口径），接缝仅 mip 边缘采样
     范围收窄，地面色块低频、无可见缝预期（实机目测确认）。
     大 canvas 切分后释放（width=0），内存改为 16 块 hi canvas 合计同量。 */
  const GT_COLS=4,GT_ROWS=4,gtW=W/GT_COLS,gtH=H/GT_ROWS;
  const gtPxW=cv.width/GT_COLS,gtPxH=cv.height/GT_ROWS;
  const groundTiles=[];
  for(let j=0;j<GT_ROWS;j++)for(let i=0;i<GT_COLS;i++){
    const hc=document.createElement('canvas');hc.width=gtPxW;hc.height=gtPxH;
    hc.getContext('2d').drawImage(cv,i*gtPxW,j*gtPxH,gtPxW,gtPxH,0,0,gtPxW,gtPxH);
    const lc=document.createElement('canvas');lc.width=gtPxW/4;lc.height=gtPxH/4;
    lc.getContext('2d').drawImage(hc,0,0,lc.width,lc.height);
    const hiTex=new T.CanvasTexture(hc);hiTex.colorSpace=T.SRGBColorSpace;hiTex.anisotropy=16; // 第29轮 地面掠射锐度（30fps 预算）
    const loTex=new T.CanvasTexture(lc);loTex.colorSpace=T.SRGBColorSpace;loTex.anisotropy=8;
    const cx=-W/2+(i+.5)*gtW,cz=-H/2+(j+.5)*gtH;
    const near0=Math.hypot(cx-0,cz-4)<52; // 出生点(0,4)附近先 hi，其余 lo 首帧不上传 hi
    const mat=new T.MeshStandardMaterial({map:near0?hiTex:loTex,roughness:.95});
    const tile=new T.Mesh(new T.PlaneGeometry(gtW,gtH),mat);
    tile.rotation.x=-Math.PI/2;tile.position.set(cx,.045,cz);tile.receiveShadow=true;
    town.add(tile);
    groundTiles.push({cx,cz,hiTex,loTex,mat,mesh:tile,tier:near0?'hi':'lo'});
  }
  cv.width=0;cv.height=0; // 大画布已切分，释放
  let gtTickAt=-9;
  function groundTierTick(t,heroPos){
    if(!heroPos||t-gtTickAt<.5)return;gtTickAt=t;
    for(const gt of groundTiles){
      const d=Math.hypot(gt.cx-heroPos.x,gt.cz-heroPos.z);
      if(gt.tier==='lo'&&d<52){gt.tier='hi';gt.mat.map=gt.hiTex;gt.hiTex.needsUpdate=true;gt.mat.needsUpdate=true}
      else if(gt.tier==='hi'&&d>62){gt.tier='lo';gt.mat.map=gt.loTex;gt.mat.needsUpdate=true;gt.hiTex.dispose()}
    }
  }
  if(typeof window!=='undefined')window.__groundTiles=groundTiles; // 诊断暴露（分级核对）
  if(typeof window!=='undefined')window.__groundStats=()=>({
    tiles:groundTiles.length,hi:groundTiles.filter(g=>g.tier==='hi').length,
    lo:groundTiles.filter(g=>g.tier==='lo').length,
    residentMB:Math.round(groundTiles.reduce((s,g)=>s+(g.tier==='hi'?gtPxW*gtPxH:(gtPxW/4)*(gtPxH/4)),0)*4*1.34/104857.6)/10});
  const live=groundTiles.map(g=>g.mesh),waves=[],jets=[];
  if(beginBatch)beginBatch(); // 以下街景静态件合并为 InstancedMesh（动画浪花/喷泉水珠除外）

  function beam(parent,c,a,b,r){const diff=b.clone().sub(a),mid=a.clone().add(b).multiplyScalar(.5);const o=pillar(parent,c,mid.x,mid.y,mid.z,r,r,diff.length(),8);o.quaternion.setFromUnitVectors(V(0,1,0),diff.normalize());return o}
  function bed(x,z){
    box(town,'#bfae8c',x,.2,z,3.1,.34,.85);box(town,'#5c7a48',x,.42,z,2.94,.14,.7);
    for(let i=0;i<40;i++){const a=x-1.4+rand()*2.8,b=z-.28+rand()*.56;gem(town,['#f28ab0','#ffd76a','#ffffff','#c99ae8','#f28a6a'][i%5],a,.56+rand()*.12,b,.085,.09,.09)}
  }
  for(const x of [-12,-4,4,11])bed(x,-1.5);
  for(const x of [-8,8])bed(x,4.6);

  // 双运河：主街上方 z=-24 / 下方 z=30，石桥 x=0,±30,±60
  const BRIDGES=[0,-30,30,-60,60];
  // 第18轮 色温终校：水面原高饱和青（贴图均色采样 53,162,195，全场最饱和元素，
  // 与橄榄地面/暖奶油建筑/暖棕人物均色 112,90,76 与 164,156,110 跳色）降饱和一档
  // 并压 envMap/emissive；野外/洞天池塘同色板，半球天光去蓝偏（scene.js）。
  const waterTex=(()=>{const c=document.createElement('canvas');c.width=512;c.height=128;const wg=c.getContext('2d');
    const gr=wg.createLinearGradient(0,0,0,128);gr.addColorStop(0,'#3a96b0');gr.addColorStop(.5,'#55b2c2');gr.addColorStop(1,'#2f7f9c');
    wg.fillStyle=gr;wg.fillRect(0,0,512,128);
    for(let i=0;i<260;i++){wg.strokeStyle='rgba(255,255,255,'+(.12+rand()*.3)+')';wg.lineWidth=1.6;
      const x=rand()*512,y=rand()*128;wg.beginPath();wg.moveTo(x,y);wg.quadraticCurveTo(x+14,y-3,x+30,y);wg.stroke()}
    for(let i=0;i<120;i++){wg.fillStyle='rgba(16,90,130,.25)';wg.beginPath();
      wg.ellipse(rand()*512,rand()*128,10+rand()*22,3+rand()*5,0,0,7);wg.fill()}
    const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.repeat.set(24,1);return tx})();
  const waterMat=new T.MeshStandardMaterial({map:waterTex,roughness:.13,metalness:.52,envMap:window.__skyEnv,envMapIntensity:1.05,emissive:'#1d5f78',emissiveIntensity:.12});
  function canal(cz){
    box(town,'#3fb6cf',0,.1,cz,190,.09,2.6).material=waterMat;
    box(town,'#7fd8e8',0,.15,cz,190,.03,1.8).material=new T.MeshStandardMaterial({color:'#aee8f2',transparent:true,opacity:.35,roughness:.1});
    for(const side of [-1,1]){
      const z=cz+side*1.4;for(let x=-94;x<94.5;x+=.82){
        if(BRIDGES.some(b=>Math.abs(x-b)<1.7))continue;
        box(town,x%1.64<.82?'#d8cbae':'#c2b28e',x,.26,z,.8,.44,.3);
        if(Math.round((x+94)/.82)%4===0){pillar(town,'#e8dfc4',x,.6,z,.15,.19,.66,7);gem(town,'#f2e8cc',x,.99,z,.19,.16,.19)}
      }
    }
    for(let i=0;i<30;i++){
      const x=rand()*180-90,z=cz-.7+rand()*1.4;
      if(BRIDGES.some(b=>Math.abs(x-b)<1.9))continue;
      pillar(town,'#6d8f5e',x,.19,z,.3+rand()*.22,.3+rand()*.22,.035,10);
      if(i%4===0){gem(town,'#f6a8c0',x,.34,z,.15,.17,.15);gem(town,'#ffd76a',x,.44,z,.07,.07,.07)}
    }
    for(const x of BRIDGES){
      for(let j=-4;j<=4;j++){const y=.18+.3*Math.cos(j*Math.PI/10);box(town,j%2?'#d5c6a4':'#e6dabe',x,y,cz+j*.36,2.7,.2,.38)}
      for(const side of [-1,1]){const dx=x+side*1.4;
        beam(town,'#d8cba8',V(dx,.8,cz-1.7),V(dx,1.06,cz),.1);beam(town,'#d8cba8',V(dx,1.06,cz),V(dx,.8,cz+1.7),.1);
        for(const zz of [cz-1.6,cz,cz+1.6])pillar(town,'#e8dfc4',dx,.62,zz,.11,.13,.72,7);
      }
    }
    for(let i=0;i<160;i++){const x=rand()*184-92,z=cz-.8+rand()*1.6;waves.push([x,z,.24+rand()*.6,i])}
  }
  canal(-24);canal(30);
  // 运河浪花实例化：原 320 个独立动画 Mesh -> 1 drawcall，update 写矩阵（视觉/相位不变）
  const waveIM=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:'#c8f2f8',roughness:.92}),waves.length);
  waveIM.frustumCulled=false;town.add(waveIM);
  // 护城河：环绕城墙外侧，东门大桥横跨
  for(const [mx,mz,mw,md] of [[0,-79,212,7],[0,79,212,7],[-101,0,7,165],[101,0,7,165]])
    box(town,'#3fb6cf',mx,.08,mz,mw,.09,md).material=waterMat;
  box(town,'#7fd8e8',0,.13,-79,212,.03,5);box(town,'#7fd8e8',0,.13,79,212,.03,5);
  box(town,'#7fd8e8',-101,.13,0,5,.03,165);box(town,'#7fd8e8',101,.13,0,5,.03,165);
  for(let j=0;j<10;j++)box(town,j%2?'#d5c6a4':'#e6dabe',97.5+j*.85,.32,3,.87,.24,5.2);
  for(const side of [-1,1]){beam(town,'#d8cba8',V(97,.95,3+side*2.6),V(106,.95,3+side*2.6),.12);
    for(const bx of [97.5,101.5,105.5])pillar(town,'#e8dfc4',bx,.65,3+side*2.6,.13,.15,.8,7)}
  /* 第29轮 护城河桥衔接：桥台石墩（桥面两端落石台，不再悬空贴水）+
     东段护城河两岸石砌驳岸（与运河石岸同口径，桥洞口留空）+
     桥头石球柱与运河桥一致。全部入 town-art batch 合并。 */
  for(const ax of [96.9,106.1]){
    box(town,'#c2b28e',ax,.28,3,1.6,.56,6.4);
    box(town,'#d8cbae',ax,.62,3,1.3,.16,5.9);
    for(const side of [-1,1]){
      pillar(town,'#e8dfc4',ax,.95,3+side*2.85,.2,.24,.85,7);
      gem(town,'#f2e8cc',ax,1.52,3+side*2.85,.24,.2,.24);
    }
  }
  for(const ex of [97.3,104.7])for(let z=-80;z<80.5;z+=.82){
    if(Math.abs(z-3)<3.6)continue; // 桥洞/桥台留空
    box(town,Math.round(z/.82)%2?'#d8cbae':'#c2b28e',ex,.26,z,.34,.44,.8);
  }
  // 喷泉
  const fx=0,fz=4;obstacles.push({x:fx,z:fz,w:1.15,d:1.15});
  for(const [y,r,c,h] of [[.18,1.78,'#b8c4bc',.32],[.38,1.64,'#e8dcc0',.16],[.52,1.48,'#3fb6cf',.16]])pillar(town,c,fx,y,fz,r,r,h,14);
  ring(town,'#e8c87a',fx,.62,fz,1.54,.1);pillar(town,'#c9d4c4',fx,.98,fz,.22,.42,.88,10);
  pillar(town,'#e8d8b4',fx,1.5,fz,.85,.28,.34,12);ring(town,'#f2dda0',fx,1.68,fz,.8,.055);
  gem(town,'#8fd8e8',fx,1.95,fz,.17,.24,.17);
  for(let i=0;i<8;i++){const a=i*Math.PI/4,path=[];for(let j=0;j<=12;j++){const u=j/12;path.push(V(fx+Math.cos(a)*(.1+u*1.12),1.62+u*1.9-u*u*2.9,fz+Math.sin(a)*(.1+u*1.12)))}
    mesh(town,new T.TubeGeometry(new T.CatmullRomCurve3(path),14,.027,5,false),'#aee8f2',0,0,0);
    const o=gem(town,'#e8fcff',0,0,0,.065,.085,.065);o.userData.noBatch=true;jets.push([o,path,i]);live.push(o);
  }

  // 城中心广场 fancy：双环石纹 + 花坛 + 红灯笼串
  ring(town,'#e8c87a',fx,.06,fz,3.1,.09);ring(town,'#d8b46a',fx,.06,fz,4.6,.07);ring(town,'#c95f4a',fx,.05,fz,5.9,.06);
  for(let i=0;i<8;i++){const a=i*Math.PI/4+.39,bx=fx+Math.cos(a)*5.2,bz=fz+Math.sin(a)*5.2;
    pillar(town,'#d8cba8',bx,.22,bz,.85,.95,.44,10);pillar(town,'#6d8f5e',bx,.5,bz,.72,.72,.3,10);
    for(let j=0;j<6;j++){const fa=j*Math.PI/3;gem(town,['#f6a8c0','#ffd76a','#e86a8a'][j%3],bx+Math.cos(fa)*.45,.72,bz+Math.sin(fa)*.45,.13,.13,.13)}}
  function lantern(x,y,z,s=1){
    const g=group(town,x,y,z);
    const body=new T.Mesh(new T.SphereGeometry(.34*s,14,12),new T.MeshStandardMaterial({color:'#d9382a',emissive:'#a01808',emissiveIntensity:.55,roughness:.5}));
    body.scale.y=.82;g.add(body);
    pillar(g,'#e8c87a',0,.3*s,0,.16*s,.16*s,.09*s,10);pillar(g,'#e8c87a',0,-.3*s,0,.16*s,.16*s,.09*s,10);
    box(g,'#f2d492',0,-.52*s,0,.05,.36*s,.05);
    gem(g,'#ffd76a',0,-.78*s,0,.09,.14,.09);
    return g;
  }
  // 四根灯笼柱 + 交叉灯笼串（红灯笼）
  const polePos=[[-6.5,-2.5],[6.5,-2.5],[-6.5,10.5],[6.5,10.5]];
  for(const [px,pz] of polePos){box(town,'#7a4a3a',px,2.6,pz,.18,5.2,.18);box(town,'#a84a38',px,5.35,pz,1.1,.16,.3);lantern(px,4.7,pz,1.25);obstacles.push({x:px,z:pz,w:.3,d:.3})}
  function lanternString(x1,z1,x2,z2,n){
    for(let i=1;i<n;i++){const u=i/n,sag=Math.sin(u*Math.PI)*.85;
      lantern(x1+(x2-x1)*u,5.15-sag,z1+(z2-z1)*u,.92);
      const u2=(i-.5)/n,sag2=Math.sin(u2*Math.PI)*.85;
      beam(town,'#6e4638',V(x1+(x2-x1)*(u2-.5/n),5.42-Math.sin((u2-.5/n)*Math.PI)*.85,z1+(z2-z1)*(u2-.5/n)),V(x1+(x2-x1)*(u2+.5/n),5.42-Math.sin((u2+.5/n)*Math.PI)*.85,z1+(z2-z1)*(u2+.5/n)),.022)}
  }
  lanternString(-6.5,-2.5,6.5,-2.5,7);lanternString(-6.5,10.5,6.5,10.5,7);
  lanternString(-6.5,-2.5,-6.5,10.5,7);lanternString(6.5,-2.5,6.5,10.5,7);
  lanternString(-6.5,-2.5,6.5,10.5,9);lanternString(6.5,-2.5,-6.5,10.5,9);
  // 水井（参考图左下）
  const wx=7.4,wz=-11.8;obstacles.push({x:wx,z:wz,w:.95,d:.95});
  pillar(town,'#b8c0b4',wx,.42,wz,.92,1,.84,12);pillar(town,'#3f8aa8',wx,.8,wz,.74,.74,.08,12);
  ring(town,'#d8cba8',wx,.86,wz,.88,.09);
  for(const s of [-1,1])box(town,'#8a6a4a',wx+s*.85,1.35,wz,.14,2.7,.14);
  const wr2=box(town,'#c95f4a',wx,2.92,wz-.42,2.35,.13,1.05);wr2.rotation.x=.55;
  const wr3=box(town,'#d96a52',wx,2.92,wz+.42,2.35,.13,1.05);wr3.rotation.x=-.55;
  box(town,'#a84a38',wx,3.22,wz,2.4,.14,.22);
  box(town,'#a4713e',wx,2.42,wz,1.7,.13,.13);
  line3(town,wx,2.42,wz,wx,1.55,wz);box(town,'#8a6a4a',wx,1.38,wz,.42,.36,.42);
  function line3(p,x1,y1,z1,x2,y2,z2){beam(p,'#6e5638',V(x1,y1,z1),V(x2,y2,z2),.028)}

  // 市集摊棚：条纹棚顶 + 货品
  function stall(x,z,col){
    box(town,'#a4713e',x,.72,z,2.9,1.15,1.35);
    box(town,'#c98a52',x,1.34,z,3.05,.12,1.5);
    for(const side of [-1,1])for(const zz of [-.62,.62])box(town,'#7a5636',x+side*1.36,1.5,z+zz,.12,3,.12);
    for(let i=0;i<7;i++){const c=i%2?'#fff3dc':col,dx=x-1.35+i*.45;
      const aw=box(town,c,dx,3.08,z,.45,.13,2.25);aw.rotation.x=.16;
      const flap=box(town,c,dx,2.8,z+1.06,.44,.42,.08);
      gem(town,c,dx,2.56,z+1.06,.2,.13,.07);
    }
    for(let i=0;i<20;i++)gem(town,['#f28a4a','#a8cc5e','#e86a5a','#ffd76a'][i%4],x-1.2+rand()*2.4,1.52,z-.35+rand()*.8,.13,.14,.13);
    for(const s of [-1,1]){box(town,'#b98a52',x+s*1.75,.42,z+.5,.8,.8,.8);box(town,'#8a6a44',x+s*1.75,.86,z+.5,.84,.1,.84)}
    obstacles.push({x,z,w:1.45,d:.7});
  }
  stall(4.4,-8.6,'#d95f6a');stall(-4.6,-9.9,'#3f9a94');stall(-13.5,3.4,'#e8a13c');

  // 灯串
  function festoon(x,z,length){
    for(const end of [0,length])pillar(town,'#8a6a4a',x+end,1.95,z,.08,.14,3.9,8);
    for(let i=0;i<12;i++){const u=i/12,u2=(i+1)/12;
      const height=v=>3.92-.5*Math.sin(Math.PI*v);
      beam(town,'#7a6248',V(x+u*length,height(u),z),V(x+u2*length,height(u2),z),.025);
      if(i%2){const px=x+u*length,y=height(u)-.3;
        gem(town,['#f28a7a','#ffd76a','#7ad0c8','#f6a8c0'][i%4],px,y,z,.24,.32,.24);
        box(town,'#c9964c',px,y-.38,z,.07,.22,.07)}
    }
  }
  festoon(-12,-.9,6);festoon(6,4.4,6);festoon(-3,-7.6,6);festoon(-9,9.5,6);

  if(endBatch)endBatch(town,'town-art');
  // 洞天护符结界环
  const ward=group(home,0,0,4);ring(ward,'#8fe8e0',0,.45,0,2.52,.07);
  for(let i=0;i<12;i++){const a=i*Math.PI/6;gem(ward,'#b8f4ec',2.49*Math.cos(a),.89,2.49*Math.sin(a),.1,.24,.1)}
  // 第19轮 主线程优化：临时矩阵/向量复用（原每帧 new 4 个对象）、
  // 运河浪花 320 矩阵半频更新（位置由 t 驱动，半频无漂移）、
  // realm 门控（洞天不跑城镇浪花/喷泉水珠/水面，城镇不跑结界环）。
  const waveM=new T.Matrix4(),waveQ=new T.Quaternion(),waveP=new T.Vector3(),waveSC=new T.Vector3();
  let waveTick=0;
  return {live,ward,update(t,heroPos,realm){
    if(realm==='home'){ward.rotation.y=t*.3;return}
    groundTierTick(t,heroPos); // 第17轮 地面分块贴图分级（0.5s 一查）
    waterTex.offset.x=(t*.016)%1;waterTex.offset.y=Math.sin(t*.4)*.02;
    if((++waveTick)%2===0){
     waves.forEach(([x,z,w,i],j)=>{waveP.set(x+Math.sin(t*.6+i)*.27,.185,z);waveSC.set(w,.014,.021+.01*Math.sin(t*2+i));
       waveIM.setMatrixAt(j,waveM.compose(waveP,waveQ,waveSC))});
     waveIM.instanceMatrix.needsUpdate=true;}
    for(const [o,p,i] of jets)o.position.copy(p[Math.floor((t*12+i)%13)]);
  }};
}
