"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const canvas = $("#game");
const ctx = canvas.getContext("2d", { alpha: false });
ctx.imageSmoothingEnabled = true;

const W = canvas.width;
const H = canvas.height;
const LANE = { left: 55, right: 1225, top: 372, bottom: 660 };
const query = new URLSearchParams(location.search);
const TEST_MODE = query.get("test") === "1";
const AUTOSTART = query.get("autostart") === "1";
// v0.7 是专门的手机点击即玩版本：触控 UI 默认强制开启，避免部分本地浏览器识别不到触屏。
const DETECTED_TOUCH_DEVICE = query.get("mobile") === "1" ||
  navigator.maxTouchPoints > 0 ||
  ("ontouchstart" in window) ||
  matchMedia("(pointer: coarse)").matches ||
  /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent);
const IS_TOUCH_DEVICE = true;
let mobileUiEnabled = true;
const mobileInput = { x: 0, y: 0, active: false, pointerId: null };
function applyMobileUiClass() {
  document.body.classList.toggle("touch-device", DETECTED_TOUCH_DEVICE);
  document.body.classList.toggle("mobile-ui", mobileUiEnabled);
}
applyMobileUiClass();

function haptic(pattern = 16) {
  if (!IS_TOUCH_DEVICE || !navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch (_) {}
}

function resetMobileInput() {
  mobileInput.x = 0;
  mobileInput.y = 0;
  mobileInput.active = false;
  mobileInput.pointerId = null;
  const knob = document.querySelector("#joystick-knob");
  if (knob) knob.style.transform = "translate(0px, 0px)";
}

const safeStorage = {
  get(key, fallback = null) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
      return true;
    } catch (_) {
      return false;
    }
  }
};

const ASSETS = {
  bg: "assets/game/environments/rural_background_refined.jpg",
  hero: {
    idle: [0,1,2,3].map(i => `assets/game/characters/player/hero_idle_${i}.png`),
    run: [0,1,2,3,4,5,6].map(i => `assets/game/characters/player/hero_run_${i}.png`),
    attack: [0,1,2,3,4,5].map(i => `assets/game/characters/player/hero_attack_${i}.png`),
    salt: "assets/game/characters/player/hero_salt_throw.png",
    eat: "assets/game/characters/player/hero_eat.png",
    hurt: "assets/game/characters/player/hero_hurt.png",
    knockback: "assets/game/characters/player/hero_knockback.png",
    victory: "assets/game/characters/player/hero_victory.png",
    grass: "assets/game/characters/player/hero_grass_strand.png",
    saltBag: "assets/game/characters/player/hero_salt_bag_pose.png"
  },
  snail: {
    front: "assets/game/enemies/snails/snail_front.png",
    side: "assets/game/enemies/snails/snail_side.png",
    back: "assets/game/enemies/snails/snail_back.png",
    crawl: [0,1].map(i => `assets/game/enemies/snails/snail_crawl_${i}.png`),
    hit: "assets/game/enemies/snails/snail_hit.png",
    stunned: "assets/game/enemies/snails/snail_stunned.png",
    dead: "assets/game/enemies/snails/snail_dead.png",
    bossIdle: "assets/game/enemies/snails/giant_snail_action_idle.png",
    bossAlt: "assets/game/enemies/snails/giant_snail_alt.png",
    bossLunge: "assets/game/enemies/snails/giant_snail_lunge.png",
    bossSpin: "assets/game/enemies/snails/giant_snail_shell_spin.png",
    bossStunned: "assets/game/enemies/snails/giant_snail_stunned.png",
    bossDead: "assets/game/enemies/snails/giant_snail_death.png",
    bossConcept: "assets/game/enemies/snails/giant_snail_idle.png"
  },
  poop: {
    tiny: "assets/game/hazards/poop_tiny.png",
    small: "assets/game/hazards/poop_small.png",
    medium: "assets/game/hazards/poop_medium.png",
    large: "assets/game/hazards/poop_large.png",
    active: "assets/game/hazards/poop_active.png",
    warning: "assets/game/hazards/poop_warning.png",
    puddle: "assets/game/hazards/poop_puddle.png",
    toxic: "assets/game/hazards/poop_toxic_puddle.png"
  }
};

const GALLERY = [
  ["original_face.jpg", "原始主角表情参考"],
  ["master_style_sheet.png", "角色造型、配件与动作总设计"],
  ["character_animation_sheet.png", "主角完整动画设计板"],
  ["snail_enemy_sheet.png", "蜗牛敌人与巨型Boss设计板"],
  ["hazards_pickups_sheet.png", "粑粑障碍、食物与道具设计板"],
  ["props_vfx_sheet.png", "武器、场景道具与特效设计板"],
  ["rural_tileset_sheet.png", "农村关卡拼装素材设计板"],
  ["stage_concept_sheet.png", "四阶段关卡与最终厕所宇宙"],
  ["ui_design_sheet.png", "界面、技能卡与HUD设计板"],
  ["npc_cutscene_sheet.png", "角色2、旁白、记忆幽灵与Boss设计板"],
  ["refined_overview.png", "精修切割素材总览"]
].map(([file, title]) => ({src:`assets/gallery/${file}`, title}));

const images = new Map();
let loadedCount = 0;
let assetErrors = [];

function assetUrl(src) {
  return (window.__EMBEDDED_ASSETS && window.__EMBEDDED_ASSETS[src]) || src;
}

function flattenAssets(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach(v => flattenAssets(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach(v => flattenAssets(v, out));
  return out;
}

const requiredPaths = [...new Set(flattenAssets(ASSETS))]; // 图鉴大图改为按需加载，手机启动更快

function loadImage(src) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      images.set(src, img);
      loadedCount++;
      $("#loading-text").textContent = `加载素材 ${loadedCount} / ${requiredPaths.length}`;
      resolve();
    };
    img.onerror = () => {
      assetErrors.push(src);
      loadedCount++;
      $("#loading-text").textContent = `加载素材 ${loadedCount} / ${requiredPaths.length}`;
      resolve();
    };
    img.src = assetUrl(src);
  });
}

const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
const rand = (a,b) => a + Math.random()*(b-a);
const choice = arr => arr[Math.floor(Math.random()*arr.length)];

function showOverlay(id) { $(`#${id}`).classList.add("visible"); }
function hideOverlay(id) { $(`#${id}`).classList.remove("visible"); }
function hideAllOverlays() {
  ["menu","dialogue","upgrade","pause","result","help","gallery"].forEach(hideOverlay);
}
let toastTimer = 0;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove("show"), 1200);
}

class AudioBox {
  constructor(){ this.ctx = null; }
  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume();
  }
  beep(freq=300, dur=.07, type="square", vol=.035) {
    if (!this.ctx) return;
    const o=this.ctx.createOscillator(), g=this.ctx.createGain();
    o.type=type; o.frequency.value=freq; g.gain.value=vol;
    o.connect(g); g.connect(this.ctx.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(.0001,this.ctx.currentTime+dur);
    o.stop(this.ctx.currentTime+dur);
  }
}
const audio = new AudioBox();

class Player {
  constructor() {
    this.x=180; this.y=540; this.w=82; this.h=112;
    this.maxHp=100; this.hp=100; this.speed=260;
    this.level=1; this.xp=0; this.xpNeed=80;
    this.frenzy=0; this.frenzyTime=0;
    this.facing=1; this.state="idle"; this.frameTime=0;
    this.stateTimer=0; // 只控制吃/受伤/盐爆等短动作，不再和动画帧计时混用
    this.attackTime=0; this.attackHit=new Set(); this.invuln=0;
    this.saltCd=0; this.attackDamage=1; this.attackRange=128;
    this.eatRange=110; this.dead=false;
  }
  get frenzyActive(){ return this.frenzyTime>0; }
  startShortState(state, duration){
    this.state=state;
    this.stateTimer=Math.max(this.stateTimer, duration);
    this.frameTime=0;
  }
  update(dt, game) {
    if (this.dead) return;
    this.frameTime += dt;
    this.invuln=Math.max(0,this.invuln-dt);
    this.saltCd=Math.max(0,this.saltCd-dt);
    if (this.frenzyTime>0) {
      this.frenzyTime=Math.max(0,this.frenzyTime-dt);
      if (this.frenzyTime===0) { this.frenzy=0; toast("智慧恢复了……停止乱吃！"); }
    }

    // 攻击独立计时：有效帧结束后必然退出，不依赖贴图或动画回调，避免卡死。
    if (this.attackTime>0) {
      this.attackTime=Math.max(0,this.attackTime-dt);
      this.state="attack";
      const active = this.attackTime < .27 && this.attackTime > .10;
      if (active) this.hitAttack(game);
      if(this.attackTime<=0) this.state="idle";
      this.x=clamp(this.x,LANE.left,LANE.right);
      this.y=clamp(this.y,LANE.top,LANE.bottom);
      return;
    }

    // 短硬直和吃东西动作使用 stateTimer；到点强制恢复移动。
    if(this.stateTimer>0){
      this.stateTimer=Math.max(0,this.stateTimer-dt);
      if(this.stateTimer<=0 && ["hurt","eat","salt"].includes(this.state)){
        this.state="idle";
      }
    }
    if(this.stateTimer>0 && ["hurt","eat","salt"].includes(this.state)){
      this.x=clamp(this.x,LANE.left,LANE.right);
      this.y=clamp(this.y,LANE.top,LANE.bottom);
      return;
    }

    let dx=(keys.has("ArrowRight")||keys.has("KeyD")?1:0)-(keys.has("ArrowLeft")||keys.has("KeyA")?1:0);
    let dy=(keys.has("ArrowDown")||keys.has("KeyS")?1:0)-(keys.has("ArrowUp")||keys.has("KeyW")?1:0);
    // 手机虚拟摇杆与键盘可以同时工作；最终统一归一化，斜向移动不会加速。
    dx += mobileInput.x;
    dy += mobileInput.y;
    if(dx||dy){
      const l=Math.hypot(dx,dy); dx/=l; dy/=l;
      const mult=this.frenzyActive?1.2:1;
      this.x+=dx*this.speed*mult*dt; this.y+=dy*this.speed*mult*dt;
      if(dx) this.facing=Math.sign(dx);
      this.state="run";
    } else this.state="idle";
    this.x=clamp(this.x,LANE.left,LANE.right);
    this.y=clamp(this.y,LANE.top,LANE.bottom);
  }
  attack(game) {
    if(this.dead || this.attackTime>0 || this.stateTimer>0) return;
    this.attackTime=.38; this.attackHit.clear(); this.state="attack"; this.frameTime=0;
    haptic(14);
    audio.beep(150,.07,"sawtooth",.04);
  }
  hitAttack(game) {
    for(const enemy of game.enemies){
      if(enemy.dead || this.attackHit.has(enemy.id)) continue;
      const ahead=(enemy.x-this.x)*this.facing;
      if(ahead>-20 && ahead<this.attackRange && Math.abs(enemy.y-this.y)<78){
        this.attackHit.add(enemy.id);
        enemy.hit(this.attackDamage, this.facing, game);
        game.floater("命中！",enemy.x,enemy.y-80,"#ffd35e");
        game.shake=5; haptic(18); audio.beep(95,.09,"square",.055);
      }
    }
  }
  salt(game) {
    if(this.dead || this.saltCd>0 || this.attackTime>0 || this.stateTimer>0) return;
    this.saltCd=4.5; this.startShortState("salt", .34);
    game.effects.push({type:"ring",x:this.x,y:this.y,t:.45,max:.45});
    for(const enemy of game.enemies){
      if(!enemy.dead && dist(this,enemy)<240) enemy.hit(2,this.x<enemy.x?1:-1,game);
    }
    toast("盐爆！");
    haptic([18, 24, 36]);
    audio.beep(620,.15,"sine",.045);
  }
  eat(game) {
    if(this.dead || this.attackTime>0 || this.stateTimer>0) return;
    let nearest=null, best=this.eatRange;
    for(const enemy of game.enemies){
      if(!enemy.dead || enemy.eaten || enemy.corpseAge<1.1) continue;
      const d=dist(this,enemy); if(d<best){best=d;nearest=enemy;}
    }
    if(!nearest){ toast("活的我不敢抓……或者还没死够久。"); return; }
    nearest.eaten=true;
    haptic(24);
    this.startShortState("eat", .32);
    const gain=nearest.boss?160:nearest.corpseAge>5?55:nearest.corpseAge>2.5?38:25;
    this.gainXp(gain,game);
    this.hp=Math.min(this.maxHp,this.hp+10);
    this.frenzy=Math.min(100,this.frenzy+30);
    game.floater(`吃掉！ +${gain}经验`,nearest.x,nearest.y-75,"#9cff67");
    if(this.frenzy>=100 && !this.frenzyActive){
      this.frenzyTime=8; toast("低智慧发动：现在粑粑可以吃！");
      audio.beep(220,.4,"sawtooth",.05);
    }
  }
  gainXp(n,game){
    this.xp+=n;
    while(this.xp>=this.xpNeed){
      this.xp-=this.xpNeed; this.level++; this.xpNeed=Math.round(this.xpNeed*1.28);
      this.maxHp+=10; this.hp=this.maxHp;
      game.pendingUpgrades++;
      game.floater("升级！",this.x,this.y-120,"#ffe46b");
    }
  }
  damage(n,source,game){
    if(this.dead || this.invuln>0) return;
    this.invuln=.75; this.hp=Math.max(0,this.hp-n); this.startShortState("hurt", .18);
    const d=Math.sign(this.x-source.x)||1; this.x=clamp(this.x+d*30,LANE.left,LANE.right);
    game.floater(`-${n}生命值`,this.x,this.y-100,"#ff6048"); game.shake=7;
    haptic([38, 24, 58]);
    audio.beep(65,.15,"square",.06);
    if(this.hp<=0){this.dead=true; game.gameOver();}
  }
  draw(ctx){
    let src, frames, fps=8;
    if(this.state==="run"){frames=ASSETS.hero.run;fps=10;}
    else if(this.state==="attack"){frames=ASSETS.hero.attack;fps=16;}
    else if(this.state==="hurt"){src=ASSETS.hero.hurt;}
    else if(this.state==="eat"){src=ASSETS.hero.eat;}
    else if(this.state==="salt"){src=ASSETS.hero.salt;}
    else {frames=ASSETS.hero.idle;fps=4;}
    if(frames) src=frames[Math.floor(this.frameTime*fps)%frames.length];
    const img=images.get(src); if(!img)return;
    ctx.save();
    ctx.globalAlpha=this.invuln>0 && Math.floor(this.invuln*18)%2?0.38:1;
    ctx.translate(this.x,this.y);
    if(this.facing<0)ctx.scale(-1,1);
    ctx.drawImage(img,-120,-220,240,240);
    ctx.restore();
  }
}

let enemySeq=1;
class Enemy {
  constructor(x,y,type="normal",boss=false){
    this.id=enemySeq++; this.x=x;this.y=y;this.type=type;this.boss=boss;
    this.maxHp=boss?34:type==="armored"?6:type==="fast"?3:3;
    this.hp=this.maxHp;this.dead=false;this.eaten=false;this.corpseAge=0;
    this.vx=rand(-1,1);this.vy=rand(-.45,.45);this.turn=rand(.7,2.2);
    this.hitTime=0;this.attackCd=rand(.2,1);this.action="idle";this.actionT=0;
    this.speed=boss?35:type==="fast"?85:type==="armored"?24:40;
  }
  update(dt,game){
    if(this.eaten)return;
    if(this.dead){this.corpseAge+=dt;return;}
    this.hitTime=Math.max(0,this.hitTime-dt);this.attackCd=Math.max(0,this.attackCd-dt);
    if(this.boss){this.updateBoss(dt,game);return;}
    this.turn-=dt;
    if(this.turn<=0){this.vx=rand(-1,1);this.vy=rand(-.6,.6);this.turn=rand(.8,2.6);}
    const l=Math.hypot(this.vx,this.vy)||1;
    this.x+=this.vx/l*this.speed*dt;this.y+=this.vy/l*this.speed*dt;
    if(this.x<LANE.left+20||this.x>LANE.right-20)this.vx*=-1;
    if(this.y<LANE.top+15||this.y>LANE.bottom-15)this.vy*=-1;
    this.x=clamp(this.x,LANE.left+20,LANE.right-20);this.y=clamp(this.y,LANE.top+15,LANE.bottom-15);
    if(dist(this,game.player)<60 && this.attackCd<=0){
      game.player.damage(this.type==="armored"?12:8,this,game);this.attackCd=1.0;
    }
  }
  updateBoss(dt,game){
    this.actionT-=dt;
    if(this.actionT<=0){
      const d=dist(this,game.player);
      if(d<250 && Math.random()<.55){this.action="lunge";this.actionT=.75;}
      else if(Math.random()<.45){this.action="spin";this.actionT=1.1;}
      else {this.action="idle";this.actionT=rand(.6,1.3);}
    }
    if(this.action==="lunge"){
      const dx=game.player.x-this.x,dy=game.player.y-this.y,l=Math.hypot(dx,dy)||1;
      this.x+=dx/l*155*dt;this.y+=dy/l*110*dt;
      if(dist(this,game.player)<115&&this.attackCd<=0){game.player.damage(18,this,game);this.attackCd=1.1;}
    } else if(this.action==="spin"){
      this.x+=Math.cos(performance.now()/85)*120*dt;
      if(dist(this,game.player)<130&&this.attackCd<=0){game.player.damage(15,this,game);this.attackCd=.8;}
    } else {
      const dx=game.player.x-this.x;this.x+=Math.sign(dx)*this.speed*dt;
    }
    this.x=clamp(this.x,120,1160);this.y=clamp(this.y,420,625);
  }
  hit(n,dir,game){
    if(this.dead)return;
    if(this.type==="armored")n=Math.max(1,n-1);
    this.hp-=n;this.hitTime=.18;this.x=clamp(this.x+dir*(this.boss?12:35),LANE.left,LANE.right);
    if(this.hp<=0){
      this.dead=true;this.action="dead";game.kills++;game.floater("死了！等一会儿再吃",this.x,this.y-90,"#c8eaff");
      audio.beep(110,.25,"sine",.045);
    }
  }
  draw(ctx){
    if(this.eaten)return;
    let src;
    if(this.boss){
      if(this.dead)src=ASSETS.snail.bossDead;
      else if(this.hitTime>0)src=ASSETS.snail.bossStunned;
      else if(this.action==="lunge")src=ASSETS.snail.bossLunge;
      else if(this.action==="spin")src=ASSETS.snail.bossSpin;
      else src=ASSETS.snail.bossIdle;
    } else if(this.dead)src=ASSETS.snail.dead;
    else if(this.hitTime>0)src=ASSETS.snail.hit;
    else src=ASSETS.snail.crawl[Math.floor(performance.now()/320)%2];
    const img=images.get(src);if(!img)return;
    const size=this.boss?405:225;
    ctx.save();ctx.translate(this.x,this.y);
    if(this.vx>0)ctx.scale(-1,1);
    if(this.dead&&this.corpseAge>4)ctx.globalAlpha=.72;
    ctx.drawImage(img,-size/2,-size*.72,size,size);
    ctx.restore();
    if(!this.dead){
      const bw=this.boss?280:74,bh=this.boss?12:7;
      ctx.fillStyle="#2b2117";ctx.fillRect(this.x-bw/2,this.y-(this.boss?260:110),bw,bh);
      ctx.fillStyle=this.boss?"#d64335":"#71a63c";
      ctx.fillRect(this.x-bw/2+2,this.y-(this.boss?258:108),(bw-4)*(this.hp/this.maxHp),bh-4);
    } else if(!this.eaten && this.corpseAge>=1.1){
      ctx.fillStyle="#fff4a7";ctx.font="bold 15px sans-serif";ctx.textAlign="center";
      ctx.fillText("可食用",this.x,this.y-92);
    }
  }
}

class Hazard {
  constructor(x,y,kind){
    this.x=x;this.y=y;this.kind=kind;this.cool=0;this.eaten=false;this.pulse=rand(0,10);
    // 判定范围略小于贴图，手机触控走位更公平，也符合先前的缩小要求。
    this.radius=kind==="toxic"?52:kind==="puddle"?50:kind==="large"?38:kind==="medium"?31:27;
  }
  update(dt,game){
    if(this.eaten)return;
    this.cool=Math.max(0,this.cool-dt);this.pulse+=dt;
    if(dist(this,game.player)<this.radius+25&&this.cool<=0){
      if(game.player.frenzyActive){
        this.eaten=true;game.player.gainXp(this.kind==="toxic"?34:24,game);
        game.floater("粑粑经验！",this.x,this.y-70,"#c682ff");audio.beep(370,.11,"triangle",.04);
      } else {
        game.player.damage(this.kind==="toxic"?22:15,this,game);
        game.floater("踩到了！",this.x,this.y-70,"#ff9b43");this.cool=1.0;
      }
    }
  }
  draw(ctx){
    if(this.eaten)return;
    const src=ASSETS.poop[this.kind]||ASSETS.poop.small,img=images.get(src);if(!img)return;
    const size=(this.kind==="puddle"||this.kind==="toxic")?220:this.kind==="large"?190:165;
    ctx.save();ctx.translate(this.x,this.y);
    if(this.kind==="warning")ctx.globalAlpha=.72+.25*Math.sin(this.pulse*8);
    ctx.drawImage(img,-size/2,-size*.72,size,size);
    ctx.restore();
  }
}

class Game {
  constructor(){
    this.mode="menu";this.stage=0;this.player=new Player();
    this.enemies=[];this.hazards=[];this.effects=[];this.floaters=[];
    this.kills=0;this.shake=0;this.pendingUpgrades=0;this.upgradeOpen=false;
    this.dialogueQueue=[];this.dialogueIndex=0;this.stageTimer=0; this.clearPromptShown=false;this.advanceLock=0;
    this.last=performance.now();this.fps=60;this.frameCount=0;this.runTime=0;
    this.bestLevel=Number(safeStorage.get("toiletEdgeBestLevel", 1));
  }
  reset(){
    this.stage=0;this.player=new Player();this.enemies=[];this.hazards=[];this.effects=[];this.floaters=[];
    this.kills=0;this.shake=0;this.pendingUpgrades=0;this.upgradeOpen=false;this.stageTimer=0;this.clearPromptShown=false;this.advanceLock=0;
  }
  start(){
    hideAllOverlays();audio.ensure();keys.clear();resetMobileInput();this.reset();this.mode="story";this.startStage(0,true);syncMobileUi();
  }
  startStage(index,withStory=true){
    this.stage=index;this.enemies=[];this.hazards=[];this.stageTimer=0;this.clearPromptShown=false;this.advanceLock=performance.now()+450;resetMobileInput();
    const configs=[
      {name:"第一阶段：农村小路",snails:[["normal",690,455],["normal",880,550],["fast",1060,625]],
       poops:[["small",430,455],["medium",570,610],["tiny",760,635],["active",950,445],["large",1135,535]]},
      {name:"第二阶段：旱厕外围",snails:[["fast",620,450],["normal",780,540],["armored",970,610],["normal",1120,465]],
       poops:[["warning",390,580],["large",555,440],["puddle",730,635],["active",910,500],["medium",1090,620],["tiny",1190,420]]},
      {name:"第三阶段：危险地带",snails:[["fast",560,435],["fast",740,610],["armored",900,470],["armored",1080,600],["normal",1190,520]],
       poops:[["toxic",350,620],["warning",500,455],["puddle",650,540],["active",810,630],["toxic",980,445],["large",1130,560]]},
      {name:"最终阶段：厕所宇宙",boss:true,
       poops:[["toxic",300,610],["warning",440,445],["puddle",600,620],["active",780,430],["toxic",980,620],["large",1140,460]]}
    ];
    this.config=configs[index];
    if(this.config.boss)this.enemies.push(new Enemy(960,540,"boss",true));
    else for(const [type,x,y] of this.config.snails)this.enemies.push(new Enemy(x,y,type,false));
    for(const [kind,x,y] of this.config.poops)this.hazards.push(new Hazard(x,y,kind));
    this.player.x=150;this.player.y=540;this.player.dead=false;
    this.mode=withStory?"story":"playing";
    if(withStory)this.openStory(index);else hideAllOverlays();
    toast(this.config.name);
  }
  openStory(stage){
    const stories=[
      [
        ["角色1","小时候！在农村！旱厕附近！经常，捡蜗牛，吃——！"],
        ["角色2","啊？！"],
        ["角色1","比较反常识，蜗牛其实不是纯软，有点韧性。"],
        ["角色1","不知道是不是因为我吃的都是，死——了有段时间的。活的我不敢抓~~~~"],
        ["角色2","这下得去口？？！"],
        ["角色1","没那么多智慧……当时！！"]
      ],
      [
        ["角色1","好吧！不过它那两只触角，口感呢！！！"],
        ["角色1","不知道啊！死了之后都是挑出来的！挑出来的啊啊啊！"],
        ["角色1","就是一疙瘩！不是那种软的！是浓缩之后的！触角当时没！在！意！"],
        ["角色2","可是它啊啊啊是旱厕旁边的欸！"]
      ],
      [
        ["角色1","说是旱厕旁边，有可能还见过旱厕里面的……里面的啊啊！"],
        ["角色1","不太清楚了，反正那附近，挺——多——的——啊！！"],
        ["角色2","什么玩意！？里面的！！！"]
      ],
      [
        ["旁白","记忆已经无法确认。蜗牛、粑粑和经验值开始交换身份。"],
        ["角色2","最后一个问题：你当时到底吃的是什么？！"],
        ["角色1","……活的我不敢抓。"]
      ]
    ];
    this.dialogueQueue=stories[stage];this.dialogueIndex=0;this.showDialogue();
  }
  showDialogue(){
    if(this.dialogueIndex>=this.dialogueQueue.length){
      hideOverlay("dialogue");this.mode="playing";return;
    }
    const [speaker,text]=this.dialogueQueue[this.dialogueIndex];
    $("#speaker").textContent=speaker;$("#dialogue-text").textContent=text;showOverlay("dialogue");
  }
  nextDialogue(){
    if(this.mode!=="story")return;
    this.dialogueIndex++;this.showDialogue();
  }
  advanceStage(){
    const now=performance.now();
    if(now<this.advanceLock)return;
    this.advanceLock=now+700;
    resetMobileInput();
    if(this.stage<3)this.startStage(this.stage+1,true);
    else this.victory();
  }
  update(dt){
    this.runTime+=dt;
    if(this.mode!=="playing")return;
    this.player.update(dt,this);
    for(const e of this.enemies)e.update(dt,this);
    this.resolveSolidCollisions();
    for(const h of this.hazards)h.update(dt,this);
    for(const f of this.floaters){f.t-=dt;f.y-=36*dt;}
    this.floaters=this.floaters.filter(f=>f.t>0);
    for(const e of this.effects)e.t-=dt;
    this.effects=this.effects.filter(e=>e.t>0);

    if(this.pendingUpgrades>0&&!this.upgradeOpen){this.pendingUpgrades--;this.openUpgrade();}
    const alive=this.enemies.some(e=>!e.dead);
    if(!alive&&!this.upgradeOpen){
      this.stageTimer+=dt;
      if(!this.clearPromptShown && this.stageTimer>.9){
        this.clearPromptShown=true;
        toast(this.stage<3 ? (IS_TOUCH_DEVICE?"阶段完成，点右侧“继续”":"阶段清理完成，按 F 继续") : (IS_TOUCH_DEVICE?"Boss已处理，点“继续”结算":"Boss已处理，按 F 结算"));
      }
      if(this.stageTimer>4.0) this.advanceStage();
    } else {
      this.stageTimer=0;
      this.clearPromptShown=false;
    }
  }
  resolveSolidCollisions(){
    const p=this.player;
    const alive=this.enemies.filter(e=>!e.dead&&!e.eaten);
    const yScale=1.65;
    const radius=e=>e.boss?104:e.type==="armored"?45:39;

    // 主角与怪物之间有实体分离，不会像幽灵一样直接穿过。
    for(const e of alive){
      const dx=e.x-p.x, dy=(e.y-p.y)*yScale;
      const min=34+radius(e);
      let d=Math.hypot(dx,dy);
      if(d>=min)continue;
      if(d<.001)d=.001;
      const nx=dx/d, ny=dy/d;
      const overlap=min-d;
      const playerShare=e.boss?.82:.58;
      p.x-=nx*overlap*playerShare;
      p.y-=(ny/yScale)*overlap*playerShare;
      e.x+=nx*overlap*(1-playerShare);
      e.y+=(ny/yScale)*overlap*(1-playerShare);
      p.x=clamp(p.x,LANE.left,LANE.right);p.y=clamp(p.y,LANE.top,LANE.bottom);
      e.x=clamp(e.x,LANE.left+20,LANE.right-20);e.y=clamp(e.y,LANE.top+15,LANE.bottom-15);
    }

    // 怪物彼此也会轻微挤开，群体战斗更有重量感。
    for(let i=0;i<alive.length;i++)for(let j=i+1;j<alive.length;j++){
      const a=alive[i],b=alive[j];
      const dx=b.x-a.x,dy=(b.y-a.y)*yScale,min=radius(a)+radius(b)-8;
      let d=Math.hypot(dx,dy);
      if(d>=min)continue;
      if(d<.001)d=.001;
      const nx=dx/d,ny=dy/d,push=(min-d)*.5;
      a.x-=nx*push;a.y-=(ny/yScale)*push;
      b.x+=nx*push;b.y+=(ny/yScale)*push;
      a.x=clamp(a.x,LANE.left+20,LANE.right-20);a.y=clamp(a.y,LANE.top+15,LANE.bottom-15);
      b.x=clamp(b.x,LANE.left+20,LANE.right-20);b.y=clamp(b.y,LANE.top+15,LANE.bottom-15);
    }
  }
  openUpgrade(){
    this.upgradeOpen=true;this.mode="upgrade";
    const pool=[
      {name:"更结实的木棍",desc:"木棍伤害 +1",img:ASSETS.hero.grass,apply:p=>p.attackDamage++},
      {name:"吃得更有营养",desc:"最大生命值 +20，并完全恢复",img:ASSETS.hero.eat,apply:p=>{p.maxHp+=20;p.hp=p.maxHp;}},
      {name:"没那么多智慧",desc:"低智慧持续时间 +3秒，当前立刻发动",img:ASSETS.hero.saltBag,apply:p=>{p.frenzy=100;p.frenzyTime=11;}},
      {name:"地平线木棍",desc:"攻击距离 +35",img:ASSETS.hero.salt,apply:p=>p.attackRange+=35},
      {name:"农村下午特别长",desc:"移动速度 +25",img:ASSETS.hero.run[2],apply:p=>p.speed+=25},
      {name:"死了有段时间",desc:"吃蜗牛范围 +30",img:ASSETS.snail.dead,apply:p=>p.eatRange+=30}
    ];
    const choices=[...pool].sort(()=>Math.random()-.5).slice(0,3);
    const box=$("#upgrade-cards");box.innerHTML="";
    choices.forEach(up=>{
      const b=document.createElement("button");b.className="upgrade-card";
      b.innerHTML=`<img src="${assetUrl(up.img)}" alt=""><h3>${up.name}</h3><p>${up.desc}</p>`;
      b.onclick=()=>{audio.ensure();up.apply(this.player);this.upgradeOpen=false;hideOverlay("upgrade");this.mode="playing";toast(`获得：${up.name}`);};
      box.appendChild(b);
    });
    showOverlay("upgrade");
  }
  gameOver(){
    this.mode="result";safeStorage.set("toiletEdgeBestLevel",Math.max(this.bestLevel,this.player.level));
    $("#result-image").src=assetUrl(ASSETS.hero.knockback);$("#result-title").textContent="你倒下了";
    $("#result-text").textContent=`但表情没有变化。\n到达：${this.config.name}\n等级：${this.player.level}`;
    showOverlay("result");
  }
  victory(){
    if(this.mode==="result")return;
    this.mode="result";safeStorage.set("toiletEdgeBestLevel",Math.max(this.bestLevel,this.player.level));
    $("#result-image").src=assetUrl(ASSETS.hero.victory);$("#result-title").textContent="记忆处理完成";
    $("#result-text").textContent=`你吃穿了四个阶段。\n等级：${this.player.level}\n已处理蜗牛：${this.kills}\n\n角色2：所以你到底吃的是什么？！`;
    showOverlay("result");audio.beep(660,.4,"triangle",.05);
  }
  floater(text,x,y,color){this.floaters.push({text,x,y,color,t:1,max:1});}
  render(){
    ctx.save();
    if(this.shake>0){ctx.translate(rand(-this.shake,this.shake),rand(-this.shake,this.shake));this.shake=Math.max(0,this.shake-.45);}
    this.drawBackground();
    [...this.hazards,...this.enemies.filter(e=>!e.eaten),this.player].sort((a,b)=>a.y-b.y).forEach(o=>o.draw(ctx));
    this.drawEffects();this.drawHUD();
    ctx.restore();
  }
  drawBackground(){
    if(this.stage===3){
      const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,"#33245f");g.addColorStop(.5,"#68418a");g.addColorStop(1,"#291b4a");
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.fillStyle="#fff8";for(let i=0;i<85;i++){const x=(i*173)%W,y=(i*97)%360;ctx.fillRect(x,y,2+(i%3),2+(i%3));}
      ctx.fillStyle="#665243";ctx.fillRect(0,360,W,360);
    }else{
      ctx.fillStyle=["#ccd9b8","#b9c5a4","#a8b18b"][this.stage]||"#ccd9b8";ctx.fillRect(0,0,W,H);
      const bg=images.get(ASSETS.bg);if(bg)ctx.drawImage(bg,0,120,W,260);
      ctx.fillStyle=["#a89568","#887656","#6e664b"][this.stage]||"#a89568";ctx.fillRect(0,350,W,370);
    }
    ctx.globalAlpha=.22;ctx.strokeStyle="#392d1e";ctx.lineWidth=2;
    for(const y of [410,490,570,650]){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
    ctx.globalAlpha=1;
    ctx.fillStyle="#1d1710cc";ctx.font="bold 20px sans-serif";ctx.fillText(this.config?.name||"",25,345);
  }
  drawEffects(){
    for(const e of this.effects){
      if(e.type==="ring"){const p=1-e.t/e.max;ctx.strokeStyle=`rgba(255,255,235,${1-p})`;ctx.lineWidth=8*(1-p)+2;ctx.beginPath();ctx.arc(e.x,e.y,30+p*220,0,Math.PI*2);ctx.stroke();}
    }
    for(const f of this.floaters){
      ctx.globalAlpha=f.t/f.max;ctx.fillStyle=f.color;ctx.strokeStyle="#241a10";ctx.lineWidth=4;ctx.font="bold 20px sans-serif";ctx.textAlign="center";
      ctx.strokeText(f.text,f.x,f.y);ctx.fillText(f.text,f.x,f.y);ctx.globalAlpha=1;
    }
  }
  drawHUD(){
    const p=this.player;
    ctx.fillStyle="#17120edb";roundRect(ctx,18,16,520,145,16,true);
    ctx.fillStyle="#f8edcf";ctx.font="bold 22px sans-serif";ctx.textAlign="left";ctx.fillText("旱厕边缘：死蜗牛肉鸽",34,45);
    bar(34,61,280,19,p.hp/p.maxHp,"#d94b38");ctx.font="bold 15px sans-serif";ctx.fillText(`生命值 ${p.hp} / ${p.maxHp}`,325,76);
    bar(34,91,280,15,p.xp/p.xpNeed,"#79ad43");ctx.fillText(`等级 ${p.level}　经验 ${p.xp}/${p.xpNeed}`,325,104);
    bar(34,119,280,15,p.frenzyActive?p.frenzyTime/(p.frenzyTime>8?11:8):p.frenzy/100,"#8d50bd");
    ctx.fillText(p.frenzyActive?`低智慧 ${p.frenzyTime.toFixed(1)}秒`:`低智慧 ${Math.round(p.frenzy)}%`,325,132);
    ctx.fillText(`盐爆：${p.saltCd?`${p.saltCd.toFixed(1)}秒`:"可用"}　处理数：${this.kills}`,34,158);
    if(this.enemies.some(e=>e.boss&&!e.dead)){
      const boss=this.enemies.find(e=>e.boss);bar(350,185,580,18,boss.hp/boss.maxHp,"#c93b32");
      ctx.textAlign="center";ctx.fillStyle="#fff1ce";ctx.font="bold 19px sans-serif";ctx.fillText("巨大蜗牛：记忆本身",640,178);
    }
    if(!IS_TOUCH_DEVICE){ctx.textAlign="right";ctx.fillStyle="#fff6df";ctx.font="15px sans-serif";ctx.fillText("J/空格 攻击　E/K 吃　Q/L 盐爆　F 继续　R 重开　Esc 暂停",1250,696);ctx.textAlign="left";}
    if(!this.enemies.some(e=>!e.dead)&&this.mode==="playing"){ctx.textAlign="center";ctx.fillStyle="#fff1a8";ctx.font="bold 24px sans-serif";ctx.fillText(this.stage<3?(IS_TOUCH_DEVICE?"阶段清理完成：点右侧“继续”":"阶段清理完成：按 F 继续，或等待自动进入下一阶段"):(IS_TOUCH_DEVICE?"Boss已处理：点右侧“继续”结算":"Boss已处理：按 F 结算"),640,330);ctx.textAlign="left";}
  }
}

function roundRect(c,x,y,w,h,r,fill){c.beginPath();c.roundRect(x,y,w,h,r);if(fill)c.fill();}
function bar(x,y,w,h,ratio,color){ctx.fillStyle="#241c14";roundRect(ctx,x,y,w,h,h/2,true);ctx.fillStyle=color;roundRect(ctx,x+2,y+2,(w-4)*clamp(ratio,0,1),h-4,(h-4)/2,true);}

const game=new Game();
const keys=new Set();
window.addEventListener("keydown",e=>{
  if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code))e.preventDefault();
  if(e.code==="KeyR"){game.start();return;}
  if(game.mode==="playing" && e.code==="KeyF" && !game.enemies.some(en=>!en.dead)){game.advanceStage();return;}
  if(game.mode==="story"&&(e.code==="Space"||e.code==="Enter")){game.nextDialogue();return;}
  if(e.code==="Escape"){
    if($("#gallery").classList.contains("visible")){hideOverlay("gallery");return;}
    if($("#help").classList.contains("visible")){hideOverlay("help");return;}
    if(game.mode==="playing"){game.mode="pause";showOverlay("pause");}
    else if(game.mode==="pause"){hideOverlay("pause");game.mode="playing";}
    return;
  }
  if(game.mode==="playing"){
    if(e.code==="KeyJ"||e.code==="Space")game.player.attack(game);
    if(e.code==="KeyE"||e.code==="KeyK")game.player.eat(game);
    if(e.code==="KeyQ"||e.code==="KeyL")game.player.salt(game);
  }
  keys.add(e.code);
});
window.addEventListener("keyup",e=>keys.delete(e.code));
canvas.addEventListener("pointerdown",()=>{audio.ensure();if(game.mode==="story")game.nextDialogue();else if(game.mode==="playing"&&!mobileUiEnabled)game.player.attack(game);});

function syncMobileUi(){
  applyMobileUiClass();
  const playing=game.mode==="playing";
  const story=game.mode==="story";
  document.body.classList.toggle("gameplay-active",playing);
  document.body.classList.toggle("story-active",story);
  // 不只依赖媒体查询或触屏识别：直接设置触控层显示，解决部分手机 file:// 浏览器不显示按键的问题。
  const controls=document.querySelector("#mobile-controls");
  if(controls){
    const shouldShow=mobileUiEnabled&&(playing||story);
    controls.classList.toggle("force-visible",shouldShow);
    controls.style.display=shouldShow?"block":"none";
    controls.style.visibility=shouldShow?"visible":"hidden";
    controls.style.opacity=shouldShow?"1":"0";
  }
  const nextBtn=document.querySelector('[data-mobile-action="next"]');
  if(nextBtn){
    const available=story || (playing&&!game.enemies.some(e=>!e.dead));
    nextBtn.classList.toggle("available",available);
    nextBtn.disabled=!available;
    const strong=nextBtn.querySelector("strong");
    const small=nextBtn.querySelector("small");
    if(story){
      if(strong)strong.textContent="继续";
      if(small)small.textContent="下一句";
    }else{
      if(strong)strong.textContent="继续";
      if(small)small.textContent="下一阶段";
    }
  }
  const pauseBtn=$("#mobile-pause-btn");
  if(pauseBtn)pauseBtn.disabled=!(playing||game.mode==="pause");
  const touchBtn=$("#touch-ui-btn");
  if(touchBtn)touchBtn.textContent=mobileUiEnabled?"触控：开":"触控：关";
}

function setupMobileControls(){
  const zone=$("#joystick-zone"),base=$("#joystick-base"),knob=$("#joystick-knob");
  if(!zone||!base||!knob)return;
  const updateJoystick=e=>{
    const r=base.getBoundingClientRect();
    const cx=r.left+r.width/2,cy=r.top+r.height/2;
    let dx=e.clientX-cx,dy=e.clientY-cy;
    const max=r.width*.34;
    const len=Math.hypot(dx,dy);
    if(len>max){dx=dx/len*max;dy=dy/len*max;}
    mobileInput.x=clamp(dx/max,-1,1);
    mobileInput.y=clamp(dy/max,-1,1);
    mobileInput.active=true;
    knob.style.transform=`translate(${dx}px, ${dy}px)`;
  };
  zone.addEventListener("pointerdown",e=>{
    if(!mobileUiEnabled)return;
    e.preventDefault();e.stopPropagation();
    mobileInput.pointerId=e.pointerId;
    try { zone.setPointerCapture?.(e.pointerId); } catch (_) {}
    updateJoystick(e);
  });
  zone.addEventListener("pointermove",e=>{
    if(e.pointerId!==mobileInput.pointerId)return;
    e.preventDefault();updateJoystick(e);
  });
  const release=e=>{
    if(mobileInput.pointerId!==null&&e.pointerId!==undefined&&e.pointerId!==mobileInput.pointerId)return;
    resetMobileInput();
  };
  zone.addEventListener("pointerup",release);
  zone.addEventListener("pointercancel",release);
  zone.addEventListener("lostpointercapture",release);

  for(const btn of $$("[data-mobile-action]")){
    const act=btn.dataset.mobileAction;
    const fire=e=>{
      e.preventDefault();e.stopPropagation();audio.ensure();
      btn.__lastActionAt=performance.now();
      btn.classList.add("is-pressed");
      if(act==="next"&&game.mode==="story"){game.nextDialogue();return;}
      if(game.mode!=="playing")return;
      if(act==="attack")game.player.attack(game);
      else if(act==="eat")game.player.eat(game);
      else if(act==="salt")game.player.salt(game);
      else if(act==="next"&&!game.enemies.some(en=>!en.dead))game.advanceStage();
    };
    btn.addEventListener("pointerdown",fire);
    // 点击事件兜底：部分手机浏览器在本地 HTML 中只可靠触发 click，不可靠触发 pointerdown。
    btn.addEventListener("click",e=>{
      if(performance.now()-(btn.__lastActionAt||0)<280){e.preventDefault();e.stopPropagation();return;}
      fire(e);
      setTimeout(()=>btn.classList.remove("is-pressed"),90);
    });
    const releaseButton=e=>{e.preventDefault();btn.classList.remove("is-pressed");};
    btn.addEventListener("pointerup",releaseButton);
    btn.addEventListener("pointercancel",releaseButton);
    btn.addEventListener("pointerleave",()=>btn.classList.remove("is-pressed"));
    // 旧版 Android WebView / 部分 iOS 文件预览器的 PointerEvent 支持不完整时，使用触摸事件兜底。
    if(!window.PointerEvent){
      btn.addEventListener("touchstart",fire,{passive:false});
      btn.addEventListener("touchend",releaseButton,{passive:false});
      btn.addEventListener("touchcancel",releaseButton,{passive:false});
    }
  }

  if(!window.PointerEvent){
    const firstTouch=e=>e.touches&&e.touches[0];
    zone.addEventListener("touchstart",e=>{
      if(!mobileUiEnabled)return;
      const t=firstTouch(e);if(!t)return;
      e.preventDefault();e.stopPropagation();mobileInput.pointerId=t.identifier;updateJoystick(t);
    },{passive:false});
    zone.addEventListener("touchmove",e=>{
      const t=[...(e.touches||[])].find(x=>x.identifier===mobileInput.pointerId)||firstTouch(e);
      if(!t)return;e.preventDefault();updateJoystick(t);
    },{passive:false});
    zone.addEventListener("touchend",e=>{e.preventDefault();resetMobileInput();},{passive:false});
    zone.addEventListener("touchcancel",()=>resetMobileInput(),{passive:false});
  }
}

async function enterImmersiveMode(){
  if(!mobileUiEnabled)return;
  const shell=$("#game-shell");
  try{
    if(!document.fullscreenElement&&shell?.requestFullscreen)await shell.requestFullscreen({navigationUI:"hide"});
  }catch(_){ }
  try{
    if(screen.orientation?.lock)await screen.orientation.lock("landscape");
  }catch(_){ }
}

function togglePause(){
  if(game.mode==="playing"){resetMobileInput();game.mode="pause";showOverlay("pause");}
  else if(game.mode==="pause"){hideOverlay("pause");game.mode="playing";}
}

let deferredInstallPrompt=null;
window.addEventListener("beforeinstallprompt",e=>{
  e.preventDefault();deferredInstallPrompt=e;
  const b=$("#install-btn");if(b)b.hidden=false;
});
window.addEventListener("appinstalled",()=>{const b=$("#install-btn");if(b)b.hidden=true;deferredInstallPrompt=null;});

setupMobileControls();
$("#touch-ui-btn")?.addEventListener("click",e=>{
  e.preventDefault();e.stopPropagation();
  mobileUiEnabled=!mobileUiEnabled;
  resetMobileInput();
  applyMobileUiClass();
  syncMobileUi();
  toast(mobileUiEnabled?"手机操作按键已开启":"手机操作按键已隐藏");
});
$("#mobile-pause-btn")?.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();togglePause();});
$("#fullscreen-btn")?.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();enterImmersiveMode();});
$("#portrait-continue-btn")?.addEventListener("click",e=>{e.preventDefault();document.body.classList.add("allow-portrait");});
$("#install-btn")?.addEventListener("click",async()=>{
  if(!deferredInstallPrompt){toast("请用浏览器菜单选择“添加到主屏幕”");return;}
  deferredInstallPrompt.prompt();
  try{await deferredInstallPrompt.userChoice;}catch(_){ }
  deferredInstallPrompt=null;$("#install-btn").hidden=true;
});
window.addEventListener("blur",()=>{keys.clear();resetMobileInput();});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden&&game.mode==="playing"){resetMobileInput();game.mode="pause";showOverlay("pause");}
});
document.addEventListener("contextmenu",e=>e.preventDefault());

function buildGallery(){
  const grid=$("#gallery-grid");grid.innerHTML="";
  for(const item of GALLERY){
    const card=document.createElement("article");card.className="gallery-item";
    const displaySrc=assetUrl(item.src);
    card.innerHTML=`<img src="${displaySrc}" alt="${item.title}"><p>${item.title}</p>`;
    card.querySelector("img").onclick=()=>window.open(displaySrc,"_blank");
    grid.appendChild(card);
  }
}
buildGallery();

$("#start-btn").onclick=()=>{enterImmersiveMode();game.start();};
$("#gallery-btn").onclick=()=>showOverlay("gallery");
$("#help-btn").onclick=()=>showOverlay("help");
$("#resume-btn").onclick=()=>{hideOverlay("pause");game.mode="playing";};
$("#restart-btn").onclick=()=>game.start();
$("#pause-gallery-btn").onclick=()=>showOverlay("gallery");
$("#menu-btn").onclick=()=>{resetMobileInput();hideAllOverlays();game.mode="menu";showOverlay("menu");};
$("#result-restart-btn").onclick=()=>game.start();
$("#result-gallery-btn").onclick=()=>showOverlay("gallery");
$("#result-menu-btn").onclick=()=>{resetMobileInput();hideAllOverlays();game.mode="menu";showOverlay("menu");};
$$("[data-close]").forEach(b=>b.onclick=()=>hideOverlay(b.dataset.close));

function loop(now){
  let dt=Math.min(.033,(now-game.last)/1000||.016);game.last=now;
  game.fps=game.fps*.92+(1/dt)*.08;game.frameCount++;
  game.update(dt);game.render();syncMobileUi();
  requestAnimationFrame(loop);
}

Promise.all(requiredPaths.map(loadImage)).then(()=>{
  hideOverlay("loading");
  window.__gameReady=true;
  if(assetErrors.length){
    console.error("素材加载失败",assetErrors);
    $("#loading-text").textContent=`有 ${assetErrors.length} 个素材加载失败`;
  }
  if(AUTOSTART)game.start();else showOverlay("menu");
  requestAnimationFrame(loop);
});

// 自动化测试接口
window.__GAME_TEST__ = {
  state:()=>({
    ready:!!window.__gameReady,mode:game.mode,stage:game.stage,hp:game.player.hp,
    level:game.player.level,enemies:game.enemies.length,
    alive:game.enemies.filter(e=>!e.dead).length,
    loaded:loadedCount,required:requiredPaths.length,assetErrors:[...assetErrors],
    frames:game.frameCount,runTime:game.runTime,fps:game.fps,mobileUiEnabled,detectedTouch:DETECTED_TOUCH_DEVICE
  }),
  skipStory:()=>{hideOverlay("dialogue");game.mode="playing";},
  killAll:()=>{for(const e of game.enemies)if(!e.dead)e.hit(999,1,game);},
  matureCorpses:()=>{for(const e of game.enemies)if(e.dead)e.corpseAge=3;},
  eatAll:()=>{for(const e of game.enemies)if(e.dead&&!e.eaten){e.x=game.player.x+30;e.y=game.player.y;game.player.eat(game);}},
  forceFrenzy:()=>{game.player.frenzy=100;game.player.frenzyTime=8;},
  nextStage:()=>{if(game.stage<3)game.startStage(game.stage+1,false);},
  win:()=>game.victory(),
  step:(seconds=0.1,slices=6)=>{
    const count=Math.max(1,Math.floor(slices));
    const dt=seconds/count;
    for(let i=0;i<count;i++){
      game.update(dt);
      game.render();
      game.frameCount++;
    }
    return window.__GAME_TEST__.state();
  },
  game,
  keys,
  mobileInput,
  setMobileVector:(x,y)=>{mobileInput.x=clamp(Number(x)||0,-1,1);mobileInput.y=clamp(Number(y)||0,-1,1);mobileInput.active=true;},
  clearMobileVector:resetMobileInput
};
