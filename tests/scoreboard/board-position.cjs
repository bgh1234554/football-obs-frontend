const { pageDelay } = require('../helpers');
const { fsmTestThemes } = require('../fsm-themes');
﻿const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost') return route.abort();
      const file = path.join(root, url.pathname === '/' ? 'overlay_dashboard.html' : decodeURIComponent(url.pathname));
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(file), contentType: {
        '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
        '.ttf': 'font/ttf', '.woff': 'font/woff'
      }[path.extname(file)] || 'application/octet-stream' });
    });
    await page.goto('http://localhost/');

    for (const theme of fsmTestThemes()) {
      await page.evaluate(theme=>applyTheme(theme,null),theme);
      await page.waitForFunction(()=>!pendingThemeLink);
      for(const scale of [50,75,100]) for(const position of ['left','center','right']) for(const home of ['',"12' Home player"]) for(const away of ['',"65' Away player"]) for(const enabled of [true,false]) {
        const r=await page.evaluate(({scale,position,home,away,enabled})=>{
          state.boardPosition=position; state.boardScale=scale; state.notes={home,away}; state.noteEnabled=enabled; state.manualMode=false;
          render(); fsmBoardRender();
          const board=document.getElementById('board').getBoundingClientRect();
          const wrap=document.getElementById('boardStageWrap').getBoundingClientRect();
          const boxes=['homeNoteSide','awayNoteSide'].map(id=>document.getElementById(id)).filter(n=>enabled&&n.offsetWidth).map(n=>n.getBoundingClientRect());
          return {left:Math.min(board.left,...boxes.map(b=>b.left)),right:Math.max(board.right,...boxes.map(b=>b.right)),wl:wrap.left,wr:wrap.right};
        },{scale,position,home,away,enabled});
        if(position!=='center') {assert(r.left>=r.wl+7,JSON.stringify({theme,scale,position,home,away,enabled,r}));assert(r.right<=r.wr-7,JSON.stringify({theme,scale,position,home,away,enabled,r}));}
      }
      console.log('PASS position matrix',theme);
    }

    for (const position of ['left','right']) {
      await page.evaluate(position=>{state.boardPosition=position;state.boardScale=75;state.noteEnabled=true;state.notes={home:'',away:''};render();fsmBoardRender();},position);
      await pageDelay(page, 300);
      const original=await page.evaluate(()=>document.getElementById('board').getBoundingClientRect().left);
      const side=position==='left'?'home':'away';
      await page.evaluate(side=>{state.notes[side]="12' New scorer";render();flashNote(side);},side);
      assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.flash-update')].map(node=>node.id)),[side+'NoteSide'],'점수판 자리가 옮겨져도 바뀐 득점자 박스만 깜빡인다');
      await page.evaluate(()=>{document.querySelectorAll('.flash-update').forEach(node=>node.classList.remove('flash-update')); const input=document.getElementById('noteOn');input.checked=false;input.dispatchEvent(new Event('change'));fsmBoardRender();});
      const restored=await page.evaluate(()=>document.getElementById('board').getBoundingClientRect().left);
      assert(Math.abs(original-restored)<1,'Hide notes restores selected edge');
      const menu=await page.evaluate(()=>document.querySelector('.float-hamburger').getBoundingClientRect().left);
      assert(position==='left'?menu>1800:menu<20,'Menu uses opposite edge');
    }


    for (const position of ['left','right']) {
      const r=await page.evaluate(position=>{
        state.boardPosition=position;state.boardScale=75;state.manualMode=false;state.noteEnabled=true;state.noteFontSize=40;
        const side=position==='left'?'home':'away';
        state.notes={home:'',away:''};state.notes[side]=Array.from({length:8},(_,i)=>`${i+1}' Long scorer name`).join('\n');
        render();fsmBoardRender();
        const note=document.getElementById(side+'Note');
        const small=parseFloat(getComputedStyle(note).fontSize);
        const scale=Number(getComputedStyle(document.getElementById('boardStageInner')).zoom);
        state.notes[side]="12' A";render();fsmBoardRender();
        return {small,large:parseFloat(getComputedStyle(note).fontSize),scale,setting:state.noteFontSize};
      },position);
      assert(r.small<r.large,'Fewer scorers restores text size');
      assert.equal(r.setting,40,'Configured text size stays unchanged');
      assert(Math.abs(r.scale-.75)<.001,'Many scorers never shrink the board');
    }

    for (const position of ['left','right']) {
      const sizes=await page.evaluate(position=>{
        state.boardPosition=position;state.boardScale=75;state.noteFontSize=20;state.manualMode=false;
        const side=position==='left'?'home':'away';state.notes={home:'',away:''};
        state.notes[side]="12' Moderately long player name";render();fsmBoardRender();
        const note=document.getElementById(side+'Note');
        const normal=parseFloat(getComputedStyle(note).fontSize);
        state.notes[side]="12' "+'Extremely long scorer name '.repeat(5);render();fsmBoardRender();
        const reduced=parseFloat(getComputedStyle(note).fontSize);
        state.notes[side]="12' Moderately long player name";render();fsmBoardRender();
        return {normal,reduced,restored:parseFloat(getComputedStyle(note).fontSize)};
      },position);
      assert.equal(sizes.normal,20,'Ordinary inward movement preserves text size');
      assert(sizes.reduced<sizes.normal,'Only excessive central movement shrinks text');
      assert.equal(sizes.restored,20,'Returning below threshold restores text size');
    }
    await page.evaluate(()=>{state.noteFontSize=18;});
    for (const width of [1280,720,360]) {
      await page.setViewportSize({width,height:900});
      for (const position of ['left','center','right']) {
        await page.evaluate(position=>{state.boardPosition=position;state.boardScale=25;state.manualMode=true;state.noteEnabled=true;state.notes={home:"12' Home player with a very long name",away:"65' Away player with a very long name"};render();fsmBoardRender();},position);
        await pageDelay(page, 300);
        const r=await page.evaluate(()=>{
          const wrap=document.getElementById('boardStageWrap').getBoundingClientRect();
          const boxes=['board','homeNoteSide','awayNoteSide'].map(id=>document.getElementById(id).getBoundingClientRect());
          return {left:Math.min(...boxes.map(r=>r.left)),right:Math.max(...boxes.map(r=>r.right)),wl:wrap.left,wr:wrap.right,scale:Number(getComputedStyle(document.getElementById('boardStageInner')).zoom)};
        });
        assert(Math.abs(r.scale-.25)<.001,'Board scale stays unchanged');
        assert(r.left>=r.wl+7&&r.right<=r.wr-7,'Resize keeps group in bounds');
      }
    }
    await page.setViewportSize({width:1920,height:1080});
    // 벨기에 띠의 1px 흰 테두리: 배율마다 위·아래 선이 반 픽셀에 걸려 한쪽만 얇아지지 않게 세로 미세 이동(render.js boardPixelSnapShiftY).
    // 75%는 띠 높이가 화면 정수 px라 두 경계 모두 화면 픽셀에 맞고, 다른 테마는 세로 이동이 없어야 한다.
    await page.evaluate(()=>{state.boardPosition='center';state.notes={home:'',away:''};render();applyTheme('belgian',null);});
    await page.waitForFunction(()=>!pendingThemeLink);
    for (const pct of [75,70,80,90,100]) {
      const r=await page.evaluate(pct=>{state.boardScale=pct;applyBoardScale(pct);
        const m=document.querySelector('.scoreboard-main').getBoundingClientRect();
        return {top:m.top,bottom:m.bottom,shiftY:Number(document.getElementById('boardStageInner').dataset.positionShiftY)};},pct);
      assert(Math.abs(r.shiftY)<1,`belgian ${pct}% shift stays under one pixel ${JSON.stringify(r)}`);
      if (pct===75||pct===100) {
        assert(Math.abs(r.top-Math.round(r.top))<.01&&Math.abs(r.bottom-Math.round(r.bottom))<.01,`belgian ${pct}% strip edges on pixels ${JSON.stringify(r)}`);
      }
    }
    await page.evaluate(()=>{applyTheme('pl',null);});
    await page.waitForFunction(()=>!pendingThemeLink);
    assert.equal(await page.evaluate(()=>{state.boardScale=75;applyBoardScale(75);return Number(document.getElementById('boardStageInner').dataset.positionShiftY);}),0,'other themes have no vertical shift');
    console.log('PASS belgian outline pixel snap');
    await page.selectOption('#boardPosition','left',{force:true});
    await page.reload();
    await page.waitForFunction(()=>document.body.dataset.boardPosition==='left');
    assert.equal(await page.inputValue('#boardPosition'),'left');
    // 설정 창 버튼도 같은 값을 표시하고, 메뉴는 햄버거 버튼이 있는 쪽에서 열립니다.
    const menuSide=await page.evaluate(async()=>{
      const active=()=>[...document.querySelectorAll('[data-board-position-value]')].filter(b=>b.classList.contains('is-active')).map(b=>b.dataset.boardPositionValue);
      const before=active();document.getElementById('tabsBar').click();await new Promise(r=>setTimeout(r,400));
      const nav=document.getElementById('sidebarNav').getBoundingClientRect(),button=document.getElementById('tabsBar').getBoundingClientRect();
      document.getElementById('sidebarClose').click();
      document.querySelector('[data-board-position-value="center"]').click();
      return {before,after:active(),select:document.getElementById('boardPosition').value,navRight:nav.right,buttonRight:button.right,width:innerWidth};
    });
    assert.deepEqual(menuSide.before,['left']);
    assert(Math.abs(menuSide.navRight-menuSide.width)<1&&menuSide.buttonRight>menuSide.width/2,JSON.stringify(menuSide));
    assert.deepEqual([menuSide.after,menuSide.select],[['center'],'center']);
    await page.evaluate(()=>document.querySelector('[data-board-position-value="left"]').click());
    await page.evaluate(()=>{state.noteEnabled=true;state.notes={home:"12' Home scorer",away:"65' Away scorer"};render();fsmBoardRender();});
    await pageDelay(page, 300);
    console.log('PASS whole-board flash');
    // 터치 전술판은 배율이 0.8 x 0.7처럼 소수로 길어진다. 그때도 교체 장수 점수판을 끝없이 다시 그리지 않는다.
    const renders=await page.evaluate(()=>{
      const original=window.fsmBoardRender;let count=0;
      window.fsmBoardRender=(...args)=>{if(++count>20)throw new Error('endless board render');return original(...args);};
      try{setSetting('scoreboardSubs','on');state.manualMode=false;state.subsLinked=true;state.subsHome=3;state.subsAway=2;
        const visible=fsmSubsVisible();state.boardScale=80;document.body.classList.add('tactics-active','td-touch-board');
        applyBoardScale(80);return {visible,count};}
      finally{window.fsmBoardRender=original;document.body.classList.remove('tactics-active','td-touch-board');state.boardScale=75;applyBoardScale(75);}
    });
    assert(renders.visible&&renders.count<=20,JSON.stringify(renders));

    // 점수판 여러 개(Iter 12 D-5a): 직접 정한 배율은 그대로 두고 최대 두 줄(윗줄 절반 올림)로 나누며, 서로 겹치거나 화면을 넘지 않는다.
    await page.evaluate(()=>{state.boardPosition='center';state.noteFontSize=18;render();});
    const themes=['pl','bundesliga','jleague','cl'];
    const layout=()=>page.evaluate(async()=>{
      for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
      const wrap=boardStageWrap.getBoundingClientRect();
      return {wrap:{left:wrap.left,right:wrap.right,height:wrap.height},units:stagedBoards().map(board=>{
        const nodes=['board','homeNoteSide','awayNoteSide'].map(part=>boardPartIn(board.root,part)).filter(node=>node.offsetWidth&&getComputedStyle(node).display!=='none');
        const rects=nodes.map(node=>node.getBoundingClientRect());
        return {row:Number(board.root.dataset.boardRow),zoom:Number(getComputedStyle(board.root).zoom),left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),
          top:rects[0].top,bottom:rects[0].bottom,font:parseFloat(getComputedStyle(boardPartIn(board.root,'homeNote')).fontSize)};})};
    });
    const settle=async()=>{
      await page.waitForFunction(()=>boards.every(board=>!board.theme.pendingLink)&&!noteTransitionWaits.size&&
        stagedBoards().every(({root})=>!root.getAnimations({subtree:true}).some(anim=>anim instanceof CSSTransition)));
      return layout();
    };
    const singleHeight=(await settle()).wrap.height;
    for (const count of [2,3,4]) {
      await page.evaluate(({count,themes})=>{
        while(boards.length<count)addBoard(createBoardRoot());
        // 경기나 수동 입력이 없는 점수판은 빈 자리가 되므로 경기가 있는 것처럼 표시한다.
        boards.forEach((board,index)=>{board.poll.cacheId=String(index+1);});
        boards.forEach((board,index)=>withBoard(board,()=>{
          state.homeName='홈 팀 '+(index+1);state.awayName='원정';state.notes={home:"12' 홈 득점자",away:"65' 원정 득점자"};
          applyTheme(themes[index],null);render();
        }));
      },{count,themes});
      assert.equal(await page.evaluate(()=>document.querySelectorAll('#board').length),1,'추가한 점수판에는 ID가 없다');
      for (const scale of [50,85]) for (const position of ['left','center','right']) {
        await page.evaluate(({scale,position})=>{state.boardScalePinned={windowed:true,fullscreen:true};state.boardScale=scale;state.boardPosition=position;applyBoardScale(scale);render();},{scale,position});
        const r=await settle(),label=JSON.stringify({count,scale,position,r});
        const rows=[0,1].map(row=>r.units.filter(unit=>unit.row===row));
        assert(r.units.every(unit=>Math.abs(unit.zoom-scale/100)<.001),`직접 정한 배율은 여러 개여도 그대로다 ${label}`);
        if(rows[1].length)assert.equal(rows[0].length,Math.ceil(count/2),`윗줄에 절반을 둔다 ${label}`);
        for(const row of rows)row.forEach((unit,index)=>{
          assert(unit.left>=r.wrap.left+7&&unit.right<=r.wrap.right-7,`화면 안에 있다 ${label}`);
          if(index)assert(unit.left>row[index-1].right,`같은 줄에서 겹치지 않는다 ${label}`);
        });
        if(rows[1].length)assert(Math.min(...rows[1].map(unit=>unit.top))>Math.max(...rows[0].map(unit=>unit.bottom)),`두 줄이 겹치지 않는다 ${label}`);
      }
      // 수동 모드의 빈 득점자 칸 최소 폭까지 넣어도 넘지 않고, 같은 줄에서 득점자가 많은 쪽이 남는 폭을 쓴다.
      if(count===4){
        const crowd=async(manual,away)=>{
          await page.evaluate(({manual,away})=>{
            const many=Array.from({length:5},(_,index)=>`${index+10}' 이름이 긴 득점자 선수`).join('\n');
            boards.forEach((board,index)=>withBoard(board,()=>{state.manualMode=manual;state.homeName='이름이 긴 홈 팀';state.notes=index%2?{home:'',away}:{home:many,away:many};render();}));
          },{manual,away});
          const r=await settle();
          for(const unit of r.units)assert(unit.left>=r.wrap.left-1&&unit.right<=r.wrap.right+1,`득점자가 많아도 화면 안에 있다 ${JSON.stringify({manual,away,r})}`);
          return r.units[0].font;
        };
        await page.evaluate(()=>{state.boardScale=85;state.boardPosition='center';applyBoardScale(85);});
        await crowd(true,"65' 원정");
        const alone=await crowd(false,''),shared=await crowd(false,Array.from({length:5},(_,index)=>`${index+10}' 이름이 긴 득점자 선수`).join('\n'));
        assert(alone>shared,`옆 점수판에 득점자가 없으면 더 크게 표시한다 ${alone} ${shared}`);
        await page.evaluate(()=>boards.forEach((board,index)=>withBoard(board,()=>{state.homeName='홈 팀 '+(index+1);state.notes={home:"12' 홈 득점자",away:"65' 원정 득점자"};render();})));
      }
      // 배율을 직접 정하지 않았으면 두 경기가 한 줄에 들어가는 가장 큰 배율로 줄인다. 득점자 글자는 점수판과 같은 비율로 줄되 화면에서 읽히는 최소 크기를 지키고, 최소 배율에도 안 들어가면 두 줄로 놓는다.
      if(count===2){
        const pair=async length=>{
          await page.evaluate(length=>boards.forEach(board=>withBoard(board,()=>{
            state.manualMode=true;state.homeName=state.awayName='팀 이름';state.notes={home:`12' ${'가'.repeat(length)}\n13' 나`,away:"65' 득점자"};render();
          })),length);
          return settle();
        };
        const zooms=r=>r.units.map(unit=>Math.round(unit.zoom*100)),rowsOf=r=>r.units.map(unit=>unit.row);
        await page.evaluate(()=>{state.boardPosition='center';resetBoardScale();});
        const [max,BOARD_SCALE_MIN,minText]=await page.evaluate(()=>[state.boardScale,window.eval('BOARD_SCALE_MIN'),window.eval('NOTE_MIN_SCREEN_PX')]);
        let r=await pair(1);
        assert.deepEqual([zooms(r),rowsOf(r)],[[max,max],[0,0]],'들어가면 기본 배율을 쓴다');
        let previous=max;
        for(const length of [20,30]){
          r=await pair(length);const [zoom,other]=zooms(r),label=JSON.stringify({length,r});
          assert(zoom===other&&zoom<previous&&zoom>=BOARD_SCALE_MIN,`이름이 길수록 배율을 낮춘다 ${label}`);
          assert(r.units.every(unit=>unit.row===0&&Math.abs(unit.font*unit.zoom-Math.max(18*unit.zoom,minText))<.1),`한 줄이고 득점자 글자는 점수판과 같은 비율이되 최소 크기를 지킨다 ${label}`);
          assert(r.units[0].left>=r.wrap.left+7&&r.units[1].right<=r.wrap.right-7&&r.units[1].left>r.units[0].right,`한 줄 안에서 겹치지 않는다 ${label}`);
          previous=zoom;
        }
        const offset=await page.evaluate(()=>{
          const middle=node=>{const r=node.getBoundingClientRect();return (r.top+r.bottom)/2;};
          return middle(boardPartIn(boards[1].root,'awayNote').querySelector('.note-row'))-middle(boardPartIn(boards[1].root,'board').querySelector('.scoreboard-main'));
        });
        assert(Math.abs(offset)<2,`한 줄 득점자는 점수판 띠의 세로 가운데에 온다 ${offset}`);
        // 슬라이더로 정한 배율은 두 줄이 되어도 지키고, 초기화하면 한 줄에 들어가는 배율로 돌아온다.
        await page.evaluate(()=>{boardScaleRange.value='100';boardScaleRange.dispatchEvent(new Event('input',{bubbles:true}));boardScaleRange.dispatchEvent(new Event('change',{bubbles:true}));});
        r=await settle();assert.deepEqual([zooms(r),rowsOf(r)],[[100,100],[0,1]],JSON.stringify(r));
        await page.evaluate(()=>resetBoardScale());
        r=await settle();assert.deepEqual([zooms(r),rowsOf(r)],[[previous,previous],[0,0]],JSON.stringify(r));
        // 교체 점을 표시하면 배율을 바꿀 때 점수판도 다시 그린다. 그 안에서 배율을 또 정해 끝없이 되풀이하지 않아야 한다.
        const redraws=await page.evaluate(async()=>{
          // 다시 그릴 때마다 필요한 폭이 달라지는 경우(배율에 따른 반올림 차이)를 크게 흉내 낸다.
          setSetting('scoreboardSubs','on');
          boards.forEach(board=>withBoard(board,()=>{state.manualMode=false;state.subsLinked=true;state.notes={home:"12' 가",away:"65' 득점자"};render();}));
          for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
          let draws=0;const draw=fsmBoardRender;
          window.fsmBoardRender=()=>{if(++draws>200)throw new Error('점수판을 끝없이 다시 그림');state.notes={home:`12' ${'가'.repeat(draws%2?34:24)}`,away:"65' 득점자"};draw();};
          boardStageWrap.style.maxWidth='1700px';reapplyBoardScale();
          for(let i=0;i<6;i++)await new Promise(requestAnimationFrame);
          boardStageWrap.style.maxWidth='';
          state.notes={home:`12' ${'가'.repeat(30)}`,away:"65' 득점자"};render();
          for(let i=0;i<6;i++)await new Promise(requestAnimationFrame);
          const visible=fsmSubsVisible();window.fsmBoardRender=draw;setSetting('scoreboardSubs','off');boards.forEach(board=>{board.state.subsLinked=false;});
          return {visible,draws};
        });
        assert(redraws.visible&&redraws.draws>0,JSON.stringify(redraws));
        r=await pair(200);
        assert.deepEqual([zooms(r),rowsOf(r)],[[BOARD_SCALE_MIN,BOARD_SCALE_MIN],[0,1]],`두 줄도 최소 배율에 안 들어가면 최소 배율로 둔다 ${JSON.stringify(r)}`);
        await page.evaluate(()=>boards.forEach((board,index)=>withBoard(board,()=>{state.manualMode=false;state.homeName='홈 팀 '+(index+1);state.awayName='원정';state.notes={home:"12' 홈 득점자",away:"65' 원정 득점자"};render();})));
      }
      // 세 경기도 배율을 줄여서라도 한 줄에 놓고, 득점자가 늘어 최소 배율에도 안 들어가면 같은 배율의 두 줄로 나눴다가 줄면 한 줄로 돌아온다.
      if(count===3){
        const trio=async(name,notes)=>{
          await page.evaluate(({name,notes})=>boards.forEach(board=>withBoard(board,()=>{state.manualMode=true;state.homeName=state.awayName=name;state.notes={home:notes,away:''};render();})),{name,notes});
          const r=await settle();return {r,zooms:[...new Set(r.units.map(unit=>unit.zoom))],rows:r.units.map(unit=>unit.row)};
        };
        await page.evaluate(()=>{state.boardPosition='center';state.boardScale=100;resetBoardScale();state.boardScale=100;reapplyBoardScale();});
        const one=await trio('팀 이름','');
        assert(one.zooms.length===1&&one.zooms[0]<1&&one.zooms[0]>=.6,JSON.stringify(one));assert.deepEqual(one.rows,[0,0,0],JSON.stringify(one));
        const two=await trio('팀 이름',`12' ${'가'.repeat(30)}`);
        assert(two.zooms.length===1&&two.zooms[0]>=.6,JSON.stringify(two));assert.deepEqual(two.rows,[0,0,1],JSON.stringify(two));
        assert.deepEqual((await trio('팀 이름','')).rows,[0,0,0]);
        // 팀 이름은 자리가 남아도 짧은 이름을 쓴다. 최소 배율에도 한 줄에 안 들어가면 득점자도 짧은 이름을 쓰고, 그래도 안 되면 같은 배율의 두 줄로 놓는다. 저장된 이름은 그대로다.
        const named=async(long,scorerLong,scorerShort)=>{
          await page.evaluate(([long,scorerLong,scorerShort])=>boards.forEach((board,index)=>withBoard(board,()=>{
            state.manualMode=false;
            board.poll.data={matchInfo:{fixtureId:index+1,status:'1H',elapsed:20,homeTeamId:index*2+1,awayTeamId:index*2+2,homeTeamName:long,awayTeamName:long,homeTeamNameShort:'짧은',awayTeamNameShort:'짧은',homeScore:0,awayScore:0},
              events:scorerLong?[{elapsed:12,side:'home',type:'Goal',detail:'Normal Goal',playerId:9000+index,playerName:scorerShort,playerNameKoLong:scorerLong}]:[]};
            applyFixtureToState(board.poll.data,{resetRunning:false});
          })),[long,scorerLong,scorerShort]);
          const r=await settle(),text=await page.evaluate(()=>({team:boards.map(board=>boardPartIn(board.root,'homeName').textContent.trim()),
            note:boards.map(board=>boardPartIn(board.root,'homeNote').textContent.trim()),px:boards.map(board=>{const node=boardPartIn(board.root,'homeNote');return parseFloat(getComputedStyle(node).fontSize)*Number(getComputedStyle(board.root).zoom);}),saved:boards.map(board=>[board.state.homeName,board.state.notes.home])}));
          return {zooms:[...new Set(r.units.map(unit=>unit.zoom))],rows:r.units.map(unit=>unit.row),inside:r.units.every(unit=>unit.left>=r.wrap.left+7&&unit.right<=r.wrap.right-7),...text,margins:[Math.min(...r.units.map(unit=>unit.left))-r.wrap.left,r.wrap.right-Math.max(...r.units.map(unit=>unit.right))]};
        };
        const longTeam='이름이 아주 길고 긴 축구 팀',longScorer='아주'.repeat(20);
        for(const [args,rows,team,note] of [
          [['팀 이름'],[0,0,0],'짧은',''],
          [[longTeam],[0,0,0],'짧은',''],
          [[longTeam,longScorer,'득점자'],[0,0,0],'짧은',"12' 득점자"],
          [[longTeam,'아주 긴 이름의 득점자 선수와 친구들','아주'.repeat(30)],[0,0,1],null,null],
          [['팀 이름'],[0,0,0],'짧은',''],
        ]){
          const r=await named(...args),label=JSON.stringify({args,r});
          assert.deepEqual(r.rows,rows,label);assert(r.zooms.length===1&&r.zooms[0]>=.6&&r.inside,label);
          if(team!==null)assert(r.team.every(text=>text===team)&&r.note.every(text=>note?text.startsWith(note):!text),label);
          assert(r.saved.every(([name,scorers])=>name===args[0]&&(!args[1]||scorers.includes(args[1]))),label);
          if(!rows.includes(1))assert(Math.abs(r.margins[0]-r.margins[1])<=2,`한 줄이면 양 끝 여백이 같다 ${label}`);
        }
        // 자동으로 줄인 이름은 메뉴 토글이 OFF로 보이고, 켜면 풀네임을 지키며 초기화하면 다시 줄인다.
        const longNames=async()=>{await settle();return page.evaluate(()=>[!isBoardNameLong('teamName'),!isBoardNameLong('scorer'),
          boardPartIn(boards[0].root,'homeName').textContent.trim(),boardPartIn(boards[0].root,'homeNote').querySelector('.note-line').getAttribute('aria-label').slice(4)]);};
        await named(longTeam,longScorer,'득점자');
        assert.deepEqual(await longNames(),[true,true,'짧은','득점자']);
        await page.evaluate(()=>setBoardLongName('scorer',true));
        assert.deepEqual((await longNames()).filter((_,i)=>i%2),[false,longScorer]);
        await page.evaluate(()=>setBoardLongName('teamName',true));
        assert.deepEqual(await longNames(),[false,false,longTeam,longScorer]);
        await page.evaluate(()=>resetBoardScale());
        assert.deepEqual(await longNames(),[true,true,'짧은','득점자']);
        // 메뉴 스위치는 공통 설정을 바꾸지 않고 메뉴를 연 점수판의 이름만 바꾸며, 저장 후에도 점수판별로 남는다.
        for(const setting of ['long','short']){
          const own=await page.evaluate(async setting=>{
            for(const category of ['teamName','scorer'])setSetting(category,setting);
            const toggle=(index,category)=>withBoard(boards[index],()=>{const row=createBoardNameRow(category);document.body.append(row);row.querySelector('input').click();row.remove();});
            const settle=async()=>{for(let i=0;i<6;i++)await new Promise(requestAnimationFrame);};
            const shown=()=>boards.map(({root})=>[boardPartIn(root,'homeName').textContent.trim(),boardPartIn(root,'homeNote').querySelector('.note-line').getAttribute('aria-label').slice(4)]);
            await settle();
            toggle(1,'teamName');toggle(1,'scorer');await settle();
            const on=shown(),saved=JSON.parse(localStorage.getItem(BOARDS_KEY)).boards.map(board=>board.state?.boardLongNames?.teamName??null);
            toggle(1,'teamName');toggle(1,'scorer');await settle();
            return {on,off:shown()[1],saved,settings:[getSetting('teamName'),getSetting('scorer')]};
          },setting);
          assert.deepEqual(own,{on:[['짧은','득점자'],[longTeam,longScorer],['짧은','득점자']],off:['짧은','득점자'],saved:[null,true,false],settings:[setting,setting]});
          await page.evaluate(()=>resetBoardScale());
        }
        await page.evaluate(()=>{for(const category of ['teamName','scorer'])setSetting(category,'long');});
        // Shift+클릭이면 점수판별 ON/OFF가 모든 점수판에 적용되고, 그냥 클릭하면 그 점수판만 바뀐다.
        const flags=()=>page.evaluate(()=>boards.map(({state})=>[state.boardLongNames.teamName,state.noteEnabled,state.clockAuto]));
        await page.evaluate(()=>{
          const box=document.createElement('div');box.id='shiftRows';box.style.cssText='position:fixed;left:0;bottom:0;z-index:999999;background:#fff';
          box.append(createBoardNameRow('teamName'),createNoteVisibleRow(),createClockAutoToggle());document.body.append(box);
        });
        const rowSwitch=index=>page.locator('#shiftRows .sp-switch').nth(index);
        for(const index of [0,1,2])await rowSwitch(index).click({modifiers:['Shift']});
        assert.deepEqual(await flags(),Array(3).fill([true,false,true]));
        await rowSwitch(0).click();await rowSwitch(2).click();
        assert.deepEqual(await flags(),[['short',false,false],[true,false,true],[true,false,true]]);
        await rowSwitch(2).click();await rowSwitch(2).click({modifiers:['Shift']});
        await page.evaluate(()=>{document.getElementById('shiftRows').remove();boardEditing.undo();resetBoardScale();});
        assert.deepEqual(await flags(),Array(3).fill([false,true,false]));
        assert.deepEqual(await longNames(),[true,true,'짧은','득점자']);
        // 득점자 이름이 조금씩 길어지면 글자를 먼저 작게 하고, 그다음 짧은 이름, 두 줄 순서로 넘어간다.
        const steps=[];
        for(let length=2;length<=60;length+=2){
          const r=await named(longTeam,'가'.repeat(length),'나'.repeat(Math.ceil(length/2)));
          const step=r.rows.includes(1)?3:r.note[0].includes('나')?2:Math.min(...r.px)<12.9?1:0;
          assert(r.inside&&(step===3||Math.min(...r.px)>=11.9),JSON.stringify({length,r}));
          if(steps.at(-1)!==step)steps.push(step);
          if(step===3)break;
        }
        assert.deepEqual(steps,[0,1,2,3],'글자 작게, 짧은 이름, 두 줄 순서');
        await page.evaluate(()=>boards.forEach(board=>{board.poll.data=null;}));
        await page.evaluate(()=>boards.forEach((board,index)=>withBoard(board,()=>{state.manualMode=false;state.homeName='홈 팀 '+(index+1);state.awayName='원정';state.notes={home:"12' 홈 득점자",away:"65' 원정 득점자"};render();})));
      }
      console.log('PASS multi board layout',count);
    }
    // 공통 설정은 모든 점수판에, 팀 이름과 득점자 박스 표시는 그 점수판에만 적용된다. 선택을 바꾸면 테마 탭 입력이 따라간다.
    const shared=await page.evaluate(async()=>{
      state.noteEnabled=false;state.homeName='선택된 팀';render();
      for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
      state.radiusMode='sharp';
      const hidden=stagedBoards().map(({root})=>['homeNoteSide','awayNoteSide'].every(part=>getComputedStyle(boardPartIn(root,part)).display==='none'));
      const names=stagedBoards().map(({root})=>boardPartIn(root,'homeName').textContent.trim());
      boards[1].state.colors.homeBg='#123456';selectBoard(1);
      const input=el.inHomeBg?.value;selectBoard(0);
      withBoard(boards[1],render);
      return {hidden,names,input,noteOn:el.noteOn.checked,common:boards.every(board=>board.state.radiusMode==='sharp')};
    });
    assert.deepEqual([shared.hidden,shared.common],[[true,false,false,false],true]);
    assert.deepEqual(shared.names,['선택된 팀','홈 팀 2','홈 팀 3','홈 팀 4']);
    assert.equal(shared.input,'#123456');
    assert.equal(shared.noteOn,false,'다른 점수판을 다시 그려도 선택된 점수판의 득점자 표시 스위치는 그대로다');
    // 하나로 돌아오면 원래 배치와 높이가 된다.
    await page.evaluate(()=>{boards.splice(1).forEach(board=>board.root.remove());document.dispatchEvent(new CustomEvent('boards:change'));
      state.noteEnabled=true;state.boardScale=75;state.boardPosition='left';applyBoardScale(75);render();});
    const restoredHeight=(await settle()).wrap.height;
    assert(Math.abs(restoredHeight-singleHeight)<.5,`하나로 돌아오면 높이도 돌아온다 ${singleHeight} ${restoredHeight}`);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
