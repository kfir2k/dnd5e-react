// The language engine (i18n.js) normally loads before this file. Right after an update the offline
// cache can briefly hand an older cached index.html (one that doesn't load i18n.js yet) together with
// this newer app.js — so fall back to plain English rather than failing to start.
if(typeof I18N==='undefined') window.I18N={lang:'en',t:s=>s,missing:()=>[],missingSkeleton:()=>'',setLang(){},consumeReload:()=>''};

// ---------- Default state (mirrors the PDF fields) ----------
function defaultState(){
  return {
    // Page 1 header
    name:'', classLevel:'', background:'', playerName:'', race:'', alignment:'', xp:'',
    inspiration:false, profBonus:2,
    // Smart build (class/race presets)
    classId:'', level:1, subclass:'', subclassClassId:'', raceId:'', subraceId:'', flexBonus:['',''], asi:{}, asiExtra:[],
    backgroundId:'',
    // Build-derived fields the player has taken manual control of (see BUILD_FIELDS). A key being
    // present at all means "hands off" — applyBuild still computes the rules value to show as a
    // reference, but writes yours. autoGrant mirrors class/subclass/race features into S.features;
    // off by default, because which features you actually want on the sheet is the player's call,
    // not something to decide for them the moment they tap a class.
    buildOverride:{}, autoGrant:false, buildCustomOpen:false, buildMigrated:false,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},
    // Temporary in-session penalty/bonus per ability (poison, ability drain, a buff spell…) —
    // folded straight into score()/amod() so every derived number (mod, saves, skills, attacks,
    // spell DC) stays correct without hand-editing the base score and having to remember to undo it.
    tempAbility:{str:0,dex:0,con:0,int:0,wis:0,cha:0},
    saveProf:{str:false,dex:false,con:false,int:false,wis:false,cha:false},
    skills:Object.fromEntries(SKILLS.map(s=>[s[0],0])), // 0 none, 1 proficient, 2 expertise
    classSkillPicks:[], // which skills came from the class's "choose N" budget (see CLASS_SKILL_CHOICES)
    classSkillsMigrated:false, // true once the one-time backfill in migrateClassSkillPicks() has run
    raceSkillPicks:{}, // per race-trait "choose N" budget, keyed by RACE_LIB entry name (see RACE_SKILL_CHOICES)
    raceSkillsMigrated:false, // true once the one-time backfill in migrateRaceSkillPicks() has run
    favSkills:[], // skills pinned onto Overview's Trained Skills card despite 0 proficiency
    ovHidden:[], // trained/expertise skills the player has hidden from Overview's Trained Skills card
    // Combat
    ac:10, initiativeMisc:0, speed:'30 ft.', vision:'None',
    hpMax:10, hpCurrent:10, hpTemp:0, hdTotal:'', hd:'', hdUsed:0,
    deathS:[false,false,false], deathF:[false,false,false],
    stress:0, // homebrew: subtract this from every d20 roll while it's above 0 — tracked, not auto-applied
    attacks:[{name:'Longsword',weapon:'longsword',die:'1d8',dmgStat:'auto',magic:0,miscAtk:0,miscDmg:0,rolled:'',buffs:[]}], atkNotes:'',
    // Inventory
    equip:{armor:'none',armorMagic:0,shield:false,shieldMagic:0,acAuto:false,
           head:'',neck:'',cloak:'',hands:'',ring1:'',ring2:'',boots:'',mainhand:'',offhand:''},
    money:{cp:0,sp:0,ep:0,gp:0,pp:0},
    equipment:[], treasure:'',
    // Features
    features:[{title:'',desc:'',fx:[],levelAt:null}], profLang:'', languages:[], otherProfs:[], featuresLocked:false, featuresView:'source',
    // Spells (page 3): level 0 = cantrips
    spellClass:'', spellAbility:'', spellsLocked:false,
    spellLevels:Array.from({length:10},()=>({total:0,used:0,spells:[]})),
    // Inventory UI: active pack chip, folded Equipped panel
    eqTab:'ALL', invEqOpen:true,
    // Combat cockpit
    customCards:[], states:[], concentration:null,
    turnPlans:[{name:'Default',steps:[]}], turnPlanIdx:0,
    cockpit:{hidden:[],pins:[],showAllSpells:false,showDeath:false,atkOpen:false,hiddenZones:[],planCollapsed:false,quickRef:{items:false,attacks:false,saves:false,skills:false}},
    // Page 2
    portrait:'',
    // Chosen art (Build tab swatches): cls '' | 'a' | 'b' (class scene), race '' | 'male' | 'female'.
    // '' = the original art. Picture only — nothing reads it for rules.
    art:{cls:'',race:''},
    // Temporary effects on checks/saves (Skills tab) — see the Temporary effects block. [] = none.
    tempMods:[],
    age:'',height:'',weight:'',eyes:'',skin:'',hair:'',
    personality:'', ideals:'', bonds:'', flaws:'',
    goals:'', secrets:'',
    allies:'', factionName:'', backstory:'',
    notes:[{title:'Session notes',body:'',tags:[],session:''}]
  };
}
let S = defaultState();

// ---------- Tiny helpers ----------
const $  = s=>document.querySelector(s);
const $$ = s=>[...document.querySelectorAll(s)];
const esc = v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const mod = score=>Math.floor((Number(score)||0)/2)-5;
const fmt = n=>(n>=0?'+':'')+n;
const num = v=>{const n=parseInt(v,10);return isNaN(n)?0:n;};
// The seal letter on a feature card: the title's first letter, taken from its Hebrew display text in Hebrew mode.
const capLetter = title=>{ const t=(title||'?').trim(); const h=I18N.lang==='he'?I18N.t(t).replace(/[\u2066-\u2069]/g,''):t; return h.charAt(0).toUpperCase()||'?'; };
// Lower-cased haystack for the pickers' text search: the English game text plus, in Hebrew mode, its
// Hebrew display text, so a name typed in either language finds it. (I18N.t is the identity in English.)
const srch = v=>{ const t=String(v??''); const h=I18N.lang==='he'?I18N.t(t):''; return (h&&h!==t?t+' '+h:t).toLowerCase(); };

// ----- Racial bonus helpers -----
// Ability total = base score you typed + racial bonus. Bonuses are never
// written into the base score, so changing race can't double-apply them.
function raceInfo(){
  const r=RACES[S.raceId]; if(!r) return null;
  const sub=r.subs ? r.subs[S.subraceId] : null;
  return {r,sub};
}
function flexCount(){
  const ri=raceInfo(); if(!ri) return 0;
  if(ri.r.motm) return 2; // MotM lineages: choose a +2 and a +1
  return (ri.sub&&ri.sub.flex)||ri.r.flex||0;
}
// What the lineage data itself grants.
function racialBonusRules(k){
  const ri=raceInfo(); if(!ri) return 0;
  if(ri.r.motm){ // flexBonus[0] gets +2, flexBonus[1] gets +1
    let b=0;
    if(S.flexBonus[0]===k) b+=2;
    if(S.flexBonus[1]===k && S.flexBonus[1]!==S.flexBonus[0]) b+=1;
    return b;
  }
  let b=((ri.r.bonus&&ri.r.bonus[k])||0)+((ri.sub&&ri.sub.bonus&&ri.sub.bonus[k])||0);
  if(flexCount()>0 && S.flexBonus.includes(k)) b+=1;
  return b;
}
// What actually applies. RACES carries one canonical spread per lineage — Tiefling is +2 CHA
// +1 INT, which is really the Asmodeus bloodline — but the variant bloodlines just move that
// third point somewhere else (Dispater +1 DEX, Zariel +1 STR, and so on for a dozen more).
// Fanning all 47 lineages out into every published variant would be a lot of near-identical
// data for something a player can state in one line, so the whole spread is instead one
// overridable field: take it over in Build ▸ Customize and type what your bloodline, uncommon
// lineage or DM actually gave you. Same override rule as every other build-derived value.
function racialBonus(k){
  const ov=bovHas('raceBonus')&&S.buildOverride.raceBonus;
  return ov ? num(ov[k]) : racialBonusRules(k);
}
// Bonuses from Ability Score Improvements chosen at ASI levels, plus any DM-granted bonus picks
// (S.asiExtra — outside the normal level progression, so they always count regardless of level).
function asiBonus(k){
  let b=0;
  const lvls=asiLevels(S.classId);
  for(const L of lvls){
    if(L>num(S.level)) continue;
    const e=S.asi[L];
    if(e&&e.choice==='asi'){ if(e.a===k)b+=1; if(e.b===k)b+=1; }
  }
  (S.asiExtra||[]).forEach(e=>{
    if(e.choice==='asi'){ if(e.a===k)b+=1; if(e.b===k)b+=1; }
  });
  return b;
}
function tempAbilityDelta(k){ return num((S.tempAbility||{})[k]); }
function score(k){ return (Number(S.abilities[k])||0)+racialBonus(k)+asiBonus(k)+tempAbilityDelta(k)+fxAbility(k); }
function amod(k){ return mod(score(k)); }
// Uses-scale: ties a feature's max uses to a live stat instead of a fixed number that goes
// stale the moment you level up or bump an ability score. 'prof' = proficiency bonus; any
// ABILITIES key = that ability's modifier (Bardic Inspiration, Rabbit Hop, etc.). usesScaleBonus
// adds a flat amount on top for the handful of features phrased "1 + mod" (Divine Sense).
// Always floored at 1 so a scaled feature never silently shows "0 uses" from a bad modifier.
function usesScaleBase(scale){
  if(scale==='prof') return num(S.profBonus);
  if(scale==='level') return num(S.level);
  if(ABILITIES.some(([k])=>k===scale)) return amod(scale);
  return null;
}
function usesScaleValue(scale,bonus){
  const base=usesScaleBase(scale);
  return base==null ? null : Math.max(1,base+num(bonus));
}
function usesScaleLabel(scale){
  if(scale==='prof') return 'your proficiency bonus';
  if(scale==='level') return 'your character level';
  const ab=ABILITIES.find(([k])=>k===scale);
  return ab ? `your ${ab[1]} modifier` : '';
}

// ----- Feature effects -----
// Each feature can carry effects: {t:'stat',stat,n} flat bonus,
// {t:'skill',skills:[...],grant} proficiency/expertise on one or more skills,
// {t:'save',ab} save proficiency,
// {t:'savenote',ab,cond} = ★ conditional advantage-on-save reminder shown on that save's tile
//   (Skills tab & Overview, which share the same tiles) — same idea as {t:'note'} below, but for
//   saving throws (e.g. Rage: advantage on STR saves while raging).
// {t:'statformula',n,label} = a free-form formula (same PROF/LVL/ability-mod mini-language as a
//   {t:'stat'} bonus's n) shown as its own tile in Combat's Custom Stats panel — e.g. "8+PROF+STR"
//   for a Battle Master's Maneuver DC, "4+LVL" for a homebrew resource pool. Not tied to any one
//   ability field the way {t:'save'}/{t:'savenote'} are; the whole formula is player-written.
// {t:'note',skills:[...],kind,cond} = ★ conditional reminder shown on each affected skill's row,
// {t:'statnote',stat,n?,cond} = ★ conditional reminder shown next to that stat on the Overview.
// (skills:[...] is the current format; skill:'x' — a single string — is still read for old saved data.)
function xSkills(x){ return x.skills || (x.skill?[x.skill]:[]); }
// Switchable features (f.toggle): a mutagen, Hybrid Transformation, a rite — anything that is only
// "on" some of the time. While switched off, none of its effects count anywhere. An effect marked
// side:true is the feature's drawback (a mutagen's side effect); f.sideOff suppresses just those
// (Strange Metabolism). Effects of a switched-on feature carry on:true so their ★ reminders light
// up as "applies right now" without needing a matching Condition.
function featIsOn(f){ return !f.toggle || !!f.on; }
function featHasSide(f){ return (f.fx||[]).some(x=>x.side); }
function allFx(){
  const out=[];
  (S.features||[]).forEach(f=>{
    if(!featIsOn(f)) return;
    (f.fx||[]).forEach(x=>{
      if(x.side&&f.sideOff) return;
      out.push({...x,src:f.title||'Feature',on:!!f.toggle});
    });
  });
  return out;
}
// A reminder is "live" when its feature is switched on, or its condition matches an active state.
function fxLive(x){ return !!x.on || condActive(x.cond); }
// An effect's amount: n (number or formula), or lv — a level table [[fromLevel,amount],…] for
// bonuses that step up at set levels (a mutagen's +3, +4 at 11th, +5 at 18th).
function fxVal(x){
  if(Array.isArray(x.lv)){ let v=0; const L=num(S.level)||1; x.lv.forEach(([from,amt])=>{ if(L>=from) v=amt; }); return v; }
  return fxAmount(x.n);
}
function fxValLabel(x){ return Array.isArray(x.lv) ? fmt(fxVal(x)) : fmtAmount(x.n); }
// An effect amount can be a plain number or a mini-formula using PROF, LVL, and ability
// modifiers (STR DEX CON INT WIS CHA) — e.g. "PROF", "DEX+1", "2*PROF". Resolved live against
// the sheet, so these bonuses keep up with level-ups the same way "= PROF" uses do.
function fxAmount(n){
  if(typeof n==='number') return n;
  const s=String(n??'').trim();
  if(!s) return 0;
  if(/^[+-]?\d+$/.test(s)) return +s;
  const expr=s.toLowerCase()
    .replace(/prof/g,`(${num(S.profBonus)})`)
    .replace(/lvl|level/g,`(${num(S.level)})`)
    .replace(/str|dex|con|int|wis|cha/g,m=>`(${amod(m)})`);
  if(!/^[\d+\-*/() ]+$/.test(expr)) return 0; // unknown tokens — refuse rather than guess
  try{ return Math.floor(Number(Function('"use strict";return('+expr+')')())||0); }
  catch(e){ return 0; }
}
// Chip/badge display for an amount: plain numbers as "+2"; formulas as "PROF (+3)" so the rule
// and today's number both stay visible.
function fmtAmount(n){
  const s=String(n??'').trim();
  return (typeof n==='number'||/^[+-]?\d*$/.test(s)) ? fmt(fxAmount(n)) : `${s.toUpperCase()} (${fmt(fxAmount(n))})`;
}
function fxStat(stat){ return allFx().filter(x=>x.t==='stat'&&x.stat===stat).reduce((n,x)=>n+fxVal(x),0); }
// Ability-score effects ({t:'stat',stat:'ab-str',…}) feed score() itself. The guard stops a formula
// that mentions an ability (which resolves through score()) from looping back in here.
let fxAbBusy=false;
function fxAbility(k){
  if(fxAbBusy) return 0;
  fxAbBusy=true;
  try{ return fxStat('ab-'+k); } finally{ fxAbBusy=false; }
}
function fxStatRems(stat){ return allFx().filter(x=>x.t==='statnote'&&x.stat===stat); }
function fxSkillGrant(k){
  let g=0;
  allFx().forEach(x=>{ if(x.t==='skill'&&xSkills(x).includes(k)) g=Math.max(g,x.grant==='exp'?2:1); });
  return g;
}
function effSkill(k){ return Math.max(S.skills[k]||0,fxSkillGrant(k)); }
function fxSaveProf(k){ return allFx().some(x=>x.t==='save'&&x.ab===k); }
function fxSaveNotes(k){ return allFx().filter(x=>x.t==='savenote'&&x.ab===k); }
function fxStatFormulas(){ return allFx().filter(x=>x.t==='statformula'); }
function fxNotes(k){ return allFx().filter(x=>x.t==='note'&&xSkills(x).includes(k)); }
// Compute what a conditional reminder means in actual numbers for this skill.
// 'dprof' (and the older 'prof' alias) is a single adaptive rule: it grants proficiency
// if you don't have it, or doubles it if you already do — so it always shows one real number.
function noteMath(k,ab,x){
  const P=num(S.profBonus), eff=effSkill(k);
  const base=amod(ab)+eff*P;
  const kind=x.kind==='prof'?'dprof':x.kind;
  if(kind==='adv')   return 'roll with advantage';
  if(kind==='dis')   return 'roll with disadvantage';
  if(kind==='dprof') return eff>=2 ? `already ${fmt(base)} (expertise — no change)`
                          : eff>=1 ? `roll ${fmt(amod(ab)+2*P)} instead of ${fmt(base)} (proficiency doubled)`
                          : `roll ${fmt(amod(ab)+1*P)} instead of ${fmt(base)} (situational proficiency, +${fmt(P)})`;
  if(kind==='flat')  return `roll ${fmt(base+fxAmount(x.n))} instead of ${fmt(base)}`;
  return x.text||''; // old free-text reminders
}
// Terse version for the inline badge on the skill row: just the resulting number (or short word),
// nothing to show if the effect wouldn't actually change anything (e.g. already at expertise).
// noteMath() above still computes the full sentence, used as this badge's hover tooltip.
function noteBadge(k,ab,x){
  const P=num(S.profBonus), eff=effSkill(k);
  const kind=x.kind==='prof'?'dprof':x.kind;
  if(kind==='adv')   return 'adv';
  if(kind==='dis')   return 'dis';
  if(kind==='dprof') return eff>=2 ? null : fmt(amod(ab)+(eff>=1?2:1)*P);
  if(kind==='flat')  return fmt(amod(ab)+eff*P+fxAmount(x.n));
  return x.text||null;
}

function getPath(obj,path){return path.split('.').reduce((o,k)=>o?.[k],obj);}
function setPath(obj,path,val){
  const ks=path.split('.');const last=ks.pop();
  ks.reduce((o,k)=>o[k],obj)[last]=val;
}

// ---------- Page templates ----------
// The combat HUD strip — HP/AC/Init up top, Speed/Prof/Passive/Vision underneath, concentration
// + top-state chips woven in — is rendered on both Combat (where it lives sticky at the top of a
// fight) and Overview (the title page's vitals strip). Same markup, same data-bind/data-calc
// bindings, two homes: this is markup reuse, not a second implementation to keep in sync by hand.
function combatHudHTML(){
  return `
  <div class="combat-hud">
    <div class="chud-primary">
    <div class="chud-hp">
      <div class="chud-hpline">
        <span class="hp-btns chud-btns">
          <button class="hp-btn dmg" data-hp="-10">−10</button>
          <button class="hp-btn dmg" data-hp="-5">−5</button>
          <button class="hp-btn dmg" data-hp="-1">−1</button>
        </span>
        <span class="chud-nums">
          <input type="number" class="chud-in" data-bind="hpCurrent" title="Current HP">
          <span class="chud-slash">/</span>
          <input type="number" class="chud-in" data-bind="hpMax" title="Hit point maximum">
        </span>
        <span class="hp-btns chud-btns">
          <button class="hp-btn heal" data-hp="1">+1</button>
          <button class="hp-btn heal" data-hp="5">+5</button>
          <button class="hp-btn heal" data-hp="10">+10</button>
        </span>
        <span class="chud-temp" title="Temporary HP — soaked before real HP"><span class="chud-templbl">temp</span><input type="number" class="chud-in chud-tempin" data-bind="hpTemp"></span>
        <span class="chud-custom" title="Type any amount, then apply it as damage or healing">
          <button class="hp-btn dmg" data-hpcustom="-1" title="Apply as damage">−</button>
          <input type="number" min="0" class="chud-in chud-customin" placeholder="0">
          <button class="hp-btn heal" data-hpcustom="1" title="Apply as healing">+</button>
        </span>
      </div>
      <div class="hp-bar chud-bar"><div class="hp-fill"></div><span class="hp-temp-fill"></span></div>
      <span class="ckv-formula" data-fxform="hpmax"></span>
    </div>
    <span class="ck-topstates"></span>
    </div>
    <div class="chud-senses">
      <div class="ckv ckv-primary"><span class="ckv-l">Armor Class</span>
        <span class="ckv-valrow"><input type="number" data-bind="ac"><span class="ckv-mod" data-fxmod="ac"></span></span>
        <span class="ckv-formula" data-fxform="ac"></span>
      </div>
      <div class="ckv ckv-primary computed"><span class="ckv-l">Initiative</span>
        <span class="ckv-valrow"><span class="ckv-big" data-calc="initiative">+0</span><span class="ckv-mod" data-fxmod="init"></span></span>
        <span class="ckv-formula" data-fxform="init"></span>
      </div>
      <div class="ckv ckv-sec"><span class="ckv-l">Speed</span>
        <span class="ckv-valrow"><input type="text" class="ckv-wide" data-bind="speed"><span class="ckv-mod" data-fxmod="speed"></span></span>
        <span class="ckv-formula" data-fxform="speed"></span>
      </div>
      <div class="ckv ckv-sec"><span class="ckv-l">Proficiency Bonus</span><input type="number" data-bind="profBonus"><span class="ckv-formula" data-fxform="prof"></span></div>
      <div class="ckv ckv-sec computed"><span class="ckv-l">Passive Perception</span>
        <span class="ckv-valrow"><span class="ckv-big" data-calc="passive">10</span><span class="ckv-mod" data-fxmod="passive"></span></span>
        <span class="ckv-formula" data-fxform="passive"></span>
      </div>
      <div class="ckv ckv-sec"><span class="ckv-l">Darkvision</span>
        <span class="ckv-valrow"><input type="text" class="ckv-wide" data-bind="vision"><span class="ckv-mod" data-fxmod="vision"></span></span>
        <span class="ckv-formula" data-fxform="vision"></span>
      </div>
    </div>
  </div>`;
}

const PAGES = {
overview:`
  <div class="panel ov-identity" id="ovIdentity">
    <div class="ov-id-icon" id="ovIdIcon">⚔</div>
    <div class="ov-id-main">
      <input type="text" class="ov-id-name" data-bind="name" placeholder="Character Name" autocomplete="off">
      <div class="ov-id-line">
        <input type="text" class="ov-id-field" id="subclassOv" data-bind="subclass" placeholder="Subclass" size="12" autocomplete="off" readonly>
        <span class="ov-id-dot">·</span>
        <input type="text" class="ov-id-field" data-bind="classLevel" placeholder="Class &amp; Level" size="12">
        <span class="ov-id-dot">·</span>
        <input type="text" class="ov-id-field" data-bind="race" placeholder="Race" size="10">
        <span class="ov-id-dot">·</span>
        <input type="text" class="ov-id-field" data-bind="background" placeholder="Background" size="10">
        <span class="ov-id-dot">·</span>
        <input type="text" class="ov-id-field" data-bind="alignment" placeholder="Alignment" size="10">
      </div>
      <p class="ov-id-outlook" id="ovOutlook"></p>
    </div>
    <div class="ov-id-side">
      <button class="insp-btn big" id="inspBtn">Inspiration</button>
      <div class="ov-xp" id="ovXp"></div>
    </div>
  </div>
  ${combatHudHTML()}
  <div class="grid g2 ov-main-grid">
    <div class="ov-col">
      <div class="panel"><h2>Ability Scores</h2><div class="abilities" id="abilityCards"></div></div>
      <div class="panel"><h2>Saving Throws</h2><div class="save-list-mini" id="ovSaves"></div></div>
      <div class="panel stress-panel"><h2>Stress</h2>
        <div class="stress-widget">
          <button class="stress-btn stress-down" data-stress="-1" title="Reduce stress">−</button>
          <div class="stress-ring" id="stressRing" style="--pct:0">
            <div class="stress-ring-inner">
              <span class="stress-num" id="stressNum">0</span>
              <span class="stress-max">/ 10</span>
            </div>
          </div>
          <button class="stress-btn stress-up" data-stress="1" title="Gain stress">+</button>
        </div>
        <p class="prep-note stress-note" id="stressNote">No stress — rolls are unaffected.</p>
      </div>
    </div>
    <div class="ov-col">
      <div class="panel ov-skills-panel"><h2>Trained Skills</h2><div id="ovSkillChips"></div></div>
      <div class="panel ov-spellslots-panel" id="ovSpellPanel"><h2>🔮 Spellcasting</h2>
        <div class="stats-row" style="grid-template-columns:1fr 1fr">
          <div class="stat computed stat-dc"><span class="stat-label">🔮 Spell Save DC</span><span class="big" data-calc="spellDC">—</span></div>
          <div class="stat computed stat-dc"><span class="stat-label">✨ Spell Attack</span><span class="big" data-calc="spellAtk">—</span></div>
        </div>
        <div class="ov-spellslots-list"></div>
        <span class="ck-conc"></span>
      </div>
      <div class="panel"><h2>Wealth &amp; Attunement</h2><div id="ovWealth"></div></div>
      <div class="panel"><h2>States</h2>
        <div class="ck-states-list"></div>
        <div class="fx-addrow" style="margin-top:6px">
          <input type="text" id="ovStateIn" placeholder="e.g. Raging, Hidden, Blessed" style="flex:1;min-width:0">
          <button class="add-btn" id="ovStateAdd">+</button>
        </div>
      </div>
    </div>
  </div>
  <div class="panel ov-whisper" id="ovWhisper"></div>`,

build:`
  <div class="panel build-panel" id="buildPanel">
    <div class="bCards">
    <section class="bCard" id="bHero">
      <div class="bArt">
        <img class="bLayer bBgA visible" id="bBgA" alt="">
        <img class="bLayer bBgB" id="bBgB" alt="">
        <div class="bScrim"></div>
        <div class="bFlash" id="bFlash"></div>
        <div class="bLook" id="bClassLook" data-look="cls"></div>
        <div class="bArrows">
          <button class="bArrow" id="classPrevBtn" type="button" aria-label="Previous class">‹</button>
          <button class="bArrow" id="classNextBtn" type="button" aria-label="Next class">›</button>
        </div>
        <div class="bArtCap">
          <div class="bEyebrow" id="bEyebrow">Choose your class</div>
          <h2 class="bName" id="bName">—</h2>
        </div>
      </div>
      <div class="bBody">
        <div class="bMeta">
          <div class="bLevelStars" id="bLevelStars"></div>
          <div class="bStatBars" id="bStatBars"></div>
        </div>
        <p class="bFlavor" id="bFlavor">Pick a class from the roster to see how they fight.</p>
        <div class="bFields">
          <label class="fld bFld bFldLvl" for="levelIn"><span>Level</span>
            <span class="bStepper">
              <button type="button" class="bStep" data-lvlstep="-1" aria-label="Level down">−</button>
              <input type="number" id="levelIn" min="1" max="20" value="1">
              <button type="button" class="bStep" data-lvlstep="1" aria-label="Level up">+</button>
            </span>
          </label>
          <label class="fld bFld sug-wrap"><span>Subclass</span><input type="text" id="subclassIn" data-bind="subclass" autocomplete="off" placeholder="Tap to choose — e.g. Gloom Stalker" readonly></label>
        </div>
        <button type="button" class="bChangeBtn" data-bpick="classPicker" aria-controls="classPicker" aria-expanded="false">⇄ <span>Change class</span></button>
      </div>
    </section>

    <div class="bPicker bPickerClass" id="classPicker" hidden>
      <div class="bPickerHead"><span>Choose a class</span><button type="button" class="bPickerClose" data-bpick="classPicker" aria-label="Close class list">✕</button></div>
      <div class="bRail" id="classRail"></div>
    </div>

    <section class="bCard bCardRace" id="bHeroMini">
      <div class="bArt">
        <img class="bLayer bMbgA visible" id="bMbgA" alt="">
        <img class="bLayer bMbgB" id="bMbgB" alt="">
        <div class="bMiniPortraitWrap">
          <img class="bLayer bMportA visible" id="bMportA" alt="">
          <img class="bLayer bMportB" id="bMportB" alt="">
        </div>
        <div class="bScrim"></div>
        <div class="bLook" id="bRaceLook" data-look="race"></div>
        <div class="bArrows">
          <button class="bArrow" id="racePrevBtn" type="button" aria-label="Previous heritage">‹</button>
          <button class="bArrow" id="raceNextBtn" type="button" aria-label="Next heritage">›</button>
        </div>
        <div class="bArtCap">
          <div class="bEyebrow">Heritage</div>
          <h2 class="bName" id="bRaceName">—</h2>
        </div>
      </div>
      <div class="bBody">
        <div class="bChipRow" id="bRaceChips"></div>
        <div class="fld" id="subraceFld" style="display:none"><span>Subrace</span><div class="bPillRow" id="subracePills"></div></div>
        <div class="fld flex-fld" id="flexFld" style="display:none"><span id="flexLbl">Flexible Bonus</span><div class="bPillRow" id="flexPills"></div></div>
        <button type="button" class="bChangeBtn" data-bpick="racePicker" aria-controls="racePicker" aria-expanded="false">⇄ <span>Change heritage</span></button>
      </div>
    </section>

    <div class="bPicker bPickerRace" id="racePicker" hidden>
      <div class="bPickerHead"><span>Choose a heritage</span>
        <input type="text" class="bPickerFilter" id="racePickFilter" placeholder="Filter heritages…" autocomplete="off">
        <button type="button" class="bPickerClose" data-bpick="racePicker" aria-label="Close heritage list">✕</button></div>
      <div class="bRail" id="raceRail"></div>
    </div>
    </div>

    <p class="prep-note" id="buildNote">Choose a class and level to auto-set proficiency, hit dice, saving throws and spell slots. Choose a race for speed and ability bonuses. Subclass features are searchable in the Features tab once picked here.</p>
    <div class="bCustom">
      <button type="button" class="bCustomBtn" id="buildCustomBtn" title="Override any of the values your class and heritage set — they stop being overwritten once you do">✎ Customize defaults</button>
      <div class="bCustomBody" id="buildCustomBody" style="display:none"></div>
    </div>
  </div>
  <div class="panel" id="asiPanel" style="display:none"><h2><span>Level-Up Choices <small class="asi-h-sub">ASI &amp; Feats</small></span><span class="asi-pending" id="asiPending" hidden></span></h2>
    <p class="asi-intro">At each of these levels, raise your ability scores by 2 in total (+2 to one, or +1 to two) or take a feat instead. The bonuses are added to your scores automatically. <span class="asi-next" id="asiNext"></span></p>
    <div id="asiList"></div>
  </div>`,

combat:`
  ${combatHudHTML()}
  <div class="ck-cond-row" id="ckCondRow">
    <span class="ck-conc ck-conc-chip"></span>
    <div class="ck-states-list" id="ckStates"></div>
    <button class="ck-tbtn" id="ckAddConditionBtn" title="Add a condition">+ Condition</button>
  </div>
  <div class="mut-station"></div>
  <div class="ck-duo" id="ckDuo">
    <div class="panel ck-actions-panel"><h2>⚡ Do Something</h2>
      <div id="ckUndo"></div>
      <div class="ck-toolbar">
        <div class="ck-search"><span class="ck-search-ic">🔍</span><input type="text" id="ckSearch" placeholder="Search actions…" autocomplete="off"></div>
        <div class="ck-zone-chips" id="ckZoneChips"></div>
        <div id="ckTypeWrap"></div>
      </div>
      <div class="ck-zones" id="ckCards"></div>
      <div class="fx-addrow" style="margin-top:8px">
        <button class="add-btn" id="ckAddCustom">+ Custom card</button>
        <button class="add-btn" id="ckSpellsToggle"></button>
      </div>
    </div>
    <div class="panel ck-plan-panel" id="ckPlanPanel">
      <div class="ck-plan-collapsed-tab" id="ckPlanCollapsedTab" title="Show Turn Plan">
        <span>🗺 Turn Plan</span><span class="ck-plan-collapsed-count" id="ckPlanCollapsedCount"></span>
      </div>
      <div class="ck-plan-open">
        <h2>🗺 Turn Plan<button class="ck-tbtn" id="ckPlanCollapseBtn" title="Hide Turn Plan to widen Do Something">≫</button></h2>
        <div class="ck-plan-toolbar" id="ckPlanToolbar">
          <span class="ck-plan-switch" id="ckPlanSwitch"></span>
          <button class="ck-tbtn" id="ckPlanRenameBtn" title="Rename this plan">✎</button>
          <button class="ck-tbtn" id="ckPlanAddBtn" title="New plan">+</button>
          <button class="del-btn" id="ckPlanDelBtn" title="Delete this plan">✕</button>
          <div class="ck-toolbar-spacer"></div>
          <button class="ck-tbtn ck-tbtn-accent" id="ckPlanWizard" style="display:none">🧙 Roll This Turn</button>
          <button class="ck-tbtn" id="ckPlanClear" style="display:none">Clear</button>
        </div>
        <div class="ck-plan" id="ckPlan"></div>
      </div>
    </div>
  </div>
  <div class="ck-pop" id="ckPop"></div>
  <div class="ck-grid">
    <div class="ck-col ck-left">
      <div class="panel ck-death" id="ckDeathPanel"><h2 id="ckDeathHead">💀 Death Saves</h2>
        <div class="ck-death-body">
          <div class="ds-row"><span>Successes</span><div id="dsS"></div></div>
          <div class="ds-row"><span>Failures</span><div id="dsF"></div></div>
          <p class="prep-note" style="margin:8px 0 0">At 0 HP, roll a d20 at the start of each turn: 10+ is a success. 3 successes = stable, 3 failures = dead. Natural 20 = back up with 1 HP; natural 1 = two failures. Taking damage at 0 HP = one failure (critical hit = two).</p>
        </div>
      </div>
      <div class="panel"><h2>Hit Dice</h2>
        <div class="hd-row">
          <span class="stat-label">Hit Dice Left</span>
          <span class="big" data-calc="hd">—</span>
          <div class="hp-btns">
            <button class="hp-btn dmg" id="hdSpend">−</button>
            <button class="hp-btn heal" id="hdRegain">+</button>
          </div>
        </div>
        <p class="prep-note" style="margin:6px 0 0">Spend one on a short rest: roll it, add your CON modifier, heal that much. Rest buttons are in the top bar.</p>
      </div>
    </div>
    <div class="ck-col ck-center">
      <div class="panel ck-atk-panel ck-collapsible" id="ckAtkPanel"><h2 id="ckAtkHead">⚔ Attacks</h2>
        <div class="ck-atk-body ck-collapsible-body">
          <button type="button" class="atk-legend-btn" id="atkLegendBtn">ⓘ How to read this</button>
          <div class="atk-legend" id="atkLegend" hidden>
            <p><b>To hit</b> is your attack roll bonus; <b>Damage</b> is the formula you roll if it lands.</p>
            <p><b>Magic bonus</b> is a magic weapon's flat +N, added to both To hit and Damage. <b>Extra to hit</b> only changes whether you hit (Bless, a fighting style); <b>Extra damage</b> only changes how much you deal (Dueling, a DM boost) — split apart so one doesn't silently affect the other.</p>
            <p>Tags under the weapon's name (Finesse, Versatile, Heavy, ...) describe its built-in rules — tap one to read what it means. The Versatile tag also switches your die between one- and two-handed.</p>
            <p><b>+ Add buff…</b> in the Buffs section layers on anything extra — its <i>Quick add</i> group is a one-tap magic bonus or elemental damage type, its <i>Presets</i> group covers named effects (Sneak Attack, Hunter's Mark, ...), and Custom lets you build your own. Whatever you add shows up as its own on/off switch, never deleted just by disabling it.</p>
          </div>
          <div id="attackList"></div>
          <button class="add-btn" data-add="attacks">+ Add attack</button>
          <label class="fld" style="margin-top:14px"><span>Additional notes</span>
            <textarea data-bind="atkNotes" placeholder="Ammunition, special attack options, spell attack reminders..."></textarea>
          </label>
        </div>
      </div>
    </div>
    <div class="modal-bg" id="weaponModal">
      <div class="modal eq-index-modal">
        <button class="close-x" id="weaponModalClose" type="button">✕</button>
        <h2>Choose a Weapon</h2>
        <input type="text" id="weaponModalSearch" dir="auto" placeholder="Search the weapon table…" autocomplete="off">
        <div id="weaponModalList" class="eq-index-list"></div>
      </div>
    </div>
    <div class="ck-col ck-right">
      <div class="panel ov-spellslots-panel" id="combatSlotsPanel"><h2>🔮 Spell Slots</h2>
        <div class="stats-row" style="grid-template-columns:1fr 1fr">
          <div class="stat computed stat-dc"><span class="stat-label">🔮 Spell Save DC</span><span class="big" data-calc="spellDC">—</span></div>
          <div class="stat computed stat-dc"><span class="stat-label">✨ Spell Attack</span><span class="big" data-calc="spellAtk">—</span></div>
        </div>
        <div class="ov-spellslots-list" id="combatSlots"></div>
      </div>
      <div class="panel" id="ckRemPanel"><h2>★ Reminders</h2><div id="ckRems"></div></div>
      <div class="panel"><h2>📖 Rules</h2><div id="ckRules"></div></div>
    </div>
  </div>
  <div class="modal-bg" id="conditionsModal">
    <div class="modal cond-modal">
      <button class="close-x" id="conditionsModalClose" type="button">✕</button>
      <h2>Add a Condition</h2>
      <div class="ck-cond-grid" id="ckCondGrid"></div>
      <div class="fx-addrow" style="margin-top:12px">
        <input type="text" id="ckStateInDrawer" placeholder="Custom condition…" style="flex:1;min-width:0">
        <button class="add-btn" id="ckStateAddDrawer">+</button>
      </div>
    </div>
  </div>
  <button class="ck-customstats-handle" id="customStatsHandle" title="Custom stats" hidden><span>Custom Stats</span></button>
  <div class="ck-customstats-panel" id="customStatsPanel">
    <div class="ck-cust-head"><h2>Custom Stats</h2><button class="close-x" id="customStatsClose" type="button">✕</button></div>
    <p class="prep-note" style="margin:0 0 4px">Any formula you add on the Features tab (e.g. 8+PROF+STR, or 4+LVL) shows up here as its own tile — or flag a whole feature with its "Stats" button to park its full text here too.</p>
    <div id="customStatsBody"></div>
  </div>
  <button class="ck-quickref-handle" id="quickRefHandle" title="Quick view"><span>Quick View</span></button>
  <div class="ck-quickref-panel" id="quickRefPanel">
    <div class="ck-cust-head"><h2>Quick View</h2><button class="close-x" id="quickRefClose" type="button">✕</button></div>
    <p class="prep-note" style="margin:0 0 4px">Pick what to keep in view while you fight.</p>
    <div class="ck-qr-toggles" id="quickRefToggles">
      <button type="button" data-qrtoggle="items">Items</button>
      <button type="button" data-qrtoggle="attacks">Attacks</button>
      <button type="button" data-qrtoggle="saves">Saves</button>
      <button type="button" data-qrtoggle="skills">Skills</button>
    </div>
    <div id="quickRefBody"></div>
  </div>`,

skills:`
  <div class="panel tm-panel" id="tmPanel">
    <h2>Temporary Effects <span class="tm-count" id="tmCount" hidden></span><button type="button" class="tm-add-btn" id="tmAddBtn" aria-expanded="false" aria-controls="tmCompose"><span class="tm-add-ic">+</span> <span>Add effect</span></button></h2>
    <div class="tm-active" id="tmActive"></div>
    <div class="tm-compose" id="tmCompose" hidden></div>
  </div>
  <div class="panel"><h2>Saving Throws</h2>
    <div class="tm-line" id="saveTmLine"></div>
    <div id="saveList"></div>
    <div class="sense-row">
      <span class="sense-chips-line">
        <span class="sense-chip" title="10 + your Perception bonus (±5 for advantage/disadvantage)">👁 <span>Passive Perception</span> <b data-calc="passive">10</b></span>
        <span class="sense-chip" title="10 + your Investigation bonus (±5 for advantage/disadvantage)">🔍 <span>Passive Investigation</span> <b data-calc="passiveInv">10</b></span>
        <span class="sense-chip" title="10 + your Insight bonus (±5 for advantage/disadvantage)">💭 <span>Passive Insight</span> <b data-calc="passiveIns">10</b></span>
        <span class="sense-chip">📖 <span>Proficiency</span> <b data-calc="prof">+2</b></span>
      </span>
    </div>
  </div>
  <div class="panel"><h2>Skills<button class="cls-train-trigger" id="classTrainBtn" type="button" style="display:none"></button></h2>
    <div class="sk-legend">
      <span class="sk-lg"><i class="lg-dot on"></i><span>Tap a circle: proficient → expertise → none</span></span>
      <span class="sk-lg"><i class="lg-dot grant"></i><span>Granted by a feature</span></span>
      <span class="sk-lg"><b class="lg-star">★</b><span>Situational — apply it yourself</span></span>
      <span class="sk-lg"><b class="lg-tm">±</b><span>Temporary effect — already in the number</span></span>
    </div>
    <div class="tm-line" id="skillTmLine"></div>
    <div id="skillList"></div>
  </div>
  <div class="modal-bg" id="clsModalBg">
    <div class="modal prof-modal" id="clsModalPanel"></div>
  </div>`,

spells:`
  <div class="grimoire">
    <div class="ledger-head">
      <div class="stat-row">
        <div class="stat-cell">
          <div class="sc-label">Spellcasting Class</div>
          <input type="text" class="sc-input" data-bind="spellClass" placeholder="—">
        </div>
        <div class="stat-cell">
          <div class="sc-label">Ability Modifier</div>
          <div class="sc-ability-row">
            <select class="sc-input" data-bind="spellAbility">
              <option value="">— none —</option>
              <option value="int">Intelligence</option>
              <option value="wis">Wisdom</option>
              <option value="cha">Charisma</option>
            </select>
            <span class="sc-abilitymod" data-calc="spellAbilityMod">—</span>
          </div>
          <div class="sc-hint">Added to the Save DC and Attack to the right.</div>
        </div>
        <div class="stat-cell">
          <div class="sc-label">Save DC</div>
          <div class="sc-computed" data-calc="spellDC">—</div>
          <div class="sc-hint"><b>8 + Prof + Ability mod.</b> Target rolls this or higher to resist your spell.</div>
        </div>
        <div class="stat-cell">
          <div class="sc-label">Attack</div>
          <div class="sc-computed" data-calc="spellAtk">—</div>
          <div class="sc-hint"><b>Prof + Ability mod.</b> Your bonus to hit with a spell attack roll.</div>
        </div>
      </div>
      <div class="search-row">
        <div class="search-label">+ Add a spell</div>
        <div style="position:relative">
          <input type="text" id="spellSearch" placeholder="Search your spellbook…" autocomplete="off">
          <div id="spellResults" class="lib-results"></div>
        </div>
      </div>
      <div class="toolbar-row">
        <button class="lock-toggle" id="spellsLockBtn"></button>
        <div class="spell-jumprow">
          <button class="jump-chip tier0" data-jump="0" title="Cantrips">✦</button>
          <button class="jump-chip tier1" data-jump="1" title="1st Level">I</button>
          <button class="jump-chip tier1" data-jump="2" title="2nd Level">II</button>
          <button class="jump-chip tier1" data-jump="3" title="3rd Level">III</button>
          <button class="jump-chip tier2" data-jump="4" title="4th Level">IV</button>
          <button class="jump-chip tier2" data-jump="5" title="5th Level">V</button>
          <button class="jump-chip tier2" data-jump="6" title="6th Level">VI</button>
          <button class="jump-chip tier3" data-jump="7" title="7th Level">VII</button>
          <button class="jump-chip tier3" data-jump="8" title="8th Level">VIII</button>
          <button class="jump-chip tier3" data-jump="9" title="9th Level">IX</button>
        </div>
      </div>
    </div>
    <p class="prep-note" style="margin:8px 4px 0">Tap a search result to add it at the right level · tap a spell to read its full text · ◆ = slots remaining</p>
    <div id="spellLevels"></div>
  </div>
  <div class="modal-bg" id="spellModalBg">
    <div class="modal spell-modal" id="spellModalPanel"></div>
  </div>`,

inventory:`
  <div class="money-hud">
    <span class="coin-hud c-cp" title="Copper"><input type="number" data-bind="money.cp"><i>CP</i></span>
    <span class="coin-hud c-sp" title="Silver"><input type="number" data-bind="money.sp"><i>SP</i></span>
    <span class="coin-hud c-ep" title="Electrum"><input type="number" data-bind="money.ep"><i>EP</i></span>
    <span class="coin-hud c-gp" title="Gold"><input type="number" data-bind="money.gp"><i>GP</i></span>
    <span class="coin-hud c-pp" title="Platinum"><input type="number" data-bind="money.pp"><i>PP</i></span>
  </div>
  <div class="panel" id="invEqPanel"><h2 id="invEqHead">Equipped &amp; Defense</h2>
    <div class="inv-duo">
    <div class="eqx">
    <div class="doll" id="doll">
      <div class="doll-col doll-l">
        <button type="button" class="doll-slot" data-slot="head" data-equip="head" title="Helm, hat, circlet…">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14a7 7 0 0 1 14 0v3H5z"/><path d="M8 14h8"/><path d="M12 7v-2"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Head</span><span class="doll-name" data-name="head"></span></span>
        </button>
        <button type="button" class="doll-slot" data-slot="neck" data-equip="neck" title="Amulet, periapt…">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4c1 5 4 7 7 7s6-2 7-7"/><path d="M12 11v3"/><path d="M12 14l2.5 3-2.5 4-2.5-4z"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Neck</span><span class="doll-name" data-name="neck"></span></span>
        </button>
        <button type="button" class="doll-slot" data-slot="cloak" data-equip="cloak" title="Cloak, mantle…">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C7 6 6 13 7.5 20l4.5-3 4.5 3C18 13 17 6 12 3z"/><path d="M9.5 5.5h5"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Cloak</span><span class="doll-name" data-name="cloak"></span></span>
        </button>
        <button type="button" class="doll-slot" data-slot="hands" data-equip="hands" title="Gloves, gauntlets…">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21V9a4 4 0 0 1 8 0v12"/><path d="M8 12h8"/><path d="M12 9v3"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Hands</span><span class="doll-name" data-name="hands"></span></span>
        </button>
        <button type="button" class="doll-slot" data-slot="boots" data-equip="boots" title="Boots, greaves…">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v10l-4 5v3h14v-3l-6-5V3z"/><path d="M9 8h4"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Boots</span><span class="doll-name" data-name="boots"></span></span>
        </button>
      </div>
      <div class="doll-mid">
        <div class="doll-mirror" id="dollMirror">
          <svg class="doll-fig" viewBox="0 0 120 262" aria-hidden="true">
            <defs><linearGradient id="dollFigFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity=".04"/></linearGradient></defs>
            <ellipse class="doll-floor" cx="60" cy="251" rx="44" ry="7"/>
            <path class="doll-cape" data-dpip="cloak" d="M44 50C30 58 22 120 18 238Q60 246 102 238C98 120 90 58 76 50Z"/>
            <circle class="doll-body" cx="60" cy="27" r="15"/>
            <path class="doll-body" d="M54 42L66 42L67 50C80 51 92 54 97 62L104 100L108 132Q109 142 104 146L99 146Q96 140 97 132L92 102L88 84L86 112L90 134L86 190L84 244Q84 250 78 250L70 250Q66 250 66 244L64 190L61 146L59 146L56 190L54 244Q54 250 50 250L42 250Q36 250 36 244L34 190L30 134L34 112L32 84L28 102L23 132Q24 140 21 146L16 146Q11 142 12 132L16 100L23 62C28 54 40 51 53 50Z"/>
            <path class="doll-line" d="M34 112L86 112M33 120L87 120M60 50V112"/>
            <g class="doll-pips">
              <circle data-dpip="head" cx="60" cy="12" r="3"/>
              <circle data-dpip="neck" cx="60" cy="50" r="3"/>
              <circle data-dpip="hands" cx="14" cy="132" r="3"/>
              <circle data-dpip="hands" cx="106" cy="132" r="3"/>
              <circle data-dpip="ring1" cx="22" cy="140" r="2.2"/>
              <circle data-dpip="ring2" cx="98" cy="140" r="2.2"/>
              <circle data-dpip="mainhand" cx="18" cy="148" r="3.4"/>
              <circle data-dpip="offhand" cx="102" cy="148" r="3.4"/>
              <circle data-dpip="shield" cx="102" cy="148" r="6"/>
              <circle data-dpip="boots" cx="45" cy="246" r="3"/>
              <circle data-dpip="boots" cx="75" cy="246" r="3"/>
            </g>
          </svg>
          <div class="doll-crest" id="hudAC"></div>
        </div>
        <div class="doll-armor" data-slot="armor">
          <span class="doll-sock" data-armopen><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3l4 2 4-2 4 3-2 4v10H6V10L4 6z"/><path d="M12 5v15"/><path d="M8 11h8"/></svg></span>
          <button type="button" class="doll-txt doll-armtxt" id="dollArmBtn"><span class="inv-lbl">Armor worn</span><span class="doll-armname" id="dollArmName"></span><span class="doll-armsub" id="dollArmSub"></span></button>
          <label class="doll-plus" title="Armor magic +N"><span>+</span><input type="number" id="armorMagic" min="0" max="5"></label>
        </div>
      </div>
      <div class="doll-col doll-r">
        <button type="button" class="doll-slot" data-slot="mainhand" data-equip="mainhand" title="Weapon">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v13"/><path d="M12 2l2 3-2 2-2-2z"/><path d="M7.5 15h9"/><path d="M12 15v6"/><path d="M10 21h4"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Main hand</span><span class="doll-name" data-name="mainhand"></span></span>
        </button>
        <button type="button" class="doll-slot" data-slot="offhand" data-equip="offhand" title="Weapon, focus, shield…">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l9 9"/><path d="M5 3h3l8 8"/><path d="M13 14l-2 2 4 4 2-2z"/><path d="M15 12l3 3"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Off hand</span><span class="doll-name" data-name="offhand"></span></span>
        </button>
        <div class="doll-slot doll-shield" data-slot="shield" title="Shield">
          <label class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 2.5V12c0 4.5-3.5 6.8-7 9-3.5-2.2-7-4.5-7-9V5.5z"/><path d="M12 6.5v10"/></svg><input type="checkbox" id="shieldChk"></label>
          <label class="doll-txt" for="shieldChk"><span class="inv-lbl">Shield</span><span class="doll-shtxt">equipped (+2)</span></label>
          <label class="doll-plus" title="Shield magic +N"><span>+</span><input type="number" id="shieldMagic" min="0" max="5"></label>
        </div>
        <button type="button" class="doll-slot" data-slot="ring1" data-equip="ring1" title="Ring">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="6"/><path d="M9.5 6.5L12 3l2.5 3.5-2.5 1.7z"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Ring I</span><span class="doll-name" data-name="ring1"></span></span>
        </button>
        <button type="button" class="doll-slot" data-slot="ring2" data-equip="ring2" title="Ring">
          <span class="doll-sock"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="6"/><path d="M9.5 6.5L12 3l2.5 3.5-2.5 1.7z"/></svg></span>
          <span class="doll-txt"><span class="inv-lbl">Ring II</span><span class="doll-name" data-name="ring2"></span></span>
        </button>
      </div>
    </div>
    <aside class="doll-bag" id="dollBag">
      <div class="bag-head">
        <span class="bag-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V7a5 5 0 0 1 10 0v2"/><rect x="5" y="9" width="14" height="12" rx="3"/><path d="M9 13h6"/></svg>Bag</span>
        <span class="bag-count" id="bagCount"></span>
        <input type="text" id="bagSearch" dir="auto" placeholder="Filter the bag…" autocomplete="off">
      </div>
      <div class="bag-grid" id="bagGrid"></div>
      <p class="bag-hint"><span class="bag-hint-idle">Tap an item, then a slot — or drag it onto one.</span><span class="bag-hint-pick">Now tap a slot to equip it. Tap the item again to cancel.</span></p>
    </aside>
    </div>
    <div class="doll-foot">
      <label class="doll-auto">
        <input type="checkbox" id="acAutoChk">
        <span>COMPUTE AC FROM ARMOR</span>
      </label>
      <span class="prep-note" id="hudACnote"></span>
      <span class="doll-tip">Tip: drag a worn item back to the bag to take it off, or onto another slot to move it. On a tablet, press and hold before dragging.</span>
    </div>
    </div>
  </div>
  <div class="modal-bg" id="equipModal">
    <div class="modal eqp-modal" role="dialog" aria-labelledby="eqpTitle">
      <button class="close-x" id="equipModalClose" type="button" aria-label="Close">✕</button>
      <div class="eqp-head">
        <span class="doll-sock" id="eqpSock"></span>
        <div class="eqp-headtxt"><h2 id="eqpTitle"></h2><div class="eqp-cur" id="eqpCur"></div></div>
      </div>
      <div class="eqp-search">
        <input type="text" id="eqpInput" dir="auto" placeholder="Search your pack or type a name…" autocomplete="off">
        <button type="button" class="eq-newbtn" id="eqpUse">Equip</button>
      </div>
      <div class="eqp-list" id="eqpList"></div>
      <div class="eqp-foot"><button type="button" class="eqp-clear" id="eqpClear">Unequip</button></div>
    </div>
  </div>
  <div class="modal-bg" id="armorModal">
    <div class="modal arm-modal" role="dialog" aria-labelledby="armTitle">
      <button class="close-x" id="armorModalClose" type="button" aria-label="Close">✕</button>
      <h2 id="armTitle">Choose Armor</h2>
      <p class="arm-hint">Each card shows the AC you would have in it, counting your Dexterity, shield and features.</p>
      <svg class="arm-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
        <linearGradient id="amCloth" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a8462"/><stop offset="1" stop-color="#4d3f2c"/></linearGradient>
        <linearGradient id="amLeather" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a6438"/><stop offset="1" stop-color="#43270f"/></linearGradient>
        <linearGradient id="amHide" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9c7d52"/><stop offset="1" stop-color="#4b3820"/></linearGradient>
        <linearGradient id="amSteel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dfe3e7"/><stop offset=".45" stop-color="#99a0a8"/><stop offset="1" stop-color="#4a5058"/></linearGradient>
        <linearGradient id="amDark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9afb6"/><stop offset="1" stop-color="#3b4047"/></linearGradient>
        <linearGradient id="amBronze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9ad68"/><stop offset="1" stop-color="#6b4a22"/></linearGradient>
        <pattern id="amQuilt" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 0L8 8M8 0L0 8" stroke="rgba(0,0,0,.38)" stroke-width=".8"/></pattern>
        <pattern id="amStud" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.3" fill="#e6cf95"/><circle cx="3.6" cy="3.6" r=".5" fill="#fff6dc"/></pattern>
        <pattern id="amChain" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.35" fill="none" stroke="rgba(30,34,40,.55)" stroke-width=".6"/><circle cx="0" cy="0" r="1.35" fill="none" stroke="rgba(255,255,255,.3)" stroke-width=".5"/><circle cx="4" cy="4" r="1.35" fill="none" stroke="rgba(255,255,255,.3)" stroke-width=".5"/></pattern>
        <pattern id="amRings" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="2.3" fill="none" stroke="#cfc8b4" stroke-width=".9"/></pattern>
        <pattern id="amScale" width="8" height="7" patternUnits="userSpaceOnUse"><path d="M0 7Q4 0 8 7M-4 3.5Q0 -3.5 4 3.5M4 3.5Q8 -3.5 12 3.5" fill="none" stroke="rgba(40,24,6,.6)" stroke-width=".8"/></pattern>
        <pattern id="amSplint" width="6" height="12" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="1.1" height="12" fill="rgba(0,0,0,.45)"/><rect x="1.3" y="0" width=".6" height="12" fill="rgba(255,255,255,.28)"/><circle cx="3.5" cy="6" r=".6" fill="rgba(255,255,255,.45)"/></pattern>
        <pattern id="amFur" width="10" height="8" patternUnits="userSpaceOnUse"><path d="M1 8l2-6M5 8l1-7M8 8l2-5" stroke="rgba(30,18,6,.45)" stroke-width=".8" fill="none"/></pattern>
      </defs></svg>
      <div class="arm-list" id="armList"></div>
    </div>
  </div>
  <div class="panel eq-panel"><h2>Inventory</h2>
    <div class="eq-chips" id="eqTabs"></div>
    <div class="fx-addrow" style="margin:0 0 12px;position:relative">
      <div style="position:relative;flex:1 1 220px;max-width:300px">
        <input type="text" id="packSearch" dir="auto" style="width:100%" placeholder="Filter your pack…" autocomplete="off">
      </div>
      <button class="eq-newbtn eq-packbtn" id="eqIndexBtn" type="button">📖 Gear Index</button>
      <button class="eq-newbtn eq-packbtn" id="eqPackBtn" type="button">🎒 Starting Pack</button>
      <button class="eq-newbtn eq-packbtn" id="eqSelectBtn" type="button">☑ Select</button>
      <button class="eq-newbtn" id="eqNewItemBtn" type="button">+ New Item</button>
    </div>
    <div class="eq-bulkbar" id="eqBulkBar" style="display:none">
      <span id="eqBulkCount">0 selected</span>
      <span style="display:flex;gap:8px">
        <button class="eq-delbtn" id="eqBulkDeleteBtn" type="button">Delete selected</button>
        <button class="eq-packbtn eq-newbtn" id="eqBulkCancelBtn" type="button">Cancel</button>
      </span>
    </div>
    <div id="equipList" class="eq-list"></div>
    <div id="eqTreasure" style="display:none">
      <textarea data-bind="treasure" dir="auto" placeholder="Gems, art objects, deeds, favors owed, that suspicious idol..."></textarea>
    </div>
  </div>

  <div class="eq-backdrop" id="eqBackdrop"></div>
  <div class="eq-drawer" id="eqDrawer">
    <div class="eq-drawer-head">
      <h3 id="eqDrawerTitle">New Item</h3>
      <button class="eq-drawer-close" id="eqDrawerClose" type="button">✕</button>
    </div>
    <div class="eq-drawer-tabs">
      <button class="eq-dtab on" data-eqdtab="single" type="button">Single item</button>
      <button class="eq-dtab" data-eqdtab="bulk" type="button">Paste a list</button>
    </div>
    <div class="eq-drawer-body" id="eqSinglePane">
      <div class="eq-field big">
        <label>Name</label>
        <input type="text" id="eqName" dir="auto" placeholder="e.g. Potion of Healing, שריון שרשראות…">
      </div>
      <div class="eq-field">
        <label>Quantity</label>
        <div class="eq-qtyfield">
          <button type="button" id="eqQtyDown">−</button>
          <input type="text" id="eqQty" value="1" inputmode="numeric">
          <button type="button" id="eqQtyUp">+</button>
          <span>blank = not tracked (permanent gear)</span>
        </div>
      </div>
      <div class="eq-field">
        <label>Category</label>
        <div class="eq-catpick" id="eqCatPicker"></div>
      </div>
      <div class="eq-field">
        <label>Weight (lb) <span class="eq-optional">— optional, if you want to track encumbrance</span></label>
        <input type="number" id="eqWeight" placeholder="0" style="max-width:120px">
      </div>
      <div class="eq-field">
        <label>Price <span class="eq-optional">— optional, shown on the item's card</span></label>
        <input type="text" id="eqPrice" placeholder="e.g. 15 gp" style="max-width:120px">
      </div>
      <div class="eq-field">
        <label>Notes / what it does</label>
        <textarea id="eqDesc" dir="auto" placeholder="Effect, quirks, where you got it…"></textarea>
      </div>
      <div class="eq-switchrow">
        <div><b>Usable on the Combat tab</b><span>Shows this item as a quick-use card mid-fight</span></div>
        <button type="button" class="eq-switch" id="eqCombatSwitch"></button>
      </div>
      <div class="eq-switchrow" id="eqAttuneRow" style="display:none">
        <div><b>Attuned</b><span>Counts toward your 3-item attunement limit</span></div>
        <button type="button" class="eq-switch" id="eqAttuneSwitch"></button>
      </div>
    </div>
    <div class="eq-drawer-body" id="eqBulkPane" style="display:none">
      <div class="eq-field" style="flex:1;display:flex;flex-direction:column">
        <label>One item per line</label>
        <textarea id="eqBulkText" dir="auto" class="eq-bulktext" style="flex:1" placeholder="3 Torches&#10;Rope, 50 ft&#10;בד קסם x2&#10;Bedroll"></textarea>
      </div>
      <p class="eq-bulkhint">A number at the start or end of a line becomes the quantity — the rest becomes the item name. Everything lands in the category selected above; you can re-sort after.</p>
    </div>
    <div class="eq-drawer-foot">
      <button class="eq-delbtn" id="eqDelBtn" type="button" style="display:none">Delete</button>
      <button class="eq-savebtn" id="eqSaveBtn" type="button">Add to pack</button>
    </div>
  </div>
  <div class="modal-bg" id="itemIndexModal">
    <div class="modal eq-index-modal">
      <button class="close-x" id="itemIndexClose" type="button">✕</button>
      <h2>Gear Index</h2>
      <input type="text" id="itemIndexSearch" dir="auto" placeholder="Search the gear index…" autocomplete="off">
      <div id="itemIndexList" class="eq-index-list"></div>
    </div>
  </div>
  <div class="modal-bg" id="packModal">
    <div class="modal eq-index-modal">
      <button class="close-x" id="packModalClose" type="button">✕</button>
      <h2>Starting Packs</h2>
      <input type="text" id="packModalSearch" dir="auto" placeholder="Search packs…" autocomplete="off">
      <div id="packModalList" class="eq-index-list"></div>
    </div>
  </div>
  <div class="eq-toast" id="eqToast"><span id="eqToastMsg"></span><button id="eqToastUndo" type="button" style="display:none">Undo</button></div>`,

features:`
  <div class="mut-station"></div>
  <div class="panel"><h2>Features &amp; Traits<button class="lock-toggle" id="featuresLockBtn"></button></h2>
    <div class="fx-addrow" id="featuresEditBar" style="margin:0 0 12px">
      <div style="position:relative;flex:0 0 300px">
        <input type="text" id="libSearch" style="width:100%" placeholder="+ Search class features &amp; feats…" autocomplete="off">
        <div id="libResults" class="lib-results"></div>
      </div>
      <div style="position:relative;flex:0 0 260px">
        <input type="text" id="raceSearch" style="width:100%" placeholder="+ Search race traits…" autocomplete="off">
        <div id="raceResults" class="lib-results"></div>
      </div>
      <div style="position:relative;flex:0 0 240px">
        <input type="text" id="backgroundSearch" style="width:100%" placeholder="+ Search background traits…" autocomplete="off">
        <div id="backgroundResults" class="lib-results"></div>
      </div>
      <button type="button" class="lib-scope" id="libScope" title="Narrow all three searches to what your class, subclass, heritage and background actually give you"></button>
      <span class="prep-note" style="margin:0">effects come pre-attached</span>
    </div>
    <div class="fv-toggle" id="featuresViewToggle">
      <button type="button" data-fview="source">By Source</button>
      <button type="button" data-fview="level">By Level</button>
    </div>
    <div id="featureList"></div>
    <div class="fx-addrow" style="margin-top:0">
      <button class="add-btn" data-add="features" id="addFeatureBtn">+ Add feature</button>
      <button class="add-btn" id="addFeatBtn" title="For a DM-granted feat, or any feat not in the search above">+ Add custom feat</button>
    </div>
  </div>
  <div class="grid g2">
    <div class="panel"><h2>Other Proficiencies</h2>
      <div class="fx-addrow" style="margin:0 0 10px;position:relative">
        <input type="text" id="profSearch" style="flex:1 1 auto" placeholder="+ Search armor, weapon &amp; tool proficiencies…" autocomplete="off">
        <div id="profResults" class="lib-results"></div>
      </div>
      <div id="profChips"></div>
      <textarea data-bind="profLang" placeholder="Anything else — homebrew tools, specific weapon models, notes…" style="margin-top:10px"></textarea>
    </div>
    <div class="panel"><h2>Languages</h2>
      <div class="fx-addrow" style="margin:0 0 10px;position:relative">
        <input type="text" id="langSearch" style="flex:1 1 auto" placeholder="+ Search or type a language…" autocomplete="off">
        <div id="langResults" class="lib-results"></div>
      </div>
      <div id="langChips"></div>
    </div>
  </div>`,

character:`
  <div class="panel cp-dossier">
    <div class="cp-photo-col">
      <div class="cp-photo-mount">
        <div class="cp-photo-tape"></div>
        <div class="cp-photo-inner" id="cpPortraitImg">🎭</div>
      </div>
      <input type="file" id="cpPortraitFile" accept="image/*" style="display:none">
      <button type="button" class="cp-portrait-btn" id="cpPortraitBtn">Upload Portrait</button>
      <button type="button" class="cp-portrait-remove" id="cpPortraitRemove" style="display:none">Remove photo</button>
    </div>
    <div class="cp-id-fields">
      <h2>Identity</h2>
      <div class="grid g3">
        <label class="fld-paper"><span>Player Name</span><input type="text" data-bind="playerName"></label>
        <label class="fld-paper"><span>Faction / Organization</span><input type="text" data-bind="factionName"></label>
        <label class="fld-paper"><span>Age</span><input type="text" data-bind="age"></label>
        <label class="fld-paper"><span>Height</span><input type="text" data-bind="height"></label>
        <label class="fld-paper"><span>Weight</span><input type="text" data-bind="weight"></label>
        <label class="fld-paper"><span>Eyes</span><input type="text" data-bind="eyes"></label>
        <label class="fld-paper"><span>Skin</span><input type="text" data-bind="skin"></label>
        <label class="fld-paper"><span>Hair</span><input type="text" data-bind="hair"></label>
      </div>
    </div>
  </div>
  <div class="panel">
    <h2>Background</h2>
    <label class="fld"><span>Background</span>
      <select id="backgroundSelect">
        <option value="">— None —</option>
        ${BACKGROUND_ORDER.map(id=>`<option value="${id}">${esc(BACKGROUNDS[id].name)}</option>`).join('')}
      </select>
    </label>
    <div class="bg-skill-grant" id="backgroundSkillGrant" style="display:none"></div>
    <p class="bg-info-text" id="backgroundInfo">Pick a background to see what it grants.</p>
    <button type="button" class="add-btn" id="bgGrantBtn" style="display:none">Grant Starting Gear &amp; Gold</button>
  </div>
  <div class="panel cp-ledger">
    <div class="ledger-row"><label>Personality Traits</label><textarea data-bind="personality" placeholder="How they walk into a room, speak, react under pressure…"></textarea></div>
    <div class="ledger-row"><label>Ideals</label><textarea data-bind="ideals" placeholder="What they believe in, live by, would die for…"></textarea></div>
    <div class="ledger-row"><label>Bonds</label><textarea data-bind="bonds" placeholder="People, places, or things they're tied to…"></textarea></div>
    <div class="ledger-row"><label>Flaws</label><textarea data-bind="flaws" placeholder="Vices, blind spots, the thing that keeps tripping them up…"></textarea></div>
    <div class="ledger-row"><label>Goals &amp; Motivations</label><textarea data-bind="goals" placeholder="What are they chasing? What would make all this worth it?"></textarea></div>
    <div class="ledger-row"><label>Fears &amp; Secrets</label><textarea data-bind="secrets" placeholder="What do they hide — from the party, or from themselves?"></textarea></div>
    <div class="ledger-row"><label>Allies &amp; Organizations</label><textarea data-bind="allies" placeholder="Contacts, patrons, rivals, debts owed either way…"></textarea></div>
  </div>
  <div class="panel cp-scroll" id="cpScroll"><h2>Backstory</h2>
    <div class="cp-scroll-body" id="cpScrollBody">
      <div class="cp-backstory-edit" id="cpBackstoryEdit" contenteditable="true" data-placeholder="Where they came from, what shaped them, how they ended up here…"></div>
      <div class="cp-scroll-fade"></div>
    </div>
    <div class="cp-scroll-foot">
      <span class="cp-scroll-count" id="cpWordCount"></span>
      <button type="button" class="cp-expand-btn" id="cpExpandBtn">⤢ Expand</button>
    </div>
  </div>`,

notes:`
  <div class="nb" id="noteBook">
    <aside class="nb-rail">
      <div class="nb-rail-top">
        <input type="text" id="noteSearch" class="tl-search nb-search" placeholder="Search notes… (title, body, tags, session)" autocomplete="off">
        <button class="add-btn nb-new" data-add="notes">+ New note</button>
      </div>
      <div id="noteTagFilters" class="tl-filters"></div>
      <div class="nb-count" id="noteCount"></div>
      <div id="noteList" class="nb-list"></div>
    </aside>
    <section class="nb-page" id="notePage"></section>
  </div>`,

// The Bestiary tab — filled and wired by bestiary.js (loaded after this file).
bestiary:`
  <div class="bs" id="bestiary">
    <div class="bs-top">
      <input type="text" id="bsSearch" class="bs-search" placeholder="Search creatures and people…" autocomplete="off">
      <div class="bs-kinds" id="bsKinds">
        <button type="button" data-bskind="">All</button>
        <button type="button" data-bskind="monster">Monsters</button>
        <button type="button" data-bskind="person">People</button>
      </div>
      <button type="button" class="add-btn bs-add" id="bsAdd">+ New entry</button>
    </div>
    <div class="bs-sub">
      <span class="bs-count" id="bsCount"></span>
      <span class="bs-sub-note">Shared by every character on this device.</span>
      <span class="bs-sub-btns">
        <button type="button" class="icon-btn sm" id="bsExport" title="Save the whole bestiary, pictures included, to a file">⬇ Export</button>
        <button type="button" class="icon-btn sm" id="bsImport" title="Add the entries from a bestiary file">⬆ Import</button>
      </span>
      <input type="file" id="bsImportFile" accept=".json,application/json" style="display:none">
      <input type="file" id="bsImageFile" accept="image/*" style="display:none">
    </div>
    <div class="bs-grid" id="bsGrid"></div>
  </div>
  <div class="modal-bg bs-modal-bg" id="bsModal">
    <div class="modal bs-modal" id="bsPanel"></div>
  </div>`
};

// ---------- Persistence (multi-character roster) ----------
// One character per localStorage key, plus a tiny index: {list:[ids], active:id, meta:{id:{t}}}.
// meta.t = last-played timestamp, so the select screen can sort by recency. The pre-roster
// single save (STORE_KEY) is adopted as the first roster entry on first boot — it is left in
// place untouched as a one-time backup, and never read again once the roster exists.
const ROSTER_KEY='dnd5e-binder-roster-v1';
const CHAR_PREFIX='dnd5e-binder-char-';
let ROSTER={list:[],active:null,meta:{}};
const charKey=id=>CHAR_PREFIX+id;
const newCharId=()=>'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const genId=(prefix)=>(prefix||'id')+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function saveRoster(){ try{ localStorage.setItem(ROSTER_KEY,JSON.stringify(ROSTER)); }catch(e){} }
function initRoster(){
  try{ const raw=localStorage.getItem(ROSTER_KEY); if(raw) ROSTER=Object.assign({list:[],active:null,meta:{}},JSON.parse(raw)); }
  catch(e){ ROSTER={list:[],active:null,meta:{}}; }
  ROSTER.list=(ROSTER.list||[]).filter(id=>localStorage.getItem(charKey(id))!=null);
  ROSTER.meta=ROSTER.meta||{};
  if(!ROSTER.list.length){
    // First boot on the roster system: adopt the legacy single save if there is one.
    const id=newCharId();
    const legacy=localStorage.getItem(STORE_KEY);
    try{ localStorage.setItem(charKey(id),legacy||JSON.stringify(defaultState())); }catch(e){}
    ROSTER.list=[id];
  }
  if(!ROSTER.list.includes(ROSTER.active)) ROSTER.active=ROSTER.list[0];
  saveRoster();
}
let saveTimer=null;
// Notes tab UI state (which tag filters are toggled on, current search text) — deliberately not
// part of S: it's a view over the notes, not data worth persisting per character.
let activeNoteFilters=new Set();
let noteSearchQuery='';
// Which note is open on the page (an index into S.notes), and — at phone width, where the list and
// the page can't sit side by side — whether the page is the one showing. UI-only, never saved.
let NOTE_SEL=null, NOTE_READING=false;
function saveNow(){
  try{
    localStorage.setItem(charKey(ROSTER.active),JSON.stringify(S));
    ROSTER.meta[ROSTER.active]={t:Date.now()}; saveRoster();
    const el=$('#saveStatus');
    el.textContent='saved'; el.classList.remove('pending'); el.classList.add('flash');
    setTimeout(()=>el.classList.remove('flash'),600);
  }catch(e){ const el=$('#saveStatus'); el.textContent='save failed'; el.classList.remove('pending','flash'); }
}
function save(){
  clearTimeout(saveTimer);
  // Show the debounce honestly: the dot turns amber and reads "saving…" until saveNow lands.
  const el=$('#saveStatus'); if(el){ el.textContent='saving…'; el.classList.add('pending'); el.classList.remove('flash'); }
  saveTimer=setTimeout(saveNow,350);
}
// Any pending debounced save must land in the OLD character's slot before S is replaced —
// switching mid-debounce would otherwise write hero A's sheet into hero B's key.
function flushSave(){ if(saveTimer){ clearTimeout(saveTimer); saveTimer=null; saveNow(); } }
function load(){
  let raw=null;
  try{
    raw=localStorage.getItem(charKey(ROSTER.active));
    if(raw){ S=Object.assign(defaultState(),JSON.parse(raw)); }
    else S=defaultState();
  }catch(e){
    // Corrupt save: this used to leave S as the PREVIOUS hero, whose sheet the next autosave then
    // wrote over the damaged slot. Park the raw text first, then start a blank sheet.
    S=defaultState();
    if(raw!=null){
      let kept=false;
      try{ localStorage.setItem(RESCUE_PREFIX+ROSTER.active+'-'+Date.now(),raw); kept=true; }catch(err){}
      PENDING_RESCUE={raw,kept};
      setTimeout(showRescue,0);
    }
  }
  migrateAttacks();
  migrateNotes();
  migrateBuild();
  migrateClassSkillPicks();
  migrateRaceSkillPicks();
  migrateFeatureLevels();
  migrateStates();
  migrateRaceTraitSplits();
}
// S.states used to be a flat array of free-text strings ("Raging", "Hidden"...); it's now an
// array of {id,name,key,dur} so conditions can carry an icon/blurb (via STATE_PRESETS) and an
// optional round-countdown. A string entry becomes an object here, matched case-insensitively
// against STATE_PRESETS so an old "Frightened" typed by hand quietly picks up its icon.
function migrateStates(){
  if(!Array.isArray(S.states)){ S.states=[]; return; }
  S.states=S.states.map(s=>{
    if(typeof s!=='string') return s;
    const preset=STATE_PRESETS.find(p=>p.name.toLowerCase()===s.trim().toLowerCase());
    return {id:genId('st'),name:s,key:preset?preset.key:'',dur:null};
  });
}
// Build overrides and feature auto-granting arrived after these characters were already written.
// A subclass typed before subclassClassId existed is adopted by the current class every load,
// so it isn't misread as "left over from a class you switched away from" and cleared.
//
// The rest runs once per sheet (buildMigrated pins it, so it survives export/import too) and
// settles two things an existing character can't answer for itself:
//  - Anything already different from what the class and heritage rules would hand you — a
//    hand-typed "90FT" darkvision, an extra save proficiency, a multiclass "Cleric 3 / Rogue 2" —
//    is recorded as a deliberate override instead of being normalised away the first time someone
//    taps the Build tab. applyBuild now writes speed/vision/race, which it partly didn't before,
//    so without this pass those edits would silently vanish on upgrade.
// Auto-granting needs no migration: it is off by default for everyone, new sheets included, so
// an existing Features tab is never touched until the player asks for it in Build ▸ Customize.
// A blank value is never claimed — an unfilled field is not an edit, and pinning "" would freeze
// the field empty forever. A non-blank one always is, even where the class grants nothing: slots
// on a non-casting class are either a deliberate Eldritch Knight or a leftover from a class the
// sheet used to be, and there's no telling which apart, so they're kept and flagged "custom" with
// a ↺ rather than silently deleted.
const bovBlank=v=>v===''||v==null||(Array.isArray(v)&&(!v.length||v.every(x=>!x)));
function migrateBuild(){
  if(!S.buildOverride||typeof S.buildOverride!=='object') S.buildOverride={};
  if(S.subclass && !S.subclassClassId) S.subclassClassId=S.classId;
  if(S.buildMigrated) return;
  S.buildMigrated=true;
  const authored=(S.features||[]).some(f=>(f.title||'').trim()||(f.desc||'').trim());
  if(!authored && !S.classId && !S.raceId) return; // brand-new sheet: nothing to preserve
  BUILD_FIELDS.forEach(f=>{
    if(!f.avail()) return;
    const cur=f.get();
    if(bovBlank(cur)) return;
    if(JSON.stringify(cur)!==JSON.stringify(f.rules())) S.buildOverride[f.key]=cur;
  });
}
// Class skill *picks* (which proficient skills came from the class's "choose N" budget) is new
// bookkeeping — older saves have the proficiencies (S.skills) but no record of which ones were the
// class's choice vs. anything else. Backfilled once, best-effort: skills in the class's option list
// that are plain proficient (not expertise) and not already covered by a race/background/feat grant
// (so a grant elsewhere never gets miscredited as a class pick). Gated by classSkillsMigrated so it
// never re-fires and re-adds skills a player has since deliberately unpicked down to fewer than the max.
function migrateClassSkillPicks(){
  if(S.classSkillsMigrated) return;
  S.classSkillsMigrated=true;
  if(!Array.isArray(S.classSkillPicks)) S.classSkillPicks=[];
  if(S.classSkillPicks.length) return; // already has picks (e.g. from the wizard) — nothing to backfill
  const spec=CLASS_SKILL_CHOICES[S.classId];
  if(!spec) return;
  SKILLS.forEach(([k])=>{
    if(S.classSkillPicks.length>=spec.count) return;
    if(spec.options.includes(k) && S.skills[k]===1 && fxSkillGrant(k)===0) S.classSkillPicks.push(k);
  });
}
// Same story one level down: a race trait's own "N skills of your choice" grant (RACE_SKILL_CHOICES)
// is new bookkeeping too. Backfilled once per matching trait, same heuristic as
// migrateClassSkillPicks() — and explicitly skips anything already claimed by a class pick, so a
// skill shared by both budgets (plausible given how much overlap class/race skill lists have)
// isn't double-credited as "chosen" in two places for one single proficiency.
function migrateRaceSkillPicks(){
  if(S.raceSkillsMigrated) return;
  S.raceSkillsMigrated=true;
  if(!S.raceSkillPicks||typeof S.raceSkillPicks!=='object') S.raceSkillPicks={};
  const ri=raceInfo(); if(!ri) return;
  const raceEntries=RACE_LIB.filter(e=>e.g===ri.r.name && RACE_SKILL_CHOICES[e.n] && raceTraitApplies(e.n,(ri.sub&&ri.sub.name)||''));
  raceEntries.forEach(e=>{
    if(Array.isArray(S.raceSkillPicks[e.n]) && S.raceSkillPicks[e.n].length) return; // already has picks
    const rspec=RACE_SKILL_CHOICES[e.n], picks=[];
    SKILLS.forEach(([k])=>{
      if(picks.length>=rspec.count) return;
      if(!rspec.options.includes(k)) return;
      if((S.classSkillPicks||[]).includes(k)) return;
      if(S.skills[k]===1 && fxSkillGrant(k)===0) picks.push(k);
    });
    S.raceSkillPicks[e.n]=picks;
  });
}
// levelAt (when a feature was gained, used by the Features tab's "By Level" arrangement) is new
// bookkeeping — backfill once for saves written before it existed. Race/background traits are
// always level 1 (granted at creation, not gained later). Feats use the ASI slot they were linked
// to, if any. Class/subclass features get a best-effort name match against FEATURE_LIB to recover
// the level they unlock at. Anything left unmatched (hand-written features, no library hit) is
// left unset — it lands in "Along the Way" until the player sets one, same as any new custom entry.
function migrateFeatureLevels(){
  if(S.featureLevelsMigrated) return;
  S.featureLevelsMigrated=true;
  (S.features||[]).forEach(f=>{
    if(f.levelAt!==undefined) return; // field already present (even if explicitly null) — leave it
    const kind=(f.source||{}).kind;
    if(kind==='race'||kind==='background'){ f.levelAt=1; return; }
    if(kind==='feat'){ f.levelAt=f.source.asiLevel!=null?num(f.source.asiLevel):null; return; }
    if(kind==='class'||kind==='subclass'){
      const match=FEATURE_LIB.find(e=>e.n===f.title && e.l!=null && (f.source.className?e.g===f.source.className:true));
      f.levelAt=match?num(match.l):null;
      return;
    }
    f.levelAt=null;
  });
}
// "Infernal Legacy" (Tiefling) and "Drow Magic (Drow)" (Elf) used to be a single card whose
// description covered all three tiers at once (1st-level cantrip + 3rd-level spell + 5th-level
// spell); each is now three separate RACE_LIB entries so the 3rd/5th-level unlock actually shows
// up as its own "What You Gain" card at the level-up screen. The base entry keeps the same name,
// so an existing character's card is still linked (same grantKey) but its stored description is
// the old combined text — rewrite it to match the new cantrip-only entry so it stops showing
// stale "cast Hellish Rebuke/Darkness" text on what's now a 1st-level-only card. The two newly
// split higher-tier cards aren't created here — they're backfilled the normal way, either by
// syncGrantedFeatures() if S.autoGrant is on, or by the player adding them from Features search.
function migrateRaceTraitSplits(){
  if(S.raceTraitSplitsMigrated) return;
  S.raceTraitSplitsMigrated=true;
  const splitKeys=['race'+GRANT_SEP+'Tiefling'+GRANT_SEP+'Infernal Legacy','race'+GRANT_SEP+'Elf'+GRANT_SEP+'Drow Magic (Drow)'];
  (S.features||[]).forEach(f=>{
    const key=(f.source||{}).grantKey;
    if(!splitKeys.includes(key)) return;
    const ent=grantLibEntry(key);
    if(ent && f.desc!==ent.d) f.desc=ent.d;
  });
}
// Notes predate tags/session (the Session Timeline layout) — backfill both on any older save
// so every note has a shape renderNotes() can rely on instead of scattering `||[]` everywhere.
function migrateNotes(){
  S.notes = (S.notes||[]).map(n=>({title:n.title||'',body:n.body||'',tags:n.tags||[],session:n.session||''}));
}
// Attacks have gone through a few shapes across rebuilds of this panel. Fold every earlier shape
// into today's unified one (weapon:'longsword'|'custom', die, dmgStat, buffs[]) on load, so
// nothing a player already typed in gets silently dropped just because the schema changed again.
function migrateAttacks(){
  // The weapon dropdown and the nickname field used to be separate, so a blank name relied on
  // the dropdown's own label to show what weapon it was. Now name is the only visible identity,
  // so any weapon-matched row with no name gets backfilled with the weapon's own name.
  S.attacks = (S.attacks||[]).map(a=>{
    if(a.weapon==='custom' || (a.weapon && WEAPONS[a.weapon] && a.die!==undefined && a.buffs!==undefined)){
      if(!a.name && WEAPONS[a.weapon]) a.name=WEAPONS[a.weapon].n;
      if(a.miscDmg===undefined) a.miscDmg=0; // introduced after this row's shape already existed
      return a; // already today's shape
    }
    if(a.weapon!==undefined && WEAPONS[a.weapon]){
      // v2 shape: smart weapon attack, damage riders instead of buffs (its "miscDmg" was a dice
      // string back then, not the numeric misc-damage field of today — fold it into a buff)
      const buffs=(a.riders||[]).map(r=>({name:'',dice:r.dice||'',flat:0,type:r.type||'',on:true}));
      if(a.miscDmg) buffs.push({name:'',dice:String(a.miscDmg).trim(),flat:0,type:'',on:true});
      return {name:a.name||WEAPONS[a.weapon].n,weapon:a.weapon,die:WEAPONS[a.weapon].d,dmgStat:'auto',
        magic:num(a.magic),miscAtk:num(a.miscAtk),miscDmg:0,rolled:'',buffs};
    }
    // v1 shape: fully freeform {name,bonus,dmg}. Bonus/damage were single strings that can't be
    // safely split into stat/magic/buffs automatically, so keep them visible as a legacy note
    // instead of guessing — the player can rebuild the row properly using the new fields.
    const legacyNote=[a.bonus,a.dmg].filter(Boolean).join(' · ');
    const dieMatch=/(\d*d\d+)/.exec(a.dmg||'');
    return {name:a.name||'Custom weapon',weapon:'custom',die:dieMatch?dieMatch[1]:'1d6',dmgStat:'none',dmgType:'',
      magic:0,miscAtk:0,miscDmg:0,rolled:'',buffs:[],legacyNote:legacyNote||undefined};
  });
}

// ---------- Build tabs & pages ----------
// One small line-drawn glyph per tab (24×24, stroke only, drawn for this app) — the strip reads as a
// row of chapter marks rather than plain words. Purely decorative: the label is still the name.
const TAB_ICON={
  overview:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  build:'M12 2.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1L2.5 12l7.1-2.4z',
  combat:'M4 4l11 11M20 4L9 15M6.5 13.5l4 4M17.5 13.5l-4 4M4 20l3.5-3.5M20 20l-3.5-3.5',
  skills:'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9a3 3 0 100 6 3 3 0 000-6zM12 1.5V4M12 20v2.5M1.5 12H4M20 12h2.5',
  spells:'M12 3c1 4 5.5 5.5 5.5 10.5a5.5 5.5 0 01-11 0c0-2.2 1-3.6 2.2-4.7 0 2.2.9 3.4 2 3.4C11 9 9.8 6.8 12 3z',
  inventory:'M8 8V6.5a4 4 0 018 0V8M5 8h14l1.2 12.5H3.8zM9.5 12.5h5',
  features:'M6 3.5h12v17l-6-4.2-6 4.2zM9.5 8h5M9.5 11.5h5',
  character:'M12 12a4.2 4.2 0 100-8.4 4.2 4.2 0 000 8.4zM4 21c0-4.2 3.8-6.3 8-6.3s8 2.1 8 6.3',
  notes:'M5 3.5h10.5L19 7v13.5H5zM15.5 3.5V7H19M8.5 11h7M8.5 14.5h7M8.5 18h4',
  bestiary:'M4 5c2.5-1.2 5.5-1.2 8 .4 2.5-1.6 5.5-1.6 8-.4v13.5c-2.5-1.2-5.5-1.2-8 .4-2.5-1.6-5.5-1.6-8-.4zM12 5.4v13.5M15 9.5l1.2 1.6L18 10M6.5 9.5h3M6.5 12.5h3',
};
function tabIconHTML(id){
  const d=TAB_ICON[id]; if(!d) return '';
  return `<svg class="tab-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
function buildShell(){
  $('#tabs').innerHTML = TABS.map(([id,label])=>
    `<button class="tab-btn" role="tab" id="tab-${id}" data-tab="${id}" aria-controls="page-${id}" aria-selected="false" tabindex="-1">${tabIconHTML(id)}<span class="tab-lbl">${label}</span></button>`).join('');
  $('#pages').innerHTML = TABS.map(([id])=>
    `<section class="tab-page" role="tabpanel" id="page-${id}" aria-labelledby="tab-${id}">${PAGES[id]}</section>`).join('');
  // A tap on a tab while scrolled deep into a long page (Spells, Combat) used to land you
  // mid-way down the NEW page; jump back to the top so every tab opens at its start.
  $$('.tab-btn').forEach(b=>b.addEventListener('click',()=>{ showTab(b.dataset.tab); if(window.scrollY>0) window.scrollTo({top:0,behavior:'auto'}); }));
  wireTabStrip();
}
function showTab(id){
  $$('.tab-btn').forEach(b=>{ const on=b.dataset.tab===id; b.classList.toggle('active',on); b.setAttribute('aria-selected',on?'true':'false'); b.tabIndex=on?0:-1; });
  // Keep the active tab in view when the strip overflows (tablet/phone), and remember it so a
  // reload reopens where you left off instead of always bouncing back to Overview.
  const nav=$('#tabs'), tb=$('#tab-'+id);
  if(nav&&tb&&nav.scrollWidth>nav.clientWidth+4){
    // Measured from the rects, so it holds in Hebrew too, where an RTL strip's scrollLeft runs negative
    // (the browser clamps an out-of-range target to the strip's ends either way).
    const left=tb.getBoundingClientRect().left-nav.getBoundingClientRect().left+nav.scrollLeft-(nav.clientWidth-tb.offsetWidth)/2;
    nav.scrollTo({left,behavior:'smooth'});
  }
  try{ localStorage.setItem(TAB_KEY,id); }catch(e){}
  $$('.tab-page').forEach(p=>p.classList.toggle('active',p.id==='page-'+id));
  // Textareas rendered while their tab was hidden measured scrollHeight 0, so auto-grow
  // clipped them to the minimum — remeasure everything the moment the tab is actually visible.
  $$('#page-'+id+' textarea').forEach(autoGrow);
  // Same "measured while hidden" trap as the autoGrow line above: the Backstory box's own
  // scrollHeight/clientHeight both read 0 while its tab was display:none, so the long-text fade
  // and Expand button never turned on for an already-long backstory until this re-check runs.
  if(id==='character') updateBackstoryMeta();
  if(id==='overview') renderOverview();
  if(id==='skills'){ renderTempMods(); renderTmCompose(); renderSkills(); renderSaves(); recalc(); }
  // Title/description edits on the Features tab don't live-refresh this panel (typing shouldn't
  // yank focus mid-keystroke), so re-render it fresh whenever the Combat tab is opened — otherwise
  // a feature edited after its "Show in Combat" flag was set could show a stale row with no chevron.
  if(id==='combat') renderCombatFeatures();
  if(id==='combat'||id==='features') renderMutagenStation();
  // The Custom Stats / Quick View handles+panels are fixed to the viewport edges (so they can use
  // the empty margin beside a wide `main` column), which means they're outside any one tab's own
  // DOM and would otherwise stay visible/open while browsing a different tab entirely.
  updateCustomStatsHandle();
  updateQuickRefHandle();
  if(id!=='combat'){ closeCustomStatsPanel(); closeQuickRefPanel(); }
}

// ---------- Data binding ----------
function bindAll(){
  $$('[data-bind]').forEach(el=>{
    if(el._bound) return; el._bound=true;
    if(el.tagName==='TEXTAREA') autoGrow(el);
    el.addEventListener('input',()=>{
      const val = el.type==='number' ? num(el.value) : el.value;
      setPath(S,el.dataset.bind,val);
      // Editing a build-derived field in its natural home — the header's Class & Level and Race,
      // the Overview vitals' Speed / Prof / Vision — takes it over from the class or heritage
      // default (see BUILD_FIELDS). Without this the value looked editable but the next tap on
      // the Build tab stamped the computed one straight back over it.
      if(buildField(el.dataset.bind)){ bovClaim(el.dataset.bind); renderBuildNote(); renderBuildCustom(); }
      // Same trap for AC: with Auto AC on (Equipment tab), recalc() below stamps the computed
      // total straight back over whatever was just typed, so a manual edit never visibly stuck.
      // Typing directly into the AC field is the player taking hand control of it — flip Auto AC
      // off so the typed value survives, same as claiming a build-derived field above.
      if(el.dataset.bind==='ac'&&S.equip.acAuto){ S.equip.acAuto=false; renderHudControls(); }
      syncBound(el.dataset.bind,el);
      if(el.tagName==='TEXTAREA') autoGrow(el);
      recalc(); save();
    });
  });
}
// Push state values into every bound element (skip the one being typed in)
function syncBound(path=null,skipEl=null){
  $$('[data-bind]').forEach(el=>{
    if(el===skipEl) return;
    if(path && el.dataset.bind!==path) return;
    const v=getPath(S,el.dataset.bind);
    if(el.value!==String(v??'')) el.value=v??'';
    if(el.tagName==='TEXTAREA') autoGrow(el);
  });
}

// ---------- Static component renderers ----------
// Filenames under icons/glyphs/ (monochrome game-icons.net silhouettes) rather than emoji — see
// giHTML() below and the credit line in the Settings modal for licensing (CC BY 3.0).
const AB_ICON={str:'ab-str.svg',dex:'ab-dex.svg',con:'ab-con.svg',int:'ab-int.svg',wis:'ab-wis.svg',cha:'ab-cha.svg'};
const AB_COLOR={str:'#e0705a',dex:'#7dc26a',con:'#e0ab4a',int:'#5aa9e0',wis:'#a58ce0',cha:'#e06bb0'};
// Renders a CSS-masked glyph icon (see .gi in styles.css) in place of an emoji character —
// paints in `color`, so by default it inherits whatever accent color its context already sets;
// pass `color` to pin it explicitly when the surrounding element's own text color is fixed to
// something else (e.g. a heading already colored gold that still wants a class-tinted icon).
// `file` is a filename from AB_ICON/CLASS_ICON; an empty/missing file renders nothing (same as
// the old `AB_ICON[k]||''` fallback pattern).
function giHTML(file,extraCls,color){
  if(!file) return '';
  return `<i class="gi${extraCls?` ${extraCls}`:''}" style="--gi-url:url('icons/glyphs/${file}')${color?`;color:${color}`:''}"></i>`;
}
// Spell damage/healing icon set — same tintable glyph system as AB_ICON/CLASS_ICON above, standing
// in for what used to be a single 🔥/✨ emoji pair on the heal-toggle. Reuses the same 13 damage
// types and colors the Attacks tab's damage-buff pills already use (DMG_TYPES/DMG_COLOR, defined
// in data-equipment.js — "fire glows orange" means the same thing everywhere in the app now)
// rather than a second, differently-tinted palette, plus Healing as its own 14th icon on top.
// Picked explicitly per spell (see the dmg-type-picker in spellRowEdit) rather than only inferred,
// so a spell whose free-text damage line doesn't happen to name its type in words still gets one.
const SPELL_DMG_TYPES=[...DMG_TYPES.filter(([v])=>v).map(([v,l])=>[v,l,DMG_COLOR[v]]),['heal','Healing','#7fd6a4']];
const SPELL_DMG_ICON=Object.fromEntries(SPELL_DMG_TYPES.map(([k])=>[k,`dmg-${k}.svg`]));
const SPELL_DMG_COLOR=Object.fromEntries(SPELL_DMG_TYPES.map(([k,,c])=>[k,c]));
// Same 13 damage-type words the free-text damage auto-fill (spellRulesCallout in data-spells.js)
// already scans for — used only to backfill dmgType the first time an older/hand-typed spell
// renders (see renderSpellLevels); from then on dmgType is fully player-owned via the icon picker.
const SPELL_DMG_TYPE_RE=/\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/i;
function spellDmgTypeFromLabel(label){
  const m=(label||'').match(SPELL_DMG_TYPE_RE);
  return m?m[1].toLowerCase():'';
}
// The icon for a spell's damage/heal line. Healing always wins over any damage-type word that
// might also appear in the text (e.g. a spell that both heals and mentions "fire" in flavor text);
// otherwise falls back to Force's burst glyph for "this does damage, but no type is set yet"
// rather than rendering nothing.
function dmgIconHTML(sp){
  if(!sp.dmg) return '';
  const type=sp.dmgType||'force';
  return giHTML(SPELL_DMG_ICON[type]||SPELL_DMG_ICON.force,'ck-dmgicon',SPELL_DMG_COLOR[type]);
}
// Save-throw / attack-roll icons for a spell's resolve line — see ckSpellMetaParts, ckCardOpenHTML
// and spellModalHTML, all of which used to prefix this line with a 🛡/✨ emoji.
function resolveIconHTML(kind){
  return giHTML(kind==='attack'?'sp-attack.svg':'sp-save.svg','ck-resicon');
}
function renderAbilityCards(){
  $('#abilityCards').innerHTML = ABILITIES.map(([k,label])=>`
    <div class="ability ab-${k}" data-abcard="${k}">
      <div class="ability-icon">${giHTML(AB_ICON[k])}</div>
      <div class="ability-name">${label}</div>
      <div class="mod" data-abmod="${k}">+0</div>
      <input type="number" data-bind="abilities.${k}" value="${S.abilities[k]}">
      <div class="ab-race" data-abrace="${k}"></div>
      <div class="ab-temp-row" title="Temporary adjustment — poison, ability drain, a buff spell…">
        <button type="button" class="ab-temp-btn" data-abtempstep="-1" data-ab="${k}" title="Apply −1 (e.g. ability damage)">−</button>
        <button type="button" class="ab-temp-val" data-abtempval="${k}" title="Tap to clear">±0</button>
        <button type="button" class="ab-temp-btn" data-abtempstep="1" data-ab="${k}" title="Apply +1 (e.g. a temporary buff)">+</button>
      </div>
    </div>`).join('');
  $$('[data-abtempstep]').forEach(b=>b.addEventListener('click',()=>{
    const k=b.dataset.ab, d=+b.dataset.abtempstep;
    S.tempAbility=S.tempAbility||{};
    S.tempAbility[k]=Math.max(-10,Math.min(10,tempAbilityDelta(k)+d));
    recalc(); renderCockpitExtras(); save();
  }));
  $$('[data-abtempval]').forEach(b=>b.addEventListener('click',()=>{
    const k=b.dataset.abtempval;
    if(!tempAbilityDelta(k)) return;
    S.tempAbility[k]=0;
    recalc(); renderCockpitExtras(); save();
  }));
}
// Saving throws as six ability tiles — same elemental icon + color language as the ability
// cards, so a save reads as "that ability, defending". The whole tile is the tap target.
// Rendered into both the Skills tab's full list and Overview's compact mirror — same tiles, same
// data-save/data-savebonus wiring, two homes (see combatHudHTML for the same pattern on Combat).
// Terse ★ advantage-on-save reminder for a save tile — same tap-to-reveal pattern as
// skillBadgesHTML below, but for {t:'savenote'} effects (e.g. Rage: advantage on STR saves
// while raging). There's no "already counted" math to show (advantage isn't a number), so the
// badge is just the source + condition, unlike skill notes' noteBadge().
function saveBadgesHTML(k){
  return fxSaveNotes(k).map(n=>{
    const tip=n.cond?`<span class="sk-tip">${esc(n.cond)}</span>`:'';
    const active=fxLive(n), dis=n.kind==='dis';
    return `<span class="sk-fx${active?' active':''}${dis?' dis':''}" title="${active?'This condition is active right now':''}">★ ${esc(n.src)} <b>${dis?'dis':'adv'}</b>${tip}</span>`;
  }).join('');
}
function renderSaves(){
  const html = ABILITIES.map(([k,label])=>{
    const srcs=allFx().filter(x=>x.t==='save'&&x.ab===k).map(x=>x.src);
    const granted=srcs.length>0&&!S.saveProf[k];
    const cls=S.saveProf[k]?'on':granted?'grant':'';
    const tag=S.saveProf[k]?'proficient':granted?`✦ ${esc(srcs.join(', '))}`:'&nbsp;';
    const badges=saveBadgesHTML(k);
    const tmL=tmFor('save',k), tmOwn=tmL.filter(m=>m.to==='save:'+k), tmF=tmFlat(tmL);
    const tmTone2=tmF<0?' tm-down':tmF>0?' tm-up':'';
    return `
    <button class="save-tile ${cls}${tmTone2}" data-save="${k}" style="--ab-color:${AB_COLOR[k]};--ab-glow:${AB_COLOR[k]}40"
      title="${granted?'Proficiency granted by: '+esc(srcs.join(', '))+' — already counted':'Tap to toggle save proficiency'}">
      <span class="save-icon">${giHTML(AB_ICON[k])}</span>
      <span class="save-name">${label}</span>
      <span class="save-bonus" data-savebonus="${k}">+0</span>
      <span class="save-tag">${tag}</span>
      ${badges?`<span class="save-fx-row">${badges}</span>`:''}
      ${tmOwn.length?`<span class="save-tm-row">${tmOwn.map(tmBadgeHTML).join('')}</span>`:''}
    </button>`;}).join('');
  $$('#saveList, #ovSaves').forEach(el=>el.innerHTML=html);
  const saveAll=tmAll().filter(m=>m.to==='saves'||m.to==='all');
  const sl=$('#saveTmLine'); if(sl) sl.innerHTML=saveAll.length?`<span class="tm-line-lbl">Every save</span>${saveAll.map(tmBadgeHTML).join('')}`:'';
  $$('[data-save]').forEach(b=>b.addEventListener('click',e=>{
    // A ★ advantage badge lives inside the tile (the whole tile is otherwise the tap target for
    // proficiency) — tapping the badge should open its tooltip, not also toggle proficiency.
    if(e.target.closest('.sk-fx')) return;
    S.saveProf[b.dataset.save]=!S.saveProf[b.dataset.save];
    // Toggling a save by hand takes the field over from the class default — otherwise the next
    // tap on the Build tab would stamp c.saves straight back over it. ↺ in Build ▸ Customize
    // hands it back to the class.
    bovClaim('saves');
    renderSaves(); renderBuildNote(); renderBuildCustom(); recalc(); save();
  }));
}
// Terse feature badges for a skill — permanent grants (✦, green) and situational reminders
// (★, gold, tap to unfold the "when" condition). Shared by the Skills tab's own rows and
// Overview's Trained Skills chips, so a reminder is never visible in one place and silently
// missing from the other.
function skillBadgesHTML(k,ab){
  const man=S.skills[k], g=fxSkillGrant(k);
  const badges=[];
  if(g>man){
    const srcs=allFx().filter(x=>x.t==='skill'&&xSkills(x).includes(k)).map(x=>x.src).join(', ');
    badges.push(`<span class="sk-fx perm">✦ ${esc(srcs)}<span class="sk-tip">Always active — already counted in the bonus</span></span>`);
  }
  if(k==='stealth'){
    const a=ARMORS[(S.equip||{}).armor]||ARMORS.none;
    if(a.sd) badges.push(`<span class="sk-fx warn">⚠ Disadvantage<span class="sk-tip">${esc(a.n.split(' (')[0])} imposes disadvantage on Stealth</span></span>`);
  }
  fxNotes(k).forEach(n=>{
    const b=noteBadge(k,ab,n);
    if(b==null) return; // effect makes no difference here (e.g. already at expertise) — nothing to show
    const tip=n.cond?`<span class="sk-tip">${esc(n.cond)}</span>`:'';
    const active=fxLive(n);
    badges.push(`<span class="sk-fx${active?' active':''}${n.kind==='dis'?' dis':''}" data-notemath="${k}" title="${active?'This condition is active right now':''}">★ ${esc(n.src)} <b>${esc(b)}</b>${tip}</span>`);
  });
  return badges.join('');
}
// Overview's effect summary — same underlying data as skillBadgesHTML above, but written as
// plain always-visible text on the skill's own line ("+3 or +6 if ★ Natural Explorer (in
// favored terrain)") instead of tap-to-open pills. The Skills tab keeps the pill/tooltip version;
// this one is for the Trained Skills card, where the point is reading everything at a glance,
// with nothing needing a tap to reveal.
function skillInlineFxHTML(k,ab){
  const man=S.skills[k], g=fxSkillGrant(k);
  const parts=[];
  if(g>man){
    const srcs=allFx().filter(x=>x.t==='skill'&&xSkills(x).includes(k)).map(x=>x.src).join(', ');
    parts.push(`<span class="ov-fx-in perm">✦ ${esc(srcs)}</span>`);
  }
  if(k==='stealth'){
    const a=ARMORS[(S.equip||{}).armor]||ARMORS.none;
    if(a.sd) parts.push(`<span class="ov-fx-in warn">⚠ Disadvantage <i>(${esc(a.n.split(' (')[0])})</i></span>`);
  }
  fxNotes(k).forEach(n=>{
    const b=noteBadge(k,ab,n);
    if(b==null) return;
    const cond=n.cond?` <i>(${esc(n.cond)})</i>`:'';
    parts.push(`<span class="ov-fx-in note">or <b>${esc(b)}</b> if ${esc(n.src)}${cond}</span>`);
  });
  return parts.join('<span class="ov-fx-sep">;</span> ');
}
// One "choose N skills" section inside the Proficiencies drawer — shared shape for the class's own
// budget and any race trait that grants "N skills of your choice" (RACE_SKILL_CHOICES). `picks` is
// the live array this section reads/mutates; `src` tags each chip so the shared click handler in
// renderClassSkillPicker() knows which picks array and budget it belongs to.
function skillChoiceSectionHTML(label,count,options,picks,src){
  const pips=Array.from({length:count},(_,i)=>`<span class="prof-pip ${i<picks.length?'filled':''}"></span>`).join('');
  const chips=options.map(k=>{
    const sk=SKILLS.find(s=>s[0]===k);
    const sel=picks.includes(k);
    const full=!sel && picks.length>=count;
    return `<button class="wiz-skillchip ${sel?'sel':''} ${full?'off':''}" data-skillpick="${k}" data-picksrc="${esc(src)}" ${full?'disabled':''} type="button">
      <span class="nm">${sk[1]}</span><span class="ab">${sk[2].toUpperCase()}</span>
    </button>`;
  }).join('');
  return `<div class="prof-section">
    <div class="prof-section-head"><b>${esc(label)}</b><i>${picks.length}/${count} chosen</i></div>
    <div class="prof-pips">${pips}</div>
    <div class="wiz-skillgrid">${chips}</div>
  </div>`;
}
// Every "choose N skills" budget open to the current build: the class's own (CLASS_SKILL_CHOICES)
// plus any race/subrace trait that grants one (RACE_SKILL_CHOICES) — Half-Elf's Skill Versatility,
// Variant Human's Skill Versatility, Changeling Instincts, Kenku Training, Hunter's Lore, etc.
// Revisitable any time (not just once in the character-creation wizard) from a modal opened off a
// small trigger chip in the "Skills" panel header, instead of sitting permanently on screen — same
// .modal-bg/.modal idiom as the spell detail modal (openSpellModal/spellModalHTML), content fully
// rebuilt into #clsModalPanel on every call so it's never stale, open or not.
// Hidden entirely once no source applies (custom/blank class + a heritage with no such trait).
function renderClassSkillPicker(){
  const btn=$('#classTrainBtn'); if(!btn) return;
  if(!Array.isArray(S.classSkillPicks)) S.classSkillPicks=[];
  if(!S.raceSkillPicks||typeof S.raceSkillPicks!=='object') S.raceSkillPicks={};

  const spec=CLASS_SKILL_CHOICES[S.classId];
  // Drop picks that aren't in *this* class's own options — leftovers from a class chosen earlier
  // (Build tab lets you swap classes anytime) would otherwise silently keep eating into the new
  // class's budget without ever showing as a checked chip, which looks like a phantom pre-pick
  // that can't be undone. A pick that happens to also be in the new class's list is kept as-is.
  if(spec) S.classSkillPicks=S.classSkillPicks.filter(k=>spec.options.includes(k));

  const ri=raceInfo();
  const raceEntries = ri
    ? RACE_LIB.filter(e=>e.g===ri.r.name && RACE_SKILL_CHOICES[e.n] && raceTraitApplies(e.n,(ri.sub&&ri.sub.name)||''))
    : [];

  if(!spec && !raceEntries.length){ btn.style.display='none'; closeProficiencyModal(); return; }

  const cls=CLASSES[S.classId];
  const accent=CLASS_COLOR[S.classId]||'#c9a227';
  const icon=giHTML(CLASS_ICON[S.classId]);

  // src 'class' -> S.classSkillPicks; src 'race:<trait name>' -> S.raceSkillPicks[<trait name>].
  // Built once here and read back by the click handler below, so a click always mutates the exact
  // same array a section was rendered from — no re-deriving state from the clicked DOM node.
  const sources=new Map();
  let totalPicked=0, totalCount=0;
  const sectionsHTML=[];
  if(spec){
    sources.set('class',{picks:S.classSkillPicks,count:spec.count});
    totalPicked+=S.classSkillPicks.length; totalCount+=spec.count;
    sectionsHTML.push(skillChoiceSectionHTML(cls?cls.name:'Class',spec.count,spec.options,S.classSkillPicks,'class'));
  }
  raceEntries.forEach(e=>{
    const rspec=RACE_SKILL_CHOICES[e.n];
    if(!Array.isArray(S.raceSkillPicks[e.n])) S.raceSkillPicks[e.n]=[];
    S.raceSkillPicks[e.n]=S.raceSkillPicks[e.n].filter(k=>rspec.options.includes(k));
    const picks=S.raceSkillPicks[e.n], src='race:'+e.n;
    sources.set(src,{picks,count:rspec.count});
    totalPicked+=picks.length; totalCount+=rspec.count;
    sectionsHTML.push(skillChoiceSectionHTML(e.n,rspec.count,rspec.options,picks,src));
  });

  btn.style.display='';
  btn.style.setProperty('--c',accent);
  btn.innerHTML=`<span class="ctt-icon">${icon}</span><span class="ctt-text"><b>Proficiencies</b><i>${totalPicked}/${totalCount} chosen</i></span><span class="ctt-chev">›</span>`;

  const sub = spec && raceEntries.length ? `Skills granted by your class and your heritage.`
    : spec ? `Skills granted by your class.`
    : `Skills granted by your heritage.`;
  const panel=$('#clsModalPanel');
  panel.style.setProperty('--c',accent);
  panel.innerHTML=`
    <button class="close-x" data-profmodalclose type="button">✕</button>
    <span class="prof-modal-watermark">${icon}</span>
    <div class="prof-modal-head">
      <div class="prof-modal-title">Choose Proficiencies</div>
      <div class="prof-modal-sub">${sub}</div>
    </div>
    <div class="prof-modal-body">${sectionsHTML.join('')}</div>`;
  $$('[data-skillpick]').forEach(b=>b.addEventListener('click',()=>{
    const k=b.dataset.skillpick;
    const {picks,count}=sources.get(b.dataset.picksrc);
    const i=picks.indexOf(k);
    if(i>-1){
      picks.splice(i,1);
      if(S.skills[k]===1) S.skills[k]=0; // only clear a dot this pick was solely responsible for
    }else{
      if(picks.length>=count) return;
      picks.push(k);
      if(S.skills[k]<1) S.skills[k]=1;
    }
    renderSkills(); recalc(); save();
  }));
}
function openProficiencyModal(){
  if($('#classTrainBtn').style.display==='none') return;
  $('#clsModalBg').classList.add('open');
}
function closeProficiencyModal(){
  const bg=$('#clsModalBg'); if(!bg) return;
  bg.classList.remove('open');
}
// Same delegated-click/backdrop/Escape wiring as wireSpellModal — the panel's content is rebuilt
// by renderClassSkillPicker() on every render, so this only ever needs to own open/close.
function wireProficiencyModal(){
  $('#classTrainBtn').addEventListener('click',openProficiencyModal);
  $('#clsModalPanel').addEventListener('click',e=>{
    if(e.target.closest('[data-profmodalclose]')) closeProficiencyModal();
  });
  $('#clsModalBg').addEventListener('click',e=>{
    if(e.target.id==='clsModalBg') closeProficiencyModal();
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&$('#clsModalBg').classList.contains('open')) closeProficiencyModal(); });
}
function renderSkills(){
  renderClassSkillPicker();
  // Grouped by ability score (STR, DEX, CON, INT, WIS, CHA) — matches the paper sheet's layout
  // and reads cleaner than one long A-Z list. The ability is shown once per group header instead
  // of repeated on every row, which also frees up room.
  $('#skillList').innerHTML = ABILITIES.filter(([abKey])=>SKILLS.some(([,,ab])=>ab===abKey)).map(([abKey,abLabel])=>{
    const rows = SKILLS.filter(([,,ab])=>ab===abKey).map(([k,label])=>{
      const man=S.skills[k], g=fxSkillGrant(k);
      // dot shows your manual choice; if a feature grants more, it fills green instead
      let dotCls=man===1?'on':man===2?'exp':'';
      let dotTitle='Tap: proficiency → expertise → none';
      if(g>man){ dotCls='grant'+(g===2?' expg':''); dotTitle='Granted by a feature — tap to set manually'; }
      // terse feature badges, on their own second line under the row. Hovering rises a small
      // animated tooltip with just the "when" condition (e.g. "in favored terrain") — kept short.
      const badges=skillBadgesHTML(k,abKey);
      const tmL=tmFor('skill',abKey,k), tmF=tmFlat(tmL);
      const tmOwn=tmL.filter(m=>m.to==='skill:'+k).map(tmBadgeHTML).join('');
      const tmTone2=tmF<0?' tm-down':tmF>0?' tm-up':'';
      const classTag=(S.classSkillPicks||[]).includes(k)
        ? `<span class="sk-classtag" style="--c:${CLASS_COLOR[S.classId]||'#c9a227'}" title="${esc(CLASSES[S.classId]?CLASSES[S.classId].name:'Class')} pick">${giHTML(CLASS_ICON[S.classId])}</span>`
        : '';
      const raceTraitPick=Object.keys(S.raceSkillPicks||{}).find(name=>(S.raceSkillPicks[name]||[]).includes(k));
      const raceTag=raceTraitPick ? `<span class="sk-classtag sk-racetag" title="${esc(raceTraitPick)} pick">◈</span>` : '';
      return `
      <div class="skill-item">
        <div class="skill-row">
          <button class="dot ${dotCls}" data-skill="${k}" title="${dotTitle}"></button>
          <span class="bonus${tmTone2}" data-skillbonus="${k}">+0</span>
          <span class="sk-name">${label}</span>
          ${classTag}${raceTag}
        </div>
        ${badges||tmOwn?`<div class="skill-fx-row">${badges}${tmOwn}</div>`:''}
      </div>`;
    }).join('');
    const grp=tmAll().filter(m=>m.to==='chk:'+abKey).map(tmBadgeHTML).join('');
    return `<div class="skill-group ab-${abKey}"><div class="skill-group-head"><span class="sgh-icon">${giHTML(AB_ICON[abKey])}</span><span class="sgh-name">${abLabel}</span>${grp?`<span class="sgh-tm">${grp}</span>`:''}</div>${rows}</div>`;
  }).join('');
  const chkAll=tmAll().filter(m=>m.to==='checks'||m.to==='all');
  const kl=$('#skillTmLine'); if(kl) kl.innerHTML=chkAll.length?`<span class="tm-line-lbl">Every ability check</span>${chkAll.map(tmBadgeHTML).join('')}`:'';
  $$('[data-skill]').forEach(b=>b.addEventListener('click',()=>{
    const k=b.dataset.skill;
    S.skills[k]=(S.skills[k]+1)%3;
    renderSkills(); recalc(); save();
  }));
}
function renderDeathSaves(){
  const make=(arr,cls)=>arr.map((on,i)=>
    `<button class="ds-dot ${cls} ${on?'on':''}" data-ds="${cls}${i}"></button>`).join(' ');
  $('#dsS').innerHTML=make(S.deathS,'s');
  $('#dsF').innerHTML=make(S.deathF,'f');
  $$('[data-ds]').forEach(b=>b.addEventListener('click',()=>{
    const cls=b.dataset.ds[0], i=+b.dataset.ds[1];
    const arr=cls==='s'?S.deathS:S.deathF;
    arr[i]=!arr[i]; b.classList.toggle('on'); save();
  }));
}

// If a Condition linked to a buff preset (STATE_BUFF_LINKS — e.g. Raging → the Rage buff) is
// active right now but this weapon doesn't have that buff switched on yet, this is what's missing.
// Without surfacing it somewhere, toggling a condition on doesn't touch any weapon's math at all —
// the player has to remember to also flip the buff by hand on every attack it applies to.
function atkMissingLinkedBuffs(a){
  const links=activeLinkedBuffs(); if(!links.length) return [];
  const have=new Set((a.buffs||[]).filter(b=>b.on).map(b=>(b.name||b.n||'').toLowerCase()));
  return links.filter(l=>!have.has(l.buffName.toLowerCase()));
}
// The actual number a missing linked buff would add — "+2", "1d6", or both — so a player unsure
// what Rage even does can see the effect on the weapon itself instead of decoding a plain dot.
function atkNudgeAmountText(p){
  const bits=[]; if(p.flat) bits.push(fmt(p.flat)); if((p.dice||'').trim()) bits.push(p.dice);
  return bits.join(' ')||'+0';
}
// A read-only badge, not a button — it only shows what's available, the same way every other ★
// reminder in this app (statnote/savenote) displays a number without silently mutating anything
// on a tap. Adding the buff for real still goes through "+ Add buff… → Presets" below, same as
// any other buff; this just tells you it's there. Sits right beside the damage value everywhere
// a weapon's numbers show up (the collapsed row, the open card, the "Do Something" grid, Quick
// View), instead of only appearing in one of those places.
function atkCondBonusHTML(a){
  return atkMissingLinkedBuffs(a).map(l=>{
    const p=BUFF_PRESETS[l.idx];
    return `<span class="atk-condbonus" title="You're ${esc(l.stateName)} — add the ${esc(l.buffName)} buff below to count it">${esc(atkNudgeAmountText(p))}</span>`;
  }).join('');
}
// ---------- Dynamic list renderers ----------
// Damage text color for data lines (attack cards, Do Something grid): elemental types keep their
// own DMG_COLOR; the physical three are a deliberately muted tan there (so a buff pill reads as
// "extra"), which is too dim for the headline number — they read as a clear damage red instead.
const DMG_RED='#ee8a76';
const PHYS_DMG=['bludgeoning','piercing','slashing'];
function dmgTextColor(type){ return (!type||PHYS_DMG.includes(type))?DMG_RED:(DMG_COLOR[type]||DMG_RED); }
function dmgTypeIconHTML(type,cls){ return type?giHTML(`dmg-${type}.svg`,cls||'atk-dmgicon',dmgTextColor(type)):''; }
function buffPill(a,i,b,j){
  const c=DMG_COLOR[b.type]||'';
  return `
  <div class="buff-pill ${b.on?'on':''}" ${c?`style="--rider-c:${c}"`:''}>
    <label class="buff-toggle" title="${b.on?'Active this turn — tap to switch off':'Off — tap to switch on for this turn'}">
      <input type="checkbox" ${b.on?'checked':''} data-buffon="${i}.${j}"><span class="buff-switch" aria-hidden="true"></span>
    </label>
    <span class="buff-namecell">
      <input type="text" class="buff-name" value="${esc(b.name)}" placeholder="Buff name" data-buffname="${i}.${j}" aria-label="Buff name">
      ${b.conc?`<span class="buff-conc" title="Requires concentration">Conc.</span>`:''}
    </span>
    <input type="text" class="buff-dice" value="${esc(b.dice)}" placeholder="dice" data-buffdice="${i}.${j}" title="Extra dice — roll them with your weapon's damage" aria-label="Extra dice">
    <span class="buff-flatcell"><span class="buff-plus">+</span><input type="number" class="buff-flat" value="${num(b.flat)}" data-buffflat="${i}.${j}" title="Flat bonus — added automatically" aria-label="Flat bonus"></span>
    <select class="buff-type" data-bufftype="${i}.${j}" aria-label="Damage type">${DMG_TYPES.map(([v,l])=>`<option value="${v}" ${b.type===v?'selected':''}>${l}</option>`).join('')}</select>
    <button class="rider-del" data-buffdel="${i}.${j}" title="Remove this buff" aria-label="Remove this buff">✕</button>
  </div>`;
}
// Weapon-table categories for the picker's grouping + the Simple/Martial badge on a picked
// weapon — reuses the exact same category lists data-libraries.js already built for the
// Proficiencies library (SIMPLE_MELEE_W etc.), so this grouping can't drift from that one.
const WEAPON_CATS=[
  ['Simple Melee',SIMPLE_MELEE_W],['Simple Ranged',SIMPLE_RANGED_W],
  ['Martial Melee',MARTIAL_MELEE_W],['Martial Ranged',MARTIAL_RANGED_W],
];
function weaponCategory(id){
  const hit=WEAPON_CATS.find(([,ids])=>ids.includes(id));
  return hit ? (hit[0].startsWith('Simple')?'Simple':'Martial') : '';
}
// One line of stats for a weapon-picker row: damage + every property tag, so a player can compare
// weapons at a glance instead of picking blind by name alone.
function weaponStatLine(w){
  const dmg=w.d?`${w.d}${w.ty?' '+w.ty:''}`:'no damage';
  const tags=weaponPropTags(w).map(t=>t.label).join(', ');
  return tags?`${dmg} — ${tags}`:dmg;
}
// Weapon-picker modal — same .modal-bg/.eq-index-modal idiom as the Gear Index (wireItemIndexModal),
// not the small anchored .lib-results dropdown the Features/Races/Languages searches use. 38
// weapons across 5 categories is index-sized, not quick-lookup-sized, so it gets the roomier
// pattern. Browsable, not just search-filtered: grouped exactly like the PHB weapon table
// (Simple/Martial × Melee/Ranged) with every row's stats shown inline, so an empty query shows
// the whole table to scan. One shared modal for every attack row — WPN_MODAL_I tracks which row's
// pick it's currently for, same idea as a single Gear Index shared by every "+ add" entry point.
let WPN_MODAL_I=null;
function renderWeaponModalList(){
  const list=$('#weaponModalList'), input=$('#weaponModalSearch'); if(!list||!input) return;
  const q=input.value.trim().toLowerCase();
  const matches=id=>!q||WEAPONS[id].n.toLowerCase().includes(q);
  const groups=WEAPON_CATS.map(([label,ids])=>[label,ids.filter(matches)]);
  const other=Object.keys(WEAPONS).filter(id=>!weaponCategory(id)&&matches(id));
  if(other.length) groups.push(['Other',other]);
  const html=groups.map(([label,ids])=>!ids.length?'':`<div class="grp">${label}</div>`+
    ids.map(id=>`<div class="item" data-wpick="${id}">${esc(WEAPONS[id].n)}<small>${esc(weaponStatLine(WEAPONS[id]))}</small></div>`).join('')
  ).join('');
  list.innerHTML = html || '<div class="empty">No matches — close this and type a custom name instead</div>';
}
// A weapon-property badge that unfolds its plain-language explanation on TAP, not hover — same
// mechanism as the Skills tab's .sk-fx badges (see wireAttackTips, mirrors wireSkillFx). Used for
// every static property tag and the Simple/Martial badge; the versatile tag is a real button
// instead (attackRowHTML) since tapping it changes your die rather than just explaining a rule.
function wpnTag(label,explain,extraClass){
  return `<span class="wpn-tag${extraClass?' '+extraClass:''}" data-wtip>${esc(label)}<span class="wtip">${esc(explain)}</span></span>`;
}
// Damage types worth offering as a one-tap "add this element" button — every DMG_TYPES entry
// except the three physical ones, which don't make sense as a weapon "enhancement".
const ENHANCE_TYPES=DMG_TYPES.filter(([v])=>v&&!['bludgeoning','piercing','slashing'].includes(v));
// Cards default collapsed — a glance-only strip (name, Hit, Damage, roll → Final) is what you
// actually need mid-fight; full editing (stat/die/type, misc bonuses, buffs, notes) is one tap
// away instead of permanently taking up floor space. A brand-new, still-unnamed attack always
// opens automatically — nothing to glance at yet, only something to configure.
const ATK_OPEN=new Set();
function refocusNameInput(i,cursor){
  const el=$(`[data-nameinput="${i}"]`); if(!el) return;
  el.focus();
  try{ el.setSelectionRange(cursor,cursor); }catch(e){}
}
function attackRowHTML(a,i){
  const c=atkSummary(a);
  const isCustom=a.weapon==='custom'||!WEAPONS[a.weapon];
  const icon=giHTML(isCustom?'sp-attack.svg':(c.w&&c.w.rng?'class-ranger.svg':'class-fighter.svg'));
  const open=ATK_OPEN.has(i)||!(a.name||'').trim();
  const dCol=dmgTextColor(c.dmgType), dIcon=dmgTypeIconHTML(c.dmgType);
  const roll=`
    <div class="atk-roll">
      <input type="number" value="${esc(a.rolled)}" placeholder="roll" data-rolled="${i}" title="What you rolled on the weapon's damage dice" aria-label="Damage roll">
      ${(a.buffs||[]).map((b,j)=>({b,j})).filter(({b})=>b.on&&(b.dice||'').trim()).map(({b,j})=>`
      <span class="atk-plus">+</span>
      <input type="number" class="atk-buffroll" value="${esc(b.rolled)}" placeholder="${esc(b.dice)}" data-buffrolled="${i}.${j}" title="What you rolled on ${esc(b.name||'this buff')}'s ${esc(b.dice)} damage dice">`).join('')}
      <span class="atk-eq">=</span>
      <span class="atk-final" data-atkfinal="${i}">${c.finalDamage!=null?c.finalDamage:'—'}</span>
    </div>`;
  if(!open){
    // A collapsed card hides the buff row entirely, so a missing linked buff (see
    // atkMissingLinkedBuffs) would otherwise go unnoticed until the card happens to be opened —
    // show the actual number it would add right beside Damage instead.
    const miniTags=c.propTags.map(t=>`<span class="wpn-tag wpn-tag-mini">${esc(t.label)}</span>`).join('');
    const note=(a.note||'').trim();
    return `
    <div class="atk-card atk-collapsed">
      <div class="atk-mini-head" data-atkopen="${i}" title="Tap for full editing">
        <span class="atk-icon">${icon}</span>
        <span class="atk-mini-id">
          <span class="atk-mini-name" dir="auto">${esc(a.name)}</span>
          ${miniTags?`<span class="atk-mini-tags">${miniTags}</span>`:''}
        </span>
        <span class="atk-mini-hit"><span class="atk-label">To hit</span><span class="big" data-atkview="${i}">${c.bonus}</span><span class="atk-breakdown" data-atkbreak="${i}">${c.breakdown}</span></span>
        <span class="atk-mini-dmg" style="--dc:${dCol}"><span class="atk-label">Damage</span><span class="atk-mini-dmg-row">${dIcon}<span class="atk-formula" data-atkdmg="${i}">${c.dmg}</span>${atkCondBonusHTML(a)}</span><span class="atk-breakdown" data-atkdmgbreak="${i}">${c.dmgBreakdown}</span></span>
        <span class="atk-chevron">▸</span>
      </div>
      ${roll}
      <button type="button" class="atk-rollbtn" data-atkroll="${i}" title="Roll helper — type what the d20 and the damage dice show, and it does the maths" aria-label="Roll helper">🎲</button>
      <button class="del-btn" data-del="attacks.${i}" title="Remove this attack">✕</button>
      ${note?`<div class="atk-mini-note" dir="auto">${esc(note)}</div>`:''}
    </div>`;
  }
  // Open = the setup form, laid out top-down as one story: which weapon (name, tags) → what it
  // does right now (the live Hit/Damage result + roll) → how it's built (setup fields) → what's
  // boosting it (buffs) → notes. Plain-text labels throughout, same field names as the legend.
  const statOpts=ATK_STATS.map(([v,l])=>`<option value="${v}" ${(a.dmgStat||'auto')===v?'selected':''}>${l}</option>`).join('');
  const buffs=a.buffs||[];
  const cat=!isCustom?weaponCategory(a.weapon):'';
  const tags=(cat?wpnTag(cat,
      cat==='Simple'?'Every class is proficient with Simple weapons, or none are, per your training.':'Needs martial weapon proficiency to add your proficiency bonus — check your class/background.',
      'wpn-cat'):'')
    +c.propTags.map(t=>t.key==='ver'
      ? `<button type="button" class="wpn-tag wpn-tag-ver ${c.isTwoHanded?'on':''}" data-verstoggle="${i}">⇄ ${c.isTwoHanded?`One-handed (${c.w.d})`:`Two-handed (${c.w.ver})`}</button>`
      : wpnTag(t.label,t.title)).join('');
  const fld=(label,control)=>`<label class="atk-f"><span>${label}</span>${control}</label>`;
  return `
  <div class="atk-card atk-open">
    <div class="atk-head">
      <button class="atk-collapse" data-atkopen="${i}" title="Collapse to a summary strip" aria-label="Collapse">▾</button>
      <span class="atk-icon" title="${isCustom?'Custom weapon':(c.w&&c.w.rng?'Ranged weapon':'Melee weapon')}">${icon}</span>
      <input type="text" class="atk-combo" autocomplete="off" value="${esc(a.name)}" data-nameinput="${i}"
        placeholder="Weapon name — browse or type your own" title="Type any name for a custom weapon, or browse the PHB weapon table">
      <button type="button" class="wpn-browse-btn" data-wpnbrowse="${i}" title="Browse the full weapon table">Browse</button>
      <button type="button" class="atk-rollbtn" data-atkroll="${i}" title="Roll helper — type what the d20 and the damage dice show, and it does the maths" aria-label="Roll helper">🎲</button>
      <button class="del-btn" data-del="attacks.${i}" title="Remove this attack" aria-label="Remove this attack">✕</button>
    </div>
    ${tags?`<div class="atk-props">${tags}</div>`:''}
    <div class="atk-result">
      <div class="atk-hit">
        <span class="atk-label">To hit</span>
        <span class="big" data-atkview="${i}">${c.bonus}</span>
        <span class="atk-breakdown" data-atkbreak="${i}">${c.breakdown}</span>
      </div>
      <div class="atk-dmg" style="--dc:${dCol}">
        <span class="atk-label">Damage</span>
        <span class="atk-formula-row">${dIcon}<span class="atk-formula" data-atkdmg="${i}">${c.dmg}</span>${atkCondBonusHTML(a)}</span>
        <span class="atk-breakdown" data-atkdmgbreak="${i}">${c.dmgBreakdown}</span>
        ${roll}
      </div>
    </div>
    ${a.legacyNote?`<span class="atk-legacy">Converted from an older version — was: ${esc(a.legacyNote)}. Rebuild it with the fields below.</span>`:''}
    <div class="atk-sec">
      <div class="atk-sec-h">Setup</div>
      <div class="atk-setup">
        ${fld('Ability',`<select class="atk-stat-sel" data-ssel="${i}">${statOpts}</select>`)}
        ${fld('Damage die',`<input type="text" class="atk-die" value="${esc(c.die)}" data-diein="${i}" placeholder="1d8">`)}
        ${isCustom?fld('Damage type',`<select class="atk-dtype-sel" data-dtsel="${i}">${DMG_TYPES.map(([v,l])=>`<option value="${v}" ${(a.dmgType||'')===v?'selected':''}>${l}</option>`).join('')}</select>`):''}
        ${fld('Magic bonus',`<input type="number" class="atk-tiny" value="${num(a.magic)}" data-wnum="attacks.${i}.magic">`)}
        ${fld('Extra to hit',`<input type="number" class="atk-tiny" value="${num(a.miscAtk)}" data-wnum="attacks.${i}.miscAtk">`)}
        ${fld('Extra damage',`<input type="number" class="atk-tiny" value="${num(a.miscDmg)}" data-wnum="attacks.${i}.miscDmg">`)}
      </div>
    </div>
    <div class="atk-sec">
      <div class="atk-sec-h">Buffs <small>switch on what's active this turn</small>
        <select class="add-btn atk-addbuff" data-bpreset="${i}" aria-label="Add a buff">
          <option value="">+ Add buff…</option>
          <optgroup label="Quick add">
            <option value="magic1">Magic Weapon +1</option>
            <option value="magic2">Magic Weapon +2</option>
            <option value="magic3">Magic Weapon +3</option>
            ${ENHANCE_TYPES.map(([v,l])=>`<option value="dmg:${v}">${l} damage</option>`).join('')}
          </optgroup>
          <optgroup label="Presets">
            ${BUFF_PRESETS.map((p,k)=>`<option value="${k}">${p.n}${p.conc?' (concentration)':''}</option>`).join('')}
          </optgroup>
          <option value="custom">Custom buff…</option>
        </select>
      </div>
      ${buffs.length?`<div class="buff-row">
        <div class="buff-colhead" aria-hidden="true"><span></span><span>Name</span><span>Dice</span><span>Flat</span><span>Type</span><span></span></div>
        ${buffs.map((b,j)=>buffPill(a,i,b,j)).join('')}
      </div>`:`<p class="atk-empty">No buffs yet — add Hunter's Mark, Hex, Rage, a magic bonus and so on.</p>`}
    </div>
    <div class="atk-sec">
      <div class="atk-sec-h">Notes</div>
      <textarea class="atk-note" data-li="attacks.${i}.note" placeholder="Reach, thrown 20/60, silvered, two-handed, or anything else worth writing down…">${esc(a.note||'')}</textarea>
    </div>
  </div>`;
}
function renderAttacks(){
  $('#attackList').innerHTML = S.attacks.map((a,i)=>attackRowHTML(a,i)).join('');
  // A weapon can carry real setup (buffs, misc bonuses, a note) — an accidental tap on its small
  // ✕ shouldn't erase all of that with no way back, so this is the one list that confirms first.
  wireList('#attackList',{confirmDel:b=>{
    const i=+b.dataset.del.split('.').pop();
    const name=(S.attacks[i]&&S.attacks[i].name.trim())||'this attack';
    return `Delete "${name}"? This can't be undone.`;
  }});
  $$('[data-atkopen]').forEach(el=>el.addEventListener('click',()=>{
    const i=+el.dataset.atkopen;
    ATK_OPEN.has(i)?ATK_OPEN.delete(i):ATK_OPEN.add(i);
    renderAttacks();
  }));
  // Selects & structural changes (add/remove/toggle) re-render fully — cheap for a handful of
  // rows and none of these are continuous-typing fields, so there's no focus to preserve.
  // The combo field is both the weapon picker and the name: typing a name that exactly matches
  // a built-in weapon locks in that weapon's die/stat (same as picking it from the Browse modal);
  // anything else is treated as a custom weapon. Re-render only happens on that transition, not
  // on every keystroke of a custom name, so typing doesn't lose focus.
  $$('[data-nameinput]').forEach(inp=>{
    inp.addEventListener('input',()=>{
      const i=+inp.dataset.nameinput, a=S.attacks[i];
      a.name=inp.value;
      // A card only shows this field while open — either explicitly (ATK_OPEN) or because it's
      // still unnamed. The moment typing gives it a name, that second reason stops applying, so
      // without this, a re-render triggered mid-keystroke (below) would collapse the card out
      // from under the cursor. Mark it explicitly open for as long as you're typing in it.
      ATK_OPEN.add(i);
      const norm=inp.value.trim().toLowerCase();
      const matchId=Object.keys(WEAPONS).find(id=>WEAPONS[id].n.toLowerCase()===norm);
      // Locking in / dropping a built-in weapon changes the die + stat select, which forces a
      // full re-render — that swaps in a fresh <input>, so refocus it (cursor where it was) or
      // every keystroke that crosses this boundary would silently eat the next one.
      const cursor=inp.selectionStart;
      if(matchId && a.weapon!==matchId){
        a.weapon=matchId; a.die=WEAPONS[matchId].d; a.dmgStat='auto';
        renderAttacks(); save(); refocusNameInput(i,cursor); return;
      }
      if(!matchId && a.weapon!=='custom'){
        a.weapon='custom';
        renderAttacks(); save(); refocusNameInput(i,cursor); return;
      }
      save();
    });
  });
  $$('#attackList [data-atkroll]').forEach(btn=>btn.addEventListener('click',()=>openTurnWizard([+btn.dataset.atkroll])));
  $$('[data-wpnbrowse]').forEach(btn=>btn.addEventListener('click',()=>{
    WPN_MODAL_I=+btn.dataset.wpnbrowse;
    openWeaponModal();
  }));
  $$('[data-diein]').forEach(inp=>inp.addEventListener('input',()=>{
    S.attacks[+inp.dataset.diein].die=inp.value; recalc(); save();
  }));
  // Versatile weapons deal more damage two-handed (e.g. a longsword's 1d8 becomes 1d10) — this
  // tag doubles as a one-tap toggle between the weapon's normal die and its versatile die,
  // instead of making the player look up and retype the bigger die by hand.
  $$('[data-verstoggle]').forEach(btn=>btn.addEventListener('click',()=>{
    const i=+btn.dataset.verstoggle, a=S.attacks[i], w=a.weapon && WEAPONS[a.weapon];
    if(!w || !w.ver) return;
    a.die = (a.die===w.ver) ? w.d : w.ver;
    renderAttacks(); save();
  }));
  $$('[data-ssel]').forEach(s=>s.addEventListener('change',()=>{
    S.attacks[+s.dataset.ssel].dmgStat=s.value; recalc(); save();
  }));
  $$('[data-dtsel]').forEach(s=>s.addEventListener('change',()=>{
    S.attacks[+s.dataset.dtsel].dmgType=s.value; recalc(); save();
  }));
  $$('[data-wnum]').forEach(inp=>inp.addEventListener('input',()=>{
    setPath(S,inp.dataset.wnum,num(inp.value)); recalc(); save();
  }));
  $$('[data-rolled]').forEach(inp=>inp.addEventListener('input',()=>{
    S.attacks[+inp.dataset.rolled].rolled=inp.value; recalc(); save();
  }));
  // Each active buff with dice gets its own roll input next to the weapon's, summed straight
  // into Final — same live-recalc-without-re-render treatment as the weapon roll above.
  $$('[data-buffrolled]').forEach(inp=>inp.addEventListener('input',()=>{
    const [i,j]=inp.dataset.buffrolled.split('.').map(Number);
    S.attacks[i].buffs[j].rolled=inp.value; recalc(); save();
  }));
  // Buff pills: name/dice/flat text just recalculate (keeps focus while typing); everything
  // else (toggle, type, add, remove) re-renders since it changes the pill's shape or color.
  $$('[data-buffname]').forEach(inp=>inp.addEventListener('input',()=>{
    const [i,j]=inp.dataset.buffname.split('.').map(Number);
    S.attacks[i].buffs[j].name=inp.value; save();
  }));
  $$('[data-buffdice]').forEach(inp=>{
    inp.addEventListener('input',()=>{
      const [i,j]=inp.dataset.buffdice.split('.').map(Number);
      S.attacks[i].buffs[j].dice=inp.value; recalc(); save();
    });
    // Typing doesn't re-render (keeps focus), but leaving the field does — that's what shows or
    // hides this buff's damage-roll input in the Damage box once dice goes empty <-> non-empty.
    inp.addEventListener('blur',()=>renderAttacks());
  });
  $$('[data-buffflat]').forEach(inp=>inp.addEventListener('input',()=>{
    const [i,j]=inp.dataset.buffflat.split('.').map(Number);
    S.attacks[i].buffs[j].flat=num(inp.value); recalc(); save();
  }));
  $$('[data-bufftype]').forEach(sel=>sel.addEventListener('change',()=>{
    const [i,j]=sel.dataset.bufftype.split('.').map(Number);
    S.attacks[i].buffs[j].type=sel.value; renderAttacks(); save();
  }));
  $$('[data-buffon]').forEach(cb=>cb.addEventListener('change',()=>{
    const [i,j]=cb.dataset.buffon.split('.').map(Number);
    S.attacks[i].buffs[j].on=cb.checked; renderAttacks(); save();
  }));
  $$('[data-buffdel]').forEach(b=>b.addEventListener('click',()=>{
    const [i,j]=b.dataset.buffdel.split('.').map(Number);
    S.attacks[i].buffs.splice(j,1); renderAttacks(); save();
  }));
  // One dropdown covers quick-add magic/elemental presets ("Quick add" group — pushes a
  // ready-to-use buff straight in, no hand-typing name/dice/type), the named BUFF_PRESETS
  // ("Presets" group), and a blank custom buff (last option) — one control, not a second row of
  // buttons, since everything it adds is still fully editable/removable in the buff row below.
  $$('[data-bpreset]').forEach(s=>s.addEventListener('change',()=>{
    if(s.value==='') return;
    const i=+s.dataset.bpreset;
    const magic=/^magic(\d)$/.exec(s.value), dmg=/^dmg:(.+)$/.exec(s.value);
    const buff = magic ? {name:`Magic Weapon +${magic[1]}`,dice:'',flat:+magic[1],type:'',on:true,rolled:''}
      : dmg ? {name:DMG_TYPES.find(([v])=>v===dmg[1])[1],dice:'1d6',flat:0,type:dmg[1],on:true,rolled:''}
      : s.value==='custom' ? {name:'',dice:'',flat:0,type:'',on:true,rolled:''}
      // BUFF_PRESETS entries key their label as `n` (list-item shape, matched against elsewhere by
      // name), but a buff instance on an attack displays/edits it as `name` (buffPill) — map it
      // over here or a Presets pick renders with a blank name field despite the bonus applying fine.
      : {...BUFF_PRESETS[+s.value],name:BUFF_PRESETS[+s.value].n,on:true,rolled:''};
    (S.attacks[i].buffs=S.attacks[i].buffs||[]).push(buff);
    renderAttacks(); save();
  }));
}
// Weapon-picker modal — same open/close/search wiring shape as wireItemIndexModal (Gear Index),
// just keyed by WPN_MODAL_I instead of always appending to a fixed list. Wired once at boot.
function openWeaponModal(){
  const modal=$('#weaponModal'), input=$('#weaponModalSearch'); if(!modal) return;
  input.value='';
  renderWeaponModalList();
  modal.classList.add('open');
  setTimeout(()=>input.focus(),50);
}
function wireWeaponModal(){
  const modal=$('#weaponModal'), input=$('#weaponModalSearch'), list=$('#weaponModalList');
  if(!modal) return;
  document.body.appendChild(modal); // survives the tab-fade transform, same reason as the eq drawer
  const close=()=>{ modal.classList.remove('open'); WPN_MODAL_I=null; };
  $('#weaponModalClose').addEventListener('click',close);
  modal.addEventListener('click',e=>{ if(e.target===modal) close(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&modal.classList.contains('open')) close(); });
  input.addEventListener('input',renderWeaponModalList);
  list.addEventListener('click',e=>{
    const item=e.target.closest('[data-wpick]'); if(!item||WPN_MODAL_I==null) return;
    const w=WEAPONS[item.dataset.wpick]; if(!w) return;
    const a=S.attacks[WPN_MODAL_I]; if(!a) return;
    a.name=w.n; a.weapon=item.dataset.wpick; a.die=w.d; a.dmgStat='auto';
    close();
    renderAttacks(); save();
  });
}
// Icons for the six gear categories (plus treasure) — same stroke-line language as the
// Equipped & Defense slot icons above.
const EQ_ICONS={
  C:'<path d="M10 3h4"/><path d="M11 3v5.2l-4.3 8A3 3 0 0 0 9.4 21h5.2a3 3 0 0 0 2.7-4.8L13 8.2V3"/><path d="M9 14h6"/>',
  A:'<path d="M4 20L20 4"/><path d="M13 4h7v7"/>',
  M:'<path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7z"/>',
  S:'<path d="M5 6a2 2 0 1 1 4 0v12a2 2 0 1 1-4 0z"/><path d="M9 6h8a2 2 0 0 1 2 2"/><path d="M9 18h8a2 2 0 0 0 2-2"/>',
  T:'<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2z"/>',
  G:'<path d="M7 9V7a5 5 0 0 1 10 0v2"/><rect x="5" y="9" width="14" height="12" rx="3"/><path d="M9 13h6"/>',
  TR:'<path d="M6 9l6-6 6 6-6 12z"/><path d="M6 9h12"/><path d="M9 9l3 12 3-12"/>'
};
function eqIcon(ty){ return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${EQ_ICONS[ty]||''}</svg>`; }
// One color per gear category — a quick-scan cue on each pack card (a left-edge fade, plus the
// category label itself) so the eye can sort potions from scrolls from gear without reading text.
const ITEM_TYPE_COLOR={C:'#7dc26a',A:'#c98a4b',M:'#a58ce0',S:'#5aa9e0',T:'#e0705a',G:'#8a94a3'};

// Card list + a spacious add/edit drawer: the pack itself only ever shows name, qty, category
// and flags at a glance — every other field (description, weight, combat/attune) lives in the
// drawer so entering a lot of gear doesn't mean fighting six cramped inline controls per row.
function renderEquipment(){
  renderBag();
  const list=$('#equipList'); if(!list) return;
  S.equipment=S.equipment||[];
  // backfill rows saved before items had types
  S.equipment.forEach(e=>{ if(e.type==null)e.type=(ITEM_TYPES[S.eqTab]?S.eqTab:'G'); if(e.desc==null)e.desc=''; if(e.combat==null)e.combat=false; if(e.att==null)e.att=false; });
  const order=Object.keys(ITEM_TYPES);
  const present=S.equipment.filter(e=>(e.name||'').trim()||String(e.qty||'').trim());

  if(!S.eqTab) S.eqTab='ALL';
  const counts=Object.fromEntries(order.map(ty=>[ty,present.filter(e=>e.type===ty).length]));
  const chips=[['ALL','All',present.length,null],...order.map(ty=>[ty,ITEM_TYPES[ty][1],counts[ty],ty]),['TR','Treasure',null,'TR']];
  $('#eqTabs').innerHTML=chips.map(([id,label,n,ic])=>
    `<button class="eq-chip ${S.eqTab===id?'on':''}" data-eqtab="${id}">${ic?eqIcon(ic):''}${label}${n?` <b>${n}</b>`:''}</button>`).join('');
  $$('[data-eqtab]').forEach(b=>b.addEventListener('click',()=>{
    S.eqTab=b.dataset.eqtab;
    renderEquipment(); save();
  }));

  const treasure=S.eqTab==='TR';
  $('#eqTreasure').style.display=treasure?'':'none';
  $('#eqNewItemBtn').closest('.fx-addrow').style.display=treasure?'none':'';
  list.style.display=treasure?'none':'';
  $('#eqSelectBtn').style.display=treasure?'none':'';
  if(treasure){
    if(EQ_SELECT_MODE){ EQ_SELECT_MODE=false; EQ_SELECTED.clear(); }
    $('#eqBulkBar').style.display='none';
    const ta=$('#eqTreasure textarea'); if(ta) autoGrow(ta); return;
  }

  const base=(S.eqTab==='ALL'?present:present.filter(e=>e.type===S.eqTab));
  const q=EQ_SEARCH_Q.trim().toLowerCase();
  const filtered=q?base.filter(e=>(e.name||'').toLowerCase().includes(q)||(e.desc||'').toLowerCase().includes(q)):base;
  const rows=filtered.map(e=>({e,i:S.equipment.indexOf(e)}));
  // Prune selections that scrolled out of existence (item deleted elsewhere)
  if(EQ_SELECTED.size) [...EQ_SELECTED].forEach(i=>{ if(i>=S.equipment.length) EQ_SELECTED.delete(i); });
  $('#eqSelectBtn').textContent = EQ_SELECT_MODE ? '✕ Cancel select' : '☑ Select';
  $('#eqSelectBtn').classList.toggle('on', EQ_SELECT_MODE);
  $('#eqBulkBar').style.display = EQ_SELECT_MODE ? 'flex' : 'none';
  $('#eqBulkCount').textContent = `${EQ_SELECTED.size} selected`;
  $('#eqBulkDeleteBtn').disabled = EQ_SELECTED.size===0;
  list.innerHTML = rows.length ? rows.map(({e,i})=>{
    const cat=ITEM_TYPES[e.type]||ITEM_TYPES.G;
    let flags='';
    if(e.combat) flags+='<span class="eq-flag combat">⚔ Combat</span>';
    if(e.att) flags+='<span class="eq-flag attune">✦ Attuned</span>';
    if(String(e.price||'').trim()) flags+=`<span class="eq-flag price">${esc(e.price)}</span>`;
    const picked=EQ_SELECTED.has(i);
    const catColor=ITEM_TYPE_COLOR[e.type]||ITEM_TYPE_COLOR.G;
    return `<div class="eq-card ${EQ_SELECT_MODE?'selectable':''} ${picked?'selected':''}" data-eqopen="${i}" style="--cat:${catColor}">
      ${EQ_SELECT_MODE ? `<label class="eq-select-check"><input type="checkbox" ${picked?'checked':''} tabindex="-1"></label>` : `
      <div class="eq-qtystep">
        <button type="button" data-eqstep="-1" data-i="${i}">−</button>
        <div class="eq-medal">${String(e.qty||'').trim()!==''?esc(e.qty):'—'}</div>
        <button type="button" data-eqstep="1" data-i="${i}">+</button>
      </div>`}
      <div class="eq-card-body">
        <div class="eq-card-name">${esc(e.name)||'<span style="color:var(--faint)">Unnamed item</span>'}</div>
        <div class="eq-card-meta"><span class="eq-card-cat">${eqIcon(e.type)}${cat[1]}</span>${flags}</div>
        ${e.desc?`<div class="eq-card-desc">${esc(e.desc)}</div>`:''}
      </div>
      ${EQ_SELECT_MODE?'':'<span class="eq-chev">›</span>'}
    </div>`;
  }).join('') : `<p class="prep-note" style="margin:0">${q?`No items in your pack match “${esc(EQ_SEARCH_Q.trim())}”.`:(S.eqTab==='ALL'?'Empty pack — search the gear index above or “+ New Item” for a custom one.':`No ${ITEM_TYPES[S.eqTab][1].toLowerCase()} yet — “+ New Item” creates one right in this category.`)}</p>`;

  $$('[data-eqopen]').forEach(card=>card.addEventListener('click',e=>{
    if(e.target.closest('[data-eqstep]')) return;
    const i=+card.dataset.eqopen;
    if(EQ_SELECT_MODE){
      if(EQ_SELECTED.has(i)) EQ_SELECTED.delete(i); else EQ_SELECTED.add(i);
      renderEquipment();
      return;
    }
    openEqDrawer(i);
  }));
  $$('[data-eqstep]').forEach(b=>b.addEventListener('click',e=>{
    e.stopPropagation();
    const it=S.equipment[+b.dataset.i], delta=+b.dataset.eqstep;
    if(String(it.qty||'').trim()===''){ if(delta>0) it.qty='1'; }
    else it.qty=String(Math.max(0,num(it.qty)+delta));
    renderEquipment(); save();
  }));
  if($('#ckCards')) renderCockpitCards(); // combat item cards mirror qty/flag changes
}

// ---------- Item drawer (add / edit one item, or paste a whole list) ----------
let EQ_DRAWER_MODE='single';
let EQ_EDIT_IDX=null; // null while adding a new item
let EQ_SEARCH_Q=''; // live filter over the pack list — separate from the gear-index dropdown
let EQ_SELECT_MODE=false; // multi-select for bulk delete
let EQ_SELECTED=new Set(); // indices into S.equipment
function eqCatPickerHTML(selected){
  return Object.keys(ITEM_TYPES).map(ty=>
    `<button type="button" class="eq-catopt ${ty===selected?'on':''}" data-eqcat="${ty}">${eqIcon(ty)}${ITEM_TYPES[ty][1]}</button>`
  ).join('');
}
function eqSwitchSet(el,on){ el.classList.toggle('on',!!on); el.dataset.on=on?'1':''; }
function eqSwitchOn(el){ return !!el.dataset.on; }
function openEqDrawer(idx){
  EQ_EDIT_IDX = idx==null ? null : idx;
  const it = EQ_EDIT_IDX==null ? null : S.equipment[EQ_EDIT_IDX];
  $('#eqDrawerTitle').textContent = it ? 'Edit Item' : 'New Item';
  $('#eqName').value = it ? it.name : '';
  $('#eqQty').value = it ? it.qty : '1';
  $('#eqWeight').value = it && it.wt ? it.wt : '';
  $('#eqPrice').value = it && it.price ? it.price : '';
  $('#eqDesc').value = it ? it.desc : '';
  const cat = it ? it.type : (ITEM_TYPES[S.eqTab] ? S.eqTab : 'G');
  $('#eqCatPicker').innerHTML = eqCatPickerHTML(cat);
  $$('[data-eqcat]').forEach(b=>b.addEventListener('click',()=>{
    $$('[data-eqcat]').forEach(o=>o.classList.remove('on'));
    b.classList.add('on');
    $('#eqAttuneRow').style.display = b.dataset.eqcat==='M' ? 'flex' : 'none';
  }));
  $('#eqAttuneRow').style.display = cat==='M' ? 'flex' : 'none';
  eqSwitchSet($('#eqCombatSwitch'), it ? it.combat : false);
  eqSwitchSet($('#eqAttuneSwitch'), it ? it.att : false);
  eqSwitchDrawerTab('single');
  $('#eqBackdrop').classList.add('open');
  $('#eqDrawer').classList.add('open');
  setTimeout(()=>$('#eqName').focus(),200);
}
function closeEqDrawer(){
  $('#eqBackdrop').classList.remove('open');
  $('#eqDrawer').classList.remove('open');
}
function eqSwitchDrawerTab(mode){
  EQ_DRAWER_MODE=mode;
  $$('.eq-dtab').forEach(t=>t.classList.toggle('on',t.dataset.eqdtab===mode));
  $('#eqSinglePane').style.display = mode==='single' ? 'flex' : 'none';
  $('#eqBulkPane').style.display = mode==='bulk' ? 'flex' : 'none';
  $('#eqDelBtn').style.display = (mode==='single' && EQ_EDIT_IDX!=null) ? '' : 'none';
  $('#eqSaveBtn').textContent = mode==='bulk' ? 'Add all to pack' : (EQ_EDIT_IDX!=null ? 'Save changes' : 'Add to pack');
}
// undoFn, when given, shows an "Undo" button that reverts the change (used for
// multi-item actions — packs, kits, bulk paste, bulk delete — where manually
// reversing a mistake item-by-item would be tedious).
function eqToast(msg,undoFn){
  const t=$('#eqToast'); if(!t) return;
  $('#eqToastMsg').textContent=msg;
  const undoBtn=$('#eqToastUndo');
  undoBtn.style.display = undoFn ? '' : 'none';
  undoBtn.onclick = undoFn ? ()=>{ undoFn(); t.classList.remove('show'); } : null;
  t.classList.add('show');
  clearTimeout(eqToast._h); eqToast._h=setTimeout(()=>t.classList.remove('show'),undoFn?4500:1800);
}
// "3 Torches", "Rope, 50 ft x2" — a leading or trailing number becomes qty, everything else is
// the name verbatim (so it still works for names that are just numbers-ish).
function parseBulkEqLine(line){
  line=line.trim();
  let m=line.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
  if(m) return {qty:m[1],name:m[2].trim()};
  m=line.match(/^(.+?)\s*[x×]\s*(\d+)$/i);
  if(m) return {qty:m[2],name:m[1].trim()};
  return {qty:'',name:line};
}
function eqSnapshot(){ return S.equipment.map(e=>({...e})); }
function eqRestore(snap){ S.equipment=snap; renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); save(); }
function wireEquipmentDrawer(){
  // Moved to <body> so the tab-switch fade animation (which briefly gives .tab-page a
  // CSS transform, i.e. a containing block) can never hijack this fixed-position drawer's
  // placement, and so it isn't yanked away if the player switches tabs while it's open.
  document.body.appendChild($('#eqBackdrop'));
  document.body.appendChild($('#eqDrawer'));
  // eqToast lives in this same template but is now also triggered from the Build tab (the
  // Background "Grant Starting Gear & Gold" button) — without this it sits inside Inventory's
  // display:none .tab-page and never becomes visible when fired from anywhere else.
  document.body.appendChild($('#eqToast'));
  $('#eqNewItemBtn').addEventListener('click',()=>openEqDrawer(null));
  $('#eqDrawerClose').addEventListener('click',closeEqDrawer);
  $('#eqBackdrop').addEventListener('click',closeEqDrawer);
  $$('.eq-dtab').forEach(t=>t.addEventListener('click',()=>eqSwitchDrawerTab(t.dataset.eqdtab)));
  $('#eqQtyUp').addEventListener('click',()=>{ $('#eqQty').value=num($('#eqQty').value)+1; });
  $('#eqQtyDown').addEventListener('click',()=>{ $('#eqQty').value=Math.max(0,num($('#eqQty').value)-1); });
  $('#eqCombatSwitch').addEventListener('click',()=>eqSwitchSet($('#eqCombatSwitch'),!eqSwitchOn($('#eqCombatSwitch'))));
  $('#eqAttuneSwitch').addEventListener('click',()=>eqSwitchSet($('#eqAttuneSwitch'),!eqSwitchOn($('#eqAttuneSwitch'))));
  $('#eqDelBtn').addEventListener('click',()=>{
    if(EQ_EDIT_IDX==null) return;
    const snap=eqSnapshot();
    S.equipment.splice(EQ_EDIT_IDX,1);
    eqToast('Removed',()=>eqRestore(snap));
    closeEqDrawer(); renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); save();
  });
  $('#eqSaveBtn').addEventListener('click',()=>{
    const catBtn=$('.eq-catopt.on'); const cat=catBtn?catBtn.dataset.eqcat:'G';
    if(EQ_DRAWER_MODE==='bulk'){
      const lines=$('#eqBulkText').value.split('\n').map(l=>l.trim()).filter(Boolean);
      if(!lines.length) return;
      const snap=eqSnapshot();
      lines.forEach(line=>{
        const {qty,name}=parseBulkEqLine(line);
        S.equipment.push({qty,name,type:cat,desc:'',combat:false,att:false});
      });
      $('#eqBulkText').value='';
      eqToast(`Added ${lines.length} item${lines.length>1?'s':''}`,()=>eqRestore(snap));
      if(S.eqTab!=='ALL'&&S.eqTab!==cat) S.eqTab=cat;
      closeEqDrawer(); renderEquipment(); save();
      return;
    }
    const name=$('#eqName').value.trim();
    if(!name){ $('#eqName').focus(); return; }
    const data={
      name, qty:$('#eqQty').value.trim(), type:cat,
      wt: parseFloat($('#eqWeight').value) || undefined,
      price: $('#eqPrice').value.trim() || undefined,
      desc:$('#eqDesc').value,
      combat:eqSwitchOn($('#eqCombatSwitch')),
      att: cat==='M' ? eqSwitchOn($('#eqAttuneSwitch')) : false,
    };
    let target;
    if(EQ_EDIT_IDX!=null){ target=Object.assign(S.equipment[EQ_EDIT_IDX],data); eqToast('Saved'); }
    else { S.equipment.push(data); target=S.equipment[S.equipment.length-1]; eqToast(`Added ${name}`); }
    if(target.combat&&!target.actionType) target.actionType='item'; // lands in combat as an Item card
    if(S.eqTab!=='ALL'&&S.eqTab!==cat) S.eqTab=cat;
    closeEqDrawer(); renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); save();
  });
}
// Gear index browser — a real modal (like Settings) instead of a focus/blur dropdown, which
// was flaky to open reliably and closed itself before a second pick. Opens on a plain click,
// stays open across multiple adds, and only closes when you say so.
function wireItemIndexModal(){
  const btn=$('#eqIndexBtn'), modal=$('#itemIndexModal'), input=$('#itemIndexSearch'), list=$('#itemIndexList');
  if(!btn||!modal) return;
  document.body.appendChild(modal); // survives the tab-fade transform, same reason as the eq drawer
  const allItems=Object.values(ITEM_DB);
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const items=allItems.filter(it=>!q||it.n.toLowerCase().includes(q)||(it.d||'').toLowerCase().includes(q));
    if(!items.length){ list.innerHTML='<div class="empty">No matches — close this and use "+ New Item" for a custom entry</div>'; return; }
    let html='';
    Object.keys(ITEM_TYPES).forEach(ty=>{
      const g=items.filter(it=>it.t===ty);
      if(!g.length) return;
      html+=`<div class="grp">${ITEM_TYPES[ty][1]}</div>`+
        g.map(it=>`<div class="item" data-itempick="${esc(it.n)}">${it.cb?'⚔ ':''}${esc(it.n)}${KITS[it.n]?' 🛠':''}<small>${esc(it.d)}</small></div>`).join('');
    });
    list.innerHTML=html;
  }
  const open=()=>{ input.value=''; renderResults(); modal.classList.add('open'); setTimeout(()=>input.focus(),50); };
  const close=()=>modal.classList.remove('open');
  btn.addEventListener('click',open);
  $('#itemIndexClose').addEventListener('click',close);
  modal.addEventListener('click',e=>{ if(e.target===modal) close(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&modal.classList.contains('open')) close(); });
  input.addEventListener('input',renderResults);
  list.addEventListener('click',e=>{
    const el=e.target.closest('[data-itempick]'); if(!el) return;
    const it=ITEM_DB[el.dataset.itempick.toLowerCase()]; if(!it) return;
    S.equipment.push({qty:String(it.q),name:it.n,type:it.t,desc:it.d,combat:it.cb,att:false});
    const kit=KITS[it.n];
    if(kit){
      const snap=eqSnapshot();
      kit.forEach(([name,qty])=>addPackItem(name,qty));
      S.eqTab='ALL';
      eqToast(`Added ${it.n} + ${kit.length} craftable items`,()=>eqRestore(snap));
      renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); save();
    } else {
      if(S.eqTab!=='ALL'&&S.eqTab!==it.t) S.eqTab=it.t; // jump to where it landed
      eqToast(`Added ${it.n}`);
      renderEquipment(); renderCombatFeatures(); save();
    }
    el.classList.add('added'); // brief feedback without closing — you can keep tapping more items
    setTimeout(()=>el.classList.remove('added'),400);
  });
  // Equipped & Defense folds too — on a tablet you set it once and want it out of the way
  const eqPanel=$('#invEqPanel'), eqHead=$('#invEqHead');
  if(eqPanel&&eqHead){
    eqPanel.classList.toggle('closed',S.invEqOpen===false);
    eqHead.addEventListener('click',()=>{
      S.invEqOpen=S.invEqOpen===false;
      eqPanel.classList.toggle('closed',S.invEqOpen===false);
      save();
    });
  }
}
// Separate from the gear-index search above: this one only ever filters the cards already
// in the pack, with no dropdown and nothing to add — the two were merged into one input
// before and it made "search index" results look like they were fighting the live pack filter.
function wirePackSearch(){
  const input=$('#packSearch'); if(!input) return;
  input.addEventListener('input',()=>{ EQ_SEARCH_Q=input.value; renderEquipment(); });
}
// Starting-equipment packs (Explorer's Pack, Burglar's Pack, ...) — one tap drops every
// item they contain into the pack at once, merging into a matching stack if you already have some.
function addPackItem(name,qty){
  const src=ITEM_DB[name.toLowerCase()]; if(!src) return;
  const existing=S.equipment.find(e=>(e.name||'').toLowerCase()===name.toLowerCase()&&e.type===src.t);
  if(existing && String(existing.qty||'').trim()!=='') existing.qty=String(num(existing.qty)+qty);
  else S.equipment.push({qty:String(qty),name:src.n,type:src.t,desc:src.d,combat:!!src.cb,att:false});
}
function addPack(pack){
  const snap=eqSnapshot();
  pack.items.forEach(([name,qty])=>addPackItem(name,qty));
  S.eqTab='ALL';
  eqToast(`Added ${pack.n} — ${pack.items.length} items`,()=>eqRestore(snap));
  renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); save();
}
// Background gear/gold/tools are a deliberate one-click action, never applied automatically when
// picking a background — browsing Acolyte -> Criminal -> Soldier while comparing options must
// never silently mutate money or inventory the way S.autoGrant's pristine-diff safely does for
// features. Clicking this twice is expected to double the grant, exactly like double-clicking the
// "Starting Pack" button would — no "already granted" tracking is invented beyond what
// addPackItem() already does (merging matching item stacks by name).
function wireBackgroundGrantBtn(){
  $('#bgGrantBtn')?.addEventListener('click',()=>{
    const bg=BACKGROUNDS[S.backgroundId]; if(!bg) return;
    const snap={equipment:eqSnapshot(),money:{...S.money},otherProfs:S.otherProfs.slice()};
    (bg.equipment.items||[]).forEach(([name,qty])=>addPackItem(name,qty));
    (bg.equipment.packs||[]).forEach(packName=>{
      const pack=PACKS.find(p=>p.n===packName);
      if(pack) pack.items.forEach(([name,qty])=>addPackItem(name,qty));
    });
    S.money.gp=num(S.money.gp)+num(bg.gold);
    if(bg.silver) S.money.sp=num(S.money.sp)+num(bg.silver);
    (bg.tools||[]).forEach(t=>{ if(!S.otherProfs.some(p=>p.toLowerCase()===t.toLowerCase())) S.otherProfs.push(t); });
    S.eqTab='ALL';
    const coinTxt=[bg.gold?bg.gold+' gp':'',bg.silver?bg.silver+' sp':''].filter(Boolean).join(', ')||'no coin';
    eqToast(`Added ${bg.name}'s starting gear, ${coinTxt}`+(bg.tools.length?', tools':''),()=>{
      S.equipment=snap.equipment; S.money=snap.money; S.otherProfs=snap.otherProfs;
      renderEquipment(); renderProficiencies(); renderOverviewWealth(); save();
    });
    renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); renderProficiencies(); save();
  });
}
// Same real-modal treatment as the Gear Index: opens reliably on one click, stays open so you
// can drop in more than one pack (or a pack plus a couple of extra kits) before closing it.
function wirePackModal(){
  const btn=$('#eqPackBtn'), modal=$('#packModal'), input=$('#packModalSearch'), list=$('#packModalList');
  if(!btn||!modal) return;
  document.body.appendChild(modal); // survives the tab-fade transform, same reason as the eq drawer
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const packs=PACKS.filter((p,i)=>!q||p.n.toLowerCase().includes(q)||p.items.some(x=>x[0].toLowerCase().includes(q)));
    if(!packs.length){ list.innerHTML='<div class="empty">No matches</div>'; return; }
    list.innerHTML=packs.map(p=>{
      const i=PACKS.indexOf(p);
      return `<div class="item" data-packpick="${i}">${esc(p.n)}<small>${esc(p.price)} — ${p.items.length} items: ${p.items.map(x=>esc(x[0])).join(', ')}</small></div>`;
    }).join('');
  }
  const open=()=>{ input.value=''; renderResults(); modal.classList.add('open'); setTimeout(()=>input.focus(),50); };
  const close=()=>modal.classList.remove('open');
  btn.addEventListener('click',open);
  $('#packModalClose').addEventListener('click',close);
  modal.addEventListener('click',e=>{ if(e.target===modal) close(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&modal.classList.contains('open')) close(); });
  input.addEventListener('input',renderResults);
  list.addEventListener('click',e=>{
    const el=e.target.closest('[data-packpick]'); if(!el) return;
    addPack(PACKS[+el.dataset.packpick]);
    el.classList.add('added');
    setTimeout(()=>el.classList.remove('added'),400);
  });
}
// Multi-select for bulk delete — "Select" toggles a checkbox mode on the pack list
// (renderEquipment renders the checkboxes and toolbar count), this just wires the
// toolbar buttons. Bulk delete reuses the Undo toast so a mis-tap is recoverable.
function wireEqSelect(){
  $('#eqSelectBtn').addEventListener('click',()=>{
    EQ_SELECT_MODE=!EQ_SELECT_MODE;
    if(!EQ_SELECT_MODE) EQ_SELECTED.clear();
    renderEquipment();
  });
  $('#eqBulkCancelBtn').addEventListener('click',()=>{
    EQ_SELECT_MODE=false; EQ_SELECTED.clear();
    renderEquipment();
  });
  $('#eqBulkDeleteBtn').addEventListener('click',()=>{
    if(!EQ_SELECTED.size) return;
    const n=EQ_SELECTED.size;
    const snap=eqSnapshot();
    S.equipment=S.equipment.filter((e,i)=>!EQ_SELECTED.has(i));
    EQ_SELECTED.clear();
    EQ_SELECT_MODE=false;
    eqToast(`Removed ${n} item${n>1?'s':''}`,()=>eqRestore(snap));
    renderEquipment(); renderCombatFeatures(); renderOverviewWealth(); save();
  });
}
const FX_STATS={ac:'AC',speed:'Speed',init:'Initiative',passive:'Passive Perception',hpmax:'Max HP',vision:'Darkvision Range',
  'ab-str':'Strength score','ab-dex':'Dexterity score','ab-con':'Constitution score','ab-int':'Intelligence score','ab-wis':'Wisdom score','ab-cha':'Charisma score'};
const SKILL_NAMES=Object.fromEntries(SKILLS.map(s=>[s[0],s[1]]));
let FX_DRAFT={}; // in-progress "add effect" form per feature (not saved)

function fxChipLabel(x){
  if(x.t==='stat')  return `${FX_STATS[x.stat]} ${fxValLabel(x)}`;
  if(x.t==='skill') return `${xSkills(x).map(s=>SKILL_NAMES[s]).join(', ')}: ${x.grant==='exp'?'Expertise':'Proficiency'}`;
  if(x.t==='save')  return `${AB_NAMES[x.ab]} save proficiency`;
  if(x.t==='savenote') return `★ ${AB_NAMES[x.ab]} save: ${x.kind==='dis'?'disadvantage':'advantage'}${x.cond?' ('+x.cond+')':''}`;
  if(x.t==='statformula') return `${x.label||'Custom Stat'}: ${fmtAmount(x.n)}`;
  if(x.t==='note'){
    const kind=x.kind==='prof'?'dprof':x.kind;
    const what=kind==='adv'?'advantage':kind==='dis'?'disadvantage':kind==='dprof'?'proficiency boost':kind==='flat'?fmtAmount(x.n):'note';
    return `★ ${xSkills(x).map(s=>SKILL_NAMES[s]).join(', ')}: ${what}${x.cond?' ('+x.cond+')':''}`;
  }
  if(x.t==='statnote'){
    const amt=String(x.n??'').trim();
    return `★ ${FX_STATS[x.stat]}${amt?' '+fmtAmount(x.n):''}${x.cond?' ('+x.cond+')':''}`;
  }
  return '?';
}
function skillPickHTML(i,checked){
  return `<div class="fx-skillpick" data-fxskills="${i}">${SKILLS.map(([v,l,ab])=>
    `<span class="skpick ${checked.includes(v)?'on':''}" data-skillval="${v}" style="--ab-color:${AB_COLOR[ab]}">${l}<i>${ab}</i></span>`).join('')}</div>`;
}
// Maps a FEATURE_LIB group name ("Barbarian", "Ranger — Gloom Stalker") back to a CLASSES key,
// so a class feature can wear its owning class's own icon/color (the same ones the Build screen
// uses) instead of one flat "class feature" color for all twelve classes.
function classIdFromGroupName(g){
  const base=(g||'').split(' — ')[0];
  const found=Object.entries(CLASSES).find(([,c])=>c.name===base);
  return found?found[0]:'';
}
// Colors each feature card by where it came from — class, race, feat, or hand-written — so a
// page of features reads as more than one uniform stack. A quiet fine-print byline names the
// source (the class or race it belongs to); hand-written features get no byline at all, since
// there's nothing meaningful to label them with. Falls back to "custom" for features saved
// before this field existed, so old characters don't break.
function featureSourceMeta(f){
  const s=f.source||{kind:'custom'};
  if(s.kind==='class'){
    const c=CLASSES[s.classId];
    return {byline:s.className||(c&&c.name)||'',color:CLASS_COLOR[s.classId]||'#c9a227'};
  }
  // Subclass features wear their class's color too — they're the same pillar of the character —
  // but the byline carries the full "Cleric — Life Domain" so the two read apart at a glance.
  if(s.kind==='subclass'){
    const c=CLASSES[s.classId];
    return {byline:s.className||((c?c.name+' — ':'')+(s.subclassName||'')),color:CLASS_COLOR[s.classId]||'#c9a227'};
  }
  if(s.kind==='race') return {byline:s.raceName||'',color:'#7dc26a'};
  if(s.kind==='background') return {byline:s.backgroundName||'',color:'#c9a227'};
  if(s.kind==='feat') return {byline:'Feat',color:'#a58ce0'};
  return {byline:'',color:'#5aa9e0'};
}
// Six buckets a feature can be grouped under in "By Source" view, in priority order — the same
// order used to break ties when two features share a level in "By Level" view. Subclass is its
// own bucket (not folded into Class) so "Oath of Devotion" reads apart from the base class list.
const FEAT_GROUP_DEFS=[
  {key:'class',icon:'⚔',label:()=>'Class Features'},
  {key:'subclass',icon:'✦',label:items=>((items[0].source||{}).subclassName)||'Subclass Features'},
  {key:'race',icon:'🌿',label:()=>'Racial Traits'},
  {key:'background',icon:'🎖',label:()=>'Background'},
  {key:'feat',icon:'★',label:()=>'Feats'},
  {key:'custom',icon:'✎',label:()=>'Custom'},
];
const FEAT_ORDER_MAP={class:0,subclass:1,race:2,background:3,feat:4};
function featureGroupKind(f){
  const k=(f.source||{}).kind;
  return FEAT_GROUP_DEFS.some(g=>g.key===k) ? k : 'custom';
}
function featureSortOrder(f){ return FEAT_ORDER_MAP[featureGroupKind(f)] ?? 5; }
// Lets a hand-typed feature be filed under the same bucket/byline a library-granted one would get
// (Class/Subclass/Race/Background), instead of every manual entry defaulting to "Custom" forever.
// `field` is which S.features[i].source property the byline text is stored under — matches what
// featureSourceMeta()/FEAT_GROUP_DEFS' subclass label already read, so typing a name here is
// enough to move the card into the right "By Source" section with the right heading.
const SRC_KIND_META={
  class:{label:'Class',field:'className',ph:'e.g. Fighter'},
  subclass:{label:'Subclass',field:'subclassName',ph:'e.g. Battle Master'},
  race:{label:'Race',field:'raceName',ph:'e.g. Dwarf'},
  background:{label:'Background',field:'backgroundName',ph:'e.g. Acolyte'},
  feat:{label:'Feat',field:null,ph:''},
  custom:{label:'Custom',field:null,ph:''},
};
function srcKindMeta(kind){ return SRC_KIND_META[kind]||SRC_KIND_META.custom; }
// Which "By Source" sections are collapsed — session-only, like the cockpit's open/pinned sets,
// so it doesn't need a migration and resets to "everything open" on a fresh load.
const FEAT_SECTION_COLLAPSED=new Set();
// The on/off switch a switchable feature wears wherever it is shown (Features tab, Combat card).
// A second switch appears when the feature has a drawback: it turns just the side effect off
// while the benefit stays (a Mutant's Strange Metabolism, or a DM ruling).
function featSwitchHTML(f,i){
  if(!f.toggle) return '';
  const on=!!f.on, side=featHasSide(f), sideOn=!f.sideOff;
  return `<div class="feat-switch-row">
    <button type="button" class="feat-switch${on?' on':''}" role="switch" aria-checked="${on}" data-feattoggle="${i}" title="${on?'Switched on — its effects are counted. Tap to switch off.':'Switched off — its effects are not counted. Tap to switch on.'}"><span class="fs-track"><span class="fs-knob"></span></span><span class="fs-lbl">${on?'Active':'Inactive'}</span></button>
    ${side?`<button type="button" class="feat-switch side${sideOn?' on':''}" role="switch" aria-checked="${sideOn}" data-featside="${i}" title="${sideOn?'The side effect applies while this is active. Tap to ignore it.':'The side effect is being ignored. Tap to apply it again.'}"><span class="fs-track"><span class="fs-knob"></span></span><span class="fs-lbl">${sideOn?'Side effect':'Side effect ignored'}</span></button>`:''}
  </div>`;
}
// Effect chips of a switchable feature show what state they're in: dimmed while the feature is
// off, struck through when it's a side effect being ignored.
function fxChipCls(f,x){
  if(!f.toggle) return '';
  return (x.side?' side':'')+(!f.on?' off':(x.side&&f.sideOff?' ignored':''));
}
// Features that end with a rest (a mutagen wears off, a transformation ends) switch themselves off.
function restEndsToggles(){
  (S.features||[]).forEach(f=>{ if(f.toggle&&f.toggleEnds){ f.on=false; f.sideOff=false; f.brewed=false; } });
}
function toggleRefresh(){
  renderFeatures(); renderSkills(); renderSaves(); renderCombatFeatures(); recalc();
  if($('#page-overview')&&$('#page-overview').classList.contains('active')) renderOverview();
  save();
}
function wireFeatureSwitches(){
  // Capture phase: a switch sits inside tappable cards (a Combat card opens on tap), so the tap
  // is handled here and goes no further.
  document.addEventListener('click',e=>{
    const mu=e.target.closest('[data-mut],[data-mutlearn],[data-mutbook]');
    if(mu){ e.stopPropagation(); e.preventDefault(); mutagenAction(mu); return; }
    const tg=e.target.closest('[data-feattoggle]'), sd=e.target.closest('[data-featside]'), fl=e.target.closest('[data-togflag]');
    if(!tg&&!sd&&!fl) return;
    e.stopPropagation(); e.preventDefault();
    const f=S.features[+(tg||sd||fl).dataset[tg?'feattoggle':sd?'featside':'togflag']]; if(!f) return;
    // Switching a mutagen on straight from its card means it was crafted and drunk: count the vial.
    if(tg){ f.on=!f.on; if(f.on&&isMutagen(f)) f.brewed=true; }
    else if(sd) f.sideOff=!f.sideOff;
    else{ f.toggle=!f.toggle; if(f.toggle&&f.on==null) f.on=false; }
    toggleRefresh();
  },true);
}
// ---------- Mutagencraft station (Blood Hunter — Order of the Mutant) ----------
// One panel, on Combat and on Features, that runs the whole mutagen loop: the formula book (which
// formulas this hunter knows), crafting vials after a rest, drinking one (its effects switch on),
// ending it, and the count of vials crafted since the last rest. A known formula IS a feature in
// S.features (so its effects go through the ordinary fx system); the station only adds two flags
// to it — brewed (a vial was crafted this rest) and on (it was drunk and is active). A rest clears both.
const MUT_POOL='mutagens';
const MUT_BREW={3:1,7:2,15:3}; // mutagens created per rest, by Blood Hunter level
let MUT_BOOK_OPEN=false;
function mutLib(){ return FEATURE_LIB.filter(e=>e.pool===MUT_POOL&&!e.pickCap); }
function isMutagen(f){ return !!f && mutLib().some(e=>e.n===f.title); }
function mutByLevel(tbl){ const L=num(S.level)||1; let v=0; Object.keys(tbl).map(Number).sort((a,b)=>a-b).forEach(k=>{ if(L>=k) v=tbl[k]; }); return v; }
function mutBrewCap(){ return mutByLevel(MUT_BREW); }
function mutFormulaCap(){ const head=FEATURE_LIB.find(e=>e.pool===MUT_POOL&&e.pickCap); return head?mutByLevel(head.pickCap):0; }
function hasMutagencraft(){
  return (S.features||[]).some(f=>f.title==='Mutagencraft'||isMutagen(f)) || (S.classId==='bloodhunter'&&/mutant/i.test(S.subclass||''));
}
function renderMutagenStation(){
  const boxes=$$('.mut-station'); if(!boxes.length) return;
  if(!hasMutagencraft()){ boxes.forEach(b=>b.innerHTML=''); return; }
  const known=S.features.map((f,i)=>({f,i})).filter(x=>isMutagen(x.f));
  const crafted=known.filter(x=>x.f.brewed||x.f.on).length, cap=mutBrewCap(), fcap=mutFormulaCap();
  const vials=known.map(({f,i})=>{
    const state=f.on?'active':f.brewed?'ready':'idle', side=featHasSide(f), sideOn=!f.sideOff;
    const stateLbl=state==='active'?'<span class="mut-state">Active</span>':state==='ready'?'<span class="mut-state">Ready to drink</span>':'';
    const btns= state==='idle' ? `<button type="button" class="mut-btn" data-mut="craft:${i}" title="Craft a vial of this mutagen (done when you finish a rest)">Craft</button>`
      : state==='ready' ? `<button type="button" class="mut-btn go" data-mut="drink:${i}" title="Bonus action — its effects and side effect start now">Drink</button><button type="button" class="mut-btn ghost" data-mut="discard:${i}" title="Crafted by mistake — take the vial back">Undo</button>`
      : `<button type="button" class="mut-btn ghost" data-mut="end:${i}" title="End this mutagen — its effects and side effect stop">End</button>`+
        (side?`<button type="button" class="feat-switch side${sideOn?' on':''}" role="switch" aria-checked="${sideOn}" data-featside="${i}" title="${sideOn?'The side effect applies while this is active. Tap to ignore it.':'The side effect is being ignored. Tap to apply it again.'}"><span class="fs-track"><span class="fs-knob"></span></span><span class="fs-lbl">${sideOn?'Side effect':'Side effect ignored'}</span></button>`:'');
    return `<div class="mut-vial ${state}">
      <div class="mut-vial-head"><span class="mut-flask" aria-hidden="true">⚗</span><span class="mut-name">${esc(f.title)}</span>${stateLbl}</div>
      <div class="mut-desc">${esc(f.desc)}</div>
      <div class="mut-actions">${btns}</div>
    </div>`;
  }).join('');
  const knownNames=new Set(known.map(x=>x.f.title)), L=num(S.level)||1;
  const book=mutLib().map(e=>{
    const on=knownNames.has(e.n), need=(e.req&&e.req.level)||0, locked=!on&&need>L;
    return `<button type="button" class="mut-formula${on?' on':''}${locked?' locked':''}" data-mutlearn="${esc(e.n)}" ${locked?'disabled':''} title="${esc(e.d)}"><span class="mut-formula-name">${esc(e.n)}</span>${need?`<span class="mut-req">Lv ${need}</span>`:''}</button>`;
  }).join('');
  const html=`<div class="panel mut-panel">
    <h2><span>⚗ Mutagencraft</span><span class="mut-count${cap&&crafted>cap?' over':''}">${cap?`Crafted ${crafted} / ${cap} this rest`:`Crafted ${crafted} this rest`}</span></h2>
    <p class="prep-note mut-help">Craft your vials when you finish a rest, drink one as a bonus action. Active mutagens end, and unused vials go inert, at your next short or long rest.</p>
    ${vials?`<div class="mut-vials">${vials}</div>`:'<p class="prep-note mut-empty">No formulas yet — open the formula book below and pick the ones you know.</p>'}
    <button type="button" class="mut-book-btn" data-mutbook aria-expanded="${MUT_BOOK_OPEN}"><span>${fcap?`Formula book — ${known.length} / ${fcap} known`:`Formula book — ${known.length} known`}</span><span class="mut-chev">${MUT_BOOK_OPEN?'▾':'▸'}</span></button>
    ${MUT_BOOK_OPEN?`<div class="mut-book"><p class="prep-note" style="margin:0 0 8px">Tap a formula to learn it; tap a known one to forget it.</p><div class="mut-formulas">${book}</div></div>`:''}
  </div>`;
  boxes.forEach(b=>b.innerHTML=html);
}
function mutagenAction(el){
  if(el.dataset.mutbook!=null){ MUT_BOOK_OPEN=!MUT_BOOK_OPEN; renderMutagenStation(); return; }
  if(el.dataset.mutlearn){
    const name=el.dataset.mutlearn, idx=S.features.findIndex(f=>f.title===name&&isMutagen(f));
    if(idx>=0){
      if(!confirm(`Forget "${name}"? It is removed from your formulas.`)) return;
      S.features.splice(idx,1);
    }else{
      const ent=mutLib().find(e=>e.n===name); if(!ent) return;
      // A blank placeholder row (a fresh sheet has one) is reused rather than left behind.
      const feat=libEntryToFeature(ent,{kind:'subclass',classId:'bloodhunter',className:ent.g,subclassName:'Order of the Mutant'});
      const blank=S.features.findIndex(f=>!(f.title||'').trim()&&!(f.desc||'').trim()&&!(f.fx||[]).length);
      if(blank>=0) S.features[blank]=feat; else S.features.push(feat);
    }
    toggleRefresh(); return;
  }
  const [act,i]=el.dataset.mut.split(':'), f=S.features[+i]; if(!f) return;
  if(act==='craft'){ f.brewed=true; f.on=false; }
  else if(act==='drink'){ f.brewed=true; f.on=true; }
  else if(act==='end'){ f.on=false; f.sideOff=false; }      // drunk and spent: the vial still counts
  else if(act==='discard'){ f.brewed=false; f.on=false; }
  toggleRefresh();
}
function featureCardLockedHTML(f,i){
  const src=featureSourceMeta(f);
  const chips=(f.fx||[]).map(x=>`<span class="fx-chip ro${fxChipCls(f,x)}">${esc(fxChipLabel(x))}</span>`).join('');
  // The level badge is only shown grouped "By Source" — in "By Level" view the timeline node
  // above the card already says the level, so repeating it on every card would be noise.
  const lvlBadge=(S.featuresView!=='level' && f.levelAt!=null && f.levelAt!=='') ? `<span class="feat-lvl-badge">Lv ${esc(f.levelAt)}</span>` : '';
  return `
  <div class="feature-card locked${f.toggle?(f.on?' tg-on':' tg-off'):''}" data-featidx="${i}" style="--src:${src.color}">
    <div class="feature-cap">${esc(capLetter(f.title))}</div>
    <div class="feature-body">
      <div class="cf-row" style="align-items:flex-start">
        <div>
          ${src.byline?`<span class="feature-byline">${esc(src.byline)}</span>`:''}
          <span class="cf-name">${esc(f.title||'Feature')}</span>
        </div>
        <div class="feat-cf-tags">${lvlBadge}${f.combat?'<span class="cf-tag">⚔</span>':''}</div>
      </div>
      ${f.desc?`<div class="locked-desc">${esc(f.desc)}</div>`:''}
      ${featSwitchHTML(f,i)}
      ${chips?`<div class="fx-chip-row">${chips}</div>`:''}
    </div>
  </div>`;
}
function featureCardEditHTML(f,i){
  const chips=(f.fx||[]).map((x,j)=>
    `<span class="fx-chip${fxChipCls(f,x)}" title="${esc(x.text||x.cond||'')}">${esc(fxChipLabel(x))}<button class="edit" data-fxedit="${i}.${j}" title="Edit this effect in place">✎</button><button class="copy" data-fxcopy="${i}.${j}" title="Duplicate as a separate new effect (e.g. to also cover another skill)">⧉</button><button data-fxdel="${i}.${j}" title="Remove effect">✕</button></span>`).join('');
  const d=FX_DRAFT[i]||{};
  const draftSkills=xSkills(d);
  const editing=d._editIdx!=null;
  const addLabel=editing?'Save changes':'Add';
  const cancelBtn=editing?`<button class="cancel-btn" data-fxcancel="${i}">Cancel</button>`:'';
  const editHint=editing?`<div class="fx-edit-hint">Editing this effect — "${addLabel}" updates it in place. "Cancel" leaves it unchanged.</div>`:'';
  let stage='';
  if(d.t==='stat') stage=`
    <select data-fxa="${i}">${Object.entries(FX_STATS).map(([v,l])=>`<option value="${v}" ${d.stat===v?'selected':''}>${l}</option>`).join('')}</select>
    <input type="text" style="width:150px" value="${esc(d.n??1)}" data-fxn="${i}" placeholder="2 / PROF / LVL / DEX+1" title="A number, or an auto-calc formula: PROF, LVL, STR, DEX, CON, INT, WIS, CHA (ability modifiers) — e.g. PROF, LVL, 2*LVL, DEX+1. Updates itself on level-up.">
    <span class="fx-amt-hint">= ${fmt(fxAmount(d.n??1))}</span>
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}
    <span class="prep-note" style="flex-basis:100%;margin:0">Formulas work here too: PROF, LVL, STR…CHA (e.g. LVL for "+1 per level", 2*LVL, DEX+1) — recalculates automatically as you level up.</span>`;
  else if(d.t==='skill') stage=`
    ${skillPickHTML(i,draftSkills)}
    <select data-fxg="${i}"><option value="prof" ${d.grant!=='exp'?'selected':''}>Proficiency</option><option value="exp" ${d.grant==='exp'?'selected':''}>Expertise</option></select>
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}`;
  else if(d.t==='save') stage=`
    <select data-fxa="${i}">${ABILITIES.map(([v,l])=>`<option value="${v}" ${d.ab===v?'selected':''}>${l}</option>`).join('')}</select>
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}`;
  else if(d.t==='savenote') stage=`
    <select data-fxa="${i}">${ABILITIES.map(([v,l])=>`<option value="${v}" ${d.ab===v?'selected':''}>${l}</option>`).join('')}</select>
    <input type="text" style="min-width:180px;flex:1" placeholder="When? e.g. while raging" value="${esc(d.text||d.cond||'')}" data-fxt="${i}">
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}
    <span class="prep-note" style="flex-basis:100%;margin:0">Shows as a ★ badge on that save's tile (Skills tab &amp; Overview) — a reminder only; roll with advantage yourself when the condition applies.</span>`;
  else if(d.t==='statformula') stage=`
    <input type="text" style="min-width:170px;flex:1" placeholder="Label, e.g. Maneuver DC" value="${esc(d.text||d.label||'')}" data-fxt="${i}">
    <input type="text" style="width:150px" value="${esc(d.n??'')}" data-fxn="${i}" placeholder="8+PROF+STR" title="Any formula: PROF, LVL, STR, DEX, CON, INT, WIS, CHA, numbers, + - * / ( ) — e.g. 8+PROF+STR, 4+LVL, 2*PROF">
    <span class="fx-amt-hint">= ${fmt(fxAmount(d.n??''))}</span>
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}
    <span class="prep-note" style="flex-basis:100%;margin:0">Shows as its own tile in Combat's Custom Stats panel (behind the handle on the left edge) — any formula, not just a save DC: a maneuver/Ki/rune DC (8+PROF+STR), a resource pool size (4+LVL), anything.</span>`;
  else if(d.t==='note') stage=`
    ${skillPickHTML(i,draftSkills)}
    <select data-fxk="${i}">
      <option value="dprof" ${d.kind!=='adv'&&d.kind!=='flat'?'selected':''}>Proficiency boost (grants it, or doubles it if already proficient)</option>
      <option value="adv" ${d.kind==='adv'?'selected':''}>Advantage</option>
      <option value="flat" ${d.kind==='flat'?'selected':''}>Flat bonus +N</option>
    </select>
    ${d.kind==='flat'?`<input type="text" style="width:90px" value="${esc(d.n??10)}" data-fxn="${i}" placeholder="10 / PROF" title="A number or a formula (PROF, LVL, STR…, e.g. 2*PROF)">`:''}
    <input type="text" style="min-width:180px;flex:1" placeholder="When? e.g. in favored terrain" value="${esc(d.text||d.cond||'')}" data-fxt="${i}">
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}`;
  else if(d.t==='statnote') stage=`
    <select data-fxa="${i}">${Object.entries(FX_STATS).map(([v,l])=>`<option value="${v}" ${d.stat===v?'selected':''}>${l}</option>`).join('')}</select>
    <input type="text" style="width:190px" value="${esc(d.n??'')}" data-fxn="${i}" placeholder="Optional bonus: 2 / PROF / DEX+1" title="Optional bonus shown on the badge — a number or a formula (PROF, DEX+1…). Not added to the stat: it's a reminder, the situational math stays yours.">
    <input type="text" style="min-width:180px;flex:1" placeholder="When? e.g. while raging" value="${esc(d.text||d.cond||'')}" data-fxt="${i}">
    <button class="add-btn" data-fxok="${i}">${addLabel}</button>${cancelBtn}
    <span class="prep-note" style="flex-basis:100%;margin:0">Shows as a ★ badge on the Overview — the bonus is a reminder only, not added to the stat. Formulas: PROF, LVL, STR…CHA (e.g. DEX+1, 2*PROF).</span>`;
  if(stage) stage=editHint+stage;
  const src=featureSourceMeta(f);
  const curKind=featureGroupKind(f);
  const km=srcKindMeta(curKind);
  // Which bucket/byline this feature files under is editable right here instead of being locked
  // to whatever the library grant set — a hand-typed "Combat Superiority" can be told it's a
  // Subclass feature (and named "Battle Master") so it lands in the right "By Source" section.
  const srcRow=`
    <div class="feature-srcrow">
      <select data-srckind="${i}" title="Which category this feature is filed under">
        ${FEAT_GROUP_DEFS.map(g=>`<option value="${g.key}" ${curKind===g.key?'selected':''}>${srcKindMeta(g.key).label}</option>`).join('')}
      </select>
      ${km.field?`<input type="text" class="feature-srcname" data-srcname="${i}" value="${esc((f.source||{})[km.field]||'')}" placeholder="${km.ph}">`:''}
    </div>`;
  // The level input lives on every card regardless of view — editing it here is what moves a
  // card between timeline nodes in "By Level" (blank = "Along the Way"), and it's just as valid
  // to correct in "By Source" view without switching over first.
  const lvlIn=`<input type="number" class="feat-lvl-in" min="1" max="20" value="${f.levelAt??''}" data-lvlat="${i}" placeholder="Lv" title="Level gained — leave blank if it isn't tied to a level (homebrew, DM boon, race/background at creation, etc.)">`;
  return `
  <div class="feature-card" data-featidx="${i}" style="--src:${src.color}">
    <div class="feature-cap">${esc(capLetter(f.title))}</div>
    <div class="feature-body">
      <div class="feature-head">
        <input type="text" class="feature-title" value="${esc(f.title)}" data-li="features.${i}.title" placeholder="Feature name (e.g. Natural Explorer)">
        <button class="del-btn" data-del="features.${i}">✕</button>
      </div>
      <div class="feature-meta">
        ${srcRow}
        <span class="feature-meta-spacer"></span>
        <div class="feature-flags">
          ${lvlIn}
          <button class="combat-flag ${f.combat?'on':''}" data-combat="${i}" title="${f.combat?'Shown in Combat tab — tap to remove':'Tap to show in Combat tab'}">⚔</button>
          <button class="combat-flag tg-flag ${f.toggle?'on':''}" data-togflag="${i}" title="${f.toggle?'Has an on/off switch — its effects only count while switched on. Tap to remove the switch.':'Tap to give this feature an on/off switch, so its effects only count while it is active'}">On/Off</button>
          <button class="combat-flag cs-flag ${f.csShow?'on':''}" data-csflag="${i}" title="${f.csShow?'Shown in the Custom Stats panel — tap to remove':'Tap to also show this feature’s text in the Custom Stats panel'}">Stats</button>
        </div>
      </div>
      <textarea class="desc-ta" data-li="features.${i}.desc" placeholder="What it does...">${esc(f.desc)}</textarea>
      ${featSwitchHTML(f,i)}
      ${f.combat?`
      <div class="fx-addrow" style="margin:4px 0 0">
        <span class="prep-note" style="margin:0">Uses</span>
        ${f.usesScale
          ? `<span class="prof-uses-val" title="Auto-set from ${usesScaleLabel(f.usesScale)}${num(f.usesScaleBonus)?` + ${num(f.usesScaleBonus)}`:''} (min 1) — updates when the stat changes">= ${num(f.usesMax)}</span>`
          : `<input type="number" min="0" style="width:50px" value="${num(f.usesMax)}" data-uses="${i}" title="0 = not tracked (passive/at-will)">`}
        <select data-usesper="${i}"><option value="short" ${f.usesPer!=='long'?'selected':''}>per short rest</option><option value="long" ${f.usesPer==='long'?'selected':''}>per long rest</option></select>
        <select class="uses-scale-sel" data-usesscale="${i}" title="Tie max uses to a stat instead of typing a fixed number">
          <option value="">Fixed number</option>
          <option value="prof" ${f.usesScale==='prof'?'selected':''}>= Proficiency</option>
          <option value="level" ${f.usesScale==='level'?'selected':''}>= Character level</option>
          ${ABILITIES.map(([k,l])=>`<option value="${k}" ${f.usesScale===k?'selected':''}>= ${l} mod</option>`).join('')}
        </select>
        ${f.usesScale?`<select data-usesbonus="${i}" title="Flat amount added on top, if any — e.g. Divine Sense is 1 + CHA mod">
          ${[0,1,2,3].map(n=>`<option value="${n}" ${num(f.usesScaleBonus)===n?'selected':''}>${n?'+'+n:'+0'}</option>`).join('')}
        </select>`:''}
      </div>`:''}
      ${chips?`<div style="margin-top:6px">${chips}</div>`:''}
      ${d.t||d._pickerOpen?`
      <div class="fx-addrow" style="margin-top:6px">
        <select data-fxtype="${i}" style="flex:1 1 160px;min-width:0;max-width:100%">
          <option value="">+ add effect…</option>
          <option value="stat" ${d.t==='stat'?'selected':''}>Stat bonus (AC, speed, HP…)</option>
          <option value="skill" ${d.t==='skill'?'selected':''}>Skill proficiency / expertise</option>
          <option value="save" ${d.t==='save'?'selected':''}>Saving throw proficiency</option>
          <option value="savenote" ${d.t==='savenote'?'selected':''}>★ Save reminder (advantage, conditional)</option>
          <option value="statformula" ${d.t==='statformula'?'selected':''}>Custom stat formula (any formula)</option>
          <option value="note" ${d.t==='note'?'selected':''}>★ Skill reminder (conditional)</option>
          <option value="statnote" ${d.t==='statnote'?'selected':''}>★ Stat reminder (shown on Overview)</option>
        </select>
        ${stage}
      </div>`:`
      <button class="fx-open-btn" style="margin-top:6px" data-fxopen="${i}">+ Effect</button>`}
    </div>
  </div>`;
}
function featureCardHTML(f,i){ return S.featuresLocked ? featureCardLockedHTML(f,i) : featureCardEditHTML(f,i); }
// "By Source" — a labeled, collapsible section per FEAT_GROUP_DEFS bucket. Empty buckets (e.g.
// no feats taken yet) are skipped entirely rather than shown empty.
function renderFeaturesBySource(){
  const groups=FEAT_GROUP_DEFS.map(def=>({def,items:[]}));
  S.features.forEach((f,i)=>{
    const k=featureGroupKind(f);
    groups.find(g=>g.def.key===k).items.push({f,i});
  });
  const live=groups.filter(g=>g.items.length);
  if(!live.length) return '';
  return live.map(g=>{
    const collapsed=FEAT_SECTION_COLLAPSED.has(g.def.key);
    const cardsHTML=g.items.map(({f,i})=>featureCardHTML(f,i)).join('');
    return `
    <div class="fv-group ${collapsed?'collapsed':''}" style="--src:${featureSourceMeta(g.items[0].f).color}">
      <div class="fv-group-head" data-fvtoggle="${g.def.key}">
        <span class="fv-group-ic">${g.def.icon}</span>
        <span class="fv-group-name">${esc(g.def.label(g.items.map(x=>x.f)))}</span>
        <span class="fv-group-count">${g.items.length}</span>
        <span class="fv-group-rule"></span>
        <span class="fv-group-chev">▾</span>
      </div>
      <div class="fv-group-clip"><div class="fv-group-cards" style="--cols:${Math.min(g.items.length,4)}">${cardsHTML}</div></div>
    </div>`;
  }).join('');
}
// "By Level" — one timeline node per level a feature was gained at (race/background bundle into
// Level 1 unless hand-edited), sorted ascending, plus a trailing "Along the Way" node for anything
// with no level set at all (custom entries, by default, until the player gives them one).
function renderFeaturesByLevel(){
  const buckets=new Map(), away=[];
  S.features.forEach((f,i)=>{
    const lv=f.levelAt;
    if(lv==null||lv===''){ away.push({f,i}); return; }
    const n=num(lv);
    if(!buckets.has(n)) buckets.set(n,[]);
    buckets.get(n).push({f,i});
  });
  if(!buckets.size && !away.length) return '';
  const sortWithin=items=>items.slice().sort((a,b)=>featureSortOrder(a.f)-featureSortOrder(b.f));
  const node=(badgeInner,badgeCls,heading,items)=>`
    <div class="fv-tl-node">
      <div class="fv-tl-spine"><div class="fv-tl-badge ${badgeCls||''}">${badgeInner}</div></div>
      <div class="fv-tl-body">
        <div class="fv-tl-heading"><h3>${esc(heading)}</h3></div>
        <div class="fv-tl-cards" style="--cols:${Math.min(items.length,4)}">${sortWithin(items).map(({f,i})=>featureCardHTML(f,i)).join('')}</div>
      </div>
    </div>`;
  const levels=[...buckets.keys()].sort((a,b)=>a-b);
  let html=levels.map(n=>node(n,'',`Level ${n}`,buckets.get(n))).join('');
  if(away.length) html+=node('✎','fv-tl-badge-away','Along the Way',away);
  return html;
}
function renderFeatures(){
  const html = S.featuresView==='level' ? renderFeaturesByLevel() : renderFeaturesBySource();
  $('#featureList').innerHTML = html || '<div class="fv-empty">No features yet — search above or add one below.</div>';
  // A feature card can carry real setup (fx, uses tracking, an edited description) — an accidental
  // tap on its small ✕ shouldn't erase that with no way back, same reasoning as the attack list.
  wireList('#featureList',{confirmDel:b=>{
    const i=+b.dataset.del.split('.').pop();
    const name=(S.features[i]&&S.features[i].title.trim())||'this feature';
    return `Delete "${name}"? This can't be undone.`;
  }});
  wireFx();
  wireFeatureLevelInputs();
  wireFeatureGroupToggles();
  renderMutagenStation();
}
function wireFeatureLevelInputs(){
  $$('[data-lvlat]').forEach(el=>el.addEventListener('change',()=>{
    const f=S.features[+el.dataset.lvlat];
    f.levelAt = el.value===''?null:num(el.value);
    renderFeatures(); save();
  }));
}
function wireFeatureGroupToggles(){
  $$('[data-fvtoggle]').forEach(el=>el.addEventListener('click',()=>{
    const k=el.dataset.fvtoggle;
    if(FEAT_SECTION_COLLAPSED.has(k)) FEAT_SECTION_COLLAPSED.delete(k); else FEAT_SECTION_COLLAPSED.add(k);
    el.closest('.fv-group').classList.toggle('collapsed');
  }));
}
// View-mode buttons live in the static panel chrome (not rebuilt by renderFeatures), so they're
// wired once at boot, same as the lock toggle.
function wireFeaturesView(){
  const sync=()=>$$('#featuresViewToggle button').forEach(b=>b.classList.toggle('on',b.dataset.fview===(S.featuresView||'source')));
  $$('#featuresViewToggle button').forEach(b=>b.addEventListener('click',()=>{
    S.featuresView=b.dataset.fview;
    sync(); renderFeatures(); save();
  }));
  sync();
}
// Re-render everything a feature effect can touch
function fxRefresh(){ renderFeatures(); renderSkills(); renderSaves(); renderCombatFeatures(); recalc(); save(); }
// Lock toggle (compact read-only view) — just swaps the panel chrome and re-renders the list.
function wireFeaturesLock(){
  const syncChrome=()=>{
    const locked=!!S.featuresLocked;
    const btn=$('#featuresLockBtn');
    btn.textContent=locked?'🔒':'🔓';
    btn.title=locked?'Locked — tap to unlock editing':'Unlocked — tap to lock into a compact view';
    btn.classList.toggle('locked',locked);
    $('#featuresEditBar').style.display=locked?'none':'';
    $('#addFeatureBtn').style.display=locked?'none':'';
    $('#addFeatBtn').style.display=locked?'none':'';
  };
  $('#featuresLockBtn').addEventListener('click',()=>{
    S.featuresLocked=!S.featuresLocked;
    syncChrome(); renderFeatures(); save();
  });
  syncChrome();
}

// ⚔ Combat tab panel — pulls in every feature flagged "Show in Combat". Kept deliberately compact:
// one slim row per feature (name + pips), no card, no always-visible description — tap a row to
// unfold its text only if you need the reminder, tap a pip to track a use. Nothing to skim past.
// ========== Combat cockpit ==========
// One-screen combat dashboard. The "Do Something" grid is a VIEW over data that already lives
// elsewhere (attacks, spellbook, combat-flagged features) plus free-form custom cards. Paper
// rule: every derived field is overridable per card (action type, condition), every card can be
// pinned/hidden, and nothing is enforced — the cockpit reminds and tracks, the player decides.
// A card can hold MORE THAN ONE action-economy tag at once (e.g. an off-hand light weapon is
// both an Action and a Bonus Action attack depending on the moment) — cards[].types is always
// an array; cards[].type is just its first/primary tag, used only for the spine color and sort.
const CK_TYPES=[['action','Action'],['bonus','Bonus Action'],['reaction','Reaction'],['item','Item'],['other','Other']];
const CK_TYPE_ORDER={action:0,bonus:1,reaction:2,item:3,other:4};
const CK_PILL={action:'pill-action',bonus:'pill-bonus',reaction:'pill-react',item:'pill-item',other:'pill-cast'};
// Source categories the "Do Something" grid groups into — orthogonal to the action-economy
// filter above (a Fireball is both "in the Spells zone" and "under the Action filter"). Each
// zone can be shown/hidden independently via the rail (S.cockpit.hiddenZones) so a player who
// only cares about spells this fight can tuck the others out of the way without losing them.
const CK_ZONES=[['weap','⚔','Weapons'],['spell','🔮','Spells'],['feat','🎖','Features & Feats'],['item','🎒','Items & Notes']];
// Quick-add condition presets for the condition drawer — one tap instead of typing. Text is
// never invented here: the 15 official conditions are pulled straight from RULES_DB's own
// "Conditions" section (data-rules.js), and the one narrative preset (Raging) reuses Rage's own
// description text from FEATURE_LIB (data-libraries.js). No icons — bad/buff color-coding (see
// .ck-cond-btn/.ck-cond-chip) carries the distinction instead.
const STATE_PRESETS=(()=>{
  const sec=RULES_DB.find(s=>s.s==='Conditions');
  const list=(sec?sec.items:[]).map(([name,blurb])=>({key:name.toLowerCase(),name,blurb,bad:true}));
  const rage=FEATURE_LIB.find(f=>f.n==='Rage'&&f.g==='Barbarian');
  list.push({key:'raging',name:'Raging',blurb:rage?rage.d:'',bad:false});
  return list;
})();
function statePresetFor(key){ return STATE_PRESETS.find(p=>p.key===key); }
// Whether a reminder's free-text "when" condition matches a state the character currently has
// active (Combat's Conditions list) — a loose case-insensitive substring match either direction,
// since the condition text is hand-written ("while raging") and the state name is a short label
// ("Raging"). Lets an existing ★ reminder (savenote/note) light up when it actually applies right
// now instead of always looking the same whether the condition is live or not.
function condActive(cond){
  if(!cond) return false;
  const c=cond.trim().toLowerCase(); if(!c) return false;
  return (S.states||[]).some(s=>{
    const n=(s.name||'').trim().toLowerCase();
    return n && (c.includes(n)||n.includes(c));
  });
}
// Links a Combat condition preset key to a matching BUFF_PRESETS entry by name — lets the Attacks
// tab nudge "you're Raging, add the Rage buff to this weapon?" instead of leaving the player to
// remember it by hand. Extend this table (not the fx system) for any other condition ↔ buff pair.
const STATE_BUFF_LINKS={raging:'Rage'};
function activeLinkedBuffs(){
  const out=[], seen=new Set();
  (S.states||[]).forEach(s=>{
    const buffName=s.key&&STATE_BUFF_LINKS[s.key];
    if(!buffName||seen.has(buffName)) return;
    const idx=BUFF_PRESETS.findIndex(p=>p.n===buffName);
    if(idx<0) return;
    seen.add(buffName);
    out.push({stateName:s.name||buffName,buffName,idx});
  });
  return out;
}
// Same idea as STATE_BUFF_LINKS, but for conditions with a well-known effect on movement rather
// than a weapon buff — Restrained/Grappled zero your speed outright, Prone doesn't reduce the
// number but makes moving cost more. These are built-in conditions (RULES_DB), not features, so
// they can't carry an fx array of their own — this table is what lets the Speed field on the
// Combat HUD/Overview surface them as a reminder the same way a feature's statnote would.
const STATE_SPEED_NOTES={
  restrained:'Restrained — speed is 0',
  grappled:'Grappled — speed is 0',
  prone:'Prone — crawling costs extra movement; standing costs half your speed',
};
function activeSpeedNotes(){
  const out=[], seen=new Set();
  (S.states||[]).forEach(s=>{
    const label=s.key&&STATE_SPEED_NOTES[s.key];
    if(!label||seen.has(label)) return;
    seen.add(label);
    out.push(label);
  });
  return out;
}
// ---------- Temporary effects on checks & saves (Skills tab) ----------
// S.tempMods: [{id,name,to,kind,n,dice,ends,on,when}] — optional field, older saves simply have none.
//   to:   'all' | 'checks' | 'saves' | 'chk:<ab>' | 'save:<ab>' | 'skill:<skill key>'
//   kind: 'num'  flat ± n, counted in every displayed total (skills, saves, passives)
//         'dice' a die to roll yourself (dice:'-1d4') — shown, never added (it isn't a number yet)
//         'adv' | 'dis'  advantage / disadvantage — shown; passives take ±5 (5e rule)
//         'fail' automatic failure — shown
//   ends: '' until removed · 'short' cleared by any rest · 'long' cleared by a long rest
//   on:   false = parked (kept in the list, switched off)
//   when: free text — makes the entry a reminder ("only for one check") that never changes a number
// Combat's Conditions (S.states) add their own read-only entries through STATE_CHECK_FX, so a condition
// is switched in one place and both tabs agree. The table mirrors RULES_DB's Conditions text.
const STATE_CHECK_FX={
  poisoned:[{to:'checks',kind:'dis'}],
  frightened:[{to:'checks',kind:'dis',when:'while the source is in sight'}],
  exhaustion:[{to:'checks',kind:'dis'},{to:'saves',kind:'dis',when:'at exhaustion level 3 or higher'}],
  restrained:[{to:'save:dex',kind:'dis'}],
  paralyzed:[{to:'save:str',kind:'fail'},{to:'save:dex',kind:'fail'}],
  stunned:[{to:'save:str',kind:'fail'},{to:'save:dex',kind:'fail'}],
  unconscious:[{to:'save:str',kind:'fail'},{to:'save:dex',kind:'fail'}],
  blinded:[{to:'checks',kind:'fail',when:'checks that rely on sight'}],
  deafened:[{to:'checks',kind:'fail',when:'checks that rely on hearing'}],
};
// Quick-add spells — numbers from this app's own spell data (Bane/Bless: ∓1d4 to saves, and attacks;
// Guidance/Resistance: +1d4 to one check/save; Mind Sliver: −1d4 to the next save).
const TM_PRESETS=[
  {name:'Bless',to:'saves',kind:'dice',dice:'+1d4'},
  {name:'Bane',to:'saves',kind:'dice',dice:'-1d4'},
  {name:'Guidance',to:'checks',kind:'dice',dice:'+1d4',when:'one check of your choice'},
  {name:'Resistance',to:'saves',kind:'dice',dice:'+1d4',when:'one save of your choice'},
  {name:'Mind Sliver',to:'saves',kind:'dice',dice:'-1d4',when:'your next saving throw'},
];
function tmList(){ if(!Array.isArray(S.tempMods)) S.tempMods=[]; return S.tempMods; }
function skillAbOf(k){ const s=SKILLS.find(x=>x[0]===k); return s?s[2]:'str'; }
// Every live entry: the player's own (switched on) plus the ones implied by active conditions.
function tmAll(){
  const own=tmList().filter(m=>m.on!==false).map(m=>Object.assign({src:m.name||'',own:true},m));
  const fromStates=[];
  (S.states||[]).forEach(s=>(STATE_CHECK_FX[s.key]||[]).forEach(e=>fromStates.push(Object.assign({src:s.name||s.key,state:s.key},e))));
  return own.concat(fromStates);
}
function tmMatch(m,type,ab,k){
  const t=m.to||'';
  if(t==='all') return true;
  if(type==='save') return t==='saves'||t==='save:'+ab;
  return t==='checks'||t==='chk:'+ab||(type==='skill'&&t==='skill:'+k);
}
function tmFor(type,ab,k){ return tmAll().filter(m=>tmMatch(m,type,ab,k)); }
function tmFlat(list){ return list.filter(m=>m.kind==='num'&&!m.when).reduce((s,m)=>s+num(m.n),0); }
// Net advantage from the unconditional entries: both at once cancel out (5e rule).
function tmEdge(list){
  const a=list.some(m=>m.kind==='adv'&&!m.when), d=list.some(m=>m.kind==='dis'&&!m.when);
  return a&&d?'cancel':a?'adv':d?'dis':'';
}
// The one place a skill / save total is computed — Skills, Overview chips, Combat's Quick View and the
// passive scores all read these, so a temporary effect shows the same number everywhere.
function skillTotal(k){ const ab=skillAbOf(k); return amod(ab)+effSkill(k)*num(S.profBonus)+tmFlat(tmFor('skill',ab,k)); }
function saveTotal(ab){ return amod(ab)+((S.saveProf[ab]||fxSaveProf(ab))?num(S.profBonus):0)+tmFlat(tmFor('save',ab)); }
function passiveOf(k,extra){
  const e=tmEdge(tmFor('skill',skillAbOf(k),k));
  return 10+skillTotal(k)+num(extra)+(e==='adv'?5:e==='dis'?-5:0);
}
// Short, language-neutral value text for one entry: "−2", "+1d4", "DIS", "ADV", "FAIL".
function tmValText(m){
  if(m.kind==='num') return fmt(num(m.n)).replace('-','−');
  if(m.kind==='dice'){ const d=String(m.dice||'').trim(); return d[0]==='-'?'−'+d.slice(1):d[0]==='+'?d:'+'+d; }
  return {adv:'ADV',dis:'DIS',fail:'FAIL'}[m.kind]||'';
}
function tmTone(m){
  if(m.kind==='adv') return 'up';
  if(m.kind==='dis'||m.kind==='fail') return 'down';
  if(m.kind==='num') return num(m.n)<0?'down':'up';
  if(m.kind==='dice') return /^-/.test(m.dice||'')?'down':'up';
  return '';
}
// What an entry applies to, as one translatable label (each has an I18N_HE entry).
function tmTargetLabel(to){
  if(to==='all') return 'All checks & saves';
  if(to==='checks') return 'All ability checks';
  if(to==='saves') return 'All saving throws';
  const [kind,key]=(to||'').split(':');
  if(kind==='skill'){ const s=SKILLS.find(x=>x[0]===key); return s?s[1]:key; }
  const ab=ABILITIES.find(([k])=>k===key); const name=ab?ab[1]:key;
  return kind==='save'?name+' saves':name+' checks';
}
// Compact badge for a row / tile / group header (title carries the full source + "when").
function tmBadgeHTML(m){
  const tip=[m.src||'',m.when||''].filter(Boolean).join(' — ');
  return `<span class="sk-tm ${tmTone(m)}${m.when?' when':''}" title="${esc(tip)}"><b>${esc(tmValText(m))}</b> <span class="sk-tm-src">${esc(m.src||'')}</span></span>`;
}
// Rest clean-up: 'short' entries end on any rest, 'long' ones on a long rest.
function tmRest(kind){
  const before=tmList().length;
  S.tempMods=tmList().filter(m=>!(m.ends==='short'||(kind==='long'&&m.ends==='long')));
  return before-S.tempMods.length;
}

// ----- Temporary Effects panel (top of the Skills tab) -----
// The active list (own effects, condition-driven ones, temporary ability scores) and a composer that
// opens under it. Everything is delegated from #tmPanel (wireTempMods), so re-rendering is free.
let TM_KIND='pen'; // composer: which effect button is selected (UI only, never saved)
function tmRefresh(){
  renderTempMods(); renderTmCompose(); renderSkills(); renderSaves(); recalc(); renderCockpitExtras();
  if($('#page-overview')&&$('#page-overview').classList.contains('active')) renderOverview();
  save();
}
function renderTempMods(){
  const box=$('#tmActive'); if(!box) return;
  const chips=[];
  tmList().forEach(m=>{
    const on=m.on!==false;
    chips.push(`<div class="tm-chip ${tmTone(m)}${on?'':' off'}">
      <button type="button" class="tm-sw" data-tmtoggle="${esc(m.id)}" aria-pressed="${on}" title="${on?'Active — tap to switch off':'Off — tap to switch on'}"></button>
      <span class="tm-val">${esc(tmValText(m))}</span>
      <span class="tm-body"><span class="tm-to">${esc(tmTargetLabel(m.to))}</span>${m.name?`<span class="tm-name">${esc(m.name)}</span>`:''}${m.when?`<span class="tm-when">${esc(m.when)}</span>`:''}${m.ends?`<span class="tm-ends">${m.ends==='short'?'Ends on any rest':'Ends on a long rest'}</span>`:''}</span>
      <button type="button" class="tm-x" data-tmdel="${esc(m.id)}" title="Remove" aria-label="Remove">✕</button>
    </div>`);
  });
  (S.states||[]).filter(s=>STATE_CHECK_FX[s.key]).forEach(s=>{
    const fx=STATE_CHECK_FX[s.key];
    chips.push(`<div class="tm-chip cond down">
      <span class="tm-val">${esc(tmValText(fx[0]))}</span>
      <span class="tm-body">${fx.map(e=>`<span class="tm-to">${fx.length>1?`<b>${esc(tmValText(e))}</b> `:''}${esc(tmTargetLabel(e.to))}</span>${e.when?`<span class="tm-when">${esc(e.when)}</span>`:''}`).join('')}<span class="tm-name">${esc(s.name||s.key)}</span><span class="tm-ends">Condition</span></span>
      <button type="button" class="tm-x" data-tmcond="${esc(s.key)}" title="End this condition (also on Combat)" aria-label="End this condition">✕</button>
    </div>`);
  });
  ABILITIES.filter(([k])=>tempAbilityDelta(k)).forEach(([k,label])=>{
    const d=tempAbilityDelta(k);
    chips.push(`<div class="tm-chip ${d<0?'down':'up'}" style="--ab-color:${AB_COLOR[k]}">
      <span class="tm-val">${esc(fmt(d).replace('-','−'))}</span>
      <span class="tm-body"><span class="tm-to">${esc(label)}</span><span class="tm-name">Ability score</span></span>
      <button type="button" class="tm-x" data-tmabclear="${k}" title="Clear" aria-label="Clear">✕</button>
    </div>`);
  });
  box.innerHTML=chips.length?chips.join(''):'<p class="tm-empty">Nothing temporary right now — every roll is clean.</p>';
  const n=chips.length, cnt=$('#tmCount');
  if(cnt){ cnt.textContent=n?String(n):''; cnt.hidden=!n; }
}
function tmTargetOptions(){
  const opt=(v,l)=>`<option value="${v}">${esc(l)}</option>`, sep=l=>`<option disabled>— ${esc(l)} —</option>`;
  return opt('checks','All ability checks')+opt('saves','All saving throws')+opt('all','All checks & saves')
    +sep('Ability checks')+ABILITIES.map(([k,l])=>opt('chk:'+k,l+' checks')).join('')
    +sep('Saving throws')+ABILITIES.map(([k,l])=>opt('save:'+k,l+' saves')).join('')
    +sep('Skills')+SKILLS.map(([k,l])=>opt('skill:'+k,l)).join('');
}
const TM_KINDS=[['pen','Penalty'],['bon','Bonus'],['adv','Advantage'],['dis','Disadvantage'],['fail','Auto-fail']];
function renderTmCompose(){
  const box=$('#tmCompose'); if(!box||box.hidden) return;
  // Keep what the player already typed/picked if the composer is redrawn while open.
  const keep={name:($('#tmName')||{}).value||'',to:($('#tmTo')||{}).value||'checks',amt:($('#tmAmt')||{}).value||'2',ends:($('#tmEnds')||{}).value||''};
  const active=new Set((S.states||[]).map(s=>s.key));
  box.innerHTML=`
    <div class="tm-sec">
      <div class="tm-sec-h">Quick add</div>
      <div class="tm-picks">${TM_PRESETS.map((p,i)=>`<button type="button" class="tm-pick ${tmTone(p)}" data-tmpreset="${i}" title="${esc(tmTargetLabel(p.to))}"><b>${esc(tmValText(p))}</b> <span>${esc(p.name)}</span></button>`).join('')}</div>
    </div>
    <div class="tm-sec">
      <div class="tm-sec-h">Conditions <span class="tm-sec-note">the same switches as on Combat</span></div>
      <div class="tm-picks">${Object.keys(STATE_CHECK_FX).map(key=>{
        const p=statePresetFor(key), on=active.has(key);
        return `<button type="button" class="tm-pick cond${on?' on':''}" data-tmstate="${key}" aria-pressed="${on}" title="${esc(p?p.blurb:'')}"><span>${esc(p?p.name:key)}</span></button>`;
      }).join('')}</div>
    </div>
    <div class="tm-sec">
      <div class="tm-sec-h">Custom effect</div>
      <div class="tm-form">
        <label class="tm-fld tm-fld-name"><span>Name</span><input type="text" id="tmName" placeholder="e.g. Cursed amulet" value="${esc(keep.name)}" autocomplete="off"></label>
        <label class="tm-fld"><span>Applies to</span><select id="tmTo">${tmTargetOptions()}</select></label>
        <div class="tm-fld tm-fld-kind"><span>Effect</span><div class="tm-seg">${TM_KINDS.map(([v,l])=>`<button type="button" class="tm-seg-btn ${v}${TM_KIND===v?' on':''}" data-tmkind="${v}" aria-pressed="${TM_KIND===v}">${l}</button>`).join('')}</div></div>
        <label class="tm-fld tm-fld-amt"${TM_KIND==='pen'||TM_KIND==='bon'?'':' hidden'}><span>Amount</span><input type="text" id="tmAmt" inputmode="text" value="${esc(keep.amt)}" placeholder="2 or 1d4" autocomplete="off"></label>
        <label class="tm-fld"><span>Ends</span><select id="tmEnds">
          <option value="">When I remove it</option><option value="short">On any rest</option><option value="long">On a long rest</option>
        </select></label>
        <button type="button" class="tm-create" id="tmCreate">Add effect</button>
      </div>
      <p class="tm-err" id="tmErr" hidden>Type a number (2) or a die (1d4).</p>
    </div>
    <div class="tm-sec">
      <div class="tm-sec-h">Ability scores <span class="tm-sec-note">drain, curses, a potion — the same values as on Overview</span></div>
      <div class="tm-abs">${ABILITIES.map(([k,l])=>`<div class="tm-ab" style="--ab-color:${AB_COLOR[k]}">
        <span class="tm-ab-l">${giHTML(AB_ICON[k])}<span>${esc(l)}</span></span>
        <span class="tm-ab-step"><button type="button" data-tmab="${k}" data-d="-1" aria-label="−1">−</button><b data-abtempval="${k}">${tempAbilityDelta(k)?esc(fmt(tempAbilityDelta(k))):'±0'}</b><button type="button" data-tmab="${k}" data-d="1" aria-label="+1">+</button></span>
      </div>`).join('')}</div>
    </div>`;
  $('#tmTo').value=keep.to; $('#tmEnds').value=keep.ends;
}
function tmCreateFromForm(){
  const to=$('#tmTo').value, ends=$('#tmEnds').value, name=$('#tmName').value.trim();
  const m={id:genId('tm'),name,to,ends,on:true};
  if(TM_KIND==='pen'||TM_KIND==='bon'){
    const raw=$('#tmAmt').value.trim().replace(/^[+−-]/,''), sign=TM_KIND==='pen'?'-':'+';
    if(/^\d*d\d+$/i.test(raw)){ m.kind='dice'; m.dice=sign+raw.toLowerCase(); }
    else if(/^\d+$/.test(raw)&&+raw>0){ m.kind='num'; m.n=(TM_KIND==='pen'?-1:1)*(+raw); }
    else { $('#tmErr').hidden=false; $('#tmAmt').focus(); return; }
  } else m.kind=TM_KIND;
  tmList().push(m);
  $('#tmName').value='';
  tmRefresh();
}
function wireTempMods(){
  const panel=$('#tmPanel'); if(!panel) return;
  $('#tmAddBtn').addEventListener('click',()=>{
    const box=$('#tmCompose'), open=box.hidden;
    box.hidden=!open; $('#tmAddBtn').setAttribute('aria-expanded',String(open));
    $('#tmAddBtn').classList.toggle('open',open);
    if(open) renderTmCompose();
  });
  panel.addEventListener('click',e=>{
    const t=e.target.closest('button'); if(!t) return;
    const d=t.dataset;
    if(d.tmtoggle){ const m=tmList().find(x=>x.id===d.tmtoggle); if(m){ m.on=m.on===false; tmRefresh(); } return; }
    if(d.tmdel){ S.tempMods=tmList().filter(x=>x.id!==d.tmdel); tmRefresh(); return; }
    if(d.tmcond||d.tmstate){
      const key=d.tmcond||d.tmstate, idx=(S.states=S.states||[]).findIndex(s=>s.key===key);
      if(idx>=0) S.states.splice(idx,1);
      else if(d.tmstate){ const p=statePresetFor(key); S.states.push({id:genId('st'),name:p?p.name:key,key,dur:null}); }
      tmRefresh(); return;
    }
    if(d.tmabclear){ S.tempAbility[d.tmabclear]=0; tmRefresh(); return; }
    if(d.tmab){
      S.tempAbility=S.tempAbility||{};
      S.tempAbility[d.tmab]=Math.max(-10,Math.min(10,tempAbilityDelta(d.tmab)+(+d.d)));
      tmRefresh(); return;
    }
    if(d.tmpreset!=null){ const p=TM_PRESETS[+d.tmpreset]; if(p){ tmList().push(Object.assign({id:genId('tm'),ends:'',on:true},p)); tmRefresh(); } return; }
    if(d.tmkind){ TM_KIND=d.tmkind; renderTmCompose(); return; }
    if(t.id==='tmCreate'){ tmCreateFromForm(); return; }
  });
  panel.addEventListener('input',e=>{ if(e.target.id==='tmAmt') $('#tmErr').hidden=true; });
  panel.addEventListener('keydown',e=>{ if(e.key==='Enter'&&(e.target.id==='tmAmt'||e.target.id==='tmName')){ e.preventDefault(); tmCreateFromForm(); } });
}

// New tag list for a card, or the single-value legacy field wrapped in an array if it was
// never migrated — every card format has always stored one of these two shapes.
function ckTypesOf(obj,legacyVal,fallback){
  return Array.isArray(obj.actionTypes)&&obj.actionTypes.length ? obj.actionTypes : [legacyVal||fallback];
}
let CK_FILTER='all', CK_UNDO=null, CK_SEARCH='';
// One card's detail can be open at a time in the "Do Something" grid — it floats in a popover
// anchored to the card (see openCkPop/closeCkPop) rather than expanding the card in place, so
// browsing the grid never reflows. Turn-plan steps are a separate, independent open-set (below):
// a step's card sits in a normal vertical list, so expanding one in place there is just an
// ordinary accordion, not the "grid card grows and shoves its neighbors down" problem this fixes.
let CK_OPEN_KEY=null;
const CK_RULES_OPEN=new Set();
// Which Active Conditions chips have their rule blurb unfolded — same session-only Set pattern.
const CK_STATE_OPEN=new Set();
// Older saves may lack the cockpit fields entirely — normalize on every access.
function ck(){
  S.cockpit=S.cockpit||{};
  const c=S.cockpit;
  c.hidden=c.hidden||[]; c.pins=c.pins||[]; c.hiddenZones=c.hiddenZones||[];
  c.quickRef=c.quickRef||{items:false,attacks:false,saves:false,skills:false};
  S.customCards=S.customCards||[]; S.states=S.states||[];
  // Plan templates: named step lists for different situations (boss fight, defensive...).
  // Saves from the single-plan era get their old steps folded into a "Default" template.
  if(!Array.isArray(S.turnPlans)||!S.turnPlans.length)
    S.turnPlans=[{name:'Default',steps:Array.isArray(S.turnPlan)?S.turnPlan:[]}];
  S.turnPlans.forEach(p=>{ p.steps=p.steps||[]; });
  S.turnPlanIdx=Math.max(0,Math.min(num(S.turnPlanIdx),S.turnPlans.length-1));
  return c;
}
function ckPlan(){ ck(); return S.turnPlans[S.turnPlanIdx]; }
// Resolve a card key ("atk:0" / "sp:1.2" / "ft:5" / "cc:0") back to its state object.
function ckRef(key){
  const [kind,rest]=key.split(':');
  if(kind==='atk') return S.attacks[+rest];
  if(kind==='ft') return S.features[+rest];
  if(kind==='cc') return S.customCards[+rest];
  if(kind==='it') return S.equipment[+rest];
  if(kind==='sp'){ const [L,i]=rest.split('.').map(Number); return (S.spellLevels[L]||{spells:[]}).spells[i]; }
  return null;
}
// Action type for a spell: explicit override > cast-time code from the index > guess from the
// editable meta line (custom spells) > 'other'.
function spellActionType(sp){
  if(sp.actionType) return sp.actionType;
  const db=SPELL_DB[(sp.name||'').trim().toLowerCase()];
  if(db) return db.t==='A'?'action':db.t==='B'?'bonus':db.t==='R'?'reaction':'other';
  const m=(sp.meta||'').toLowerCase();
  if(m.startsWith('bonus')) return 'bonus';
  if(m.startsWith('reaction')) return 'reaction';
  if(m.includes('action')) return 'action';
  return 'other';
}
function spellIsConc(sp){
  const db=SPELL_DB[(sp.name||'').trim().toLowerCase()];
  if(db) return (SP_DUR[db.du]||'').startsWith('Conc');
  return (sp.meta||'').toLowerCase().includes('conc');
}
// Spell Save DC / Spell Attack bonus — one formula, shared by recalc() (which paints it onto every
// data-calc="spellDC"/"spellAtk" element) and the cockpit spell cards (which need the raw numbers).
function spellDCAtk(){
  if(!S.spellAbility) return {dc:null,atk:null};
  const m=amod(S.spellAbility), P=num(S.profBonus);
  return {dc:8+P+m, atk:P+m};
}
// Assemble every card the grid can show, from all four sources.
function cockpitCards(){
  const c=ck(), cards=[];
  (S.attacks||[]).forEach((a,i)=>{
    if(!(a.name||'').trim()) return;
    const types=ckTypesOf(a,a.actionType,'action');
    cards.push({key:'atk:'+i,kind:'atk',i,name:a.name,types,type:types[0],cond:a.cond||'',zone:'weap'});
  });
  const anyPrep=S.spellLevels.some((lv,L)=>L>0&&lv.spells.some(s=>s.prep));
  S.spellLevels.forEach((lv,L)=>lv.spells.forEach((sp,i)=>{
    if(!(sp.name||'').trim()) return;
    if(L>0&&anyPrep&&!c.showAllSpells&&!sp.prep) return;
    const types=Array.isArray(sp.actionTypes)&&sp.actionTypes.length?sp.actionTypes:[spellActionType(sp)];
    cards.push({key:`sp:${L}.${i}`,kind:'sp',L,i,name:sp.name,types,type:types[0],cond:sp.cond||'',conc:spellIsConc(sp),zone:'spell'});
  }));
  S.features.forEach((f,gi)=>{
    const isFeat=!!(f.source&&f.source.kind==='feat');
    // Class/race features stay opt-in (⚔ "Show in Combat"), but a feat — chosen at level-up or
    // added by hand for something the DM granted — always earns a spot here under its own Feats
    // filter, action-usable or not: "what feats do I have" is exactly what you want mid-fight.
    if(!f.combat && !isFeat) return;
    const types=ckTypesOf(f,f.actionType,num(f.usesMax)>0?'action':'other');
    cards.push({key:'ft:'+gi,kind:'ft',gi,name:f.title||'Feature',types,type:types[0],cond:f.cond||'',isFeat,zone:'feat'});
  });
  S.customCards.forEach((cc,i)=>{
    const types=ckTypesOf(cc,cc.type,'action');
    cards.push({key:'cc:'+i,kind:'cc',i,name:cc.title||'Custom',types,type:types[0],cond:cc.cond||'',zone:'item'});
  });
  (S.equipment||[]).forEach((e,i)=>{
    if(!e.combat||!(e.name||'').trim()) return;
    // Blank qty = untracked (always usable); only an explicit 0 counts as "out of stock".
    const tracked=String(e.qty??'').trim()!=='';
    const types=ckTypesOf(e,e.actionType,'item');
    cards.push({key:'it:'+i,kind:'it',i,name:e.name,types,type:types[0],cond:e.cond||'',out:tracked&&num(e.qty)<=0,zone:'item'});
  });
  cards.forEach(x=>{ x.pin=c.pins.includes(x.key); });
  return cards;
}
function ckSlotPips(L,spellKey){
  const lv=S.spellLevels[L]; if(!lv||!lv.total) return '';
  return `<span class="pips ck-pips">${Array.from({length:lv.total},(_,k)=>
    `<button class="pip ${k<lv.used?'used':''}" data-ckslot="${L}.${k}"${spellKey?` data-ckslotspell="${spellKey}"`:''}></button>`).join('')}</span>`;
}
// The "cast with a free slot" row — used by the popover's full card body (ckCardOpenHTML).
function ckSpellCastRowHTML(card){
  const L=card.L, castable=[];
  if(L>0) S.spellLevels.forEach((lv,k)=>{ if(k>=L&&lv.total>lv.used) castable.push(k); });
  return L===0
    ? `<span class="cf-tag">at will</span>`
    : castable.length
      ? `<span class="ck-castlbl">Cast with slot:</span>`+castable.map(k=>{ const left=S.spellLevels[k].total-S.spellLevels[k].used; return `<button class="ck-cast" data-ckcast="${card.key}:${k}" title="Spend one ${ordinalLevel(k)}-level slot">${ordinalLevel(k)}<small>${left} left</small></button>`; }).join('')
      : `<span class="prep-note" style="margin:0">No free slots of ${ordinalLevel(L)}+</span>`;
}
// Structured pieces of a spell's "what you need to know" line — used by ckSubHTML's 'sp' branch.
// Deliberately narrow: standard spell-card fields (name/level/school/casting time/range/duration/
// components) are all in the tap-open popover (see ckCardOpenHTML) at full depth, but a card face
// glanced at mid-turn only needs the two things that actually drive "do I cast this right now" —
// can I resolve it (save DC / attack bonus) and what does it do (damage/healing) — so those are
// the only pieces bolded. Casting time is dropped entirely (Action/Bonus/Reaction is already the
// card's own economy pill) unless it's something that pill can't say, like "1 Minute", which can
// block using this on a normal turn at all; range stays since it's a real targeting decision.
function ckSpellMetaParts(card){
  const sp=ckRef(card.key);
  const [t,rg]=splitMeta(sp.meta);
  const resolve=spellRulesCallout(sp.desc).resolve;
  const sca=spellDCAtk();
  let resolveTxt='',resolveIcon='';
  if(resolve){ resolveIcon=resolveIconHTML('save'); resolveTxt=`${esc(resolve.label)}${sca.dc!=null?' DC '+sca.dc:''}`; }
  else if(sp.dmg&&sp.dmgType!=='heal'&&sca.atk!=null){ resolveIcon=resolveIconHTML('attack'); resolveTxt=`Attack ${fmt(sca.atk)}`; }
  return {
    range: rg?esc(rg):'',
    timeFlag: (spellActionType(sp)==='other'&&t)?esc(t):'',
    resolveIcon, resolve: resolveTxt,
    dmgType: sp.dmgType||'',
    dmgIcon: dmgIconHTML(sp),
    dmg: sp.dmg?esc(sp.dmg):'',
  };
}
// stepIdx present → this open body is a turn-plan step, not the "Do Something" grid card.
// Same weapon, two different questions: the card's tags say every economy slot it *could* fill
// (drives where it shows up when browsing); a step's own type says what it *is*, right here, in
// this one planned turn — so "Shortsword" attacked three times in a row can have its third swing
// marked as the Bonus Action without relabeling the other two, or the card everywhere else.
function ckGearRow(card,stepIdx){
  const obj=ckRef(card.key); if(!obj) return '';
  let typePicker,label;
  if(stepIdx!=null){
    const step=ckPlan().steps[stepIdx], stepType=step.type||card.type;
    label='';
    typePicker=CK_TYPES.map(([v,l])=>
      `<button type="button" class="ck-typechip ${CK_PILL[v]} ${stepType===v?'on':''}" data-ckstept="${stepIdx}::${v}" title="Mark this one step as ${l}">${l}</button>`
    ).join('');
  }else{
    label='Shows under:';
    typePicker=CK_TYPES.map(([v,l])=>
      `<button type="button" class="ck-typechip ${CK_PILL[v]} ${card.types.includes(v)?'on':''}" data-cktoggletype="${card.key}::${v}" title="${card.types.includes(v)?`Tap to stop showing this under ${l}`:`Tap to also show this under ${l}`}">${l}</button>`
    ).join('');
  }
  return `<div class="ck-gear">
    <div class="ck-typepick">${label?`<span class="ck-gear-label">${label}</span>`:''}${typePicker}</div>
    <input type="text" value="${esc(obj.cond||'')}" data-ckcond="${card.key}" placeholder="Condition — e.g. first turn of combat, once per turn">
    <button data-ckpin="${card.key}">${card.pin?'Unpin':'Pin to top'}</button>
  </div>`;
}
function ckCardOpenHTML(card,stepIdx){
  const g=ckGearRow(card,stepIdx);
  if(card.kind==='atk'){
    const i=card.i, a=S.attacks[i], cSum=atkSummary(a);
    return `<div class="ck-body">
      <div class="ck-desc">${esc(cSum.breakdown)} · damage ${esc(cSum.dmgBreakdown||cSum.dmg)}</div>
      ${a.note?`<div class="ck-note">✎ ${esc(a.note)}</div>`:''}
      <p class="prep-note" style="margin:4px 0 0">Full editing (buffs, magic, dice) in the Attacks panel below.</p>${g}</div>`;
  }
  if(card.kind==='sp'){
    // Full parity with the Spells tab's own tap-open detail (spellModalHTML) — same stat strip,
    // pills, resolve/damage, description and SRD facts+link, just reusing those exact builders —
    // so nothing the card face leaves off (see ckSpellMetaParts) is actually unavailable, only a
    // tap away, and a player never has to leave Combat to look a spell up on the Spells tab.
    const sp=ckRef(card.key);
    const db=SPELL_DB[(sp.name||'').trim().toLowerCase()];
    const [t,rg,du]=splitMeta(sp.meta);
    const comp=db?db.cp.split('').join(', '):'';
    const pills=spellTagsHTML(sp);
    const resolve=spellRulesCallout(sp.desc).resolve;
    const detail=spellDetailHTML(sp.name,card.L);
    return `<div class="ck-body">
      <div class="spell-stats">
        <div class="ss-cell"><b>Cast</b><span>${esc(t)||'—'}</span></div>
        <div class="ss-cell"><b>Range</b><span>${esc(rg)||'—'}</span></div>
        <div class="ss-cell"><b>Duration</b><span>${esc(du)||'—'}</span></div>
        <div class="ss-cell"><b>Comp.</b><span>${esc(comp)||'—'}</span></div>
      </div>
      ${pills?`<div class="spell-pills">${pills}</div>`:''}
      ${resolve?`<div class="spell-resolve">${resolveIconHTML('save')}${esc(resolve.label)}</div>`:''}
      ${sp.dmg?`<div class="spell-damage${sp.dmgType==='heal'?' heal':''}">${dmgIconHTML(sp)}${esc(sp.dmg)}</div>`:''}
      ${sp.desc?`<div class="ck-desc">${esc(sp.desc)}</div>`:''}
      ${detail}
      ${card.conc?`<div class="ck-note">◉ Concentration — casting this drops anything you're already concentrating on.</div>`:''}
      <div class="ck-castrow">${ckSpellCastRowHTML(card)}</div>${g}</div>`;
  }
  if(card.kind==='ft'){
    const f=ckRef(card.key);
    return `<div class="ck-body">
      ${f.desc?`<div class="ck-desc">${esc(f.desc)}</div>`:''}
      ${num(f.usesMax)>0?`<div class="ck-note">Recharges on a ${f.usesPer==='long'?'long':'short'} rest.</div>`:''}${g}</div>`;
  }
  if(card.kind==='cc'){
    const i=card.i, cc=S.customCards[i];
    return `<div class="ck-body">
      <input type="text" value="${esc(cc.title)}" data-cct="${i}" placeholder="Card name">
      <textarea data-ccb="${i}" placeholder="Anything — a maneuver, an item, a pact boon...">${esc(cc.body||'')}</textarea>
      <div class="fx-addrow" style="margin-top:4px">
        <span class="prep-note" style="margin:0">Uses</span>
        <input type="number" min="0" style="width:56px" value="${num(cc.usesMax)}" data-ccu="${i}" title="0 = not tracked">
        <button class="del-btn" data-ccdel="${i}" title="Delete card">✕</button>
      </div>${g}</div>`;
  }
  if(card.kind==='it'){
    const e=S.equipment[card.i], tracked=String(e.qty??'').trim()!=='', q=num(e.qty);
    const useRow = !tracked
      ? `<button class="ck-cast" data-ckituse="${card.i}">Use</button><span class="prep-note" style="margin:0">no count tracked — set a Qty on the Inventory tab to track uses</span>`
      : q>0
        ? `<button class="ck-cast" data-ckituse="${card.i}">Use 1 (×${q} left)</button>`
        : `<span class="prep-note" style="margin:0">None left — restock on the Inventory tab.</span>`;
    return `<div class="ck-body">
      ${e.desc?`<div class="ck-desc">${esc(e.desc)}</div>`:''}
      <div class="ck-castrow">${useRow}</div>${g}</div>`;
  }
  return g;
}
// The one-line "what you need to know" strip for a card — shared by the grid cards and the
// turn-plan steps, so both always show the same live numbers and pips.
function ckSubHTML(card,withRoll){
  if(card.kind==='atk'){
    const i=card.i, a=S.attacks[i], cSum=atkSummary(a);
    // withRoll (plan steps): type what the damage dice showed, the total auto-calcs live —
    // same S.attacks[i].rolled the attack editor uses, so the two stay in sync.
    const roll=withRoll?` <span class="ck-roll"><span class="ck-k">Roll</span><input type="number" value="${esc(a.rolled)}" data-ckroll="${i}" placeholder="${esc(cSum.die||'roll')}" title="What the damage dice showed — total adds your modifiers and active buffs">= <b data-atkfinal="${i}">${cSum.finalDamage!=null?cSum.finalDamage:'—'}</b></span>`:'';
    // Damage and its condition-bonus badge (Rage etc.) travel together in one inline-flex group
    // (ck-atkdmg-wrap) — an atomic unit that wraps as a whole onto this line's next row if it has
    // to, rather than a bare badge splitting away from "1d10+8 bludgeoning" mid-formula.
    const condBonus=atkCondBonusHTML(a);
    return `<span class="ck-atkhit-wrap"><span class="ck-k">Hit</span> <b class="ck-atkhit" data-atkview="${i}">${esc(cSum.bonus)}</b></span> <span class="ck-atkdmg-wrap" style="--dc:${dmgTextColor(cSum.dmgType)}">${dmgTypeIconHTML(cSum.dmgType,'ck-dmgicon')}<span class="ck-atkdmg" data-atkdmg="${i}">${esc(cSum.dmg)}</span>${condBonus}</span>${roll}`;
  }
  if(card.kind==='sp'){
    // Headline first, own line, bolded and color-split like the weapon-attack branch's Hit/Damage
    // above (gold = will it land, red/green = what it does) — this is the number a caster actually
    // needs mid-turn. Range/an unusual cast time (see ckSpellMetaParts) trail as a small muted
    // caption on their own line underneath, never competing with the headline for attention.
    const p=ckSpellMetaParts(card);
    const savatk=p.resolve?`<span class="ck-spell-savatk">${p.resolveIcon}${p.resolve}</span>`:'';
    const dmg=p.dmg?`<span class="ck-spell-dmg ${p.dmgType==='heal'?'heal':''}">${p.dmgIcon}${p.dmg}</span>`:'';
    const resolvePart=(savatk||dmg)?`<span class="ck-spell-resolve">${savatk}${savatk&&dmg?' · ':''}${dmg}</span>`:'';
    const capBits=[p.timeFlag,p.range].filter(Boolean);
    const capPart=capBits.length?`<span class="ck-spell-cap">${capBits.join(' · ')}</span>`:'';
    return resolvePart+capPart+(card.L>0?' '+ckSlotPips(card.L,card.key):'');
  }
  if(card.kind==='ft'){
    const f=ckRef(card.key), max=num(f.usesMax), used=Math.min(num(f.usesUsed),max);
    return max>0
      ? `<span class="cf-count">${max-used}/${max}</span> <span class="pips ck-pips">${Array.from({length:max},(_,k)=>
          `<button class="pip ${k<used?'used':''}" data-ckuse="${card.gi}.${k}"></button>`).join('')}</span>`
      : `<span class="cf-tag">passive</span>`;
  }
  if(card.kind==='cc'){
    const cc=S.customCards[card.i], max=num(cc.usesMax), used=Math.min(num(cc.usesUsed),max);
    return (cc.body?esc(cc.body.split('\n')[0]):'')+(max>0?` <span class="pips ck-pips">${Array.from({length:max},(_,k)=>
      `<button class="pip ${k<used?'used':''}" data-ccpip="${card.i}.${k}"></button>`).join('')}</span>`:'');
  }
  if(card.kind==='it'){
    const e=S.equipment[card.i], tracked=String(e.qty??'').trim()!=='', q=num(e.qty);
    return `${tracked?`<span class="cf-count" title="Quantity left">×${q}</span>`:''}${tracked&&q<=0?' <span class="cf-tag">out</span>':''}${e.desc?' '+esc(e.desc.split('\n')[0]):''}`;
  }
  return '';
}
// Spell cards in the Do Something grid get their own level sub-headers (Cantrips/1st/2nd/…),
// same tier color language as the Spells tab's own chapter headers (spellTier/toRoman/ordinalLevel
// — all already shared globals) — so "is this a cantrip or a 3rd-level spell" reads at a glance
// without opening every card, instead of one flat wall of spell cards in whatever order they
// happen to sort in. Every other zone (weapons/feats/items) stays a single flat grid — spells are
// the one category where level is a real, frequent decision axis (slots to spend).
function ckSpellLevelGroupsHTML(list){
  const byL=new Map();
  list.forEach(c=>{ if(!byL.has(c.L)) byL.set(c.L,[]); byL.get(c.L).push(c); });
  const levels=[...byL.keys()].sort((a,b)=>a-b);
  return levels.map(L=>`<div class="ck-spell-lvlgroup tier${spellTier(L)}">
      <div class="ck-spell-lvlhead">${L===0?'Cantrips':ordinalLevel(L)+' Level'}</div>
      <div class="ck-cards">${byL.get(L).map(ckCardHTML).join('')}</div>
    </div>`).join('');
}
function ckCardHTML(card){
  const active=CK_OPEN_KEY===card.key;
  const sub=ckSubHTML(card);
  const tl=Object.fromEntries(CK_TYPES);
  // One pill per tag — usually just one, but a card tagged for more than one economy slot
  // (Action + Bonus Action) shows both right here, no need to open it to see where it lives.
  const pills=card.types.map(v=>`<span class="sp-pill ${CK_PILL[v]||'pill-cast'}">${tl[v]||'Other'}</span>`).join('');
  // Spell level as its own badge in the header — the sub-line already carries it, but buried
  // among DC/damage text it's easy to miss when scanning a full grid at a glance.
  const lvlBadge=card.kind==='sp'?`<span class="ck-lvl-badge">${card.L===0?'Cantrip':'Lv '+card.L}</span>`:'';
  // Name gets the whole top line (wrapping in full, never clipped) with ⤵ fixed in the corner, and
  // every tag — spell level, economy pills, Pinned, Concentration — sits on its own row under it,
  // so a card with two pills is no taller in the head than one with a single pill.
  const flags=(card.pin?`<span class="ck-flag">Pinned</span>`:'')+(card.conc?`<span class="ck-flag ck-flag-conc">Concentration</span>`:'');
  const tgf=card.kind==='ft'&&card.gi!=null?S.features[card.gi]:null;
  return `<div class="ck-card ck-card-${card.type||'other'} ${tgf&&tgf.toggle?(tgf.on?'tg-on':'tg-off'):''} ${card.kind==='sp'?'ck-card-spell':''} ${card.isFeat?'ck-card-feat':''} ${card.cond?'ck-cond':''} ${card.out?'ck-out':''} ${active?'ck-active':''}" data-ckopen="${card.key}" data-ckdrag="${card.key}">
    <div class="ck-card-head">
      <span class="ck-drag-handle" data-ckdraghandle title="Drag to place in your turn plan">⠿</span>
      <span class="ck-card-name">${esc(card.name)}</span>
      <button class="ck-plan-add" data-ckplan="${card.key}" title="Add to end of turn plan (or drag the ⠿ handle to place it precisely)">⤵</button>
    </div>
    <div class="ck-card-tags">${lvlBadge}<span class="ck-pillgroup">${pills}</span>${flags}${card.kind==='it'&&!card.out?`<button class="ck-quickuse" data-ckituse="${card.i}" title="Use one — no need to open the card">Use</button>`:''}</div>
    ${sub?`<div class="ck-card-sub">${sub}</div>`:''}
    ${card.kind==='ft'&&card.gi!=null?featSwitchHTML(S.features[card.gi],card.gi):''}
    ${card.cond?`<div class="ck-card-cond"><span class="ck-k">When</span> ${esc(card.cond)}</div>`:''}
  </div>`;
}
function renderCockpitCards(){
  const box=$('#ckCards'); if(!box) return;
  const c=ck();
  let cards=cockpitCards();
  // Free-text search narrows the whole pool first — the type dropdown, the zone chips, and
  // their counts all work off whatever it leaves, same as the type filter always has.
  const q=CK_SEARCH.trim().toLowerCase();
  if(q) cards=cards.filter(x=>srch(x.name).includes(q));
  const counts={all:cards.length};
  // A card tagged with more than one economy slot counts (and shows up) under every filter it's
  // tagged for, rather than being forced into one exclusive bucket.
  CK_TYPES.forEach(([v])=>counts[v]=cards.filter(x=>x.types.includes(v)).length);
  // Zone (source) counts are computed from the full list too, same reasoning as the economy
  // counts above — the rail's numbers shouldn't jump around as the economy filter changes.
  const zoneCounts=Object.fromEntries(CK_ZONES.map(([z])=>[z,cards.filter(x=>x.zone===z).length]));
  if(CK_FILTER!=='all') cards=cards.filter(x=>x.types.includes(CK_FILTER));
  cards.sort((a,b)=>(b.pin-a.pin)||(CK_TYPE_ORDER[a.type]-CK_TYPE_ORDER[b.type])||((a.cond?1:0)-(b.cond?1:0))||a.name.localeCompare(b.name));
  // The action-economy filter used to be its own row of pills; now it's a themed <select> (tap
  // opens the app's own big-rowed option sheet — see wireSelectSheets) so it never competes with
  // the zone chips for a full row of its own.
  const typeWrap=$('#ckTypeWrap');
  if(typeWrap){
    typeWrap.innerHTML=`<select class="ck-pill-sel" id="ckTypeDd" title="Filter by action type">${[['all','All types'],...CK_TYPES].map(([v,l])=>
      `<option value="${v}" ${CK_FILTER===v?'selected':''}>${l}${counts[v]?` (${counts[v]})`:''}</option>`).join('')}</select>`;
    $('#ckTypeDd').addEventListener('change',e=>{ CK_FILTER=e.target.value; renderCockpitCards(); });
  }
  const hiddenZones=new Set(c.hiddenZones||[]);
  const chipsBox=$('#ckZoneChips');
  // Only a category the character actually has anything in earns a chip — an empty "Weapons"
  // chip for a caster with no melee options is a control with nothing to control.
  if(chipsBox) chipsBox.innerHTML=CK_ZONES.filter(([z])=>zoneCounts[z]>0).map(([z,icon,label])=>{
    const hidden=hiddenZones.has(z);
    return `<button class="ck-zone-chip ck-zc-${z} ${hidden?'':'on'}" data-ckzone="${z}" title="${hidden?'Show':'Hide'} ${esc(label)}">
      ${icon} ${esc(label)} <i>${zoneCounts[z]}</i>
    </button>`;
  }).join('');
  const groups=CK_ZONES.map(([z,icon,label])=>({z,icon,label,list:cards.filter(x=>x.zone===z)})).filter(g=>g.list.length);
  const visible=groups.filter(g=>!hiddenZones.has(g.z));
  box.innerHTML = !cards.length
    ? (q
      ? `<p class="prep-note" style="margin:0">No actions match “${esc(CK_SEARCH.trim())}”.</p>`
      : '<p class="prep-note" style="margin:0">Nothing here yet — add attacks below, pick spells on the Spells tab, add a feat on the Build tab, or add a custom card.</p>')
    : !visible.length
      ? '<p class="prep-note" style="margin:0">Every category is hidden — tap one above to bring it back.</p>'
      : visible.map(g=>`<div class="ck-zone ck-zone-${g.z}">
          <div class="ck-zone-lbl">${g.icon} ${esc(g.label)}</div>
          ${g.z==='spell' ? ckSpellLevelGroupsHTML(g.list) : `<div class="ck-cards">${g.list.map(ckCardHTML).join('')}</div>`}
        </div>`).join('');
  $('#ckUndo').innerHTML = CK_UNDO
    ? `<div class="ck-undo">${esc(CK_UNDO.msg)} <button data-ckundo>Undo</button><button data-ckundox>✕</button></div>` : '';
  const anyPrep=S.spellLevels.some((lv,L)=>L>0&&lv.spells.some(s=>s.prep));
  const st=$('#ckSpellsToggle');
  st.style.display=anyPrep?'':'none';
  st.textContent=c.showAllSpells?'Showing all spells — tap for prepared only':'Prepared spells only — tap for all';
  renderCockpitPlan();
  renderCkPopover();
}
// ---------- "Do Something" card detail — a popover anchored to the tapped card, not an inline
// expand. A grid that grows one tile full-width and shoves every card after it down the page
// reads as broken; a small panel floating next to the card you tapped doesn't touch the grid at
// all. Exactly one can be open at a time (re-tapping the same card, tapping elsewhere, or Escape
// closes it) — the same ckCardOpenHTML body every card has always had (cast-with-slot buttons,
// the condition field, pin, action-type tags, feature-use pips, custom-card editing, item use),
// just relocated, so nothing that used to live in the expanded card is lost.
function ckPopEl(){ return $('#ckPop'); }
// The detail used to float beside its card, positioned with position:fixed from inside the Combat
// page — but .tab-page animates with a transform, and a fixed element inside a transformed
// ancestor is placed relative to that ancestor, not the screen, so it could open partly or wholly
// off-screen. It's now a centered modal (a bottom sheet on phones) living directly under <body>,
// created once on first use; the #ckPop element from the Combat template is moved into it.
function ckPopBg(){
  let bg=$('#ckPopBg');
  if(!bg){
    bg=document.createElement('div'); bg.className='ck-pop-bg'; bg.id='ckPopBg';
    document.body.appendChild(bg);
    const pop=ckPopEl(); if(pop){ bg.appendChild(pop); pop.setAttribute('role','dialog'); pop.setAttribute('aria-modal','true'); }
  }
  return bg;
}
function closeCkPop(){
  CK_OPEN_KEY=null;
  const pop=ckPopEl(); if(pop){ pop.classList.remove('open'); pop.innerHTML=''; }
  ckPopBg().classList.remove('open');
  $$('.ck-card.ck-active').forEach(el=>el.classList.remove('ck-active'));
}
function openCkPop(key){
  const card=cockpitCards().find(x=>x.key===key); if(!card){ closeCkPop(); return; }
  const bg=ckPopBg(), pop=ckPopEl();
  const same=CK_OPEN_KEY===key&&bg.classList.contains('open'), keep=same?pop.scrollTop:0;
  CK_OPEN_KEY=key;
  pop.innerHTML=`<button class="ck-pop-close" data-ckpopclose title="Close" aria-label="Close">✕</button><div class="ck-pop-name">${esc(card.name)}</div>${ckCardOpenHTML(card)}`;
  pop.classList.add('open'); bg.classList.add('open');
  pop.scrollTop=keep; // a re-render (cast, pip, pin) keeps your place instead of jumping to the top
  $$('.ck-card').forEach(el=>el.classList.toggle('ck-active',el.dataset.ckopen===key));
}
// Called at the end of every cockpit re-render so a control used inside the open modal (cast
// with slot, a pip, the condition field) sees its own effect immediately, same as the rest of
// the sheet — and so it closes cleanly if its source card just got deleted.
function renderCkPopover(){
  if(!CK_OPEN_KEY) return;
  openCkPop(CK_OPEN_KEY);
}
// The turn-plan timeline — the cockpit's main stage. Each step is a full-information row:
// name, action-type pill, the same live sub-line as its grid card (hit/damage, slot pips, use
// dots), and a tap-to-expand body with the description and cast/use controls right there — no
// jumping back to the card grid mid-fight. Steps are snapshots {key,name}: the name survives
// even if the source card is later deleted, like pencil on paper.
const CK_PLAN_OPEN=new Set();
// Toggled by the ✎ button in the plan toolbar: swaps the plan-switcher <select> for a plain
// rename input for the active plan. Reset (back to the switcher) whenever the active plan
// changes, since renaming a plan you've just switched away from makes no sense.
let CK_PLAN_RENAME=false;
// renderCockpitPlan() runs on every cockpit re-render (search, zone toggle, a pip click anywhere
// on the page), not just when the rename box itself is touched — so the box gets rebuilt often
// while it's open. Only steal focus into it right after ✎ is pressed, never on a rebuild caused
// by something unrelated (typing in the search box, say), or every one of those keystrokes would
// yank focus away from wherever the player actually is.
let CK_PLAN_RENAME_FOCUS=false;
function renderCockpitPlan(){
  const box=$('#ckPlan'); if(!box) return;
  const cur=ckPlan();
  // One plan per situation — "Default", "Boss fight", "Defensive"... Used to be a row of tabs
  // (one pill per plan, plus its own rename input and ✕) that grew without bound and wrapped
  // the moment there were more than a couple. A <select> scales to any number of plans without
  // taking more row space; renaming swaps it for a plain text input instead, toggled by ✎.
  const canDel=S.turnPlans.length>1;
  const switchEl=$('#ckPlanSwitch');
  if(switchEl){
    switchEl.innerHTML=CK_PLAN_RENAME
      ? `<input type="text" class="ck-plan-name-in" id="ckPlanNameIn" value="${esc(cur.name)}" data-cktplname maxlength="24" placeholder="Plan name">`
      : `<select class="ck-pill-sel" id="ckPlanSel" title="Switch turn plan">${S.turnPlans.map((p,i)=>
          `<option value="${i}" ${i===num(S.turnPlanIdx)?'selected':''}>${esc(p.name)||'Plan '+(i+1)}</option>`).join('')}</select>`;
    if(CK_PLAN_RENAME){
      const nameIn=$('#ckPlanNameIn');
      if(nameIn){
        if(CK_PLAN_RENAME_FOCUS){ nameIn.focus(); nameIn.select(); CK_PLAN_RENAME_FOCUS=false; }
        nameIn.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); CK_PLAN_RENAME=false; renderCockpitPlan(); } });
      }
    }else{
      const sel=$('#ckPlanSel');
      if(sel) sel.addEventListener('change',e=>{
        S.turnPlanIdx=+e.target.value; CK_PLAN_OPEN.clear(); CK_PLAN_RENAME=false;
        renderCockpitPlan(); save();
      });
    }
  }
  const renBtn=$('#ckPlanRenameBtn');
  if(renBtn){ renBtn.textContent=CK_PLAN_RENAME?'✓':'✎'; renBtn.title=CK_PLAN_RENAME?'Done renaming':'Rename this plan'; }
  const delBtn=$('#ckPlanDelBtn');
  if(delBtn) delBtn.style.display=canDel?'':'none';
  const all=cockpitCards();
  const tl=Object.fromEntries(CK_TYPES);
  box.innerHTML = cur.steps.length
    ? cur.steps.map((p,i)=>{
        const card=all.find(x=>x.key===p.key);
        const open=CK_PLAN_OPEN.has(i);
        const noteIn=`<input type="text" class="ck-ps-note" value="${esc(p.note||'')}" data-plannote="${i}" placeholder="Quick note…" title="Free text for this step — e.g. 'only if he saves', 'target the caster'">`;
        if(!card) return `<div class="ck-plan-step ck-ps-gone" data-planstep="${i}">
          <span class="ck-drag-handle" data-ckdraghandle title="Drag to reorder">⠿</span>
          <i>${i+1}</i>
          <div class="ck-ps-main"><span class="ck-ps-name">${esc(p.name)}</span>
          ${noteIn}
          <span class="ck-ps-sub">source card was removed — step kept as a note</span></div>
          <button data-plandel="${i}" title="Remove step">✕</button></div>`;
        // A step's own type (set independently below) wins over the card's — the same weapon can
        // be one step's Action and another step's Bonus Action within the same planned turn.
        const stepType=p.type||card.type;
        return `<div class="ck-plan-step ck-ps-${stepType} ${card.kind==='sp'?'ck-card-spell':''} ${open?'open':''}" data-planstep="${i}">
          <span class="ck-drag-handle" data-ckdraghandle title="Drag to reorder">⠿</span>
          <i>${i+1}</i>
          <div class="ck-ps-main">
            <div class="ck-ps-head">
              <span class="ck-ps-name">${esc(card.name)}</span>
              ${card.kind==='sp'?`<span class="ck-lvl-badge">${card.L===0?'Cantrip':'Lv '+card.L}</span>`:''}
              ${card.conc?`<span class="ck-flag ck-flag-conc">Concentration</span>`:''}
              <span class="sp-pill ${CK_PILL[stepType]||'pill-cast'}">${tl[stepType]||'Other'}</span>
            </div>
            ${noteIn}
            <div class="ck-ps-sub">${ckSubHTML(card,true)}</div>
            ${card.cond?`<div class="ck-card-cond"><span class="ck-k">When</span> ${esc(card.cond)}</div>`:''}
            ${open?ckCardOpenHTML(card,i):''}
          </div>
          <button data-plandel="${i}" title="Remove step">✕</button>
        </div>`;
      }).join('')
    : '<div class="ck-plan-empty">Script your ideal turn: drag a card\'s ⠿ handle up here, or tap ⤵ on a card — e.g. Dread Ambusher → Shortsword → Hunter\'s Mark. Tap a step for its full info and cast/use buttons. Make templates (+) for different situations: boss fight, defensive, stealth...</div>';
  const clr=$('#ckPlanClear');
  if(clr) clr.style.display=cur.steps.length?'':'none';
  const wiz=$('#ckPlanWizard');
  // Always offered while there is anything to roll: with no attack in the plan it walks every
  // weapon on the sheet instead (see openTurnWizard), so the helper can't quietly disappear.
  if(wiz) wiz.style.display=(cur.steps.some(p=>p.key.startsWith('atk:'))||S.attacks.some(a=>(a.name||'').trim()))?'':'none';
  const cc=$('#ckPlanCollapsedCount');
  if(cc) cc.textContent=cur.steps.length?String(cur.steps.length):'';
  const duo=$('#ckDuo');
  if(duo) duo.classList.toggle('ck-plan-collapsed',!!ck().planCollapsed);
}
// The condition-picker — a small centered modal (same .modal-bg/.modal idiom as the weapon
// picker) with one-tap preset buttons. Tapping a preset toggles it on/off; the modal stays open
// so several can be added in one go, and the custom-text row underneath covers anything not in
// STATE_PRESETS.
function conditionPresetGridHTML(){
  const activeKeys=new Set(S.states.map(s=>s.key).filter(Boolean));
  return STATE_PRESETS.map(p=>
    `<button class="ck-cond-btn ${p.bad?'bad':'buff'} ${activeKeys.has(p.key)?'on':''}" data-stpreset="${p.key}" title="${esc(p.blurb)}">${esc(p.name)}</button>`).join('');
}
function openConditionsModal(){
  $('#ckCondGrid').innerHTML=conditionPresetGridHTML();
  $('#conditionsModal').classList.add('open');
}
function closeConditionsModal(){ $('#conditionsModal').classList.remove('open'); }
function wireConditionsModal(){
  const modal=$('#conditionsModal');
  if(!modal) return;
  // Moved to <body> for the same reason as the equipment drawer (see wireEquipmentDrawer): a
  // fixed-position overlay can't be trusted to stay put inside a tab-switch animation.
  document.body.appendChild(modal);
  $('#ckAddConditionBtn').addEventListener('click',openConditionsModal);
  $('#conditionsModalClose').addEventListener('click',closeConditionsModal);
  modal.addEventListener('click',e=>{ if(e.target===modal) closeConditionsModal(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&modal.classList.contains('open')) closeConditionsModal(); });
  modal.addEventListener('click',e=>{
    const b=e.target.closest('[data-stpreset]'); if(!b) return;
    const key=b.dataset.stpreset, p=statePresetFor(key);
    const idx=S.states.findIndex(s=>s.key===key);
    if(idx>=0) S.states.splice(idx,1); else S.states.push({id:genId('st'),name:p?p.name:key,key,dur:null});
    $('#ckCondGrid').innerHTML=conditionPresetGridHTML();
    renderCockpitExtras(); save();
  });
}
// ----- Custom Stats panel -----
// Any {t:'statformula'} effect (added on the Features tab: a free label + any formula using
// PROF/LVL/ability mods — e.g. "8+PROF+STR" for a maneuver DC, "4+LVL" for a resource pool) shown
// as its own tile. Lives behind a slim handle fixed to the left edge of the viewport rather than
// an overlay: on a wide window that's empty margin outside the centered `main` column, so opening
// it doesn't cover anything; on a narrow one it necessarily overlaps, same trade-off any edge
// panel makes. No dimming backdrop — this isn't modal, so closing is the handle or the ✕ only.
// Alongside formula tiles, any feature with its own "Stats" flag on (Features tab, next to the
// ⚔ combat flag) shows up here too — its full text, not a computed number. That's the original
// "subclass mechanics side menu" idea (e.g. Battle Master's Combat Superiority full rules text)
// for characters who just want the reference text parked somewhere, no formula required.
function csFeatures(){ return (S.features||[]).filter(f=>f.csShow); }
function customStatsPanelHTML(){
  const formulas=fxStatFormulas(), feats=csFeatures();
  if(!formulas.length && !feats.length) return '<p class="prep-note" style="margin:0">Nothing here yet.</p>';
  const formulaHTML=formulas.map(x=>`<div class="ck-customstats-tile">
    <span class="ckv-l">${esc(x.label||'Custom Stat')}</span>
    <span class="ckv-big">${fmt(fxAmount(x.n))}</span>
    <p class="prep-note" style="margin:2px 0 0">${esc(String(x.n).toUpperCase())} · ${esc(x.src)}</p>
  </div>`).join('');
  const featHTML=feats.map(f=>`<div class="ck-customstats-feat">
    <span class="ckv-l">${esc(f.title||'Feature')}</span>
    ${f.desc?`<p class="prep-note" style="margin:3px 0 0;white-space:pre-wrap">${esc(f.desc)}</p>`:''}
  </div>`).join('');
  return formulaHTML+featHTML;
}
// The handle itself gets the .open class too (not just the panel) — it slides along to the
// panel's edge and stays above it in z-index, so it's still visible and clickable as the close
// toggle instead of being covered by the now-open panel sharing its left:0 position.
function openCustomStatsPanel(){
  $('#customStatsBody').innerHTML=customStatsPanelHTML();
  $('#customStatsPanel').classList.add('open');
  $('#customStatsHandle').classList.add('open');
}
function closeCustomStatsPanel(){
  $('#customStatsPanel').classList.remove('open');
  $('#customStatsHandle').classList.remove('open');
}
// Combat-only (the handle is fixed to the viewport edge, outside any tab's own DOM, so it needs
// its own visibility rule instead of just living inside the hidden Combat tab-page) and only
// when there's actually a formula or a flagged feature to show.
function updateCustomStatsHandle(){
  const h=$('#customStatsHandle'); if(!h) return;
  const onCombat=!!($('#page-combat')&&$('#page-combat').classList.contains('active'));
  h.hidden=!onCombat||(!fxStatFormulas().length&&!csFeatures().length);
}
function wireCustomStatsPanel(){
  const handle=$('#customStatsHandle'), panel=$('#customStatsPanel');
  if(!handle||!panel) return;
  document.body.appendChild(handle);
  document.body.appendChild(panel);
  handle.addEventListener('click',()=>{
    panel.classList.contains('open') ? closeCustomStatsPanel() : openCustomStatsPanel();
  });
  $('#customStatsClose').addEventListener('click',closeCustomStatsPanel);
}
// ----- Quick View panel (right edge) -----
// Mirrors the Custom Stats handle+panel on the opposite edge, but its content is player-picked
// rather than data-driven: four optional sections (Items/Saves/Skills/Attacks), each toggled from
// the panel's own header and persisted in S.cockpit.quickRef, so a player can pin whichever
// compact reference they actually want at the table without leaving Combat or hunting through a
// zone filter mid-fight. Items = the same "Show in Combat" equipment the item zone already uses
// (reuse data-ckituse — it's delegated on document, so it works here with no new wiring); Saves/
// Skills/Attacks are computed fresh each render, the same formulas their own tabs use, and carry
// the same ability color-coding (AB_COLOR) and condition-active glow (condActive/atknudge) those
// tabs have, so this panel isn't a flatter, greyer copy of them.
function ckQuickSavesHTML(){
  return `<div class="ck-qr-grid">${ABILITIES.map(([k,label])=>{
    const b=saveTotal(k);
    const notes=fxSaveNotes(k), hot=notes.filter(fxLive);
    const advWord=n=>n.kind==='dis'?'disadvantage':'advantage';
    const tip=(hot.length?hot:notes).map(n=>`${n.src}: ${advWord(n)}${n.cond?` (${n.cond})`:''}`).join('; ');
    const hotDis=hot.length&&hot.every(n=>n.kind==='dis'), hotMix=hot.some(n=>n.kind==='dis')&&!hotDis;
    return `<div class="ck-qr-cell${hot.length?' active':''}" style="--ab-color:${AB_COLOR[k]}" title="${esc(tip)}">
      <span class="ck-qr-ic">${giHTML(AB_ICON[k])}</span>
      <span class="ck-qr-l">${esc(label)}</span><span class="ck-qr-v">${fmt(b)}</span>
      ${hot.length?`<span class="ck-qr-badge${hotDis?' dis':''}">${hotDis?'DIS':hotMix?'ADV/DIS':'ADV'}</span>`:(notes.length?'<span class="ck-qr-badge dim">★</span>':'')}
    </div>`;
  }).join('')}</div>`;
}
function ckQuickSkillsHTML(){
  // Grouped by ability (same layout the Skills tab itself uses) so a player scanning this
  // side panel mid-fight can jump straight to "all WIS skills" etc. instead of one flat A-Z
  // list. Each cell also gets a small proficiency dot (same on/exp/grant language as the
  // Skills tab's own .dot) so proficiency is visible here without opening that tab.
  return ABILITIES.filter(([abKey])=>SKILLS.some(([,,ab])=>ab===abKey)).map(([abKey,abLabel])=>{
    const cells=SKILLS.filter(([,,ab])=>ab===abKey).map(([k,label])=>{
      const man=S.skills[k]||0, g=fxSkillGrant(k), eff=Math.max(man,g);
      const b=skillTotal(k);
      const notes=fxNotes(k), hot=notes.filter(fxLive);
      const tip=hot.length?hot.map(n=>`${n.src}: ${noteBadge(k,abKey,n)}${n.cond?` (${n.cond})`:''}`).join('; '):'';
      const granted=g>man;
      let profCls=eff===2?'exp':eff===1?'on':'';
      if(granted) profCls+=' grant';
      const profTitle=(eff===2?'Expertise':eff===1?'Proficient':'Not proficient')+(granted?' (granted by a feature)':'');
      return `<div class="ck-qr-cell${hot.length?' active':''}" style="--ab-color:${AB_COLOR[abKey]}" title="${esc(tip)}">
        <span class="ck-qr-prof ${profCls}" title="${esc(profTitle)}"></span>
        <span class="ck-qr-l">${esc(label)}</span><span class="ck-qr-v">${fmt(b)}</span>
        ${hot.length?'<span class="ck-qr-badge">★</span>':''}
      </div>`;
    }).join('');
    return `<div class="ck-qr-abgroup">
      <span class="ck-qr-abgroup-title" style="--ab-color:${AB_COLOR[abKey]}">${giHTML(AB_ICON[abKey])} ${esc(abLabel)}</span>
      <div class="ck-qr-grid ck-qr-skills">${cells}</div>
    </div>`;
  }).join('');
}
function ckQuickItemsHTML(){
  const items=(S.equipment||[]).map((e,i)=>({e,i})).filter(x=>x.e.combat&&(x.e.name||'').trim());
  if(!items.length) return '<p class="prep-note" style="margin:0">No items flagged "Show in Combat" yet — flag one on the Inventory tab.</p>';
  return items.map(({e,i})=>{
    const tracked=String(e.qty??'').trim()!=='';
    const out=tracked&&num(e.qty)<=0;
    return `<div class="ck-qr-item ${out?'out':''}">
      <span class="ck-qr-item-name">${esc(e.name)}</span>
      ${tracked?`<span class="ck-qr-item-qty">×${num(e.qty)}</span>`:''}
      ${!out?`<button class="ck-quickuse" data-ckituse="${i}" title="Use one — no need to open the card">Use</button>`:''}
    </div>`;
  }).join('');
}
// Same Hit/Damage a weapon's own card shows, plus the identical read-only condition-bonus badge
// — the point of pinning Attacks here is not having to flip back to the main panel just to see it.
function ckQuickAttacksHTML(){
  const list=(S.attacks||[]).filter(a=>(a.name||'').trim());
  if(!list.length) return '<p class="prep-note" style="margin:0">No attacks yet — add one in the Attacks panel.</p>';
  return list.map(a=>{
    const c=atkSummary(a);
    const ranged=!!(c.w&&c.w.rng);
    return `<div class="ck-qr-atk ${ranged?'ranged':'melee'}">
      <span class="ck-qr-atk-name">${esc(a.name)}</span>
      <span class="ck-qr-atk-hit">${c.bonus}</span>
      <span class="ck-qr-atk-dmgwrap"><span class="ck-qr-atk-dmg">${esc(c.dmg)}</span>${atkCondBonusHTML(a)}</span>
    </div>`;
  }).join('');
}
function quickRefPanelHTML(){
  const c=ck().quickRef, secs=[];
  if(c.items) secs.push(`<div class="ck-qr-sec qr-items"><span class="ck-qr-sec-title">Items</span>${ckQuickItemsHTML()}</div>`);
  if(c.attacks) secs.push(`<div class="ck-qr-sec qr-attacks"><span class="ck-qr-sec-title">Attacks</span>${ckQuickAttacksHTML()}</div>`);
  if(c.saves) secs.push(`<div class="ck-qr-sec qr-saves"><span class="ck-qr-sec-title">Saves</span>${ckQuickSavesHTML()}</div>`);
  if(c.skills) secs.push(`<div class="ck-qr-sec qr-skills"><span class="ck-qr-sec-title">Skills</span>${ckQuickSkillsHTML()}</div>`);
  return secs.length ? secs.join('') : '<p class="prep-note" style="margin:0">Nothing shown — tap Items, Attacks, Saves, or Skills above to pin them here.</p>';
}
function syncQuickRefToggles(){
  const c=ck().quickRef;
  $$('#quickRefToggles [data-qrtoggle]').forEach(b=>b.classList.toggle('on',!!c[b.dataset.qrtoggle]));
}
function openQuickRefPanel(){
  syncQuickRefToggles();
  $('#quickRefBody').innerHTML=quickRefPanelHTML();
  $('#quickRefPanel').classList.add('open');
  $('#quickRefHandle').classList.add('open');
}
function closeQuickRefPanel(){
  $('#quickRefPanel').classList.remove('open');
  $('#quickRefHandle').classList.remove('open');
}
// Combat-only, same as the Custom Stats handle — but always shown there (not data-gated), since
// this panel is a general-purpose utility the player opts into rather than something that only
// makes sense once specific data exists.
function updateQuickRefHandle(){
  const h=$('#quickRefHandle'); if(!h) return;
  const onCombat=!!($('#page-combat')&&$('#page-combat').classList.contains('active'));
  h.hidden=!onCombat;
}
function wireQuickRefPanel(){
  const handle=$('#quickRefHandle'), panel=$('#quickRefPanel');
  if(!handle||!panel) return;
  document.body.appendChild(handle);
  document.body.appendChild(panel);
  handle.addEventListener('click',()=>{
    panel.classList.contains('open') ? closeQuickRefPanel() : openQuickRefPanel();
  });
  $('#quickRefClose').addEventListener('click',closeQuickRefPanel);
  $('#quickRefToggles').addEventListener('click',e=>{
    const b=e.target.closest('[data-qrtoggle]'); if(!b) return;
    const c=ck().quickRef;
    c[b.dataset.qrtoggle]=!c[b.dataset.qrtoggle];
    syncQuickRefToggles();
    $('#quickRefBody').innerHTML=quickRefPanelHTML();
    save();
  });
}
// Concentration banner, state chips, ★ reminders feed, rules drawer. Concentration/top-states/
// full-states-list each render into every instance found (Combat's HUD + reference zone, and
// Overview's identity banner + states card) — same data, several homes.
function renderCockpitExtras(){
  if(!$('#ckCards')) return;
  ck();
  // Active Conditions changed (add/remove any state) — refresh everything a condition can make
  // "light up" (condActive) or unlock (activeLinkedBuffs): save/skill ★ reminders on their own
  // tabs, the Attacks panel's condition nudges, and the "Do Something" grid's own attack cards
  // (renderCockpitCards — its sub-line carries the same nudge and goes stale otherwise, since
  // this function doesn't rebuild #ckCards on its own). recalc() is what refreshes the Speed HUD's
  // Restrained/Grappled/Prone note (activeSpeedNotes()) — without it here, that note only caught
  // up the next time something unrelated triggered a recalc.
  renderSaves(); renderSkills(); renderAttacks(); renderCockpitCards(); recalc();
  const concHtml = S.concentration
    ? `◉ Concentrating: <b>${esc(S.concentration.name)}</b> <button data-ckconcdrop title="Drop concentration">✕</button><span class="ck-conc-tip">CON save when you take damage — DC 10 or half the damage, whichever is higher</span>`
    : '';
  // Combat shows it as a chip in the conditions row, alongside the other "what's on me right now"
  // states (it used to sit inside the HP/AC strip); Overview keeps its inline line.
  const concChip = S.concentration
    ? `<span class="ck-conc-main"><span class="ck-conc-lbl">Concentrating</span><b>${esc(S.concentration.name)}</b><button data-ckconcdrop title="Drop concentration" aria-label="Drop concentration">✕</button></span><span class="ck-conc-tip">Taking damage: CON save, DC 10 or half the damage (whichever is higher)</span>`
    : '';
  $$('.ck-conc').forEach(el=>el.innerHTML=el.classList.contains('ck-conc-chip')?concChip:concHtml);
  const abChips=ABILITIES.filter(([k])=>tempAbilityDelta(k)).map(([k])=>
    `<span class="ck-state ${tempAbilityDelta(k)<0?'down':'up'}" title="Temporary adjustment — clear it from the Ability Scores card on Overview">${giHTML(AB_ICON[k])} ${k.toUpperCase()} ${fmt(tempAbilityDelta(k))}</span>`);
  const onChips=S.features.map((f,i)=>f.toggle&&f.on&&(f.title||'').trim()
    ? `<button type="button" class="ck-state tg${featHasSide(f)&&f.sideOff?' noside':''}" data-feattoggle="${i}" title="Active — tap to switch off">◉ ${esc(f.title)}</button>`:'').filter(Boolean);
  const topHtml=[...abChips,...onChips,...S.states.map(s=>{
    const p=s.key?statePresetFor(s.key):null;
    const durTag=s.dur!=null?` ${s.dur}`:'';
    return `<span class="ck-state ${p?(p.bad?'bad':'buff'):''}">${esc(s.name)}${durTag}</span>`;
  })].join('');
  $$('.ck-topstates').forEach(el=>el.innerHTML=topHtml);
  const listHtml = S.states.length
    ? S.states.map(s=>{
        const p=s.key?statePresetFor(s.key):null;
        const open=CK_STATE_OPEN.has(s.id);
        const durHtml = s.dur!=null
          ? `<span class="ck-cond-dur"><button data-stdur="${s.id}:-1" title="1 round passed">−</button><b>${s.dur}</b><button data-stdur="${s.id}:1" title="Add a round back">+</button></span>`
          : `<button class="ck-cond-adddur" data-stdur="${s.id}:set" title="Track a round countdown">+dur</button>`;
        return `<span class="ck-cond-chip ${p?(p.bad?'bad':'buff'):'custom'} ${s.dur===0?'expiring':''} ${open?'open':''}" data-sttoggle="${s.id}">
          <span class="ck-cond-main">
            <span class="ck-cond-name">${esc(s.name)}</span>
            ${durHtml}
            <button class="ck-cond-del" data-stdel="${s.id}" title="Remove">✕</button>
          </span>
          ${p&&p.blurb?`<span class="ck-cond-blurb">${esc(p.blurb)}</span>`:''}
        </span>`;
      }).join('')
    : (S.concentration?'':'<p class="prep-note" style="margin:0">Nothing active — tap + Add to pick a condition.</p>');
  $$('.ck-states-list').forEach(el=>el.innerHTML=listHtml);
  // Active-condition reminders float to the top and glow (condActive) — the whole point of this
  // feed during a fight is "what applies to me right now", not just "what could ever apply".
  const rems=allFx().filter(x=>x.t==='statnote'||x.t==='savenote')
    .sort((a,b)=>fxLive(b)-fxLive(a));
  $('#ckRems').innerHTML = rems.length
    ? rems.map(r=>{
        const active=fxLive(r), cls=(active?' active':'')+(r.kind==='dis'?' dis':'');
        if(r.t==='savenote') return `<div class="ck-rem${cls}">★ ${esc(r.src)} — ${AB_NAMES[r.ab]||r.ab} save <b>${r.kind==='dis'?'disadvantage':'advantage'}</b>${r.cond?`<span class="ck-rem-cond">${esc(r.cond)}</span>`:''}</div>`;
        const amt=(r.n!=null&&String(r.n).trim()!=='')?` <b>${fmt(fxAmount(r.n))}</b>`:'';
        return `<div class="ck-rem${cls}">★ ${esc(r.src)} — ${FX_STATS[r.stat]||r.stat}${amt}${r.cond?`<span class="ck-rem-cond">${esc(r.cond)}</span>`:''}</div>`;
      }).join('')
    : '<p class="prep-note" style="margin:0">★ Stat and save reminders you add on the Features tab show up here too.</p>';
  updateCustomStatsHandle();
  const csPanel=$('#customStatsPanel');
  if(csPanel&&csPanel.classList.contains('open')) $('#customStatsBody').innerHTML=customStatsPanelHTML();
  updateQuickRefHandle();
  const qrPanel=$('#quickRefPanel');
  if(qrPanel&&qrPanel.classList.contains('open')) $('#quickRefBody').innerHTML=quickRefPanelHTML();
  const rulesBox=$('#ckRules');
  if(rulesBox && typeof RULES_DB!=='undefined'){
    rulesBox.innerHTML=RULES_DB.map((sec,si)=>{
      const open=CK_RULES_OPEN.has(si);
      return `<div class="ck-rsec ${open?'open':''}">
        <button class="ck-rsec-head" data-ckrsec="${si}">${open?'▾':'▸'} ${esc(sec.s)}</button>
        ${open?`<div class="ck-rsec-body">${sec.items.map(([n,d])=>`<div class="ck-rule"><b>${esc(n)}.</b> ${esc(d)}</div>`).join('')}</div>`:''}
      </div>`;
    }).join('');
  }
}
// Kept name: every existing call site (rests, fxRefresh, tab switch, level-up) now refreshes
// the whole cockpit through this.
function renderCombatFeatures(){ renderCockpitCards(); renderCockpitExtras(); }
function wireCombatFeatures(){
  const box=$('#ckCards'); if(!box) return;
  const refresh=()=>{ renderCombatFeatures(); save(); };
  // Delegated on the whole document, not just #page-combat: several of these controls (state
  // delete, drop-concentration, slot pips) are now mirrored onto Overview's identity banner and
  // right column too, via the same data-ck*/data-stdel attributes.
  document.addEventListener('click',e=>{
    const t=e.target;
    const slot=t.closest('[data-ckslot]');
    if(slot){ const [L,k]=slot.dataset.ckslot.split('.').map(Number);
      const lv=S.spellLevels[L], prevUsed=lv.used, spending=k>=lv.used;
      lv.used=spending?k+1:k;
      // A circle tapped on a spell's own card is a cast of THAT spell — same as its "Cast with slot"
      // button: a concentration spell becomes what you're concentrating on, with the same Undo.
      // Un-marking a circle never touches concentration; plain slot trackers carry no spell key.
      const sp=spending&&slot.dataset.ckslotspell?ckRef(slot.dataset.ckslotspell):null;
      if(sp&&spellIsConc(sp)){
        const prevConc=S.concentration;
        S.concentration={name:sp.name};
        CK_UNDO={msg:`Cast ${sp.name} — spent a ${ordinalLevel(L)}-level slot.`,slot:L,prevUsed,prevConc};
        renderSpellLevels(); renderCombatFeatures(); save(); return;
      }
      renderSpellLevels(); save(); return; }
    const use=t.closest('[data-ckuse]');
    if(use){ const [gi,k]=use.dataset.ckuse.split('.').map(Number);
      const f=S.features[gi]; if(!f) return;
      f.usesUsed=(k<num(f.usesUsed))?k:k+1; refresh(); return; }
    const cpip=t.closest('[data-ccpip]');
    if(cpip){ const [i,k]=cpip.dataset.ccpip.split('.').map(Number);
      const cc=S.customCards[i]; cc.usesUsed=(k<num(cc.usesUsed))?k:k+1; refresh(); return; }
    const cast=t.closest('[data-ckcast]');
    if(cast){ const raw=cast.dataset.ckcast; // "sp:L.i:k"
      const cut=raw.lastIndexOf(':');
      const fullKey=raw.slice(0,cut), k=+raw.slice(cut+1);
      const sp=ckRef(fullKey); if(!sp) return;
      S.spellLevels[k].used=Math.min(S.spellLevels[k].total,S.spellLevels[k].used+1);
      const prevConc=S.concentration;
      if(spellIsConc(sp)) S.concentration={name:sp.name};
      CK_UNDO={msg:`Cast ${sp.name} — spent a ${ordinalLevel(k)}-level slot.`,slot:k,prevConc};
      renderSpellLevels(); renderCombatFeatures(); save(); return; }
    const ituse=t.closest('[data-ckituse]');
    if(ituse){ const i=+ituse.dataset.ckituse, e=S.equipment[i]; if(!e) return;
      if(String(e.qty??'').trim()===''){ // untracked — nothing to count down
        CK_UNDO={msg:`Used ${e.name}.`,itemIdx:null,noop:true};
        renderCombatFeatures(); return; }
      e.qty=String(Math.max(0,num(e.qty)-1));
      CK_UNDO={msg:`Used ${e.name} — ${num(e.qty)} left.`,itemIdx:i};
      renderEquipment(); renderCombatFeatures(); save(); return; }
    if(t.closest('[data-ckundo]')){
      if(CK_UNDO){
        if(CK_UNDO.noop){ CK_UNDO=null; renderCockpitCards(); return; }
        if(CK_UNDO.itemIdx!=null){
          const e=S.equipment[CK_UNDO.itemIdx];
          if(e) e.qty=String(num(e.qty)+1);
          CK_UNDO=null;
          renderEquipment(); renderCombatFeatures(); save();
        }else{
          const lv=S.spellLevels[CK_UNDO.slot]; lv.used=CK_UNDO.prevUsed!=null?CK_UNDO.prevUsed:Math.max(0,lv.used-1);
          S.concentration=CK_UNDO.prevConc||null; CK_UNDO=null;
          renderSpellLevels(); renderCombatFeatures(); save();
        }
      } return; }
    if(t.closest('[data-ckundox]')){ CK_UNDO=null; renderCockpitCards(); return; }
    const plan=t.closest('[data-ckplan]');
    if(plan){ const key=plan.dataset.ckplan;
      const c=cockpitCards().find(x=>x.key===key);
      // Seeded from the card's current type, then independent — editing this step later never
      // touches the card, or any other step that happens to reference the same card.
      ckPlan().steps.push({key,name:c?c.name:key,type:c?c.type:'action'});
      CK_PLAN_OPEN.clear();
      renderCockpitPlan(); save(); return; }
    const pdel=t.closest('[data-plandel]');
    if(pdel){ ckPlan().steps.splice(+pdel.dataset.plandel,1); CK_PLAN_OPEN.clear(); renderCockpitPlan(); save(); return; }
    if(t.closest('#ckPlanRenameBtn')){
      CK_PLAN_RENAME=!CK_PLAN_RENAME; CK_PLAN_RENAME_FOCUS=CK_PLAN_RENAME;
      renderCockpitPlan(); return; }
    if(t.closest('#ckPlanAddBtn')){
      ck(); S.turnPlans.push({name:'Plan '+(S.turnPlans.length+1),steps:[]});
      S.turnPlanIdx=S.turnPlans.length-1; CK_PLAN_OPEN.clear(); CK_PLAN_RENAME=false;
      renderCockpitPlan(); save(); return; }
    if(t.closest('#ckPlanDelBtn')){
      if(S.turnPlans.length>1){
        const di=num(S.turnPlanIdx), p=S.turnPlans[di];
        const what=`Delete plan "${p.name||'Plan '+(di+1)}"${p.steps.length?` and its ${p.steps.length} step${p.steps.length>1?'s':''}`:''}?`;
        uiConfirm(what,{title:'Delete plan',ok:'Delete',danger:true}).then(ok=>{
          if(!ok) return;
          S.turnPlans.splice(di,1);
          if(num(S.turnPlanIdx)>=di) S.turnPlanIdx=Math.max(0,num(S.turnPlanIdx)-1);
          CK_PLAN_OPEN.clear(); CK_PLAN_RENAME=false;
          renderCockpitPlan(); save();
        }); } return; }
    const pin=t.closest('[data-ckpin]');
    if(pin){ const c=ck(), key=pin.dataset.ckpin;
      c.pins=c.pins.includes(key)?c.pins.filter(x=>x!==key):[...c.pins,key]; refresh(); return; }
    const tt=t.closest('[data-cktoggletype]');
    if(tt){ const [key,val]=tt.dataset.cktoggletype.split('::');
      const obj=ckRef(key); const card=cockpitCards().find(x=>x.key===key);
      if(!obj||!card) return;
      const cur=card.types;
      if(cur.includes(val)){ if(cur.length<=1) return; obj.actionTypes=cur.filter(x=>x!==val); } // always keep at least one tag
      else obj.actionTypes=[...cur,val];
      refresh(); return; }
    const st=t.closest('[data-ckstept]');
    if(st){ const [idx,val]=st.dataset.ckstept.split('::');
      const step=ckPlan().steps[+idx]; if(!step) return;
      step.type=val; renderCockpitPlan(); save(); return; }
    const del=t.closest('[data-ccdel]');
    if(del){ uiConfirm('Delete this custom card?',{title:'Delete card',ok:'Delete',danger:true}).then(ok=>{
        if(!ok) return;
        S.customCards.splice(+del.dataset.ccdel,1); closeCkPop(); refresh();
      }); return; }
    const zone=t.closest('[data-ckzone]');
    if(zone){ const cc=ck(), z=zone.dataset.ckzone;
      cc.hiddenZones=cc.hiddenZones.includes(z)?cc.hiddenZones.filter(x=>x!==z):[...cc.hiddenZones,z];
      renderCockpitCards(); save(); return; }
    const rsec=t.closest('[data-ckrsec]');
    if(rsec){ const si=+rsec.dataset.ckrsec;
      CK_RULES_OPEN.has(si)?CK_RULES_OPEN.delete(si):CK_RULES_OPEN.add(si);
      renderCockpitExtras(); return; }
    if(t.closest('[data-ckconcdrop]')){ S.concentration=null; renderCockpitExtras(); save(); return; }
    const sdel=t.closest('[data-stdel]');
    if(sdel){
      const idx=S.states.findIndex(s=>s.id===sdel.dataset.stdel);
      if(idx>=0) S.states.splice(idx,1);
      renderCockpitExtras(); save(); return; }
    const sdur=t.closest('[data-stdur]');
    if(sdur){
      const [id,op]=sdur.dataset.stdur.split(':'); const st=S.states.find(s=>s.id===id); if(!st) return;
      if(op==='set') st.dur=3; else st.dur=Math.max(0,num(st.dur)+ +op);
      renderCockpitExtras(); save(); return; }
    const stoggle=t.closest('[data-sttoggle]');
    if(stoggle){
      const id=stoggle.dataset.sttoggle;
      CK_STATE_OPEN.has(id)?CK_STATE_OPEN.delete(id):CK_STATE_OPEN.add(id);
      renderCockpitExtras(); return; }
    if(t.closest('[data-ckpopclose]')){ closeCkPop(); return; }
    // Card tap opens its detail popover — but not when the tap landed on a control already
    // handled above, or inside the popover itself (accidental scroll-taps on a tablet shouldn't
    // slam it shut). This has to run after every specific data-ck* handler, not before: it matches
    // any click inside a [data-planstep] too, so checking it first swallowed clicks meant for the
    // pin/type-tag/condition controls that live inside an open turn-plan step.
    if(t.closest('input,select,textarea,button,a,.pips,.ck-body')) return;
    const cardEl=t.closest('[data-ckopen]');
    if(cardEl){ const key=cardEl.dataset.ckopen;
      CK_OPEN_KEY===key ? closeCkPop() : openCkPop(key);
      return; }
    const pstep=t.closest('[data-planstep]');
    if(pstep){ const i=+pstep.dataset.planstep;
      CK_PLAN_OPEN.has(i)?CK_PLAN_OPEN.delete(i):CK_PLAN_OPEN.add(i);
      renderCockpitPlan(); return; }
    // Anything else — clicked elsewhere on the page — dismisses an open popover, same as tapping
    // outside any other floating panel in the app.
    if(CK_OPEN_KEY && !t.closest('.ck-pop')) closeCkPop();
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && CK_OPEN_KEY) closeCkPop(); });
  // Typing fields save without re-rendering (keeps focus); selects re-render (they re-sort).
  const ckInput=e=>{
    const t=e.target;
    if(t.dataset.cktplname!=null){ ckPlan().name=t.value; save(); return; }
    if(t.dataset.plannote!=null){ const p=ckPlan().steps[+t.dataset.plannote]; if(p){p.note=t.value; save();} return; }
    if(t.dataset.ckroll!=null){ const a=S.attacks[+t.dataset.ckroll];
      if(a){ a.rolled=t.value; recalc(); save(); } return; }
    if(t.dataset.ckcond!=null){ const o=ckRef(t.dataset.ckcond); if(o){o.cond=t.value; save();} return; }
    if(t.dataset.cct!=null){ S.customCards[+t.dataset.cct].title=t.value; save(); return; }
    if(t.dataset.ccb!=null){ S.customCards[+t.dataset.ccb].body=t.value; save(); return; }
    if(t.dataset.ccu!=null){ const cc=S.customCards[+t.dataset.ccu];
      cc.usesMax=Math.max(0,num(t.value)); cc.usesUsed=Math.min(num(cc.usesUsed),cc.usesMax); save(); return; }
  };
  $('#page-combat').addEventListener('input',ckInput);
  // The card detail is a modal under <body> (see openCkPop), outside #page-combat — its condition
  // and custom-card fields need the same typing handler.
  ckPopBg().addEventListener('input',ckInput);
  $('#ckAddCustom').addEventListener('click',()=>{
    ck(); S.customCards.push({title:'',body:'',actionTypes:['action'],cond:'',usesMax:0,usesUsed:0});
    const key='cc:'+(S.customCards.length-1);
    renderCockpitCards(); save();
    openCkPop(key);
  });
  // Collapsing Turn Plan to a slim tab hands its width back to "Do Something" — a wide screen
  // has room for a card grid many columns deep, and Turn Plan doesn't need to compete with it
  // once a turn is scripted. Dragging a card in still needs the panel open (it's the drop
  // target), but the ⤵ button on every card adds to the plan regardless — collapsing never
  // removes a way to build a turn, just the one that needs the panel visible.
  $('#ckPlanCollapseBtn').addEventListener('click',()=>{ ck().planCollapsed=true; renderCockpitPlan(); save(); });
  $('#ckPlanCollapsedTab').addEventListener('click',()=>{ ck().planCollapsed=false; renderCockpitPlan(); save(); });
  $('#ckPlanWizard').addEventListener('click',openTurnWizard);
  $('#ckPlanClear').addEventListener('click',()=>{
    const n=ckPlan().steps.length;
    const go=()=>{ ckPlan().steps=[]; CK_PLAN_OPEN.clear(); renderCockpitPlan(); save(); };
    if(!n) return go();
    uiConfirm(`Clear all ${n} step${n>1?'s':''} from "${ckPlan().name}"?`,{title:'Clear plan',ok:'Clear',danger:true})
      .then(ok=>{ if(ok) go(); });
  });
  initCkDrag();
  wireCkSearch();
  $('#ckSpellsToggle').addEventListener('click',()=>{ ck().showAllSpells=!ck().showAllSpells; renderCockpitCards(); save(); });
  // Same add-a-state control lives on both Combat and Overview (#ckState*/#ovState*) — one
  // little wiring helper instead of duplicating the click+Enter logic per instance.
  const wireStateAdd=(inId,btnId)=>{
    const inp=$(inId), btn=$(btnId); if(!inp||!btn) return;
    btn.addEventListener('click',()=>{
      const v=inp.value.trim(); if(!v) return;
      ck();
      const preset=STATE_PRESETS.find(p=>p.name.toLowerCase()===v.toLowerCase());
      S.states.push({id:genId('st'),name:v,key:preset?preset.key:'',dur:null});
      inp.value='';
      renderCockpitExtras(); save();
    });
    inp.addEventListener('keydown',e=>{ if(e.key==='Enter') btn.click(); });
  };
  wireStateAdd('#ckStateInDrawer','#ckStateAddDrawer');
  wireStateAdd('#ovStateIn','#ovStateAdd');
  // Death saves stay out of sight while you're up; the header is always tappable to peek.
  $('#ckDeathHead').addEventListener('click',()=>{
    ck().showDeath=!ck().showDeath; recalc(); save();
  });
  $('#ckAtkHead').addEventListener('click',()=>{
    ck().atkOpen=!ck().atkOpen;
    $('#ckAtkPanel').classList.toggle('open',ck().atkOpen);
  });
  $('#ckAtkPanel').classList.toggle('open',!!ck().atkOpen);
}

// Free-text filter over the "Do Something" grid — same live-search pattern as the equipment
// pack's #packSearch: a static input outside the regenerated grid, so typing never fights a
// re-render for focus.
function wireCkSearch(){
  const input=$('#ckSearch'); if(!input||input._ckSearchInit) return; input._ckSearchInit=true;
  input.addEventListener('input',()=>{ CK_SEARCH=input.value; renderCockpitCards(); });
}
// ----- Cockpit drag & drop (Pointer Events) -----
// Native HTML5 drag/drop (dragstart/dragover/drop) never fires from a touch gesture on a
// tablet — the exact device this screen is built for — so a drag-only "add to plan" or
// "reorder steps" gesture would silently be mouse-only. Pointer Events fire identically for
// mouse, touch and pen, so one implementation covers every device. Only the ⠿ handle starts a
// drag (not the whole card/step), so tapping a card to open it or tapping a field never gets
// mistaken for a drag-in-progress. Tap-to-add (⤵) still works untouched as the one-hand
// alternative — this only replaces precise placement and reordering.
function initCkDrag(){
  const root=$('#page-combat'); if(!root||root._ckDragInit) return; root._ckDragInit=true;
  let drag=null; // {kind:'card'|'step', key|idx, stepEl, ghost, dropIndex}

  function planBox(){ return $('#ckPlan'); }
  function stepEls(box){ return [...box.querySelectorAll(':scope > [data-planstep]')].filter(el=>el!==(drag&&drag.stepEl)); }
  function makeGhost(x,y,label){
    const g=document.createElement('div');
    g.className='ck-drag-ghost';
    g.textContent=label;
    g.style.left=x+'px'; g.style.top=y+'px';
    document.body.appendChild(g);
    return g;
  }
  function clearIndicator(){ const n=root.querySelector('.ck-drop-indicator'); if(n) n.remove(); }
  function showIndicatorAt(box,index){
    clearIndicator();
    const line=document.createElement('div');
    line.className='ck-drop-indicator';
    const steps=stepEls(box);
    if(index>=steps.length) box.appendChild(line); else box.insertBefore(line,steps[index]);
  }
  function indexAtPoint(box,clientY){
    const steps=stepEls(box);
    for(let i=0;i<steps.length;i++){
      const r=steps[i].getBoundingClientRect();
      if(clientY<r.top+r.height/2) return i;
    }
    return steps.length;
  }
  function autoScroll(box,clientY){
    const r=box.getBoundingClientRect(), edge=32;
    if(clientY<r.top+edge) box.scrollTop-=16;
    else if(clientY>r.bottom-edge) box.scrollTop+=16;
  }
  function onMove(e){
    if(!drag) return;
    e.preventDefault();
    const p=e.touches?e.touches[0]:e;
    drag.ghost.style.left=(p.clientX+14)+'px';
    drag.ghost.style.top=(p.clientY+10)+'px';
    const box=planBox(); if(!box) return;
    const r=box.getBoundingClientRect();
    const inside=p.clientX>=r.left&&p.clientX<=r.right&&p.clientY>=r.top&&p.clientY<=r.bottom;
    box.classList.toggle('ck-plan-drophover',inside);
    if(inside){
      const idx=indexAtPoint(box,p.clientY);
      drag.dropIndex=idx;
      showIndicatorAt(box,idx);
      autoScroll(box,p.clientY);
    }else{
      drag.dropIndex=null; clearIndicator();
    }
  }
  function endDrag(commit){
    if(!drag) return;
    document.removeEventListener('pointermove',onMove);
    document.removeEventListener('pointerup',onUp);
    document.removeEventListener('pointercancel',onCancel);
    drag.ghost.remove();
    clearIndicator();
    const box=planBox(); if(box) box.classList.remove('ck-plan-drophover');
    if(drag.stepEl) drag.stepEl.classList.remove('ck-dragging-source');
    if(commit && drag.dropIndex!=null){
      ck();
      const steps=ckPlan().steps;
      if(drag.kind==='card'){
        const c=cockpitCards().find(x=>x.key===drag.key);
        steps.splice(drag.dropIndex,0,{key:drag.key,name:c?c.name:drag.key,type:c?c.type:'action'});
      }else{
        // dropIndex already came from indexAtPoint(), which measures against the step list
        // with the dragged step filtered out — so it's already the correct target index in
        // the post-removal array. No further shifting needed (that was double-correcting and
        // could cancel out entirely, e.g. swapping 2 steps appeared to do nothing).
        const [moved]=steps.splice(drag.idx,1);
        steps.splice(drag.dropIndex,0,moved);
      }
      CK_PLAN_OPEN.clear();
      renderCockpitPlan(); save();
    }
    drag=null;
  }
  function onUp(){ endDrag(true); }
  function onCancel(){ endDrag(false); }

  root.addEventListener('pointerdown',e=>{
    const handle=e.target.closest('[data-ckdraghandle]'); if(!handle) return;
    const cardEl=handle.closest('[data-ckdrag]');
    const stepEl=handle.closest('[data-planstep]');
    if(!cardEl && !stepEl) return;
    e.preventDefault();
    const p=e.touches?e.touches[0]:e;
    if(cardEl){
      const key=cardEl.dataset.ckdrag;
      const c=cockpitCards().find(x=>x.key===key);
      drag={kind:'card',key,dropIndex:null,ghost:makeGhost(p.clientX+14,p.clientY+10,(c?c.name:'Card'))};
    }else{
      const idx=+stepEl.dataset.planstep;
      const name=stepEl.querySelector('.ck-ps-name')?.textContent||'Step';
      stepEl.classList.add('ck-dragging-source');
      drag={kind:'step',idx,stepEl,dropIndex:null,ghost:makeGhost(p.clientX+14,p.clientY+10,name)};
    }
    document.addEventListener('pointermove',onMove,{passive:false});
    document.addEventListener('pointerup',onUp);
    document.addEventListener('pointercancel',onCancel);
  });
}

// Build a S.features entry from a FEATURE_LIB entry — shared by the class-feature/feat search
// below and the Level-Up "Feat" picker further down, so both produce identically-wired entries
// (uses, usesScale, the Tough-scales-with-level special case) instead of the two drifting apart.
function libEntryToFeature(ent,source){
  let fx=(ent.fx||[]).map(x=>({...x}));
  if(ent.n==='Tough') fx=[{t:'stat',stat:'hpmax',n:2*Math.max(1,num(S.level))}];
  const usesScale=ent.usesScale||'';
  let usesMax = usesScale ? usesScaleValue(usesScale,ent.usesScaleBonus) : (ent.usesMax||0);
  // Superiority dice: 4 at 3rd level, 5 at 7th, 6 at 15th — a level-breakpoint table, not a
  // formula usesScale can express. Same one-time-at-pick convenience as Tough/Dwarven Toughness
  // above; bump the uses count by hand on the Features tab after a level-up past 7th/15th.
  if(ent.n==='Combat Superiority') usesMax = num(S.level)>=15?6:num(S.level)>=7?5:4;
  // Feats carry no real level in the library (every entry is l:0, just a placeholder) — the level
  // actually taken lives on source.asiLevel instead, set by the level-up flow that called us.
  // Class/subclass entries DO carry a real level (when this feature unlocks), so use that.
  const levelAt = source.kind==='feat'
    ? (source.asiLevel!=null ? num(source.asiLevel) : null)
    : (ent.l!=null && ent.l!=='' ? num(ent.l) : null);
  const feat={title:ent.n,desc:ent.d,fx,combat:!!ent.combat,actionType:ent.actionType||'',usesMax,usesPer:ent.usesPer||'short',usesUsed:0,usesScale,usesScaleBonus:ent.usesScaleBonus||0,levelAt,source};
  // Switchable entries start switched off; `ends` says which rest switches them back off.
  if(ent.toggle){ feat.toggle=true; feat.on=false; if(ent.ends) feat.toggleEnds=ent.ends; }
  return feat;
}
// Same job for RACE_LIB entries — shared by the race-trait search box below and the heritage
// auto-grant (syncGrantedFeatures), so a trait added either way comes out identically wired.
function raceEntryToFeature(ent,source){
  // deep-copy effects; Dwarven Toughness scales with current level
  let fx=(ent.fx||[]).map(x=>({...x}));
  if(ent.n==='Dwarven Toughness (Hill Dwarf)') fx=[{t:'stat',stat:'hpmax',n:Math.max(1,num(S.level))}];
  // Traits like Orc's Adrenaline Rush (proficiency) or a CHA/WIS/etc-scaled one carry usesScale
  // so their max uses stay synced to that stat automatically as you level up.
  const usesScale=ent.usesScale||'';
  const usesMax = usesScale ? usesScaleValue(usesScale,ent.usesScaleBonus) : (ent.usesMax||0);
  // Most race traits are granted at creation (no `l` field, so this defaults to 1); a handful
  // (e.g. Tiefling/Drow's later-tier spell-like traits) carry a real `l` and unlock at that level,
  // same convention as libEntryToFeature's class-feature levelAt.
  const levelAt = ent.l!=null && ent.l!=='' ? num(ent.l) : 1;
  return {title:ent.n,desc:ent.d,fx,combat:!!ent.combat,usesMax,usesPer:ent.usesPer||'short',usesUsed:0,usesScale,usesScaleBonus:ent.usesScaleBonus||0,levelAt,source};
}
// Same job for BACKGROUND_LIB entries — no level-scaling special case exists for any background.
function backgroundEntryToFeature(ent,source){
  const fx=(ent.fx||[]).map(x=>({...x}));
  const usesScale=ent.usesScale||'';
  const usesMax = usesScale ? usesScaleValue(usesScale,ent.usesScaleBonus) : (ent.usesMax||0);
  // Same as race traits: backgrounds are picked at creation, not gained at a later level.
  return {title:ent.n,desc:ent.d,fx,combat:!!ent.combat,usesMax,usesPer:ent.usesPer||'short',usesUsed:0,usesScale,usesScaleBonus:ent.usesScaleBonus||0,levelAt:1,source};
}
// ----- Feature library: searchable instead of one giant native <select> (a lot of options) -----
// Both search boxes used to list the entire library — all twelve classes, every subclass, every
// heritage — no matter who you were playing, so finding your own Channel Divinity meant scrolling
// past eleven other classes' features. They now default to "yours": your class, your subclass,
// your heritage, capped at your level, plus feats (which anyone can take). The scope button flips
// back to the full list for multiclassing, homebrew, or just browsing.
let LIB_SCOPE_MINE=true;
function libEntryIsMine(e){
  const c=CLASSES[S.classId];
  if(e.g==='Feats') return true;
  if(!c) return false;
  const own = e.g===c.name || (S.subclass && e.g===c.name+' — '+S.subclass);
  return own && num(e.l)<=num(S.level);
}
function raceEntryIsMine(e){
  const ri=raceInfo(); if(!ri) return false;
  return e.g===ri.r.name && raceTraitApplies(e.n,(ri.sub&&ri.sub.name)||'');
}
function backgroundEntryIsMine(e){
  const bg=BACKGROUNDS[S.backgroundId]; return !!bg && e.g===bg.name;
}
function renderLibScope(){
  const b=$('#libScope'); if(!b) return;
  b.textContent=LIB_SCOPE_MINE?'⌾ Mine only':'◎ Whole library';
  b.classList.toggle('on',LIB_SCOPE_MINE);
}
function wireLibScope(){
  renderLibScope();
  $('#libScope')?.addEventListener('click',()=>{
    LIB_SCOPE_MINE=!LIB_SCOPE_MINE;
    renderLibScope();
    // Repaint whichever list is open so the change is visible immediately.
    $('#libSearch')?.dispatchEvent(new Event('input',{bubbles:true}));
    $('#raceSearch')?.dispatchEvent(new Event('input',{bubbles:true}));
    $('#backgroundSearch')?.dispatchEvent(new Event('input',{bubbles:true}));
  });
}
function wireLibrary(){
  const input=$('#libSearch'), panel=$('#libResults');
  const groupsOrder=[...new Set(FEATURE_LIB.map(e=>e.g))];
  const matches=(e,q)=>!q || srch(e.n).includes(q) || srch(e.g).includes(q) || srch(e.d||'').includes(q);
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const items=FEATURE_LIB.map((e,idx)=>({...e,idx}))
      .filter(e=>(!LIB_SCOPE_MINE||libEntryIsMine(e))&&matches(e,q));
    if(!items.length){
      panel.innerHTML=`<div class="empty">No matches${LIB_SCOPE_MINE?' — "Mine only" is on, tap it to search the whole library':''}</div>`;
      return;
    }
    panel.innerHTML=groupsOrder.map(g=>{
      const inGroup=items.filter(e=>e.g===g);
      if(!inGroup.length) return '';
      return `<div class="grp">${esc(g)}</div>`+
        inGroup.map(e=>`<div class="item" data-libidx="${e.idx}">${e.combat?'⚔ ':''}${e.l?e.l+' · ':''}${esc(e.n)}<small>${esc(e.d||'')}</small></div>`).join('');
    }).join('');
  }
  const open=()=>{ renderResults(); panel.classList.add('open'); };
  const close=()=>panel.classList.remove('open');
  input.addEventListener('focus',open);
  input.addEventListener('input',open);
  panel.addEventListener('click',e=>{
    const item=e.target.closest('[data-libidx]'); if(!item) return;
    const ent=FEATURE_LIB[+item.dataset.libidx];
    // "smart" add: library entries already know if they're combat-relevant and how many uses per rest,
    // so a feature like Action Surge shows up on the Combat tab immediately, no manual setup needed.
    // A few carry usesScale (proficiency bonus or an ability mod, e.g. Bardic Inspiration = CHA)
    // so their max stays synced automatically as you level up or raise that ability.
    // Tag where this came from — class feature vs. feat — so the card can wear its source
    // as a colored wax seal instead of every feature looking identical.
    // "Cleric — Life Domain" groups are subclass features and get their own source kind, so a
    // subclass card is distinguishable from a base-class one instead of both reading as "class".
    const isSub=ent.g.includes(' — ');
    const source = ent.g==='Feats' ? {kind:'feat'}
      : {kind:isSub?'subclass':'class',classId:classIdFromGroupName(ent.g),className:ent.g,
         ...(isSub?{subclassName:ent.g.split(' — ')[1]}:{})};
    S.features.push(libEntryToFeature(ent,source));
    input.value=''; close();
    fxRefresh();
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('#libSearch') && !e.target.closest('#libResults')) close();
  });
}
// ----- Race traits: its own search box next to the class-feature library, same pick pattern -----
function wireRaceLibrary(){
  const input=$('#raceSearch'), panel=$('#raceResults'); if(!input) return;
  const groupsOrder=[...new Set(RACE_LIB.map(e=>e.g))];
  const matches=(e,q)=>!q || srch(e.n).includes(q) || srch(e.g).includes(q) || srch(e.d||'').includes(q);
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const items=RACE_LIB.map((e,idx)=>({...e,idx}))
      .filter(e=>(!LIB_SCOPE_MINE||raceEntryIsMine(e))&&matches(e,q));
    if(!items.length){
      panel.innerHTML=`<div class="empty">No matches${LIB_SCOPE_MINE?' — "Mine only" is on, tap it to search every heritage':''}</div>`;
      return;
    }
    panel.innerHTML=groupsOrder.map(g=>{
      const inGroup=items.filter(e=>e.g===g);
      if(!inGroup.length) return '';
      return `<div class="grp">${esc(g)}</div>`+
        inGroup.map(e=>`<div class="item" data-raceidx="${e.idx}">${e.combat?'⚔ ':''}${esc(e.n)}<small>${esc(e.d||'')}</small></div>`).join('');
    }).join('');
  }
  const open=()=>{ renderResults(); panel.classList.add('open'); };
  const close=()=>panel.classList.remove('open');
  input.addEventListener('focus',open);
  input.addEventListener('input',open);
  panel.addEventListener('click',e=>{
    const item=e.target.closest('[data-raceidx]'); if(!item) return;
    const ent=RACE_LIB[+item.dataset.raceidx];
    S.features.push(raceEntryToFeature(ent,{kind:'race',raceName:ent.g}));
    input.value=''; close();
    fxRefresh();
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('#raceSearch') && !e.target.closest('#raceResults')) close();
  });
}
// ----- Background traits: same search-and-pick pattern as the race trait library above -----
function wireBackgroundLibrary(){
  const input=$('#backgroundSearch'), panel=$('#backgroundResults'); if(!input) return;
  const groupsOrder=[...new Set(BACKGROUND_LIB.map(e=>e.g))];
  const matches=(e,q)=>!q || srch(e.n).includes(q) || srch(e.g).includes(q) || srch(e.d||'').includes(q);
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const items=BACKGROUND_LIB.map((e,idx)=>({...e,idx}))
      .filter(e=>(!LIB_SCOPE_MINE||backgroundEntryIsMine(e))&&matches(e,q));
    if(!items.length){
      panel.innerHTML=`<div class="empty">No matches${LIB_SCOPE_MINE?' — "Mine only" is on, tap it to search every background':''}</div>`;
      return;
    }
    panel.innerHTML=groupsOrder.map(g=>{
      const inGroup=items.filter(e=>e.g===g);
      if(!inGroup.length) return '';
      return `<div class="grp">${esc(g)}</div>`+
        inGroup.map(e=>`<div class="item" data-backgroundidx="${e.idx}">${esc(e.n)}<small>${esc(e.d||'')}</small></div>`).join('');
    }).join('');
  }
  const open=()=>{ renderResults(); panel.classList.add('open'); };
  const close=()=>panel.classList.remove('open');
  input.addEventListener('focus',open);
  input.addEventListener('input',open);
  panel.addEventListener('click',e=>{
    const item=e.target.closest('[data-backgroundidx]'); if(!item) return;
    const ent=BACKGROUND_LIB[+item.dataset.backgroundidx];
    S.features.push(backgroundEntryToFeature(ent,{kind:'background',backgroundName:ent.g}));
    input.value=''; close();
    fxRefresh();
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('#backgroundSearch') && !e.target.closest('#backgroundResults')) close();
  });
}
// ----- Languages: same searchable pick-list pattern as the feature library, plus removable chips -----
function renderLanguages(){
  const box=$('#langChips'); if(!box) return;
  if(!S.languages.length){ box.innerHTML='<p class="prep-note" style="margin:0">No languages picked yet — search above to add one.</p>'; return; }
  box.innerHTML = S.languages.map((l,i)=>
    `<span class="fx-chip">${esc(l)}<button data-langdel="${i}" title="Remove">✕</button></span>`).join('');
}
function wireLanguages(){
  const input=$('#langSearch'), panel=$('#langResults');
  const groupsOrder=[...new Set(LANGUAGES.map(e=>e.g))];
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const known=new Set(S.languages.map(l=>l.toLowerCase()));
    const items=LANGUAGES.filter(e=>!known.has(e.n.toLowerCase())&&(!q||e.n.toLowerCase().includes(q)));
    let html=groupsOrder.map(g=>{
      const inGroup=items.filter(e=>e.g===g);
      if(!inGroup.length) return '';
      return `<div class="grp">${esc(g)}</div>`+
        inGroup.map(e=>`<div class="item" data-langpick="${esc(e.n)}">${esc(e.n)}</div>`).join('');
    }).join('');
    // Let a typed name that isn't in the preset list be added as-is (homebrew/regional languages)
    const typed=input.value.trim();
    if(typed && !known.has(typed.toLowerCase()) && !LANGUAGES.some(e=>e.n.toLowerCase()===typed.toLowerCase())){
      html += `<div class="grp">Custom</div><div class="item" data-langpick="${esc(typed)}">+ Add "${esc(typed)}"</div>`;
    }
    panel.innerHTML = html || '<div class="empty">No matches</div>';
  }
  const open=()=>{ renderResults(); panel.classList.add('open'); };
  const close=()=>panel.classList.remove('open');
  input.addEventListener('focus',open);
  input.addEventListener('input',open);
  input.addEventListener('keydown',e=>{
    if(e.key==='Enter'){ e.preventDefault(); const hi=panel.querySelector('.item'); if(hi) hi.click(); }
  });
  panel.addEventListener('click',e=>{
    const item=e.target.closest('[data-langpick]'); if(!item) return;
    const name=item.dataset.langpick;
    if(name && !S.languages.some(l=>l.toLowerCase()===name.toLowerCase())) S.languages.push(name);
    input.value=''; close();
    renderLanguages(); save();
  });
  $('#langChips').addEventListener('click',e=>{
    const btn=e.target.closest('[data-langdel]'); if(!btn) return;
    S.languages.splice(+btn.dataset.langdel,1);
    renderLanguages(); save();
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('#langSearch') && !e.target.closest('#langResults')) close();
  });
}
// ----- Other Proficiencies: same searchable pick-list + chips pattern as Languages, sourced from
// the PHB armor/weapon/tool categories in PROFICIENCIES so picks come with a rules explanation
// instead of being freehand text. The old profLang textarea stays underneath for anything that
// doesn't fit the list (homebrew tools, a specific weapon model) so no previously typed text is lost.
function renderProficiencies(){
  const box=$('#profChips'); if(!box) return;
  if(!S.otherProfs.length){ box.innerHTML='<p class="prep-note" style="margin:0">No proficiencies picked yet — search above to add one.</p>'; return; }
  box.innerHTML = S.otherProfs.map((p,i)=>
    `<span class="fx-chip">${esc(p)}<button data-profdel="${i}" title="Remove">✕</button></span>`).join('');
}
function wireProficiencies(){
  const input=$('#profSearch'), panel=$('#profResults');
  const groupsOrder=[...new Set(PROFICIENCIES.map(e=>e.g))];
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const known=new Set(S.otherProfs.map(p=>p.toLowerCase()));
    const items=PROFICIENCIES.filter(e=>!known.has(e.n.toLowerCase())&&(!q||e.n.toLowerCase().includes(q)));
    let html=groupsOrder.map(g=>{
      const inGroup=items.filter(e=>e.g===g);
      if(!inGroup.length) return '';
      return `<div class="grp">${esc(g)}</div>`+
        inGroup.map(e=>`<div class="item" data-profpick="${esc(e.n)}">${esc(e.n)}<small>${esc(e.d||'')}</small></div>`).join('');
    }).join('');
    const typed=input.value.trim();
    if(typed && !known.has(typed.toLowerCase()) && !PROFICIENCIES.some(e=>e.n.toLowerCase()===typed.toLowerCase())){
      html += `<div class="grp">Custom</div><div class="item" data-profpick="${esc(typed)}">+ Add "${esc(typed)}"</div>`;
    }
    panel.innerHTML = html || '<div class="empty">No matches</div>';
  }
  const open=()=>{ renderResults(); panel.classList.add('open'); };
  const close=()=>panel.classList.remove('open');
  input.addEventListener('focus',open);
  input.addEventListener('input',open);
  input.addEventListener('keydown',e=>{
    if(e.key==='Enter'){ e.preventDefault(); const hi=panel.querySelector('.item'); if(hi) hi.click(); }
  });
  panel.addEventListener('click',e=>{
    const item=e.target.closest('[data-profpick]'); if(!item) return;
    const name=item.dataset.profpick;
    if(name && !S.otherProfs.some(p=>p.toLowerCase()===name.toLowerCase())) S.otherProfs.push(name);
    input.value=''; close();
    renderProficiencies(); save();
  });
  $('#profChips').addEventListener('click',e=>{
    const btn=e.target.closest('[data-profdel]'); if(!btn) return;
    S.otherProfs.splice(+btn.dataset.profdel,1);
    renderProficiencies(); save();
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('#profSearch') && !e.target.closest('#profResults')) close();
  });
}
function wireFx(){
  // ⚔ "Show in Combat tab" toggle (a compact button, not a checkbox+label) + its uses tracker config
  $$('[data-combat]').forEach(el=>el.addEventListener('click',()=>{
    const f=S.features[+el.dataset.combat];
    f.combat=!f.combat;
    if(f.usesMax==null) f.usesMax=0;
    if(!f.usesPer) f.usesPer='short';
    if(f.usesUsed==null) f.usesUsed=0;
    fxRefresh();
  }));
  // "Stats" toggle — shows this feature's own title+text as a plain tile in Combat's Custom Stats
  // panel (alongside any {t:'statformula'} tiles), the same opt-in idiom as the ⚔ combat flag.
  $$('[data-csflag]').forEach(el=>el.addEventListener('click',()=>{
    const f=S.features[+el.dataset.csflag];
    f.csShow=!f.csShow;
    fxRefresh();
  }));
  // Which bucket a feature files under (Class/Subclass/Race/Background/Feat/Custom) — changing it
  // re-renders since it can move the card to a different "By Source" section right away.
  $$('[data-srckind]').forEach(el=>el.addEventListener('change',()=>{
    const f=S.features[+el.dataset.srckind];
    f.source={...(f.source||{}),kind:el.value};
    renderFeatures(); save();
  }));
  // The byline text for that bucket (which class/subclass/race/background) — typed freely, no
  // re-render on every keystroke so the input keeps focus; re-renders on blur (data-change) once
  // typing is done, since that's what moves/renames the "By Source" section this card sits in.
  $$('[data-srcname]').forEach(el=>{
    const apply=()=>{
      const f=S.features[+el.dataset.srcname];
      const field=srcKindMeta(featureGroupKind(f)).field;
      if(!field) return;
      f.source={...(f.source||{})};
      f.source[field]=el.value;
    };
    el.addEventListener('input',()=>{ apply(); save(); });
    el.addEventListener('change',()=>{ apply(); renderFeatures(); save(); });
  });
  $$('[data-uses]').forEach(el=>el.addEventListener('input',()=>{
    const f=S.features[+el.dataset.uses];
    f.usesMax=num(el.value);
    f.usesUsed=Math.min(num(f.usesUsed),f.usesMax);
    renderCombatFeatures(); save();
  }));
  $$('[data-usesper]').forEach(el=>el.addEventListener('change',()=>{
    S.features[+el.dataset.usesper].usesPer=el.value;
    renderCombatFeatures(); save();
  }));
  // Tie this feature's max uses to a live stat (proficiency or an ability modifier) instead of a
  // fixed number that goes stale the moment you level up or bump that ability.
  $$('[data-usesscale]').forEach(el=>el.addEventListener('change',()=>{
    const f=S.features[+el.dataset.usesscale];
    f.usesScale=el.value;
    const sv=usesScaleValue(f.usesScale,f.usesScaleBonus);
    if(sv!=null){ f.usesMax=sv; f.usesUsed=Math.min(num(f.usesUsed),f.usesMax); }
    renderFeatures(); renderCombatFeatures(); save();
  }));
  $$('[data-usesbonus]').forEach(el=>el.addEventListener('change',()=>{
    const f=S.features[+el.dataset.usesbonus];
    f.usesScaleBonus=num(el.value);
    const sv=usesScaleValue(f.usesScale,f.usesScaleBonus);
    if(sv!=null){ f.usesMax=sv; f.usesUsed=Math.min(num(f.usesUsed),f.usesMax); }
    renderFeatures(); renderCombatFeatures(); save();
  }));
  // "+ Effect" ghost button — collapsed by default so a card with no effect in progress stays
  // clean; tapping it reveals the type picker in its place.
  $$('[data-fxopen]').forEach(b=>b.addEventListener('click',()=>{
    const i=+b.dataset.fxopen;
    FX_DRAFT[i]={_pickerOpen:true};
    renderFeatures();
  }));
  $$('[data-fxtype]').forEach(s=>s.addEventListener('change',()=>{
    const i=+s.dataset.fxtype;
    FX_DRAFT[i]=s.value?{t:s.value,stat:'ac',n:s.value==='statnote'?'':1,skills:[],grant:'prof',ab:'str',text:'',kind:'dprof'}:{_pickerOpen:true};
    renderFeatures();
  }));
  $$('[data-fxk]').forEach(s=>s.addEventListener('change',()=>{
    FX_DRAFT[+s.dataset.fxk].kind=s.value;
    renderFeatures(); // flat bonus shows an extra number field
  }));
  $$('[data-fxa]').forEach(s=>s.addEventListener('change',()=>{
    const d=FX_DRAFT[+s.dataset.fxa];
    if(d.t==='stat'||d.t==='statnote') d.stat=s.value; else if(d.t==='save'||d.t==='savenote') d.ab=s.value;
  }));
  // multi-skill picker (used by 'skill' and 'note' effect types) — tappable chips, not checkboxes.
  // Delegated per-picker so it survives re-renders triggered by other controls (e.g. the kind select).
  $$('[data-fxskills]').forEach(box=>box.addEventListener('click',e=>{
    const chip=e.target.closest('.skpick'); if(!chip) return;
    const i=+box.dataset.fxskills;
    chip.classList.toggle('on');
    FX_DRAFT[i].skills=$$(`[data-fxskills="${i}"] .skpick.on`).map(c=>c.dataset.skillval);
  }));
  // Amounts stay raw text so formulas like "PROF" or "DEX+1" survive; the little "= N" hint
  // next to the stat-bonus field previews what the formula resolves to right now.
  $$('[data-fxn]').forEach(el=>el.addEventListener('input',()=>{
    FX_DRAFT[+el.dataset.fxn].n=el.value;
    const hint=el.parentElement&&el.parentElement.querySelector('.fx-amt-hint');
    if(hint) hint.textContent=`= ${fmt(fxAmount(el.value))}`;
  }));
  $$('[data-fxg]').forEach(el=>el.addEventListener('change',()=>{FX_DRAFT[+el.dataset.fxg].grant=el.value;}));
  $$('[data-fxt]').forEach(el=>el.addEventListener('input',()=>{FX_DRAFT[+el.dataset.fxt].text=el.value;}));
  // ✎ Edit: loads the effect into the draft AND remembers its index, so "Save changes" replaces
  // it in place instead of adding a duplicate.
  $$('[data-fxedit]').forEach(b=>b.addEventListener('click',()=>{
    const [i,j]=b.dataset.fxedit.split('.').map(Number);
    const x=S.features[i].fx[j];
    FX_DRAFT[i]={...x,skills:xSkills(x).slice(),grant:x.grant||'prof',kind:x.kind==='prof'?'dprof':(x.kind||'dprof'),text:x.cond||x.text||'',_editIdx:j};
    renderFeatures();
  }));
  // ⧉ Copy: loads the same fields but WITHOUT an edit index, so the button reads "Add" and
  // saving creates a brand-new effect — the original is untouched.
  $$('[data-fxcopy]').forEach(b=>b.addEventListener('click',()=>{
    const [i,j]=b.dataset.fxcopy.split('.').map(Number);
    const x=S.features[i].fx[j];
    FX_DRAFT[i]={...x,skills:xSkills(x).slice(),grant:x.grant||'prof',kind:x.kind==='prof'?'dprof':(x.kind||'dprof'),text:x.cond||x.text||''};
    renderFeatures();
  }));
  $$('[data-fxcancel]').forEach(b=>b.addEventListener('click',()=>{
    FX_DRAFT[+b.dataset.fxcancel]={};
    renderFeatures();
  }));
  $$('[data-fxok]').forEach(b=>b.addEventListener('click',()=>{
    const i=+b.dataset.fxok, d=FX_DRAFT[i]; if(!d||!d.t) return;
    const f=S.features[i]; f.fx=f.fx||[];
    // Keep amounts as typed: pure numbers become numbers, formulas stay strings for fxAmount()
    const rawN=v=>{const s=String(v??'').trim();return /^[+-]?\d+$/.test(s)?+s:s;};
    const x={t:d.t};
    if(d.t==='stat'){x.stat=d.stat;x.n=rawN(d.n)||0;}
    if(d.t==='skill'){
      const sk=xSkills(d); if(!sk.length) return;
      x.skills=sk;x.grant=d.grant;
    }
    if(d.t==='save'){x.ab=d.ab;}
    if(d.t==='savenote'){x.ab=d.ab;x.cond=d.text||'';}
    if(d.t==='statformula'){x.label=d.text||'Custom Stat';x.n=rawN(d.n)||0;}
    if(d.t==='note'){
      const sk=xSkills(d); if(!sk.length) return;
      x.skills=sk;x.kind=(d.kind==='prof'?'dprof':d.kind)||'dprof';x.cond=d.text||'';if(d.kind==='flat')x.n=rawN(d.n)||0;
    }
    if(d.t==='statnote'){
      x.stat=d.stat;x.cond=d.text||'';
      const s=String(d.n??'').trim(); if(s) x.n=rawN(s);
    }
    if(d._editIdx!=null && f.fx[d._editIdx]) f.fx[d._editIdx]=x; else f.fx.push(x);
    FX_DRAFT[i]={};
    fxRefresh();
  }));
  $$('[data-fxdel]').forEach(b=>b.addEventListener('click',()=>{
    const [i,j]=b.dataset.fxdel.split('.').map(Number);
    S.features[i].fx.splice(j,1);
    fxRefresh();
  }));
}
// A handful of common tags get a fixed elemental color (same palette as the ability cards) so
// they read consistently across a whole campaign's worth of notes; anything else falls back to
// a neutral gold-dim so custom tags still look intentional, not broken.
const NOTE_TAG_COLORS={combat:'var(--rust)',lore:'var(--blue)',npc:'var(--amber)',loot:'var(--verdant)',personal:'var(--rose)',quest:'var(--gold)'};
function noteTagColor(tag){ return NOTE_TAG_COLORS[tag.toLowerCase()] || 'var(--gold-dim)'; }
// A new note's session marker fills itself in: "Session N" where N is one past the highest
// session number already used (so it climbs on its own instead of the player tracking it by
// hand), plus today's date so the timeline entry is dated the moment it's created.
function nextSessionLabel(){
  let max=0;
  S.notes.forEach(n=>{ const m=/session\s*(\d+)/i.exec(n.session||''); if(m) max=Math.max(max,+m[1]); });
  const date=new Date().toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
  return `Session ${max+1} · ${date}`;
}
function escRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
// "Smart" here means: every typed word has to appear SOMEWHERE across title/body/session/tags,
// in any order, in any field — not one exact substring match against the whole note. That's what
// lets "bridge combat" find a note titled "Ambush at Miller's Bridge" tagged Combat.
function noteMatches(n,terms){
  if(!terms.length) return true;
  const hay=[n.title,n.body,n.session,...(n.tags||[])].join('\n').toLowerCase();
  return terms.every(t=>hay.includes(t));
}
function renderNoteFilters(){
  const box=$('#noteTagFilters'); if(!box) return;
  const tags=[...new Set(S.notes.flatMap(n=>n.tags||[]))];
  box.innerHTML=tags.map(t=>
    `<button type="button" class="tl-filter${activeNoteFilters.has(t)?' on':''}" data-tag="${esc(t)}" style="--accent:${noteTagColor(t)}">${esc(t)}</button>`
  ).join('');
  $$('#noteTagFilters .tl-filter').forEach(b=>b.addEventListener('click',()=>{
    activeNoteFilters.has(b.dataset.tag) ? activeNoteFilters.delete(b.dataset.tag) : activeNoteFilters.add(b.dataset.tag);
    renderNotes();
  }));
}
// The Notes tab is a notebook, not a column of cards: an index of every note down one side (title,
// session, a line of the text — or, while searching, the line that matched), and ONE note open on
// a full page beside it. Long notes are found from the index instead of by scrolling past every
// other note's full text. NOTE_SEL is the open note; nothing about the layout is saved.
function noteRows(){
  const terms=noteSearchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Newest first, each keeping its real index into S.notes.
  const rows=S.notes.map((n,i)=>({n,i})).filter(({n})=>
    noteMatches(n,terms) && (!activeNoteFilters.size || (n.tags||[]).some(t=>activeNoteFilters.has(t)))
  ).reverse();
  return {terms,rows};
}
function noteSnippetHTML(n,terms){
  const body=(n.body||'').replace(/\s+/g,' ').trim();
  if(!body) return '';
  const low=body.toLowerCase();
  let at=-1,len=0;
  for(const t of terms){ const p=low.indexOf(t); if(p>=0){ at=p; len=t.length; break; } }
  if(at<0) return esc(body.slice(0,130))+(body.length>130?'…':'');
  const from=Math.max(0,at-36), to=Math.min(body.length,at+len+80);
  return (from?'…':'')+esc(body.slice(from,at))+'<mark>'+esc(body.slice(at,at+len))+'</mark>'+esc(body.slice(at+len,to))+(to<body.length?'…':'');
}
// Every place the search words appear inside the open note — each one a button that jumps the
// cursor there, so a word can be found in a very long note without reading down to it.
function noteHitsHTML(n,terms){
  const body=n.body||''; if(!terms.length||!body) return '';
  const low=body.toLowerCase(), hits=[];
  terms.forEach(t=>{ let p=0; while(hits.length<60&&(p=low.indexOf(t,p))>=0){ hits.push([p,t.length]); p+=t.length; } });
  if(!hits.length) return '';
  hits.sort((a,b)=>a[0]-b[0]);
  const clean=x=>esc(x.replace(/\s+/g,' '));
  return '<span class="nb-hits-h">Found in this note</span>'+hits.slice(0,12).map(([p,l])=>{
    const from=Math.max(0,p-24), to=Math.min(body.length,p+l+44);
    return `<button type="button" class="nb-hit" data-notehit="${p}:${l}" dir="auto">${from?'…':''}${clean(body.slice(from,p))}<mark>${clean(body.slice(p,p+l))}</mark>${clean(body.slice(p+l,to))}${to<body.length?'…':''}</button>`;
  }).join('')+(hits.length>12?`<span class="nb-hits-more">+${hits.length-12}</span>`:'');
}
function renderNoteRail(){
  const list=$('#noteList'); if(!list) return;
  const {terms,rows}=noteRows();
  list.innerHTML = rows.length ? rows.map(({n,i})=>{
    const snip=noteSnippetHTML(n,terms);
    return `<button type="button" class="nb-item${i===NOTE_SEL?' on':''}" data-notesel="${i}">
      ${(n.session||'').trim()?`<span class="nb-item-session" dir="auto">${esc(n.session)}</span>`:''}
      <span class="nb-item-title" dir="auto">${(n.title||'').trim()?esc(n.title):'<i>Untitled note</i>'}</span>
      ${snip?`<span class="nb-item-snip" dir="auto">${snip}</span>`:''}
      ${(n.tags||[]).length?`<span class="nb-item-tags">${n.tags.map(t=>`<span class="tl-tag" style="--accent:${noteTagColor(t)}">${esc(t)}</span>`).join('')}</span>`:''}
    </button>`;
  }).join('')
    : `<p class="prep-note nb-empty">${S.notes.length?'No notes match your search.':'No notes yet — jot down anything with the +New note button below.'}</p>`;
  const cnt=$('#noteCount');
  if(cnt) cnt.textContent = !S.notes.length ? '' : rows.length===S.notes.length
    ? `${S.notes.length} note${S.notes.length===1?'':'s'}` : `${rows.length} of ${S.notes.length} notes`;
}
function noteWordCount(){
  const el=$('#noteWords'), n=NOTE_SEL!=null&&S.notes[NOTE_SEL]; if(!el||!n) return;
  const w=(n.body||'').trim().split(/\s+/).filter(Boolean).length;
  el.textContent=`${w} word${w===1?'':'s'}`;
}
function renderNotePage(){
  const page=$('#notePage'); if(!page) return;
  const {terms}=noteRows();
  const i=NOTE_SEL, n=i!=null?S.notes[i]:null;
  const book=$('#noteBook'); if(book) book.classList.toggle('reading',NOTE_READING&&!!n);
  if(!n){
    page.innerHTML=`<div class="nb-blank"><span class="nb-blank-mark">✒</span><p>${S.notes.length?'Pick a note from the list to read it here.':'No notes yet — start your first one.'}</p></div>`;
    return;
  }
  page.innerHTML=`
    <div class="nb-page-head">
      <button type="button" class="nb-back" data-noteback>‹ All notes</button>
      <input type="text" class="nb-session" value="${esc(n.session)}" data-note="session" placeholder="Session / date…" dir="auto">
      <span class="nb-words" id="noteWords"></span>
      <button type="button" class="del-btn" data-notedel title="Delete this note" aria-label="Delete this note">✕</button>
    </div>
    <input type="text" class="nb-title" value="${esc(n.title)}" data-note="title" placeholder="Note title" dir="auto">
    <div class="tl-tag-row">
      ${(n.tags||[]).map((t,ti)=>`<span class="tl-tag" style="--accent:${noteTagColor(t)}">${esc(t)}<button type="button" data-deltag="${ti}">✕</button></span>`).join('')}
      <input type="text" class="tl-tag-add" data-tagadd placeholder="+ tag" autocomplete="off">
    </div>
    <div class="nb-hits" id="noteHits">${noteHitsHTML(n,terms)}</div>
    <textarea class="nb-body" data-note="body" placeholder="Write anything..." dir="auto">${esc(n.body)}</textarea>`;
  noteWordCount();
}
function renderNotes(){
  renderNoteFilters();
  const {rows}=noteRows();
  // Keep the open note open while it still passes the search; otherwise open the first match.
  if(NOTE_SEL==null||!rows.some(r=>r.i===NOTE_SEL)) NOTE_SEL=rows.length?rows[0].i:null;
  renderNoteRail(); renderNotePage();
}
// The index and the page are rebuilt often, so everything is delegated from the two containers
// that persist (wired once at boot).
function wireNotes(){
  const search=$('#noteSearch'), list=$('#noteList'), page=$('#notePage'); if(!search||!list||!page) return;
  search.addEventListener('input',()=>{ noteSearchQuery=search.value; renderNotes(); });
  list.addEventListener('click',e=>{
    const b=e.target.closest('[data-notesel]'); if(!b) return;
    NOTE_SEL=+b.dataset.notesel; NOTE_READING=true; renderNotes();
  });
  page.addEventListener('input',e=>{
    const el=e.target.closest('[data-note]'), n=NOTE_SEL!=null&&S.notes[NOTE_SEL]; if(!el||!n) return;
    n[el.dataset.note]=el.value; save();
    // Typing must not rebuild the page (it would drop the cursor) — only the index entry, the
    // word count and the found-here strip follow along.
    renderNoteRail();
    if(el.dataset.note==='body'){
      noteWordCount();
      const h=$('#noteHits'); if(h) h.innerHTML=noteHitsHTML(n,noteRows().terms);
    }
  });
  page.addEventListener('keydown',e=>{
    const inp=e.target.closest('[data-tagadd]'); if(!inp||e.key!=='Enter') return;
    e.preventDefault();
    const n=S.notes[NOTE_SEL], val=inp.value.trim(); if(!n) return;
    if(val){
      const tags=n.tags=(n.tags||[]);
      if(!tags.some(t=>t.toLowerCase()===val.toLowerCase())) tags.push(val);
      save();
    }
    renderNotes();
    $('#notePage [data-tagadd]')?.focus();
  });
  page.addEventListener('click',e=>{
    const n=NOTE_SEL!=null&&S.notes[NOTE_SEL];
    if(e.target.closest('[data-noteback]')){ NOTE_READING=false; renderNotes(); return; }
    if(!n) return;
    const dt=e.target.closest('[data-deltag]');
    if(dt){ n.tags.splice(+dt.dataset.deltag,1); renderNotes(); save(); return; }
    const hit=e.target.closest('[data-notehit]');
    if(hit){
      const [p,l]=hit.dataset.notehit.split(':').map(Number), ta=$('#notePage .nb-body'); if(!ta) return;
      // Scroll the text box to roughly the right place first, then let the browser bring the
      // caret into view by focusing on a collapsed selection before widening it to the word.
      ta.scrollTop=Math.max(0,ta.scrollHeight*(p/Math.max(1,ta.value.length))-ta.clientHeight/2);
      ta.blur(); ta.setSelectionRange(p,p); ta.focus(); ta.setSelectionRange(p,p+l);
      return;
    }
    if(e.target.closest('[data-notedel]')){
      const name=(n.title||'').trim()||'this note';
      uiConfirm(`Delete "${name}"? This can't be undone.`,{title:'Delete?',ok:'Delete',danger:true}).then(ok=>{
        if(!ok) return;
        S.notes.splice(NOTE_SEL,1); NOTE_SEL=null; NOTE_READING=false;
        renderNotes(); save();
      });
    }
  });
}
// Power-tier accent (mirrors the elemental accents on Ability Scores/Skills): cantrips read as
// cool silver sparks, low-level spells arcane blue, mid-level mystic violet, and 7th-9th the
// same legendary gold as the rest of the sheet's "this is powerful" language.
function spellTier(L){ return L===0?0 : L<=3?1 : L<=6?2 : 3; }
// Chapter-mark numeral for a spell level's watermark — grimoire levels are I-IX, cantrips get
// their own sigil (rendered separately since L===0 never reaches this).
function toRoman(n){ return ['','I','II','III','IV','V','VI','VII','VIII','IX'][n]||String(n); }
// "Cantrip"/"1st"/"2nd"... — shared by the search results grouping and each spell row's
// move-to-level select.
function ordinalLevel(L){ return L===0?'Cantrip':L+(L===1?'st':L===2?'nd':L===3?'rd':'th'); }
// Read-only pills built from the spell's own castTag/conc/ritual — owned, editable state (see
// the tag-picker in spellRowEdit below), not a live DB lookup, so a homebrew spell with no DB
// entry can carry pills too.
function spellTagsHTML(sp){
  let out='';
  if(sp.castTag==='action') out+='<span class="sp-pill pill-action">Action</span>';
  else if(sp.castTag==='bonus') out+='<span class="sp-pill pill-bonus">Bonus Action</span>';
  else if(sp.castTag==='reaction') out+='<span class="sp-pill pill-react">Reaction</span>';
  if(sp.conc) out+='<span class="sp-pill pill-conc">Concentration</span>';
  if(sp.ritual) out+='<span class="sp-pill pill-ritual">Ritual</span>';
  return out;
}
// Compact grid tile for locked/reading mode. Only what a player needs to decide "do I cast this"
// stays always-visible (name, action type, range/duration, damage/heal, one-line effect) — packed
// into a multi-column grid (see .tome-grid) instead of one full-width row per spell, so many more
// spells are scannable without scrolling. Tapping the card (wireSpellModal, delegated on
// #spellLevels) opens the exact same depth of detail spellRowLocked used to reveal inline —
// stats/pills/resolve/damage/description/SRD facts — now in a modal so the grid itself never
// reflows under the reader.
function spellCardHTML(sp,L,i){
  const [,rg,du]=splitMeta(sp.meta);
  const dot=L===0?'':`<button class="dot ${sp.prep?'on':''}" data-prep="${L}.${i}" title="Prepared"></button>`;
  // Spelled out, not abbreviated to a bare letter — a player scanning mid-combat shouldn't have
  // to decode a badge (or hover a tooltip that doesn't exist on a tablet) to know Action from
  // Reaction. Same .sp-pill/.pill-* the modal already uses, so the color coding matches too.
  const actWord={action:'Action',bonus:'Bonus Action',reaction:'Reaction'}[sp.castTag];
  const actPill=actWord?`<span class="sp-pill pill-${sp.castTag==='reaction'?'react':sp.castTag}">${actWord}</span>`:'';
  const meta=[rg,du].filter(Boolean).join(' · ');
  const effect=sp.dmg?`<div class="sc-effect${sp.dmgType==='heal'?' heal':''}">${dmgIconHTML(sp)}${esc(sp.dmg)}</div>`:'';
  return `
  <div class="spell-card" data-spellcard="${L}.${i}">
    <div class="sc-head">${dot}<span class="sc-name">${esc(sp.name)||'Unnamed spell'}</span></div>
    ${actPill||meta?`<div class="sc-meta">${actPill}${meta?`<span>${esc(meta)}</span>`:''}</div>`:''}
    ${effect}
    ${sp.desc?`<p class="sc-desc">${esc(sp.desc)}</p>`:''}
  </div>`;
}
// The full-detail modal for a Tome Grid card — reuses spellRowLocked's own building blocks
// (spellTagsHTML, spellDetailHTML, spellRulesCallout) so opening a card shows literally the same
// depth of information the old inline-expand used to, just staged in an overlay instead.
function spellModalHTML(sp,L,i){
  const pills=spellTagsHTML(sp);
  const detail=spellDetailHTML(sp.name,L);
  const db=SPELL_DB[(sp.name||'').trim().toLowerCase()];
  const [t,rg,du]=splitMeta(sp.meta);
  const comp=db?db.cp.split('').join(', '):'';
  const resolve=spellRulesCallout(sp.desc).resolve;
  const dot=L===0?'':`<button class="dot ${sp.prep?'on':''}" data-prep="${L}.${i}" title="Prepared"></button>`;
  return `
  <button class="close-x" data-spellmodalclose type="button">✕</button>
  <span class="spell-modal-numeral">${L===0?'✦':toRoman(L)}</span>
  <div class="spell-modal-head">${dot}<div class="spell-modal-name">${esc(sp.name)||'Unnamed spell'}</div></div>
  <div class="spell-modal-level">${L===0?'Cantrip':ordinalLevel(L)+' Level'}</div>
  <div class="spell-modal-body">
    <div class="spell-stats">
      <div class="ss-cell"><b>Cast</b><span>${esc(t)||'—'}</span></div>
      <div class="ss-cell"><b>Range</b><span>${esc(rg)||'—'}</span></div>
      <div class="ss-cell"><b>Duration</b><span>${esc(du)||'—'}</span></div>
      <div class="ss-cell"><b>Comp.</b><span>${esc(comp)||'—'}</span></div>
    </div>
    ${pills?`<div class="spell-pills">${pills}</div>`:''}
    ${resolve?`<div class="spell-resolve">${resolveIconHTML('save')}${esc(resolve.label)}</div>`:''}
    ${sp.dmg?`<div class="spell-damage${sp.dmgType==='heal'?' heal':''}">${dmgIconHTML(sp)}${esc(sp.dmg)}</div>`:''}
    ${sp.desc?`<p class="spell-desc-ro">${esc(sp.desc)}</p>`:''}
    ${detail}
  </div>`;
}
// Editing-mode row — same stat-strip skeleton as the locked row above (three of its four cells
// just become inputs instead of text), so unlocking never reflows the layout, only what's inside
// the cells. Cast/Range/Duration stay one underlying `meta` string (see splitMeta) so unlocking
// never risks losing anything a player typed in there before this existed. Pills become a
// tag-picker (click to set/clear Action/Bonus/Reaction, toggle Concentration/Ritual) and the
// damage line becomes a plain text field + a damage-type icon picker (see SPELL_DMG_TYPES) — both
// auto-filled once when the spell is picked, then fully owned by the player, same as everything
// else on this row.
function spellRowEdit(sp,L,i){
  const detail=spellDetailHTML(sp.name,L);
  const db=SPELL_DB[(sp.name||'').trim().toLowerCase()];
  const [t,rg,du]=splitMeta(sp.meta);
  const comp=db?db.cp.split('').join(', '):'';
  // Picked the wrong level, or a spell got reflavored to a different one? Move it in place
  // instead of deleting the row and retyping the name in the right level's section.
  const lvlSelect=`<select class="spell-lvlsel" data-spellmove="${L}.${i}" title="Move to a different level">
    ${Array.from({length:10},(_,k)=>`<option value="${k}" ${k===L?'selected':''}>${ordinalLevel(k)}</option>`).join('')}
  </select>`;
  const tagBtn=(val,label,cls)=>`<button class="tagbtn ${cls}${sp.castTag===val?' on':''}" data-tagcast="${L}.${i}.${val}">${label}</button>`;
  return `
  <div class="spell-entry">
    <div class="spell-row">
      ${L===0?'':`<button class="dot ${sp.prep?'on':''}" data-prep="${L}.${i}" title="Prepared"></button>`}
      <input type="text" value="${esc(sp.name)}" data-li="spellLevels.${L}.spells.${i}.name" data-spellrow="${L}.${i}" placeholder="Spell name…">
      ${detail?`<button class="spell-info-btn" data-spellinfo title="More info">ℹ</button>`:''}
      ${lvlSelect}
      <button class="del-btn" data-del="spellLevels.${L}.spells.${i}">✕</button>
    </div>
    <div class="spell-stats">
      <div class="ss-cell"><b>Cast</b><input type="text" value="${esc(t)}" data-metafield="${L}.${i}" placeholder="1 Action"></div>
      <div class="ss-cell"><b>Range</b><input type="text" value="${esc(rg)}" data-metafield="${L}.${i}" placeholder="60 ft"></div>
      <div class="ss-cell"><b>Duration</b><input type="text" value="${esc(du)}" data-metafield="${L}.${i}" placeholder="Instantaneous"></div>
      <div class="ss-cell"><b>Comp.</b><span>${esc(comp)||'—'}</span></div>
    </div>
    <div class="tag-picker">
      ${tagBtn('action','Action','pill-action')}
      ${tagBtn('bonus','Bonus','pill-bonus')}
      ${tagBtn('reaction','Reaction','pill-react')}
      <button class="tagbtn pill-conc${sp.conc?' on':''}" data-tagconc="${L}.${i}">Concentration</button>
      <button class="tagbtn pill-ritual${sp.ritual?' on':''}" data-tagritual="${L}.${i}">Ritual</button>
    </div>
    <div class="dmg-type-picker">${SPELL_DMG_TYPES.map(([k,l,c])=>
      `<button type="button" class="dmg-type-btn${sp.dmgType===k?' on':''}" data-dmgtype="${L}.${i}.${k}" title="${l}${sp.dmgType===k?' — tap again to clear':''}" style="--dmg-c:${c}">${giHTML(SPELL_DMG_ICON[k])}</button>`
    ).join('')}</div>
    <div class="dmg-edit">
      <input type="text" class="dmg-input" value="${esc(sp.dmg)}" data-dmgfield="${L}.${i}" placeholder="Damage/healing dice, e.g. 8d6 (optional)">
    </div>
    <textarea class="spell-desc" data-li="spellLevels.${L}.spells.${i}.desc" placeholder="What does this spell do?">${esc(sp.desc)}</textarea>
    ${detail?`<div class="spell-detail">${detail}</div>`:''}
  </div>`;
}
function renderSpellLevels(){
  const locked=S.spellsLocked;
  const anyContent=S.spellLevels.some(lv=>lv.total>0||lv.spells.length>0);
  $('#spellLevels').innerHTML = (locked && !anyContent)
    ? '<p class="spell-empty" style="padding:16px 14px">Your spellbook is empty — unlock to add spells and set slot totals.</p>'
    : S.spellLevels.map((lv,L)=>{
    // Reading mode skips a level entirely once it has neither slots nor spells — a 1st-level
    // wizard doesn't need to scroll past eight empty "Level 9" chapters to read their own spells.
    // Editing mode still shows every level, since that's where slots get set up ahead of time.
    if(locked && lv.total===0 && lv.spells.length===0) return '';
    const pips = L===0 ? '' : `
      <span class="slot-total">Slots ${locked?`<b>${lv.total}</b>`:`<input type="number" min="0" max="9" value="${lv.total}" data-slottotal="${L}">`}</span>
      <div class="pips">${Array.from({length:lv.total},(_,i)=>
        `<button class="pip ${i<lv.used?'used':''}" data-pip="${L}.${i}"></button>`).join('')}</div>`;
    const rowsHTML = lv.spells.map((sp,i)=>{
      // Older saves only stored {name,prep}; backfill the editable meta/description/tags/damage
      // fields from the spell index the first time this row renders. From then on every one of
      // these is fully owned by the player, same as meta/desc already were.
      if(sp.meta==null) sp.meta=spellMetaDefault(sp.name);
      if(sp.desc==null) sp.desc=spellDescDefault(sp.name);
      if(sp.castTag==null||sp.conc==null||sp.ritual==null) Object.assign(sp,spellTagsDefault(sp.name));
      if(sp.dmg==null){ const d=spellRulesCallout(sp.desc).damage; sp.dmg=d?d.label:''; }
      // dmgType is new bookkeeping (replaces the old heal boolean) — backfilled once from it (or,
      // for a save with no heal flag at all yet, parsed straight out of the dmg text) so an
      // existing spell picks up its icon instead of silently defaulting to Force's burst glyph.
      if(sp.dmgType==null){ sp.dmgType=sp.heal?'heal':spellDmgTypeFromLabel(sp.dmg); delete sp.heal; }
      return locked ? spellCardHTML(sp,L,i) : spellRowEdit(sp,L,i);
    }).join('');
    // Locked mode packs its cards into the responsive grid; edit mode keeps its own full-width
    // stacked rows (there's no room to spare a text-input-heavy row in a narrow grid column).
    const rows = locked ? (rowsHTML?`<div class="tome-grid">${rowsHTML}</div>`:'') : rowsHTML;
    return `
    <div class="spell-level tier${spellTier(L)}" id="spell-ch-${L}">
      <span class="spell-numeral">${L===0?'✦':toRoman(L)}</span>
      <div class="spell-level-head">
        <h3>${L===0?'Cantrips':'Level '+L}</h3>${pips}
      </div>
      ${rows || (locked?'':`<p class="spell-empty">No ${L===0?'cantrips':'level '+L+' spells'} yet.</p>`)}
      ${locked?'':`<button class="add-btn" data-addspell="${L}">+ Add ${L===0?'cantrip':'spell'}</button>`}
    </div>`;
  }).join('');
  // wire slot totals (edit mode only — the input doesn't exist when locked)
  $$('[data-slottotal]').forEach(inp=>inp.addEventListener('change',()=>{
    const L=+inp.dataset.slottotal;
    S.spellLevels[L].total=Math.max(0,Math.min(9,num(inp.value)));
    S.spellLevels[L].used=Math.min(S.spellLevels[L].used,S.spellLevels[L].total);
    // Same deal as the save tiles: typing your own slot total takes the table over from the
    // class's progression, so leveling up won't quietly overwrite it.
    bovClaim('slots');
    renderSpellLevels(); renderBuildNote(); renderBuildCustom(); save();
  }));
  // wire pips — usable in both locked and unlocked views; spending a slot mid-session isn't editing
  $$('[data-pip]').forEach(p=>p.addEventListener('click',()=>{
    const [L,i]=p.dataset.pip.split('.').map(Number);
    const lv=S.spellLevels[L];
    lv.used = (i<lv.used) ? i : i+1;
    renderSpellLevels(); save();
  }));
  // Prepared dots are wired once, delegated, in wireSpellModal — they live in two places at once
  // (the grid card and, when open, the modal) and need to stay in sync between them.
  // wire move-to-level selects
  $$('[data-spellmove]').forEach(sel=>sel.addEventListener('change',()=>{
    const [L,i]=sel.dataset.spellmove.split('.').map(Number);
    const newL=+sel.value; if(newL===L) return;
    const [sp]=S.spellLevels[L].spells.splice(i,1);
    S.spellLevels[newL].spells.push(sp);
    renderSpellLevels(); save();
  }));
  // wire add-spell buttons
  $$('[data-addspell]').forEach(b=>b.addEventListener('click',()=>{
    S.spellLevels[+b.dataset.addspell].spells.push({name:'',prep:false,meta:'',desc:'',castTag:'',conc:false,ritual:false,dmg:'',dmgType:''});
    renderSpellLevels(); save();
    focusLast('#spellLevels');
  }));
  // re-render after picking/typing a full spell name so pills + detail toggle appear; a
  // recognized name also refreshes the editable meta/description/tags/damage with that spell's
  // defaults — typing over a blank or reflavored row re-syncs it same as picking from search does.
  $$('[data-spellrow]').forEach(inp=>inp.addEventListener('change',()=>{
    const [L,i]=inp.dataset.spellrow.split('.').map(Number);
    const sp=S.spellLevels[L].spells[i];
    if(sp && SPELL_DB[(sp.name||'').trim().toLowerCase()]){
      sp.meta=spellMetaDefault(sp.name);
      sp.desc=spellDescDefault(sp.name);
      Object.assign(sp,spellTagsDefault(sp.name));
      const d=spellRulesCallout(sp.desc).damage;
      sp.dmg=d?d.label:''; sp.dmgType=d?(d.heal?'heal':spellDmgTypeFromLabel(d.label)):'';
      save();
    }
    renderSpellLevels();
  }));
  // wire the cast-type tag buttons (Action/Bonus/Reaction) — click the active one again to clear
  // it back to "no tag", click a different one to switch.
  $$('[data-tagcast]').forEach(b=>b.addEventListener('click',()=>{
    const [L,i,val]=b.dataset.tagcast.split('.');
    const sp=S.spellLevels[+L].spells[+i];
    sp.castTag = sp.castTag===val ? '' : val;
    renderSpellLevels(); save();
  }));
  // wire the Concentration/Ritual toggles — independent booleans, either can be on with any
  // cast-type tag or with none at all.
  $$('[data-tagconc]').forEach(b=>b.addEventListener('click',()=>{
    const [L,i]=b.dataset.tagconc.split('.').map(Number);
    const sp=S.spellLevels[L].spells[i];
    sp.conc=!sp.conc; renderSpellLevels(); save();
  }));
  $$('[data-tagritual]').forEach(b=>b.addEventListener('click',()=>{
    const [L,i]=b.dataset.tagritual.split('.').map(Number);
    const sp=S.spellLevels[L].spells[i];
    sp.ritual=!sp.ritual; renderSpellLevels(); save();
  }));
  // wire the damage/healing text field and its damage-type icon picker — plain fields, not
  // re-derived from the description once touched, so correcting or clearing them here always sticks.
  $$('[data-dmgfield]').forEach(inp=>inp.addEventListener('input',()=>{
    const [L,i]=inp.dataset.dmgfield.split('.').map(Number);
    S.spellLevels[L].spells[i].dmg=inp.value;
    save();
  }));
  // Tapping the already-selected type clears it back to "no type set" (falls back to Force's
  // burst glyph wherever it's displayed), same tap-to-clear idiom as the cast-type tag buttons.
  $$('[data-dmgtype]').forEach(b=>b.addEventListener('click',()=>{
    const [L,i,type]=b.dataset.dmgtype.split('.');
    const sp=S.spellLevels[+L].spells[+i];
    sp.dmgType = sp.dmgType===type ? '' : type;
    renderSpellLevels(); save();
  }));
  // wire the three cast/range/duration cells (edit mode) — they're a view over the single
  // `meta` string, not separate fields, so editing any of the three just rejoins all three.
  $$('.spell-stats').forEach(grid=>{
    const inputs=grid.querySelectorAll('input[data-metafield]');
    if(!inputs.length) return;
    inputs.forEach(inp=>inp.addEventListener('input',()=>{
      const [L,i]=inp.dataset.metafield.split('.').map(Number);
      const vals=[...inputs].map(x=>x.value.trim());
      S.spellLevels[L].spells[i].meta=vals.filter(Boolean).join(' · ');
      save();
    }));
  });
  wireList('#spellLevels');
  syncSpellJumpChips();
  renderCombatSlots();
}
// Bookmark-tab row in the ledger header (static markup, one per level) — greys out a level with
// nothing in it, and hides it outright while locked, matching which chapters actually render.
function syncSpellJumpChips(){
  $$('.jump-chip').forEach(chip=>{
    const L=+chip.dataset.jump;
    const lv=S.spellLevels[L];
    const has=lv.total>0||lv.spells.length>0;
    chip.classList.toggle('empty',!has);
    chip.style.display=(S.spellsLocked && !has)?'none':'';
  });
}
function wireSpellJump(){
  $$('.jump-chip').forEach(chip=>chip.addEventListener('click',()=>{
    const el=document.getElementById('spell-ch-'+chip.dataset.jump);
    if(el) el.scrollIntoView({behavior:'smooth',block:'start'});
  }));
}
// Lock toggle (compact read-only view) — same pattern as Features' lock, just swaps the panel
// chrome and re-renders the list.
function wireSpellsLock(){
  const syncChrome=()=>{
    const locked=!!S.spellsLocked;
    const btn=$('#spellsLockBtn');
    btn.textContent=locked?'🔒':'🔓';
    btn.title=locked?'Locked — tap to unlock editing':'Unlocked — tap to lock into a compact reading view';
    btn.classList.toggle('locked',locked);
  };
  $('#spellsLockBtn').addEventListener('click',()=>{
    S.spellsLocked=!S.spellsLocked;
    syncChrome(); renderSpellLevels(); save();
  });
  syncChrome();
}
// Compact slot tracker mirrored onto the Combat tab — a caster needs to spend slots mid-fight far
// more often than they need to edit the spellbook, so this reads the same S.spellLevels data as
// the Spells tab instead of asking the player to tab away and back for every slot spent. Hidden
// entirely for non-casters and re-rendered by renderSpellLevels() so both stay in sync no matter
// which tab the click happened on.
function renderCombatSlots(){
  const panels=$$('.ov-spellslots-panel'), lists=$$('.ov-spellslots-list');
  if(!panels.length||!lists.length) return; // Combat/Overview may not be built yet on first boot
  const isCaster=!!S.spellAbility;
  panels.forEach(p=>p.style.display=isCaster?'':'none');
  if(!isCaster) return;
  const levels=S.spellLevels.map((lv,L)=>({lv,L})).filter(x=>x.L>0&&x.lv.total>0);
  const html = levels.length ? levels.map(({lv,L})=>`
    <div class="cslot-row tier${spellTier(L)}">
      <span class="cslot-lvl">${toRoman(L)}</span>
      <div class="pips cslot-pips">${Array.from({length:lv.total},(_,i)=>
        `<button class="pip ${i<lv.used?'used':''}" data-cslotpip="${L}.${i}" title="Level ${L} slot"></button>`).join('')}</div>
    </div>`).join('') : '<p class="prep-note" style="margin:0">No slot totals set yet — set them on the Spells tab.</p>';
  lists.forEach(l=>l.innerHTML=html);
  renderCockpitCards(); // spell-card slot pips mirror this data — keep them in step
}
function wireCombatSlots(){
  document.addEventListener('click',e=>{
    const p=e.target.closest('[data-cslotpip]'); if(!p) return;
    const [L,i]=p.dataset.cslotpip.split('.').map(Number);
    const lv=S.spellLevels[L];
    lv.used = (i<lv.used) ? i : i+1;
    renderSpellLevels(); save(); // also refreshes this tracker — keeps Combat/Spells/Overview in sync
  });
}
// Tap-to-expand detail (range/duration/DC/wikidot link) for edit mode's ℹ button — delegated
// once on the persistent container so it survives every renderSpellLevels() re-render. Locked/
// reading mode gets the same depth of detail through the Tome Grid's modal instead (see
// wireSpellModal) rather than an inline expand, since there's no row left to expand in place.
function wireSpellDetails(){
  $('#spellLevels').addEventListener('click',e=>{
    const btn=e.target.closest('[data-spellinfo]');
    if(btn) btn.closest('.spell-entry').classList.toggle('open');
  });
}
// Prepared toggles for a Tome Grid card, wired once here for both places its dot can appear —
// the grid card itself, and (when open) the modal showing the same spell — so tapping either one
// updates both without a full re-render of either.
function togglePrep(L,i){
  const sp=S.spellLevels[L].spells[i]; if(!sp) return;
  sp.prep=!sp.prep;
  $$(`[data-prep="${L}.${i}"]`).forEach(d=>d.classList.toggle('on',sp.prep));
  save();
}
function openSpellModal(L,i){
  const sp=S.spellLevels[L].spells[i]; if(!sp) return;
  const panel=$('#spellModalPanel');
  panel.className='modal spell-modal tier'+spellTier(L);
  panel.innerHTML=spellModalHTML(sp,L,i);
  $('#spellModalBg').classList.add('open');
}
function closeSpellModal(){ $('#spellModalBg').classList.remove('open'); }
// Whole card is the tap target — clicking a Tome Grid card opens its full detail as a modal
// instead of reflowing the grid in place. Delegated on #spellLevels (survives every
// renderSpellLevels() re-render) and checks data-prep first so tapping the dot never also
// opens the card underneath it.
function wireSpellModal(){
  $('#spellLevels').addEventListener('click',e=>{
    const dot=e.target.closest('[data-prep]');
    if(dot){ e.stopPropagation(); const [L,i]=dot.dataset.prep.split('.').map(Number); togglePrep(L,i); return; }
    const card=e.target.closest('[data-spellcard]');
    if(card){ const [L,i]=card.dataset.spellcard.split('.').map(Number); openSpellModal(L,i); }
  });
  $('#spellModalPanel').addEventListener('click',e=>{
    const dot=e.target.closest('[data-prep]');
    if(dot){ const [L,i]=dot.dataset.prep.split('.').map(Number); togglePrep(L,i); }
  });
  $('#spellModalBg').addEventListener('click',e=>{
    if(e.target.id==='spellModalBg'||e.target.closest('[data-spellmodalclose]')) closeSpellModal();
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&$('#spellModalBg').classList.contains('open')) closeSpellModal();
  });
}
// Searchable spell index — same tap-to-add pattern as the Feature/Race library search. Picking
// a result auto-places it in its correct level bucket, so you don't have to know which section
// to scroll to first.
function wireSpellLibrary(){
  const input=$('#spellSearch'), panel=$('#spellResults'); if(!input) return;
  const levelLabel=lv=>lv===0?'Cantrips':lv+(lv===1?'st':lv===2?'nd':lv===3?'rd':'th')+' Level';
  const list=Object.values(SPELL_DB);
  const matches=(e,q)=>!q||srch(e.n).includes(q)||srch(SP_SCHOOL[e.sc]).includes(q);
  function renderResults(){
    const q=input.value.trim().toLowerCase();
    const items=list.filter(e=>matches(e,q)).sort((a,b)=>a.lv-b.lv||a.n.localeCompare(b.n));
    if(!items.length){ panel.innerHTML='<div class="empty">No matches</div>'; return; }
    let lastLv=null, html='';
    items.forEach(e=>{
      if(e.lv!==lastLv){ html+=`<div class="grp">${levelLabel(e.lv)}</div>`; lastLv=e.lv; }
      html+=`<div class="item tier${spellTier(e.lv)}" data-spellpick="${esc(e.n)}"><span class="sp-badge">${SP_ICON[e.sc]||''}</span> ${esc(e.n)}<small>${esc(SP_SCHOOL[e.sc])}${e.t.endsWith('r')?' · ritual':''}</small></div>`;
    });
    panel.innerHTML=html;
  }
  const open=()=>{ renderResults(); panel.classList.add('open'); };
  const close=()=>panel.classList.remove('open');
  input.addEventListener('focus',open);
  input.addEventListener('input',open);
  panel.addEventListener('click',e=>{
    const item=e.target.closest('[data-spellpick]'); if(!item) return;
    const sp=SPELL_DB[item.dataset.spellpick.toLowerCase()]; if(!sp) return;
    const desc=spellDescDefault(sp.n), dmg=spellRulesCallout(desc).damage;
    S.spellLevels[sp.lv].spells.push({name:sp.n,prep:false,meta:spellMetaDefault(sp.n),desc,
      ...spellTagsDefault(sp.n),dmg:dmg?dmg.label:'',dmgType:dmg?(dmg.heal?'heal':spellDmgTypeFromLabel(dmg.label)):''});
    input.value=''; close();
    renderSpellLevels(); save();
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('#spellSearch') && !e.target.closest('#spellResults')) close();
  });
}

// Free-text boxes (spell desc, feature desc, notes) default to a couple lines tall with a manual
// drag-handle to resize. Left alone, anything typed past that default height just gets clipped
// out of view until you notice and drag it open yourself. Grow the box to fit what's actually in
// it instead, so typed text is never hidden behind a resize you have to remember to do.
function autoGrow(el){ el.style.height='auto'; el.style.height=el.scrollHeight+'px'; }
// Shared wiring for list inputs and delete buttons
const RERENDER = {attacks:renderAttacks,features:fxRefresh,
                  notes:renderNotes,spellLevels:renderSpellLevels};
// opts.confirmDel(el): when given, returning a truthy message pops the app's own themed
// "Are you sure?" dialog (uiConfirm) before deleting that row — returning falsy skips the prompt
// for that particular row. Callers that don't pass it keep the old immediate-delete behavior.
function wireList(container,opts={}){
  $$(container+' [data-li]').forEach(el=>{
    if(el.tagName==='TEXTAREA') autoGrow(el);
    el.addEventListener('input',()=>{
      setPath(S,el.dataset.li,el.value);
      if(el.tagName==='TEXTAREA') autoGrow(el);
      save();
    });
  });
  $$(container+' [data-del]').forEach(b=>{
    b.addEventListener('click',()=>{
      const doDelete=()=>{
        const parts=b.dataset.del.split('.');
        const idx=+parts.pop();
        const arr=getPath(S,parts.join('.'));
        arr.splice(idx,1);
        RERENDER[parts[0]](); save();
      };
      const msg=opts.confirmDel&&opts.confirmDel(b);
      if(msg) uiConfirm(msg,{title:'Delete?',ok:'Delete',danger:true}).then(ok=>{ if(ok) doDelete(); });
      else doDelete();
    });
  });
}
function focusLast(container){
  const inputs=$$(container+' input[type=text]');
  if(inputs.length) inputs[inputs.length-1].focus();
}

// ---------- Calculations ----------
function recalc(){
  renderBuildTheme();
  const P=num(S.profBonus);
  // Features whose uses-per-rest are tied to a stat (proficiency bonus — Orc's Adrenaline Rush,
  // Harengon's Rabbit Hop — or an ability modifier — Bardic Inspiration, Divine Sense) auto-rescale
  // here, so leveling up or raising that ability keeps their max uses correct without the player
  // having to edit the number by hand.
  let scaledUsesChanged=false;
  S.features.forEach(f=>{
    const sv=usesScaleValue(f.usesScale,f.usesScaleBonus);
    if(sv==null) return;
    if(num(f.usesMax)!==sv){ f.usesMax=sv; scaledUsesChanged=true; }
    if(num(f.usesUsed)>f.usesMax){ f.usesUsed=f.usesMax; scaledUsesChanged=true; }
  });
  // Both views read the same f.usesMax — without renderFeatures() here, the Features tab's own
  // "= N" badge went stale after an ability score change until something else forced a re-render.
  if(scaledUsesChanged){ renderFeatures(); renderCombatFeatures(); }
  // ability modifiers (base score + racial bonus + temporary adjustment)
  ABILITIES.forEach(([k])=>{
    $$(`[data-abmod="${k}"]`).forEach(el=>el.textContent=fmt(amod(k)));
    const rb=racialBonus(k), ab=asiBonus(k), tp=tempAbilityDelta(k), tot=score(k);
    const parts=[];
    if(rb) parts.push(`<b>+${rb}</b> race`);
    if(ab) parts.push(`<b>+${ab}</b> ASI`);
    if(tp) parts.push(`<b style="color:${tp<0?'var(--red)':'var(--green)'}">${fmt(tp)}</b> temp`);
    const fb=fxAbility(k);
    if(fb) parts.push(`<b style="color:${fb<0?'var(--red)':'var(--green)'}">${fmt(fb)}</b> active`);
    let txt=parts.length?parts.join(', ')+` → ${tot}`:'';
    if(tot-Math.max(0,fb)>20) txt+=` <span style="color:var(--red)">over 20!</span>`;
    $$(`[data-abrace="${k}"]`).forEach(el=>el.innerHTML=txt);
    $$(`[data-abtempval="${k}"]`).forEach(el=>el.textContent=tp?fmt(tp):'±0');
    $$(`[data-abcard="${k}"]`).forEach(el=>el.classList.toggle('temp-down',tp<0));
    $$(`[data-abcard="${k}"]`).forEach(el=>el.classList.toggle('temp-up',tp>0));
  });
  // saving throws (manual proficiency OR granted by a feature effect)
  ABILITIES.forEach(([k])=>{
    const b=saveTotal(k);
    $$(`[data-savebonus="${k}"]`).forEach(el=>el.textContent=fmt(b));
  });
  // skills (manual proficiency OR granted by a feature effect)
  SKILLS.forEach(([k,,ab])=>{
    const b=skillTotal(k);
    $$(`[data-skillbonus="${k}"]`).forEach(el=>el.textContent=fmt(b));
    // keep situational badges fresh (each visible badge = one note whose effect still changes the number, in order)
    const visNotes=fxNotes(k).filter(n=>noteBadge(k,ab,n)!=null);
    $$(`[data-notemath="${k}"]`).forEach((el,i)=>{
      const n=visNotes[i]; if(!n) return;
      const tip=n.cond?`<span class="sk-tip">${esc(n.cond)}</span>`:'';
      el.innerHTML=`★ ${esc(n.src)} <b>${esc(noteBadge(k,ab,n))}</b>${tip}`;
    });
  });
  // derived stats (with flat feature bonuses)
  const dex=amod('dex');
  const perception=passiveOf('perception',fxStat('passive'));
  setCalc('passiveInv',passiveOf('investigation'));
  setCalc('passiveIns',passiveOf('insight'));
  setCalc('initiative',fmt(dex+num(S.initiativeMisc)+fxStat('init')));
  setCalc('passive',perception);
  setCalc('prof',fmt(P));
  // hit dice remaining
  const hdc=hdCount();
  setCalc('hd',hdc.n?`${Math.max(0,hdc.n-num(S.hdUsed))}/${hdc.n}${hdc.die}`:'—');
  // AC engine: when auto mode is on, armor + DEX + shield drives the AC field
  const eq=S.equip||{};
  if(eq.acAuto){
    S.ac=computedBaseAC()+fxStat('ac');
    $$('[data-bind="ac"]').forEach(el=>{if(el!==document.activeElement)el.value=S.ac;});
  }
  const hudAC=$('#hudAC');
  if(hudAC){
    const a=ARMORS[eq.armor]||ARMORS.none;
    const dexB=Math.min(amod('dex'),a.dex===99?999:a.dex);
    const total=computedBaseAC()+fxStat('ac');
    hudAC.innerHTML='<small>AC</small><b>'+total+'</b>';
    syncDoll();
    const bits=[`${a.n.split(' (')[0]} ${a.base}`,`DEX ${fmt(dexB)}`];
    if(num(eq.armorMagic)) bits.push(`magic ${fmt(num(eq.armorMagic))}`);
    if(eq.shield) bits.push(`shield +${2+num(eq.shieldMagic)}`);
    if(fxStat('ac')) bits.push(`features ${fmt(fxStat('ac'))}`);
    const warns=[];
    if(a.str&&score('str')<a.str) warns.push(`needs STR ${a.str} — speed −10 ft`);
    if(a.sd) warns.push('stealth disadvantage');
    $('#hudACnote').innerHTML=bits.join(' · ')+(warns.length?` <span style="color:var(--red)">⚠ ${warns.join(' · ')}</span>`:'')+(eq.acAuto?'':' (preview — enable to apply)');
  }
  // HUD formulas — a short, always-visible breakdown under each value, no tapping required.
  // Comma-separated, not "+"-joined: "10 + Wis +2 + trained +3" reads as one ambiguous run of
  // plus signs; "10, Wis +2, trained +3" has an unambiguous boundary around each term.
  //
  // Two different kinds of feature contribution get folded in, and they are NOT the same thing:
  // an fx of type 'stat' is unconditional and already inside the number shown, so it joins the
  // base line like any other term. An fx of type 'statnote' is situational (e.g. Dread Ambusher's
  // "+2 at the start of the fight") — it is deliberately left OUT of the total (that's the whole
  // point of a reminder vs. a bonus), so it can't just join the same line as the base terms without
  // looking counted when it isn't. Instead its amount becomes a big "+N" beside the value itself
  // (data-fxmod — impossible to miss) and its source/condition drops to a plain line underneath.
  const alwaysText=k=>allFx().filter(x=>x.t==='stat'&&x.stat===k).map(x=>`${x.src} ${fmt(fxVal(x))}`);
  const condList=k=>{
    const list=fxStatRems(k).map(r=>({
      amt: (r.n!=null&&String(r.n).trim()!=='') ? fxAmount(r.n) : null,
      label: r.src+(r.cond?` — ${r.cond}`:'')
    }));
    // Built-in conditions (Prone, Restrained, Grappled...) aren't features and carry no fx array
    // of their own — activeSpeedNotes() is what surfaces them here instead, same "reminder under
    // the stat" treatment, flagged so it renders in ember like any other currently-active warning.
    if(k==='speed') activeSpeedNotes().forEach(label=>list.push({amt:null,label,warn:true}));
    return list;
  };
  const acA=ARMORS[eq.armor]||ARMORS.none;
  const acDexB=Math.min(amod('dex'),acA.dex===99?999:acA.dex);
  const acParts=[`${acA.n.split(' (')[0]} ${acA.base}`,`Dex ${fmt(acDexB)}`];
  if(num(eq.armorMagic)) acParts.push(`magic ${fmt(num(eq.armorMagic))}`);
  if(eq.shield) acParts.push(`shield +${2+num(eq.shieldMagic)}`);
  acParts.push(...alwaysText('ac'));
  const acFormulaTotal=computedBaseAC()+fxStat('ac');
  // AC is a manually-typed field (nothing here is enforced), so the formula's own total can
  // legitimately differ from the number above it — spell that out instead of implying they match.
  const acSuffix=acFormulaTotal===num(S.ac)?'':` = ${acFormulaTotal}`;
  const HUD_BASE={
    ac: acParts.join(', ')+acSuffix,
    init: [`Dex ${fmt(dex)}`].concat(num(S.initiativeMisc)?[`misc ${fmt(num(S.initiativeMisc))}`]:[]).concat(alwaysText('init')).join(', '),
    speed: alwaysText('speed').join(', '),
    prof: `Level ${num(S.level)||1}`,
    passive: [`10`,`Wis ${fmt(amod('wis'))}`].concat(effSkill('perception')?[`${effSkill('perception')===2?'expertise':'trained'} ${fmt(effSkill('perception')*P)}`]:[])
      .concat((()=>{ const l=tmFor('skill','wis','perception'), f=tmFlat(l), e=tmEdge(l);
        return (f?[`temp ${fmt(f)}`]:[]).concat(e==='adv'?['advantage +5']:e==='dis'?['disadvantage -5']:[]); })())
      .concat(alwaysText('passive')).join(', '),
    vision: alwaysText('vision').join(', '),
    hpmax: alwaysText('hpmax').join(', ')
  };
  const HUD_COND={ac:condList('ac'),init:condList('init'),speed:condList('speed'),passive:condList('passive'),vision:condList('vision'),hpmax:condList('hpmax')};
  Object.keys(HUD_BASE).forEach(k=>{
    const cond=HUD_COND[k]||[];
    const condHtml=cond.length?`<span class="ckv-cond">${cond.map(c=>`<span class="${c.warn?'ckv-cond-warn':''}">${esc(c.label)}</span>`).join('<br>')}</span>`:'';
    $$(`[data-fxform="${k}"]`).forEach(el=>el.innerHTML=esc(HUD_BASE[k])+condHtml);
    const amts=cond.map(c=>c.amt).filter(a=>a!=null);
    const modText=amts.length?amts.map(fmt).join('/'):'';
    $$(`[data-fxmod="${k}"]`).forEach(el=>el.textContent=modText);
  });
  // spellcasting
  const sca=spellDCAtk();
  setCalc('spellDC', sca.dc!=null?sca.dc:'—');
  setCalc('spellAtk', sca.atk!=null?fmt(sca.atk):'—');
  setCalc('spellAbilityMod', S.spellAbility?fmt(amod(S.spellAbility)):'—');
  // Attack rows stay in sync with ability/proficiency/magic/buff/roll changes. Each of these
  // data-atk* markers can appear more than once for the same attack at the same time (the
  // Attacks panel row, its "Do Something" grid card, and — if queued up — its Turn Plan step
  // all show Hit/Damage; the grid card and plan step skip the roll/Final bit). A single `$`
  // lookup only touches the first match in DOM order, so whichever of those happened to render
  // first silently "won" and the rest went stale — most visibly Final never updating in the
  // Attacks panel itself once that same attack was also queued on the turn plan. `$$` updates
  // every instance instead.
  S.attacks.forEach((a,i)=>{
    const s=atkSummary(a);
    $$(`[data-atkview="${i}"]`).forEach(el=>el.textContent=s.bonus);
    $$(`[data-atkbreak="${i}"]`).forEach(el=>el.textContent=s.breakdown);
    $$(`[data-atkdmg="${i}"]`).forEach(el=>el.textContent=s.dmg);
    $$(`[data-atkdmgbreak="${i}"]`).forEach(el=>el.textContent=s.dmgBreakdown);
    $$(`[data-atkfinal="${i}"]`).forEach(el=>el.textContent=s.finalDamage!=null?s.finalDamage:'—');
  });
  // hp bar + clamp (effective max includes feature bonuses like Tough)
  const max=Math.max(0,num(S.hpMax)+fxStat('hpmax'));
  const cur=Math.max(0,num(S.hpCurrent));
  const temp=Math.max(0,num(S.hpTemp));
  // Temp HP rides the same bar as a blue segment stacked after current HP. The bar's scale
  // widens to fit (max HP + temp) whenever temp is active, so the blue segment stays visible
  // even at full HP instead of being squeezed into whatever room was left under 100%.
  const scale=Math.max(max,cur)+temp;
  const curPct=scale?cur/scale*100:0;
  const tmpPct=scale?Math.min(100-curPct,temp/scale*100):0;
  $$('.hp-fill').forEach(f=>f.style.width=curPct+'%');
  $$('.hp-temp-fill').forEach(f=>{ f.style.insetInlineStart=curPct+'%'; f.style.width=tmpPct+'%'; });
  $$('.hp-bar').forEach(bar=>bar.classList.toggle('has-temp',num(S.hpTemp)>0));
  // bloodied / critical feedback directly on the real HP bar(s) — no separate decorative copy
  const hpPct=max?cur/max:1;
  $$('.hp-bar').forEach(bar=>{ bar.classList.toggle('low',hpPct<=.5&&hpPct>.25); bar.classList.toggle('critical',hpPct<=.25); });
  // At 0 HP the whole binder dims under a slow red vignette (see .fx-vignette) — you are dying,
  // and the sheet should feel it on every tab, not just the HP bar on Combat.
  const dying=max>0&&cur<=0; if(dying) fxLayer(); // the vignette layer is lazy; make sure it exists to dim
  document.body.classList.toggle('hp-zero',dying);
  // Combat tab's sticky mini-HUD — the one thing you always need in sight while scrolling
  setCalc('chudHp',`${cur}/${max}`);
  setCalc('chudAc',num(S.ac));
  // Death saves takeover: out of sight while up, front and center at 0 HP.
  const dp=$('#ckDeathPanel');
  if(dp){
    const down=cur<=0;
    dp.classList.toggle('ck-collapsed',!down&&!(S.cockpit&&S.cockpit.showDeath));
    dp.classList.toggle('ck-down',down);
  }
  // inspiration
  const insp=$('#inspBtn');
  if(insp){insp.classList.toggle('on',!!S.inspiration);
    insp.textContent=S.inspiration?'★ Inspired':'Inspiration';}
  renderOverviewIdentity(); renderOverviewSkillChips(); renderOverviewWealth(); renderOverviewWhisper();
  document.title=(S.name?S.name+' — ':'')+'Character Binder';
}
function setCalc(key,val){ $$(`[data-calc="${key}"]`).forEach(el=>el.textContent=val); }

// ---------- Overview identity banner: crest, level-up outlook, XP ----------
// Level-up outlook (next ASI/feat, next proficiency bump) is level-based, not XP-based, so it
// still means something for tables that level by milestone and never touch the XP field below.
function renderOverviewIdentity(){
  const panel=$('#ovIdentity'); if(!panel) return;
  const accent=CLASS_COLOR[S.classId]||'#c9a227';
  panel.style.setProperty('--accent',accent);
  panel.style.setProperty('--accent-dim',accent+'30');
  const icon=$('#ovIdIcon');
  if(icon){
    const f=CLASS_ICON[S.classId];
    if(f) icon.innerHTML=giHTML(f); else icon.textContent=((S.name||'').trim()[0]||'?').toUpperCase();
  }
  const lvl=Math.max(1,Math.min(20,num(S.level)||1));
  const nextAsi=asiLevels(S.classId).find(L=>L>lvl);
  const nextBump=[5,9,13,17].find(L=>L>lvl);
  const outlook=[];
  if(nextAsi) outlook.push(`Next ASI/Feat at level ${nextAsi}`);
  if(nextBump) outlook.push(`Proficiency +${2+Math.floor((nextBump-1)/4)} at level ${nextBump}`);
  const outlookEl=$('#ovOutlook');
  if(outlookEl){ outlookEl.textContent=outlook.join(' · '); outlookEl.style.display=outlook.length?'':'none'; }
  // XP: the input always sits here for tables that track it; the bar/threshold text only shows
  // once there's a real number in it, so milestone-leveling tables just never see it.
  const xpVal=num(S.xp), next=XP_THRESHOLDS[lvl+1];
  let xpHtml=`<input type="text" class="ov-xp-in" data-li="xp" value="${esc(S.xp)}" placeholder="XP — tap to track">`;
  if(xpVal>0 && lvl<20 && next!=null){
    const prev=XP_THRESHOLDS[lvl]||0;
    const pct=Math.max(0,Math.min(100,(xpVal-prev)/Math.max(1,next-prev)*100));
    xpHtml+=`<div class="ov-xp-bar"><div class="ov-xp-fill" style="width:${pct}%"></div></div>
      <span class="ov-xp-note">${(next-xpVal).toLocaleString()} to level ${lvl+1}</span>`;
  }
  const xpBox=$('#ovXp');
  if(xpBox){ xpBox.innerHTML=xpHtml; wireList('#ovXp'); }
}
// ---------- Overview trained-skill chips: proficient/expertise, plus pinned favorites ----------
// Computes its own bonus text (rather than the data-skillbonus multi-target trick) since chips
// are (re)created inside recalc() itself — a data-skillbonus span born after recalc()'s skill
// loop already ran would sit at its "+0" placeholder until the next keystroke elsewhere.
// Every chip — trained or pinned — can be hidden from this card (✕). Trained skills go into
// ovHidden (the actual proficiency on the Skills tab is untouched, just suppressed here);
// pinned favorites are simply un-pinned. Both come back through the one "+ Show a skill…"
// picker, so there's a single place to manage what this card is allowed to clutter itself with.
function renderOverviewSkillChips(){
  const box=$('#ovSkillChips'); if(!box) return;
  S.favSkills=S.favSkills||[];
  S.ovHidden=S.ovHidden||[];
  const P=num(S.profBonus);
  const withBonus=([k,label,ab])=>({k,label,ab,eff:effSkill(k),b:skillTotal(k)});
  const trained=SKILLS.map(withBonus).filter(r=>r.eff>0&&!S.ovHidden.includes(r.k));
  const hiddenTrained=SKILLS.map(withBonus).filter(r=>r.eff>0&&S.ovHidden.includes(r.k));
  // A favorite that later becomes proficient just shows through the "trained" row above instead
  // of a second copy — favSkills itself is left untouched so it re-appears here if un-trained.
  const pinned=SKILLS.filter(([k])=>S.favSkills.includes(k)).map(withBonus).filter(r=>r.eff===0);
  // Feature effects read straight off the chip's own line ("+3 or +6 if ★ Natural Explorer")
  // via skillInlineFxHTML — plain text, always visible, nothing to tap open. That's the whole
  // point of this card: everything relevant to the skill in one glance.
  // Each row's background carries a faint fade in its own ability's color — the exact same
  // STR/DEX/CON/INT/WIS/CHA accents the Skills tab colors its ability groups with — so a skill's
  // governing ability reads at a glance here too, without needing a legend.
  const chipHtml=r=>{
    const fx=skillInlineFxHTML(r.k,r.ab);
    return `<div class="ov-skrow ab-${r.ab}">
      <button class="ov-skchip" data-ovsktab>
        <span class="ov-skname">${esc(r.label)}</span>
        <span class="ov-skbonus">${fmt(r.b)}</span>
        <span class="ov-skdots">${r.eff===2?'●●':'●'}</span>
      </button>
      ${fx?`<span class="ov-skfx">${fx}</span>`:''}
      <button class="ov-skhide" data-ovskhide="${r.k}" title="Hide from Overview">✕</button>
    </div>`;
  };
  const pinHtml=r=>{
    const fx=skillInlineFxHTML(r.k,r.ab);
    return `<div class="ov-skrow fav ab-${r.ab}">
      <span class="ov-skchip fav">
        <span class="ov-skpin" title="Pinned — not currently trained">◈</span>
        <span class="ov-skname">${esc(r.label)}</span>
        <span class="ov-skbonus">${fmt(r.b)}</span>
      </span>
      ${fx?`<span class="ov-skfx">${fx}</span>`:''}
      <button class="ov-skhide" data-ovskunfav="${r.k}" title="Unpin from Overview">✕</button>
    </div>`;
  };
  const rows=trained.map(chipHtml).join('')+pinned.map(pinHtml).join('');
  const pickable=SKILLS.filter(([k])=>!S.favSkills.includes(k)&&effSkill(k)===0);
  const addOptions=hiddenTrained.map(r=>`<option value="h:${r.k}">${esc(r.label)} (trained, hidden)</option>`).join('')
    + pickable.map(([k,label])=>`<option value="p:${k}">${esc(label)}</option>`).join('');
  box.innerHTML = (rows||'<p class="prep-note" style="margin:0 0 6px">No skills shown — pick proficiencies on the Skills tab, or add one below.</p>')
    + (addOptions ? `<select class="add-btn" data-ovskadd>
        <option value="">+ Show a skill…</option>
        ${addOptions}
      </select>` : '');
  $$('[data-ovsktab]').forEach(b=>b.addEventListener('click',()=>showTab('skills')));
  $$('[data-ovskhide]').forEach(b=>b.addEventListener('click',()=>{
    if(!S.ovHidden.includes(b.dataset.ovskhide)) S.ovHidden.push(b.dataset.ovskhide);
    renderOverviewSkillChips(); save();
  }));
  $$('[data-ovskunfav]').forEach(b=>b.addEventListener('click',()=>{
    S.favSkills=S.favSkills.filter(k=>k!==b.dataset.ovskunfav);
    renderOverviewSkillChips(); save();
  }));
  const picker=$('[data-ovskadd]');
  if(picker) picker.addEventListener('change',()=>{
    if(!picker.value) return;
    const [kind,key]=picker.value.split(':');
    if(kind==='h') S.ovHidden=S.ovHidden.filter(k=>k!==key);
    else S.favSkills.push(key);
    renderOverviewSkillChips(); save();
  });
}
// ---------- Overview wealth + attunement ----------
// The 3-item limit, raised by the Artificer's Magic Item Adept/Savant/Master (4 at 10th, 5 at 14th, 6 at 18th).
function attuneLimit(){
  if(S.classId!=='artificer') return 3;
  const l=num(S.level); return l>=18?6:l>=14?5:l>=10?4:3;
}
function renderOverviewWealth(){
  const box=$('#ovWealth'); if(!box) return;
  const gold=S.money.gp+S.money.pp*10+Math.floor((S.money.sp+S.money.ep*5)/10+S.money.cp/100);
  const attuned=S.equipment.filter(e=>e.att&&(e.name||'').trim());
  box.innerHTML=`
    <div class="ov-wealth-total">${gold.toLocaleString()}<span> gp equiv.</span></div>
    <div class="ov-wealth-coins">${['cp','sp','ep','gp','pp'].map(c=>`<span>${num(S.money[c])} ${c.toUpperCase()}</span>`).join('')}</div>
    <div class="ov-attune-head">✦ Attunement <b class="${attuned.length>attuneLimit()?'ov-attune-over':''}">${attuned.length}/${attuneLimit()}</b></div>
    ${attuned.length
      ? `<ul class="ov-attune-list">${attuned.map(e=>`<li>${esc(e.name)}</li>`).join('')}</ul>`
      : '<p class="prep-note" style="margin:0">Nothing attuned — flag a Magic item with ✦ on the Inventory tab.</p>'}`;
}
// ---------- Overview character whisper: one line per non-empty personality field ----------
function renderOverviewWhisper(){
  const box=$('#ovWhisper'); if(!box) return;
  // Secrets stay off this at-a-glance strip on purpose — everything else here is a quick
  // reminder of how to play the character, but a secret is something they're keeping quiet.
  const fields=[['personality','Traits'],['ideals','Ideals'],['bonds','Bonds'],['flaws','Flaws'],
    ['goals','Goals']]
    .filter(([k])=>(S[k]||'').trim());
  box.style.display = fields.length ? '' : 'none';
  box.innerHTML = fields.map(([k,label])=>{
    const v=S[k].trim().split('\n')[0];
    // <bdi>: the player's line keeps its own direction next to the label (English text under a
    // Hebrew label would otherwise get its full stop on the wrong end).
    return `<p class="ov-whisper-line" data-ovwhisper><b>${label}.</b> <bdi>${esc(v.slice(0,140))}${v.length>140?'…':''}</bdi></p>`;
  }).join('');
  $$('[data-ovwhisper]').forEach(p=>p.addEventListener('click',()=>showTab('character')));
}
// Stress is tracked, not wired into every ability/save/skill/attack number the way a feature
// effect would be — same idea as every other situational modifier on this sheet (see the ★
// reminders elsewhere): the sheet tells you the penalty, you apply it yourself when you roll.
// Baking it into 20-odd bonus displays across four tabs would be a much bigger, riskier change
// for a homebrew rule that's really just "read this number, subtract it."
const STRESS_MAX=10;
function renderOverviewStress(){
  const ring=$('#stressRing'); if(!ring) return;
  const val=Math.max(0,Math.min(STRESS_MAX,num(S.stress)));
  const pct=Math.round(val/STRESS_MAX*100);
  ring.style.setProperty('--pct',pct);
  ring.classList.toggle('mid',pct>=40&&pct<70);
  ring.classList.toggle('high',pct>=70);
  $('#stressNum').textContent=val;
  $('#stressNote').textContent = val>0
    ? `Apply −${val} to every d20 roll while stressed.`
    : 'No stress — rolls are unaffected.';
}
function renderOverview(){
  renderOverviewIdentity(); renderOverviewSkillChips(); renderOverviewWealth(); renderOverviewWhisper();
  renderOverviewStress();
}
function wireStress(){
  $$('[data-stress]').forEach(b=>b.addEventListener('click',()=>{
    S.stress=Math.max(0,Math.min(STRESS_MAX,num(S.stress)+(+b.dataset.stress)));
    renderOverviewStress(); save();
  }));
}

// ---------- Character tab: portrait upload ----------
// Stored as a data URL right on S.portrait (so it rides along with export/import and the
// roster's per-character localStorage slot like any other field), but downscaled through a
// canvas first — an unscaled phone photo would blow past localStorage's ~5MB quota fast.
function renderCharacterPortrait(){
  syncHeaderPortrait();
  const box=$('#cpPortraitImg'), rm=$('#cpPortraitRemove'); if(!box) return;
  if(S.portrait){
    box.style.backgroundImage=`url("${S.portrait}")`;
    box.textContent='';
    if(rm) rm.style.display='';
  }else{
    box.style.backgroundImage='none';
    box.textContent='🎭';
    if(rm) rm.style.display='none';
  }
}
function wireCharacterPortrait(){
  const btn=$('#cpPortraitBtn'), file=$('#cpPortraitFile'), rm=$('#cpPortraitRemove');
  if(!btn || btn._bound) return; btn._bound=true;
  btn.addEventListener('click',()=>file.click());
  file.addEventListener('change',()=>{
    const f=file.files[0]; file.value=''; if(!f) return;
    const reader=new FileReader();
    reader.onload=()=>{
      const img=new Image();
      img.onload=()=>{
        const max=360, scale=Math.min(1,max/Math.max(img.width,img.height));
        const w=Math.round(img.width*scale), h=Math.round(img.height*scale);
        const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
        cv.getContext('2d').drawImage(img,0,0,w,h);
        S.portrait=cv.toDataURL('image/jpeg',.85);
        renderCharacterPortrait(); save();
      };
      img.src=reader.result;
    };
    reader.readAsDataURL(f);
  });
  rm.addEventListener('click',()=>{ S.portrait=''; renderCharacterPortrait(); save(); });
}

// ---------- Character tab: Backstory editor (drop cap, word count, expand) ----------
// A plain <textarea> can't host a real drop cap — ::first-letter plus float, which is what
// actually lets a book's opening letter sit tall while the next few LINES wrap around it, only
// applies to real rendered text, and a textarea's value isn't that; it's opaque to CSS. Backstory
// is a contenteditable div instead so ::first-letter can do the genuine multi-line wrap, with
// data-bind's job (state -> DOM -> state) done by hand in render/syncBackstoryFromEditor below.
// Codepoint ranges (not a regex literal, to keep the Hebrew/Arabic bounds unambiguous in source):
// Hebrew U+0591-U+07FF, Arabic Presentation Forms-A U+FB1D-U+FDFD, Forms-B U+FE70-U+FEFC.
function isRtlChar(ch){
  if(!ch) return false;
  const c=ch.codePointAt(0);
  return (c>=0x0591&&c<=0x07FF)||(c>=0xFB1D&&c<=0xFDFD)||(c>=0xFE70&&c<=0xFEFC);
}
// State -> DOM. Skipped while the box is focused so a character-switch mid-edit (or any other
// renderAll()) can't clobber the cursor position of an edit already in progress.
function renderBackstoryEditor(){
  const el=$('#cpBackstoryEdit'); if(!el || document.activeElement===el) return;
  el.innerHTML = esc(S.backstory||'').replace(/\n/g,'<br>');
  updateBackstoryMeta();
}
// DOM -> state, on every keystroke. innerText (not textContent) is what turns each <br> or block
// boundary the browser inserted for Enter back into a '\n' — textContent would silently drop them
// and glue every line into one run-on paragraph.
function syncBackstoryFromEditor(){
  const el=$('#cpBackstoryEdit'); if(!el) return;
  const text=el.innerText.replace(/\n+$/,'');
  S.backstory=text;
  // A browser can leave a stray empty line (a bare <br>) behind after deleting everything back to
  // nothing, which defeats the :empty CSS selector the placeholder depends on — force it clean.
  if(!text) el.innerHTML='';
  save();
  updateBackstoryMeta();
}
// Word count, the RTL flip (cap + whole block, since a float's side is a real layout commitment,
// not something plaintext auto-detection can make per line), and whether there's enough text for
// the "more below" fade + Expand button to earn their keep.
function updateBackstoryMeta(){
  const el=$('#cpBackstoryEdit'), wrap=$('#cpScrollBody'), count=$('#cpWordCount'), scroll=$('#cpScroll');
  if(!el) return;
  const text=S.backstory||'';
  if(wrap) wrap.classList.toggle('rtl',isRtlChar(text.trimStart().slice(0,1)));
  if(count){
    const words=text.trim()?text.trim().split(/\s+/).length:0;
    count.textContent = words ? `${words.toLocaleString()} word${words===1?'':'s'}` : '';
  }
  if(scroll) scroll.classList.toggle('cp-scroll-long', el.scrollHeight>el.clientHeight+4);
}
function wireBackstoryEditor(){
  const el=$('#cpBackstoryEdit'); if(!el || el._bound) return; el._bound=true;
  el.addEventListener('input',syncBackstoryFromEditor);
  // Force plain-text paste — otherwise pasting from Word/a web page drags in its own fonts,
  // colors and stray markup that would fight (and outlive, on every future render) the app's own.
  el.addEventListener('paste',e=>{
    e.preventDefault();
    document.execCommand('insertText',false,(e.clipboardData||window.clipboardData).getData('text/plain'));
  });
}
// Long backstories default to a capped, scrollable box (so one sprawling character doesn't push
// every panel below it halfway down the page) with an Expand button to read/write it in full.
function wireBackstoryExpand(){
  const btn=$('#cpExpandBtn'), scroll=$('#cpScroll'); if(!btn || btn._bound) return; btn._bound=true;
  btn.addEventListener('click',()=>{
    const open=scroll.classList.toggle('expanded');
    btn.textContent = open ? '⤡ Collapse' : '⤢ Expand';
    updateBackstoryMeta(); // recheck cp-scroll-long now that the height cap just changed
  });
}

// ---------- Add buttons (attacks / equipment / features / notes) ----------
const ADD_TEMPLATES = {
  attacks:()=>({name:'',weapon:'custom',die:'',dmgStat:'auto',magic:0,miscAtk:0,miscDmg:0,rolled:'',buffs:[]}),
  features:()=>({title:'',desc:'',fx:[],combat:false,usesMax:0,usesPer:'short',usesUsed:0,usesScale:'',levelAt:null,source:{kind:'custom'}}),
  notes:()=>({title:'',body:'',tags:[],session:nextSessionLabel()})
};
function wireAddButtons(){
  $$('[data-add]').forEach(b=>b.addEventListener('click',()=>{
    const key=b.dataset.add;
    S[key].push(ADD_TEMPLATES[key]());
    if(key==='notes'){
      NOTE_SEL=S.notes.length-1; NOTE_READING=true; noteSearchQuery=''; activeNoteFilters.clear();
      const q=$('#noteSearch'); if(q) q.value='';
    }
    RERENDER[key](); save();
    if(key==='notes') $('#notePage .nb-title')?.focus();
    else focusLast('#'+({attacks:'attackList',features:'featureList'})[key]);
  }));
  // Its own button rather than the generic data-add path above: a custom feat needs
  // source:{kind:'feat'} (not the generic 'custom') so it gets the "Feat" byline on this tab and
  // shows up under the Combat cockpit's Feats filter — everything else about it (title, description,
  // effects, combat tracking) is the same free-form editor as any other hand-written feature.
  $('#addFeatBtn')?.addEventListener('click',()=>{
    S.features.push({title:'',desc:'',fx:[],combat:false,usesMax:0,usesPer:'short',usesUsed:0,usesScale:'',levelAt:null,source:{kind:'feat',custom:true}});
    renderFeatures(); renderCombatFeatures(); save();
    focusLast('#featureList');
  });
}

// ---------- HP quick buttons ----------
function applyHpDelta(d){
  const before=num(S.hpCurrent)+num(S.hpTemp);
  if(d<0){ // damage soaks temp HP first (5e rule)
    let dmg=-d;
    const soak=Math.min(num(S.hpTemp),dmg);
    S.hpTemp=num(S.hpTemp)-soak; dmg-=soak;
    S.hpCurrent=Math.max(0,num(S.hpCurrent)-dmg);
  }else{
    S.hpCurrent=Math.min(num(S.hpMax)+fxStat('hpmax'),num(S.hpCurrent)+d);
  }
  const after=num(S.hpCurrent)+num(S.hpTemp);
  if(after<before) screenFlash('hit'); else if(after>before) screenFlash('heal');
  syncBound(); recalc(); save();
}
function wireHpButtons(){
  $$('[data-hp]').forEach(b=>b.addEventListener('click',()=>applyHpDelta(num(b.dataset.hp))));
  // The preset ±1/5/10 buttons cover the common cases; this is the escape hatch for anything
  // else — type the number a hit/heal actually did, apply it either direction, done.
  $$('[data-hpcustom]').forEach(b=>b.addEventListener('click',()=>{
    const inp=b.closest('.chud-custom')?.querySelector('.chud-customin'); if(!inp) return;
    const amt=Math.abs(num(inp.value)); if(!amt) return;
    applyHpDelta(num(b.dataset.hpcustom)*amt);
    inp.value='';
  }));
}

// ---------- Smart build: class & race presets ----------
const AB_NAMES=Object.fromEntries(ABILITIES);

// Fill the dropdowns to match current state (called on load & import)
const CLASS_ORDER=Object.keys(CLASSES);
const RACE_ORDER_BUILD=Object.keys(RACES);
// Which A/B image layer is currently on top for each hero, and the id last painted onto it —
// renderBuildTheme() only crossfades when the id actually changes (it's called on every recalc(),
// including level/subclass edits that shouldn't retrigger the portrait swap).
let bClassFront='A', bRaceFront='A', bLastClassId=null, bLastRaceId=null, bLastClassSrc=null, bLastRaceSrc=null;

// ---------- Chosen art (S.art) ----------
// look omitted = this sheet's own choice. A choice that has no picture for the current class/heritage
// (Blood Hunter, an exotic lineage) quietly falls back to the original art, and comes back if the
// player switches back — so the choice is never lost by browsing.
function classArtSrc(classId,look){
  if(look===undefined) look=(S.art||{}).cls;
  return (look&&CLASS_SCENES.includes(classId))?`class-art/${classId}-scene-${look}.jpg`:`class-art/${classId}-hero.jpg`;
}
function raceArtSrc(raceId,look){
  const img=RACE_IMG[raceId]; if(!img) return '';
  if(look===undefined) look=(S.art||{}).race;
  return (look&&RACE_LOOKS.includes(img))?`race-art/${img}-${look}.jpg`:`race-art/${img}.jpg`;
}
const LOOK_OPTS={
  cls:[['','Original art'],['a','Scene I'],['b','Scene II']],
  race:[['','Original art'],['male','Male'],['female','Female']],
};
// The swatches on a Build banner: one small picture per option, the current one ringed.
// Rebuilt only when what they'd show changes (renderBuildTheme runs on every recalc).
function renderLookPicker(kind){
  const box=$(kind==='cls'?'#bClassLook':'#bRaceLook'); if(!box) return;
  const id=kind==='cls'?S.classId:S.raceId;
  const has=kind==='cls'?CLASS_SCENES.includes(id):RACE_LOOKS.includes(RACE_IMG[id]);
  const cur=(S.art||{})[kind]||'';
  const key=has?id+'|'+cur:'';
  if(box.dataset.key===key) return; box.dataset.key=key;
  box.hidden=!has;
  box.innerHTML=has?LOOK_OPTS[kind].map(([v,t])=>{
    const src=kind==='cls'?classArtSrc(id,v):raceArtSrc(id,v);
    return `<button type="button" class="bLookBtn ${kind==='race'?'bLookRace':''} ${v===cur?'on':''}" data-v="${v}"
      title="${t}" aria-label="${t}" aria-pressed="${v===cur}" style="background-image:url('${src}')"></button>`;
  }).join(''):'';
  if(!box.onclick) box.onclick=e=>{
    const b=e.target.closest('.bLookBtn'); if(!b) return;
    S.art=Object.assign({cls:'',race:''},S.art,{[kind]:b.dataset.v});
    save(); renderBuildTheme();
  };
}
// The page backdrop (.scene) wears this hero's class art (picked scene or the original) under its
// shading; the header banner shows the same picture. Two layers so a change crossfades, and the new
// picture is only faded in once it has loaded (no flash of an empty layer).
let lastHeaderArt=null, sceneFront='A', sceneArtSeq=0;
function syncHeaderArt(){
  const src=S.classId&&CLASSES[S.classId]?classArtSrc(S.classId):'';
  if(src===lastHeaderArt) return; lastHeaderArt=src;
  const h=document.querySelector('header');
  if(h){ h.style.setProperty('--hdr-art',src?`url("${src}")`:'none'); h.classList.toggle('has-art',!!src); }
  const scene=$('#scene'), seq=++sceneArtSeq;
  if(!scene) return;
  if(!src){ $$('.scene-art').forEach(el=>el.classList.remove('on')); scene.classList.remove('has-art'); return; }
  const img=new Image();
  img.onload=img.onerror=()=>{
    if(seq!==sceneArtSeq) return; // a newer pick arrived while this one loaded
    const to=sceneFront==='A'?'B':'A', show=$('#sceneArt'+to), hide=$('#sceneArt'+sceneFront);
    show.style.backgroundImage=`url("${src}")`;
    show.classList.add('on'); hide.classList.remove('on');
    sceneFront=to; scene.classList.add('has-art');
  };
  img.src=src;
}

// Swaps which of an A/B <img> pair is on top. from/to are resolved once by the caller and
// applied to every layer-pair together (bg + portrait), so paired layers can't drift out of
// sync the way they would if each call independently flipped a shared tracker.
function crossfadeImg(prefix,from,to,src){
  const show=$('#'+prefix+to), hide=$('#'+prefix+from);
  if(!show||!hide) return;
  if(src) show.src=src;
  show.classList.add('visible'); hide.classList.remove('visible');
}

function setBuildPicker(id,open,scroll){
  const p=$('#'+id); if(!p) return;
  p.hidden=!open;
  $$(`.bChangeBtn[data-bpick="${id}"]`).forEach(b=>b.setAttribute('aria-expanded',open?'true':'false'));
  if(id==='racePicker'&&!open){ const f=$('#racePickFilter'); if(f&&f.value){ f.value=''; filterRacePicker(''); } }
  if(open&&scroll) p.scrollIntoView({block:'nearest',behavior:'smooth'});
}
// Hides heritages whose name doesn't match, and any group label left with nothing under it.
function filterRacePicker(q){
  q=q.trim().toLowerCase();
  let label=null, any=false;
  const close=()=>{ if(label) label.hidden=!any; };
  [...$('#raceRail').children].forEach(el=>{
    if(el.classList.contains('bRailGroupLabel')){ close(); label=el; any=false; return; }
    const hit=!q||srch(RACES[el.dataset.id]?RACES[el.dataset.id].name:el.textContent).includes(q);
    el.hidden=!hit; if(hit) any=true;
  });
  close();
}
function renderBuildSelectors(){
  renderClassRail();
  renderRaceRail();
  // A fresh sheet has nothing to summarise yet — open the lists instead of an empty card.
  setBuildPicker('classPicker',!S.classId);
  setBuildPicker('racePicker',!S.raceId);
  $('#levelIn').value=S.level||1;
  renderSubraceAndFlex();
  renderSubclassField();
  renderBuildNote();
  renderBuildCustom();
  renderBuildTheme();
}
function renderClassRail(){
  const rail=$('#classRail'); if(!rail) return;
  if(!rail.children.length){
    rail.innerHTML=CLASS_ORDER.map(id=>`
      <div class="bRailItem" data-id="${id}" style="--c:${CLASS_COLOR[id]}">
        <div class="bThumb" style="background-image:url(class-art/${id}-portrait.jpg)"></div>
        <span class="bLabel">${CLASSES[id].name}</span>
      </div>`).join('');
    [...rail.children].forEach(el=>el.addEventListener('click',()=>{
      if(el.dataset.id===S.classId) return;
      S.classId=el.dataset.id; applyBuild();
    }));
  }
  [...rail.children].forEach(el=>el.classList.toggle('active',el.dataset.id===S.classId));
}
function renderRaceRail(){
  const rail=$('#raceRail'); if(!rail) return;
  if(!rail.children.length){
    // 46 races is too many for a single scroll row — group into Common/Exotic/Monstrous
    // (RACES already carries this grouping) and let the grid wrap+scroll vertically instead.
    let lastGroup=null;
    rail.innerHTML=RACE_ORDER_BUILD.map(id=>{
      const grp=RACES[id].group;
      const label=grp!==lastGroup?`<span class="bRailGroupLabel">${grp}</span>`:'';
      lastGroup=grp;
      return label+`
      <div class="bRailItem" data-id="${id}">
        <div class="bThumb bThumbSm" style="background-image:url(race-art/${RACE_IMG[id]}.jpg)"></div>
        <span class="bLabel bLabelSm">${RACES[id].name}</span>
      </div>`;
    }).join('');
    $$('#raceRail .bRailItem').forEach(el=>el.addEventListener('click',()=>{
      if(el.dataset.id===S.raceId) return;
      S.raceId=el.dataset.id; S.subraceId=''; S.flexBonus=['',''];
      renderSubraceAndFlex(); applyBuild();
    }));
  }
  $$('#raceRail .bRailItem').forEach(el=>el.classList.toggle('active',el.dataset.id===S.raceId));
}
function stepClass(delta){
  if(!CLASS_ORDER.length) return;
  const i=CLASS_ORDER.indexOf(S.classId);
  S.classId=CLASS_ORDER[(i<0?0:i+delta+CLASS_ORDER.length)%CLASS_ORDER.length];
  applyBuild();
}
function stepRace(delta){
  if(!RACE_ORDER_BUILD.length) return;
  const i=RACE_ORDER_BUILD.indexOf(S.raceId);
  S.raceId=RACE_ORDER_BUILD[(i<0?0:i+delta+RACE_ORDER_BUILD.length)%RACE_ORDER_BUILD.length];
  S.subraceId=''; S.flexBonus=['',''];
  renderSubraceAndFlex(); applyBuild();
}

// Class-flavored theming for the Build screen — accent color + a big crossfading portrait
// banner, so picking a class feels like forging a character, not filling a form.
// (The Subclass field's suggestion list reads subclassNamesForClass(S.classId) live on focus,
// so it always matches the currently chosen class with no syncing needed here.)
function renderBuildTheme(){
  const panel=$('#buildPanel'); if(!panel) return;
  const c=CLASSES[S.classId];
  const accent=CLASS_COLOR[S.classId]||'#c9a227';
  applyClassAmbience(accent);
  panel.style.setProperty('--accent',accent);
  panel.style.setProperty('--accent-dim',accent+'30');

  // Crossfade on any picture change (a new class or a new art pick); flash only for a new class.
  if(c){
    const bgSrc=classArtSrc(S.classId);
    if(bgSrc!==bLastClassSrc){
      if(bLastClassSrc===null){ $('#bBgA').src=bgSrc; } // first paint — A is already .visible
      else{
        const to=bClassFront==='A'?'B':'A';
        crossfadeImg('bBg',bClassFront,to,bgSrc);
        bClassFront=to;
        if(S.classId!==bLastClassId){
          const flash=$('#bFlash');
          flash.style.setProperty('--c',accent);
          flash.classList.remove('pulse'); void flash.offsetWidth; flash.classList.add('pulse');
        }
      }
      bLastClassSrc=bgSrc;
    }
    bLastClassId=S.classId;
  }
  renderLookPicker('cls');
  syncHeaderArt();
  $('#bEyebrow').textContent=c?`Level ${num(S.level)||1}`:'Choose your class';
  $('#bName').textContent=c?(c.name+(S.subclass?' — '+S.subclass:'')):'—';

  const lvl=Math.max(1,Math.min(20,num(S.level)||1)), tier=Math.min(5,Math.ceil(lvl/4));
  $('#bLevelStars').innerHTML=c?('Lv '+lvl+' '+'★'.repeat(tier)+'☆'.repeat(5-tier)):'';

  const bars=c?classPowerBars(S.classId):null;
  $('#bStatBars').innerHTML=bars?bars.map(b=>
    `<div class="bStatBar"><span class="bStatBarLbl">${b.label}</span>
      <span class="bStatBarTrack"><span class="bStatBarFill" style="width:${b.pct}%"></span></span></div>`).join(''):'';

  $('#bFlavor').textContent=c?(CLASS_FLAVOR[S.classId]||''):'Pick a class from the roster to see how they fight.';

  const ri=raceInfo();
  if(ri){
    const src=raceArtSrc(S.raceId);
    if(src&&src!==bLastRaceSrc){
      if(bLastRaceSrc===null){ $('#bMbgA').src=src; $('#bMportA').src=src; }
      else{
        const to=bRaceFront==='A'?'B':'A';
        crossfadeImg('bMbg',bRaceFront,to,src); crossfadeImg('bMport',bRaceFront,to,src);
        bRaceFront=to;
      }
      bLastRaceSrc=src;
    }
    bLastRaceId=S.raceId;
  }
  renderLookPicker('race');
  $('#bRaceName').textContent=ri?((ri.sub&&ri.sub.name)||ri.r.name):'—';
  $('#bRaceChips').innerHTML=ri?liveRaceChips().map(t=>`<span class="bChip">${esc(t)}</span>`).join(''):'';

  const cb=$('.bChangeBtn[data-bpick="classPicker"] span'), rb=$('.bChangeBtn[data-bpick="racePicker"] span');
  $('#bHero').classList.toggle('empty',!c); $('#bHeroMini').classList.toggle('empty',!ri);
  if(cb) cb.textContent=c?'Change class':'Choose a class';
  if(rb) rb.textContent=ri?'Change heritage':'Choose a heritage';
  renderClassRail();
  renderRaceRail();
}
function renderSubraceAndFlex(){
  const r=RACES[S.raceId];
  const fld=$('#subraceFld'), wrap=$('#subracePills');
  if(r&&r.subs){
    fld.style.display='';
    if(!r.subs[S.subraceId]) S.subraceId=Object.keys(r.subs)[0];
    wrap.innerHTML=Object.entries(r.subs).map(([id,s])=>
      `<button type="button" class="bPill ${id===S.subraceId?'active':''}" data-subid="${id}">${s.name}</button>`).join('');
    $$('#subracePills [data-subid]').forEach(b=>b.addEventListener('click',()=>{
      S.subraceId=b.dataset.subid; S.flexBonus=['','']; renderSubraceAndFlex(); applyBuild();
    }));
  }else{ fld.style.display='none'; S.subraceId=''; }
  // flexible bonus pickers: MotM lineages (+2 / +1) or Half-Elf / Variant Human (two +1s).
  // Hidden while the ability bonuses are being set by hand in Build ▸ Customize — the pills would
  // still light up but change nothing, since racialBonus() reads the override instead.
  const n=bovHas('raceBonus')?0:flexCount();
  const motm=r&&r.motm;
  const flexFld=$('#flexFld'), flexWrap=$('#flexPills');
  if(n>0){
    flexFld.style.display='';
    $('#flexLbl').textContent=motm?'Flexible Bonus — +2 to one ability, +1 to another':'Flexible Bonus — +1 to two different abilities';
    const ri=raceInfo();
    // can't pick an ability with a fixed racial bonus, or the same ability twice
    const fixed=k=>motm?false:(((ri.r.bonus&&ri.r.bonus[k])||0)+((ri.sub&&ri.sub.bonus&&ri.sub.bonus[k])||0))>0;
    flexWrap.innerHTML=Array.from({length:n},(_,i)=>{
      const label=motm?(i===0?'+2 to':'+1 to'):'+1 (choice '+(i+1)+')';
      return `<div class="bFlexGroup"><span class="bFlexGroupLbl">${label}</span>`+
        ABILITIES.filter(([k])=>!fixed(k)&&S.flexBonus[1-i]!==k).map(([k,l])=>
          `<button type="button" class="bPill ${S.flexBonus[i]===k?'active':''}" data-flexi="${i}" data-flexab="${k}" title="${l}">${abbr3(k)}</button>`).join('')+
        `</div>`;
    }).join('');
    $$('#flexPills [data-flexab]').forEach(b=>b.addEventListener('click',()=>{
      S.flexBonus[+b.dataset.flexi]=b.dataset.flexab; renderSubraceAndFlex(); applyBuild();
    }));
  // Only wipe the picks when the lineage genuinely has no flexible bonus — not when they're
  // merely hidden behind a custom spread, so resetting that override gets them back.
  }else{ flexFld.style.display='none'; if(!flexCount()) S.flexBonus=['','']; }
}
// The heritage chips under the portrait describe *this character*, not the textbook lineage, so
// they read live values — an overridden speed, darkvision or ability spread shows up here rather
// than the chips quietly contradicting the sheet.
function liveRaceChips(){
  const ri=raceInfo(); if(!ri) return [];
  const chips=[ri.r.group+' lineage','Speed '+(S.speed||raceSpeedValue()+' ft.')];
  ABILITIES.forEach(([k])=>{ const b=racialBonus(k); if(b) chips.push(fmt(b)+' '+abbr3(k)); });
  const picked=S.flexBonus.filter(Boolean).length;
  if(!bovHas('raceBonus') && flexCount()>picked)
    chips.push(ri.r.motm?'+2/+1 (your choice)':'+'+(flexCount()-picked)+' (your choice)');
  const dv=(S.vision||'').trim();
  if(dv && dv.toLowerCase()!=='none') chips.push('Darkvision '+dv);
  if(ri.r.move) chips.push(ri.r.move[0].toUpperCase()+ri.r.move.slice(1));
  return chips;
}
// Plain-text summary for the Character tab's Background picker — no chips/badges, just sentences,
// per the simpler treatment requested over the Build tab's rail+hero styling used for Class/Race.
// Skill proficiencies are surfaced separately (see renderBackgroundInfo's #backgroundSkillGrant) —
// this covers everything else a background grants, in plain sentences.
function backgroundSummaryText(bg){
  const parts=[];
  if(bg.tools.length) parts.push('Proficiencies: '+bg.tools.join(', ')+'.');
  if(bg.languages) parts.push(`+${bg.languages} language${bg.languages>1?'s':''} of your choice.`);
  const coinParts=[];
  if(bg.gold) coinParts.push(bg.gold+' gp');
  if(bg.silver) coinParts.push(bg.silver+' sp');
  parts.push('Starting funds: '+(coinParts.join(', ')||'none')+'.');
  const itemNames=(bg.equipment.items||[]).map(([n,q])=>q>1?`${n} ×${q}`:n);
  if(itemNames.length) parts.push('Equipment: '+itemNames.join(', ')+'.');
  parts.push(`Feature — ${bg.featureName}: `+(BACKGROUND_LIB.find(e=>e.g===bg.name&&e.n===bg.featureName)||{}).d);
  return parts.join(' ');
}
function renderBackgroundInfo(){
  const sel=$('#backgroundSelect'), grant=$('#backgroundSkillGrant'), info=$('#backgroundInfo'), btn=$('#bgGrantBtn');
  if(!sel) return;
  sel.value=S.backgroundId||'';
  const bg=BACKGROUNDS[S.backgroundId];
  if(bg){
    grant.innerHTML='✓ Grants proficiency: <b>'+bg.skills.map(k=>esc(SKILL_NAMES[k]||k)).join('</b>, <b>')+'</b>'+
      (bg.skillNote?` <span class="bg-skill-note">(${esc(bg.skillNote)})</span>`:'');
    grant.style.display='';
  }else{
    grant.innerHTML=''; grant.style.display='none';
  }
  info.textContent=bg?backgroundSummaryText(bg):'Pick a background to see what it grants.';
  btn.style.display=bg?'':'none';
}
function wireBackgroundSelect(){
  $('#backgroundSelect')?.addEventListener('change',e=>{
    S.backgroundId=e.target.value;
    applyBuild();
  });
}

// ---------- ASI / Feat rows ----------
// A "Feat" pick here used to be a bare label — typing a name into this table did nothing but
// sit there; the actual feat (description, effects, combat tracking) had to be added separately
// via the Features tab search, by hand, and the two could drift out of sync. Now each row's feat
// is mirrored 1:1 into a real S.features entry the moment a name is entered — pulling full data
// from FEATURE_LIB when the name matches an official feat, or starting a blank editable entry
// when it doesn't (a DM-granted feat, house rule, etc.). That entry is the single source of
// truth from then on: this field just displays/renames it.
//
// Two kinds of row share one template (renderAsiCard) and one linking scheme:
//  - the fixed per-level rows the class rules grant (4/8/12/16/19, extras for Fighter/Rogue) —
//    identified by ref {L: level number}, always present, can't be removed.
//  - "bonus" rows in S.asiExtra — a DM handing out "take a feat" or "+2 to an ability" outside
//    the normal progression doesn't fit a level slot, so these are freely added/removed, each
//    identified by ref {id: a stable id on the entry} so a link survives other bonus rows being
//    added or removed around it (an array index would not).
function asiRefKey(ref){ return ref.L!=null ? 'L:'+ref.L : 'X:'+ref.id; }
function parseAsiRef(key){ return key[0]==='L' ? {L:+key.slice(2)} : {id:key.slice(2)}; }
function asiEntry(ref){
  if(ref.L!=null) return S.asi[ref.L]||(S.asi[ref.L]={choice:'',a:'',b:'',feat:''});
  return (S.asiExtra||[]).find(x=>x.id===ref.id);
}
function asiLinkedFeat(ref){
  return S.features.find(f=>f.source&&f.source.kind==='feat'&&
    (ref.L!=null ? f.source.asiLevel===ref.L : f.source.asiExtraId===ref.id));
}
function featLibEntry(name){
  const q=name.trim().toLowerCase();
  return FEATURE_LIB.find(e=>e.g==='Feats'&&e.n.toLowerCase()===q);
}
function buildFeatFeature(name,ref){
  const ent=featLibEntry(name);
  const source = ref.L!=null ? {kind:'feat',asiLevel:ref.L} : {kind:'feat',asiExtraId:ref.id};
  if(ent) return libEntryToFeature(ent,source);
  return {title:name.trim(),desc:'',fx:[],combat:false,usesMax:0,usesPer:'short',usesUsed:0,usesScale:'',source:{...source,custom:true}};
}
function syncAsiFeat(ref){
  if(asiLinkedFeat(ref)) return; // already linked — further edits just rename it in place (below)
  const name=((asiEntry(ref)||{}).feat||'').trim();
  if(!name) return;
  S.features.push(buildFeatFeature(name,ref));
  fxRefresh();
}
function abOpts(sel){
  return '<option value="">— pick —</option>'+ABILITIES
    .map(([k,l])=>`<option value="${k}" ${sel===k?'selected':''}>${l}</option>`).join('');
}
// One card per choice: a level slot (ref {L}) or a bonus pick (ref {id}). The ASI/Feat decision
// is a two-button toggle (tap the lit one again to clear it), and the top line sums up what the
// card currently gives, so the whole grid reads at a glance without opening anything. Unmade
// choices get the "pending" glow. Same asiEntry/asiLinkedFeat/syncAsiFeat plumbing and the same
// data-asia/-asib/-asifeat fields the Level Up popup uses — only the Build tab's markup differs.
function asiSummary(ref){
  const e=asiEntry(ref)||{};
  if(e.choice==='asi'){
    if(e.a&&e.a===e.b) return '+2 '+abbr3(e.a);
    const picks=[e.a,e.b].filter(Boolean).map(k=>'+1 '+abbr3(k));
    return picks.length===2?picks.join(' · '):picks.length?picks[0]+' · pick one more':'Pick abilities';
  }
  if(e.choice==='feat'){
    const linked=asiLinkedFeat(ref);
    return ((linked?linked.title:e.feat)||'').trim()||'Pick a feat';
  }
  return 'Not chosen yet';
}
function asiDone(ref){
  const e=asiEntry(ref)||{};
  if(e.choice==='asi') return !!(e.a&&e.b);
  if(e.choice==='feat') return !!((asiLinkedFeat(ref)||{}).title||e.feat||'').trim();
  return false;
}
function renderAsiCard(ref,headHTML,trailHTML){
  const e=asiEntry(ref); if(!e) return '';
  const key=asiRefKey(ref), done=asiDone(ref);
  const linked=asiLinkedFeat(ref);
  const featName=linked?(linked.title||''):(e.feat||'');
  const seg=(val,label)=>`<button type="button" class="asi-seg-btn ${e.choice===val?'on':''}" data-asiseg="${key}" data-asisegval="${val}" aria-pressed="${e.choice===val}">${label}</button>`;
  return `
    <div class="asi-card ${done?'done':'pending'}">
      <div class="asi-card-top">${headHTML}${trailHTML||''}</div>
      <div class="asi-card-sum">${done?'✓ ':''}${esc(asiSummary(ref))}</div>
      <div class="asi-seg" role="group" aria-label="Ability increase or feat">${seg('asi','⚔ Ability +2')}${seg('feat','✨ Feat')}</div>
      ${e.choice==='asi'?`
        <div class="asi-card-abs">
          <select class="asi-ab-sel" data-asia="${key}" aria-label="First +1">${abOpts(e.a)}</select>
          <span class="asi-plus">+</span>
          <select class="asi-ab-sel" data-asib="${key}" aria-label="Second +1">${abOpts(e.b)}</select>
        </div>
        <div class="asi-card-hint">Same ability twice = +2 to it</div>`:''}
      ${e.choice==='feat'?`
        <span class="sug-wrap asi-feat-wrap"><input type="text" value="${esc(featName)}" data-asifeat="${key}" autocomplete="off" placeholder="Tap to choose a feat…" readonly></span>`:''}
    </div>`;
}
function renderAsi(){
  const panel=$('#asiPanel');
  const all=asiLevels(S.classId), lvls=all.filter(L=>L<=num(S.level));
  S.asiExtra=S.asiExtra||[];
  if(!S.classId && !S.asiExtra.length){ panel.style.display='none'; return; }
  panel.style.display='';
  // The feat inputs below get fully rebuilt — an open suggestion popover would be left
  // pointing at a detached node, so close it first rather than track it through the rebuild.
  closeSuggest();
  // drop stale entries from levels no longer earned (e.g. level lowered)
  Object.keys(S.asi).forEach(L=>{ if(!lvls.includes(+L)) delete S.asi[L]; });
  const refs=[...lvls.map(L=>({L})),...S.asiExtra.map(e=>({id:e.id}))];
  const open=refs.filter(r=>!asiDone(r)).length;
  const badge=$('#asiPending');
  if(badge){ badge.textContent=open?`${open} to choose`:''; badge.hidden=!open; }
  const next=all.filter(L=>L>num(S.level));
  $('#asiNext').textContent=S.classId
    ?(next.length?`Next at level ${next.join(' · ')}`:'No more ASI levels ahead')+(lvls.length?'':' — none earned yet.'):'';
  const lvlCards=lvls.map(L=>renderAsiCard({L},`<span class="asi-lv-badge">Level ${L}</span>`)).join('');
  const bonusCards=S.asiExtra.map(e=>renderAsiCard({id:e.id},
    `<input type="text" class="asi-bonus-label" value="${esc(e.label||'')}" data-asibonuslabel="${e.id}" placeholder="Bonus pick — e.g. DM boon" aria-label="Bonus pick name">`,
    `<button type="button" class="del-btn" data-asibonusdel="${e.id}" title="Remove this bonus pick">✕</button>`
  )).join('');
  const list=$('#asiList');
  list.innerHTML=`<div class="asi-grid">${lvlCards}${bonusCards}
    <button type="button" class="asi-add-card" id="asiBonusAdd"><b>+ Bonus pick</b><small>A DM boon, epic boon or other extra ASI/feat</small></button></div>`;
  if(list.dataset.wired) return;
  // Delegated once on #asiList (never document-wide), so the Level Up popup's own copies of
  // these fields are never touched by this wiring.
  list.dataset.wired='1';
  list.addEventListener('click',ev=>{
    const t=ev.target;
    const seg=t.closest('[data-asiseg]');
    if(seg){
      const e=asiEntry(parseAsiRef(seg.dataset.asiseg)), v=seg.dataset.asisegval;
      e.choice=e.choice===v?'':v;
      renderAsi(); recalc(); save(); return;
    }
    const del=t.closest('[data-asibonusdel]');
    if(del){
      const id=del.dataset.asibonusdel;
      // The feat this bonus pick created stays on the Features tab (same paper-trail philosophy as
      // deleting an attack/spell doesn't retroactively erase a turn-plan step referencing it) —
      // just unlinked, so removing a bonus pick can't silently delete a feat you've since edited.
      const linked=S.features.find(f=>f.source&&f.source.kind==='feat'&&f.source.asiExtraId===id);
      if(linked) delete linked.source.asiExtraId;
      S.asiExtra=(S.asiExtra||[]).filter(x=>x.id!==id);
      renderAsi(); recalc(); save(); return;
    }
    if(t.closest('#asiBonusAdd')){
      S.asiExtra=S.asiExtra||[];
      S.asiExtra.push({id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),choice:'',a:'',b:'',feat:'',label:''});
      renderAsi(); save();
      const labels=$$('#asiList .asi-bonus-label'); if(labels.length) labels[labels.length-1].focus();
    }
  });
  list.addEventListener('change',ev=>{
    const t=ev.target;
    if(t.dataset.asia!=null){ asiEntry(parseAsiRef(t.dataset.asia)).a=t.value; renderAsi(); recalc(); save(); return; }
    if(t.dataset.asib!=null){ asiEntry(parseAsiRef(t.dataset.asib)).b=t.value; renderAsi(); recalc(); save(); return; }
    if(t.dataset.asifeat!=null){
      const ref=parseAsiRef(t.dataset.asifeat), linked=asiLinkedFeat(ref);
      if(linked && !t.value.trim()){ delete linked.source.asiLevel; delete linked.source.asiExtraId; save(); } // cleared — unlink, keep the entry itself
      else syncAsiFeat(ref);
      renderAsi();
    }
  });
  list.addEventListener('input',ev=>{
    const t=ev.target;
    if(t.dataset.asifeat!=null){
      const ref=parseAsiRef(t.dataset.asifeat), linked=asiLinkedFeat(ref);
      // Once linked, this field just renames the real entry in place; until then it's caching
      // the in-progress name for syncAsiFeat to pick up on blur (see the 'change' listener above).
      if(linked) linked.title=t.value; else asiEntry(ref).feat=t.value;
      save(); return;
    }
    if(t.dataset.asibonuslabel!=null){
      const e=(S.asiExtra||[]).find(x=>x.id===t.dataset.asibonuslabel);
      if(e){ e.label=t.value; save(); }
    }
  });
}

// ---------- Level Up modal ----------
// A celebratory one-screen walkthrough for the moment "gain a level" actually happens: how much
// HP you gained, whether this level hands you an ASI or a Feat (as two big tappable cards — the
// actual decision, so it gets the room), and a reminder of what's new tucked behind a collapsed
// disclosure instead of crowding the choice out. It deliberately reuses the Build tab's own ASI
// machinery (asiEntry, asiLinkedFeat, syncAsiFeat) instead of a parallel picker — picking a Feat
// here creates the exact same linked Features-tab entry it would from the Build tab, live, the
// moment you name it (same as everywhere else in this app, there's no separate save/cancel for
// that part). Only the level number and HP total are held back until "Level Up" is pressed;
// everything above it just previews.
let LVLUP=null;
function levelUpNewLevel(){ return Math.min(20,num(S.level)+1); }
function levelUpHitDieAvg(hd){ return Math.floor(hd/2)+1; }
function levelUpHpLineHTML(){
  const c=CLASSES[S.classId]; if(!c) return '';
  const hd=c.hd, avg=levelUpHitDieAvg(hd), conMod=amod('con');
  const roll=LVLUP.hpMode==='roll'?Math.max(1,Math.min(hd,num(LVLUP.hpRoll)||avg)):avg;
  const gain=Math.max(1,roll+conMod);
  return `d${hd} ${roll} ${fmt(conMod)} CON = <b>+${gain} HP</b> &nbsp; (max HP ${num(S.hpMax)} → ${num(S.hpMax)+gain})`;
}
// The ASI/Feat choice, as two big tappable cards instead of a cramped native <select> — this is
// the actual decision the whole popup exists for, so it gets the most prominent, easiest-to-tap
// real estate. Still reads/writes straight through asiEntry/asiLinkedFeat/syncAsiFeat, exactly
// like the Build tab's own renderAsiCard — a Feat picked here is the same live-linked Features-tab
// entry, just wrapped in different markup.
function levelUpAsiCardsHTML(newLevel){
  const ref={L:newLevel}, e=asiEntry(ref), key=asiRefKey(ref);
  const linked=asiLinkedFeat(ref);
  const featName=linked?(linked.title||''):(e.feat||'');
  return `
    <div class="lvlup-choice-cards">
      <button type="button" class="lvlup-choice-card ${e.choice==='asi'?'on':''}" data-lvlchoicekey="${key}" data-lvlchoiceval="asi">
        <span class="lvlup-choice-ic">⚔</span><span class="lvlup-choice-lbl">Ability Score Improvement</span>
        <span class="lvlup-choice-sub">+2 to one, or +1/+1 to two</span>
      </button>
      <button type="button" class="lvlup-choice-card ${e.choice==='feat'?'on':''}" data-lvlchoicekey="${key}" data-lvlchoiceval="feat">
        <span class="lvlup-choice-ic">✨</span><span class="lvlup-choice-lbl">Feat</span>
        <span class="lvlup-choice-sub">A special talent instead</span>
      </button>
    </div>
    ${e.choice==='asi'?`
      <div class="lvlup-ab-pair">
        <select class="asi-ab-sel" data-asia="${key}">${abOpts(e.a)}</select>
        <span class="lvlup-plus">+</span>
        <select class="asi-ab-sel" data-asib="${key}">${abOpts(e.b)}</select>
      </div>`:''}
    ${e.choice==='feat'?`
      <span class="sug-wrap asi-feat-wrap"><input type="text" value="${esc(featName)}" data-asifeat="${key}" autocomplete="off" placeholder="Tap to choose a feat…" readonly></span>`:''}`;
}
// Subclass-choice step — shown only when this level is the class's actual pick-a-subclass level
// (subclassLevel(), app.js) and nothing's picked yet. Cleric/Sorcerer/Warlock pick at level 1
// (character creation, not a level-up event) so this naturally never fires for them here.
function levelUpSubclassPickHTML(c){
  const names=subclassNamesForClass(S.classId);
  const typeLabel=SUBCLASS_TYPE_LABEL[S.classId]||'Subclass';
  if(!names.length) return `<h4>Choose Your ${esc(typeLabel)}</h4><p class="prep-note" style="margin:0">Nothing in the library for ${esc(c.name)} yet — type your ${esc(typeLabel)} on the Build tab instead.</p>`;
  return `
    <h4>Choose Your ${esc(typeLabel)}</h4>
    <div class="lvlup-subclass-grid">
      ${names.map(n=>`<button type="button" class="lvlup-subclass-card" data-lvlsubclasspick="${esc(n)}">${esc(n)}</button>`).join('')}
    </div>
    <p class="prep-note" style="margin:8px 2px 0">Tap one to see what it grants below — you can change it later on the Build tab.</p>`;
}
// A single gained feature: name, description, a Channel Divinity badge when it's one of those
// (name ends "(Channel Divinity)" — the convention every domain in FEATURE_LIB already follows),
// a one-tap Add/Added button wired to the same grantKey the auto-grant system uses (so an add
// made here is recognized instead of duplicated if S.autoGrant is later switched on), and — for
// an umbrella feature like Combat Superiority — the pool picker beneath it.
function levelUpFeatCardHTML(p,newLevel){
  const ent=p.ent,key=p.key;
  const added=!!S.features.find(f=>(f.source||{}).grantKey===key);
  const isCD=/\(Channel Divinity\)$/.test(ent.n);
  // Cards get laid out 2-up to cut down on scrolling; a pool picker's chip grid needs the full
  // width to stay readable, so its card spans both columns instead of getting squeezed to half.
  return `<div class="lvlup-feat${ent.pickCap?' lvlup-feat-wide':''}">
    <div class="lvlup-feat-row">
      <div class="lvlup-feat-body">
        <b>${esc(ent.n)}</b>${isCD?'<span class="lvlup-cd-tag">⚡ New Channel Divinity option</span>':''}
        <small>${esc(ent.d||'')}</small>
      </div>
      <button type="button" class="lvlup-addbtn ${added?'added':''}" data-lvladdkey="${esc(key)}" ${added?'disabled':''}>${added?'✓ Added':'＋ Add'}</button>
    </div>
    ${ent.pickCap?levelUpPoolPickerHTML(ent,newLevel):''}
  </div>`;
}
// "Choose N from a pool" — Battle Master maneuvers today (see the `pool`/`pickCap` tags on
// Combat Superiority and its 16 maneuvers in data-libraries.js); any future subclass tagged the
// same way gets this picker for free. Advisory only, per this app's existing "annotate, don't
// block" philosophy (see subclassLevel's comment) — the count is a live readout of what's already
// on the Features tab, not an enforced/persisted limit, so tapping past it is allowed.
function levelUpPoolPickerHTML(ent,newLevel){
  const cap=poolCapAt(ent,newLevel); if(!cap) return '';
  const opts=poolOptions(ent.pool), chosen=poolChosenCount(ent.pool), label=ent.poolLabel||'Options';
  const src=poolSourceFor(ent);
  const chips=opts.map(o=>{
    const key=poolKeyFor(src,o.n);
    const on=!!S.features.find(f=>(f.source||{}).grantKey===key);
    const eligible=poolOptionEligible(o);
    const title=eligible?(o.d||''):`${o.d||''} — ${poolOptionLockReason(o)}`;
    return `<button type="button" class="lvlup-pool-chip ${on?'on':''} ${eligible?'':'locked'}" data-lvlpoolkey="${esc(key)}" title="${esc(title)}">${esc(o.n)}</button>`;
  }).join('');
  const swapNote=ent.n==='Eldritch Invocations'?`<div class="lvlup-pool-note">You can swap one known invocation for a different one each time you gain a warlock level — untap it above, then tap a new one.</div>`:'';
  return `<div class="lvlup-pool">
    <div class="lvlup-pool-count">${esc(label)} known: <b>${chosen} of ${cap}</b> chosen</div>
    <div class="lvlup-pool-chips">${chips}</div>
    ${swapNote}
  </div>`;
}
// "New this level" class/subclass cards, plus a full Heritage section for race/subrace traits —
// both rendered as the same addable card (levelUpFeatCardHTML), so a racial trait is exactly as
// tappable as a class feature instead of being read-only reminder text. Heritage traits aren't
// "new" at this level (most were already active), so they get their own section rather than being
// folded into "What You Gain" — but they're no longer hidden behind a collapsed toggle either.
function levelUpGainHTML(newLevel,plan,raceFeats){
  const cards=plan.map(p=>levelUpFeatCardHTML(p,newLevel)).join('');
  const ri=raceInfo();
  const raceCards=ri?raceFeats.map(e=>levelUpFeatCardHTML({key:['race',ri.r.name,e.n].join(GRANT_SEP),ent:e},newLevel)).join(''):'';
  return `
    <h4>What You Gain at Level ${newLevel}</h4>
    ${plan.length?`<div class="lvlup-featgrp">${cards}</div>`
      :`<p class="prep-note" style="margin:4px 0 10px">No named class or subclass feature this level — HP only.</p>`}
    <h4 class="lvlup-heritage-h">${esc(raceDisplayName()||'Heritage')} Traits</h4>
    ${raceFeats.length?`<div class="lvlup-featgrp">${raceCards}</div>`
      :`<p class="prep-note" style="margin:4px 0">No traits found for your race/subrace.</p>`}`;
}
function levelUpBodyHTML(){
  const c=CLASSES[S.classId];
  if(!c) return `<p class="prep-note" style="margin:0">Choose a class on the Build tab first — Level Up needs to know your hit die and features.</p>`;
  if(num(S.level)>=20) return `<p class="prep-note" style="margin:0">Already at level 20 — nowhere further to go.</p>`;
  const newLevel=levelUpNewLevel();
  const hd=c.hd, avg=levelUpHitDieAvg(hd);
  const isAsiLevel=asiLevels(S.classId).includes(newLevel);
  const needSubclass=subclassLevel(S.classId)===newLevel && !S.subclass;
  // A pool umbrella (Eldritch Invocations, Combat Superiority, ...) only unlocks once (its own
  // `l`), but its pick cap keeps growing at later levels (e.g. Invocations at 5/7/9/12/15/18) —
  // resurface its card (picker included) at each of those growth levels too, not just the level
  // it first appeared, or the extra picks it allows would never get a place to be made.
  const plan=grantedPlan(newLevel).filter(p=>{
    const capGrowth=p.ent.pickCap && p.ent.pickCap[newLevel]!=null;
    if(p.lib==='feature') return num(p.ent.l)===newLevel || capGrowth;
    if(p.lib==='race') return (num(p.ent.l!=null&&p.ent.l!==''?p.ent.l:1)===newLevel) || capGrowth;
    return false;
  });
  const ri=raceInfo();
  const raceFeats=ri?RACE_LIB.filter(e=>raceEntryIsMine(e)&&num(e.l||1)<=num(S.level)):[];
  const raceSlug=ri?spellSlug(ri.r.name):'';
  const accent=CLASS_COLOR[S.classId]||'#c9a227';
  return `
    <div class="lvlup-head">
      <div class="lvlup-crest">
        <span class="lvlup-crest-glow"></span>
        <span class="lvlup-crest-ring"></span>
        ${CLASS_ICON[S.classId]?giHTML(CLASS_ICON[S.classId],'lvlup-crest-icon',accent):''}
      </div>
      <div class="lvlup-h1">Level Up</div>
      <div class="lvlup-title">${esc(c.name)} <span class="lvlup-arrow">${num(S.level)} → ${newLevel}</span></div>
      <div class="lvlup-links">
        <a class="sd-link" href="https://dnd5e.wikidot.com/${spellSlug(c.name)}" target="_blank" rel="noopener">${esc(c.name)} ↗</a>
        ${ri?`<a class="sd-link" href="https://dnd5e.wikidot.com/${raceSlug}" target="_blank" rel="noopener">${esc(ri.r.name)} ↗</a>`:''}
      </div>
    </div>
    <div class="lvlup-sec">
      <h4>Hit Points</h4>
      <div class="lvlup-pills">
        <button type="button" class="lvlup-pill ${LVLUP.hpMode==='avg'?'on':''}" data-hpmode="avg">Take average (${avg})</button>
        <button type="button" class="lvlup-pill ${LVLUP.hpMode==='roll'?'on':''}" data-hpmode="roll">I rolled it</button>
      </div>
      ${LVLUP.hpMode==='roll'?`<label class="fld" style="margin-top:8px;max-width:160px"><span>d${hd} roll</span><input type="number" id="lvlupRoll" min="1" max="${hd}" value="${num(LVLUP.hpRoll)||avg}"></label>`:''}
      <p class="lvlup-hpline" id="lvlupHpLine">${levelUpHpLineHTML()}</p>
    </div>
    <div class="lvlup-sec lvlup-sec-asi">
      ${isAsiLevel?`
        <h4>Choose your reward</h4>
        <div id="lvlupAsiRow">${levelUpAsiCardsHTML(newLevel)}</div>`
        :`<p class="prep-note" style="margin:0">No Ability Score Improvement or Feat at level ${newLevel} — HP only this time.${levelUpNextAsiNote(newLevel)}</p>`}
    </div>
    ${needSubclass?`<div class="lvlup-sec lvlup-sec-subclass">${levelUpSubclassPickHTML(c)}</div>`:''}
    <div class="lvlup-sec lvlup-sec-heritage">${levelUpGainHTML(newLevel,plan,raceFeats)}</div>`;
}
function levelUpNextAsiNote(newLevel){
  const next=asiLevels(S.classId).find(L=>L>=newLevel);
  return next?` Next one's at level ${next}.`:'';
}
function paintLevelUpModal(){
  const canApply=!!CLASSES[S.classId]&&num(S.level)<20;
  // levelUpBodyHTML() used to be able to throw and leave #lvlupBody's innerHTML assignment never
  // completing — the modal shell (close button, disclaimer, Apply button) still rendered fine, so
  // the whole thing looked like "just the disclaimer text, nothing else" instead of an obvious
  // error. Never let that happen silently again.
  let html;
  try{ html=levelUpBodyHTML(); }
  catch(err){ html=`<p class="prep-note" style="margin:0;color:var(--red)">Something went wrong building this screen: ${esc(err.message)}. Try closing and reopening — if it keeps happening, your save data may need a look.</p>`; }
  LVLUP.wrap.querySelector('#lvlupBody').innerHTML=html;
  // The whole modal's glow/border/sparkles tint toward the character's own class color (same
  // CLASS_COLOR used for the Build screen's class-flash) instead of staying flat gold — a level-up
  // reads as this character's moment, not a generic system dialog.
  LVLUP.wrap.querySelector('.lvlup-modal').style.setProperty('--lvlc',CLASS_COLOR[S.classId]||'#c9a227');
  const applyBtn=LVLUP.wrap.querySelector('#lvlupApply');
  applyBtn.style.display=canApply?'':'none';
  if(canApply) applyBtn.textContent=`Level Up to ${levelUpNewLevel()} →`;
}
function openLevelUpModal(){
  const wrap=document.createElement('div');
  wrap.className='ui-dlg-bg lvlup-bg open';
  wrap.innerHTML=`<div class="ui-dlg lvlup-modal" role="dialog" aria-modal="true">
    <span class="lvlup-sparkle s1">✦</span><span class="lvlup-sparkle s2">✧</span><span class="lvlup-sparkle s3">✦</span><span class="lvlup-sparkle s4">✧</span>
    <button type="button" class="tw-close" data-lvlupclose title="Close">✕</button>
    <div class="lvlup-body" id="lvlupBody"></div>
    <p class="prep-note lvlup-note">ASI/Feat picks above save as you make them, same as the Build tab. Level and HP only apply when you press the button below.</p>
    <div class="ui-dlg-btns"><button type="button" class="ui-dlg-ok" id="lvlupApply">Level Up →</button></div>
  </div>`;
  const onKey=e=>{ if(e.key==='Escape'){ if(SUG_MODAL) return; closeLevelUpModal(); } };
  LVLUP={wrap,hpMode:'avg',hpRoll:null,onKey};
  wrap.addEventListener('click',e=>{
    if(e.target===wrap) return closeLevelUpModal();
    if(e.target.closest('[data-lvlupclose]')) return closeLevelUpModal();
    const hpBtn=e.target.closest('[data-hpmode]');
    if(hpBtn){ LVLUP.hpMode=hpBtn.dataset.hpmode; if(LVLUP.hpMode==='roll'&&LVLUP.hpRoll==null) LVLUP.hpRoll=levelUpHitDieAvg((CLASSES[S.classId]||{}).hd||8); paintLevelUpModal(); return; }
    if(e.target.closest('#lvlupApply')) return applyLevelUp();
    const subBtn=e.target.closest('[data-lvlsubclasspick]');
    if(subBtn){
      S.subclass=subBtn.dataset.lvlsubclasspick;
      S.subclassClassId=S.classId;
      applyBuild(); paintLevelUpModal(); return;
    }
    const addBtn=e.target.closest('[data-lvladdkey]');
    if(addBtn){
      const key=addBtn.dataset.lvladdkey, ent=grantLibEntry(key);
      if(ent){
        const plan=grantedPlan(levelUpNewLevel()).find(p=>p.key===key);
        quickAddFeature(ent,plan?plan.source:{kind:'class',classId:S.classId,className:(CLASSES[S.classId]||{}).name},key,plan&&plan.lib);
        fxRefresh(); paintLevelUpModal();
      }
      return;
    }
    const poolChip=e.target.closest('[data-lvlpoolkey]');
    if(poolChip){
      const key=poolChip.dataset.lvlpoolkey;
      if(poolChip.classList.contains('on')) quickRemoveFeature(key);
      else{
        const ent=grantLibEntry(key);
        const umbrella=ent?poolUmbrella(ent.pool):null;
        if(ent) quickAddFeature(ent,umbrella?poolSourceFor(umbrella):{kind:'subclass',classId:S.classId,className:(CLASSES[S.classId]||{}).name+' — '+S.subclass,subclassName:S.subclass},key,RACE_LIB.includes(ent)?'race':undefined);
      }
      fxRefresh(); paintLevelUpModal(); return;
    }
    const choiceBtn=e.target.closest('[data-lvlchoicekey]');
    if(choiceBtn){
      asiEntry(parseAsiRef(choiceBtn.dataset.lvlchoicekey)).choice=choiceBtn.dataset.lvlchoiceval;
      recalc(); save(); paintLevelUpModal(); return;
    }
  });
  wrap.addEventListener('input',e=>{
    if(e.target.id==='lvlupRoll'){
      const hd=(CLASSES[S.classId]||{}).hd||8;
      LVLUP.hpRoll=Math.max(1,Math.min(hd,num(e.target.value)));
      const line=wrap.querySelector('#lvlupHpLine'); if(line) line.innerHTML=levelUpHpLineHTML();
      return;
    }
    if(e.target.dataset.asifeat!=null){ // typed while renaming an already-linked feat
      const ref=parseAsiRef(e.target.dataset.asifeat), linked=asiLinkedFeat(ref);
      if(linked) linked.title=e.target.value; else asiEntry(ref).feat=e.target.value;
      save();
    }
  });
  wrap.addEventListener('change',e=>{
    if(e.target.dataset.asia!=null){ asiEntry(parseAsiRef(e.target.dataset.asia)).a=e.target.value; recalc(); save(); return; }
    if(e.target.dataset.asib!=null){ asiEntry(parseAsiRef(e.target.dataset.asib)).b=e.target.value; recalc(); save(); return; }
    if(e.target.dataset.asifeat!=null){
      const ref=parseAsiRef(e.target.dataset.asifeat), linked=asiLinkedFeat(ref);
      if(linked&&!e.target.value.trim()){ delete linked.source.asiLevel; delete linked.source.asiExtraId; save(); }
      else syncAsiFeat(ref);
      paintLevelUpModal();
    }
  });
  document.addEventListener('keydown',onKey);
  document.body.appendChild(wrap);
  paintLevelUpModal();
}
function closeLevelUpModal(){
  if(!LVLUP) return;
  document.removeEventListener('keydown',LVLUP.onKey);
  LVLUP.wrap.remove(); LVLUP=null;
}
function applyLevelUp(){
  const c=CLASSES[S.classId]; if(!c||num(S.level)>=20) return;
  const avg=levelUpHitDieAvg(c.hd);
  const roll=LVLUP.hpMode==='roll'?Math.max(1,Math.min(c.hd,num(LVLUP.hpRoll)||avg)):avg;
  const gain=Math.max(1,roll+amod('con'));
  S.level=levelUpNewLevel();
  S.hpMax=num(S.hpMax)+gain;
  S.hpCurrent=num(S.hpCurrent)+gain;
  closeLevelUpModal();
  applyBuild();
  // applyBuild() doesn't touch #levelIn — that field is plain (not data-bind), only synced by
  // renderBuildSelectors() on class/race changes — so a level bumped from here would otherwise
  // leave the Build tab's own Level box showing the pre-level-up number until something else
  // happened to repaint it.
  const li=$('#levelIn'); if(li) li.value=S.level;
  showTab('overview');
}
function wireLevelUp(){
  $('#levelUpBtn')?.addEventListener('click',openLevelUpModal);
}

// ---------- Build overrides ----------
// applyBuild() used to stamp its computed values straight over proficiency bonus, hit dice, save
// proficiencies, spell slots, speed and darkvision every single time you touched the Build tab.
// The fields stayed editable, but nothing *remembered* the edit — so a hand-set speed or an extra
// save proficiency silently reverted the next time you tapped a rail arrow, and line "saveProf[k]=
// c.saves.includes(k)" assigned all six at once, wiping a manually-added save rather than merging.
//
// Every derived field now routes through this one table. applyBuild always computes the rules
// value (still shown, greyed, as the reference), but only *writes* it when the player hasn't taken
// that field over. Taking it over = the key exists in S.buildOverride, set either by editing the
// field in Build ▸ Customize or by editing it in its natural home (tapping a save tile, typing a
// slot total) — so a manual change can never be clobbered without you asking for it back with ↺.
// Same auto-vs-manual split the AC engine already uses (S.equip.acAuto).
function raceDisplayName(){
  const ri=raceInfo(); if(!ri) return '';
  return (ri.sub&&ri.sub.name)||ri.r.name;
}
function raceSpeedValue(){ const ri=raceInfo(); return ri?((ri.sub&&ri.sub.speed)||ri.r.speed):0; }
// Darkvision range: subrace overrides the race default (e.g. Drow 120 ft. vs. base Elf 60 ft.);
// races with no "dark" field at all (Human, Halfling, Dragonborn...) have no darkvision.
function raceDarkValue(){
  const ri=raceInfo(); if(!ri) return 0;
  return (ri.sub&&ri.sub.dark!=null)?ri.sub.dark:(ri.r.dark||0);
}
// A class with no casting progression grants an empty table, not "no opinion" — otherwise
// switching from Cleric to Fighter would leave the cleric's 4/3 slots sitting on a Fighter sheet
// forever. Slots you set yourself are protected the normal way, by being an override.
function rulesSlots(){
  const c=CLASSES[S.classId]; if(!c||!c.cast) return Array(9).fill(0);
  const s = c.cast==='pact' ? pactSlots(S.level)
          : c.cast==='half' ? (S.level<2&&!c.halfUp?[]:FULL_SLOTS[Math.ceil(S.level/2)]) // halfUp: Artificer has slots at 1st
          : FULL_SLOTS[S.level];
  return Array.from({length:9},(_,i)=>s[i]||0);
}
const abbr3=k=>AB_NAMES[k].slice(0,3).toUpperCase();
// type drives the Customize panel's editor: 'text'/'num' a plain input, 'abset' a row of six
// toggle pills, 'ability' a row of six pick-one pills, 'slots' nine little number boxes.
const BUILD_FIELDS=[
  {key:'classLevel',label:'Class & Level',type:'text',hint:'Free text — write "Cleric 3 / Rogue 2" for a multiclass.',
   avail:()=>!!CLASSES[S.classId],
   rules:()=>CLASSES[S.classId].name+' '+S.level,
   get:()=>S.classLevel||'', set:v=>S.classLevel=String(v??'').trim(), show:v=>v||'—'},
  {key:'profBonus',label:'Proficiency Bonus',type:'num',hint:'5e progression is +2 at level 1, +1 more every 4 levels.',
   avail:()=>true,
   rules:()=>2+Math.floor((Math.max(1,num(S.level))-1)/4),
   get:()=>num(S.profBonus), set:v=>S.profBonus=Math.max(0,num(v)), show:v=>fmt(num(v))},
  {key:'hdTotal',label:'Hit Dice',type:'text',hint:'Total pool, e.g. "5d10" — or "3d8 + 2d6" if you multiclass.',
   avail:()=>!!CLASSES[S.classId],
   rules:()=>S.level+'d'+CLASSES[S.classId].hd,
   get:()=>S.hdTotal||'', set:v=>S.hdTotal=String(v??'').trim(), show:v=>v||'—'},
  {key:'saves',label:'Saving Throws',type:'abset',hint:'Tap to add or drop one — your class defaults stop applying once you do.',
   avail:()=>!!CLASSES[S.classId],
   rules:()=>CLASSES[S.classId].saves.slice(),
   get:()=>ABILITIES.filter(([k])=>S.saveProf[k]).map(([k])=>k),
   set:v=>{const on=v||[];ABILITIES.forEach(([k])=>S.saveProf[k]=on.includes(k));},
   show:v=>(v&&v.length)?v.map(abbr3).join('/')+' '+I18N.t('saves'):I18N.t('no save proficiencies')},
  // Spellcasting is offered whatever your class is. Plenty of characters cast without their class
  // table saying so — Eldritch Knight, Arcane Trickster, a multiclass dip, a race or item that
  // grants slots, homebrew — and gating these two on CLASSES[...].cast meant those players had no
  // way to set them here at all. A non-casting class still grants nothing (so a class switch
  // clears the old table); noRules() only changes how the reference is worded, since "rules: none"
  // reads like a rule about spellcasting rather than the absence of one.
  {key:'spellAbility',label:'Spellcasting Ability',type:'ability',hint:'Drives spell save DC and attack bonus.',
   avail:()=>true, noRules:()=>!(CLASSES[S.classId]&&CLASSES[S.classId].cast),
   rules:()=>{const c=CLASSES[S.classId];return (c&&c.cast)?c.ab:'';},
   get:()=>S.spellAbility||'', set:v=>S.spellAbility=v||'', show:v=>v?AB_NAMES[v]:'—'},
  {key:'slots',label:'Spell Slots',type:'slots',hint:'Slots per spell level 1–9.',
   avail:()=>true, noRules:()=>!(CLASSES[S.classId]&&CLASSES[S.classId].cast),
   rules:rulesSlots,
   get:()=>Array.from({length:9},(_,i)=>num(S.spellLevels[i+1].total)),
   set:v=>{for(let L=1;L<=9;L++){const lv=S.spellLevels[L];lv.total=Math.max(0,num((v||[])[L-1]));lv.used=Math.min(num(lv.used),lv.total);}},
   show:v=>{const on=(v||[]).map((n,i)=>n?`${n}×L${i+1}`:'').filter(Boolean);return on.length?on.join(' '):I18N.t('none');}},
  {key:'race',label:'Race',type:'text',hint:'The name shown in the header — rename it freely, e.g. "Tiefling (Bloodline of Dispater)".',
   avail:()=>!!raceInfo(),
   rules:raceDisplayName,
   get:()=>S.race||'', set:v=>S.race=String(v??'').trim(), show:v=>v||'—'},
  {key:'background',label:'Background',type:'text',hint:'The name shown in the header — rename it freely.',
   avail:()=>!!BACKGROUNDS[S.backgroundId],
   rules:()=>BACKGROUNDS[S.backgroundId].name,
   get:()=>S.background||'', set:v=>S.background=String(v??'').trim(), show:v=>v||'—'},
  // The only field with no home of its own on the sheet: racial bonuses are never written into
  // S.abilities (so changing heritage can't double-apply them), they're added live by
  // racialBonus(). That reads the override directly, so there is nothing for set() to write.
  {key:'raceBonus',label:'Ability Bonuses',type:'abmap',hint:'',
   avail:()=>!!raceInfo(),
   rules:()=>Object.fromEntries(ABILITIES.map(([k])=>[k,racialBonusRules(k)])),
   get:()=>Object.fromEntries(ABILITIES.map(([k])=>[k,racialBonus(k)])),
   set:()=>{},
   show:v=>{
     const on=ABILITIES.filter(([k])=>num((v||{})[k])).map(([k])=>`${fmt(num(v[k]))} ${abbr3(k)}`);
     return on.length?on.join(' '):'none';
   }},
  {key:'speed',label:'Speed',type:'text',hint:'Feature bonuses (e.g. Fast Movement) are added on top of this.',
   avail:()=>!!raceInfo(),
   rules:()=>raceSpeedValue()+' ft.',
   get:()=>S.speed||'', set:v=>S.speed=String(v??'').trim(), show:v=>v||'—'},
  {key:'vision',label:'Darkvision',type:'text',hint:'"None" if you have none.',
   avail:()=>!!raceInfo(),
   rules:()=>{const dv=raceDarkValue();return dv>0?dv+' ft.':'None';},
   get:()=>S.vision||'', set:v=>S.vision=String(v??'').trim(), show:v=>v||'—'},
];
const buildField=key=>BUILD_FIELDS.find(f=>f.key===key);
function bovHas(key){ return !!S.buildOverride && Object.prototype.hasOwnProperty.call(S.buildOverride,key); }
// Take a field over at its current value. Called from the Customize panel and from the fields'
// natural homes (save tiles, slot inputs) so editing one in place is enough to keep it.
function bovClaim(key){
  const f=buildField(key); if(!f) return;
  (S.buildOverride||(S.buildOverride={}))[key]=f.get();
}
function bovSet(key,val){
  const f=buildField(key); if(!f) return;
  (S.buildOverride||(S.buildOverride={}))[key]=val;
  f.set(val);
}
function bovReset(key){ if(S.buildOverride) delete S.buildOverride[key]; }

// Apply class/level/race choices to the sheet.
// Only writes the fields these choices control, and only those you haven't taken over above.
function applyBuild(){
  S.level=Math.max(1,Math.min(20,num(S.level)||1));
  const c=CLASSES[S.classId];
  // Settle subrace and flexible bonuses first — speed, darkvision and the ability spread all
  // read them, and this is also what shows/hides the flex picker when its override changes.
  renderSubraceAndFlex();
  BUILD_FIELDS.forEach(f=>{
    if(!f.avail()) return;
    f.set(bovHas(f.key) ? S.buildOverride[f.key] : f.rules());
  });
  if(c&&c.cast&&!S.spellClass) S.spellClass=c.name;
  syncSubclass();
  syncGrantedFeatures();
  renderBuildNote();
  renderBuildCustom();
  renderBackgroundInfo();
  renderAsi(); renderSaves(); renderSpellLevels(); renderFeatures(); renderSkills(); syncBound(); recalc(); save();
}
// The build summary line. Each derived value reads from the sheet (so an override shows *your*
// number, not the rules one) and is marked ✎ when you've taken it over, so the summary never
// claims to have set something it didn't.
function renderBuildNote(){
  const el=$('#buildNote'); if(!el) return;
  const mark=key=>bovHas(key)?'✎':'';
  const val=key=>{const f=buildField(key);return f.show(f.get());};
  const c=CLASSES[S.classId], notes=[];
  // The sentence is assembled here from fixed English words, so each goes through I18N.t (the
  // identity in English; the Hebrew overlay can't match a line built from this many parts).
  const T=I18N.t;
  // Every piece sits in its own <bdi> (no visible change in English): in Hebrew the line mixes
  // Hebrew words with English names and "30 ft."-style values, and one long text node of that
  // comes out scrambled; isolated pieces each keep their own order inside a right-to-left line.
  const B=s=>`<bdi>${esc(s)}</bdi>`;
  if(c){
    const bits=[`${T('proficiency')} ${val('profBonus')}${mark('profBonus')}`,`${T('hit dice')} ${val('hdTotal')}${mark('hdTotal')}`,`${val('saves')}${mark('saves')}`];
    // Mentioned for a non-casting class too once you've set slots or an ability yourself.
    if(c.cast||bovHas('slots')||bovHas('spellAbility'))
      bits.push(`${T(c.name==='Warlock'?'pact magic slots set':'spell slots set')} (${T(val('spellAbility'))}${mark('spellAbility')})${mark('slots')}`);
    notes.push(`${B((val('classLevel')||c.name+' '+S.level)+mark('classLevel'))}: ${bits.map(B).join(', ')}`);
  }
  const ri=raceInfo();
  if(ri){
    const bs=ABILITIES.filter(([k])=>racialBonus(k)>0).map(([k])=>`+${racialBonus(k)} ${abbr3(k)}`);
    const dv=val('vision');
    const parts=[`${T(val('speed'))}${mark('speed')}${ri.r.move?' ('+ri.r.move+')':''}`];
    if(dv&&dv!=='None') parts.push(`${T('darkvision')} ${T(dv)}${mark('vision')}`);
    notes.push(`${B((val('race')||raceDisplayName())+mark('race'))}: ${parts.map(B).join(', ')}${bs.length?', '+bs.map(B).join(' '):''}`+
      (flexCount()>0&&S.flexBonus.filter(Boolean).length<flexCount()?' — '+B(T('pick your bonus abilities above!')):''));
  }
  el.innerHTML=notes.join('  ·  ')||esc('Choose a class and level to auto-set proficiency, hit dice, saving throws and spell slots. Choose a race for speed and ability bonuses.');
}

// ---------- Build ▸ Customize panel ----------
// One row per BUILD_FIELDS entry: the live value as an editor, the rules value beside it as a
// greyed reference, and ↺ to hand the field back to the class/race defaults. Editing any row
// claims that field (see bovClaim) so applyBuild stops writing it. Folded away behind a button
// by default — the summary line above stays the everyday view, this is the "actually, mine is
// different" drawer underneath it.
function bcEditorHTML(f){
  const v=f.get(), k=f.key;
  if(f.type==='abset'){
    const on=Array.isArray(v)?v:[];
    return `<div class="bPillRow">${ABILITIES.map(([a,label])=>
      `<button type="button" class="bPill ${on.includes(a)?'active':''}" data-bcab="${k}.${a}" title="${esc(label)}">${abbr3(a)}</button>`).join('')}</div>`;
  }
  if(f.type==='ability'){
    return `<div class="bPillRow">${ABILITIES.map(([a,label])=>
      `<button type="button" class="bPill ${v===a?'active':''}" data-bcabone="${k}.${a}" title="${esc(label)}">${abbr3(a)}</button>`).join('')}</div>`;
  }
  if(f.type==='slots'){
    const on=Array.isArray(v)?v:[];
    return `<div class="bcSlots">${Array.from({length:9},(_,i)=>
      `<label class="bcSlot"><span>L${i+1}</span><input type="number" min="0" max="9" value="${num(on[i])}" data-bcslot="${k}.${i}"></label>`).join('')}</div>`;
  }
  if(f.type==='abmap'){
    const m=v||{};
    return `<div class="bcSlots">${ABILITIES.map(([a,label])=>
      `<label class="bcSlot" title="${esc(label)}"><span>${abbr3(a)}</span><input type="number" min="-5" max="10" value="${num(m[a])}" data-bcabmap="${k}.${a}"></label>`).join('')}</div>`;
  }
  const type=f.type==='num'?'number':'text';
  return `<input class="bcIn" type="${type}" value="${esc(v)}" data-bcin="${k}">`;
}
// Where a field's reference value comes from. A class that doesn't cast grants no slots at all,
// which is worth wording as "your class doesn't grant this" rather than "rules: none" — the
// latter reads like a rule about spellcasting instead of the absence of one.
function bcRulesLabel(f){
  if(f.noRules&&f.noRules()) return 'not granted by your class';
  return I18N.t('rules:')+' '+f.show(f.rules());
}
function renderBuildCustom(){
  const box=$('#buildCustomBody'), btn=$('#buildCustomBtn'); if(!box||!btn) return;
  const open=!!S.buildCustomOpen;
  btn.textContent=open?'✕ Done customizing':'✎ Customize defaults';
  btn.classList.toggle('on',open);
  box.style.display=open?'':'none';
  if(!open) return;
  const rows=BUILD_FIELDS.filter(f=>f.avail());
  if(!rows.length){ box.innerHTML='<p class="prep-note" style="margin:0">Pick a class or heritage above and its defaults show up here, ready to be overridden.</p>'; return; }
  box.innerHTML=rows.map(f=>{
    const on=bovHas(f.key);
    return `
    <div class="bcRow ${on?'on':''}">
      <div class="bcTop">
        <span class="bcLbl">${esc(f.label)}</span>
        ${on?'<span class="bcTag">custom</span>':''}
        <span class="bcRules" title="What the class/heritage rules give you">${esc(bcRulesLabel(f))}</span>
        ${on?`<button type="button" class="bcReset" data-bcreset="${f.key}" title="Drop your version and follow the rules value again">↺</button>`:''}
      </div>
      ${bcEditorHTML(f)}
      ${f.hint?`<div class="bcHint">${esc(f.hint)}</div>`:''}
    </div>`;
  }).join('')
  + `<label class="bcAuto"><input type="checkbox" id="bcAutoGrant" ${S.autoGrant?'checked':''}>
       <span><b>Auto-add features</b> — grant the class, subclass, heritage and background features you qualify for, on the Features tab. They stay fully editable; the ones you've edited are kept even if you change your mind later.</span></label>`;
  wireBuildCustomRows();
}
function wireBuildCustomRows(){
  const commit=()=>{ applyBuild(); };
  $$('[data-bcin]').forEach(inp=>inp.addEventListener('change',()=>{
    bovSet(inp.dataset.bcin,inp.value); commit();
  }));
  $$('[data-bcab]').forEach(b=>b.addEventListener('click',()=>{
    const [key,ab]=b.dataset.bcab.split('.');
    const f=buildField(key), cur=f.get();
    bovSet(key,cur.includes(ab)?cur.filter(x=>x!==ab):[...cur,ab]);
    commit();
  }));
  $$('[data-bcabone]').forEach(b=>b.addEventListener('click',()=>{
    const [key,ab]=b.dataset.bcabone.split('.');
    bovSet(key,buildField(key).get()===ab?'':ab); commit();
  }));
  $$('[data-bcslot]').forEach(inp=>inp.addEventListener('change',()=>{
    const [key,i]=inp.dataset.bcslot.split('.');
    const next=buildField(key).get(); next[+i]=Math.max(0,Math.min(9,num(inp.value)));
    bovSet(key,next); commit();
  }));
  $$('[data-bcabmap]').forEach(inp=>inp.addEventListener('change',()=>{
    const [key,ab]=inp.dataset.bcabmap.split('.');
    const next=buildField(key).get(); next[ab]=Math.max(-5,Math.min(10,num(inp.value)));
    bovSet(key,next); commit();
  }));
  $$('[data-bcreset]').forEach(b=>b.addEventListener('click',()=>{
    bovReset(b.dataset.bcreset); commit();
  }));
  $('#bcAutoGrant')?.addEventListener('change',e=>{
    S.autoGrant=e.target.checked;
    // Turning it off doesn't rip anything out — granted cards just stop being managed (see
    // syncGrantedFeatures), same unlink-not-delete rule the rest of the sheet follows.
    if(!S.autoGrant) S.features.forEach(f=>{ if(f.source) delete f.source.grantKey; });
    applyBuild();
  });
}
function wireBuildCustom(){
  $('#buildCustomBtn')?.addEventListener('click',()=>{
    S.buildCustomOpen=!S.buildCustomOpen;
    renderBuildCustom(); save();
  });
}

// ---------- Subclass ----------
// The subclass used to be a bare string with no owner: switching from Ranger to Cleric left
// "Gloom Stalker" sitting in the field, so "Cleric — Gloom Stalker" was reachable. It now
// remembers which class it was picked for and clears itself when that class changes.
// Level gate is advisory only (a DM handing one out early is a legitimate thing to want) —
// it just annotates the field rather than blocking the pick.
const SUBCLASS_LEVEL={cleric:1,sorcerer:1,warlock:1,druid:2,wizard:2};
function subclassLevel(classId){ return SUBCLASS_LEVEL[classId]||3; }
function syncSubclass(){
  if(!S.subclass){ S.subclassClassId=''; return; }
  if(S.subclassClassId && S.subclassClassId!==S.classId){ S.subclass=''; S.subclassClassId=''; return; }
  if(!S.subclassClassId) S.subclassClassId=S.classId;
}
function renderSubclassField(){
  const inp=$('#subclassIn'); if(!inp) return;
  inp.value=S.subclass||'';
  const c=CLASSES[S.classId];
  const need=c?subclassLevel(S.classId):0;
  inp.placeholder = c ? (subclassNamesForClass(S.classId).length?`Tap to choose — ${c.name} picks at level ${need}`:'Tap to type your own') : 'Pick a class first';
  const lbl=inp.closest('.bFld')?.querySelector('span');
  if(lbl) lbl.textContent = (c&&S.subclass&&num(S.level)<need) ? `Subclass (normally level ${need})` : 'Subclass';
}

// ---------- Granted features (class / subclass / heritage) ----------
// Choosing a class, subclass or heritage used to grant exactly nothing — you had to know to go to
// the Features tab and search each entry out by hand, and the subclass in particular had no CRUD
// at all: nothing created its features, nothing listed them, nothing cleaned them up when you
// changed your mind. Every entry you qualify for is now mirrored into S.features automatically,
// stamped with a grantKey saying where it came from, and is a completely normal editable card
// from that moment on.
//
// The retire rule is the same paper-trail philosophy as the ASI feat mirror above: a granted card
// you never touched is removed when you stop qualifying for it (no litter after a level-down or a
// subclass swap), but one you've *edited* is only unlinked — it stays on the sheet as a plain
// feature, because deleting someone's writing to tidy up is never the right trade.
const GRANT_SEP='|';
const GENERIC_SUB_WORDS=new Set(['elf','dwarf','halfling','human','gnome','orc','aasimar','of','the']);
// Race traits mark subrace-only entries with a parenthetical suffix — "Fleet of Foot (Wood Elf)",
// "Elf Weapon Training (High/Wood Elf)". Unmarked traits belong to everyone; a marked one is
// granted only when the chosen subrace shares a distinctive word with the marker, so a High Elf
// gets Cantrip but not Superior Darkvision. A marker that's really a level note ("3rd level+")
// isn't a subrace marker at all, so it counts as unmarked.
function raceTraitApplies(name,subName){
  const m=/\(([^)]*)\)\s*$/.exec(name||'');
  if(!m) return true;
  const marker=m[1];
  if(/level/i.test(marker)) return true;
  if(!subName) return false;
  const words=s=>String(s).toLowerCase().split(/[^a-z]+/).filter(w=>w&&!GENERIC_SUB_WORDS.has(w));
  const sub=new Set(words(subName));
  return words(marker).some(w=>sub.has(w));
}
// Everything the current class + level + subclass + heritage entitles you to, as {key,ent,source}.
// atLevel overrides S.level — used by the Level Up modal to preview what a not-yet-applied level
// would grant, without touching real state. Pure pool options (a maneuver, an invocation, etc. —
// `pool` set with no `pickCap`) are never "automatically" granted; they're a choice the player
// makes via the pool picker (see poolOptions/poolCapAt below), so they're excluded here the same
// way an ASI's ability choice isn't auto-granted either.
function grantedPlan(atLevel){
  const out=[], L=atLevel!=null?num(atLevel):num(S.level), c=CLASSES[S.classId];
  const notPoolOnly=e=>!(e.pool && !e.pickCap);
  if(c){
    FEATURE_LIB.forEach(e=>{
      if(e.g===c.name && num(e.l)<=L && notPoolOnly(e))
        out.push({key:['class',S.classId,e.n].join(GRANT_SEP),ent:e,lib:'feature',
          source:{kind:'class',classId:S.classId,className:c.name}});
    });
    if(S.subclass){
      const g=c.name+' — '+S.subclass;
      FEATURE_LIB.forEach(e=>{
        if(e.g===g && num(e.l)<=L && notPoolOnly(e))
          out.push({key:['sub',S.classId,S.subclass,e.n].join(GRANT_SEP),ent:e,lib:'feature',
            source:{kind:'subclass',classId:S.classId,className:g,subclassName:S.subclass}});
      });
    }
  }
  const ri=raceInfo();
  if(ri){
    const g=ri.r.name, subName=(ri.sub&&ri.sub.name)||'';
    RACE_LIB.forEach(e=>{
      if(e.g===g && num(e.l||1)<=L && notPoolOnly(e) && raceTraitApplies(e.n,subName))
        out.push({key:['race',g,e.n].join(GRANT_SEP),ent:e,lib:'race',source:{kind:'race',raceName:g}});
    });
  }
  const bg=BACKGROUNDS[S.backgroundId];
  if(bg){
    BACKGROUND_LIB.forEach(e=>{
      if(e.g===bg.name)
        out.push({key:['background',bg.name,e.n].join(GRANT_SEP),ent:e,lib:'background',source:{kind:'background',backgroundName:bg.name}});
    });
  }
  return out;
}
function grantLibEntry(key){
  const parts=String(key).split(GRANT_SEP), name=parts[parts.length-1];
  const lib = parts[0]==='race' ? RACE_LIB : parts[0]==='background' ? BACKGROUND_LIB : FEATURE_LIB;
  return lib.find(e=>e.n===name);
}
// "Still exactly what the library handed you" — safe to remove without losing anyone's work.
function featureIsPristine(f){
  const ent=grantLibEntry((f.source||{}).grantKey||'');
  if(!ent) return false;
  return (f.title||'')===ent.n && (f.desc||'')===(ent.d||'') && !num(f.usesUsed) && !f.combatEdited;
}
function syncGrantedFeatures(){
  if(!S.autoGrant) return;
  const plan=grantedPlan();
  const want=new Set(plan.map(p=>p.key));
  S.features=S.features.filter(f=>{
    const k=f.source&&f.source.grantKey;
    if(!k||want.has(k)) return true;
    if(featureIsPristine(f)) return false;
    delete f.source.grantKey;   // edited — keep the card, just stop managing it
    return true;
  });
  const have=new Set(S.features.map(f=>(f.source||{}).grantKey).filter(Boolean));
  let added=0;
  plan.forEach(p=>{
    if(have.has(p.key)) return;
    // Already added by hand from the search box, untouched since? Adopt that card instead of
    // stacking a twin. Only counts as "untouched" when title AND description still exactly match
    // the library — a card the player has edited is their own customized thing now, not a stand-in
    // for the granted one, so it's left alone and a fresh copy is added alongside it instead.
    const dup=S.features.find(f=>!(f.source&&f.source.grantKey)&&(f.title||'')===p.ent.n&&(f.desc||'')===(p.ent.d||''));
    if(dup){ dup.source={...(dup.source||{}),...p.source,grantKey:p.key}; return; }
    const f = p.lib==='race' ? raceEntryToFeature(p.ent,p.source)
      : p.lib==='background' ? backgroundEntryToFeature(p.ent,p.source)
      : libEntryToFeature(p.ent,p.source);
    f.source.grantKey=p.key;
    S.features.push(f); added++;
  });
  // defaultState() seeds one blank feature row; once real cards land it's just an empty box at
  // the top of the list. Only swept when something was actually granted, so a blank row you just
  // added yourself on the Features tab isn't yanked out from under you.
  if(added) S.features=S.features.filter(f=>(f.title||'').trim()||(f.desc||'').trim()||(f.fx||[]).length);
}
// One-tap add/remove for a single grantedPlan() entry — used by the Level Up modal so a single
// new feature (or a single chosen Battle Master maneuver) can be added without needing
// S.autoGrant switched on. Links onto an existing same-titled card only when it's untouched
// (title AND description still exactly match the library — same test as featureIsPristine's
// "still exactly what the library handed you"); this app is built around letting the player
// customize everything, so a card they've edited — even just the description — is their own
// thing now, and "+ Add" here adds a fresh independent copy alongside it instead of silently
// claiming it.
function quickAddFeature(ent,source,key,lib){
  const have=S.features.find(f=>(f.source||{}).grantKey===key);
  if(have) return have;
  const dup=S.features.find(f=>!(f.source&&f.source.grantKey)&&(f.title||'')===ent.n&&(f.desc||'')===(ent.d||''));
  if(dup){ dup.source={...(dup.source||{}),...source,grantKey:key}; return dup; }
  const f = lib==='race' ? raceEntryToFeature(ent,source)
    : lib==='background' ? backgroundEntryToFeature(ent,source)
    : libEntryToFeature(ent,source);
  f.source.grantKey=key;
  S.features.push(f);
  // Same blank-seed-row sweep as syncGrantedFeatures — a real card just landed, so the empty row
  // defaultState() seeds every new sheet with is no longer "the only thing here", just clutter.
  S.features=S.features.filter(x=>(x.title||'').trim()||(x.desc||'').trim()||(x.fx||[]).length);
  return f;
}
function quickRemoveFeature(key){
  const idx=S.features.findIndex(f=>(f.source||{}).grantKey===key);
  if(idx<0) return;
  if(featureIsPristine(S.features[idx])) S.features.splice(idx,1);
  else delete S.features[idx].source.grantKey; // edited — keep the card, just stop managing it
}
// ----- "Choose N from a pool" features (Battle Master maneuvers, Fighting Style, Invocations,
// Totem Warrior's per-tier animal picks, Aasimar's Celestial Revelation, ... — same tags — `pool`
// on each option, `pool`+`pickCap` on the umbrella feature that introduces them — work for any
// class OR race feature with this shape, with no code changes here. Options can live in either
// FEATURE_LIB (class/subclass) or RACE_LIB (race/subrace), so both libs are searched.
function poolOptions(poolId){
  return FEATURE_LIB.filter(e=>e.pool===poolId && !e.pickCap).concat(RACE_LIB.filter(e=>e.pool===poolId && !e.pickCap));
}
function poolCapAt(ent,level){
  if(!ent||!ent.pickCap) return 0;
  const at=Object.keys(ent.pickCap).map(Number).filter(L=>L<=level);
  return at.length ? ent.pickCap[Math.max(...at)] : 0;
}
// Advisory only, per this app's existing philosophy (see subclassLevel's comment above) — this is
// a live readout of what's already on the Features tab, not an enforced/persisted selection, so
// there's nothing stopping a player from adding a 4th if their table allows it.
function poolChosenCount(poolId){
  const names=new Set(poolOptions(poolId).map(e=>e.n));
  return S.features.filter(f=>names.has((f.title||'').trim())).length;
}
// The umbrella entry (the one carrying `pickCap`) that introduces a given pool id — e.g. looking
// up "Fighting Style" from one of its "Archery"/"Dueling"/... options' `pool` tag.
function poolUmbrella(poolId){
  return FEATURE_LIB.find(e=>e.pool===poolId && e.pickCap) || RACE_LIB.find(e=>e.pool===poolId && e.pickCap);
}
// Base-class pool (Fighting Style, Metamagic, Invocations, Pact Boon), subclass pool (Battle
// Master maneuvers, Totem Warrior's animal picks), or race pool (Aasimar's Celestial Revelation) —
// same branches grantedPlan() already uses for ordinary features, so a pool option's grant
// key/source is tagged correctly instead of always assuming subclass.
function poolSourceFor(ent){
  const c=CLASSES[S.classId]||{};
  if(ent.g===c.name) return {kind:'class',classId:S.classId,className:c.name};
  const ri=raceInfo();
  if(ri && ent.g===ri.r.name) return {kind:'race',raceName:ent.g};
  return {kind:'subclass',classId:S.classId,className:ent.g,subclassName:S.subclass};
}
// Same grant-key shape grantedPlan() uses per source kind, so a pool pick and an ordinary granted
// feature with the same name/source always resolve to the same key.
function poolKeyFor(src,name){
  if(src.kind==='race') return ['race',src.raceName,name].join(GRANT_SEP);
  if(src.kind==='class') return ['class',src.classId,name].join(GRANT_SEP);
  return ['sub',src.classId,src.subclassName,name].join(GRANT_SEP);
}
// Advisory-only prerequisite check for a pool option's optional `req` tag ({level:N} and/or
// {feature:'Exact Title'}) — never blocks tapping the chip, just greys it out with a reason, per
// this app's existing "annotate, don't block" philosophy (see subclassLevel's comment above).
function poolOptionEligible(o){
  const req=o.req; if(!req) return true;
  if(req.level!=null && num(S.level)<num(req.level)) return false;
  if(req.feature && !S.features.some(f=>(f.title||'').trim()===req.feature)) return false;
  return true;
}
function poolOptionLockReason(o){
  const req=o.req||{};
  if(req.level!=null && num(S.level)<num(req.level)) return `usually taken at level ${req.level}+`;
  if(req.feature) return `usually requires ${req.feature}`;
  return 'an unusual pick for your build';
}

function wireBuild(){
  $('#levelIn').addEventListener('change',e=>{
    S.level=Math.max(1,Math.min(20,num(e.target.value)||1));
    e.target.value=S.level; applyBuild();
  });
  // −/+ around the level box: big tap targets on a tablet, same change path as typing a number.
  $$('[data-lvlstep]').forEach(b=>b.addEventListener('click',()=>{
    const inp=$('#levelIn');
    inp.value=Math.max(1,Math.min(20,(num(inp.value)||1)+num(b.dataset.lvlstep)));
    inp.dispatchEvent(new Event('change'));
  }));
  // The class/heritage lists only open on demand ("Change class"), so the page stays short.
  // Picking an entry applies it (the rail's own listener) and folds the list away again.
  $$('[data-bpick]').forEach(b=>b.addEventListener('click',()=>{
    const p=$('#'+b.dataset.bpick); setBuildPicker(b.dataset.bpick,p.hidden,true);
  }));
  ['classPicker','racePicker'].forEach(id=>$('#'+id).addEventListener('click',e=>{
    if(e.target.closest('.bRailItem')) setBuildPicker(id,false);
  }));
  $('#racePickFilter').addEventListener('input',e=>filterRacePicker(e.target.value));
  $('#classPrevBtn').addEventListener('click',()=>stepClass(-1));
  $('#classNextBtn').addEventListener('click',()=>stepClass(1));
  $('#racePrevBtn').addEventListener('click',()=>stepRace(-1));
  $('#raceNextBtn').addEventListener('click',()=>stepRace(1));
  // Either Subclass field (Build or Overview header) runs the full build pass, so picking one
  // grants its features immediately instead of leaving the choice as a label with nothing behind
  // it. Delegated because the Overview field is re-rendered with the rest of that tab.
  document.addEventListener('change',e=>{
    if(!isSubclassInput(e.target)) return;
    S.subclass=e.target.value.trim();
    S.subclassClassId=S.subclass?S.classId:'';
    renderSubclassField(); applyBuild();
  });
}

// ---------- Hit dice & rests ----------
// Total hit dice: class+level when set, otherwise parsed from the old "5d8" text field
function hdCount(){
  const c=CLASSES[S.classId];
  if(c) return {n:Math.max(1,num(S.level)),die:'d'+c.hd};
  const m=String(S.hdTotal||'').match(/(\d+)\s*d\s*(\d+)/i);
  return m?{n:+m[1],die:'d'+m[2]}:{n:0,die:''};
}
function wireRest(){
  $('#hdSpend').addEventListener('click',()=>{
    const {n}=hdCount();
    S.hdUsed=Math.min(n,num(S.hdUsed)+1);
    recalc(); save();
  });
  $('#hdRegain').addEventListener('click',()=>{
    S.hdUsed=Math.max(0,num(S.hdUsed)-1);
    recalc(); save();
  });
  $('#shortRestBtn').addEventListener('click',()=>{
    if(CLASSES[S.classId]&&CLASSES[S.classId].cast==='pact') S.spellLevels.forEach(lv=>lv.used=0);
    S.features.forEach(f=>{ if(f.combat && num(f.usesMax)>0 && f.usesPer!=='long') f.usesUsed=0; });
    restEndsToggles();
    tmRest('short'); renderTempMods(); renderSkills(); renderSaves();
    renderSpellLevels(); renderFeatures(); renderCombatFeatures(); recalc(); save();
    restCeremony('short');
  });
  $('#longRestBtn').addEventListener('click',()=>{
    S.hpCurrent=num(S.hpMax)+fxStat('hpmax');
    S.hpTemp=0;
    S.spellLevels.forEach(lv=>lv.used=0);
    const {n}=hdCount();
    const regained=Math.max(1,Math.floor(n/2));
    S.hdUsed=Math.max(0,num(S.hdUsed)-regained);
    S.deathS=[false,false,false]; S.deathF=[false,false,false];
    S.features.forEach(f=>{ if(f.combat && num(f.usesMax)>0) f.usesUsed=0; }); // long rest recharges everything
    restEndsToggles(); renderFeatures();
    tmRest('long'); renderTempMods(); renderSkills(); renderSaves();
    // Homebrew stress eases by one step per long rest (never below 0).
    const stressBefore=Math.max(0,Math.min(STRESS_MAX,num(S.stress)));
    S.stress=Math.max(0,stressBefore-1);
    renderSpellLevels(); renderDeathSaves(); renderCombatFeatures(); renderOverviewStress(); syncBound(); recalc(); save();
    restCeremony('long',{stressEased:stressBefore>0});
  });
}

// ---------- Immersion: class ambience, hit/heal flashes, rest ceremonies ----------
// The class accent used to stop at the Build panel and the Overview banner. Now it also tints
// the page's own backdrop, the header sigil + name glow, the active tab's underline and (on a
// tablet/PWA) the browser chrome via theme-color, so every tab reads as THIS hero's binder.
let lastAmbience=null;
function applyClassAmbience(accent){
  const key=accent+'|'+S.classId;
  if(key===lastAmbience) return; lastAmbience=key;
  const root=document.documentElement.style;
  root.setProperty('--class',accent);
  root.setProperty('--class-dim',accent+'30');
  const sig=$('#hdrSigil');
  if(sig){ const f=CLASS_ICON[S.classId]; sig.innerHTML=giHTML(f); sig.classList.toggle('empty',!f&&!S.portrait); }
  // theme-color wants a flat colour: blend ~22% of the accent into the page background.
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta){
    const h=accent.replace('#',''); if(h.length===6){
      const mix=(i,b)=>Math.round(parseInt(h.substr(i,2),16)*.22+b*.78).toString(16).padStart(2,'0');
      meta.setAttribute('content','#'+mix(0,0x14)+mix(2,0x10)+mix(4,0x0b));
    }
  }
}
// The header medallion wears the player's own portrait when there is one (the class sigil otherwise).
function syncHeaderPortrait(){
  const sig=$('#hdrSigil'); if(!sig) return;
  sig.classList.toggle('has-portrait',!!S.portrait);
  sig.style.backgroundImage=S.portrait?`url("${S.portrait}")`:'';
  if(S.portrait) sig.classList.remove('empty'); else sig.classList.toggle('empty',!CLASS_ICON[S.classId]);
}
// One fixed, pointer-transparent vignette layer: a red edge flash on damage, a soft green one on
// healing. Created lazily so the markup stays clean; the dying state (body.hp-zero) reuses it.
function fxLayer(){
  let el=$('#fxVignette');
  if(!el){ el=document.createElement('div'); el.id='fxVignette'; el.className='fx-vignette'; el.setAttribute('aria-hidden','true'); document.body.appendChild(el); }
  return el;
}
let fxTimer=null;
function screenFlash(kind){
  const el=fxLayer();
  el.classList.remove('hit','heal'); void el.offsetWidth; // restart the fade if hits come fast
  el.classList.add(kind);
  clearTimeout(fxTimer); fxTimer=setTimeout(()=>el.classList.remove('hit','heal'),420);
}
// Short/Long Rest used to happen with no feedback at all — numbers quietly reset. A moon-blue or
// dawn-gold veil now sweeps the screen for a beat with a one-line caption of what came back.
function restCeremony(kind,opts={}){
  const old=$('.rest-veil'); if(old) old.remove();
  const v=document.createElement('div');
  v.className='rest-veil '+kind; v.setAttribute('role','status'); v.setAttribute('aria-live','polite');
  const {n}=hdCount();
  const back=Math.max(1,Math.floor(n/2));
  const pact=CLASSES[S.classId]&&CLASSES[S.classId].cast==='pact';
  const msg=kind==='long'
    ? `<b>☀ Long Rest</b><span>Dawn breaks. Hit points, spell slots and ${back} hit ${back===1?'die':'dice'} restored.</span>`+
      (opts.stressEased?`<span>Stress eased by 1.</span>`:'')
    : `<b>🌙 Short Rest</b><span>An hour passes. Short-rest features${pact?' and pact slots':''} return.</span>`;
  v.innerHTML=`<div class="rest-veil-card">${msg}</div>`;
  document.body.appendChild(v);
  v.addEventListener('animationend',e=>{ if(e.target===v) v.remove(); });
  setTimeout(()=>{ if(v.parentNode) v.remove(); },3000); // belt and braces if animations are off
}

// ---------- Equipped & Defense: the paperdoll ----------
// Lights each filled slot and its pip on the figure, and sets the class art behind it. Called from
// recalc(), which every bound input (including the slot names) already runs on each keystroke.
const DOLL_SLOTS=['head','neck','cloak','hands','boots','mainhand','offhand','ring1','ring2'];
function syncDoll(){
  const doll=$('#doll'); if(!doll) return;
  const eq=S.equip||{};
  const on={armor:!!eq.armor&&eq.armor!=='none', shield:!!eq.shield};
  DOLL_SLOTS.forEach(k=>on[k]=!!String(eq[k]||'').trim());
  Object.keys(on).forEach(k=>{
    doll.querySelectorAll(`[data-slot="${k}"],[data-dpip="${k}"]`).forEach(el=>el.classList.toggle('on',on[k]));
  });
  doll.querySelectorAll('[data-name]').forEach(el=>{
    const v=String(eq[el.dataset.name]||'').trim();
    el.textContent=v||I18N.t('Empty'); el.classList.toggle('empty',!v);
  });
  const mag=num(eq.armorMagic)+(eq.shield?num(eq.shieldMagic):0);
  doll.classList.toggle('magic',mag>0);
  doll.classList.toggle('auto',!!eq.acAuto);
  // Armor tile shows the short name and its AC formula; the real <select> sits invisibly on top.
  const a=ARMORS[eq.armor]||ARMORS.none;
  const an=$('#dollArmName'), as=$('#dollArmSub');
  if(an) an.textContent=a.n.split(' (')[0];
  if(as) as.textContent=a.dex===99?`${a.base} + DEX`:a.dex===0?String(a.base):`${a.base} + DEX ≤${a.dex}`;
  const art=S.classId&&CLASSES[S.classId]?classArtSrc(S.classId):'';
  const m=$('#dollMirror'); if(m&&m.dataset.art!==art){ m.dataset.art=art; m.style.setProperty('--doll-art',art?`url("${art}")`:'none'); }
  renderBag(); // worn ticks follow the slots
}
// ---------- Equip picker: a themed sheet for each paperdoll slot ----------
// Tapping a slot opens it: your pack (items that look like they belong in that slot first), the
// weapons on your Attacks list for the hands, fitting magic items from the Gear Index, or any name
// typed in. The name hints only sort and badge the list — nothing is ever hidden.
const SLOT_HINT={
  head:/\b(helm|helmet|hat|circlet|crown|cap|hood|headband|goggles|diadem|mask)\b/i,
  neck:/\b(amulet|periapt|necklace|medallion|brooch|scarab|pendant|talisman|torc|holy symbol)\b/i,
  cloak:/\b(cloak|cape|mantle|robe)\b/i,
  hands:/\b(gloves?|gauntlets?|bracers?)\b/i,
  boots:/\b(boots?|slippers|greaves|shoes|sandals)\b/i,
  ring1:/\bring\b/i, ring2:/\bring\b/i
};
const HAND_HINT=/\b(shield|staff|quarterstaff|wand|rod|orb|focus|holy symbol|totem|torch|lantern|lute|drum|flute|lyre)\b/i;
const SLOT_LABEL={head:'Head',neck:'Neck',cloak:'Cloak',hands:'Hands',boots:'Boots',mainhand:'Main hand',offhand:'Off hand',ring1:'Ring I',ring2:'Ring II'};
let EQP_SLOT=null, WEAPON_NAME_RX=null;
function slotFits(slot,name){
  if(slot==='mainhand'||slot==='offhand'){
    if(!WEAPON_NAME_RX) WEAPON_NAME_RX=new RegExp('\\b('+Object.values(WEAPONS).map(w=>escRe(w.n)).join('|')+')\\b','i');
    return WEAPON_NAME_RX.test(name)||HAND_HINT.test(name);
  }
  const rx=SLOT_HINT[slot]; return !!(rx&&rx.test(name));
}
function eqpCandidates(slot){
  const seen=new Set(), out=[];
  const add=(name,src,ty,desc)=>{ const k=name.toLowerCase(); if(!name||seen.has(k)) return; seen.add(k);
    out.push({name,src,ty,desc:desc||'',fit:src!=='pack'||slotFits(slot,name)}); };
  (S.equipment||[]).forEach(e=>add((e.name||'').trim(),'pack',e.type,e.desc));
  if(slot==='mainhand'||slot==='offhand') (S.attacks||[]).forEach(a=>add((a.name||'').trim(),'attack','W',''));
  Object.values(ITEM_DB).forEach(it=>{ if(it.t==='M'&&slotFits(slot,it.n)) add(it.n,'index',it.t,it.d); });
  return out;
}
function renderEquipPicker(){
  const slot=EQP_SLOT; if(!slot) return;
  const q=$('#eqpInput').value.trim(), ql=q.toLowerCase();
  const cur=String(S.equip[slot]||'').trim();
  $('#eqpUse').disabled=!q;
  const all=eqpCandidates(slot).filter(c=>!ql||srch(c.name).includes(ql)||srch(c.desc).includes(ql));
  const weaponIco=$('[data-equip="mainhand"] .doll-sock')?.innerHTML||'';
  const row=c=>{
    const on=c.name.toLowerCase()===cur.toLowerCase();
    const tag=on?'<span class="eqp-tag on">Equipped</span>':c.src==='index'?'<span class="eqp-tag">Gear Index</span>':c.src==='attack'?'<span class="eqp-tag">Attacks</span>':'';
    return `<button type="button" class="eqp-item${on?' cur':''}" data-pick="${esc(c.name)}" style="--cat:${ITEM_TYPE_COLOR[c.ty]||'var(--gold-dim)'}">
      <span class="eqp-ico">${c.ty==='W'?weaponIco:eqIcon(c.ty)}</span>
      <span class="eqp-txt"><b>${esc(c.name)}</b>${c.desc?`<small>${esc(c.desc)}</small>`:''}</span>${tag}
    </button>`;
  };
  const fits=all.filter(c=>c.fit), rest=all.filter(c=>!c.fit);
  let html='';
  if(q&&!all.some(c=>c.name.toLowerCase()===ql))
    html+=`<button type="button" class="eqp-item eqp-custom" data-pick="${esc(q)}"><span class="eqp-ico">✎</span><span class="eqp-txt"><small>Equip as typed</small><b>${esc(q)}</b></span></button>`;
  if(fits.length) html+=`<div class="eqp-sec">Suggested for this slot</div>${fits.map(row).join('')}`;
  if(rest.length) html+=`<div class="eqp-sec">Rest of your pack</div>${rest.map(row).join('')}`;
  if(!all.length&&!q) html+=`<p class="eqp-empty">Your pack is empty — type a name above and tap Equip.</p>`;
  $('#eqpList').innerHTML=html;
}
function openEquipPicker(slot){
  const modal=$('#equipModal'); if(!modal||!SLOT_LABEL[slot]) return;
  EQP_SLOT=slot;
  const cur=String(S.equip[slot]||'').trim();
  $('#eqpSock').innerHTML=$(`[data-equip="${slot}"] .doll-sock`)?.innerHTML||'';
  $('#eqpSock').classList.toggle('on',!!cur);
  $('#eqpTitle').textContent=SLOT_LABEL[slot];
  $('#eqpCur').innerHTML=cur?`<span class="inv-lbl">Equipped</span><bdi>${esc(cur)}</bdi>`:`<span class="inv-lbl">Empty</span>`;
  $('#eqpClear').disabled=!cur;
  $('#eqpInput').value='';
  renderEquipPicker();
  modal.classList.add('open');
  $('#eqpList').scrollTop=0;
}
function wireEquipPicker(){
  const modal=$('#equipModal'), doll=$('#doll'); if(!modal||!doll) return;
  document.body.appendChild(modal); // survives the tab-fade transform, same reason as the eq drawer
  const close=()=>{ modal.classList.remove('open'); EQP_SLOT=null; };
  const equip=name=>{ if(!EQP_SLOT) return; S.equip[EQP_SLOT]=name; close(); recalc(); save(); };
  doll.addEventListener('click',e=>{ const b=e.target.closest('[data-equip]'); if(b) openEquipPicker(b.dataset.equip); });
  $('#equipModalClose').addEventListener('click',close);
  modal.addEventListener('click',e=>{ if(e.target===modal) close(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&modal.classList.contains('open')) close(); });
  const input=$('#eqpInput');
  input.addEventListener('input',renderEquipPicker);
  input.addEventListener('keydown',e=>{ if(e.key==='Enter'&&input.value.trim()){ e.preventDefault(); equip(input.value.trim()); } });
  $('#eqpUse').addEventListener('click',()=>{ const v=input.value.trim(); if(v) equip(v); });
  $('#eqpClear').addEventListener('click',()=>equip(''));
  $('#eqpList').addEventListener('click',e=>{ const it=e.target.closest('[data-pick]'); if(it) equip(it.dataset.pick); });
}

// ---------- Armor picker: illustrated cards with the AC each one would give you ----------
// Drawn in SVG (100×100) from a few body shapes, material gradients and texture patterns, which
// live once in the modal's hidden <defs> (#amSteel, #amChain…).
const ARM_SHAPE={
  shirt:'M32 14L43 10Q50 19 57 10L68 14L86 28L80 42L72 36V84Q50 91 28 84V36L20 42L14 28Z',
  vest:'M32 16L43 12Q50 21 57 12L68 16L74 28L71 38V84Q50 91 29 84V38L26 28Z',
  hide:'M32 16L43 12Q50 21 57 12L68 16L74 28L71 38V80L66 86L61 81L55 88L50 82L45 88L39 81L34 86L29 80V38L26 28Z',
  haub:'M32 12L43 8Q50 17 57 8L68 12L84 30L92 62L83 65L76 40L73 38L76 94Q50 99 24 94L27 38L24 40L17 65L8 62L16 30Z',
  breast:'M31 20Q50 12 69 20L73 34Q71 58 66 74Q50 82 34 74Q29 58 27 34Z'
};
const armL=(shape,fill,tex,op)=>{ const d=ARM_SHAPE[shape], o=op?` opacity="${op}"`:'';
  return `<path d="${d}" fill="url(#${fill})" stroke="#140f09" stroke-width="1.3" stroke-linejoin="round"${o}/>`+(tex?`<path d="${d}" fill="url(#${tex})"${o}/>`:''); };
const ARM_X={
  neck:'<path d="M43 11Q50 20 57 11" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="1.2"/>',
  belt:'<rect x="28" y="62" width="44" height="6" rx="1" fill="#3a2614" stroke="#140f09" stroke-width=".8"/><rect x="46.5" y="61.5" width="7" height="7" rx="1" fill="none" stroke="#d9b45a" stroke-width="1.2"/>',
  rope:'<path d="M29 63Q50 68 71 63" fill="none" stroke="#c9a56a" stroke-width="2.2" stroke-dasharray="2 1"/>',
  laces:'<path d="M47 20L53 26L47 32L53 38L47 44L53 50L47 56" fill="none" stroke="#e8d3a6" stroke-width="1" opacity=".85"/>',
  ridge:'<path d="M50 17V78" stroke="rgba(255,255,255,.4)" stroke-width="1"/><path d="M38 26Q35 44 40 62" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.5" stroke-linecap="round"/>',
  pauld:'<path d="M12 32Q16 15 35 15L37 30Q24 27 12 36Z" fill="url(#amSteel)" stroke="#140f09" stroke-width="1.2"/><path d="M88 32Q84 15 65 15L63 30Q76 27 88 36Z" fill="url(#amSteel)" stroke="#140f09" stroke-width="1.2"/><path d="M16 26Q22 20 33 19M84 26Q78 20 67 19" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1"/>',
  tassets:'<path d="M33 74Q50 82 67 74L70 90Q50 97 30 90Z" fill="url(#amSteel)" stroke="#140f09" stroke-width="1.2"/><path d="M32 82Q50 89 68 82M50 80V95" fill="none" stroke="rgba(0,0,0,.45)" stroke-width=".9"/>',
  trim:`<path d="${ARM_SHAPE.breast}" fill="none" stroke="#e3c15c" stroke-width="1.4"/>`
};
const ARMOR_ART={
  none:       armL('shirt','amCloth',null,'.7')+ARM_X.neck+ARM_X.rope,
  padded:     armL('vest','amCloth','amQuilt')+ARM_X.neck,
  leather:    armL('vest','amLeather')+ARM_X.laces+ARM_X.belt,
  studded:    armL('vest','amLeather','amStud')+ARM_X.belt,
  hide:       armL('hide','amHide','amFur')+ARM_X.neck+ARM_X.rope,
  chainshirt: armL('shirt','amSteel','amChain')+ARM_X.neck,
  scale:      armL('shirt','amBronze','amScale')+ARM_X.belt,
  breastplate:armL('shirt','amCloth',null,'.8')+armL('breast','amSteel')+ARM_X.ridge,
  halfplate:  armL('shirt','amSteel','amChain')+armL('breast','amSteel')+ARM_X.ridge+ARM_X.tassets+ARM_X.pauld,
  ringmail:   armL('vest','amLeather','amRings')+ARM_X.belt,
  chainmail:  armL('haub','amSteel','amChain')+ARM_X.neck+ARM_X.belt,
  splint:     armL('haub','amDark','amSplint')+ARM_X.belt+ARM_X.pauld,
  plate:      armL('haub','amSteel','amChain')+armL('breast','amSteel')+ARM_X.ridge+ARM_X.trim+ARM_X.tassets+ARM_X.pauld
};
const armorWeight=a=>/light/.test(a.n)?'Light armor':/medium/.test(a.n)?'Medium armor':/heavy/.test(a.n)?'Heavy armor':'Unarmored';
const armorFormula=a=>a.dex===99?`${a.base} + DEX`:a.dex===0?String(a.base):`${a.base} + DEX ≤${a.dex}`;
// Same math as computedBaseAC() + feature AC, for any armor. Armor magic belongs to the suit you
// wear now, so other suits are shown without it (picking one starts it at +0).
function armorAcWith(id){
  const a=ARMORS[id]||ARMORS.none, eq=S.equip||{};
  const dexB=Math.min(amod('dex'),a.dex===99?999:a.dex);
  return a.base+dexB+((eq.armor||'none')===id?num(eq.armorMagic):0)+(eq.shield?2+num(eq.shieldMagic):0)+fxStat('ac');
}
function renderArmorPicker(){
  const eq=S.equip||{}, worn=eq.armor&&ARMORS[eq.armor]?eq.armor:'none', cur=armorAcWith(worn);
  $('#armList').innerHTML=['Unarmored','Light armor','Medium armor','Heavy armor'].map(g=>{
    const ids=Object.keys(ARMORS).filter(id=>armorWeight(ARMORS[id])===g);
    if(!ids.length) return '';
    return `<div class="arm-group"><h3 class="arm-gh">${g}</h3><div class="arm-grid">${ids.map(id=>{
      const a=ARMORS[id], ac=armorAcWith(id), d=ac-cur, on=worn===id, strLow=a.str&&score('str')<a.str;
      const delta=on?'':`<i class="${d>0?'up':d<0?'down':'same'}">${d>0?'+'+d:d<0?'−'+(-d):'±0'}</i>`;
      return `<button type="button" class="arm-card${on?' on':''}" data-arm="${id}">
        <span class="arm-art"><svg viewBox="0 0 100 100" aria-hidden="true">${ARMOR_ART[id]||''}</svg></span>
        <span class="arm-name">${esc(a.n.split(' (')[0])}</span>
        <span class="arm-f">${armorFormula(a)}</span>
        <span class="arm-ac"><small>AC</small><b>${ac}</b>${delta}</span>
        <span class="arm-tags">${on?'<span class="arm-tag cur">Worn</span>':''}${a.sd?'<span class="arm-tag warn">Stealth −</span>':''}${a.str?`<span class="arm-tag${strLow?' bad':''}">STR ${a.str}</span>`:''}</span>
      </button>`;}).join('')}</div></div>`;
  }).join('');
}
function wireArmorPicker(){
  const modal=$('#armorModal'), doll=$('#doll'); if(!modal||!doll) return;
  document.body.appendChild(modal);
  const open=()=>{ renderArmorPicker(); modal.classList.add('open'); $('#armList').scrollTop=0; };
  const close=()=>modal.classList.remove('open');
  doll.addEventListener('click',e=>{ if(e.target.closest('#dollArmBtn,[data-armopen]')) open(); });
  $('#armorModalClose').addEventListener('click',close);
  modal.addEventListener('click',e=>{ if(e.target===modal) close(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&modal.classList.contains('open')) close(); });
  $('#armList').addEventListener('click',e=>{
    const c=e.target.closest('[data-arm]'); if(!c) return;
    if(S.equip.armor!==c.dataset.arm){ S.equip.armor=c.dataset.arm; S.equip.armorMagic=0; }
    close(); renderHudControls(); recalc(); save();
  });
}
// ---------- The bag: equip by tapping or dragging ----------
// The Equipped panel carries its own bag (the pack as square tiles) right beside the figure, or
// just under it on narrow screens, so equipping is a short move. Ways in: tap a tile, then a slot;
// drag a tile (or a card from the Inventory list) onto a slot; or tap a slot for the picker. Dragging
// a worn slot back to the bag takes it off; onto another slot moves it (swapping if that one is full).
// Pointer events, not HTML5 drag-and-drop (iPad/Android touch never fire those): a mouse drags after
// a few pixels, a finger presses and holds first, so a swipe still scrolls.
let BAG_SEL=null, BAG_Q='', BAG_SIG='';
const EQ_DRAG={st:null};
function armorIdFromName(name){
  const l=name.toLowerCase();
  // longest names first, so "Studded Leather" wins over "Leather" and "Half Plate" over "Plate"
  const ids=Object.keys(ARMORS).filter(id=>id!=='none').sort((a,b)=>ARMORS[b].n.length-ARMORS[a].n.length);
  return ids.find(id=>l.includes(ARMORS[id].n.split(' (')[0].toLowerCase()))||null;
}
const plusOf=name=>{ const m=/\+\s*([1-5])\b/.exec(name); return m?+m[1]:0; };
const isShieldName=name=>/\bshield\b/i.test(name);
function itemIsWorn(name){
  const eq=S.equip||{}, l=name.toLowerCase();
  if(DOLL_SLOTS.some(k=>String(eq[k]||'').trim().toLowerCase()===l)) return true;
  if(eq.shield&&isShieldName(name)) return true;
  const id=armorIdFromName(name); return !!id&&eq.armor===id;
}
function dollTargetFits(el,name){
  return el.dataset.equip?slotFits(el.dataset.equip,name)
    :el.classList.contains('doll-armor')?!!armorIdFromName(name):isShieldName(name);
}
function dollMarkFits(name){
  const doll=$('#doll'); if(!doll) return;
  doll.querySelectorAll('[data-equip],.doll-armor,.doll-shield').forEach(el=>el.classList.toggle('fit',!!name&&dollTargetFits(el,name)));
}
function renderBag(force){
  const grid=$('#bagGrid'); if(!grid) return;
  const items=(S.equipment||[]).map((e,i)=>({e,i,name:(e.name||'').trim()})).filter(x=>x.name);
  if(BAG_SEL!=null&&!items.some(x=>x.i===BAG_SEL)) bagSelect(null,true);
  const q=BAG_Q.trim().toLowerCase();
  const shown=q?items.filter(x=>srch(x.name).includes(q)):items;
  const rows=shown.map(({e,i,name})=>({i,name,ty:e.type,qty:String(e.qty||'').trim(),worn:itemIsWorn(name)}));
  const sig=JSON.stringify([rows,BAG_SEL,items.length,q]);
  if(!force&&sig===BAG_SIG) return; BAG_SIG=sig;
  $('#bagCount').textContent=items.length?String(items.length):'';
  grid.innerHTML=rows.length?rows.map(r=>`<button type="button" class="bag-tile${r.worn?' worn':''}${BAG_SEL===r.i?' sel':''}" data-bagi="${r.i}" title="${esc(r.name)}" style="--cat:${ITEM_TYPE_COLOR[r.ty]||ITEM_TYPE_COLOR.G}">
      <span class="bag-ico">${eqIcon(r.ty)}</span><span class="bag-name">${esc(r.name)}</span>${num(r.qty)>1?`<span class="bag-qty">×${esc(r.qty)}</span>`:''}${r.worn?'<span class="bag-worn" aria-label="Equipped">✓</span>':''}
    </button>`).join('')
    :`<p class="bag-empty">${items.length?'Nothing in your pack matches.':'Your pack is empty.'}</p>`;
}
// Tap-to-equip: pick a tile (the slots that suit it glow), then tap any slot.
function bagSelect(i,quiet){
  BAG_SEL=(i==null||BAG_SEL===i)?null:i;
  const it=BAG_SEL!=null?S.equipment[BAG_SEL]:null, name=it?(it.name||'').trim():'';
  $('#doll')?.classList.toggle('picking',!!name);
  $('#dollBag')?.classList.toggle('picking',!!name);
  dollMarkFits(name||null);
  if(!quiet) renderBag(true);
}
function eqDropApply(target,name){
  const before={...S.equip};
  if(target.dataset.equip){
    const slot=target.dataset.equip;
    S.equip[slot]=name;
    if(slot==='offhand'&&isShieldName(name)){ S.equip.shield=true; S.equip.shieldMagic=plusOf(name); }
  } else if(target.classList.contains('doll-armor')){
    const id=armorIdFromName(name);
    if(!id){ eqToast(`${name} is not on the armor table`); return false; }
    S.equip.armor=id; S.equip.armorMagic=plusOf(name);
  } else {
    if(!isShieldName(name)){ eqToast(`${name} is not a shield`); return false; }
    S.equip.shield=true; S.equip.shieldMagic=plusOf(name);
  }
  eqAfterChange(target);
  eqToast(`Equipped ${name}`,()=>{ S.equip=before; eqAfterChange(); });
  return true;
}
function dollSlotName(el){
  const eq=S.equip||{};
  if(el.dataset.equip) return String(eq[el.dataset.equip]||'').trim();
  if(el.classList.contains('doll-armor')) return eq.armor&&eq.armor!=='none'&&ARMORS[eq.armor]?ARMORS[eq.armor].n.split(' (')[0]:'';
  return eq.shield?'Shield':'';
}
function eqUnequip(el){
  const before={...S.equip}, name=dollSlotName(el);
  if(el.dataset.equip) S.equip[el.dataset.equip]='';
  else if(el.classList.contains('doll-armor')){ S.equip.armor='none'; S.equip.armorMagic=0; }
  else { S.equip.shield=false; S.equip.shieldMagic=0; }
  eqAfterChange();
  eqToast(`Unequipped ${name}`,()=>{ S.equip=before; eqAfterChange(); });
}
function eqMoveSlot(from,to){
  const a=from.dataset.equip, b=to.dataset.equip, va=S.equip[a]||'', vb=S.equip[b]||'';
  S.equip[b]=va; S.equip[a]=vb;
  eqAfterChange(to);
}
function eqAfterChange(flashEl){
  renderHudControls(); recalc(); save();
  if(flashEl){ flashEl.classList.remove('drop-flash'); void flashEl.offsetWidth; flashEl.classList.add('drop-flash'); }
}
function wireBag(){
  const doll=$('#doll'), bag=$('#dollBag'); if(!doll||!bag) return;
  $('#bagSearch').addEventListener('input',e=>{ BAG_Q=e.target.value; renderBag(); });
  $('#bagGrid').addEventListener('click',e=>{
    const t=e.target.closest('[data-bagi]');
    bagSelect(t?+t.dataset.bagi:null);
  });
  // with a tile picked, a tap on a slot equips it instead of opening that slot's picker
  doll.addEventListener('click',e=>{
    if(BAG_SEL==null) return;
    if(e.target.closest('.doll-plus')) return;
    const t=e.target.closest('[data-equip],.doll-armor,.doll-shield');
    e.preventDefault(); e.stopPropagation();
    const it=S.equipment[BAG_SEL], name=it?(it.name||'').trim():'';
    if(t&&name) eqDropApply(t,name);
    bagSelect(null);
  },true);
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&BAG_SEL!=null) bagSelect(null); });
  renderBag(true);
}
function wireEquipDrag(){
  const doll=$('#doll'), bag=$('#dollBag'); if(!doll||!bag) return;
  const itemSrc=(el,i)=>{ const it=S.equipment[i], name=(it&&it.name||'').trim();
    return name?{kind:'item',el,name,ico:eqIcon(it.type),cat:ITEM_TYPE_COLOR[it.type]||ITEM_TYPE_COLOR.G}:null; };
  const sourceAt=e=>{
    const card=e.target.closest('#equipList .eq-card[data-eqopen]');
    if(card) return EQ_SELECT_MODE||e.target.closest('[data-eqstep],button,input,label')?null:itemSrc(card,+card.dataset.eqopen);
    const tile=e.target.closest('#bagGrid .bag-tile'); if(tile) return itemSrc(tile,+tile.dataset.bagi);
    const slot=e.target.closest('#doll [data-equip].on,#doll .doll-armor.on,#doll .doll-shield.on');
    if(slot&&!e.target.closest('.doll-plus')){ const name=dollSlotName(slot);
      return name?{kind:'slot',el:slot,name,ico:slot.querySelector('.doll-sock svg')?.outerHTML||'',cat:'var(--gold)'}:null; }
    return null;
  };
  const targetAt=(st,x,y)=>{
    const el=document.elementFromPoint(x,y); if(!el) return null;
    if(st.kind==='item') return el.closest('#doll [data-equip],#doll .doll-armor,#doll .doll-shield');
    const back=el.closest('#dollBag,#equipList'); if(back) return back;
    if(st.el.dataset.equip){ const t=el.closest('#doll [data-equip]'); if(t&&t!==st.el) return t; }
    return null;
  };
  const begin=st=>{
    st.active=true;
    if(BAG_SEL!=null) bagSelect(null);
    const panel=$('#invEqPanel');
    if(panel&&panel.classList.contains('closed')){ S.invEqOpen=true; panel.classList.remove('closed'); }
    const g=document.createElement('div');
    g.className='eq-ghost'; g.style.setProperty('--cat',st.cat);
    g.innerHTML=`<span class="eqp-ico">${st.ico}</span><b>${esc(st.name)}</b>`;
    document.body.appendChild(g); st.ghost=g;
    st.el.classList.add('eq-dragsrc');
    doll.classList.add('dragging');
    if(st.kind==='item') dollMarkFits(st.name); else bag.classList.add('drop-ok');
    if(navigator.vibrate) try{ navigator.vibrate(12); }catch(e){}
    move(st.x,st.y);
  };
  const scroller=()=>{ // the nearest scrolling box around the doll, or the page
    for(let el=doll.parentElement;el&&el!==document.body;el=el.parentElement){
      const oy=getComputedStyle(el).overflowY;
      if((oy==='auto'||oy==='scroll')&&el.scrollHeight>el.clientHeight) return el;
    }
    return document.scrollingElement||document.documentElement;
  };
  const hover=()=>{
    const st=EQ_DRAG.st; if(!st) return;
    const t=targetAt(st,st.x,st.y);
    if(t!==st.over){ st.over&&st.over.classList.remove('drop-hover'); t&&t.classList.add('drop-hover'); st.over=t; }
  };
  const autoScroll=()=>{
    const st=EQ_DRAG.st; if(!st||!st.active) return;
    const edge=70, h=window.innerHeight;
    const dy=st.y<edge?-(edge-st.y)/4:st.y>h-edge?(st.y-(h-edge))/4:0;
    if(dy){ st.sc.scrollTop+=dy; hover(); }
    st.raf=requestAnimationFrame(autoScroll);
  };
  const move=(x,y)=>{
    const st=EQ_DRAG.st; if(!st) return;
    st.x=x; st.y=y;
    st.ghost.style.transform=`translate(${x+14}px,${y-18}px)`;
    hover();
    if(!st.raf){ st.sc=scroller(); st.raf=requestAnimationFrame(autoScroll); }
  };
  const end=drop=>{
    const st=EQ_DRAG.st; if(!st) return;
    clearTimeout(st.hold); cancelAnimationFrame(st.raf);
    EQ_DRAG.st=null;
    if(!st.active) return;
    const t=drop?targetAt(st,st.x,st.y):null;
    st.ghost.remove(); st.el.classList.remove('eq-dragsrc');
    doll.classList.remove('dragging'); bag.classList.remove('drop-ok');
    dollMarkFits(null);
    document.querySelectorAll('.drop-hover').forEach(el=>el.classList.remove('drop-hover'));
    if(t){
      if(st.kind==='item') eqDropApply(t,st.name);
      else if(t.id==='dollBag'||t.id==='equipList') eqUnequip(st.el);
      else eqMoveSlot(st.el,t);
    }
    // the click that follows a drag must not open the drawer / picker or pick the tile
    const swallow=e=>{ e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click',swallow,{capture:true,once:true});
    setTimeout(()=>window.removeEventListener('click',swallow,{capture:true}),50);
  };
  window.addEventListener('pointerdown',e=>{
    if(e.button>0||EQ_DRAG.st) return;
    const src=sourceAt(e); if(!src) return;
    const st={...src,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,touch:e.pointerType!=='mouse',active:false};
    EQ_DRAG.st=st;
    if(st.touch) st.hold=setTimeout(()=>{ if(EQ_DRAG.st===st) begin(st); },320);
  });
  window.addEventListener('pointermove',e=>{
    const st=EQ_DRAG.st; if(!st) return;
    if(st.active){ e.preventDefault(); move(e.clientX,e.clientY); return; }
    if(Math.hypot(e.clientX-st.x0,e.clientY-st.y0)<=(st.touch?10:6)) return;
    if(st.touch){ clearTimeout(st.hold); EQ_DRAG.st=null; return; } // a swipe: let it scroll
    st.x=e.clientX; st.y=e.clientY; begin(st);
  },{passive:false});
  // once a touch drag is live, stop the page from scrolling under the finger
  window.addEventListener('touchmove',e=>{ if(EQ_DRAG.st&&EQ_DRAG.st.active) e.preventDefault(); },{passive:false});
  window.addEventListener('pointerup',()=>end(true));
  window.addEventListener('pointercancel',()=>end(false));
  // a long press would otherwise open the browser's own menu on the item
  window.addEventListener('contextmenu',e=>{ if(EQ_DRAG.st) e.preventDefault(); });
}
// ---------- Character HUD: armor & AC engine ----------
function renderHudControls(){
  const eq=S.equip;
  $('#armorMagic').value=num(eq.armorMagic);
  $('#shieldChk').checked=!!eq.shield;
  $('#shieldMagic').value=num(eq.shieldMagic);
  $('#acAutoChk').checked=!!eq.acAuto;
}
function wireHud(){
  renderHudControls();
  wireEquipPicker(); wireArmorPicker(); wireBag(); wireEquipDrag();
  $('#armorMagic').addEventListener('input',e=>{S.equip.armorMagic=num(e.target.value);recalc();save();});
  $('#shieldChk').addEventListener('change',e=>{S.equip.shield=e.target.checked;recalc();save();});
  $('#shieldMagic').addEventListener('input',e=>{S.equip.shieldMagic=num(e.target.value);recalc();save();});
  $('#acAutoChk').addEventListener('change',e=>{S.equip.acAuto=e.target.checked;recalc();save();});
}
// ---------- Themed dialogs & option sheets ----------
// Native confirm()/alert() and the OS <select> dropdown look nothing like the binder and give
// tiny tap targets on a tablet. Both get an in-theme replacement:
//  · uiAlert / uiConfirm — promise-based modals in the binder's own chrome; callers .then().
//  · every <select> opens as a big-rowed option sheet. The real <select> stays in the DOM and
//    receives value + input/change events, so all existing listeners work unchanged. Only
//    taps are intercepted — opening with the keyboard keeps the native, accessible control.
function uiDialog(o){
  return new Promise(res=>{
    const wrap=document.createElement('div');
    wrap.className='ui-dlg-bg open';
    wrap.innerHTML=`<div class="ui-dlg" role="dialog" aria-modal="true">
      <h3>${esc(o.title||'Are you sure?')}</h3>
      <p>${esc(o.msg||'')}</p>
      <div class="ui-dlg-btns">
        ${o.cancel?`<button class="ui-dlg-cancel">${esc(o.cancel)}</button>`:''}
        <button class="ui-dlg-ok ${o.danger?'danger':''}">${esc(o.ok||'OK')}</button>
      </div></div>`;
    const onKey=e=>{ if(e.key==='Escape') done(false); };
    const done=v=>{ wrap.remove(); document.removeEventListener('keydown',onKey); res(v); };
    wrap.addEventListener('click',e=>{
      if(e.target===wrap) return done(false);
      if(e.target.closest('.ui-dlg-ok')) return done(true);
      if(e.target.closest('.ui-dlg-cancel')) return done(false);
    });
    document.addEventListener('keydown',onKey);
    document.body.appendChild(wrap);
    wrap.querySelector('.ui-dlg-ok').focus();
  });
}
const uiAlert=(msg,title='Heads up')=>uiDialog({title,msg,ok:'OK'});
const uiConfirm=(msg,o={})=>uiDialog(Object.assign({msg,title:'Are you sure?',ok:'Yes',cancel:'Cancel'},o));
// The sheet's heading: the select's own title, or the field label it sits inside.
function selectSheetLabel(sel){
  if(sel.title) return sel.title;
  const fld=sel.closest('label.fld'), sp=fld&&fld.querySelector('span');
  return (sp&&sp.textContent.trim())||'Choose an option';
}
let SEL_OPEN=false;
function openSelectSheet(sel){
  SEL_OPEN=true;
  const wrap=document.createElement('div');
  wrap.className='ui-dlg-bg sel-sheet-bg open';
  const rows=[];
  const opt=o=>rows.push(`<button class="sel-opt ${o.value===sel.value?'on':''}" ${o.disabled?'disabled':''} data-selval="${esc(o.value)}"><span>${esc(o.textContent.trim()||'—')}</span>${o.value===sel.value?'<i>✦</i>':''}</button>`);
  [...sel.children].forEach(ch=>{
    if(ch.tagName==='OPTGROUP'){ rows.push(`<div class="sel-group">${esc(ch.label)}</div>`); [...ch.children].forEach(opt); }
    else if(ch.tagName==='OPTION') opt(ch);
  });
  wrap.innerHTML=`<div class="sel-sheet" role="listbox" aria-label="${esc(selectSheetLabel(sel))}">
    <h3>${esc(selectSheetLabel(sel))}</h3>
    <div class="sel-opts">${rows.join('')}</div></div>`;
  const onKey=e=>{ if(e.key==='Escape') done(); };
  const done=()=>{ wrap.remove(); document.removeEventListener('keydown',onKey); SEL_OPEN=false; };
  wrap.addEventListener('click',e=>{
    if(e.target===wrap) return done();
    const b=e.target.closest('[data-selval]');
    if(b){
      sel.value=b.dataset.selval;
      // Both events, bubbling — data-bind fields listen to 'input', everything else to 'change'.
      sel.dispatchEvent(new Event('input',{bubbles:true}));
      sel.dispatchEvent(new Event('change',{bubbles:true}));
      done();
    }
  });
  document.addEventListener('keydown',onKey);
  document.body.appendChild(wrap);
  const on=wrap.querySelector('.sel-opt.on'); if(on) on.scrollIntoView({block:'center'});
}
// ---------- Turn Wizard: "The Reckoning Table" — guided physical-dice resolution for a whole
// planned turn. Walks the current Turn Plan's attack steps in order, asking what the player
// rolled on the d20 (never rolls anything itself — same physical-dice-in, math-out philosophy as
// the rest of the app) and on the damage dice, doubling every die (weapon + active buffs) on a
// crit. Entirely self-contained: reads S.attacks/S.turnPlans but never writes back to them —
// closing the wizard discards its state, so it can never disagree with what the Attacks panel
// already shows. No target-AC field: a player rarely knows a monster's AC, so the wizard only
// ever calls a nat 1 / nat-in-crit-range automatically — anything else is just "here's your
// total," and the DM's own "hit" or "blocked" call is recorded via the skip toggle.
let TURN_WIZ=null;
// "1d8" -> {count:1,size:8}. Notation the app can't parse (custom text) returns null — those
// fall back to a single "type the total" box since there's no way to know how many dice to split.
function parseDice(dieStr){
  const m=/^(\d+)d(\d+)$/i.exec(String(dieStr||'').trim());
  return m?{count:+m[1],size:+m[2]}:null;
}
// Pads/trims a per-die roll array to exactly `count` entries, keeping whatever was already typed.
function ensureDiceArray(res,key,count){
  let arr=res.dmgRolls[key];
  if(!Array.isArray(arr)) arr=[];
  else arr=arr.slice(0,count);
  while(arr.length<count) arr.push('');
  res.dmgRolls[key]=arr;
  return arr;
}
function sumDice(arr){ return Array.isArray(arr)?arr.reduce((n,v)=>n+num(v),0):0; }
function openTurnWizard(only){
  // Three ways in: one attack's own 🎲 button (only=[index]), the plan's attack steps, or — when the
  // plan holds no attack — every named weapon on the sheet, each of which can be skipped.
  const cur=ckPlan();
  let steps;
  if(Array.isArray(only)) steps=only.filter(i=>S.attacks[i]).map(i=>({stepIdx:-1,atkIdx:i,name:S.attacks[i].name}));
  else{
    steps=cur.steps.map((p,i)=>({p,i})).filter(({p})=>p.key.startsWith('atk:'))
      .map(({p,i})=>({stepIdx:i,atkIdx:+p.key.split(':')[1],name:p.name}));
    if(!steps.length) steps=S.attacks.map((a,i)=>({a,i})).filter(({a})=>(a.name||'').trim())
      .map(({a,i})=>({stepIdx:-1,atkIdx:i,name:a.name}));
  }
  if(!steps.length) return;
  const wrap=document.createElement('div');
  wrap.className='ui-dlg-bg turn-wiz-bg open';
  TURN_WIZ={
    wrap, steps, cur:0,
    results:steps.map(()=>({nat:'',critRange:20,skipped:false,dmgRolls:{},_dmgShown:false,_dmgCrit:false}))
  };
  const onKey=e=>{ if(e.key==='Escape') closeTurnWizard(); };
  TURN_WIZ.onKey=onKey;
  wrap.addEventListener('click',turnWizOnClick);
  wrap.addEventListener('input',turnWizOnInput);
  wrap.addEventListener('change',turnWizOnChange);
  document.addEventListener('keydown',onKey);
  wrap.innerHTML=`<div class="ui-dlg turn-wiz" role="dialog" aria-modal="true">
    <span class="tw-corner tl">◆</span><span class="tw-corner tr">◆</span>
    <span class="tw-corner bl">◆</span><span class="tw-corner br">◆</span>
    <button type="button" class="tw-close" data-twclose title="Close">✕</button>
    <h2 class="tw-title">🕯 Roll This Turn</h2>
    <div class="tw-medallions" id="twMedallions"></div>
    <div class="tw-cardwrap"><div class="tw-card" id="twCard"></div></div>
  </div>`;
  document.body.appendChild(wrap);
  paintTurnWizard(false);
}
function closeTurnWizard(){
  if(!TURN_WIZ) return;
  document.removeEventListener('keydown',TURN_WIZ.onKey);
  TURN_WIZ.wrap.remove();
  TURN_WIZ=null;
}
// Everything the current step needs to know, derived fresh from S.attacks each time — never
// cached across renders, so an edited buff or magic bonus mid-wizard is picked up immediately.
function turnWizResolve(idx){
  const st=TURN_WIZ.steps[idx], res=TURN_WIZ.results[idx];
  const a=S.attacks[st.atkIdx];
  if(!a) return {missing:true};
  const c=atkSummary(a);
  const nat=(res.nat===''||res.nat==null)?null:Number(res.nat);
  const isNum=nat!=null&&!isNaN(nat);
  const critRange=num(res.critRange)||20;
  let hit=null,crit=false,total=null,label='',cls='tw-neutral';
  if(isNum){
    total=nat+c.toHit;
    if(nat<=1){ hit=false; label='Fate turns aside — a critical miss.'; cls='tw-miss'; }
    else if(nat>=critRange){ hit=true; crit=true; label='A masterstroke — critical hit!'; cls='tw-crit'; }
    else{ label=`The die shows ${total}, all told.`; cls='tw-neutral'; }
  }
  return {a,c,nat,isNum,critRange,hit,crit,total,label,cls};
}
function turnWizDamage(idx){
  const r=turnWizResolve(idx); if(r.missing||!r.isNum||r.hit===false) return null;
  const res=TURN_WIZ.results[idx];
  const buffs=(r.a.buffs||[]).filter(b=>b.on&&(b.dice||'').trim());
  let sum=sumDice(res.dmgRolls.base);
  buffs.forEach((b,j)=>{ sum+=sumDice(res.dmgRolls['b'+j]); });
  return sum+r.c.dmgMod;
}
// One dice source (the weapon's own die, or one buff's die) as a row of small per-die boxes —
// "2d8" on a crit means two physical d8s, so it's two boxes to add, not mental math the player
// has to do before typing one number. Notation the app can't parse (free-text custom dice) falls
// back to a single wide "total" box, since there's no die count to split it into.
function diceRowHTML(res,key,label,dieStr,crit){
  const p=parseDice(dieStr);
  if(!p){
    const arr=ensureDiceArray(res,key,1);
    return `<div class="tw-dmg-row">
      <span class="tw-dmg-label">${label}<i>${esc(dieStr)}${crit?' ×2':''}</i></span>
      <div class="tw-dice-inputs"><input type="number" class="tw-die-in tw-die-wide" data-twdmg="${key}.0" value="${esc(arr[0]||'')}" placeholder="total"></div>
    </div>`;
  }
  const count=crit?p.count*2:p.count;
  const arr=ensureDiceArray(res,key,count);
  const inputs=Array.from({length:count},(_,k)=>
    `<input type="number" class="tw-die-in" data-twdmg="${key}.${k}" value="${esc(arr[k]||'')}" placeholder="d${p.size}">`).join('');
  return `<div class="tw-dmg-row">
    <span class="tw-dmg-label">${label}<i>${count}d${p.size}${crit?' crit':''}</i></span>
    <div class="tw-dice-inputs">${inputs}</div>
  </div>`;
}
function twDmgBoxHTML(idx,r){
  const res=TURN_WIZ.results[idx], a=r.a, c=r.c;
  const buffs=(a.buffs||[]).filter(b=>b.on&&(b.dice||'').trim());
  const d=turnWizDamage(idx);
  return `<div class="tw-dmgbox">
    ${diceRowHTML(res,'base',c.dmgType?esc(c.dmgType):'Weapon',c.die,r.crit)}
    ${buffs.map((b,j)=>diceRowHTML(res,'b'+j,`+ ${esc(b.name||'buff')}${b.type?' '+esc(b.type):''}`,b.dice,r.crit)).join('')}
    <div class="tw-dmg-total">Damage: <b id="twDmgTotal">${d!=null?d:'—'}</b></div>
  </div>`;
}
// Every attack's current status, purely derived (never stored) — cheap enough to recompute for
// the whole plan on every keystroke, and what drives both the medallion chain and the closing
// report, so the player never has to wait for the final screen to see where the turn stands.
function turnWizStepStatus(i){
  const res=TURN_WIZ.results[i];
  if(res.skipped) return {icon:'—',cls:'tw-skip',dmg:null};
  const r=turnWizResolve(i);
  if(r.missing||!r.isNum) return {icon:'·',cls:'',dmg:null};
  if(r.hit===false) return {icon:'✕',cls:'tw-miss',dmg:null};
  return {icon:r.crit?'✸':'✓',cls:r.crit?'tw-crit':'tw-hit',dmg:turnWizDamage(i)};
}
function turnWizRunningTotal(){
  return TURN_WIZ.steps.reduce((n,_,i)=>n+(turnWizStepStatus(i).dmg||0),0);
}
// The medallion chain above the card — progress marker and live per-attack summary in one,
// so the player never needs the final report just to see how the turn is going so far.
function twMedallionsHTML(){
  const N=TURN_WIZ.steps.length, bits=[];
  TURN_WIZ.steps.forEach((st,i)=>{
    if(i>0) bits.push('<span class="tw-medal-link"></span>');
    const s=turnWizStepStatus(i), isCur=i===TURN_WIZ.cur&&TURN_WIZ.cur<N;
    bits.push(`<span class="tw-medal ${s.cls} ${isCur?'cur':''}" id="twMedal${i}" title="${esc(st.name)}">${s.dmg!=null?s.dmg:s.icon}</span>`);
  });
  return bits.join('');
}
function twRepaintMedallions(){
  const box=TURN_WIZ.wrap.querySelector('#twMedallions');
  if(box) box.innerHTML=twMedallionsHTML();
}
function twUpdateDmgTotal(idx){
  const el=TURN_WIZ.wrap.querySelector('#twDmgTotal');
  if(el){ const d=turnWizDamage(idx); el.textContent=d!=null?d:'—'; }
  twRepaintMedallions();
}
// Scatters a handful of embers out from a crit's rune stone — plays once, right when a roll
// first turns out to be a crit (not on every repaint, so it doesn't replay while the player
// keeps typing digits or flips back and forth on the crit-range select).
function twEmberBurst(container){
  if(!container) return;
  const wrap=document.createElement('div');
  wrap.className='tw-embers';
  for(let k=0;k<10;k++){
    const b=document.createElement('span');
    b.className='tw-ember-bit';
    const angle=Math.random()*Math.PI*2, dist=36+Math.random()*40;
    b.style.setProperty('--ex',Math.cos(angle)*dist+'px');
    b.style.setProperty('--ey',Math.sin(angle)*dist+'px');
    b.style.animationDelay=(Math.random()*0.12)+'s';
    wrap.appendChild(b);
  }
  container.appendChild(wrap);
  setTimeout(()=>wrap.remove(),1100);
}
// Cheap path for every keystroke in the nat-roll / crit-range fields: repaint only the rune
// glow + verdict text, and only rebuild the damage box (destroying whatever was typed into it)
// when the hit/crit state actually flips — a same-state total change never touches the damage
// inputs, so the player never loses a damage roll they already typed.
function twComputeAndPaint(){
  if(!TURN_WIZ||TURN_WIZ.cur>=TURN_WIZ.steps.length) return;
  const idx=TURN_WIZ.cur, res=TURN_WIZ.results[idx];
  const r=turnWizResolve(idx);
  const runeBox=TURN_WIZ.wrap.querySelector('#twRune');
  if(runeBox) runeBox.className='tw-rune '+(r.isNum?'filled ':'')+(r.crit?'tw-crit ':'')+(r.hit===false?'tw-miss':'');
  const vEl=TURN_WIZ.wrap.querySelector('#twVerdict');
  if(vEl){ vEl.className='tw-verdict '+(r.isNum?'show '+r.cls:''); vEl.textContent=r.isNum?r.label:''; }
  const showDmg=r.isNum&&r.hit!==false;
  if(showDmg!==res._dmgShown||(showDmg&&r.crit!==res._dmgCrit)){
    const slot=TURN_WIZ.wrap.querySelector('#twDmgSlot');
    if(slot) slot.innerHTML=showDmg?twDmgBoxHTML(idx,r):'';
    res._dmgShown=showDmg; res._dmgCrit=r.crit;
  }else if(showDmg){
    twUpdateDmgTotal(idx);
  }
  twRepaintMedallions();
}
function twStepHTML(idx){
  const st=TURN_WIZ.steps[idx], res=TURN_WIZ.results[idx], N=TURN_WIZ.steps.length;
  if(res.skipped){
    return `
      <div class="tw-eyebrow">Attack ${idx+1} of ${N} · opponent blocked</div>
      <h2 class="tw-name" style="opacity:.55">${esc(st.name)}</h2>
      <p class="tw-skip-note">The opponent blocked this attack — no roll needed.</p>
      <button type="button" class="tw-skipbtn" data-twskip>↺ Undo — it wasn't blocked</button>
      <div class="tw-nav">
        <button type="button" class="tw-back" data-twback ${idx===0?'disabled':''}>← Back</button>
        <button type="button" class="tw-next" data-twnext>${idx===N-1?'See the Reckoning →':'Next Strike →'}</button>
      </div>`;
  }
  const r=turnWizResolve(idx);
  if(r.missing){
    return `<p class="prep-note">This attack was removed from your character sheet.</p>
      <button type="button" class="tw-skipbtn" data-twskip>Skip</button>`;
  }
  const {c}=r;
  const showDmg=r.isNum&&r.hit!==false;
  res._dmgShown=showDmg; res._dmgCrit=r.crit;
  return `
    <div class="tw-eyebrow">Attack ${idx+1} of ${N}</div>
    <h2 class="tw-name">${esc(st.name)}</h2>
    <div class="tw-flourish"><span></span></div>
    <p class="tw-ref">Strikes true on <b>${esc(c.bonus)}</b> · deals <b>${esc(c.dmg)}</b></p>
    <div class="tw-critrow"><span>Crits on natural</span>
      <select data-twcrit>
        <option value="20" ${res.critRange==20?'selected':''}>20</option>
        <option value="19" ${res.critRange==19?'selected':''}>19-20</option>
        <option value="18" ${res.critRange==18?'selected':''}>18-20</option>
      </select>
    </div>
    <div class="tw-rune-label">Cast the die, then speak its number</div>
    <div class="tw-rune-stage"><div class="tw-rune ${r.isNum?'filled':''} ${r.crit?'tw-crit':''} ${r.hit===false?'tw-miss':''}" id="twRune">
      <input type="number" min="1" max="20" class="tw-nat-in" data-twnat value="${esc(res.nat)}" placeholder="1–20" autocomplete="off">
    </div></div>
    <div class="tw-verdict-wrap"><div class="tw-verdict ${r.isNum?'show '+r.cls:''}" id="twVerdict">${r.isNum?r.label:''}</div></div>
    <div id="twDmgSlot">${showDmg?twDmgBoxHTML(idx,r):''}</div>
    <button type="button" class="tw-skipbtn" data-twskip>Opponent blocked this attack</button>
    <div class="tw-nav">
      <button type="button" class="tw-back" data-twback ${idx===0?'disabled':''}>← Back</button>
      <button type="button" class="tw-next" data-twnext>${idx===N-1?'See the Reckoning →':'Next Strike →'}</button>
    </div>`;
}
function twReportHTML(){
  const rows=TURN_WIZ.steps.map((st,i)=>{
    const s=turnWizStepStatus(i);
    const label=s.cls==='tw-skip'?'Opponent blocked':s.cls==='tw-crit'?'Critical hit':s.cls==='tw-hit'?'Struck true':s.cls==='tw-miss'?'Missed':'Not cast';
    return `<div class="tw-srow"><span class="tw-sname">${esc(st.name)}</span><span class="tw-sverdict ${s.cls}">${label}</span><span class="tw-sdmg">${s.dmg!=null?s.dmg:'—'}</span></div>`;
  }).join('');
  const hits=TURN_WIZ.steps.filter((_,i)=>['tw-hit','tw-crit'].includes(turnWizStepStatus(i).cls)).length;
  const crits=TURN_WIZ.steps.filter((_,i)=>turnWizStepStatus(i).cls==='tw-crit').length;
  const misses=TURN_WIZ.steps.filter((_,i)=>turnWizStepStatus(i).cls==='tw-miss').length;
  return `
    <div class="tw-eyebrow">The turn is spent</div>
    <h2 class="tw-name">The Reckoning</h2>
    <div class="tw-flourish"><span></span></div>
    <div class="tw-summary">${rows}</div>
    <div class="tw-seal-wrap">
      <div class="tw-seal stamp" id="twSeal"><b id="twSealTotal">0</b><i>Damage</i></div>
      <p class="tw-seal-caption">${hits} strike${hits===1?'':'s'} landed${crits?`, ${crits} of them critical`:''}${misses?`, ${misses} missed`:''}.</p>
    </div>
    <div class="tw-nav">
      <button type="button" class="tw-back" data-twback>← Revisit</button>
      <button type="button" class="tw-next" data-twclose>Close</button>
    </div>`;
}
// Repaints the card (step or closing report) in place; withEnter plays the "dealt in" animation
// — used after navigation, never after a plain keystroke (see twComputeAndPaint for that path).
function paintTurnWizard(withEnter){
  if(!TURN_WIZ) return;
  const N=TURN_WIZ.steps.length, isSummary=TURN_WIZ.cur>=N;
  const cardEl=TURN_WIZ.wrap.querySelector('#twCard');
  cardEl.className='tw-card'+(withEnter?' enter':'');
  cardEl.innerHTML=isSummary?twReportHTML():twStepHTML(TURN_WIZ.cur);
  twRepaintMedallions();
  if(isSummary){
    const total=turnWizRunningTotal();
    requestAnimationFrame(()=>{
      const t=TURN_WIZ.wrap.querySelector('#twSealTotal'); if(!t) return;
      let shown=0; const step=Math.max(1,Math.round(total/16));
      const tick=()=>{ shown=Math.min(total,shown+step); t.textContent=shown; if(shown<total) requestAnimationFrame(tick); };
      setTimeout(()=>requestAnimationFrame(tick),300);
    });
  }else{
    const natEl=TURN_WIZ.wrap.querySelector('[data-twnat]'); if(natEl) natEl.focus();
    const r=turnWizResolve(TURN_WIZ.cur);
    if(r.crit) twEmberBurst(TURN_WIZ.wrap.querySelector('#twRune'));
  }
}
function twGoTo(next){
  const cardEl=TURN_WIZ.wrap.querySelector('#twCard');
  cardEl.classList.add('leave');
  setTimeout(()=>{ TURN_WIZ.cur=next; paintTurnWizard(true); },280);
}
function turnWizOnClick(e){
  if(!TURN_WIZ) return;
  if(e.target===TURN_WIZ.wrap) return closeTurnWizard();
  if(e.target.closest('[data-twclose]')) return closeTurnWizard();
  if(e.target.closest('[data-twback]')){ if(TURN_WIZ.cur>0) twGoTo(TURN_WIZ.cur-1); return; }
  if(e.target.closest('[data-twnext]')){ if(TURN_WIZ.cur<TURN_WIZ.steps.length) twGoTo(TURN_WIZ.cur+1); return; }
  if(e.target.closest('[data-twskip]')){ TURN_WIZ.results[TURN_WIZ.cur].skipped=!TURN_WIZ.results[TURN_WIZ.cur].skipped; paintTurnWizard(false); return; }
}
function turnWizOnInput(e){
  if(!TURN_WIZ) return;
  const t=e.target;
  if(t.dataset.twnat!=null){
    const wasCrit=turnWizResolve(TURN_WIZ.cur).crit;
    TURN_WIZ.results[TURN_WIZ.cur].nat=t.value;
    twComputeAndPaint();
    const r=turnWizResolve(TURN_WIZ.cur);
    if(r.isNum){
      const runeBox=TURN_WIZ.wrap.querySelector('#twRune');
      if(runeBox){
        runeBox.classList.remove('settle'); void runeBox.offsetWidth; runeBox.classList.add('settle');
        if(r.crit&&!wasCrit){
          twEmberBurst(runeBox);
          const cardEl=TURN_WIZ.wrap.querySelector('#twCard');
          cardEl.classList.add('shake'); setTimeout(()=>cardEl.classList.remove('shake'),400);
        }
      }
    }
    return;
  }
  if(t.dataset.twdmg!=null){
    const dot=t.dataset.twdmg.lastIndexOf('.');
    const key=t.dataset.twdmg.slice(0,dot), ix=+t.dataset.twdmg.slice(dot+1);
    const res=TURN_WIZ.results[TURN_WIZ.cur];
    const arr=Array.isArray(res.dmgRolls[key])?res.dmgRolls[key]:(res.dmgRolls[key]=[]);
    arr[ix]=t.value;
    twUpdateDmgTotal(TURN_WIZ.cur);
    return;
  }
}
function turnWizOnChange(e){
  if(!TURN_WIZ) return;
  const t=e.target;
  if(t.dataset.twcrit!=null){ TURN_WIZ.results[TURN_WIZ.cur].critRange=+t.value; twComputeAndPaint(); return; }
}
function wireSelectSheets(){
  // Preventing the compat 'mousedown' is the one reliable way to stop the OS dropdown for both
  // mouse and touch; 'touchend' is also intercepted for browsers that open the picker earlier.
  const handler=e=>{
    const sel=e.target.closest&&e.target.closest('select');
    if(!sel||sel.disabled) return;
    e.preventDefault();
    if(!SEL_OPEN) openSelectSheet(sel);
  };
  document.addEventListener('mousedown',handler);
  document.addEventListener('touchend',handler,{passive:false});
}
// ---------- Themed suggestion dropdowns (subclass & feats) ----------
// The last two native pickers: Subclass and the ASI feat inputs used <datalist>, the browser's
// own unthemed autocomplete popup. Replaced with the same .lib-results dropdown every other
// search in the app already uses — but rendered as a single popover appended to <body> with
// position:fixed, computed from the input's own screen position, rather than the normal
// "absolute sibling" pattern the other search boxes use. Reason: the Subclass field lives
// inside .build-panel, which has overflow:hidden for its class-color glow effect — an absolute
// dropdown anchored inside that panel gets clipped against its edge, which is what looked like
// the dropdown "overlapping" the field. Escaping to <body> sidesteps any clipped ancestor,
// current or future, instead of special-casing this one panel.
// Feat suggestions merge FEATURE_LIB's detailed "Feats" group (name + mechanical blurb, so you
// can tell Alert from Mobile without alt-tabbing to look it up) with the fuller plain-name feat
// list, so every official feat is offered even though only some have a description pre-attached.
const FEAT_SUGGESTIONS=(()=>{
  const detailed=FEATURE_LIB.filter(e=>e.g==='Feats').map(e=>({n:e.n,d:e.d||''}));
  const known=new Set(detailed.map(e=>e.n.toLowerCase()));
  const extra=FEATS.filter(n=>!known.has(n.toLowerCase())).map(n=>({n,d:''}));
  return [...detailed,...extra].sort((a,b)=>a.n.localeCompare(b.n));
})();
// Both Subclass fields — the Build tab's and the Overview header's — go through the same picker.
// They used to behave differently (Build opened this modal, Overview was a bare text box), which
// meant the same field offered its own class's subclasses in one place and nothing in the other.
const isSubclassInput=el=>!!el&&(el.id==='subclassIn'||el.id==='subclassOv');
function suggestSourceFor(el){
  if(!el||el.tagName!=='INPUT') return null;
  if(isSubclassInput(el)) return subclassNamesForClass(S.classId);
  if(el.dataset&&el.dataset.asifeat!=null) return FEAT_SUGGESTIONS;
  return null;
}
// A themed, always-centered modal — the same .sel-sheet shell the "— choose —" selects above
// use, plus its own live search box since these two fields (Subclass, Feat name) take free text
// too, not just a pick from the list. Replaces an earlier version that anchored a small popover
// right below the field: fine when the field is near the top of the screen, but the ASI/Feat
// table sits well down a tall page, so that popover routinely had nowhere to open into and ran
// off the bottom of the screen — a modal is centered and fully visible no matter where the field
// that opened it happens to be scrolled to.
let SUG_MODAL=null;
function closeSuggest(){
  if(!SUG_MODAL) return;
  SUG_MODAL.remove(); SUG_MODAL=null;
  document.removeEventListener('keydown',suggestKeydown);
}
function suggestKeydown(e){ if(e.key==='Escape') closeSuggest(); }
function openSuggestModal(inp){
  const src=suggestSourceFor(inp); if(!src) return;
  const all=src.map(x=>typeof x==='string'?{n:x,d:''}:x);
  const label=isSubclassInput(inp)?'Choose a Subclass':'Choose a Feat';
  const wrap=document.createElement('div');
  wrap.className='ui-dlg-bg sel-sheet-bg open';
  wrap.innerHTML=`<div class="sel-sheet sug-sheet" role="dialog" aria-label="${esc(label)}">
    <h3>${esc(label)}</h3>
    <input type="text" class="sug-sheet-search" placeholder="Search — or type your own" autocomplete="off">
    <div class="sel-opts sug-sheet-opts"></div>
  </div>`;
  document.body.appendChild(wrap);
  SUG_MODAL=wrap;
  const search=wrap.querySelector('.sug-sheet-search'), list=wrap.querySelector('.sug-sheet-opts');
  search.value=inp.value;
  const paint=()=>{
    const q=search.value.trim(), ql=q.toLowerCase();
    const items=all.filter(x=>!ql||srch(x.n).includes(ql));
    const exact=all.some(x=>x.n.toLowerCase()===ql||(I18N.lang==='he'&&I18N.t(x.n).toLowerCase()===ql));
    const customRow=q&&!exact
      ?`<button type="button" class="sel-opt sel-opt-custom" data-sugpick="${esc(q)}"><span>Use "${esc(q)}"</span><small>Not in the list — free text works too</small></button>`:'';
    // Clearing the field was previously only reachable by pressing Enter on an empty search box —
    // undiscoverable, and the field is readonly so there was no other way out of a wrong pick.
    const clearRow=inp.value.trim()
      ?`<button type="button" class="sel-opt sel-opt-clear" data-sugclear="1"><span>None</span><small>Clear this field${isSubclassInput(inp)?' — its granted features go with it':''}</small></button>`:'';
    list.innerHTML=clearRow+customRow+(items.length
      ?items.slice(0,80).map(x=>`<button type="button" class="sel-opt" data-sugpick="${esc(x.n)}"><span>${esc(x.n)}</span>${x.d?`<small>${esc(x.d)}</small>`:''}</button>`).join('')
      :(q?'':'<div class="empty">Start typing to search…</div>'));
  };
  const commit=val=>{
    inp.value=val;
    // Both events, bubbling — data-bind fields listen to 'input', the ASI feat field's own sync
    // listens to 'change' (see renderAsi) to link/create the Features entry right away.
    inp.dispatchEvent(new Event('input',{bubbles:true}));
    inp.dispatchEvent(new Event('change',{bubbles:true}));
    closeSuggest();
  };
  search.addEventListener('input',paint);
  search.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); commit(search.value); } });
  wrap.addEventListener('click',e=>{
    if(e.target===wrap) return closeSuggest(); // backdrop tap cancels, leaves the field as it was
    if(e.target.closest('[data-sugclear]')) return commit('');
    const b=e.target.closest('[data-sugpick]');
    if(b) commit(b.dataset.sugpick);
  });
  document.addEventListener('keydown',suggestKeydown);
  paint();
  search.focus();
}
function wireSuggest(){
  // Same interception pattern as wireSelectSheets: stop the field from taking focus/typing
  // directly (which would just be typing into thin air on mobile — no popover chasing the
  // caret) and open the modal instead. Both fields are marked readonly in the HTML so a
  // keyboard Tab still lands on them without letting a stray keystroke type straight into a
  // field that isn't showing any suggestions — Enter/Space below opens the modal instead.
  const handler=e=>{
    const inp=e.target.closest&&e.target.closest('input');
    if(!inp||!suggestSourceFor(inp)) return;
    e.preventDefault();
    if(!SUG_MODAL) openSuggestModal(inp);
  };
  document.addEventListener('mousedown',handler);
  document.addEventListener('touchend',handler,{passive:false});
  document.addEventListener('keydown',e=>{
    if(SUG_MODAL) return; // the open modal's own keydown handler owns Enter/Escape while it's up
    const inp=e.target;
    if((e.key==='Enter'||e.key===' ')&&inp&&inp.tagName==='INPUT'&&suggestSourceFor(inp)){
      e.preventDefault(); openSuggestModal(inp);
    }
  });
}

// ---------- Character select screen ----------
// A full-screen "party roster" rather than a dropdown: each character is a class-flavored card
// (same elemental icon + color language as the Build panel), tap to play. Duplicate / export /
// delete live on each card; New and Import are cards of the same size so the empty roster
// still looks like a roster, not a form. Shown at boot only when there's actually a choice to
// make (2+ characters) — a single-character player goes straight to their sheet.
function charSummary(id){
  try{
    const d=JSON.parse(localStorage.getItem(charKey(id))||'{}');
    const cls=CLASSES[d.classId];
    return {
      name:(d.name||'').trim()||'Unnamed hero',
      cls:cls?cls.name:(d.classLevel||'').trim(),
      lvl:cls?num(d.level)||1:'',
      race:(d.race||'').trim(),
      hp:num(d.hpCurrent), hpMax:num(d.hpMax),
      icon:giHTML(CLASS_ICON[d.classId]||CLASS_ICON.fighter),
      color:CLASS_COLOR[d.classId]||'#c9a227',
      // Own photo first, then a heritage figure the player picked, then the class portrait.
      art:d.portrait
        ||(d.art&&d.art.race&&RACE_LOOKS.includes(RACE_IMG[d.raceId])?raceArtSrc(d.raceId,d.art.race):'')
        ||(cls?'class-art/'+d.classId+'-portrait.jpg':''),
    };
  }catch(e){ return {name:'Corrupted save',cls:'',lvl:'',race:'',hp:0,hpMax:0,icon:'⚠',color:'#c05046'}; }
}
function renderCharSelect(){
  const grid=$('#csGrid'); if(!grid) return;
  // Active character first, then most recently played — the card you want is always near the top.
  const t=id=>(ROSTER.meta[id]||{}).t||0;
  const ids=[...ROSTER.list].sort((a,b)=>((b===ROSTER.active)-(a===ROSTER.active))||(t(b)-t(a)));
  grid.innerHTML=ids.map(id=>{
    const c=charSummary(id), active=id===ROSTER.active;
    const hpPct=c.hpMax>0?Math.max(0,Math.min(100,Math.round(c.hp/c.hpMax*100))):0;
    const line=[c.cls?(c.lvl?`Level ${c.lvl} ${c.cls}`:c.cls):'',c.race].filter(Boolean).join(' · ');
    return `<div class="cs-card ${active?'active':''} ${c.art?'has-art':''}" data-csplay="${id}" style="--cs-accent:${c.color}">
      ${c.art?`<div class="cs-art" style="background-image:url('${c.art.replace(/'/g,'%27')}')"></div>`:''}
      ${active?'<span class="cs-badge">now playing</span>':''}
      <div class="cs-icon">${c.icon}</div>
      <div class="cs-name">${esc(c.name)}</div>
      <div class="cs-line">${esc(line)||'A blank sheet'}</div>
      ${c.hpMax>0?`<div class="cs-hp ${hpPct<=25?'low':''}"><div style="width:${hpPct}%"></div></div><div class="cs-hpnum">${c.hp} / ${c.hpMax} HP</div>`:''}
      ${(()=>{ const bt=lastBackupAt(id); return `<div class="cs-backup ${backupDue(id)?'due':''}">${bt?'Backed up '+relTime(bt):'Never backed up'}</div>`; })()}
      <div class="cs-actions">
        <button data-csdup="${id}" title="Duplicate this character">⧉ Copy</button>
        <button data-csexp="${id}" title="Save this hero as a dated .json backup">⬇ Back up</button>
        <button class="cs-del" data-csdel="${id}" title="Delete this character">✕</button>
      </div>
    </div>`;
  }).join('')
  +`<button class="cs-card cs-new" data-csnew>
      <span class="cs-icon">+</span><span class="cs-name">New Character</span><span class="cs-line">Start a blank sheet</span>
    </button>
    <button class="cs-card cs-new wiz-entry" data-cswizard>
      <span class="cs-icon">🧙</span><span class="cs-name">Smart Wizard</span><span class="cs-line">Guided creation, step by step</span>
    </button>
    <button class="cs-card cs-new" data-csimportbtn>
      <span class="cs-icon">⬆</span><span class="cs-name">Import</span><span class="cs-line">A character or a full backup file</span>
    </button>
    <button class="cs-card cs-new" data-csbackupall>
      <span class="cs-icon">⬇</span><span class="cs-name">Back Up All</span><span class="cs-line">Every hero here in one file</span>
    </button>`;
}
function openCharSelect(){ renderCharSelect(); $('#charSelect').classList.add('open'); }
function closeCharSelect(){ $('#charSelect').classList.remove('open'); }
function switchChar(id){
  if(id===ROSTER.active){ closeCharSelect(); return; }
  flushSave();                    // pending edits land in the OLD slot first
  ROSTER.active=id; ROSTER.meta[id]={t:Date.now()}; saveRoster();
  load(); renderAll(); showTab('overview');
  closeCharSelect();
}
function createChar(data){
  flushSave();                    // pending edits land in the OLD slot first
  const id=newCharId();
  try{ localStorage.setItem(charKey(id),JSON.stringify(data||defaultState())); }
  catch(e){ uiAlert('Could not save a new character — browser storage may be full.','Storage problem'); return; }
  ROSTER.list.push(id);
  ROSTER.active=id; ROSTER.meta[id]={t:Date.now()}; saveRoster();
  load(); renderAll();
  showTab(data?'overview':'build'); // fresh hero → Build tab; imported hero is complete → Overview
  closeCharSelect();
}
// ---------- Backups & storage safety ----------
// Every hero lives only in this browser's localStorage, which the browser is allowed to clear:
// Safari (not installed to the Home Screen) after about a week away, Chrome under disk pressure.
// So: ask for persistent storage, remember when each hero was last exported, and nudge when a
// hero has changed and has no recent backup. The bookkeeping lives in its OWN key, like wide
// mode and last tab — nothing here ever goes into S or into an exported character file, so the
// .json format players already have on disk is exactly what it always was.
const BACKUP_KEY='dnd5e-binder-backup-v1';   // {chars:{id:{t:lastBackup,seen:firstSeen}}, snooze, iosTip}
const BUNDLE_FORMAT='dnd5e-binder-bundle';    // "Back up all" file: {format,version,exported,chars:[plain character files]}
const DAY_MS=86400000;
const BACKUP_STALE_MS=14*DAY_MS;              // backed-up hero changed and backup older than this → nudge
const NEW_CHAR_GRACE_MS=2*DAY_MS;             // never-backed-up hero: give it a couple of days first
let STORAGE_PERSISTED=null;                   // null = unknown / API missing
function backupStore(){
  let b=null;
  try{ b=JSON.parse(localStorage.getItem(BACKUP_KEY)||'null'); }catch(e){}
  if(!b||typeof b!=='object'||Array.isArray(b)) b={};
  if(!b.chars||typeof b.chars!=='object') b.chars={};
  return b;
}
function saveBackupStore(b){ try{ localStorage.setItem(BACKUP_KEY,JSON.stringify(b)); }catch(e){} }
// First sight of each hero starts its grace period; heroes no longer on the roster are forgotten.
function initBackupStore(){
  const b=backupStore(), now=Date.now();
  ROSTER.list.forEach(id=>{ if(!b.chars[id]) b.chars[id]={t:0,seen:now}; });
  Object.keys(b.chars).forEach(id=>{ if(!ROSTER.list.includes(id)) delete b.chars[id]; });
  saveBackupStore(b);
}
function markBackedUp(ids){
  const b=backupStore(), now=Date.now();
  ids.forEach(id=>{ b.chars[id]=Object.assign({seen:now},b.chars[id],{t:now}); });
  saveBackupStore(b);
  renderSafetyBar();
  if($('#charSelect').classList.contains('open')) renderCharSelect();
}
function lastBackupAt(id){ return (backupStore().chars[id]||{}).t||0; }
function backupDue(id){
  const e=backupStore().chars[id]||{}, now=Date.now();
  const edited=(ROSTER.meta[id]||{}).t||0;
  if(e.t&&edited<=e.t) return false;          // nothing has changed since the last backup
  return e.t ? now-e.t>=BACKUP_STALE_MS : now-(e.seen||now)>=NEW_CHAR_GRACE_MS;
}
function relTime(ts){
  const d=Math.floor((Date.now()-ts)/DAY_MS);
  if(d<=0) return 'today';
  if(d===1) return 'yesterday';
  if(d<14) return d+' days ago';
  if(d<60) return Math.floor(d/7)+' weeks ago';
  return Math.floor(d/30)+' months ago';
}
// Local date, so two backups of the same hero sort by name and never collide as "Hero (1).json".
function dateStamp(){
  const d=new Date(), p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
// Keeps Hebrew letters (U+0590–05FF) so a Hebrew hero's backup is named after them, not just "character".
const safeFileName=s=>String(s||'').replace(/[^\w\- \u0590-\u05FF]/g,'').trim();
function charFileName(name){ return (safeFileName(name)||'character')+' '+dateStamp()+'.json'; }
function downloadBlob(blob,filename){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob); a.download=filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
// Hands a backup file to the player. On a tablet/phone, the OS share sheet ("Save to Files",
// Drive, a chat with yourself) is far easier than a download that opens as a preview; on
// desktop, a plain download. Resolves false only when the player closed the share sheet.
function deliverFile(text,filename){
  const blob=new Blob([text],{type:'application/json'});
  const touch=!!(window.matchMedia&&matchMedia('(pointer:coarse)').matches);
  if(touch&&navigator.canShare&&navigator.share&&window.File){
    let file=null;
    try{ file=new File([blob],filename,{type:'application/json'}); }catch(e){}
    let ok=false; try{ ok=!!file&&navigator.canShare({files:[file]}); }catch(e){}
    if(ok) return navigator.share({files:[file],title:filename}).then(()=>true,err=>{
      if(err&&err.name==='AbortError') return false;
      downloadBlob(blob,filename); return true;
    });
  }
  downloadBlob(blob,filename);
  return Promise.resolve(true);
}
function exportChar(id){
  if(id===ROSTER.active) flushSave();   // a pending debounced edit belongs in the file too
  const raw=localStorage.getItem(charKey(id)); if(!raw) return;
  let name='';
  try{ name=JSON.parse(raw).name; }catch(e){}
  deliverFile(raw,charFileName(name)).then(ok=>{ if(ok) markBackedUp([id]); });
}
function exportAllChars(){
  flushSave();
  const chars=[], ids=[], bad=[];
  ROSTER.list.forEach(id=>{
    try{
      const d=JSON.parse(localStorage.getItem(charKey(id)));
      if(d&&typeof d==='object'&&!Array.isArray(d)){ chars.push(d); ids.push(id); } else bad.push(id);
    }catch(e){ bad.push(id); }
  });
  if(!chars.length){ uiAlert('There are no readable characters to back up.','Nothing to back up'); return; }
  const bundle={format:BUNDLE_FORMAT,version:1,exported:new Date().toISOString(),chars};
  deliverFile(JSON.stringify(bundle),`All characters ${dateStamp()}.json`).then(ok=>{
    if(ok) markBackedUp(ids);
    if(bad.length) uiAlert(`${bad.length} save${bad.length>1?'s':''} could not be read and ${bad.length>1?'were':'was'} left out of the backup.`,'Partly backed up');
  });
}
// Accepts both file shapes: a plain character export (what every existing .json is) and the
// "Back up all" bundle, recognised only by its explicit format marker — a character sheet has
// no top-level `format` field, so an old export can never be mistaken for a bundle.
function parseImport(text){
  const d=JSON.parse(text);
  if(!d||typeof d!=='object'||Array.isArray(d)) throw new Error('not a character');
  if(d.format===BUNDLE_FORMAT&&Array.isArray(d.chars)){
    const chars=d.chars.filter(c=>c&&typeof c==='object'&&!Array.isArray(c));
    if(!chars.length) throw new Error('empty bundle');
    return {bundle:true,chars};
  }
  return {bundle:false,chars:[d]};
}
// Import never overwrites: a single hero lands as a new roster entry (and opens), a bundle adds
// every hero in it as new entries alongside the existing ones.
function importCharFile(file,onDone){
  if(!file) return;
  const r=new FileReader();
  r.onload=()=>{
    let parsed;
    try{ parsed=parseImport(r.result); }
    catch(err){ uiAlert('That file is not a valid character JSON.','Import failed'); return; }
    if(!parsed.bundle){
      const before=ROSTER.active;
      createChar(Object.assign(defaultState(),parsed.chars[0]));
      if(ROSTER.active!==before) markBackedUp([ROSTER.active]); // it already exists as a file
      if(onDone) onDone();
      return;
    }
    const names=parsed.chars.map(c=>(c.name||'').trim()||'Unnamed hero');
    uiConfirm(`This backup holds ${names.length} character${names.length>1?'s':''}: ${names.join(', ')}. They will be added as new heroes — the ones already here stay untouched.`,
      {title:'Restore backup',ok:`Add ${names.length} hero${names.length>1?'es':''}`}).then(ok=>{
      if(!ok) return;
      flushSave();
      const added=[];
      for(const c of parsed.chars){
        const id=newCharId();
        try{ localStorage.setItem(charKey(id),JSON.stringify(Object.assign(defaultState(),c))); }
        catch(e){ break; }
        ROSTER.list.push(id); ROSTER.meta[id]={t:Date.now()}; added.push(id);
      }
      saveRoster();
      if(added.length) markBackedUp(added);
      if(onDone) onDone();
      openCharSelect();
      if(added.length<parsed.chars.length)
        uiAlert(`Only ${added.length} of ${parsed.chars.length} heroes fit — browser storage is full.`,'Storage problem');
    });
  };
  r.readAsText(file);
}
function requestPersistentStorage(){
  const st=navigator.storage;
  if(!st||!st.persist||!st.persisted) return;
  st.persisted().then(p=>p||st.persist()).then(p=>{ STORAGE_PERSISTED=!!p; renderBackupInfo(); }).catch(()=>{});
}
function isIOS(){ return /iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1); }
function isInstalledApp(){ return navigator.standalone===true||!!(window.matchMedia&&matchMedia('(display-mode: standalone)').matches); }
// One thin bar under the header, one message at a time: a backup nudge for the hero on screen,
// otherwise (once) the iOS "Add to Home Screen" tip. Dismissing the nudge snoozes it 3 days.
function renderSafetyBar(){
  const bar=$('#safetyBar'); if(!bar) return;
  const b=backupStore(), id=ROSTER.active, now=Date.now();
  const real=!!((S.name||'').trim()||S.classId);
  let html='';
  if(real&&!(b.snooze>now)&&backupDue(id)){
    const t=lastBackupAt(id), who=esc((S.name||'').trim()||'This hero');
    html=`<span class="sb-ico">⚠</span><span class="sb-msg">${t?`<b>${who}</b> was last backed up ${relTime(t)} and has changed since.`:`<b>${who}</b> has never been backed up.`} Saves live only in this browser, which can clear them.</span>
      <button class="sb-btn primary" data-sb="backup">⬇ Back up now</button><button class="sb-btn" data-sb="snooze">Later</button>`;
  }else if(isIOS()&&!isInstalledApp()&&!b.iosTip){
    html=`<span class="sb-ico">📱</span><span class="sb-msg">Safari can clear this site's saved characters if it isn't opened for about a week. Tap <b>Share → Add to Home Screen</b> and open the binder from there to keep them safe.</span>
      <button class="sb-btn" data-sb="iosok">Got it</button>`;
  }
  bar.innerHTML=html; bar.hidden=!html;
}
function renderBackupInfo(){
  const el=$('#backupInfo'); if(!el) return;
  const t=lastBackupAt(ROSTER.active), who=esc((S.name||'').trim()||'This hero');
  const store=STORAGE_PERSISTED===true?'<span class="bi-ok">✓ protected from automatic clearing</span>'
    :STORAGE_PERSISTED===false?'<span class="bi-warn">may be cleared by the browser — keep backups</span>':'';
  el.innerHTML=`<span>${who}: ${t?`last backed up <b>${relTime(t)}</b>`:'<b class="bi-warn">never backed up</b>'}</span>${store?`<span>Browser storage: ${store}</span>`:''}`;
}
function wireBackups(){
  initBackupStore();
  requestPersistentStorage();
  renderSafetyBar();
  $('#safetyBar').addEventListener('click',e=>{
    const btn=e.target.closest('[data-sb]'); if(!btn) return;
    const b=backupStore();
    if(btn.dataset.sb==='backup'){ exportChar(ROSTER.active); return; }
    if(btn.dataset.sb==='snooze') b.snooze=Date.now()+3*DAY_MS;
    if(btn.dataset.sb==='iosok') b.iosTip=1;
    saveBackupStore(b); renderSafetyBar();
  });
}
// A save that won't parse must never be silently replaced: load() parks the raw text under its
// own key before opening a blank sheet, then this offers it as a download for repair.
const RESCUE_PREFIX='dnd5e-binder-rescue-';
let PENDING_RESCUE=null;
function showRescue(){
  const r=PENDING_RESCUE; PENDING_RESCUE=null; if(!r) return;
  uiConfirm(`A saved character couldn't be read, so a blank sheet was opened in its place.${r.kept?' The damaged save has been kept aside, untouched.':''} Download it so it can be repaired — or restore your latest backup with Import.`,
    {title:'Save could not be read',ok:'Download damaged save',cancel:'Not now'}).then(ok=>{
    if(ok) downloadBlob(new Blob([r.raw],{type:'application/json'}),`damaged save ${dateStamp()}.json`);
  });
}
function wireCharSelect(){
  $('#charsBtn').addEventListener('click',openCharSelect);
  $('#csBack').addEventListener('click',closeCharSelect);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&$('#charSelect').classList.contains('open')) closeCharSelect();
  });
  $('#charSelect').addEventListener('click',e=>{
    const t=e.target;
    const dup=t.closest('[data-csdup]');
    if(dup){ e.stopPropagation();
      const raw=localStorage.getItem(charKey(dup.dataset.csdup)); if(!raw) return;
      try{
        const d=JSON.parse(raw); d.name=(d.name||'Unnamed hero')+' (copy)';
        const id=newCharId();
        localStorage.setItem(charKey(id),JSON.stringify(d));
        ROSTER.list.push(id); saveRoster(); renderCharSelect();
      }catch(err){ uiAlert('This save appears corrupted — could not duplicate it.','Duplicate failed'); }
      return; }
    const exp=t.closest('[data-csexp]');
    if(exp){ e.stopPropagation(); exportChar(exp.dataset.csexp); return; }
    const del=t.closest('[data-csdel]');
    if(del){ e.stopPropagation();
      const id=del.dataset.csdel, c=charSummary(id);
      uiConfirm(`Delete ${c.name}? This cannot be undone — export a backup first if unsure.`,
        {title:'Delete character',ok:'Delete forever',danger:true}).then(ok=>{
        if(!ok) return;
        localStorage.removeItem(charKey(id));
        ROSTER.list=ROSTER.list.filter(x=>x!==id);
        delete ROSTER.meta[id];
        if(ROSTER.active===id){
          // The character being played was deleted: fall back to another, or a fresh blank one.
          if(!ROSTER.list.length){
            const nid=newCharId();
            try{ localStorage.setItem(charKey(nid),JSON.stringify(defaultState())); }catch(err){}
            ROSTER.list=[nid];
          }
          ROSTER.active=ROSTER.list[0]; saveRoster();
          load(); renderAll(); showTab('overview');
        }else saveRoster();
        renderCharSelect();
      }); return; }
    if(t.closest('[data-csnew]')){ createChar(); return; }
    if(t.closest('[data-cswizard]')){ closeCharSelect(); openWizard(); return; }
    if(t.closest('[data-csimportbtn]')){ $('#csImportFile').click(); return; }
    if(t.closest('[data-csbackupall]')){ exportAllChars(); return; }
    const play=t.closest('[data-csplay]');
    if(play){ switchChar(play.dataset.csplay); return; }
  });
  $('#csImportFile').addEventListener('change',e=>{
    importCharFile(e.target.files[0]);
    e.target.value='';
  });
}

function wireSettings(){
  $('#settingsBtn').addEventListener('click',()=>{ renderBackupInfo(); $('#settingsModal').classList.add('open'); });
  $('#settingsClose').addEventListener('click',()=>$('#settingsModal').classList.remove('open'));
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&$('#settingsModal').classList.contains('open')) $('#settingsModal').classList.remove('open'); });
  $('#settingsModal').addEventListener('click',e=>{
    if(e.target.id==='settingsModal') $('#settingsModal').classList.remove('open');
  });
  $('#exportBtn').addEventListener('click',()=>{
    const id=ROSTER.active;
    deliverFile(JSON.stringify(S,null,2),charFileName(S.name)).then(ok=>{ if(ok){ markBackedUp([id]); renderBackupInfo(); } });
  });
  $('#exportAllBtn').addEventListener('click',()=>exportAllChars());
  $('#importBtn').addEventListener('click',()=>$('#importFile').click());
  // Import never overwrites the sheet you're on anymore — it lands as a NEW character on the
  // roster and switches to it, so a mis-click can't wipe hours of play.
  $('#importFile').addEventListener('change',e=>{
    importCharFile(e.target.files[0],()=>$('#settingsModal').classList.remove('open'));
    e.target.value='';
  });
  $('#resetBtn').addEventListener('click',()=>{
    const who=(S.name||'').trim()||'this character';
    uiConfirm(`Erase ${who}'s sheet and start it blank? Other characters are untouched. Export a backup first if unsure.`,
      {title:'Reset character',ok:'Erase sheet',danger:true}).then(ok=>{
      if(!ok) return;
      S=defaultState();
      renderAll(); saveNow();
      $('#settingsModal').classList.remove('open');
    });
  });
  $('#inspBtn').addEventListener('click',()=>{
    S.inspiration=!S.inspiration; recalc(); save();
  });
}

// ---------- Boot ----------
function renderAll(){
  renderAbilityCards(); renderSaves(); renderSkills(); renderDeathSaves();
  renderAttacks(); renderEquipment(); renderFeatures(); renderNotes();
  renderSpellLevels(); renderOverview(); renderCombatFeatures(); renderLanguages(); renderProficiencies();
  renderBuildSelectors(); renderAsi(); renderHudControls(); renderCharacterPortrait(); renderBackstoryEditor();
  renderBackgroundInfo(); renderSafetyBar(); renderTempMods();
  bindAll(); syncBound(); recalc();
}
// Tablet-first: skill-badge "when" tooltips open on TAP, not hover. One delegated listener on
// the document handles every badge (present and future re-renders) plus tap-away-to-close.
function wireSkillFx(){
  document.addEventListener('click',e=>{
    const chip=e.target.closest('.sk-fx');
    $$('.sk-fx.open').forEach(o=>{ if(o!==chip) o.classList.remove('open'); });
    if(chip) chip.classList.toggle('open');
  });
}
// Same tap-not-hover pattern as wireSkillFx above, for the Attacks card's weapon-property tags —
// plus the Attacks panel's one-time "how to read this" legend, whose open/closed state is a UI
// preference (not character data), so it's plain hidden-attribute toggling, never save()d.
function wireAttackTips(){
  document.addEventListener('click',e=>{
    const tag=e.target.closest('.wpn-tag[data-wtip]');
    $$('.wpn-tag.open').forEach(o=>{ if(o!==tag) o.classList.remove('open'); });
    if(tag) tag.classList.toggle('open');
  });
  const btn=$('#atkLegendBtn'), body=$('#atkLegend');
  if(btn&&body) btn.addEventListener('click',()=>{
    body.hidden=!body.hidden;
    btn.classList.toggle('open',!body.hidden);
  });
}
// ---------- Wide-mode toggle ----------
// A UI-only preference, not part of the character sheet — the 1180px column is comfortable for
// most panels but cramped for the Combat tab's card grid and turn plan on a big screen, so a
// single button in the header (present on every tab, not just Combat/Overview) widens the whole
// layout. Kept in its own localStorage key, independent of which character/roster slot is active.
const WIDE_KEY='dnd5e-binder-wide-v1';
// Last-open tab — UI-only, like wide mode: a reload (or the tablet closing the page overnight)
// reopens the same tab instead of always landing on Overview. Switching heroes still picks its own
// tab explicitly (Overview for a finished hero, Build for a fresh one).
const TAB_KEY='dnd5e-binder-tab-v1';
function lastTab(){
  try{ const t=localStorage.getItem(TAB_KEY); if(TABS.some(([id])=>id===t)) return t; }catch(e){}
  return 'overview';
}
// Tab strip behaviour that CSS alone can't do: edge fades only while there is more strip to
// scroll to, a "stuck" state once the sticky bar has pinned to the top, the strip's live height
// exposed as --nav-h so the sticky coin purse / grimoire head park underneath it instead of
// sliding behind it, and arrow-key movement between tabs for keyboard users.
function wireTabStrip(){
  const nav=$('#tabs'); if(!nav) return;
  // In Hebrew the strip runs right-to-left: it starts scrolled to its right end and scrollLeft goes
  // negative from there, so "scrolled away from the start" is the right edge's fade, not the left's.
  const rtl=()=>getComputedStyle(nav).direction==='rtl';
  const edges=()=>{
    const s=Math.abs(nav.scrollLeft), r=rtl();
    nav.classList.toggle(r?'can-r':'can-l',s>4);
    nav.classList.toggle(r?'can-l':'can-r',s<nav.scrollWidth-nav.clientWidth-4);
  };
  nav.addEventListener('scroll',edges,{passive:true});
  window.addEventListener('resize',edges);
  edges();
  const setH=()=>document.documentElement.style.setProperty('--nav-h',nav.offsetHeight+'px');
  if(window.ResizeObserver) new ResizeObserver(()=>{ setH(); edges(); }).observe(nav); else setH();
  const sentinel=document.createElement('div'); sentinel.className='nav-sentinel'; sentinel.setAttribute('aria-hidden','true');
  nav.parentNode.insertBefore(sentinel,nav);
  if(window.IntersectionObserver) new IntersectionObserver(([e])=>nav.classList.toggle('stuck',!e.isIntersecting),{threshold:0}).observe(sentinel);
  nav.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    const ids=TABS.map(([id])=>id); const cur=$('.tab-btn.active'); let i=Math.max(0,ids.indexOf(cur?cur.dataset.tab:''));
    const back=rtl()?'ArrowRight':'ArrowLeft', fwd=rtl()?'ArrowLeft':'ArrowRight';
    if(e.key===back) i=(i-1+ids.length)%ids.length; else if(e.key===fwd) i=(i+1)%ids.length; else if(e.key==='Home') i=0; else i=ids.length-1;
    e.preventDefault(); showTab(ids[i]); const b=$('#tab-'+ids[i]); if(b) b.focus();
  });
}
function applyWideMode(on){
  document.body.classList.toggle('wide-mode',on);
  $$('[data-widetoggle]').forEach(b=>{
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',on?'true':'false');
    b.title=on?'Back to normal width':'Widen the layout for more room';
  });
}
function wireWideMode(){
  let on=false;
  try{ on=localStorage.getItem(WIDE_KEY)==='1'; }catch(e){}
  applyWideMode(on);
  $$('[data-widetoggle]').forEach(b=>b.addEventListener('click',()=>{
    on=!document.body.classList.contains('wide-mode');
    applyWideMode(on);
    try{ localStorage.setItem(WIDE_KEY,on?'1':'0'); }catch(e){}
  }));
}
// ---------- Language ----------
// UI-only preference (key, engine and Hebrew dictionary live in i18n.js / i18n-he.js), switched
// from the Settings dialog or the character-select screen. Changing it saves the sheet first, then
// reloads back onto the same screen — see I18N.setLang.
function wireLanguage(){
  $$('[data-lang]').forEach(b=>{
    const on=b.dataset.lang===I18N.lang;
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',on?'true':'false');
    b.addEventListener('click',()=>{
      if(b.dataset.lang===I18N.lang) return;
      flushSave();
      I18N.setLang(b.dataset.lang,b.closest('#charSelect')?'chars':'settings');
    });
  });
}
initRoster();
load();
buildShell();
renderAll();
wireAddButtons(); wireHpButtons(); wireStress(); wireSettings(); wireCharSelect(); wireSelectSheets(); wireSuggest(); wireBuild(); wireLevelUp(); wireBuildCustom(); wireLibrary(); wireLibScope(); wireRaceLibrary(); wireBackgroundLibrary(); wireBackgroundSelect(); wireBackgroundGrantBtn(); wireLanguages(); wireProficiencies(); wireFeaturesLock(); wireFeaturesView(); wireFeatureSwitches(); wireHud(); wireRest(); wireTempMods(); wireSkillFx(); wireAttackTips(); wireCombatFeatures(); wireConditionsModal(); wireCustomStatsPanel(); wireQuickRefPanel(); wireCombatSlots(); wireSpellDetails(); wireSpellModal(); wireSpellLibrary(); wireSpellsLock(); wireSpellJump(); wireWeaponModal(); wireItemIndexModal(); wirePackSearch(); wirePackModal(); wireEquipmentDrawer(); wireEqSelect(); wireProficiencyModal(); wireCharacterPortrait(); wireBackstoryEditor(); wireBackstoryExpand(); wireNotes(); wireWideMode(); wireLanguage(); wireBackups();
showTab(lastTab());
// With a real choice to make (2+ heroes), boot lands on the roster; with one, straight to play.
// The one exception is the reload that follows a language switch: that puts you back on the screen
// you switched from (Settings or character select).
const langBack=I18N.consumeReload();
if(langBack==='settings'){ renderBackupInfo(); $('#settingsModal').classList.add('open'); }
else if(langBack==='chars'||ROSTER.list.length>1) openCharSelect();

