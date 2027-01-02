import {mixColor,rimFor,deepen} from './scene-colors.js';
// 중앙의 440 x 56 영역에서 모든 장면을 같은 진행률로 그린다. 정지하거나 뒤로 돌려도 같은 장면을 재현한다.
let ctx;
const pi = Math.PI, tau = pi*2, {sin,cos} = Math;
const ramp = (t,a,b) => Math.min(1,Math.max(0,(t-a)/(b-a)));
const ease = (t,a,b) => {const v=ramp(t,a,b);return v*v*(3-2*v)};
const noise = n => {const x=sin(n*79.27+1)*43758.545;return x-Math.floor(x)};
function group(x,y,sx,sy,draw){
  ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);draw();ctx.restore();
}
function rect(color,x,y,w,h){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function disc(color,x,y,r){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()}
const paths = new Map();
function path(color,d){
  if(!paths.has(d))paths.set(d,new Path2D(d));
  ctx.fillStyle=color;ctx.fill(paths.get(d));
}
function stroke(color,w,x,y,xx,yy){
  ctx.lineWidth=w;ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(xx,yy);ctx.stroke();
}
// 점수판 팀명에서 서체와 굵기를 가져오고 장면마다 달라지는 기준선은 실제 글자 높이로 맞춘다.
// 소품 안에 들어가는 문구는 goalFont, 바탕에 바로 놓이는 GOAL은 팀명과 비슷한 크기로 보이는 openFont를 쓴다.
let goalFont,openFont;
const metrics=document.createElement('canvas').getContext('2d');
function useTeamFont(label,height,unit){
  const css=getComputedStyle(label);
  const font=size=>css.fontStyle+' '+css.fontWeight+' '+size+'px '+css.fontFamily;
  goalFont=font(height);
  // 영문은 높이가 같아도 획이 적어 한글 팀명보다 작아 보인다. 실제 글자 높이를 재서 맞춘 뒤 조금 키운다.
  metrics.font=font(100);
  const tall=text=>{const m=metrics.measureText(text);return m.actualBoundingBoxAscent+m.actualBoundingBoxDescent};
  // 점수판이 막 나타나는 중이면 팀명 크기가 0에 가깝게 읽힌다. 글자 폭으로 반복 횟수를 정하는 장면이 멈추지 않게 아래를 막는다.
  openFont=font(Math.max(16,parseFloat(css.fontSize)*unit*tall('골')/tall('GOAL')*1.14));
  return [goalFont,openFont];
}
function word(ink,y=28,scale=1,label='GOAL',outline=null){
  group(220,y,scale,scale,()=>{
    ctx.font=label==='GOAL'?openFont:goalFont;
    ctx.letterSpacing='.09em';
    ctx.textAlign='center';
    ctx.textBaseline='alphabetic';
    ctx.fillStyle=ink;
    const m=ctx.measureText(label);
    const base=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,limit=label==='GOAL'?210:162;
    if(outline){
      ctx.strokeStyle=outline;ctx.lineWidth=1.4;ctx.lineJoin='round';
      ctx.strokeText(label,0,base,limit);
    }
    ctx.fillText(label,0,base,limit);
  });
}
// 글자를 하나씩 움직이는 장면은 word와 같은 서체와 간격으로 글자마다 중심을 구한다.
function letters(label='GOAL'){
  ctx.font=openFont;ctx.letterSpacing='0px';
  const m=ctx.measureText(label),height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
  const gap=height*.13,widths=[...label].map(c=>ctx.measureText(c).width);
  const total=widths.reduce((a,b)=>a+b)+gap*(label.length-1);
  let x=-total/2;
  const items=[...label].map((c,i)=>{const w=widths[i],item={c,w,x:x+w/2};x+=w+gap;return item});
  return Object.assign(items,{height,total,base:(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2});
}
// 글자를 전구나 점으로 만드는 장면은 획 안에 들어가는 점의 위치를 쓴다. 같은 서체에서는 한 번만 구한다.
const dotCache=new Map();
function dots(label,step){
  const key=openFont+label+step;
  if(!dotCache.has(key)){
    const scale=4,layer=document.createElement('canvas');
    layer.width=300*scale;layer.height=56*scale;
    const g=layer.getContext('2d'),set=letters(label);
    g.scale(scale,scale);g.font=openFont;g.textAlign='center';
    for(const {c,x} of set)g.fillText(c,150+x,28+set.base);
    const {data}=g.getImageData(0,0,layer.width,layer.height),points=[];
    for(let y=step/2;y<56;y+=step)for(let x=step/2;x<300;x+=step)
      if(data[(Math.round(y*scale)*layer.width+Math.round(x*scale))*4+3]>120)points.push([x-150,y-28]);
    dotCache.set(key,points);
  }
  return dotCache.get(key);
}
function glyph(set,i,ink,x=set[i].x,y=28,sx=1,sy=1){
  group(220+x,y,sx,sy,()=>{
    ctx.font=openFont;ctx.letterSpacing='0px';ctx.textAlign='center';ctx.textBaseline='alphabetic';
    ctx.fillStyle=ink;ctx.fillText(set[i].c,0,set.base);
  });
}
// 원본 로고는 그대로 두고 시안에서 쓰는 모양만 투명한 캔버스에 한 번 분리한다. color가 없으면 원래 색을 남긴다.
const motifs={};
function isolate(img,box,alpha,color){
  const layer=document.createElement('canvas');
  const [x,y,w,h]=box;
  layer.width=400;layer.height=Math.round(400*h*img.naturalHeight/(w*img.naturalWidth));
  const g=layer.getContext('2d');
  g.drawImage(img,x*img.naturalWidth/400,y*img.naturalHeight/400,w*img.naturalWidth/400,h*img.naturalHeight/400,0,0,layer.width,layer.height);
  const pixels=g.getImageData(0,0,layer.width,layer.height),data=pixels.data;
  for(let i=0;i<data.length;i+=4){
    const u=x+w*(i/4%400)/400,v=y+h*Math.floor(i/1600)/layer.height;
    data[i+3]*=alpha(data[i],data[i+1],data[i+2],u,v);
  }
  g.putImageData(pixels,0,0);
  if(color){g.globalCompositeOperation='source-in';g.fillStyle=color;g.fillRect(0,0,layer.width,layer.height)}
  return layer;
}
// 분리한 문양의 바깥에 일정한 두께의 윤곽을 두른다. 문양을 그리기 직전에 같은 자리와 크기로 부른다.
const shadows=new WeakMap();
function rim(layer,color,width,x,y,w,h){
  if(!layer||!color)return;
  const made=shadows.get(layer)||new Map();shadows.set(layer,made);
  if(!made.has(color)){
    const shape=document.createElement('canvas');shape.width=layer.width;shape.height=layer.height;
    const g=shape.getContext('2d');g.drawImage(layer,0,0);
    g.globalCompositeOperation='source-in';g.fillStyle=color;g.fillRect(0,0,shape.width,shape.height);
    made.set(color,shape);
  }
  for(let i=0;i<12;i++)ctx.drawImage(made.get(color),x+width*cos(i*pi/6),y+width*sin(i*pi/6),w,h);
}
function prepareMotifs(id,logo){
  if(id===42)motifs.gun=isolate(logo,[56,154,325,139],(r,g,b,x,y)=>{
    if(y>285||x>310&&y>212||x>345&&(y<171||y>199)||x<124&&y>219&&y<271-(x-55)*.5)return 0;
    const dx=x-199,dy=(y-223)*1.175,dist=Math.hypot(dx,dy);
    if(dist>23&&dist<59&&Math.abs(cos(3*Math.atan2(dy,dx)))*dist>19)return 0;
    return ramp(g-b,24,59)*ramp(r,90,150);
  },'#fff5da');
  if(id===51)motifs.bird=isolate(logo,[17,154,366,94],(r,g,b,x,y)=>{
    if((x-200)**2+(y-200)**2>141**2){
      if(x<96&&y>=198||x>307&&y>181||x<96&&y<187-(x-44)*.17||x>307&&y<156+(x-307)*.27)return 0;
      if(x<64&&y>191+(x-17)*.22||x>326&&y>168+(x-326)*.23||x>370&&y<173)return 0;
    }
    return ramp(r,40,238);
  },'#fff');
  if(id===165)motifs.wall=isolate(logo,[0,0,400,400],r=>1-ramp(r,24,220),'#ffde00');
  // 브레멘 배지의 바깥 흰 띠만 분리한다. 중앙 W와 겹치지 않도록 안쪽 영역을 제외한다.
  if(id===162)motifs.werder=logo;
  if(id===162)motifs.werderRim=isolate(logo,[0,0,400,400],(r,g,b,x,y)=>
    Math.abs(x-200)+Math.abs(y-200)>170?ramp(r,30,255):0,'#fff');
  if(id===2767)motifs.tiger=isolate(logo,[76,151,248,194],(r,g,b,x,y)=>y>316&&Math.abs(x-200)>78?0:ramp(r,20,240),'#fff');
}
function cannon(t,dir,{ink,outline,bright,cup}){
  const fire=.38;
  const flash=ease(t,fire,.41),wave=1-(1-ramp(t,fire,.61))**3;
  for(const sign of [-1,1]) group(220,28,sign,1,()=>{
    if(t<fire)return;
    for(let i=0;i<2;i++){
      const x=wave*252-16*i;
      if(x<=0)continue;
      ctx.beginPath();ctx.arc(0,0,x,-pi/2,pi/2);
      ctx.lineWidth=i?2:5;ctx.strokeStyle=i?'#ffcf78':ink;ctx.stroke();
    }
  });
  // 측면 문양의 바퀴 축을 회전 중심으로 삼아 포신은 짧아지고 양쪽 바퀴는 벌어지게 한다.
  const rotation=ease(t,.185,.325)*pi/2,side=cos(rotation),front=sin(rotation);
  const z=(.8+.2*ease(t,.06,.2))*(1-.19*flash+.45*ease(t,.395,.49));
  const ivory=cup?'#fff':'#fff5da',red=cup?'#000070':'#ef0107';
  group(220,29,dir*z,z,()=>{
    ctx.globalAlpha*=1-ease(t,.39,.48);
    if(bright){ctx.shadowColor='#74111c';ctx.shadowBlur=4;ctx.shadowOffsetY=1}
    if(motifs.gun&&!rotation){
      ctx.drawImage(motifs.gun,-52,-26,104,52);
      return;
    }
    const axle=-6*side,spread=31*front;
    function wheel(sign){
      group(axle+sign*spread,1,Math.hypot(side,.24*front),1,()=>{
        disc(red,0,0,24);
        disc(ivory,0,0,23);
        disc(red,0,0,19);
        for(let i=0;i<3;i++){
          const angle=pi/2+i*pi/3,x=20*cos(angle),y=20*sin(angle);
          stroke(ivory,3.6,-x,-y,x,y);
        }
        disc(ivory,0,0,6.5);disc(red,0,0,3.6);disc(ivory,0,0,2.5);
      });
    }
    wheel(1);
    rect(ivory,axle-spread,1,2*spread,8);
    group(0,0,side,side,()=>{
      path(ivory,'M-52 20Q-32 11 -24 1L-16 11Q-31 21 -52 24Z');
    });
    group(0,0,side,1,()=>{
      disc(ivory,-47,-11,3.4);
      path(ivory,'M-42 -19H52V-9L30 -8Q29 -5 23 -4L11 -2H-42Q-49 -3 -47 -14Q-46 -19 -42 -19Z');
    });
    wheel(-1);
    // 포구는 바퀴와 같은 색 두 개로 그린다. 회전할수록 포구의 단면이 커진다.
    const depth=front*front;
    group(52*side,-14+12*depth,front,.55+.45*depth,()=>{
      disc(ivory,0,0,20);
      disc(red,0,0,13);
    });
  });
  if(t>=fire){
    const p=ramp(t,fire,.73);
    if(p>0&&p<1)for(let i=0;i<24;i++){
      const a=noise(i)*tau,r=(24+noise(i+30)*240)*(1-(1-p)**2);
      const x=220+cos(a)*r,y=28+sin(a)*r*.24+p*p*21;
      stroke('#ffe7a3',1.4*(1-p)+.1,x,y,x+cos(a)*11*(1-p),y+sin(a)*3*(1-p));
    }
    const pop=ease(t,.39,.5);
    ctx.save();ctx.beginPath();ctx.rect(220-125*pop,0,250*pop,56);ctx.clip();
    word(ink,28,1.15-.15*pop,'GOAL',outline);ctx.restore();
    if(t<.46)disc('#fff2bb',220,28,19*(1-ease(t,.39,.46)));
  }
}
// 장면은 폭 440을 기준으로 그린다. 팀 이름이 길어 자리가 더 넓으면 중앙에서 양쪽 끝까지의 거리를 늘려 배경을 채운다.
// 화면에 보이는 자리의 절반이다. 끝에 붙이는 소품은 이 값을 기준으로 놓는다.
const span=()=>ctx.canvas.width/ctx.canvas.height*28;
const halfWidth=()=>Math.max(220,ctx.canvas.width/ctx.canvas.height*28);
// 상대 로고는 크기가 제각각이라 작은 캔버스에 한 번 옮겨 두고 쓴다. 바로 줄이면 가는 선이 뭉개져 고운 축소를 쓴다.
const preys=new WeakMap();
function preyImage(image){
  if(!preys.has(image)){
    const layer=document.createElement('canvas'),{naturalWidth:w,naturalHeight:h}=image,size=96/Math.max(w,h);
    layer.width=Math.round(w*size);layer.height=Math.round(h*size);
    const g=layer.getContext('2d');g.imageSmoothingQuality='high';
    g.drawImage(image,0,0,layer.width,layer.height);
    preys.set(image,layer);
  }
  return preys.get(image);
}
// 엠블럼의 갈매기를 윤곽 그대로 옮긴 그림. 좌표는 400 크기 엠블럼 기준이며 beat가 0이면 엠블럼과 같은 자세다.
// 몸은 그대로 두고 날개 끝만 위(1)아래(-1)로 휘게 하며, fold는 급강하할 때 앞날개를 접고 뒷날개를 몸에 붙인다.
const GULL=.225;
function gull(beat,fold,edge){
  const shape=(root,length,draw)=>{
    const path=new Path2D(),far=root>220;
    const at=(x,y)=>{
      const reach=Math.min(1,Math.abs(x-root)/length)**1.4;
      x=root+(x-root)*(1-fold*(far?1:.04));
      return [x,y-44*beat*(1-fold)*reach+fold*Math.sqrt(reach)*25];
    };
    draw((x,y)=>path.moveTo(...at(x,y)),(a,b,x,y)=>path.quadraticCurveTo(...at(a,b),...at(x,y)),(x,y)=>path.lineTo(...at(x,y)));
    return path;
  };
  const front=shape(245,137,(M,Q,L)=>{M(230,185);Q(278,158,304,157);Q(345,161,382,178);Q(381,182,372,180);L(332,170);Q(318,167,300,175);Q(285,182,268,196);L(240,200)});
  const back=shape(210,193,(M,Q,L)=>{M(250,198);L(228,185);Q(198,162,183,158);Q(174,155,160,159);Q(110,177,80,183);L(19,190);Q(18,199,45,199);Q(70,200,97,197);Q(130,190,150,193);Q(163,196,174,204);L(215,215)});
  const body=new Path2D('M72 207Q69 215 77 225Q90 240 108 241Q118 239 130 234Q145 231 165 236Q200 246 220 244Q250 241 280 230L304 225 306 212Q299 209 292 203Q282 195 268 193L240 186 190 180 167 201Q150 206 135 209Q112 211 90 207Q75 204 72 207Z');
  const beak=new Path2D('M306 212Q323 213 328 225Q315 222 304 225Q300 221 287 220Q300 218 304 216Q306 215 306 212Z');
  ctx.scale(GULL,GULL);ctx.translate(-200,-200);
  ctx.lineJoin=ctx.lineCap='round';
  if(edge){
    ctx.strokeStyle=edge;ctx.lineWidth=11;
    for(const part of [front,body,back,beak])ctx.stroke(part);
  }
  ctx.fillStyle='#fff';
  ctx.fill(front);ctx.fill(body);
  // 엠블럼처럼 앞뒤 날개와 몸이 만나는 곳에만 파란 선을 남긴다.
  ctx.fill(back);
  ctx.strokeStyle='#005daa';ctx.lineWidth=3.4;ctx.stroke(new Path2D('M229 186L250 198M160 197Q168 199 174 205'));
  ctx.fillStyle='#ffb80c';ctx.fill(beak);
  ctx.fillStyle='#005daa';ctx.beginPath();ctx.ellipse(282,210,4.2,3.4,0,0,tau);ctx.fill();
}
// 갈매기가 바다로 내리꽂혀 물보라를 일으키고, 그 물결을 따라 글자가 올라온다. 갈매기는 글자 옆에서 상대 팀 로고를 먹이처럼 물고 나온다.
function seagull(t,dir,{bg,ink,bright,outline,cup,foe}){
  const waves=cup?['#88deff','#207f97','#095265']:bg==='#0054a5'?['#bcf8ff','#0575c9','#003e93']:
    [mixColor(bg,ink,.65),mixColor(bg,ink,.22),mixColor(bg,'#000000',.28)];
  const half=halfWidth(),seen=span(),edge=rimFor(bg,'#ffffff','#0054a5');
  group(220-dir*half,0,dir,1,()=>{
    ctx.globalAlpha*=.65*(1-ease(t,.37,.56));
    rect('#033e79',0,33,121,2);
    for(let i=0;i<15;i++)stroke('#063868',1.6,i*8,34,i*8+4,46);
    path('#033e79','M25 34V27L34 23H56L66 27V34M73 34V25Q86 13 99 25V34');
    for(let i=0;i<6;i++)rect('#ffdf91',29+i*6,28,2,3);
    stroke('#07396d',1,86,22,86,11);
    path('#fff3cf','M86 11L94 13 86 15Z');
  });
  const lift=ease(t,.34,.55);
  word(ink,64-38*lift-3*sin(pi*lift),1,'GOAL',outline);
  // 뛰어든 자리와 나온 자리. 물속에서 글자 밑을 지나가므로 물고 나온 로고가 글자에 가리지 않는다.
  const into=-.26*seen,outOf=.62*seen,wet=.31,dry=.44;
  const climb=1-(1-ramp(t,dry,.62))**2,leave=ramp(t,.62,.84);
  const x=t<wet?-seen-50+(into+seen+50)*ramp(t,.06,wet)
    :t<dry?into+(outOf-50-into)*ramp(t,wet,dry):outOf-50+(.13*seen+28)*climb+(.37*seen+87)*leave**2;
  const dive=ramp(t,.2,wet);
  const y=t<wet?22-4*sin(pi*ramp(t,.1,.24))+44*dive*dive:t<dry?64+34*sin(pi*ramp(t,wet,dry)):64-44*climb-4*leave+1.2*sin(t*55+1)*climb;
  const tilt=t<wet?.95*ease(t,.2,.28)-.1*sin(pi*ramp(t,.08,.2)):-.85*(1-ease(t,dry+.03,.6))-.06;
  group(220+dir*x,y,dir,1,()=>{
    const caught=t>=dry&&foe?.complete&&foe.naturalWidth;
    if(caught){
      // 부리 끝이 로고 윗부분을 물도록 로고를 먼저 그린다. 로고는 좌우가 뒤집히지 않게 세우고, 부리에 매달려 흔들린다.
      const {width,height}=preyImage(foe),w=20*width/Math.max(width,height),h=w*height/width;
      group(27*cos(tilt)-4*sin(tilt),27*sin(tilt)+4*cos(tilt),dir,1,()=>{
        ctx.rotate(dir*(.3*sin(t*38)*(1-.55*climb)));
        // 로고가 바탕색과 비슷해도 보이도록 흰 테두리만 얇게 두른다.
        ctx.imageSmoothingQuality='high';
        rim(preyImage(foe),'#ffffff',.6,-w/2,-1.5,w,h);
        ctx.drawImage(preyImage(foe),-w/2,-1.5,w,h);
      });
    }
    ctx.rotate(tilt);
    gull(t<wet?.35*sin(t*34):.1+.8*sin(t*50),t<wet?ease(t,.19,.27):0,edge);
  });
  // 새보다 나중에 그린 물결이 물에 잠긴 몸을 가린다.
  for(let k=0;k<3;k++){
    const y=39+5*k+7*lift;
    ctx.beginPath();ctx.moveTo(220-half,60);
    for(let i=220-half;i<=225+half;i+=3)ctx.lineTo(i,y+2.2*sin(i*.063+dir*t*17+k*2)+1.3*sin(i*.11-t*12));
    ctx.lineTo(225+half,60);ctx.fillStyle=waves[k];ctx.fill();
  }
  // 들어갈 때와 나올 때 각각 물이 튄다. 나온 뒤에는 로고에서 물방울이 떨어진다.
  for(const [at,start,count,wide] of [[into,wet-.02,26,58],[outOf-34,dry+.005,24,46]])for(let i=0;i<count;i++){
    const u=ramp(t,start+noise(i)*.03,start+.13+noise(i)*.07);
    if(u>0&&u<1)disc(edge?waves[0]:'#ceffff',220+dir*(at+(noise(i+7)-.5)*(12+wide*u*2)),43-4*u*(1-u)*(10+noise(i+2)*30),2*(1-u)+.3);
  }
}

// D는 관중의 첫 파도가 끝나는 박자에 머플러를 들어 올린다. 좌우가 바뀌어도 글자와 문양은 정방향을 유지한다.
function waveScarf(t,dir,{cup}){
  const gold='#ffe600',ink='#101113';
  const span=28*ctx.canvas.width/ctx.canvas.height;
  const half=Math.min(119,span*.68),fit=half/119;
  const rise=ease(t,.27,.455),pull=ease(t,.322,.523);
  const beat=sin(pi*ramp(t,.38,.53));
  const h=(27+92*pull+4*beat)*fit,drop=15*(1-pull)*fit;
  const y=79-52*rise-5*beat;
  group(220,0,1,1,()=>{
    for(let row=0;row<2;row++){
      const step=span/12;
      for(let i=0;i<=24;i++){
        const x=(i-12+row*.45)*step;
        const p=t-.1-(dir>0?i:24-i)*.0045-row*.023;
        const jump=sin(pi*ramp(p,.055,.16));
        const bounce=ease(p,.15,.23)*Math.max(0,sin(35*p+.35*row))**2;
        const top=68-(41-13*row)*ease(p,0,.078)-11*jump-8*bounce;
        const color=cup?(row?'#151222':'#e5bf13'):row?ink:'#443b06',arms=jump+bounce;
        disc(color,x,top,4.6);
        ctx.beginPath();ctx.roundRect(x-step*.44,top+5,step*.88,30,5);ctx.fill();
        for(const s of [-1,1])stroke(color,3,x+s*4,top+10,x+s*8,top+1-10*arms);
      }
    }
    // 깃대에서 멀수록 천 끝이 뒤늦게 크게 흔들리게 한다.
    for(const s of [-1,1]){
      const phase=t*26+s,base=half+8,flagWidth=span-base-3;
      const top=61-54*ease(t,.16+(s===dir?.055:0),.31+(s===dir?.055:0));
      group(0,top,s,1,()=>{
        const pole=base+5*sin(phase);
        stroke(ink,2.6,base+2,52,pole,0);
        for(let j=0;j<18;j++){
          const v=j/18,x=pole+v*flagWidth;
          const dy=3.7*sin(phase-7*v)*(.24+v);
          rect(ink,x,dy,flagWidth/18+.55,20);
          rect(gold,x,dy+(s>0?4:9),flagWidth/18+.55,s>0?12:3);
        }
      });
    }
    // 양쪽 손이 벌어지면 처져 있던 천이 펴지고 글자와 문양이 차례로 드러난다.
    group(0,y,1,fit,()=>{
      for(const s of [-1,1]){
        stroke(ink,8,s*(h-24),44,s*(h-8),13);
        for(let j=-3;j<=3;j++)stroke(ink,2,s*h,j*5,s*(h+8),j*5+2*sin(j+t*28));
      }
      function cloth(color,top,bottom){
        ctx.beginPath();ctx.moveTo(-h,top);ctx.quadraticCurveTo(0,top+2*drop,h,top);
        ctx.lineTo(h,bottom);ctx.quadraticCurveTo(0,bottom+2*drop,-h,bottom);
        ctx.closePath();ctx.fillStyle=color;ctx.fill();
      }
      cloth(ink,-22,22);cloth(gold,-20,-18);cloth(gold,18,20);
      const reveal=ease(t,.411,.535);
      if(reveal>0){
        ctx.save();ctx.beginPath();ctx.rect(-76*fit*reveal,-17,152*fit*reveal,34);ctx.clip();
        group(-220*fit,0,fit,1,()=>word(gold,0,.9,'TOR'));ctx.restore();
      }
      const badge=ease(t,.505,.58);
      for(const s of [-1,1]){
        const bx=s*(h-21*fit);
        if(badge>0)group(bx,0,fit*badge,badge,()=>{
          if(motifs.wall)ctx.drawImage(motifs.wall,-15,-15,30,30);
          else for(let i=-1;i<=1;i++)rect(gold,i*7-2,-12,4,24);
        });
        rect(gold,s*h-(s>0?6:-3),-19,3,38);
        rect('#f2b465',s*(h-11)-6,15,12,8);
        for(let j=-1;j<=1;j++)rect(ink,s*(h-11)+j*3,15,1,4);
      }
    });
  });
}
// 기존 F의 두 줄 관중과 카드 열여섯 장을 E 전환 뒤의 공통 시간축에 맞춘다.
function cardStand(t,dir){
  const width=56*ctx.canvas.width/ctx.canvas.height,step=width/16;
  group(220-width/2,0,1,1,()=>{
    for(let i=0;i<16;i++){
      const delay=(dir>0?i:15-i)*.0065;
      const lift=ease(t,.26+delay,.345+delay);
      rect('#111',i*step,56-43*lift,step+.4,44*lift);
    }
    for(let row=0;row<2;row++)for(let i=0;i<16;i++){
      const delay=(dir>0?i:15-i)*.004;
      const p=t-delay-row*.017;
      const lift=ease(t,.26+delay*1.625,.33+delay*1.625);
      const y=56-(32-12*row)*ease(p,.1,.18)-10*sin(pi*ramp(p,.18,.25))
          +lift*(23-row*4)-row*5*ease(t,.45,.5)*sin(t*42+i*pi);
      const x=step*(i+(row?.5:0)),ink=row?'#111':'#403800';
      disc(ink,x,y+4,4.5);
      ctx.fillStyle=ink;ctx.beginPath();ctx.roundRect(x-step*.43,y+9,step*.86,28,7);ctx.fill();
    }
  });
  ctx.font=goalFont;ctx.textAlign='center';ctx.textBaseline='alphabetic';
  const chars=[...'TOR'],advance=chars.map(c=>ctx.measureText(c).width+3);
  let x=-advance.reduce((a,b)=>a+b,0)/2;
  const m=ctx.measureText('TOR'),scale=Math.min(.86,32/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent));
  for(const [i,c] of chars.entries()){
    const start=.36+(dir>0?i:chars.length-1-i)*.02,k=ease(t,start,start+.068);
    if(k>0)group(220+(x+advance[i]/2)*scale,45,scale,scale*k,()=>{
      ctx.fillStyle='#ffe600';ctx.fillText(c,0,0);
    });
    x+=advance[i];
  }
}
// 경기장 양쪽에 네 개씩 선 기둥이 지붕을 끌어올린다. 글자와 외곽 구조물을 따로 배치한다.
function pylons(t,dir,{cup}){
  const ink='#111214',gold='#ffe600',half=halfWidth(),span=Math.min(half-4,ctx.canvas.width/ctx.canvas.height*28);
  const lift=ease(t,.25,.46),roof=48-43*lift,light=ease(t,.38,.56);
  if(!cup)rect(ink,218-half,-2,2*half+4,60);
  group(220,0,dir,1,()=>{
    for(let i=0;i<8;i++){
      const s=i<4?-1:1,j=i<4?i:7-i;
      const p=ease(t,.10+.023*i,.255+.023*i);
      const x=s*(span-10-j*(span-110)/3),y=56-(j===3?54:49-j%2*4)*p;
      const base=x-s*(j===3?11:7);
      if(p>0){
        stroke('#8d7d19',1.3,x,y,base-s*16,roof+5);
        stroke('#8d7d19',1.3,x,y,base+s*12,roof+5);
        stroke(gold,j===3?6:4,base,56,x,y);
      }
    }
    for(let i=0;i<16;i++){
      const rise=ease(t,.15+i*.012,.31+i*.012);
      const x=-span+span*i/8,w=span/8;
      rect('#343437',x,56-12*rise,w-1,13);
      rect('#736727',x,56-13*rise,w-1,2);
    }
    rect(cup?'#000057':ink,-86,roof,172,56-roof);
    rect(gold,-span,roof,span*2,3);
    for(let i=0;i<16;i++){
      const x=span*((i+.5)/8-1),on=ease(t,.29+i*.013,.33+i*.013);
      rect(on>.5?'#fffbd4':'#675d28',x-5,roof+4,10,2);
      if(on>0){
        ctx.save();ctx.globalAlpha*=on*.16*(1-light*.65);
        ctx.fillStyle=gold;ctx.beginPath();ctx.moveTo(x-5,roof+6);ctx.lineTo(x+5,roof+6);
        ctx.lineTo(x*.7+22,56);ctx.lineTo(x*.7-22,56);ctx.fill();ctx.restore();
      }
    }
  });
  ctx.save();ctx.beginPath();
  ctx.rect(dir>0?130:310-180*light,roof+5,180*light,56);
  ctx.clip();word(gold,32+14*(1-light),.96,'TOR');ctx.restore();
}
// 경과 시간으로 감쇠 운동을 계산해 일시 정지와 역방향 탐색에서도 같은 자세를 유지한다.
function chantSpring(t,start,period){
  const phase=tau*Math.max(0,t-start)/period;
  return 1-Math.exp(-phase*.86)*(Math.cos(phase)+.86*sin(phase));
}
// T와 R이 먼저 자리를 열고, 추가 모음은 그 사이에서 기존 서체의 비율 그대로 커진다.
const chantSpread=t=>chantSpring(t,.431,.165)-chantSpring(t,.628,.225);
function scarfChant(t,spread,goal=null){
  const enter=goal?ease(t,.305,.375):ease(t,.316,.414);
  if(!enter)return;
  group(0,0,enter,enter,()=>{
    ctx.font=goal?openFont:goalFont;ctx.textAlign='center';ctx.textBaseline='alphabetic';
    ctx.fillStyle=goal?.ink??'#ffe115';
    const m=ctx.measureText(goal?'GOAL':'TOR'),height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    const baseline=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    const width=c=>ctx.measureText(c).width;
    const size=goal?Math.min(1,(span()*2-12)/(goal.set.total+2*width('O')+12)):Math.min(29/height,143/(width('T')+3*width('O')+width('R')));
    const radius=width('O')*size/2;
    const gap=goal?goal.set.height*.13*size:3;
    const open=Math.max(0,Math.min(1,spread));
    const echo=open*(.94+.06*open);
    // 짧게 힘을 모은 뒤 중심에서 바깥으로 높낮이가 한 번만 전달된다.
    const pulse=start=>sin(pi*ramp(t,start,start+.095))**2;
    const breath=1-.062*pulse(.365)+.095*pulse(.429)-.04*pulse(.666);
    function letter(c,x,scale,alpha=1){
      group(x,0,size*scale,size*scale,()=>{
        ctx.globalAlpha*=alpha;
        ctx.fillText(c,0,baseline);
      });
    }
    // GOAL은 오른쪽의 A와 L을 한 덩어리로 움직여 단어 전체의 중심을 지킨다.
    if(goal)ctx.translate(goal.set[1].x*size,0);
    letter('O',0,breath);
    for(const s of [-1,1]){
      const c=s<0?'T':'R';
      const end=radius+width(c)*size/2+gap+(radius*2+gap)*spread;
      if(open>.32)letter('O',s*(radius+gap/2)*(1+open),echo,ease(open,.32,.77));
      const kick=1+.05*pulse(.485);
      if(goal){
        for(const i of s<0?[0]:[2,3]){
          const item=goal.set[i];
          letter(item.c,(item.x-goal.set[1].x)*size+s*(radius*2+gap)*spread,kick);
        }
      }else letter(c,s*end,kick);
    }
  });
}
// 여러 줄의 관중이 파도처럼 일어난 뒤 가운데 머플러를 양쪽에서 당겨 펼친다.
function terrace(t,dir,{cup}){
  const half=halfWidth(),extra=Math.ceil((half-220)/14);
  for(let row=1;row<3;row++)for(let j=-extra;j<32+extra;j++){
    const x=j*14+row*3;
    const jump=ease(t,.08+(dir>0?x:440-x)*.00042,.31+(dir>0?x:440-x)*.00042);
    const y=32+row*12-jump*(22+4*sin(t*34+noise(j)*4))+noise(j+row)*6;
    const ink=row===1?(cup?'#ffdb21':'#b99600'):'#111';
    disc(ink,x,y,3.6);rect(ink,x-4.5,y+4,9,14);
    if((j+extra*3)%3===1){
      stroke(ink,2.7,x-4,y+7,x-8,y-5);stroke(ink,2.7,x+4,y+6,x+10,y-6);
      stroke(row===2?'#ffde00':ink,3,x-10,y-6,x+12,y-7);
    }
  }
  for(const s of [-1,1])group(220,0,s,1,()=>{
    group(half-63,40+sin(20*t+s)*3,1,1,()=>{
      const j=s;
      ctx.rotate(sin(t*13+j)*.16);
      stroke('#14111c',2,0,-34,0,26);
      for(let k=0;k<12;k++){
        const y=-33+3*sin(t*15+k*.47);
        for(let m=0;m<3;m++)rect((m+Math.floor(k/4))%2?'#ffdb05':'#18151a',k*3,y+6*m,3.4,6.5);
      }
    });
  });
  const pull=ease(t,.23,.465);
  const spread=chantSpread(t);
  const h=13+106*pull+9*spread;
  group(220,77-51*ease(t,.19,.43)+sin(t*28)*(1-pull)*7,1,1,()=>{
    for(const s of [-1,1])group(0,0,s,1,()=>{
      stroke('#241820',10,h-21,50,h-8,13);
      for(let j=-3;j<=3;j++)stroke('#ffdc05',2,h-2,j*5,h+9,j*5+4*sin(j+t*21));
    });
    rect('#101011',-h,-22,2*h,44);
    for(const y of [-21,19])rect('#ffdc05',-h,y,2*h,2);
    for(const s of [-1,1])group(0,0,s,1,()=>{
      if(motifs.wall){
        const badge=ease(pull,.45,.82);
        if(badge>0)group(h-23,0,s*badge,badge,()=>ctx.drawImage(motifs.wall,-16,-16,32,32));
        rect('#ffe600',h-5,-18,3,36);
      }else for(let i=0;i<3;i++)rect('#ffdf00',h-8-i*8,-19,4,38);
      rect('#ffc06a',h-17,15,12,10);
      for(let i=0;i<3;i++)rect('#321b09',h-16+i*4,16,1,5);
    });
    scarfChant(t,spread);
  });
  for(let i=0;i<53;i++){
    const x=220+(noise(i+93)*2-1)*half;
    if(Math.abs(x-220)>120)group(x,(noise(i)*88+t*106)%88-10,1,1,()=>{
      ctx.rotate(i+t*15);rect(i%3?'#ffda00':cup?'#ffffff':'#111',0,0,2,5);
    });
  }
}
// 눈을 먼저 밝힌 뒤 발톱이 지나간 범위에서만 파란 바탕과 글자를 드러낸다.
function tiger(t,dir){
  const half=halfWidth();
  const blue='#013f8a', white='#fff', ink='#012857';
  const stare=ease(t,.10,.22)*(1-.55*ease(t,.34,.40));
  const tear=ease(t,.39,.57);
  const reach=1+.17*ease(t,.12,.38);
  if(motifs.tiger){
    const grow=ease(t,.20,.36);
    group(220,28,1,1,()=>{
      ctx.globalAlpha*=1-tear;
      for(const s of [-1,1])group(0,0,s,1,()=>{
        for(let j=0;j<4+Math.ceil((half-220)/43);j++)group(35+j*43+grow*26,0,1,1,()=>{
          path(j%2?'#ffffff':'#6eb9ef','M0 -28H30L56 -5 21 -17 40 9Z M19 28L61 4 45 24 73 13 55 28Z');
        });
      });
      const size=51+grow*164;
      ctx.drawImage(motifs.tiger,-size*.49,-size*(.5-.155*grow),size*.98,size);
    });
  }else for(const s of [-1,1])group(220,28,s*reach,1,()=>{
    ctx.globalAlpha*=1-tear;
    group(0,0,1,ease(t,.06,.17),()=>{
      path(white,'M0 -28H14L6 -3 0 14Z M27 -28H59L33 -14 80 -28H120L84 -7 92 -18 29 3 16 -3Z');
      path(white,'M21 6L31 8 45 25 22 14 11 32Z M43 14L77 9 108 -9 94 10 118 6 71 28 56 28 75 20Z');
    });
    group(55,1,1,stare,()=>{
      path(ink,'M-29 3L35 -19 21 5 -9 12Z');
      path(white,'M-24 4L26 -12 15 3 -6 8Z');
      const focus=dir*5*(1-ease(t,.13,.27));
      disc(blue,focus+1,-4,8);disc(white,focus+3,-1,2);
      const flare=sin(pi*ramp(t,.21,.32));
      if(flare>0)stroke(white,1.3,-32*flare,1,36*flare,1);
    });
  });
  if(t<.31)return;
  const slash=new Path2D();
  for(let i=-1;i<=1;i++){
    const f=ease(t,.31+(i+1)*.028,.43+(i+1)*.028);
    const x=220+dir*(i*48+44-90*f),y=-8+74*f;
    const w=(5+tear*66)*f;
    slash.moveTo(x,y);slash.lineTo(220+dir*(i*48+44-w),-8);
    slash.lineTo(220+dir*(i*48+44+w),-8);slash.lineTo(x+dir*w,y);slash.closePath();
    if(f>0&&f<1)stroke(white,3,x,y,x+dir*25,y-22);
  }
  // 원정은 발톱과 사각형의 경로를 함께 뒤집어 겹친 부분에 구멍이 생기지 않게 한다.
  if(tear>0)slash.rect(220-dir*(half+1)*tear,0,dir*2*(half+1)*tear,56);
  ctx.save();ctx.clip(slash);
  for(const s of [-1,1])group(220,0,s,1,()=>{
    for(let j=0;j<3;j++)group(108+j*23-27*(1-tear),0,1,1,()=>{
      path('#ffffff','M10 0H23L-12 48 8 11Z');
    });
  });
  const size=1.25-.25*tear;
  word('#fff',28,size);
  ctx.restore();
  if(tear>0&&tear<1)for(const s of [-1,1])stroke('#a5eaff',3,220+s*tear*(half+1),0,220+s*tear*(half+1),56);
}

// 배와 관중은 원정에서 위치를 바꾸고 발판의 글자는 언제나 왼쪽부터 읽힌다.
function weserFerry(t,dir){
  const fit=Math.min(1,ctx.canvas.width/ctx.canvas.height*56/336);
  const dock=ease(t,.12,.38),ink='#003a30',foam='#81ebc0';
  group(220,28,fit,fit,()=>{
    group(0,0,dir,1,()=>{
      rect(ink,-260,19,520,10);
      for(let i=-12;i<12;i++){
        const x=i*22+8*sin(14*t),y=22+sin(i+24*t);
        stroke(foam,1.6,x,y,x+13,y);
      }
      group(-215+106*dock,1+1.3*sin(26*t),1,1,()=>{
        path('#fff','M-47 3H31L47 -2L38 12L29 17H-36Z');
        path(ink,'M-40 7H37L31 13H-36Z');
        rect(foam,-34,-11,63,14);
        rect('#fff',-38,-14,70,4);
        for(let i=0;i<8;i++)rect(ink,-31+i*7.5,-9,5,7);
        rect('#fff',7,-23,17,10);
        rect(ink,10,-21,11,5);
        rect(ink,-19,-26,3,12);
        path('#fff','M-19 -26L-36 -22L-19 -18Z');
        disc('#ff9247',20,9,4);disc('#fff',20,9,2);
      });
      for(let i=0;i<7;i++){
        const x=71+i*14,y=12-13*ease(t,.32+i*.024,.47+i*.024)+3*cos(i*2);
        rect(ink,x-6,y+5,12,20);disc(i%2?foam:'#fff',x,y,4.5);
        for(const sign of [-1,1])stroke(ink,3,x,y+11,x+sign*7,y-9);
        rect(i%2?'#fff':foam,x-9,y-11,18,4);
      }
    });
    // 각 판의 위쪽 경첩은 고정하고 펼쳐진 면에 같은 점수판 글꼴을 쓴다.
    for(let i=-1;i<=1;i++){
      const start=.34+(1+i*dir)*.053,k=ease(t,start,start+.136);
      if(!k)continue;
      group(i*37,-22,1,k,()=>{
        rect(ink,-17,2,34,44);rect('#f5fff5',-17,0,34,43);
          // 한 글자짜리 판은 자간과 글꼴의 좌우 여백을 제외한 글자 윤곽을 중앙에 맞춘다.
          group(0,21.5,.91,.91,()=>{
            const letter='TOR'[i+1];
            ctx.font=goalFont;
            ctx.letterSpacing='0px';
            ctx.textAlign='center';
            ctx.textBaseline='alphabetic';
            ctx.fillStyle='#006a43';
            const m=ctx.measureText(letter);
            // 대칭인 T와 O는 판 중심에 두고 비대칭인 R만 좌우 여백 차이를 보정한다.
            const x=letter==='R'?(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2:0;
            ctx.fillText(letter,x,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
          });
      });
    }
  });
}
// 두 모드 모두 원본 배지를 정비율로 보여 준 뒤 분리해 둔 테두리만 좌우로 이동한다.
function werderDiamond(t){
  const fit=Math.min(1,ctx.canvas.width/ctx.canvas.height*56/270);
  const badge=motifs.werder,rim=motifs.werderRim;
  if(!badge||!rim)return;
  const h=52,w=h*badge.naturalWidth/badge.naturalHeight;
  // 배지는 비율을 유지한 채 잠깐 움츠린다. 테두리와 빛의 시간차는 탐색 시에도 동일하다.
  const load=ease(t,.22,.30),release=ease(t,.30,.36);
  const size=1-.19*load+.19*release;
  const fade=ease(t,.30,.35);
  const spread=u=>1-Math.pow(1-ramp(u,.315,.49),3);
  const open=spread(t);
  const pulse=Math.sin(pi*ramp(t,.315,.54));
  const bounce=ease(t,.38,.45)-ease(t,.45,.54);
  group(220,28,fit,fit,()=>{
    if(fade<1){
      ctx.save();
      ctx.globalAlpha*=1-fade;
      ctx.drawImage(badge,-w*size/2,-h*size/2,w*size,h*size);
      ctx.restore();
    }
    if(!fade)return;
    for(const sign of [-1,1]){
      // 두 반쪽을 뒤따르는 녹색 면과 얇은 선이 바깥으로 퍼졌다가 걷힌다.
      group(0,0,sign,1,()=>{
        if(pulse>0){
          ctx.globalAlpha*=pulse;
          ctx.beginPath();ctx.rect(0,-28,250,56);ctx.clip();
          const edge=86*open+76*ease(t,.38,.54);
          group(edge,0,1,1,()=>{
            path('#009961','M-70 -28H0L19 0 0 28H-70L-51 0Z');
            path('#48c18c','M0 -28H4L23 0 4 28H0L19 0Z');
            for(let i=0;i<3;i++){
              const x=48+12*i,y=7+i*6;
              stroke('#b3f3d4',2,x,y,x+14-i*4,y);
              stroke('#b3f3d4',2,x,-y,x+14-i*4,-y);
            }
          });
        }
      });
      for(let i=2;i>=0;i--){
        // 잔상도 같은 원본의 좌우 절반을 쓴다. 바깥 두 겹은 먼저 치고 나간 뒤 옅어진다.
        const alpha=i===0?fade:open*(i===1 ? .49 : .19);
        if(!alpha)continue;
        ctx.save();
        ctx.globalAlpha*=alpha;
        const x=sign*((69+i*17)*open+(14+i*4)*bounce);
        ctx.drawImage(rim,sign>0?rim.width/2:0,0,rim.width/2,rim.height,
          x+(sign>0?0:-w*size/2),-h*size/2,w*size/2,h*size);
        ctx.restore();
      }
    }
    if(!open)return;
    ctx.save();ctx.beginPath();ctx.rect(-66*open,-28,132*open,56);ctx.clip();
    const pop=.64+.48*ease(t,.32,.42)-.16*ease(t,.42,.49)+.04*ease(t,.49,.56);
    group(-220*pop,7*(1-open)-3*bounce,pop,pop,()=>word('#fff',0,1,'TOR'));
    ctx.restore();
  });
}

// 글자 뒤에 까는 옅은 무늬의 색이다. 대비가 빠듯하면 글자색 쪽이 아니라 반대쪽으로 벌려 글자가 더 흐려지지 않게 한다.
export const grain=(bg,ink)=>teamColorContrastRatio(bg,ink)>=4?ink:
  teamColorContrastRatio(ink,'#ffffff')<teamColorContrastRatio(ink,'#000000')?'#000000':'#ffffff';
// 전용 장면이 없는 팀이 쓰는 공통 장면이다. 공이 중앙선을 눌러 센터서클을 열고, 그 원이 GOAL의 O가 된다.
// 도르트문트 A와 같은 반동으로 GOAL 양쪽이 열렸다가 닫힌다.
// 배경과 글자색은 그 경기의 팀 색을 그대로 쓴다.
function centerCircle(t,dir,{bg,ink}){
  const S=span(),half=halfWidth(),R=19,set=letters(),O=set[1];
  const roll=1-(1-ramp(t,.1,.235))**2,open=ease(t,.215,.295),settle=ease(t,.295,.365);
  // 잔디 깎은 결은 바탕과 거의 같은 밝기로만 둔다.
  ctx.globalAlpha*=.07;
  const turf=grain(bg,ink);
  for(let x=220-half;x<220+half;x+=56)rect(turf,x,0,28,56);
  ctx.globalAlpha/=.07;
  const center=settle*O.x;
  // 선은 원이 되면서 위아래 끝만 남고, 원이 O로 옮겨 가면 바깥으로 빠진다.
  const line=(1-settle)*ease(t,.1,.14);
  if(line){
    ctx.save();ctx.globalAlpha*=line;
    stroke(ink,2.4,220,-settle*30,220,28-R*Math.min(1,open*3)-settle*30);
    stroke(ink,2.4,220,28+R*Math.min(1,open*3)+settle*30,220,56+settle*30);
    ctx.restore();
  }
  const size=1-settle*(1-set.height/2/R),ring=1-ease(t,.335,.375);
  if(ring){
    ctx.save();ctx.globalAlpha*=ring*ease(t,.1,.14);
    ctx.lineWidth=2.4+settle*(set.height*.2-2.4);ctx.strokeStyle=ink;
    ctx.beginPath();
    // 공이 밀고 온 쪽의 반대편이 먼저 휘었다가 양쪽이 같은 원이 된다.
    const push=ease(t,.215,.25),back=ease(t,.245,.295);
    const r=Math.max(.01,R*size-settle*set.height*.1);
    for(const side of [-1,1]){
      const bend=side===dir?push:back;
      ctx.moveTo(220+center,28-r);
      ctx.ellipse(220+center,28,Math.max(.01,r*bend*(size*O.w/set.height*settle/size+1-settle)),r,0,-pi/2,pi/2,side<0);
    }
    ctx.stroke();ctx.restore();
  }
  // 공은 득점한 팀 쪽에서 굴러와 가운데에 멈추고 O 안에서 사라진다.
  const ball=9*(1-ease(t,.315,.375));
  if(ball>.1){
    const x=-dir*(S+14)*(1-roll);
    group(220+x+center,28,ball,ball,()=>{
      disc(bg,0,0,1.24);disc(ink,0,0,1.12);disc('#fff',0,0,.98);
      ctx.beginPath();ctx.arc(0,0,.98,0,tau);ctx.clip();
      ctx.rotate(x/9);
      ctx.fillStyle='#14181f';ctx.beginPath();
      for(let i=0;i<5;i++)ctx.lineTo(.4*sin(i*tau/5),-.4*cos(i*tau/5));
      ctx.fill();
      for(let i=0;i<5;i++){
        const a=i*tau/5,u=sin(a),v=-cos(a);
        stroke('#14181f',.13,.4*u,.4*v,.72*u,.72*v);
        ctx.beginPath();ctx.arc(1.02*u,1.02*v,.34,0,tau);ctx.fill();
      }
    });
  }
  group(220,28,1,1,()=>scarfChant(t,chantSpread(t),{set,ink}));
}

// 구단 장면 모듈이 함께 쓰는 도구다. ctx는 장면을 그릴 때마다 바뀌는 값을 그대로 따라간다.
export {mixColor,rimFor,deepen,rim};
export {ctx,pi,tau,ramp,ease,noise,group,rect,disc,path,stroke,word,letters,glyph,dots,motifs,isolate,span,halfWidth,chantSpring};
export {prepareMotifs,centerCircle,cannon,seagull,terrace,pylons,cardStand,waveScarf,tiger,weserFerry,werderDiamond};

export {useTeamFont};
export function drawScene(view,time,ms,swap){
  const {canvas}=view;
  // 점수판 여러 개가 동시에 재생할 수 있어 그릴 때마다 그 점수판의 서체로 되돌린다.
  [goalFont,openFont]=view.fonts;
  ctx=view.ink;ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);
  if(time<450||time>=ms)return;
  const unit=canvas.height/56;
  ctx.setTransform(unit,0,0,unit,canvas.width/2-220*unit,0);
  ctx.globalAlpha=ease(time,450,570);
  view.scene(.1+.74*ramp(time,450,ms-380),swap?-1:1,{...view.colors,foe:view.foe});
  ctx.globalAlpha=1;
}
