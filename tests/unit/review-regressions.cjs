const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('node:path');
/** 저장소 루트 기준 경로의 파일 내용을 읽는다. */
const read=p=>fs.readFileSync(path.resolve(__dirname,'../..',p),'utf8').replace(/\r\n/g,'\n');
// 이전 기본 배율은 한 번만 전환하며, 다른 배율과 전환 후 수동 선택은 보존한다.
{
 for(const saved of [null,{boardScale:75},{boardScale:90},{boardScale:75,boardScaleDefault85Migrated:true}]){
  let stored=JSON.stringify(saved);
  const load=()=>{
   const context={console,$:()=>null,clampNum:(v,min,max,fallback)=>Math.min(max,Math.max(min,Number(v)||fallback)),expireStalePkState(){},localStorage:{getItem:()=>stored,setItem:(key,value)=>{stored=value;}}};
   vm.runInNewContext(read('js/core/state.js')+'\nrestore();globalThis.result=state;',context);
   return context;
  };
  const context=load();
  assert.equal(context.result.boardScale,saved?.boardScaleDefault85Migrated?75:saved?.boardScale===90?90:85);
  assert.equal(context.result.boardScaleDefault85Migrated,true);
  assert.equal(context.result.boardScaleFullscreen,saved?.boardScaleDefault85Migrated?75:saved?.boardScale===90?90:100);
  // 사용자가 75%로 되돌려 저장한 뒤 새로고침해도 재전환하지 않는다.
  context.result.boardScale=75;
  context.result.boardScaleFullscreen=110;
  context.persist();
  assert.equal(load().result.boardScale,75);
  assert.equal(load().result.boardScaleFullscreen,110);
 }
 // 모드별 기본값도 저장 당시 기본값과 같은 값만 새 기본값으로 이전한다.
 for (const fullscreen of [85,95]) {
  const stored={boardScale:85,boardScaleFullscreen:fullscreen,boardScaleDefault85Migrated:true,boardScaleDefaults:{windowed:85,fullscreen:85}};
  const context={console,$:()=>null,clampNum:(v,min,max,fallback)=>Math.min(max,Math.max(min,Number(v)||fallback)),expireStalePkState(){},localStorage:{getItem:()=>JSON.stringify(stored),setItem(){}}};
  vm.runInNewContext(read('js/core/state.js')+'\nrestore();globalThis.result=state;',context);
  assert.equal(context.result.boardScale,85);
  assert.equal(context.result.boardScaleFullscreen,fullscreen===85?100:95);
 }
}
// 준결승과 3위 결정전 이름에도 Final이 들어가지만 결승으로 표시하지 않는다.
{
 const api={window:{addEventListener(){}},document:{addEventListener(){}}};
 vm.runInNewContext(read('js/data/round-names.js')+'\n'+read('js/panels/hth-panel.js'),api);
 for(const [round,label] of Object.entries({'Regular Season - 10':'정규시즌 10R','Semi-finals':'4강','3rd Place Final':'3위 결정전','Final':'결승',
  '8th Finals':'16강','Group A - 2':'A조 2차전','League Stage - 6':'리그 스테이지 6R','Knockout Round Play-offs':'녹아웃 플레이오프','Clausura - Semi-finals':'클라우수라 4강','Round - 15':'15R',
  '3rd Round Replays':'3라운드 재경기','North America - 2':'North America - 2','':''})) assert.equal(api.formatRoundKo(round),label);
 // 결과가 비어 있는 경기를 0-0 무승부로 세지 않는다. 실제 0-0은 남긴다.
 const match=(homeScore,awayScore)=>({date:'2026-01-01T00:00:00Z',homeScore,awayScore});
 assert.equal(api.hthFilterPastMatches([match(0,0),match(null,null)]).length,1);
}
// 누적 퇴장 추정은 카드 종류만 바꾸며, 사유와 API 원본은 그대로 보존한다.
{
 const api={window:{},document:{addEventListener(){},querySelectorAll(){return[];}},localStorage:{getItem(){return null;}}};
 vm.runInNewContext(read('js/panels/events-panel.js'),api);
 const yellow={type:'Card',detail:'Yellow Card',playerId:1,elapsed:30,comments:'Dissent'};
 const red={type:'Card',detail:'Red Card',playerId:1,elapsed:70};
 for(const comments of [null,'Foul','Violent conduct']){
  const events=[yellow,{...yellow,elapsed:70},{...red,comments}];const original=JSON.stringify(events);
  const result=api.evProcess(events).find(event=>event.elapsed===70);
  assert.equal(api.evLabelKo(result),'경고 누적 퇴장');
  assert.equal(api.evStyle(result).icon,'cumulative-red');
  assert.equal(result.comments,comments);assert.equal(JSON.stringify(events),original);
 }
 for(const events of [[yellow,red],[red],[yellow,{...red,_evEdited:true}],[{...yellow,playerId:0},{...red,playerId:0}]]){
  assert.equal(api.evLabelKo(api.evProcess(events)[0]),'퇴장');
 }
 for (const events of [[yellow,red,{...yellow,elapsed:70}], [yellow,{...yellow,elapsed:60},red]]) {
  const result=api.evProcess(events);
  assert.equal(api.evLabelKo(result[0]),'경고 누적 퇴장');
 }
 assert.equal(api.evLabelKo(api.evProcess([{...red,detail:'Second Yellow Card',_evEdited:true}])[0]),'경고 누적 퇴장');
}
/** 파일 p에서 function name( 부터 end 문자열 직전까지의 소스를 잘라낸다. */
const extract=(p,name,end)=>{const s=read(p);return s.slice(s.indexOf('function '+name+'('),s.indexOf(end,s.indexOf('function '+name+'(')));};
// 라틴 이름은 표시 단계에서만 보완하고 연결어·기존 대문자·한글·사용자 닉네임은 보존한다.
{
 const source=read('js/settings/settings-popup.js');
 const c={getSetting:()=> 'off',isLongName:()=>true,
  lineupShortNameCollisionNames:new Set(),lineupInitialCollisionBaseNames:new Set()};
 vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('function stripKoreanSurnameBreaks('),source.indexOf('/** 설정 팝업 오픈.')),c);
 for(const [input,expected] of [
  ['benjamin ettienne','Benjamin Ettienne'],['jamal gittens','Jamal Gittens'],['Corey edwards','Corey Edwards'],
  ['vijay valcin','Vijay Valcin'],['j. al hassan','J. Al Hassan'],['kevin de bruyne','Kevin de Bruyne'],
  ['virgil van dijk','Virgil van Dijk'],['max von der leyen','Max von der Leyen'],
  ['van dijk','van Dijk'],['de bruyne','de Bruyne'],['al hassan','Al Hassan'],
  ['Al Dawsari','Al Dawsari'],['De Jong','De Jong'],['McDonald O’Neill','McDonald O’Neill'],
  ['jean-luc o’neill','Jean-Luc O’Neill'],['élie étienne','Élie Étienne'],
  ['Kimron·marshall','Kimron Marshall'],['손흥민','손흥민'],['김·민재','김·민재'],['',''],
 ]) {
  assert.equal(c.formatLatinPlayerName(input),expected);
  assert.equal(c.formatLatinPlayerName(expected),expected);
 }
 vm.runInContext(extract('js/player/player-menu.js','pmFormatPlayerName','function pmEsc('),c);
 vm.runInContext(extract('js/panels/events-panel.js','evNormalizeDisplayName','function evMainText('),c);
 const koreanFullName='장-필리프 메인틀런드-나일스';
 const visibleFullName='장필리프 메인틀런드나일스';
 assert.equal(c.pmFormatPlayerName(koreanFullName),visibleFullName);
 c.getSetting=()=> 'long';
 const event={playerNameKoLong:koreanFullName,assistNameKoLong:'Jean-Philippe Mateta'};
 assert.equal(c.evPickPlayerName(event,'player'),visibleFullName);
 assert.equal(c.evPickPlayerName(event,'assist'),'Jean-Philippe Mateta');
 assert.equal(c.pickName({nameKoLong:koreanFullName},'lineup',{preserveSurnameBreaks:true}),koreanFullName);
 const player={playerId:12,name:'b. ettienne',nameKoLong:'benjamin ettienne',origName:'benjamin ettienne'};
 const before=JSON.stringify(player);
 for(const category of ['lineup','roster','scorer','event']) assert.equal(c.pickName(player,category),'Benjamin Ettienne');
 c.isLongName=()=>false;
 for(const category of ['lineup','roster','scorer','event']) assert.equal(c.pickName(player,category),'B. Ettienne');
 // 이벤트에서 같은 선수가 여러 번 등장해도 한 명으로 세고 명단이 없을 때도 동명이인을 구분한다.
 const settings={event:'short',eventHideInitial:'on',lineupHideInitial:'off'};
 c.getSetting=key=>settings[key];
 const goal={side:'home',playerId:1,playerName:'J.-P. 마테타',playerNameKoLong:'장필리프 마테타',
  assistId:2,assistName:'Á. 킴',assistNameKoLong:'알렉스 킴'};
 const card={side:'away',playerId:3,playerName:'B. 킴'};
 const data={events:[goal,{...goal},card]};
 const eventContext=fixture=>{c.data=fixture;vm.runInContext('evNameCollisions=evBuildNameCollisions(data)',c);};
 const silva={side:'home',playerId:0,playerName:'J.·Silva',playerNameKoLong:'José Silva'};
 eventContext({events:[silva,{...silva}]});
 assert.equal(c.evPickPlayerName(silva,'player'),'Silva');
 eventContext({events:[silva,{...silva,playerName:'A. Silva',playerNameKoLong:'André Silva'}]});
 assert.equal(c.evPickPlayerName(silva,'player'),'J. Silva');
 assert.equal(c.evPickPlayerName(silva,'player','',null),'Silva');
 eventContext({events:[silva,{...silva}],homeLineup:{startXi:[{playerId:0,name:'J. Silva',nameKoLong:'João Silva'}]}});
 assert.equal(c.evPickPlayerName(silva,'player'),'José Silva');
 eventContext(data);
 assert.equal(c.evPickPlayerName(goal,'player'),'마테타');
 assert.equal(c.evPickPlayerName(goal,'assist'),'Á. 킴');
 assert.equal(c.evPickPlayerName(card,'player'),'B. 킴');
 assert.equal(c.pickName(goal,'lineup'),'J.-P. 마테타');
 eventContext({...data,awayLineup:{substitutes:[{playerId:4,name:'Á. 킴'}]}});
 assert.equal(c.evPickPlayerName(goal,'assist'),'알렉스 킴');
 eventContext({events:[goal],homeLineup:{startXi:[{playerId:2,name:'Á. 킴'}]}});
 assert.equal(c.evPickPlayerName(goal,'assist'),'킴');
 settings.eventHideInitial='off';
 assert.equal(c.evPickPlayerName(goal,'player'),'J.-P. 마테타');
 settings.eventHideInitial='on';settings.event='long';
 assert.equal(c.evPickPlayerName(goal,'player'),'장필리프 마테타');
 settings.event='short';
 c.getPlayerNickname=()=> 'my nickname';
 assert.equal(c.evPickPlayerName(goal,'assist'),'my nickname');
 assert.equal(c.pickName(player,'lineup'),'my nickname');
 assert.equal(JSON.stringify(player),before);
 console.log('PASS Latin player display names: particles, Al, accents, hyphens, existing case, all categories, nicknames and immutable source');
}
// 누락 표기는 공통 표시/단위 처리 전에 비우고 0, 정상 이름, 원본 응답은 보존한다.
{
 const profile={innerHTML:''};
 const c={window:{},document:{addEventListener(){},getElementById:id=>id==='pmSznProfile'?profile:null},localStorage:{getItem:()=>null}};
 vm.createContext(c);
 vm.runInContext(read('js/core/utils.js')+'\n'+read('js/player/player-menu.js'),c);
 for(const value of [null,undefined,'',' null ','UNDEFINED','NaN',NaN,Infinity]) assert.equal(c.displayText(value,'-'),'-');
 assert.equal(c.displayText(0),'0');assert.equal(c.displayText(false),'false');assert.equal(c.displayText('Null FC'),'Null FC');
 const raw={name:'Null FC',nested:[{name:'null',number:0,flag:false},'undefined'],empty:'',nil:null};
 const before=JSON.stringify(raw),clean=c.normalizeMissingValues(raw);
 assert.equal(clean.nested[0].name,null);assert.equal(clean.nested[0].number,0);assert.equal(clean.nested[0].flag,false);
 assert.equal(clean.nested[1],null);assert.equal(clean.name,'Null FC');assert.equal(clean.empty,'');assert.equal(JSON.stringify(raw),before);
 assert.equal(c.normalizeMissingValues(clean),clean);
 for(const [value,expected] of [[null,null],['null',null],['null cm',null],['undefined',null],['NaN',null],['171cmcm','171cm'],[171,'171cm']]) assert.equal(c.pmFormatBodyMeasurement(value,'cm'),expected);
 const rows=c.pmBuildMatchStatRows({minutes:'null',position:'undefined',rating:'NaN',shotsTotal:0,passesTotal:'null',passesSuccessful:0,passesAccuracy:'undefined',tacklesTotal:'null',tacklesBlocks:0,tacklesInterceptions:'undefined',duelsTotal:0,duelsWon:'null'});
 assert(!/\b(null|undefined|NaN)\b/.test(rows));assert(rows.includes('>0<'));assert(rows.includes('-(0)'));
 c.pmRenderSeasonProfile({name:'Valid player',fullName:'null',age:'undefined',nationality:'null',height:'null cm',weight:'NaN',birth:{date:'null',place:'undefined',country:'null'}},'undefined');
 assert(profile.innerHTML.includes('Valid player'));assert(!/\b(null|undefined|NaN)\b/.test(profile.innerHTML));
 assert(!profile.innerHTML.includes('nullcm'));
 console.log('PASS missing-value normalization: nested API data, immutable source, zero/false/names, units, composite stats and profiles');
}
// 실제 선발·백업 명단에 있는 선수의 미등록·차출 정보는 제외하고, 명단 밖 정보는 유지한다.
{
 const context={};
 vm.runInNewContext(read('js/data/injury-reason.js')+'\n'+read('js/lineup/lineup-data.js')+'\n'+extract('js/lineup/lineup-render.js','getInjuryCategoryRank','/** 미출전 선수'),context);
 for(const side of ['home','away']) for(const reason of ['Off the roster','  OFF THE ROSTER  ','National Team','International duty']){
  const injuries=[1,2,3,0].map(playerId=>({playerId,reason,type:'Missing Fixture'}));
  const data={[side+'Lineup']:{startXi:[{playerId:'1'}],substitutes:[{playerId:2}]},[side+'Injuries']:injuries};
  context.reconcileInjuriesAgainstLineup(data);
  assert.deepEqual(Array.from(data[side+'Injuries'],p=>p.playerId),[3,0]);
  const missing={[side+'Injuries']:injuries};
  context.reconcileInjuriesAgainstLineup(missing);
  assert.equal(missing[side+'Injuries'],injuries);
 }
}
// 기존 설정에 배경 선택이 없으면 새 기본값을 쓰되, 직접 고른 값과 팀 무드 이전은 유지한다.
{
 const source=read('js/settings/settings-popup.js');
 const defaults=source.slice(0,source.indexOf('function isDashboardFullscreen()'));
 const load=extract('js/settings/settings-popup.js','loadSettings','function saveSettings()');
 for(const key of ['current','legacy']) for(const presets of [null,{}, {bgPreset:'charcoal'}, {lightBgPreset:'sky-glass'}, {bgPreset:'team'}, {bgPreset:'off',lightBgPreset:'off'}, {bgImageUrl:'https://example.com/background.jpg'}, {bgImageData:'data:image/png;base64,example'}, {bgPreset:'stadium',lightBgPreset:'stadium-day'}]){
  let stored=presets===null?null:{...presets};let current=key==='current'?stored:null,legacy=key==='legacy'?stored:null;
  const context={SETTINGS_STORAGE_KEY:'current',SETTINGS_LEGACY_STORAGE_KEYS:['legacy'],applyLayoutSettings(){},clampPercent:n=>Number(n),isValidSetting:(category,value)=>value!==undefined,
   localStorage:{getItem:k=>JSON.stringify(k==='obs.settings.v3'?current:legacy),removeItem:k=>{if(k==='obs.settings.v2')legacy=null;}},getSetting:category=>context.state[category],saveSettings:()=>{current={...context.state,_defaults:context.settingsDefaultSnapshot()};return true;}};
  vm.runInNewContext(defaults+';globalThis.state=settingsState;'+load,context);
  const fresh={bgPreset:context.state.bgPreset,lightBgPreset:context.state.lightBgPreset};
  for(let reload=0;reload<2;reload++){
   vm.runInNewContext('Object.assign(settingsState, SETTINGS_DEFAULTS);loadSettings();',context);
   assert.equal(context.state.bgPreset,presets===null?fresh.bgPreset:presets.bgPreset==='team'?'off':presets.bgPreset??fresh.bgPreset);
   assert.equal(context.state.lightBgPreset,presets===null?fresh.lightBgPreset:presets.lightBgPreset??fresh.lightBgPreset);
   if(presets?.bgPreset==='team')assert.equal(context.state.bgTeamDirection,'mood');
   for(const category of ['bgImageUrl','bgImageData'])if(presets?.[category])assert.equal(context.state[category],presets[category]);
  }
 }
}
// 매 배포의 기본값을 저장하고, 저장값이 직전 기본값과 같을 때만 다음 기본값으로 이동한다.
{
 const source=read('js/settings/settings-popup.js');
 const core=source.slice(0,source.indexOf('/**\n * category 하나가 바뀌었을 때'));
 function session(payload) {
  let stored=payload==null?null:JSON.stringify(payload), fail=false;
  const context={console:{warn(){}},fullscreen:false,requestAnimationFrame(){},isSupportedChromaKeyColor:()=>true,
   CustomEvent:class{},document:{dispatchEvent(){},querySelector(){return null;}},
   applyLayoutSettings(){},applySettingSideEffects(){},emitSettingsChange(){},
   localStorage:{getItem(){return stored;},setItem(key,value){if(fail)throw Error('quota');stored=value;},removeItem(){stored=null;}}};
  vm.createContext(context);
  vm.runInContext(core+'\nsyncSettingUi=()=>{};isDashboardFullscreen=()=>fullscreen;isScreenFullscreen=()=>fullscreen;globalThis.values=settingsState;globalThis.defaults=SETTINGS_DEFAULTS;globalThis.fullDefaults=DASHBOARD_FULLSCREEN_DEFAULTS;loadSettings();',context);
  return {context,stored:()=>JSON.parse(stored),fail:value=>{fail=value;}};
 }
 for(const side of ['home','away']) {
  const camera=session({bigLineupPosition:'center-'+side,splitLineup:'off'});
  assert.equal(camera.stored().bigLineupPosition,'center');
  assert.equal(camera.stored().bigLineupDisplay,side);
  const singleSize=camera.context.getSetting('lineupNameSize');
  camera.context.setSetting('bigLineupDisplay','all');
  assert.equal(singleSize,camera.context.getSetting('lineupNameSize'));
  camera.context.setSetting('lineupNameSize',18);
  camera.context.setSetting('bigLineupDisplay',side);
  assert.equal(camera.context.getSetting('lineupNameSize'),18);
  camera.context.setSetting('bigLineupPosition','right');
  camera.context.loadSettings();
  assert.equal(camera.context.getSetting('bigLineupDisplay'),side);
  assert.equal(camera.context.getSetting('lineupNameSize'),18);
  assert.equal(camera.context.getSetting('splitLineup'),'off');
 }
 // 가운데 한 팀은 양쪽 배치와 같은 분할 피치 기본값을 사용한다.
 const one=session(null).context;
 for(const lineup of ['long','short']) for(const lineupHideInitial of ['on','off']) {
  for(const lineupNode of ['number','photo']) for(const lineupShowNumber of ['on','off']) {
   Object.assign(one.values,{lineup,lineupHideInitial,lineupNode,lineupShowNumber,
    splitLineup:'off',bigLineupPosition:'left',bigLineupDisplay:'all'});
   const combined=one.getSetting('lineupNameSize');
   one.values.bigLineupPosition='both';
   const both=one.getSetting('lineupNameSize');
   for(const splitLineup of ['on','off']) for(const bigLineupDisplay of ['home','away']) {
    Object.assign(one.values,{splitLineup,bigLineupPosition:'both',bigLineupDisplay});
    assert.equal(one.getSetting('bigLineupDisplay'),'all');
    assert.equal(one.getSetting('lineupNameSize'),both);
    for(const position of ['left','right','center']) {
     one.values.bigLineupPosition=position;
     assert.equal(one.getSetting('bigLineupDisplay'),bigLineupDisplay);
     const size=one.getSetting('lineupNameSize');
     if(position==='center') assert.equal(size,both);
     else {
      assert(size>combined);
      if(lineup==='long') assert.equal(size,lineupNode==='photo'?13:15);
      else assert.equal(size,16+(lineupHideInitial==='on'?1:0)+(lineupNode==='number'?1:0));
     }
    }
   }
  }
 }
 // 신규 이벤트 배율은 창모드 기본 100%(이력 없는 저장값은 당시 기본값 100과 비교), 다음 기본값으로 차례로 이동한다.
 for(const value of [100,110,125,200]) {
  const s=session({eventSpotlightScale:value});
  assert.equal(s.context.values.eventSpotlightScale,value);
  assert.equal(s.stored()._defaults.eventSpotlightScale,100);
  s.context.defaults.eventSpotlightScale=150;s.context.loadSettings();
  assert.equal(s.context.values.eventSpotlightScale,value===100?150:value);
  s.context.defaults.eventSpotlightScale=175;s.context.loadSettings();
  assert.equal(s.context.values.eventSpotlightScale,value===100?175:value);
 }
 // 125%가 기본이던 버전에서 그대로 둔 값은 창모드 100%로 돌아가고, 전체화면에서는 125%로 보인다.
 const spot=session({eventSpotlightScale:125,_defaults:{eventSpotlightScale:125}});
 assert.equal(spot.context.getSetting('eventSpotlightScale'),100);
 spot.context.fullscreen=true;assert.equal(spot.context.getSetting('eventSpotlightScale'),125);
 spot.context.setSetting('eventSpotlightScale',150);assert.equal(spot.context.getSetting('eventSpotlightScale'),150);
 spot.context.fullscreen=false;assert.equal(spot.context.getSetting('eventSpotlightScale'),100);
 spot.context.setSetting('eventSpotlightScale',110);
 spot.context.fullscreen=true;assert.equal(spot.context.getSetting('eventSpotlightScale'),150);
 spot.context.resetPanelFontSetting('eventSpotlightScale');assert.equal(spot.context.getSetting('eventSpotlightScale'),125);
 spot.context.fullscreen=false;assert.equal(spot.context.getSetting('eventSpotlightScale'),110);
 // 중간 버전을 건너뛰어도 최초 이력이 없는 100은 당시 기본값으로 판별한다.
 const skipped=session({eventSpotlightScale:100});
 skipped.context.defaults.eventSpotlightScale=200;
 const legacy={eventSpotlightScale:100};
 skipped.context.localStorage.setItem('obs.settings.v3',JSON.stringify(legacy));skipped.context.loadSettings();
 assert.equal(skipped.context.values.eventSpotlightScale,200);
 // 기본값 이력이 있는 사용자도 중간 배포를 거치지 않고 최신 기본값으로 바로 이동한다.
 for (const value of [100,110]) {
  const tracked=session(null);tracked.context.setSetting('eventSpotlightScale',value);
  tracked.context.defaults.eventSpotlightScale=200;tracked.context.loadSettings();
  assert.equal(tracked.context.values.eventSpotlightScale,value===100?200:110);
 }
 // 수동 선택 기록 대신 값만 비교하므로 새 기본값과 같아진 값은 그 다음 기본값 변경을 따른다.
 const converged=session(null);converged.context.setSetting('eventSpotlightScale',110);
 converged.context.defaults.eventSpotlightScale=110;converged.context.loadSettings();
 converged.context.defaults.eventSpotlightScale=150;converged.context.loadSettings();
 assert.equal(converged.context.values.eventSpotlightScale,150);
 // 직전 기본값 100과 다른 값은 이후 업데이트에서 유지한다.
 const s=session({eventSpotlightScale:110});
 s.context.setSetting('eventSpotlightScale',110);
 s.context.defaults.eventSpotlightScale=150;s.context.loadSettings();
 assert.equal(s.context.values.eventSpotlightScale,110);
 s.context.resetPanelFontSetting('eventSpotlightScale');
 s.context.defaults.eventSpotlightScale=175;s.context.loadSettings();
 assert.equal(s.context.values.eventSpotlightScale,175);
 // 다른 항목의 저장도 기본값 이력을 보존하며 숫자/선택값/색상에 동일한 규칙을 적용한다.
 const generic=session(null);generic.context.setSetting('scorer','short');
 Object.assign(generic.context.defaults,{bgAlpha:30,lineupShowRating:'off',panelColor:'#112233'});
 generic.context.loadSettings();
 assert.equal(generic.context.values.bgAlpha,30);
 assert.equal(generic.context.values.lineupShowRating,'off');
 assert.equal(generic.context.values.panelColor,'#112233');
 assert.equal(generic.context.values.scorer,'short');
 generic.context.setSetting('bgAlpha',10);
 generic.context.defaults.bgAlpha=40;generic.context.loadSettings();
 assert.equal(generic.context.values.bgAlpha,10);
 // 일반/라이트 모드와 전체화면 기본값은 각각 비교한다.
 const modes=session(null);modes.context.setSetting('panelAlpha',45);
 modes.context.setSetting('uiMode','light');modes.context.setSetting('panelAlpha',25);
 modes.context.defaults.panelAlpha=35;modes.context.defaults.lightPanelAlpha=30;modes.context.loadSettings();
 assert.equal(modes.context.values.panelAlpha,45);assert.equal(modes.context.values.lightPanelAlpha,30);
 // 구버전에서 기본값으로 저장한 크기는 조합을 따르고, 수동값은 새 기본값과 같아도 유지한다.
 const fonts=session({lineupNameSize:12,lineupNameSizeFullscreen:15,_defaults:{lineupNameSize:12,lineupNameSizeFullscreen:15}});
 fonts.context.document.querySelector=selector=>selector==='#page-main-small.active';
 const font=()=>fonts.context.getSetting('lineupNameSize');
 assert.equal(font(),14);
 // 같은 피치에서 이름을 줄이거나 등번호를 라벨 밖으로 옮겨도 기본 글자가 작아지지 않아야 한다.
 const automatic=session(null).context;
 assert.equal(automatic.getSetting('lineupNameSize'),12);
 // 분리 피치에서는 다섯 글자 성이 들어갈 폭이 좁아지며, 대시보드는 분리 설정과 무관하다.
 automatic.setSetting('lineupHideInitial','on');
 automatic.setSetting('lineupNode','number');
 const splitSize=automatic.getSetting('lineupNameSize');
 automatic.setSetting('splitLineup','off');
 assert(automatic.getSetting('lineupNameSize')>splitSize);
 automatic.setSetting('bigLineupPosition','both');
 assert.equal(automatic.getSetting('lineupNameSize'),splitSize);
 automatic.setSetting('bigLineupPosition','left');
 automatic.setSetting('lineupNameSize',17);
 automatic.setSetting('splitLineup','on');
 assert.equal(automatic.getSetting('lineupNameSize'),17);
 automatic.resetPanelFontSetting('lineupNameSize');
 assert.equal(automatic.getSetting('lineupNameSize'),splitSize);
 for(const dashboard of [false,true]) for(const split of ['on','off']) {
  automatic.values.splitLineup=split;
  automatic.document.querySelector=selector=>dashboard && selector==='#page-main-small.active';
  for(const node of ['photo','number']) for(const lineup of ['long','short']) for(const hide of ['off','on']) {
   Object.assign(automatic.values,{lineupNode:node,lineup,lineupHideInitial:hide});
   automatic.fullscreen=false;
   const normal=automatic.getSetting('lineupNameSize');
   for(const fullscreen of [false,true]) {
    automatic.fullscreen=fullscreen;
    const size=()=>automatic.getSetting('lineupNameSize');
    const before=size();
    if(!dashboard) assert.equal(before,normal);
    if(dashboard) {
     automatic.values.splitLineup=split==='on'?'off':'on';
     assert.equal(size(),before);
     automatic.values.splitLineup=split;
     if(fullscreen) assert(before>normal);
    }
    automatic.values.lineup='short';assert(size()>=before);
    const short=size();
    automatic.values.lineupHideInitial='on';
    if(hide==='off') assert(size()>short);
    Object.assign(automatic.values,{lineup,lineupHideInitial:hide,lineupNode:'number'});
    if(node==='photo') assert(size()>before);
    automatic.values.lineupNode=node;
   }
  }
 }
 fonts.context.setSetting('lineupHideInitial','on');assert.equal(font(),16);
 fonts.context.setSetting('lineupNameSize',12);fonts.context.loadSettings();assert.equal(font(),12);
 fonts.context.fullscreen=true;assert.equal(font(),18);
 fonts.context.setSetting('lineupNameSize',18);fonts.context.setSetting('lineup','long');
 fonts.context.loadSettings();assert.equal(font(),18);
 fonts.context.resetPanelFontSetting('lineupNameSize');assert.equal(font(),15);
 fonts.context.fullscreen=false;assert.equal(font(),12);
 const inherited=session({lineupNameSize:19,lineupNameSizeFullscreen:null});
 inherited.context.document.querySelector=selector=>selector==='#page-main-small.active';
 inherited.context.fullscreen=true;assert.equal(inherited.context.getSetting('lineupNameSize'),19);
 // 대시보드 전체화면 경기 스탯은 16px가 기본이고, 일반 화면에서 직접 바꾼 크기는 그대로 이어 쓴다.
 const stats=session(null);
 assert.equal(stats.context.getSetting('statsNameSize'),12);
 stats.context.fullscreen=true;assert.equal(stats.context.getSetting('statsNameSize'),16);
 stats.context.fullscreen=false;stats.context.setSetting('statsNameSize',14);
 stats.context.fullscreen=true;assert.equal(stats.context.getSetting('statsNameSize'),14);
 stats.context.resetPanelFontSetting('statsNameSize');assert.equal(stats.context.getSetting('statsNameSize'),16);
 stats.context.fullscreen=false;assert.equal(stats.context.getSetting('statsNameSize'),14);
 // 저장 실패는 이전 저장값/이력을 지키며, 다음 로드에서 이전을 다시 시도한다.
 const before=s.stored();s.fail(true);s.context.defaults.eventSpotlightScale=200;s.context.loadSettings();
 assert.deepEqual(s.stored(),before);s.fail(false);s.context.loadSettings();
 assert.equal(s.stored().eventSpotlightScale,200);
 console.log('PASS settings default migration: legacy, successive/skipped updates, custom values, resets, modes and save failure');
}
// About 탭 분류와 README의 안내 링크는 about.md의 실제 제목 slug와 맞아야 한다.
{
 const context={};vm.runInNewContext(extract('js/core/init.js','aboutSlug','function buildAboutTabs('),context);
 const markdown=read('guide/about.md');
 // 안내서의 상대 경로 이미지는 같은 배포 폴더 안에 실제로 있어야 합니다.
 const guideRoot=path.resolve(__dirname,'../../guide');
 for(const [,image] of markdown.matchAll(/(?:\]\(|src=")(images\/[^)" ]+)/g)) {
  assert(fs.existsSync(path.join(guideRoot,image)), `missing guide image: ${image}`);
 }
 // 제목 이름을 바꾸면 init.js의 탭 분류도 같이 바꿔야 한다. 분류에 없는 H2는 '문의 / 기타' 탭으로 들어간다.
 const initSource=read('js/core/init.js');
 const otherTabHeadings=new Set(['데이터-및-미디어-출처','문의-및-제안','개발-이야기','월-평균-유지-비용']);
 for(const [,h2] of markdown.matchAll(/^## (.+)$/gm)) {
  const slug=context.aboutSlug(h2.trim());
  if(otherTabHeadings.has(slug)||slug.startsWith('고급-팁')) continue;
  assert(initSource.includes(`'${slug}'`), `About 탭 분류에 없는 제목: ${h2}`);
 }
 const slugs=new Set([...markdown.matchAll(/^#{2,4} (.+)$/gm)].map(([,h])=>h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu,'').replace(/ /g,'-')));
 for(const [,anchor] of read('README.md').matchAll(/guide\/about\.md#([^)\s]+)/g)) {
  assert(slugs.has(decodeURIComponent(anchor)), `README의 about.md 링크 대상 제목이 없습니다: ${anchor}`);
 }
}
// 저장 용량 초과 시 직렬화 크기가 큰 로고부터 하나씩 더 제외합니다.
const persist=extract('js/core/state.js','persist','  /**');
for(const larger of ['home','away'])for(const combined of [false,true]){
 const state={homeLogo:'h',homeLogoManual:'',awayLogo:'a',awayLogoManual:'',score:3};state[larger+'LogoManual']='x'.repeat(100);
 const attempts=[];const c={state,SKEY:'state',boardFixtureId:()=>null,isQuotaError:e=>e.name==='QuotaExceededError',console:{warn(){}},localStorage:{getItem(){return null;},setItem(k,v){const s=JSON.parse(v);attempts.push(s);if(attempts.length< (combined?3:2)){const e=new Error();e.name='QuotaExceededError';throw e;}}}};
 vm.runInNewContext(persist+';persist()',c);assert.equal(attempts[1][larger+'Logo'],'');assert.equal(attempts[1].score,3);assert.equal(state[larger+'LogoManual'].length,100);
 if(combined){assert.equal(attempts[2].homeLogo,'');assert.equal(attempts[2].awayLogo,'');}
}
// 점수판이 여러 개면 선택된 점수판은 SKEY에만, 나머지는 목록에만 저장하고(로고 이중 저장 없음),
// 용량이 모자라면 선택 여부와 관계없이 가장 큰 로고부터 뺍니다. 메모리의 로고는 그대로 둡니다.
{
 const store=new Map();let budget=Infinity;
 const localStorage={getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),setItem(k,v){
  const used=[...store].reduce((sum,[key,value])=>sum+(key===k?0:value.length),0);
  if(used+v.length>budget)throw Object.assign(new Error(),{name:'QuotaExceededError'});store.set(k,v);}};
 const c={console:{warn(){}},$:()=>null,window:{},document:{addEventListener(){}},clampNum:(v,min,max,fallback)=>Number(v)||fallback,expireStalePkState(){},localStorage,MAX_BOARDS:4,queueMicrotask(){}};
 vm.createContext(c);vm.runInContext(read('js/core/state.js')+read('js/core/board-storage.js')+`
  const make=(id,home,away)=>{const s=createBoardState();s.homeLogo=home;s.awayLogo=away;s.homeScore=id;return {id,state:s,poll:{cacheId:String(id)}};};
  const boards=[make(1,'a'.repeat(3000),'b'.repeat(2000)),make(2,'c'.repeat(6000),'d'.repeat(1000))];let picked=0;
  const selectedBoard=()=>boards[picked];const pick=i=>{picked=i;};globalThis.api={boards,pick,persist,SKEY,BOARDS_KEY,readSavedBoards};`,c);
 const {api}=c;const main=()=>JSON.parse(store.get(api.SKEY)),list=()=>JSON.parse(store.get(api.BOARDS_KEY)).boards;
 api.persist();
 assert.equal(main().boardId,1);assert.equal(list()[0].state,undefined);assert.equal(list()[1].state.homeLogo.length,6000);
 assert.equal('boardScale' in list()[1].state,false);assert.equal('noteText' in list()[1].state.colors,false);
 // 선택을 바꾸면 큰 점수판이 자리를 옮길 뿐이므로 용량이 빠듯해도 로고를 빼지 않습니다.
 budget=[...store.values()].join('').length+200;api.pick(1);api.persist();
 assert.equal(main().boardId,2);assert.equal(main().homeLogo.length,6000);assert.equal(list()[0].state.homeLogo.length,3000);
 api.pick(0);budget-=4000;api.persist();
 assert.equal(list()[1].state.homeLogo,'');assert.equal(main().homeLogo.length,3000);assert.equal(main().awayLogo.length,2000);assert.equal(list()[1].state.homeScore,2);
 assert.equal(api.boards[1].state.homeLogo.length,6000);
 // 로고를 모두 빼도 모자라면 선택된 점수판과 목록이 어긋나지 않게 둘 다 이전 값을 유지합니다.
 const saved=[store.get(api.SKEY),store.get(api.BOARDS_KEY)];budget=saved.join('').length;
 api.boards[0].state.homeLogo='';api.boards[0].state.awayLogo='';api.boards[0].state.homeName='새 이름';api.boards[1].state.homeName='x'.repeat(50000);api.persist();
 assert.deepEqual([store.get(api.SKEY),store.get(api.BOARDS_KEY)],saved);
 // 손상되거나 조작된 목록은 유효한 번호와 숫자 경기 ID만 받아들입니다.
 budget=Infinity;store.set(api.BOARDS_KEY,JSON.stringify({boards:[{id:3,fixtureId:'../x',state:{homeScore:1,boardScale:5}},{id:3},{id:9},{id:'1'},null,{id:1,fixtureId:12,state:[]}]}));
 assert.deepEqual(JSON.parse(JSON.stringify(api.readSavedBoards())),[{id:1,fixtureId:'12',state:null},{id:3,fixtureId:null,state:{homeScore:1}}]);
 store.set(api.BOARDS_KEY,'{broken');assert.equal(api.readSavedBoards().length,0);
}
// 닉네임 삭제 표시가 있으면 두 localStorage 맵을 모두 변경하지 않습니다.
const demote=extract('js/player/player-menu.js','demotePromotedNickname','window.demotePromotedNickname');
for(const suppressed of [false,true]){const writes=[];const promoted={'42':suppressed?'!deleted':'n:Player'};const c={PLAYER_NICKNAME_SUPPRESSED:'!deleted',PLAYER_NICKNAME_KEY:'nick',readPromotedNicknames:()=>promoted,writePromotedNicknames:m=>writes.push({...m}),localStorage:{getItem:()=>'{"42":"Nick"}',setItem:(k,v)=>writes.push(JSON.parse(v))}};vm.runInNewContext(demote+';demotePromotedNickname(42)',c);assert.equal(writes.length,suppressed?0:2);if(suppressed)assert.equal(promoted['42'],'!deleted');}
// ID가 0인 자책골은 득점자의 팀으로 집계하고, 숫자 ID 키는 유지합니다.
const c={window:{}};vm.runInNewContext(read('js/lineup/lineup-events.js'),c);
// 경고 한 장 뒤 직접 퇴장과 경고 두 장 뒤 누적 퇴장은 라인업에서도 구분한다.
for (const count of [1,2]) {
 const cards=Array.from({length:count},(_,i)=>({type:'Card',detail:'Yellow Card',playerId:367637,side:'home',elapsed:66+i}));
 cards.push({type:'Card',detail:'Red Card',playerId:367637,side:'home',elapsed:77});
 const info=Array.from(c.lpAggregatePlayerEvents(cards).values())[0];
 assert.equal(info.red.isCumulative,count===2);
 assert.equal(c.lpCardKind(info),count===2?'cumulative':'red');
}
for(const side of ['home','away']){const other=side==='home'?'away':'home';const name='Player';const events=[{type:'Goal',detail:'Own Goal',side,playerId:0,playerName:name},{type:'Goal',detail:'Normal Goal',side,playerId:0,playerName:name},{type:'Goal',detail:'Own Goal',side,playerId:42,playerName:name}];const m=c.window.lpAggregatePlayerEvents(events);assert.equal(m.get(c.window.lpEventPersonKey(0,other,name)).ownGoals.length,1);assert.equal(m.get(c.window.lpEventPersonKey(0,side,name)).goals.length,1);assert.equal(m.get('42').ownGoals.length,1);}
// 저장 예산 이내의 로고 파일은 FileReader로 읽은 원본 데이터 URL을 유지합니다.
const logo=extract('js/theme/theme.js','readLogoFile','  // [이벤트 등록]');
(async()=>{for(const size of [100,1800,1801]){let compressed=0,result;class FileReader{readAsDataURL(){this.result='original';this.onload();}}const c={BG_IMAGE_SAFE_PERSIST_BYTES:1800,FileReader,compressBackgroundImage:async()=>{compressed++;return 'compressed';},file:{type:'image/png',size},cb:v=>result=v};vm.runInNewContext(logo+';readLogoFile(file,cb)',c);await new Promise(r=>setImmediate(r));assert.equal(compressed,size>1800?1:0);assert.equal(result,size>1800?'compressed':'original');}
// Escape의 기본 동작이 취소되면 닫지 않고, 기존 닫기 지연을 유지합니다.
const s=read('js/core/popout.js'),start=s.indexOf("window.addEventListener('keydown', event => {");const listener=s.slice(start,s.indexOf('\n    });',start)+8);let handler,closes=0;vm.runInNewContext(listener,{window:{addEventListener:(t,h)=>handler=h,close:()=>closes++},setTimeout:(cb,delay)=>{assert.equal(delay,50);cb();}});handler({key:'Enter'});handler({key:'Escape',defaultPrevented:true});assert.equal(closes,0);handler({key:'Escape',defaultPrevented:false});assert.equal(closes,1);console.log('PASS quota ordering, suppressed nicknames, own-goal identity, logo budget and Escape handling');})().catch(e=>{console.error(e);process.exitCode=1});
// :has()를 body/html에 직접 걸거나 결과 대상을 *로 두면 요소 하나를 넣고 뺄 때마다 문서 전체의 스타일을 다시 계산한다.
// 이런 상태는 클래스로 표시한다(예: body.schedule-active).
{const cssFiles=fs.readdirSync(path.resolve(__dirname,'../../css'),{recursive:true}).filter(f=>f.endsWith('.css'));assert(cssFiles.length>10);const bad=cssFiles.flatMap(f=>[...read(path.join('css',f)).replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/[^{}]+(?=\{)/g)].flatMap(([sel])=>/(?:^|[\s,])(?:body|html|:root)[^\s>+~]*:has\(/.test(sel)||/:has\((?:[^()]|\([^()]*\))*\)[^,]*[\s>+~]\*\s*(?:,|$)/.test(sel)?[`${f}: ${sel.trim()}`]:[]));assert.deepEqual(bad,[]);}
