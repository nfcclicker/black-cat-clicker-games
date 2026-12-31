"use strict";

const aquariumDialog = byId("aquarium-dialog");
const aquariumCanvas = byId("aquarium-canvas");
const aquariumContext = aquariumCanvas.getContext("2d", { alpha: false });
const aquariumTank = byId("aquarium-tank");
const aquariumStatus = byId("aquarium-status");
const aquariumSprites = new Map();
let aquariumProgress;
let aquariumEpoch;
let swimmers = [];
let aquariumFrameId = 0;
let aquariumTime = 0;
let aquariumLastTime = 0;
let aquariumWidth = 0;
let aquariumHeight = 0;
let aquariumQuality = 1;
let slowAquariumFrames = 0;
let food = [];
let hearts = [];
let feeding = null;
let feedPending = false;
let aquariumEditing = false;
let aquariumNextFeed = 0;

function aquariumSprite(id) {
  if (aquariumSprites.has(id)) return aquariumSprites.get(id);
  const sprite = document.createElement("canvas");
  sprite.width = 192;
  sprite.height = 128;
  drawRareFish(sprite.getContext("2d"), rareById[id], 88, 64, 2);
  aquariumSprites.set(id, sprite);
  return sprite;
}

function swimmerFrom(id,index) {
  const seed=[...id].reduce((n,ch)=>n+ch.charCodeAt(0),index*73);
  const dir=index%2?1:-1;
  return {id,x:.22+.56*((index*.618+.14)%1),y:.18+.61*((index*.401+.08)%1),
    speed:18+seed%14,phase:seed%19,vx:dir*16,vy:0,facing:dir,turn:dir,reactUntil:0,bite:-10,
    goalX:dir===1?.86:.14,goalY:.18+((seed*37)%60)/100,nextTurn:aquariumTime+4+seed%5};
}
function swimSchool(dt){
  const w=aquariumWidth,h=aquariumHeight,t=aquariumTime;
  const size=Math.min(1,w/355),mx=43*size/w,my=Math.min(.25,38*size/h+.03);
  const claimed=new Set();
  for(const [i,f] of swimmers.entries()){
    const dx=(f.goalX-f.x)*w,dy=(f.goalY-f.y)*h;
    if(t>f.nextTurn||Math.hypot(dx,dy)<16){
      f.goalX=f.x>.5?mx+Math.random()*.2:1-mx-Math.random()*.2;
      f.goalY=my+Math.random()*(.86-my);
      f.nextTurn=t+5+Math.random()*6;
    }
    let target=null,dist=Infinity;
    for(const p of food){
      if(p.eaten||claimed.has(p))continue;
      const d=Math.hypot((p.x-f.x)*w,(p.y-f.y)*h);
      if(d<dist){dist=d;target=p}
    }
    let speed=f.speed;
    if(f.id==="jelly"||f.id==="seahorse")speed*=.56;
    if(f.id==="octopus"||f.id==="squid")speed*=1+.34*Math.sin(t*2+f.phase);
    let vx=(f.goalX-f.x)*w,vy=(f.goalY-f.y)*h;
    if(target){
      claimed.add(target);
      vx=(target.x-f.x)*w;vy=(target.y-f.y)*h;
      speed=Math.min(88+f.speed,24+dist*1.35);
      if(dist<27*size && Math.abs(vy)<17*size){
        target.eaten=true;feeding.eaten++;
        f.bite=t;f.reactUntil=t+.72;reactionHeart(f.x,f.y);
      }
    }
    const length=Math.max(1,Math.hypot(vx,vy));
    vx*=speed/length;vy*=speed/length;
    if(!target)vy+=Math.cos(t*.82+f.phase)*6;
    let pushX=0,pushY=0;
    for(const other of swimmers){
      if(f===other)continue;
      const x=(f.x-other.x)*w,y=(f.y-other.y)*h*1.55;
      const distance=Math.hypot(x,y),reach=(target?49:78)*size;
      if(distance>=reach)continue;
      const force=(1-distance/reach)*(target?46:78);
      pushX+=force*(distance?x/distance:Math.cos(i));pushY+=force*(distance?y/distance:Math.sin(i));
    }
    const ease=1-Math.exp(-dt*(target?5:2.6));
    f.vx+=(vx+clamp(pushX,-48,48)-f.vx)*ease;
    f.vy+=(vy+clamp(pushY,-48,48)-f.vy)*ease;
    f.x=clamp(f.x+f.vx*dt/w,mx,1-mx);
    f.y=clamp(f.y+f.vy*dt/h,my,.89-my*.55);
    if(Math.abs(f.vx)>5)f.turn=Math.sign(f.vx);
    f.facing+=clamp(f.turn-f.facing,-dt*4.5,dt*4.5);
  }
  for(const p of food)if(!p.eaten)p.y=Math.min(.78,p.y+dt*.042);
}

function syncAquariumFish() {
  const existing = [...swimmers];
  swimmers = aquariumProgress.aquarium.fish.map((id, index) => {
    const found = existing.findIndex(fish => fish?.id === id);
    if (found < 0) return swimmerFrom(id, index);
    const swimmer = existing[found];
    existing[found] = null;
    return swimmer;
  });
}

function renderAquariumControls() {
  const p = aquariumProgress;
  byId("aquarium-count").textContent = p.aquarium.fish.length + " / " + aquariumCapacity(levelInfo(p.xp).level) + " 匹";
  byId("aquarium-background-name").textContent = stagesById[p.aquarium.background].label;
  const list = byId("aquarium-fish-list");
  list.replaceChildren();
  for (const fish of rareFish) {
    const caught = p.collection[fish.id]?.count ?? 0;
    if (!caught) continue;
    const shown = p.aquarium.fish.filter(id => id === fish.id).length;
    const row = makeElement("li", undefined, "exhibit-row");
    const icon = makeElement("canvas");
    icon.width = 100; icon.height = 66;
    drawRareFish(icon.getContext("2d"), fish, 45, 33, 1.1);
    icon.setAttribute("aria-hidden", "true");
    const label = makeElement("div", undefined, "exhibit-label");
    label.append(makeElement("strong", fish.name), makeElement("small", "展示 " + shown + " ／ 捕獲 " + formatCount(caught)));
    const minus = makeElement("button", "−", "secondary");
    const plus = makeElement("button", "＋", "secondary");
    for (const [button, amount] of [[minus, -1], [plus, 1]]) {
      button.type = "button";
      button.setAttribute("aria-label", fish.name + (amount === 1 ? "を追加" : "を戻す"));
      button.disabled = aquariumEditing || (amount === 1
        ? shown >= caught || p.aquarium.fish.length >= aquariumCapacity(levelInfo(p.xp).level) : !shown);
      button.addEventListener("click", () => void editAquarium((aq, progress) => addExhibit(aq, progress, fish.id, amount)));
    }
    row.append(icon, label, minus, plus);
    list.append(row);
  }
  if (!list.children.length) list.append(makeElement("li", "おさかな図鑑の魚をキャッチすると、ここでえらべます。"));
  byId("aquarium-background-list").replaceChildren(...seaStages.map(stage => {
    const unlocked = p.aquarium.backgrounds.includes(stage.id);
    const row = makeElement("li");
    const button = makeElement("button", (unlocked ? "" : "🔒 ") + stage.label, "secondary");
    button.type = "button";
    button.setAttribute("aria-pressed", String(p.aquarium.background === stage.id));
    button.disabled = aquariumEditing;
    button.addEventListener("click", () => {
      if (unlocked) void editAquarium(aq => { aq.background = stage.id; });
      else aquariumStatus.textContent = stage.label + "で" + aquariumTargets[stage.id] +
        "点を達成すると解放（記録 " + (p.stageRecords[stage.id]?.best ?? 0) + "点）。";
    });
    const preview = document.createElement("canvas");
    preview.width = 144;
    preview.height = 74;
    const painter = preview.getContext("2d");
    if (!reefThumbs.has(stage.id)) {
      paintReef(painter,144,74,stage.id);
      reefThumbs.set(stage.id,preview);
    } else painter.drawImage(reefThumbs.get(stage.id),0,0);
    preview.setAttribute("aria-hidden", "true");
    const caption = makeElement("small", unlocked
      ? (stage.id === "coast" ? "初期解放" : "解放済み")
      : stage.label + " " + aquariumTargets[stage.id] + "点");
    button.prepend(preview);
    button.append(caption);
    row.append(button);
    return row;
  }));
}

async function editAquarium(edit) {
  if (aquariumEditing) return false;
  aquariumEditing = true;
  renderAquariumControls();
  try {
    const result = await saveAquariumEdit(edit, aquariumEpoch);
    aquariumProgress = result.progress;
    syncAquariumFish();
    aquariumStatus.textContent = result.unlocked.length
      ? "実績達成！ " + result.unlocked.map(m => m.name).join("・") : "水槽を保存しました。";
    refreshTitleProgress();
    return true;
  } catch (error) {
    aquariumStatus.textContent = error.name === "SaveConflict"
      ? "別の画面で更新されました。戻って開き直してください。" : error.message;
    return false;
  } finally { aquariumEditing = false; renderAquariumControls(); }
}

function resizeAquarium() {
  if (!aquariumDialog.open) return;
  if(!aquariumTank.clientWidth || !aquariumTank.clientHeight)return;
  aquariumWidth = aquariumTank.clientWidth;
  aquariumHeight = aquariumTank.clientHeight;
  const ratio = Math.min(devicePixelRatio || 1, aquariumQuality ? 2 : 1);
  aquariumCanvas.width = Math.round(aquariumWidth * ratio);
  aquariumCanvas.height = Math.round(aquariumHeight * ratio);
  drawAquarium(aquariumContext, aquariumWidth, aquariumHeight);
}
function stopAquariumAnimation() {
  cancelAnimationFrame(aquariumFrameId);
  aquariumFrameId = 0;
  aquariumLastTime = 0;
}
function startAquariumAnimation() {
  if (!aquariumFrameId && aquariumDialog.open && !document.hidden) aquariumFrameId = requestAnimationFrame(animateAquarium);
}
function reactionHeart(x, y) {
  if (hearts.length >= 24) hearts.shift();
  hearts.push({ x, y, at: aquariumTime });
}

function updateAquarium(dt) {
  swimSchool(dt);
  hearts = hearts.filter(heart => aquariumTime - heart.at < 1.5);
  if (feeding && !feedPending && !aquariumEditing && aquariumTime - feeding.at >= 6 &&
      (food.every(pellet => pellet.eaten) || aquariumTime - feeding.at >= 10)) {
    const completed = feeding.eaten > 0;
    feeding = null; food = [];
    if (completed) {
      feedPending = true;
      void editAquarium(aq => finishAquariumFeed(aq)).then(saved => {
        if (saved) aquariumStatus.textContent = "ごちそうさま！";
      }).finally(() => { feedPending = false; aquariumNextFeed = aquariumTime + 10; });
    } else {
      aquariumStatus.textContent = "エサはお片づけしたよ。またあげてみよう。";
      aquariumNextFeed = aquariumTime + 3;
    }
  }
  byId("feed-aquarium").disabled = !swimmers.length || Boolean(feeding) || feedPending || aquariumTime < aquariumNextFeed;
}

// The reef is drawn once per palette and size. The moving layers share the
// same coordinate system for live viewing and the 600 px photo export.
const nightReef = true;
const reefPalettes = nightReef ? {
  coast:["#172454","#304989","#5451a1","#9783df"], reef:["#2f205c","#643b88","#864c98","#dc93c7"],
  tropical:["#062e55","#11668c","#2c5b93","#76cfd1"], deep:["#090f32","#143062","#24326a","#39749a"],
  starlit:["#21123f","#432b82","#7150b4","#f6adcc"], phantom:["#0c244a","#265187","#594597","#66ebda"]
} : {
  coast:["#adf1f4","#65d3e5","#41accb","#fff3d7"], reef:["#ffe2c7","#ffb9be","#ae92c0","#ffe6c5"],
  tropical:["#caffde","#56decb","#289fad","#fff1c1"], deep:["#79caff","#3780bc","#214778","#82bccb"],
  starlit:["#c4b3ef","#797acc","#514f94","#ffd6c2"], phantom:["#f3daff","#b6a8ef","#7d77c9","#fee5fe"]
};
let reefCache = null;
const reefThumbs = new Map();
function tideGradient(c,y,end,colors) {
  const g=c.createLinearGradient(0,y,0,end);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}
function reefDot(c,x,y,w,h,color,angle=0) {
  c.fillStyle=color; c.beginPath(); c.ellipse(x,y,w,h,angle,0,Math.PI*2); c.fill();
}
function reefGlow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+"00");
  c.fillStyle=g; c.fillRect(x-r,y-r,2*r,2*r);
}
function paintReef(c,w,h,id) {
  const [sky,sea,deep,sand]=reefPalettes[id], night=nightReef;
  const s=Math.min(w/360,h/395,1.45);
  let seed=137+id.charCodeAt(1);
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  function shape(path,fill,stroke,line=1) {
    const p=new Path2D(path);
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke(p)}
  }
  function at(x,y,z,fn,angle=0) {
    c.save();c.translate(x,y);c.rotate(angle);c.scale(z,z);fn();c.restore();
  }
  c.save();c.lineCap="round";c.lineJoin="round";
  c.fillStyle=tideGradient(c,0,h,[sky,sea,deep]);c.fillRect(0,0,w,h);
  reefGlow(c,w*.48,h*.34,Math.max(w,h*.68),night?"#85a1ff40":"#e1fffab0");
  if(night){
    const x=w*.753,y=h*.145,r=25*s;
    reefGlow(c,x,y,r*4,"#fce2c283");reefGlow(c,x,y,r*1.8,"#fff2bfaa");
    reefDot(c,x,y,r,r,tideGradient(c,y-r,y+r,["#ffffed","#ffe2a5"]));
    for(const [u,v,d] of [[-.48,-.21,.18],[-.26,-.43,.09],[.32,.51,.13]])reefDot(c,x+r*u,y+r*v,r*d,r*d,"#ffe09a80");
  }else reefGlow(c,w*.27,0,w*.84,"#ffffebbe");
  for(let i=0;i<58;i++){
    const x=rnd()*w,y=rnd()*h*.7,r=(.55+rnd())*s;
    reefDot(c,x,y,r,r,night?"#fffcdf90":"#e8ffff82");
    if(i%8===0)at(x,y,r,()=>shape("M0 -5 Q.7 -.4 4 0 Q.5 .5 0 5 Q-.7 .5 -4 0 Q-.4 -.5 0 -5","#ffffe6dc"));
  }
  for(let j=0;j<3;j++){
    const y=h*(.76+j*.055);
    c.fillStyle=[night?"#29275657":"#297ba339",night?"#23205888":"#207e9173",night?"#221d50":"#429eab"][j];
    c.beginPath();c.moveTo(0,h);c.lineTo(0,y-72*s);
    for(let i=0;i<14;i++){
      const a=i/14,b=(i+1)/14,top=y-(Math.abs(b-.5)*120+rnd()*24)*s;
      c.bezierCurveTo(w*a,top-20*s,w*b,top-20*s,w*b,top+7*s);
    }
    c.lineTo(w,h);c.fill();
  }
  // Rolling banks and fine sand ripples.
  c.fillStyle=tideGradient(c,h*.83,h,night?[sand,"#665ba7","#3d356e"]:["#fffff5",sand,"#f3c59e"]);
  c.beginPath();c.moveTo(0,h*.83);c.bezierCurveTo(w*.28,h*.82,w*.35,h*.95,w*.74,h*.87);
  c.quadraticCurveTo(w*.9,h*.84,w,h*.86);c.lineTo(w,h);c.lineTo(0,h);c.fill();
  for(let i=0;i<120;i++){
    const x=rnd()*w,y=h*(.896+.1*rnd()),r=(.5+2*rnd())*s;
    reefDot(c,x,y,r,r*.5,i%2?"#ffffff70":"#80517d37");
  }
  function coral(x,y,z,mirror,warm){
    at(x,y,z,()=>{
      c.scale(mirror,1);
      const branches="M0 0 Q-5 -23 2 -44 Q8 -61 5 -95 M0 -34 Q-25 -31 -23 -54 L-21 -66 M-22 -51 Q-38 -52 -36 -72 M3 -54 Q25 -48 25 -72 M4 -74 Q-12 -73 -10 -89 M-1 -17 Q33 -16 34 -44 M31 -32 Q48 -32 46 -54 M5 -81 Q17 -81 18 -103";
      if(night)reefGlow(c,6,-52,74,warm?"#fc90ff56":"#956aff7a");
      const shades=night?(warm?["#ffb8ff","#be65eb","#702ca4"]:["#d4baff","#8968eb","#5036a4"]):
        warm?["#ffdf85","#ff985c","#dc625c"]:["#ffb8c3","#ff7887","#d54e71"];
      shape(branches,null,night?"#553391":"#c9546966",11);
      shape(branches,null,tideGradient(c,-100,0,shades),9);
      for(const [u,v] of [[5,-95],[-21,-66],[-36,-72],[25,-72],[-10,-89],[34,-44],[46,-54],[18,-103]]){
        reefDot(c,u,v,4.5,5,shades[0]);reefDot(c,u-1,v-2,2,1.2,"#fff9e4d9");
        if(night)reefGlow(c,u,v,11,"#fccaff86");
      }
      for(let j=0;j<7;j++)reefDot(c,2*Math.sin(j)-1,-8-j*9,1.4,2,"#fff5cc8a");
    });
  }
  function stone(x,y,z){
    at(x,y,z,()=>{
      reefDot(c,0,0,32,6,"#41346133");
      shape("M-29 -4 Q-29 -20 -15 -25 C3 -35 21 -26 27 -9 Q36 3 9 3 Q-26 6 -29 -4Z",
        tideGradient(c,-29,3,night?["#918bd0","#484d91","#2b305d"]:["#c4d9d9","#89acb5","#658699"]));
      shape("M-21 -15 Q-15 -25 -4 -24",null,"#efffff85",3);
      reefDot(c,10,-13,3,2,"#26386238");reefDot(c,15,-9,1.6,1.3,"#26386238");
    });
  }
  for(const side of [0,1]){
    const edge=side?w:0,dir=side?-1:1;
    stone(edge+dir*21*s,h*.86,s*1.6);
    coral(edge+dir*22*s,h*.84,s*(side?.92:1.16),dir,!!side);
    coral(edge+dir*72*s,h*.9,s*(side?.73:.54),dir,!side);
    for(let i=0;i<5;i++)stone(edge+dir*(i*19+5)*s,h*(.884+rnd()*.04),s*(1.26-i*.19));
  }
  at(w*.67,h*.947,s*.88,()=>{
    reefDot(c,0,7,19,4,"#41265438");
    shape("M-5 7 Q-24 -3 -15 -10 Q-12 -16 -7 -13 Q0 -21 6 -13 Q14 -17 17 -8 Q21 -1 5 7Z",
      tideGradient(c,-18,8,["#fffdf0","#ffd5d0","#f199ac"]),"#b06793",1.3);
    for(let i=-2;i<=2;i++)shape("M0 6 Q"+(i*4)+" -2 "+(i*6)+" -11",null,"#e491a7",1.3);
    reefDot(c,0,6,5,2,"#fff3e2");
  },.27);
  at(w*.304,h*.93,s,()=>{
    reefDot(c,0,7,21,4,"#41265438");
    shape("M-4 -6 Q0 -26 5 -6 Q26 -9 10 3 Q18 22 0 10 Q-17 22 -10 3 Q-27 -10 -4 -6Z",
     tideGradient(c,-15,14,["#ffdd83","#ff9163","#ed6773"]),"#c95e688c",1.3);
    for(let j=0;j<5;j++){reefDot(c,0,-8,1.5,1.5,"#fff3ba");c.rotate(2*Math.PI/5)}
    for(const x of [-3,3])reefDot(c,x,0,1.2,1.8,"#683e48");
    shape("M-1 3 Q0 4.5 1 3",null,"#683e48",1);
  },-.24);
  c.restore();
}

function aquariumBackdrop(c,w,h) {
  const id=aquariumProgress.aquarium.background, night=nightReef;
  const key=[id,w,h,c.canvas.width,c.canvas.height].join("/");
  if(reefCache?.key!==key){
    const layer=document.createElement("canvas");
    layer.width=c.canvas.width;layer.height=c.canvas.height;
    const paint=layer.getContext("2d");
    paint.scale(layer.width/w,layer.height/h);
    paintReef(paint,w,h,id);
    reefCache={key,layer};
  }
  c.drawImage(reefCache.layer,0,0,w,h);
  const t=reducedMotion.matches?0:aquariumTime;
  c.save();
  for(let i=0;i<(aquariumQuality?6:3);i++){
    const x=(night?.76:.26)*w+(i-2.5)*w*.095+Math.sin(t*.36+i)*7;
    const slope=(i-2.5)*.14+(night?-.23:.14)+Math.sin(t*.29+i)*.04;
    c.save();c.translate(x,night?h*.14:0);c.transform(1,0,slope,1,0,0);
    const span=w*(.055+.014*(i%3));
    const light=c.createLinearGradient(-span,0,span,0);
    light.addColorStop(0,"#ffffff00");light.addColorStop(.38,night?"#bbcfff":"#ffffeb");light.addColorStop(1,"#ffffff00");
    c.globalAlpha=(night?.056:.13)+.025*Math.sin(i+t*.64);
    c.fillStyle=light;c.fillRect(-span,0,span*2,h);c.restore();
  }
  if(!night)for(let j=0;j<4;j++){
    c.beginPath();c.moveTo(0,0);
    for(let i=0;i<=40;i++){
      const x=i*w/40,y=4+j*5+Math.sin(i*.47+t*.65+j)*3+Math.cos(i*.8-t*.4)*1.6;
      c.lineTo(x,y);
    }
    c.lineTo(w,0);c.fillStyle="#ffffff30";c.fill();
  }
  for(let i=0;i<(aquariumQuality?24:11);i++){
    const x=w*((i*.38197+.08)%1)+Math.sin(t*.74+i)*7;
    const y=h*(.92-((t*(.017+.004*(i%5))+i*.213)%.95));
    if(night){
      const a=.5+.46*Math.sin(i*5+t*1.3);
      c.globalAlpha=a;
      reefDot(c,x+13,y*.92,3,3,"#78edff38");reefDot(c,x+13,y*.92,1.35,1.35,"#c6fff7");c.globalAlpha=1;
    }
    const r=1.8+(i*7%11)*.48;
    reefDot(c,x,y,r,r,"#e0ffff17");
    c.strokeStyle="#e4ffff8a";c.lineWidth=.9;c.stroke();
    reefDot(c,x-.33*r,y-.44*r,r*.34,r*.19,"#ffffffdc",-.6);
  }
  c.restore();
}
function wavingGarden(c,w,h){
  const s=Math.min(w/360,h/395,1.45),t=reducedMotion.matches?0:aquariumTime;
  for(const side of [0,1]){
    c.save();c.translate(side?w:0,h*.99);c.scale(side?-s:s,s);
    for(let j=0;j<2;j++){
      c.save();c.translate(j?56:18,j?1:-14);c.scale(j?.62:1,j?.56:1);
      const colors=nightReef?[["#6cfbff","#2994e6","#4046ae"],["#b2ffff","#43bde0","#2648a4"]]:
        [["#c8f587","#50c391","#167e83"],["#ebff97","#80d978","#239e8b"]];
      const fills=colors.map(a=>tideGradient(c,-110,0,a));
      for(let i=0;i<7;i++){
        const len=63+((i*37+side*17)%71),bend=Math.sin(t*.88+i+side)*9;
        c.save();c.rotate((i-3)*.222+Math.sin(t*.65+i*.8+j)*.065);
        c.beginPath();c.moveTo(0,0);
        c.bezierCurveTo(-19,-len*.4,8+bend,-len*.64,bend,-len);
        c.bezierCurveTo(24+bend,-len*.78,3,-len*.44,5,-3);
        c.fillStyle=fills[i%2];c.fill();
        c.strokeStyle=nightReef?"#a4faff81":"#fbffc982";c.lineWidth=1.5;
        c.beginPath();c.moveTo(0,-5);c.quadraticCurveTo(-4,-len*.41,bend+5,-len*.8);c.stroke();c.restore();
      }
      c.restore();
    }
    for(let i=0;i<6;i++){
      const x=i*14,r=16-i*1.4,y=-3-Math.sin(i*4)*4;
      reefDot(c,x,y,r,r*.81,nightReef?"#525395":"#91afb1");
      reefDot(c,x-3,y-r*.46,r*.5,r*.17,"#ffffff63",-.2);
    }
    c.restore();
  }
}

function drawSwimmer(c,f,w,h){
  const t=aquariumTime,still=reducedMotion.matches,kind=rareById[f.id];
  const scale=1.215*Math.min(1,w/355);
  const phase=t*(3.6+f.speed*.07)+f.phase;
  const bite=still?0:Math.max(0,1-(t-f.bite)/.56)*Math.abs(Math.sin((t-f.bite)*14));
  c.save();
  c.translate(f.x*w,f.y*h+(still?0:Math.sin(t*1.6+f.phase)*3.6));
  if(aquariumQuality && kind.tier>=3)reefGlow(c,0,0,43*scale,kind.tier===5?"#fff1a574":"#f9e7ff55");
  const turn=still?f.turn:Math.sin(f.facing*Math.PI/2);
  c.scale(-Math.sign(turn||f.turn)*(.32+.68*Math.abs(turn))*scale,scale);
  if(!still)c.rotate(-clamp(f.vy*.004,-.26,.26)+Math.sin(phase*.5)*.035);
  if(f.reactUntil>t)c.scale(1.06,1.06);
  c.scale(1-bite*.13,1+bite*.16);
  const sprite=aquariumSprite(f.id);
  const wiggle=still?0:Math.sin(phase)*(.17+Math.min(.12,Math.abs(f.vx)*.002));
  // Shear around the join. The two edges stay coincident at every angle.
  if(f.id==="jelly"||f.id==="seahorse"){
    c.drawImage(sprite,0,0,192,72,-44,-32,96,36);
    c.translate(0,4);c.transform(1,0,wiggle*.6,1,0,0);
    c.drawImage(sprite,0,72,192,56,-44,0,96,28);
  }else{
    c.drawImage(sprite,0,0,116,128,-44,-32,58,64);
    c.translate(14,0);c.transform(1-Math.abs(wiggle)*.36,wiggle,0,1,0,0);
    c.drawImage(sprite,116,0,76,128,0,-32,38,64);
  }
  c.restore();
}

function drawAquarium(painter, width, height) {
  painter.setTransform(painter.canvas.width / width, 0, 0, painter.canvas.height / height, 0, 0);
  aquariumBackdrop(painter, width, height);
  painter.save(); painter.beginPath(); painter.rect(0, 0, width, height); painter.clip();
  for (const fish of swimmers) drawSwimmer(painter, fish, width, height);
  wavingGarden(painter,width,height);
  for(const pellet of food) if(!pellet.eaten){
    const x=pellet.x*width,y=pellet.y*height;
    reefDot(painter,x,y,5,5,"#a05132");
    reefDot(painter,x,y-1,4.2,4.2,"#ffb148");
    reefDot(painter,x-1,y-2,1.6,1.3,"#fff3ad");
  }
  for (const heart of hearts) {
    const age = aquariumTime - heart.at;
    painter.save(); painter.translate(heart.x * width, heart.y * height - 22 - age * 23);
    painter.globalAlpha = 1 - age / 1.5; painter.fillStyle = "#fb548c";
    painter.beginPath(); painter.moveTo(0, 3);
    painter.bezierCurveTo(-16, -6, -7, -16, 0, -8); painter.bezierCurveTo(7, -16, 16, -6, 0, 3); painter.fill(); painter.restore();
  }
  painter.restore();
}

function animateAquarium(now) {
  aquariumFrameId = 0;
  if (!aquariumDialog.open || document.hidden) { aquariumLastTime = 0; return; }
  const frameTime = aquariumLastTime ? now - aquariumLastTime : 16;
  const interval=reducedMotion.matches?65:aquariumQuality?30:39;
  if (aquariumLastTime && frameTime<interval) { startAquariumAnimation(); return; }
  const dt = Math.min(.095, frameTime / 1000);
  aquariumLastTime = now; aquariumTime += dt;
  slowAquariumFrames = frameTime > 55 ? slowAquariumFrames + 1 : Math.max(0, slowAquariumFrames - 1);
  if (aquariumQuality && slowAquariumFrames > 25) { aquariumQuality = 0; resizeAquarium(); }
  updateAquarium(dt);
  drawAquarium(aquariumContext, aquariumWidth, aquariumHeight);
  startAquariumAnimation();
}

async function openAquarium(embedded = false) {
  if (state !== "title" || !gameAccessAllowed || aquariumDialog.open) return;
  refreshTitleProgress();
  aquariumProgress = savedProgress; aquariumEpoch = aquariumProgress.saveEpoch;
  if (!aquariumProgress.aquarium.initialized) {
    const result = await saveAquariumEdit((aq, progress) => {
      if (aq.initialized) return; aq.fish = initialAquariumFish(progress); aq.peak = Math.max(aq.peak, aq.fish.length); aq.initialized = true;
    }, aquariumEpoch);
    aquariumProgress = result.progress;
  }
  aquariumStatus.textContent = "";
  aquariumQuality = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2 ? 0 : 1;
  aquariumDialog.classList.remove("viewing"); byId("view-aquarium").setAttribute("aria-pressed", "false");
  byId("aquarium-fish-panel").hidden = true; byId("aquarium-background-panel").hidden = true;
  syncAquariumFish(); renderAquariumControls();
  if (embedded) aquariumDialog.show(); else aquariumDialog.showModal();
  resizeAquarium();
  startAquariumAnimation();
}
byId("show-aquarium").addEventListener("click", async () => {
  const button = byId("show-aquarium");
  button.disabled = true;
  try { await openAquarium(); } catch (error) { reportSaveError(error); }
  finally { button.disabled = false; }
});
byId("close-aquarium").addEventListener("click", () => aquariumDialog.close());
aquariumDialog.addEventListener("cancel", stopAquariumAnimation);
aquariumDialog.addEventListener("close", () => {
  stopAquariumAnimation(); reefCache=null; tankTap=null; food = []; hearts = []; feeding = null; refreshTitleProgress();
});
new ResizeObserver(resizeAquarium).observe(aquariumTank);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopAquariumAnimation(); else startAquariumAnimation(); });
window.addEventListener("pagehide", stopAquariumAnimation);
window.addEventListener("storage", event => {
  if (![progressKey, saveHistoryKey].includes(event.key) || !aquariumDialog.open) return;
  const latest = readProgress();
  if (latest.saveEpoch !== aquariumEpoch) { aquariumDialog.close(); reportSaveError(saveConflict()); return; }
  aquariumProgress = latest; syncAquariumFish(); renderAquariumControls();
});
function toggleAquariumView() {
  const viewing = aquariumDialog.classList.toggle("viewing");
  byId("view-aquarium").setAttribute("aria-pressed", String(viewing));
  if (viewing) { byId("aquarium-fish-panel").hidden = true; byId("aquarium-background-panel").hidden = true; }
  resizeAquarium();
}
byId("view-aquarium").addEventListener("click", toggleAquariumView);
let tankTap=null;
aquariumCanvas.addEventListener("pointerdown",e=>{
  tankTap=e.isPrimary && e.button===0 ? {id:e.pointerId,x:e.clientX,y:e.clientY}:null;
  if(tankTap)aquariumCanvas.setPointerCapture(e.pointerId);
});
aquariumCanvas.addEventListener("pointermove",e=>{
  if(tankTap && Math.hypot(e.clientX-tankTap.x,e.clientY-tankTap.y)>9)tankTap=null;
});
aquariumCanvas.addEventListener("pointercancel",()=>{tankTap=null});
aquariumCanvas.addEventListener("pointerup",e=>{
  const tap=tankTap;tankTap=null;
  if(!tap||tap.id!==e.pointerId||Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>9)return;
  const r=aquariumCanvas.getBoundingClientRect();
  const x=e.clientX-r.left,y=e.clientY-r.top;
  const fish=[...swimmers].reverse().find(f=>Math.hypot((f.x*r.width-x)/39,(f.y*r.height-y)/27)<Math.min(1,r.width/355));
  if(!fish){toggleAquariumView();return}
  fish.reactUntil=aquariumTime+1.1; reactionHeart(fish.x,fish.y);
  aquariumStatus.textContent=rareById[fish.id].name+"がごきげん！";
});
for(const type of ["contextmenu","gesturestart","gesturechange","touchmove","dblclick"]){
  aquariumCanvas.addEventListener(type,e=>{if(e.cancelable)e.preventDefault()},{passive:false});
}

for (const [button, panel, other] of [
  ["choose-aquarium-fish", "aquarium-fish-panel", "aquarium-background-panel"],
  ["choose-aquarium-background", "aquarium-background-panel", "aquarium-fish-panel"],
]) {
  byId(button).addEventListener("click", () => {
    byId(panel).hidden = !byId(panel).hidden; byId(other).hidden = true;
    if (!byId(panel).hidden) byId(panel).scrollIntoView({ block: "nearest" });
  });
}
byId("feed-aquarium").addEventListener("click", () => {
  if (!swimmers.length || feeding || feedPending || aquariumTime < aquariumNextFeed) return;
  feeding = { at: aquariumTime, eaten: 0 };
  const count=Math.min(5,swimmers.length+1);
  food=Array.from({length:count},(_,i)=>({
    x:.50+(i-(count-1)/2)*.115,y:.115+.047*(i%2)+.018*Math.cos(i*2),eaten:false
  }));
  byId("feed-aquarium").disabled = true; aquariumStatus.textContent = "もぐもぐタイム。";
});
byId("photo-aquarium").addEventListener("click", async () => {
  const button = byId("photo-aquarium"); button.disabled = true;
  try {
    const scene = document.createElement("canvas");
    scene.width = 600;
    scene.height = Math.round(600 * aquariumHeight / aquariumWidth);
    drawAquarium(scene.getContext("2d"), aquariumWidth, aquariumHeight);
    const photo = document.createElement("canvas");
    photo.width = 600;
    photo.height = scene.height + 124;
    const painter = photo.getContext("2d");
    painter.fillStyle = "#faf5e9";
    painter.fillRect(0, 0, photo.width, photo.height);
    painter.drawImage(scene, 0, 76);
    painter.fillStyle = "#3b3642";
    painter.textAlign = "center";
    painter.font = '900 27px "Yu Gothic", sans-serif';
    painter.fillText("マイ水族館", 300, 32);
    painter.font = '700 17px "Yu Gothic", sans-serif';
    painter.fillText("Lv. " + levelInfo(aquariumProgress.xp).level + " ／ " +
      stagesById[aquariumProgress.aquarium.background].label, 300, 59);
    painter.font = '900 21px "Yu Gothic", sans-serif';
    painter.fillText("おさかなキャッチ 黒猫版", 300, photo.height - 18);
    const blob = await new Promise((resolve, reject) => photo.toBlob(result => result ? resolve(result) : reject(new Error("写真を作成できませんでした。")), "image/png"));
    const file = new File([blob], "black-cat-aquarium-" + localPlayDay() + ".png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ title: "マイ水族館", files: [file] }); } catch (error) {
        if (error.name === "AbortError") return;
        downloadArchive(file);
      }
    } else downloadArchive(file);
    aquariumStatus.textContent = "水族館の写真をつくりました。";
  } catch (error) { aquariumStatus.textContent = error.message || "写真を保存できませんでした。"; }
  finally { button.disabled = false; }
});
