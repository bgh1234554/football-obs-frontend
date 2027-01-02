// 잉글랜드 구단의 골 장면이다. 좌표와 진행률의 기준은 scenes.js와 같다.
import {ctx,pi,tau,ramp,ease,noise,group,rect,disc,path,stroke,word,letters,glyph,dots,motifs,isolate,span,halfWidth,chantSpring as spring,grain,rim,rimFor,deepen,mixColor} from './scenes.js';
const {sin,cos,abs,min,max} = Math;
const mix=(a,b,k)=>a+(b-a)*k;
// 지나갔다가 되돌아오는 동작이다. a에서 b까지 올라가고 c에서 d까지 내려온다.
const pulse=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
function round(color,x,y,w,h,r){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
function poly(color,...points){
  ctx.fillStyle=color;ctx.beginPath();
  points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();ctx.fill();
}
function clipped(shape,draw){ctx.save();ctx.clip(shape);draw();ctx.restore()}
function box(x,y,w,h){const p=new Path2D();p.rect(x,y,w,h);return p}
// 분리한 문양은 높이로 크기를 맞춘다. 중심이 원점이다.
function emblem(layer,h,x=0,y=0,edge=null,width=1.3){
  if(!layer)return;
  const w=h*layer.width/layer.height;
  ctx.imageSmoothingQuality='high';
  rim(layer,edge,width,x-w/2,y-h/2,w,h);
  ctx.drawImage(layer,x-w/2,y-h/2,w,h);
}
function star(color,x,y,r,angle=0){
  poly(color,...Array.from({length:10},(_,i)=>{
    const a=angle+i*pi/5-pi/2,s=i%2?r*.42:r;
    return [x+s*cos(a),y+s*sin(a)];
  }));
}
// 선으로만 그려진 문양은 안쪽이 비어 바탕색이 비친다. 가로와 세로의 양끝 사이를 함께 채워 얼굴의 제 색을 만든다.
function filled(layer,color){
  const {width:w,height:h}=layer,shape=document.createElement('canvas');shape.width=w;shape.height=h;
  const data=layer.getContext('2d').getImageData(0,0,w,h).data,on=(x,y)=>data[(y*w+x)*4+3]>150;
  const rows=Array.from({length:h},()=>[w,-1]),columns=Array.from({length:w},()=>[h,-1]);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(on(x,y)){
    const r=rows[y],c=columns[x];r[0]=min(r[0],x);r[1]=x;c[0]=min(c[0],y);c[1]=y;
  }
  const g=shape.getContext('2d');g.fillStyle=color;
  for(let y=0;y<h;y++)for(let x=rows[y][0];x<=rows[y][1];x++)if(y>=columns[x][0]&&y<=columns[x][1])g.fillRect(x,y,1,1);
  return shape;
}
// 엠블럼에서 장면에 쓰는 모양만 분리한다. 영역은 엠블럼 높이를 310으로 봤을 때의 좌표로 적는다.
export function prepareMotifs(id,logo){
  const width=310*logo.naturalWidth/logo.naturalHeight;
  const cut=([x,y,w,h],alpha,color)=>isolate(logo,[x/width*400,y/310*400,w/width*400,h/310*400],
    (r,g,b,u,v)=>alpha(r,g,b,u*width/400,v*310/400),color);
  if(id===66)motifs.lion=cut([28,22,178,200],(r,g,b)=>ramp(r-b,30,120),'#ffe600');
  if(id===35)motifs.header=cut([30,120,170,190],(r,g,b,x,y)=>{
    if(Math.hypot(x-138,y-97)<51||y<128)return 0;
    // 머리카락 사이의 검은 선은 줄무늬 위에서도 머리로 읽히게 남긴다.
    const hair=r<95&&x>97&&y>149+(x-139)*1.2&&y<215+(191-x)*1.2&&y<237+(x-99.5)*1.16;
    return hair?1:ramp(min(g,b),60,210);
  });
  if(id===55)motifs.bee=cut([49,76,212,154],(r,g,b,x,y)=>{
    // 반지름 94의 원 테두리를 가로지르는 두 날개 끝만 사선으로 따로 남긴다.
    const u=abs(x-155);
    const wing=u>=68&&u<=103&&y>=102+(u-85)*.24&&y<=136&&(u<=94+(136-y)*.32);
    if(!wing&&Math.hypot(x-155,y-155)>90)return 0;
    return 1-ramp(min(r,g,b),120,225);
  });
  if(id===49)for(const [key,color] of [['staffLion','#fff'],['staffPlate','#011a45']])motifs[key]=cut([92,68,136,176],(r,g,b,x,y)=>Math.hypot(x-155,y-155)>100?0:1-ramp(r,30,110),color);
  if(id===52)for(const [key,color] of [['eagle','#fff'],['eagleDark','#123469']])motifs[key]=cut([22,0,212,216],(r,g,b,x,y)=>
    y>176&&(x<96||x>158)||y>184&&abs(x-126)>19||r>g+45?0:1-ramp(r,60,200),color);
  if(id===64){
    motifs.hullTiger=cut([16,58,212,172],(r,g,b,x,y)=>
      y<51+27*((x-122)/110)**2+5||abs(x-122)>102-.0046*max(0,y-150)**2?0:ramp(Math.hypot(r-240,g-138,b),45,120));
    motifs.hullFur=filled(motifs.hullTiger,'#f28900');
  }
  if(id===65)for(const [key,color] of [['tree','#c8102e'],['treeWhite','#fff'],['treeDark','#191a1d']])motifs[key]=cut([0,50,146,148],(r,g,b,x,y)=>y>173.5&&(x<59||x>88.6)?0:1,color); // 물결은 장면에서 이어 그리므로 나무만 남긴다.
  if(id===50)motifs.ship=cut([100,92,98,65],(r,g,b)=>ramp(r-b,45,110),'#ffd57a');
  if(id===33)motifs.devil=cut([104,132,90,110],(r,g,b,x,y)=>
    y>223&&(x<138||x>162)?0:1-ramp(g,60,150),'#b8000c');
  if(id===47)for(const [key,color] of [['cockerel','#0b1c56'],['whiteBird','#fff'],['giltBird','#ffcd58']])motifs[key]=cut([30,0,110,172],()=>1,color);
}
// 예전 빌라 파크의 조명탑은 전구를 A와 V 모양으로 달았다. 그 전구들이 날아올라 GOAL로 다시 모인다.
export function floodlights(t,dir,{cup=false}={}){
  const S=span(),half=halfWidth(),blue='#95bfe5',bulb='#fff3c4';
  const rise=ease(t,.04,.15),drop=ease(t,.3,.42),done=ease(t,.45,.5);
  const pair=letters('AV'),from=dots('AV',3.1),to=dots('GOAL',3.1),apart=46;
  if(!cup)rect('#26000f',220-half,0,2*half,56);
  // 양쪽 아래의 빛줄기는 글자가 완성된 뒤에도 천천히 하늘을 훑는다.
  const glow=ease(t,.2,.27)*.5+.5*ease(t,.42,.5);
  for(const s of [-1,1])for(let i=0;i<2;i++){
    const x=220+s*(S-12-i*34),a=s*(-.75+.5*sin(t*9+i*1.9+(s===dir?0:1.2)));
    ctx.save();ctx.globalAlpha*=glow*(i?.17:.3);
    poly(i?blue:'#fff',[x-3,60],[x+3,60],[x+sin(a)*110+15,-14],[x+sin(a)*110-15,-14]);ctx.restore();
  }
  // 관중은 클라렛과 하늘색 머플러를 흔든다.
  const cheer=ease(t,.4,.5);
  for(let i=-Math.ceil(half/12);i<=Math.ceil(half/12);i++){
    const x=220+i*12,y=51-cheer*(3+3*sin(t*46+i*1.7));
    const crowd=cup?'#6185d7':'#5e0630';
    disc(crowd,x,y,4);round(crowd,x-5,y+4,10,16,3);
    if(i%3===0)stroke(i%2?blue:'#c2185b',2.6,x-8,y-4+2*sin(t*40+i),x+8,y-4-2*sin(t*40+i));
  }
  if(drop<1)for(const s of [-1,1])group(220+s*apart,62*(1-rise)+66*drop,1,1,()=>{
    for(const k of [-1,1])stroke(blue,2.4,k*9,48,k*14,70);
    stroke(blue,1.6,-10,50,13,64);stroke(blue,1.6,10,50,-13,64);
    round(blue,-27,3,54,47,4);round(cup?'#00005b':'#1a000b',-25.2,4.8,50.4,43.4,3);
    // 꺼진 자리에도 소켓이 보여 전구판으로 읽힌다.
    for(let x=-21;x<=21;x+=6)for(let y=9;y<=45;y+=6)disc(cup?'#232396':'#3f0a22',x,y,1.3);
  });
  const surge=pulse(t,.27,.3,.31,.36);
  if(surge)for(const s of [-1,1]){
    ctx.save();ctx.globalAlpha*=.5*surge;round('#fff',220+s*apart-27,3,54,47,4);ctx.restore();
  }
  // 전구마다 켜지는 때와 출발하는 때를 조금씩 달리한다. 가는 길은 위로 솟았다가 제자리에 꽂힌다.
  if(done<1)for(let i=0;i<to.length;i++){
    const source=from[Math.floor(i*from.length/to.length)],[tx,ty]=to[i];
    const lit=ramp(t,.14+noise(i)*.09,.145+noise(i)*.09)*(t<.25&&noise(i+Math.floor(t*160))<.16?.35:1);
    if(!lit)continue;
    const go=.31+noise(i+9)*.05,p=ease(t,go,go+.12);
    // 글자마다 자기 조명판의 가운데에 놓는다.
    const side=source[0]<(pair[0].x+pair[0].w/2+pair[1].x-pair[1].w/2)/2?0:1,sx=(source[0]-pair[side].x)*1.12+(side?1:-1)*apart,sy=source[1]*1.12;
    const x=mix(sx,tx,p),y=mix(sy,ty,p)-sin(pi*p)*(16+30*noise(i+4))*(i%2?1:-.8);
    ctx.save();ctx.globalAlpha*=lit*(1-done);
    if(p>0&&p<1)stroke(blue,1.4,220+x,28+y,220+x-(tx-sx)*.12,28+y+cos(pi*p)*7*(i%2?1:-.8));
    disc('#ffca5f',220+x,28+y+62*(1-rise),2.1);disc(bulb,220+x,28+y+62*(1-rise),1.35);ctx.restore();
  }
  if(done){
    const flash=1-ease(t,.47,.56);
    ctx.save();ctx.globalAlpha*=done;
    ctx.shadowColor='#ffd873';ctx.shadowBlur=(6+16*flash)*ctx.canvas.height/56;word('#fff',28,1+.09*flash);ctx.restore();
  }
}
// 앞발이 쳐 올린 별이 하늘색 선에 떨어지고, 선이 튕기며 눕혀 둔 글자를 일으킨다.
export function villa(t,dir,{bg,ink}){
  // 사자와 별은 늘 노랑이고 선은 늘 하늘색이다. 유니폼 색에 묻힐 때만 클라렛을 쓴다.
  const claret='#670e36',edge=rimFor(bg,'#ffe600',claret,'#ffffff'),rope=teamColorContrastRatio(bg,'#95bfe5')<1.5?claret:'#95bfe5';
  const S=span(),half=halfWidth(),set=letters(),hit=.27,land=.41;
  const swing=pulse(t,hit-.02,hit+.03,.35,land);
  const after=max(0,t-land);
  const dip=6*swing+(after?17*Math.exp(-after*24)*cos(after*58):0);
  const line=47,rise=after?spring(t,land,.19):0;
  for(let i=0;i<4;i++){
    const k=max(.05,rise),x=set[i].x;
    const y=line+dip*(1-(x/half)**2)-2;
    glyph(set,i,ink,x,y-set.height/2*k,1,k);
  }
  ctx.lineWidth=3.4;ctx.strokeStyle=rope;ctx.beginPath();
  ctx.moveTo(220-half,line);ctx.quadraticCurveTo(220,line+2*dip,220+half,line);ctx.stroke();
  // 사자는 장면이 끝날 때까지 남고 별은 튕겨 나가 반대쪽 끝에 멈춘다.
  const enter=ease(t,.06,.2);
  group(220-dir*(S-33+75*(1-enter)),36,-dir,1,()=>{
    ctx.rotate(.3*pulse(t,.17,hit-.02,hit-.01,hit+.05)-.16*pulse(t,hit,hit+.04,.33,.45));
    emblem(motifs.lion,72,0,0,edge,1.6);
  });
  const paw=220-dir*(S-72);
  let x=paw,y=mix(-14,17,ease(t,.1,hit)),angle=t*9;
  if(t>hit){const p=ramp(t,hit,land);x=mix(paw,220,p);y=mix(17,line-8,p)-74*p*(1-p)}
  if(t>land){const p=ramp(t,land,.62);x=mix(220,220+dir*(S-28),p);y=mix(line-8,26,p)-60*p*(1-p);angle=land*9+(1-(1-p)**2)*tau}
  if(edge)star(edge,x,y,13.5,angle);
  star('#ffe600',x,y,9.5,angle);
  if(t>hit&&t<hit+.06)for(let i=0;i<7;i++){
    const a=i*tau/7,k=ramp(t,hit,hit+.06);
    stroke(edge||'#ffe600',1.6*(1-k)+.2,paw+cos(a)*(9+9*k),17+sin(a)*(9+9*k),paw+cos(a)*(11+15*k),17+sin(a)*(11+15*k));
  }
}
// 구단 만화 캐릭터 '빌라 빌란'이다. 2026년 카드 섹션의 정면 모습처럼 챙 넓은 고깔모자, 치켜 올라간 콧수염, 망토로 그린다. 눈 사이가 원점이다.
function villan({lift,look,twirl,tip,edgeColor,badge}){
  // D도 A의 도형을 그대로 쓰고 음영을 같은 면으로 합쳐 배지의 선과 색에 맞춘다.
  const claret=badge?'#470020':'#7d1540',deep=badge?claret:'#4d0a27',blue=badge?'#94bee5':'#95bfe5';
  const ink=badge?claret:'#14060d',skin=badge?'#fff':'#f6ead8',hat=badge?blue:claret,fold=badge?claret:deep;
  const line=(d,fill,edge=2.2)=>{
    const shape=new Path2D(d);ctx.lineJoin='round';
    ctx.lineWidth=badge?4.2:edge*2;ctx.strokeStyle=edgeColor;ctx.stroke(shape);ctx.fillStyle=fill;ctx.fill(shape);
  };
  line('M-54 64Q-52 34 -24 26L24 26Q52 34 54 64Z',claret);
  path(deep,'M-24 26L-12 64L12 64L24 26Z');
  path(blue,'M-26 25L-9 38L-15 46L-34 31ZM26 25L9 38L15 46L34 31Z');
  line('M-23 -14L-27 20L-19 15L-15 27L15 27L19 15L27 20L23 -14Z',ink,1.8);
  path(skin,'M-17 -16L-17 10Q-13 29 0 33Q13 29 17 10L17 -16Z');
  path(badge?blue:'#d9bfa4','M-2 -3L-4 9L0 11.5L4 9L2 -3Z');
  for(const s of [-1,1])group(0,0,s,1,()=>{
    path('#fff','M4 2.5L15.5 -3Q15 5.5 9 5.5Q5.5 5.5 4 2.5Z');
    ctx.save();ctx.clip(new Path2D('M4 2.5L15.5 -3Q15 5.5 9 5.5Q5.5 5.5 4 2.5Z'));
    disc(claret,9.5+2.6*look*s,1.6,3.1);disc(ink,9.5+2.6*look*s,1.6,1.5);ctx.restore();
    path(ink,'M2.5 1.5L16.5 -7L17 -3.5L4 3.5Z');
  });
  path(ink,'M0 26L-4 31L0 41L4 31Z');
  path(ink,'M-6 20Q0 23.5 6 20Q0 21.5 -6 20Z');
  for(const s of [-1,1])group(s*1.5,15,s,1,()=>{
    ctx.rotate(-.34*twirl);
    line('M0 -1Q8 -3.5 15 1Q35 8 44 -19Q46 5 29 8.5Q12 11 0 2Z',ink,1.5);
  });
  group(0,-8-lift,1,1,()=>{
    ctx.rotate(tip);
    line('M-21 -8Q-17 -28 -18 -35Q-27 -34 -41 -27Q-36 -42 -12 -47Q6 -50 13 -34Q18 -20 21 -8Z',hat);
    path(fold,'M-18 -35Q-10 -37 -4 -34Q-10 -32 -13 -24Z');
    path(badge?'#fee501':blue,'M-20 -18L19 -18L22 -6L-22 -6Z');
    line('M-53 -9Q-36 -7 -22 -9Q0 -4 22 -9Q36 -7 53 -9Q52 0 30 6Q0 13 -30 6Q-52 0 -53 -9Z',hat);
    path(fold,'M-46 -1Q0 9 46 -1Q36 5 30 6Q0 13 -30 6Q-38 4 -46 -1Z');
  });
}
function club(color,x,y,r){
  disc(color,x,y-r*.52,r*.5);disc(color,x-r*.5,y+r*.2,r*.5);disc(color,x+r*.5,y+r*.2,r*.5);
  poly(color,[x-r*.16,y-r*.3],[x+r*.16,y-r*.3],[x+r*.12,y+r*.4],[x+r*.36,y+r],[x-r*.36,y+r],[x-r*.12,y+r*.4]);
}
// 카드의 중심이 원점이다. face가 없으면 뒷면이다.
function card(w,h,face,border){
  round('#1c0410',-w/2-border,-h/2-border,w+2*border,h+2*border,4);round('#fffaf0',-w/2,-h/2,w,h,3.2);
  if(face){
    ctx.font='bold '+h*.27+'px Georgia, serif';ctx.letterSpacing='0px';ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle='#670e36';
    ctx.fillText(face,-w/2+w*.08,-h/2+h*.06);club('#670e36',-w/2+w*.2,-h/2+h*.44,h*.1);
    if(face==='A')club('#670e36',w*.1,h*.14,h*.25);
    return;
  }
  const inner=box(-w/2+2.6,-h/2+2.6,w-5.2,h-5.2);
  ctx.fillStyle='#670e36';ctx.fill(inner);
  clipped(inner,()=>{for(let k=-h;k<h;k+=6){stroke('#95bfe5',.9,-w,k-w,w,k+w);stroke('#95bfe5',.9,-w,k+w,w,k-w)}});
  disc('#670e36',0,0,w*.27);club('#fffaf0',0,0,w*.17);
}
// 빌란이 모자챙을 들고 노려보다가 카드 네 장을 뒤집어 깔고, 손에 남긴 클로버 에이스를 날려 차례로 뒤집는다.
export function villanBadge(t,dir,palette){villanAce(t,dir,palette,true)}
export function villanAce(t,dir,{bg,ink,bright},badge=false){
  const S=span(),half=halfWidth(),set=letters(),fan=['10','J','Q','K','A'];
  const cw=max(...set.map(l=>l.w))+9,ch=50,gap=3,total=4*cw+3*gap,room=S-total/2,size=min(.54,(room-3)/108);
  const side=-dir*(total/2+room/2),move=ease(t,.32,.43),throwAt=.475,stickAt=.6;
  // 카드는 자체 바탕을 갖는다. 유니폼은 무대와 연막에만 반영한다.
  const border=bright?1.45:1,edgeColor=badge?(bright?'#470020':'#94bee5'):bright?'#32051a':'#fff';
  const spark=bright?'#731540':'#95bfe5';
  // 안개 속 경기장 조명이 빌란을 따라간다.
  const at=220+side*move;
  const glow=ctx.createRadialGradient(at,26,4,at,26,135);
  glow.addColorStop(0,bright?'#95bfe564':'#95bfe5a0');glow.addColorStop(.45,bg+'40');glow.addColorStop(1,bg+'00');
  ctx.save();ctx.globalAlpha*=ease(t,.05,.2);rect(glow,220-half,0,2*half,56);ctx.restore();
  // 에이스가 지나가면 홀테 엔드의 연막처럼 클라렛과 하늘색 불꽃이 양끝에서 오른다.
  const pyro=ease(t,.57,.63);
  if(pyro)for(let i=0;i<26;i++){
    const s=i%2?1:-1,k=(t*3.2+noise(i))%1,x=220+s*(total/2+room*noise(i+40));
    ctx.save();ctx.globalAlpha*=.6*pyro*(1-k);disc(i%4<2?spark:ink,x+6*sin(k*6+i),60-62*k,2+5*k);ctx.restore();
  }
  // 자리를 옮길 때 망토가 펄럭이며 화면을 덮었다가 접힌다.
  const sweep=pulse(t,.315,.36,.375,.45);
  if(sweep)group(mix(220,at,.8),0,-dir,1,()=>{
    const w=(S*1.15)*sweep,flap=5*sin(t*70);
    cloth('#7d1540',[[8,-6],[-w*.5,-14+flap],[-w,-4],[-w*.88,16],[-w*.97,34+flap],[-w*.76,38],[-w*.72,62],[-w*.45,46+flap],[-w*.3,66],[8,62]]);
    cloth('#95bfe5',[[4,4],[-w*.45,0+flap],[-w*.82,6],[-w*.7,18],[-w*.72,30+flap],[-w*.5,32],[-w*.4,48],[4,54]]);
    cloth('#4d0a27',[[4,10],[-w*.4,8+flap],[-w*.7,11],[-w*.56,24+flap],[-w*.34,36],[4,48]]);
  });
  const rise=ease(t,.05,.15),show=ease(t,.17,.215),open=ease(t,.22,.285),won=ease(t,.6,.65);
  const scale=mix(1.02,size,move),y=mix(24,36.5,move)+70*(1-rise);
  const nod=pulse(t,.63,.66,.7,.74);
  const sly=.5*pulse(t,.29,.31,.33,.4)+pulse(t,throwAt-.03,throwAt,stickAt,.63);
  group(at,y,scale,scale,()=>{
    villan({badge,edgeColor,lift:17*show-6-4*move+3*sin(t*30)*won*(1-nod)*.3+3*nod,look:dir*sly,twirl:pulse(t,.175,.2,.205,.23)+won*(.5+.5*sin(t*42)),tip:dir*.12*nod});
    // 눈빛은 챙이 올라간 순간 한 번 번뜩인다.
    const glint=pulse(t,.205,.222,.225,.25);
    if(glint)for(const s of [-1,1])group(s*9.5,1,glint,glint,()=>{poly('#fff',[-11,0],[0,-1.3],[11,0],[0,1.3]);poly('#fff',[0,-9],[1.3,0],[0,9],[-1.3,0])});
  });
  // 부채꼴로 든 카드는 얼굴 아래를 가린다. 에이스는 던질 때까지 손에 남는다.
  const hold=i=>{
    const a=(i-2)*.25*open*(1-(i===4?move:0)),px=mix(i===4?0:0,(i===4?30:0),move),s=scale;
    return {x:at+s*(50*sin(a)+px*dir),y:y+s*(75-50*cos(a)+50*(1-open)+(i===4?-14*move:0)),a:a+(i===4?.2*dir*move:0),w:27*s,h:40*s};
  };
  const slot=i=>220+(i-1.5)*(cw+gap);
  const ace=ramp(t,throwAt,stickAt),rest=-side;
  const aceX=mix(side+dir*30*size,rest,ace);
  for(let i=0;i<4;i++){
    // 진행 방향의 먼 자리부터 던진다.
    const n=dir>0?3-i:i,start=.315+n*.022,p=ease(t,start,start+.085),from=hold(i);
    if(t<.22)break;
    const reach=throwAt+(stickAt-throwAt)*((slot(i)-220)*dir+abs(side)-30*size)/(2*abs(side)-30*size);
    const turn=ramp(t,reach-.008,reach+.05),hop=sin(pi*ramp(t,reach-.008,reach+.085));
    const party=won*max(0,sin((t-.62)*36-n*.8))*Math.exp(-max(0,t-.62)*9);
    const width=p<1?cos(pi*p):cos(pi*turn),faceUp=p<.5;
    group(mix(from.x,slot(i),p),mix(from.y,28,p)-16*sin(pi*p)-3*hop-2*party,max(.03,abs(width)),1,()=>{
      ctx.rotate(mix(from.a,0,p)+dir*tau*p*(p<1));
      const w=mix(from.w,cw,p),h=mix(from.h,ch,p);
      if(faceUp)card(w,h,fan[i],border);
      else if(turn<.5)card(w,h,null,border);
      else{
        round('#1c0410',-w/2-border,-h/2-border,w+2*border,h+2*border,4);round('#fffaf0',-w/2,-h/2,w,h,3.2);
        club('#670e36',-w/2+5,-h/2+5.5,2.8);club('#670e36',w/2-5,h/2-5.5,2.8);
        group(-220,-28,1,1,()=>glyph(set,i,'#670e36',0,28));
      }
    });
    const ring=ramp(t,reach,reach+.07);
    if(ring>0&&ring<1)for(let j=0;j<8;j++){
      const a=j*tau/8+.4,r=20+24*ring;
      stroke(j%2?spark:ink,2.4*(1-ring)+.2,slot(i)+cos(a)*r,28+sin(a)*r,slot(i)+cos(a)*(r+9*(1-ring)),28+sin(a)*(r+9*(1-ring)));
    }
  }
  if(t>.22){
    const from=hold(4),land=max(0,t-stickAt),wob=ace===1?.25*Math.exp(-land*26)*sin(land*90):0;
    const big=min(1,(room-5)/34),w=mix(from.w,31*big,ace),h=mix(from.h,46*big,ace);
    if(ace>0&&ace<1)for(let j=1;j<5;j++)poly(j%2?spark+'60':ink+'50',[220+aceX,20+j*4],[220+aceX-dir*(28+j*13)*sin(pi*ace),22+j*4],[220+aceX,24+j*4]);
    group(ace?220+aceX:from.x,ace?mix(from.y,28,ace)-9*sin(pi*ace):from.y,1,1,()=>{
      ctx.rotate(mix(from.a,dir*.12,ace)+dir*tau*3*ace*(ace<1)+wob);card(w,h,'A',border);
    });
  }
  // 에이스를 쥔 손가락이다. 카드를 날리면 아래로 내린다.
  const grip=ease(t,.38,.43)*(1-ease(t,throwAt,throwAt+.05)),held=hold(4);
  if(grip)for(let i=0;i<3;i++)group(held.x+dir*(i*3.4-5),held.y+held.h*.36+i*.5+16*(1-grip),1,1,()=>{ctx.rotate(dir*.35);round('#14060d',-2.4,-5,4.8,18,2.4);round('#f6ead8',-1.6,-4.2,3.2,17,1.6)});
}
// 꼭짓점 사이를 곡선으로 이어 천의 가장자리로 그린다.
function cloth(color,points){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...points[0]);
  for(let i=1;i<points.length-1;i++){const [x,y]=points[i],[u,v]=points[i+1];ctx.quadraticCurveTo(x,y,(x+u)/2,(y+v)/2)}
  ctx.lineTo(...points[points.length-1]);ctx.closePath();ctx.fill();
}
// 본머스 엠블럼의 공이다. 검은 원 안에 다섯 군데가 패인 흰 면과 검은 오각형이 있다.
function crestBall(x,y,r,angle,ink){
  disc(ink,x,y,r);
  const ring=points=>points.map(([k,a])=>[x+r*k*cos(a+angle-pi/2),y+r*k*sin(a+angle-pi/2)]),five=[0,1,2,3,4].map(i=>i*tau/5);
  poly('#fff',...ring(five.flatMap(a=>[[.71,a],[.91,a+.41],[.94,a+tau/10],[.91,a+tau/5-.41]])));
  poly(ink,...ring(five.map(a=>[.4,a])));
}
// 줄기 하나에 달린 체리 두 알이다. 엠블럼처럼 검은 테두리와 단색 면으로 그리고, 그늘은 옆얼굴과 같은 사선 줄무늬로 넣는다.
function cherryPair(x,y,size,swing){
  const ink='#141010',fruit=[[-10.5,32,11],[11.5,36,12]];
  const hatch=(shape,x,y,r)=>clipped(shape,()=>{
    ctx.lineCap='butt';
    for(let i=0;i<7;i++){const k=(i-1)*3.3;stroke(ink,1.6,x-r+k,y-r-k,x+r+k,y+r-k)}
  });
  group(x,y,size,size,()=>{
    ctx.rotate(swing);ctx.lineCap='round';ctx.lineJoin='miter';
    for(const [color,w] of [[ink,6.6],['#fff',2.8]])for(const [cx,cy] of fruit){
      ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(cx*.2,cy*.45,cx,cy-8);ctx.stroke();
    }
    const leaf=new Path2D('M-1 1L8 -6L19 -6L29 3L18 9L7 8Z');
    ctx.lineWidth=4;ctx.strokeStyle=ink;ctx.stroke(leaf);ctx.fillStyle='#fff';ctx.fill(leaf);
    clipped(leaf,()=>{for(let i=0;i<6;i++)stroke(ink,1.3,3+i*4,1,13+i*4,11)});
    for(const [cx,cy,r] of fruit){
      disc(ink,cx,cy,r+2.2);disc('#e0161d',cx,cy,r);
      // 줄무늬는 오른쪽 아래의 초승달에만 넣어 둥근 알로 읽히게 한다.
      const shade=new Path2D();
      shade.arc(cx,cy,r,-pi*.3,pi*.8);shade.quadraticCurveTo(cx+r*.3,cy+r*.35,cx+r*cos(pi*.3),cy-r*sin(pi*.3));
      hatch(shade,cx,cy,r*1.4);
      // 꼭지 자리와 각진 반사광은 엠블럼 공의 면처럼 곧은 변으로 깎는다.
      poly(ink,[cx-r*.42,cy-r*.98],[cx+r*.42,cy-r*.98],[cx,cy-r*.55]);
      poly('#fff',[cx-r*.72,cy-r*.1],[cx-r*.6,cy-r*.5],[cx-r*.36,cy-r*.62],[cx-r*.32,cy-r*.3],[cx-r*.5,cy+r*.08]);
    }
  });
}
// 배지의 옆얼굴이 배지에서 튀어나와 큰 공을 머리로 받아 친다. 부딪친 힘이 줄무늬를 밀어내고, 공은 화면 앞으로 튀어나왔다가 O에 꽂힌다.
export function cherries(t,dir,{bg,ink,bright,cup}){
  const S=span(),half=halfWidth(),set=letters(),hit=.25,stop=.42,step=26,black='#141010';
  const scale=.235,ballX=-(S-32),ballY=13,goal=set[1].x*dir;
  const wave=(x,at,start)=>{
    const p=ramp(t,start,start+.17),d=x-at;
    return p>0&&p<1?Math.sign(d)*11*(1-p)*Math.exp(-(((abs(d)-p*(S+90))/38)**2)):0;
  };
  const start=-Math.ceil(half/step)*step;
  for(let x=start;x<=half+step;x+=step){
    const u=x*dir,push=(wave(u,ballX,hit)+wave(u,goal,stop))*dir;
    ctx.save();ctx.globalAlpha*=bg==='#d2151b'?1:.17;
    poly(cup?'#d2151b':bright?'#9b1421':black,[220+x-6.5+push*.4,0],[220+x+6.5+push*.4,0],[220+x+6.5+push,28],[220+x+6.5+push*.4,56],[220+x-6.5+push*.4,56],[220+x-6.5+push,28]);ctx.restore();
  }
  const burst=(x,y,at,length)=>{
    const k=ramp(t,at,at+.11);
    if(!k||k>=1)return;
    for(let i=0;i<18;i++){
      const a=i*tau/18+noise(i)*.3,near=16+length*k*.8,far=near+(14+34*noise(i+3))*(1-k);
      group(220+dir*x,y,1,1,()=>{ctx.rotate(a);poly(i%3?'#fff':'#ffb3a8',[near,-2.6*(1-k)],[far+12,0],[near,2.6*(1-k)])});
    }
    ctx.save();ctx.globalAlpha*=(1-k);ctx.strokeStyle='#fff';ctx.lineWidth=5*(1-k)+.5;ctx.beginPath();ctx.arc(220+dir*x,y,14+length*k,0,tau);ctx.stroke();ctx.restore();
  };
  burst(ballX-5,ballY+11,hit-.012,70);
  // 공을 받는 동안 함께 눌렸다가 튕겨 올린다.
  const dip=k=>4*pulse(k,.215,.232,.236,hit);
  const gone=ease(t,.45,.58);
  if(gone<1){
    const gaps=new Path2D();
    for(let x=start;x<=half+step;x+=step)gaps.rect(220+x-step/2*(1-gone),-4,step*(1-gone)+.3,64);
    // 공이 이마에 닿는 순간 머리와 공의 자리, 각도, 크기 비율이 엠블럼과 똑같이 겹친다. 좌표는 엠블럼 높이 310이 기준이다.
    const jump=ease(t,.07,.19),swing=-.42*pulse(t,.1,.18,.18,.217)+.2*pulse(t,hit,hit+.025,hit+.04,hit+.11);
    // 공이 떠나면 머리를 키워 옆얼굴 전체를 보여 준다.
    const rise=ease(t,hit+.01,hit+.1),size=scale+.045*rise;
    clipped(gaps,()=>group(220+dir*ballX,ballY+dip(t)+58*(1-jump)-17*rise,dir*size,size,()=>{
      ctx.translate(-17,165);ctx.rotate(swing);ctx.translate(17,-165);
      if(bright){ctx.shadowColor='#190908';ctx.shadowBlur=4;ctx.shadowOffsetX=2}
      if(motifs.header)ctx.drawImage(motifs.header,30-137.5,120-97,170,190);
    }));
  }
  const p=ramp(t,hit,stop),fly=p*p*(3-2*p)*.35+p*.65,r=set.height/2;
  const place=k=>{
    const q=ramp(k,hit,stop),f=q*q*(3-2*q)*.35+q*.65;
    return k<hit?[mix(ballX+62,ballX,ramp(k,.07,.215)),mix(-34,ballY,ramp(k,.07,.215)**2)+dip(k),50*scale]
      :[mix(ballX,goal,f),mix(ballY,28,q)-9*sin(pi*q),mix(50*scale,r,q)+20*sin(pi*q)];
  };
  burst(goal,28,stop,100);
  // 나머지 글자는 공이 꽂히는 순간 공 뒤에서 튀어나온다.
  const out=t>stop?spring(t,stop,.15):0;
  for(const i of [0,2,3])if(out)glyph(set,i,ink,mix(set[1].x,set[i].x,out),28,mix(.4,1,out),mix(.4,1,out));
  const settle=ease(t,.46,.52);
  if(settle<1&&t>.07){
    if(p>0&&p<1)for(let j=4;j>0;j--){
      const [x,y,size]=place(max(hit,t-j*.012));
      ctx.save();ctx.globalAlpha*=.11*(5-j);disc('#fff',220+dir*x,y,size*(1-j*.09));ctx.restore();
    }
    const [x,y,size]=place(t),press=.35*pulse(t,.215,.232,.236,hit)+pulse(t,stop-.006,stop,stop+.01,stop+.04);
    ctx.save();ctx.globalAlpha*=1-settle;
    group(220+dir*x,y,1-.24*press,1+.14*press,()=>crestBall(0,0,size,t<hit?-dir*5*(.215-min(t,.215)):dir*fly*tau*2,black));ctx.restore();
  }
  if(settle){ctx.save();ctx.globalAlpha*=settle;glyph(set,1,ink);ctx.restore()}
  // 체리는 글자 바깥에 남는 폭만큼 한쪽에 한 쌍에서 세 쌍까지 매단다. 글자에 가까운 쪽부터 차례로 내려온다.
  const room=S-set.total/2-16,count=max(1,min(3,Math.floor(room/50)));
  for(const s of [-1,1])for(let i=0;i<count;i++){
    const at=.47+i*.03+(s===dir?0:.015),k=t>at?spring(t,at,.2):0;
    if(k)cherryPair(220+s*(set.total/2+16+room*(i+.5)/count),-58+(i%2?62:66)*k,min(.9,room/58),.42*Math.exp(-(t-at)*7)*sin((t-at)*36)*s);
  }
}
// 벌이 밟은 칸부터 육각 면이 뒤집힌다. 뒤집힌 면에만 글자가 보여 획이 차례로 맞는다.
export function beehive(t,dir,{bg,ink}){
  const S=span(),half=halfWidth(),R=15.6,dx=R*Math.sqrt(3),dy=R*1.5,set=letters();
  const wide=set.total/2+13,landed=.25;
  const open=new Path2D();
  for(let row=-1;row<=1;row++)for(let i=-Math.ceil(half/dx);i<=Math.ceil(half/dx);i++){
    const x=(i+(row?.5:0))*dx,y=row*dy;
    const flips=abs(x)<wide,delay=landed+Math.hypot(x,y)*.0021;
    const k=flips?ease(t,delay,delay+.1):0,squash=max(.02,abs(cos(pi*k)));
    const lift=flips?1:1-.25*ramp(abs(x),wide,half);
    const cell=scale=>Array.from({length:6},(_,j)=>{
      const a=j*pi/3-pi/2;return [220+x+scale*cos(a),28+y+scale*sin(a)*squash];
    });
    if(k<.5){
      ctx.save();ctx.globalAlpha*=lift*ease(t,.06,.16);
      ctx.globalAlpha*=.56;poly(ink,...cell(R-.6));ctx.globalAlpha/=.56;poly(bg,...cell(R-1.9));ctx.restore();
    }else{
      const points=cell(R-.35);
      points.forEach(([a,b],j)=>j?open.lineTo(a,b):open.moveTo(a,b));open.closePath();
    }
  }
  ctx.fillStyle=ink;ctx.fill(open);
  if(t>.6)rect(ink,220-set.total/2-2,9,set.total+4,38);
  // 모두 뒤집힌 뒤에는 칸 사이의 틈이 획을 자르지 않게 글자를 통째로 그린다.
  if(t>.6)word(bg);else clipped(open,()=>word(bg));
  const come=ease(t,.08,landed),leave=ease(t,.31,.5),flap=.12*sin(t*150)*(leave&&leave<1||come<1?1:0);
  const x=220+dir*(mix(-S-40,0,come)+(S-27)*leave),y=28-19*sin(pi*come)*(1-come)-10*sin(pi*leave)+1.5*sin(t*40)*leave;
  const size=mix(46,34,leave);
  group(x,y,1,1,()=>{
    ctx.rotate(dir*(.5*(1-come)+.5*sin(pi*leave)));
    ctx.scale(1+flap,1);
    // 벌의 몸은 검정이라 어두운 유니폼에서만 밝은 윤곽을 두른다.
    const edge=rimFor(bg,'#130b0d','#fff3d0');
    if(!edge){ctx.shadowColor='#fff';ctx.shadowBlur=3;ctx.shadowOffsetY=1}
    emblem(motifs.bee,size,0,0,edge,1);ctx.shadowBlur=0;ctx.shadowOffsetY=0;emblem(motifs.bee,size);
  });
}
function pill(x,y,w,h,r){const p=new Path2D();p.roundRect(x,y,w,h,r);return p}
// 글자 B의 기둥이 몸통, 둥근 배 두 개가 날개다. open이 0이면 글자, 1이면 반대쪽 날개까지 펴진 벌이다. 머리가 위를 본다.
function beeLetter(open,flap,ink,halo){
  const edge=mixColor(ink,'#130b0d',open),body=mixColor(ink,'#ffc20e',open);
  ctx.lineJoin='round';ctx.translate(-7*(1-open),0);
  const w=mix(3.1,7.5,open),trunk=pill(-w,mix(-19.6,-14,open),2*w,mix(39.2,35,open),mix(.5,7.5,open));
  // 어두운 바탕에서는 검은 선을 지키고 바깥에만 크림색을 두른다.
  for(const rimmed of halo&&open?[true,false]:[false]){
  for(const s of [-1,1]){
    const wide=(s>0?1:open)*(1-.3*flap*open)*mix(1,1.3,open);
    if(wide>.02)group(0,0,s*wide,1,()=>{
      for(const d of ['M0 -16.5H6.5A7.6 7.6 0 0 1 6.5 -1.3H0Z','M0 -1.3H8A9 9 0 0 1 8 16.5H0Z']){
        const wing=new Path2D(d);ctx.save();ctx.globalAlpha*=open;ctx.fillStyle='#fff';ctx.fill(wing);ctx.restore();ctx.lineWidth=mix(6.2,2.4,open)+(rimmed?4.5*open:0);ctx.strokeStyle=rimmed?mixColor(ink,halo,open):edge;ctx.stroke(wing);
      }
    });
  }
  if(rimmed){ctx.lineWidth=6.5*open;ctx.strokeStyle=halo;ctx.stroke(trunk);disc(halo,0,-18,9.4*open)}
  }
  if(open)for(const s of [-1,1]){
    ctx.lineCap='round';stroke(edge,1.9*open,s*2,-20,s*6*open,-20-9*open);disc(edge,s*6*open,-20-9*open,1.9*open);
  }
  if(open)disc(edge,0,-18,7*open);
  ctx.fillStyle=body;ctx.fill(trunk);
  if(open){
    clipped(trunk,()=>{ctx.globalAlpha*=open;for(const y of [-7,3,13])rect('#130b0d',-10,y,20,5)});
    ctx.lineWidth=2.2*open;ctx.strokeStyle=edge;ctx.stroke(trunk);
  }
}
// 1993년 배지의 짚벌통처럼 둥근 띠를 쌓는다. 바닥 가운데가 원점이다.
function beeSkep(halo){
  const line='#130b0d';
  const rows=[[9,9],[16,10],[20.5,10],[23,11]];let y=-46;
  ctx.lineJoin='round';
  if(halo){
    ctx.lineWidth=6;ctx.strokeStyle=halo;let top=-46;
    for(const [w,h] of rows){ctx.stroke(pill(-w,top,2*w,h+1.6,6));top+=h}
    ctx.stroke(pill(-27,-5.5,54,7,2));
  }
  for(const [w,h] of rows){
    const band=pill(-w,y,2*w,h+1.6,[w>10?6:8,w>10?6:8,3.5,3.5]);ctx.fillStyle='#ffc20e';ctx.fill(band);
    ctx.save();ctx.clip(band);rect('#e39a00',-w,y+h*.62,2*w,h);ctx.restore();
    ctx.lineWidth=2;ctx.strokeStyle=line;ctx.stroke(band);y+=h;
  }
  ctx.fillStyle=line;ctx.fill(pill(-27,-5.5,54,7,2));
  path('#130b0d','M-6.5 -5V-12A6.5 6.5 0 0 1 6.5 -12V-5Z');
}
// 1890년대 학생이다. 밀짚모자를 쓰고 관중석 아래에서 고개를 든다. 눈높이가 원점이다.
function beeStudent(i,shout,wave,band,look){
  const skin=['#f2c49b','#e8b184','#f4cda8'][i%3],hair=['#4a2d1a','#1f1713','#8a5426'][i%3],coat=['#22304a','#3b2a2a','#2c3a33'][i%3];
  path(coat,'M-15 32V18Q-14 11 -5 10H5Q14 11 15 18V32Z');
  poly('#fff',[-5,9],[5,9],[3.4,15],[0,12.4],[-3.4,15]);poly(band,[-1.7,12.6],[1.7,12.6],[2.3,24],[-2.3,24]);
  disc(hair,0,-1.6,9.4);ctx.fillStyle=skin;ctx.fill(pill(-8.2,-5,16.4,15.6,7));
  for(const s of [-1,1]){disc('#1c1210',s*3.3+look,0,1.15);ctx.lineCap='round';stroke(hair,1.2,s*3.3-1,-3-1.2*shout,s*3.3+2.4,-3-1.2*shout)}
  ctx.fillStyle='#6d1416';ctx.beginPath();ctx.ellipse(look*.8,6,2+1.2*shout,.7+2.8*shout,0,0,tau);ctx.fill();
  if(i%3===1)path(hair,'M-4.4 4.4Q-1.5 1.6 .8 3.2Q3 1.6 6 4.4Q3 4.6 .8 4Q-1.5 4.6 -4.4 4.4Z');
  const hat=()=>{
    ctx.fillStyle='#f3dca0';ctx.fill(pill(-8.4,-13.5,16.8,9,1.6));rect(band,-8.4,-8.6,16.8,3.3);
    ctx.fillStyle='#e2c379';ctx.beginPath();ctx.ellipse(0,-4.9,13.6,2.3,0,0,tau);ctx.fill();
  };
  const w=abs(wave),s=wave<0?-1:1;
  if(w){ctx.lineCap='round';stroke(coat,5.4,s*12,18,s*14.5,18-15*w);disc(skin,s*14.5,15-15*w,2.9)}
  group(s*10*w,-1-7*w,1,1,()=>{ctx.rotate(s*.4*w);hat()});
}
// 친구를 응원하던 학생들의 "Buck up, B's!"가 Bees로 전해진 이야기다. 외친 B가 벌이 되어 벌통에 들어갔다가 GOAL을 물고 나온다.
export function buckUpBees(t,dir,{bg,ink}){
  const S=span(),set=letters(),edge=set.total/2,room=S-edge,halo=rimFor(bg,'#130b0d','#fff3d0');
  const band=teamColorContrastRatio(bg,'#f3dca0')>=1.8?bg:'#8c1018';
  const order=dir>0?[0,1,2,3]:[3,2,1,0],slot=k=>dir*set[order[k]].x;
  const hiveScale=min(1,(room-8)/54),hx=S-max(27*hiveScale+5,room*.46),door=[hx,54-9*hiveScale];
  const fans=max(1,min(3,Math.floor((room-4)/31))),fanX=i=>-S+(room-4)*(i+.5)/fans+1;
  const at=k=>.1+k*.034,turn=k=>.262+k*.014,out=k=>.436+k*.021,land=k=>out(k)+.085;
  const party=ease(t,.585,.635);
  // 나는 길을 짧게 앞서 재서 벌의 머리를 진행 방향으로 돌린다.
  const fly=(pos,size,phase,shrink=1)=>{
    const [x,y]=pos(t),[a,b]=pos(t+.004);
    group(x,y,size*shrink,size*shrink,()=>{ctx.rotate(Math.atan2(b-y,a-x)+pi/2);beeLetter(1,.5+.5*sin(t*230+phase),ink,halo)});
  };
  group(220,0,dir,1,()=>{
    for(let i=0;i<fans;i++){
      const up=ease(t,.035+i*.014,.1+i*.014),mine=[0,1,2,3].filter(k=>k%fans===i);
      const shout=max(...mine.map(k=>pulse(t,at(k)-.02,at(k),at(k)+.025,at(k)+.05)),party*abs(sin(t*30+i)),0);
      const hop=party*abs(sin(t*30+i*1.1))*4+2.5*shout*(1-party);
      const size=min(1,(room-4)/fans/30);
      group(fanX(i),36+34*(1-up)-hop,dir*size,size,()=>{
        beeStudent(i,shout,party*(i%2?0:i===fans-1?-dir:dir),band,dir);
      });
    }
    // 벌통은 학생들 맞은편에서 솟고, 벌이 들어갈 때마다 부푼다.
    const rise=t>.2?spring(t,.2,.09):0,full=ramp(t,.37,.43);
    const gulp=[0,1,2,3].reduce((sum,k)=>sum+pulse(t,out(k)-.012,out(k),out(k)+.004,out(k)+.03),0);
    const puff=.1*full*(1-ramp(t,.44,.54))*(1+.5*sin(t*190))-.1*gulp;
    if(rise>0)group(hx,55+52*(1-rise),hiveScale*(1+puff),hiveScale*(1+puff*.8),()=>{ctx.rotate(.05*full*(1-ramp(t,.5,.58))*sin(t*150));beeSkep(halo)});
  });
  // 외침은 글자 자리까지 날아가 잠깐 서고, 그 자리에서 날개를 편다.
  for(let k=0;k<4;k++){
    const go=ramp(t,at(k),at(k)+.075);
    if(!go||t>turn(k)+.075)continue;
    const from=fanX(k%fans),x=mix(from+8,slot(k),1-(1-go)**2),y=mix(38,28,go)-15*sin(pi*go),open=ease(t,turn(k),turn(k)+.055);
    const grow=mix(.25,1,ease(go,0,.8))*(1+.16*sin(pi*ramp(t,at(k)+.07,at(k)+.115))),lift=ease(t,turn(k)+.03,turn(k)+.075);
    const size=grow*mix(set.height/39.2,.66,lift);
    group(220+dir*x,y-3*lift,size,size,()=>{ctx.rotate((1-go)*-.5*dir);beeLetter(open,.5+.5*sin(t*230+k),ink,halo)});
  }
  group(220,0,dir,1,()=>{
    // 벌 한 마리가 세 마리로 늘어나 고리를 그리며 벌통 문으로 들어간다.
    for(let k=0;k<4;k++)for(let j=0;j<3;j++){
      const a=turn(k)+.075,b=.376+k*.01+j*.012,u=ramp(t,a,b);
      if(t<a||u>=1)continue;
      const pos=time=>{
        const v=max(0,(time-a)/(b-a)),e=v*v*(3-2*v),loop=sin(pi*min(1,v));
        return [mix(slot(k),door[0],e)+loop*(j-1)*16*cos(v*6),mix(25,door[1],e)+loop*((j-1)*13+9*sin(v*9+k*2))];
      };
      fly(pos,mix(.66,.46,ramp(u,0,.35)),k*3+j,1-ramp(u,.86,1));
    }
    // 글자마다 벌 두 마리가 위쪽 모서리를 물고 나와 제자리에 내려놓는다.
    for(let k=0;k<4;k++){
      const u=ramp(t,out(k),land(k));
      if(!u)continue;
      const i=order[k],e=ease(u,0,1),x=mix(door[0],slot(k),e),y=mix(door[1],28,e)-13*sin(pi*e)*(1-e),size=mix(.12,1,ease(u,0,.55));
      const drop=u>=1?1-.16*Math.exp(-(t-land(k))*26)*cos((t-land(k))*75):1;
      group(x,y+set.height/2*(1-drop),dir*size,size*drop,()=>glyph(set,i,ink,-220,0));
      const leave=ramp(t,land(k),land(k)+.13);
      for(const s of [-1,1]){
        const n=k*2+(s>0?1:0),side=n%3===2?-1:1,cx=side*(edge+room*.5),reach=room*(side>0?.36:.3);
        const beat=[0,1,0,2,3,0,4,0][n]*tau/5,roam=time=>[cx+reach*sin(time*17+beat),side>0?18+11*sin(time*34+2*beat):6.5+3*sin(time*34+n)];
        const hold=time=>{const q=ramp(time,out(k),land(k)),f=ease(q,0,1);return [mix(door[0],slot(k),f)+s*set[i].w*.34*mix(.12,1,ease(q,0,.55)),mix(door[1],28,f)-13*sin(pi*f)*(1-f)-set.height*.5*mix(.12,1,ease(q,0,.55))]};
        const pos=time=>{const f=ease(ramp(time,land(k),land(k)+.13),0,1),a=hold(time),b=roam(time);return [mix(a[0],b[0],f),mix(a[1],b[1],f)-9*sin(pi*f)]};
        // 다 나르면 양옆에 세 마리씩 남아 8자를 그리며 춤춘다. 좁은 막대에서는 한 마리씩만 남긴다.
        const stay=room>80?n!==5&&n!==7:n===2||n===3;
        if(stay||leave<1)fly(pos,.44,n,stay?1:1-leave);
      }
    }
  });
}
// 입장곡 "Liquidator"에 맞춘 박수 네 번이 G, O, A, L을 하나씩 불러낸다. 굴러 들어온 레코드판은 O가 된다.
export function liquidator(t,dir,{bg,ink,bright}){
  const S=span(),half=halfWidth(),set=letters(),deep='#01285c',beats=[.3,.355,.41,.465],shout=.56;
  const ox=set[1].x,edge=set.total/2,room=S-edge,R=set.height/2;
  const clap=beats.reduce((sum,at)=>sum+pulse(t,at-.022,at,at+.004,at+.03),0),cheer=pulse(t,shout-.03,shout+.02,shout+.05,shout+.2);
  rect(bg,220-half,0,2*half,56);
  const roll=ease(t,.05,.24),into=ease(t,beats[1]-.01,beats[1]+.06),x=mix(-dir*(S+34),ox,roll),r=mix(25,R,into);
  // 박자마다 레코드판의 홈 모양 물결이 퍼진다.
  for(const at of [.24,...beats,shout]){
    const k=ramp(t,at,at+.2);
    if(k>0&&k<1)for(let i=0;i<2;i++){
      ctx.save();ctx.globalAlpha*=(1-k)*.5;ctx.lineWidth=2.4;ctx.strokeStyle=ink;
      ctx.beginPath();ctx.arc(220+ox,28,28+(S+60)*k+i*9,0,tau);ctx.stroke();ctx.restore();
    }
  }
  // 외치는 순간 글자 바깥에서 깃발이 올라온다. 깃발 수는 남는 폭에 맞춘다.
  const count=room>150?2:room>58?1:0;
  for(const s of [-1,1])for(let i=0;i<count;i++){
    const up=spring(t,.475+i*.03+(s===dir?0:.012),.2);
    if(t<.475||!count)continue;
    const w=min(50,room/count-14),h=31,cx=edge+14+(room-14)*(i+.5)/count,px=220+s*(cx-w/2);
    group(px,64*(1-up),s,1,()=>{
      ctx.rotate(.07*sin(t*22+i*2+s));
      rect(bright?deep:'#e9eef7',-1.2,1,2.4,64);
      const wave=u=>3.2*(u/w)*sin(u*.13-t*46+i*2),cloth=grow=>{
        const p=new Path2D();
        for(let u=0;u<=w;u+=2)p[u?'lineTo':'moveTo'](u,4-grow+wave(u));
        for(let u=w;u>=0;u-=2)p.lineTo(u,4+h+grow+wave(u));
        p.closePath();return p;
      };
      ctx.fillStyle='#fff';ctx.fill(cloth(0));
      const field=cloth(-3);ctx.fillStyle=i%2?'#fff':'#0b5fc4';ctx.fill(field);
      if(i%2)clipped(field,()=>{for(let k=0;k<3;k++)rect('#0b5fc4',0,9+k*9+wave(w/2),w,4.4)});
      // 엠블럼의 사자는 어느 쪽 깃발에서도 원래 방향으로 둔다.
      else clipped(field,()=>group(w/2,4+h/2+wave(w/2),s,1,()=>emblem(motifs.staffLion,h-8)));
    });
  }
  // 관중이 머리 위로 손뼉을 친다. 손은 박자에 닿았다가 벌어진다.
  const rise=ease(t,.12,.25)*(1-ease(t,.52,.6));
  if(rise)for(let i=-Math.ceil(half/15);i<=half/15;i++){
    const cx=220+i*15,y=62-11*rise-2.5*clap+1.2*sin(i*2.1),gap=mix(6.5,.9,min(1,clap)),hand=y-13+2*(1-min(1,clap));
    for(const s of [-1,1]){stroke(deep,2.6,cx+s*4.4,y+5,cx+s*(gap+2.4),y-6);stroke(deep,2.6,cx+s*(gap+2.4),y-6,cx+s*gap,hand)}
    disc(deep,cx,y,4.1);round(deep,cx-5.5,y+4,11,20,3);
    if(clap>.55)for(const s of [-1,0,1])stroke('#fff',1,cx+s*3.2,hand-3,cx+s*5,hand-6.5);
  }
  const bounce=1+.09*cheer;
  group(220,28,bounce,bounce,()=>group(-220,-28,1,1,()=>{
    set.forEach((l,i)=>{
      if(i===1)return;
      const k=t>beats[i]-.012?spring(t,beats[i]-.012,.13):0;
      if(k)glyph(set,i,ink,mix(ox,l.x,min(1.06,k)),28,mix(.3,1,k),mix(.3,1,k));
    });
    const gone=ease(t,beats[1]+.02,beats[1]+.07);
    if(gone<1){
      const hit=1+.08*clap,angle=dir*((x-ox)*dir/25+Math.max(0,t-.24)*16);
      group(220+x,28,hit,hit,()=>{
        ctx.globalAlpha*=1-gone;
        disc('#fff',0,0,r+1.6);disc('#0a0d14',0,0,r);
        for(let i=0;i<5;i++){ctx.lineWidth=.7;ctx.strokeStyle='#39445a';ctx.beginPath();ctx.arc(0,0,r*(.5+i*.1),0,tau);ctx.stroke()}
        // 판이 돌아도 빛이 반사된 자리는 그대로 있다.
        for(const a of [-.75,-.75+pi]){ctx.fillStyle='rgba(190,215,255,.3)';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r*.95,a-.2,a+.2);ctx.closePath();ctx.fill()}
        disc('#0b5fc4',0,0,r*.45);
        group(0,0,1,1,()=>{ctx.rotate(angle);emblem(motifs.staffLion,r*.66)});
      });
    }
    if(gone){ctx.save();ctx.globalAlpha*=gone;glyph(set,1,ink);ctx.restore()}
  }));
}
// 스탬퍼드 브리지 정문의 사자 조형물은 납작한 판 일곱 장을 이어 만드는 디자인이었다.
// 흩어진 판이 하나씩 맞물려 사자가 되고, 다시 갈라져 두 정문의 사자와 GOAL로 맞춰진다.
export function gateLions(t,dir,{bg,ink,bright}){
  const face=bright?motifs.staffPlate:motifs.staffLion,shadow=bright?motifs.staffLion:motifs.staffPlate;
  const S=span(),half=halfWidth(),set=letters(),edge=set.total/2,room=S-edge,post=edge+room/2+2,small=min(.92,room/47);
  const lock=.265,leave=.35,built=.52,tones=[.62,.86,.7,1,.78,.92,.66];
  rect(bg,220-half,0,2*half,56);
  // 뒤쪽에는 판이 지나간 결만 옅게 남긴다.
  const trace=grain(bg,ink);
  ctx.save();ctx.globalAlpha*=.055;
  for(let i=-Math.ceil(half/38);i<=half/38;i++){const x=220+i*38;poly(i%2?trace:bg,[x-19,56],[x+3,0],[x+41,0],[x+19,56])}
  ctx.restore();
  // 비스듬히 자른 일곱 조각이다. place는 조각의 자리와 돌아선 정도를, face는 판에 새긴 모양을 정한다.
  const plates=(w,place,face)=>{
    for(let n=0;n<7;n++){
      const i=dir>0?n:6-n,{x,y,turn,size=1,alpha=1}=place(i,n);
      if(alpha<=0)continue;
      group(220+x,28+y,size*max(.04,turn),size,()=>{
        const a=-w/2+i*w/7,b=a+w/7+.35,cut=new Path2D(`M${a-(i?7:60)} 60L${a+(i?7:-60)} -60H${b+(i<6?7:60)}L${b-(i<6?7:-60)} 60Z`);
        ctx.globalAlpha*=alpha;clipped(cut,()=>face(i));
        // 옆으로 선 판은 가장자리의 빛만 보인다.
        if(turn<.35){ctx.globalAlpha*=1-turn/.35;rect('#cfe4ff',a+w/14-10,-26,20,52)}
      });
    }
  };
  const lionFace=tone=>i=>{
    ctx.save();ctx.globalAlpha*=.55;ctx.translate(2,2.4);emblem(shadow,54);ctx.restore();
    ctx.globalAlpha*=mix(tones[i],1,tone);emblem(face,54);
  };
  // 판이 맞물린 뒤 금속 표면을 한 줄기 빛이 훑는다.
  const shine=(from,to,at,draw)=>{
    const k=ramp(t,at,at+.13);if(!k||k>=1)return;
    const x=220+mix(from,to,k),band=new Path2D(`M${x-16} 60L${x-2} -4H${x+15}L${x+1} 60Z`);
    clipped(band,()=>{ctx.shadowColor='#fff';ctx.shadowBlur=12;draw()});
  };
  const clank=pulse(t,lock-.012,lock,lock+.006,lock+.06)+pulse(t,built-.012,built,built+.006,built+.07);
  group(0,1.6*clank*sin(t*270),1,1,()=>{
    if(t<built){
      const go=n=>ease(t,leave+n*.012,leave+.08+n*.012);
      plates(44,(i,n)=>{
        const k=ease(t,.05+n*.02,lock-.12+n*.02),out=go(n),turn=k*(1-out);
        // 크게 벌어진 판이 가운데로 모이며 돌아선다.
        return {x:(i-3)*mix(S/3.1,0,k)+(i%2?-1:1)*10*out,y:(i%2?-1:1)*34*(1-k),turn,size:mix(1.9,1.06,ease(t,.12,lock)),alpha:min(1,k*4)*(1-out)};
      },lionFace(ease(t,lock,lock+.04)));
      if(t<leave)shine(-34,34,lock,()=>plain(220,28,1.06));
    }
    if(t>leave){
      // 가운데 사자의 판이 양쪽 정문으로 나뉘어 날아간다.
      if(small>.45)for(const s of [-1,1])plates(44,(i,n)=>{
        const k=ease(t,leave+.02+n*.013,built-.085+n*.013);
        return {x:s*post*k,y:-34*sin(pi*k)*(i%2?-1:1),turn:k*k,size:mix(1.06,small,k),alpha:min(1,k*5)};
      },i=>group(0,0,s,1,()=>{
        // 양쪽 사자는 서로 거울에 비춘 모양이다.
        const tone=mix(tones[i],1,ease(t,built,built+.05));
        ctx.save();ctx.globalAlpha*=.55;ctx.translate(2*s,2.4);emblem(shadow,54);ctx.restore();
        ctx.globalAlpha*=tone;emblem(face,54);
      }));
      plates(set.total+8,(i,n)=>{
        const k=ease(t,leave+.045+n*.014,built-.085+n*.014);
        return {x:(i-3)*20*(1-k),y:(i%2?-1:1)*46*(1-k),turn:mix(.1,1,k),alpha:min(1,k*4)};
      },i=>{ctx.globalAlpha*=mix(tones[i],1,ease(t,built,built+.05));group(-220,-28,1,1,()=>set.forEach((_,j)=>glyph(set,j,ink)))});
      shine(-dir*S,dir*S,built+.02,()=>{set.forEach((_,j)=>glyph(set,j,ink));if(small>.45)for(const s of [-1,1])plain(220+s*post,28,small,s)});
    }
  });
  function plain(x,y,size,flip=1){group(x,y,flip*size,size,()=>emblem(face,54))}
}
// 간판의 가운데 홈에 지팡이가 걸리고, 앞발이 지팡이를 돌리면 간판이 함께 뒤집힌다.
export function lionStaff(t,dir){
  const set=letters(),gold='#e8b33b',w=max(172,set.total+42),h=46;
  const lift=ease(t,.12,.24),turn=ease(t,.27,.43),leave=ease(t,.43,.51);
  const angle=pi*turn+.16*sin(pi*ramp(t,.43,.56))*(1-ramp(t,.43,.56)),side=cos(angle);
  const drop=ease(t,.05,.14);
  for(const s of [-1,1])for(let i=0;i<3;i++)
    stroke('#5b86bf',1.4,220+s*(w/2+10),13+i*15,220+s*halfWidth(),13+i*15);
  group(220,28,max(.025,abs(side)),drop,()=>{
    round(gold,-w/2,-h/2,w,h,6);
    round(side>0?'#001f5c':'#022b6d',-w/2+2,-h/2+2,w-4,h-4,5);
    if(side>0){
      for(const s of [-1,1])group(s*50,0,s,1,()=>emblem(motifs.staffLion,42));
      disc(gold,0,0,10);disc('#000d2b',0,0,7.6);
    }else group(-220,-28,1,1,()=>word('#fff'));
  });
  // 지팡이는 홈을 축으로 돈다. 다 돌린 뒤 아래로 빠져 글자를 가리지 않는다.
  if(leave<1)group(220,28+58*(1-lift)+64*leave,1,1,()=>{
    rect('#fff',-3,4,6,60);
    group(0,0,1,1,()=>{ctx.rotate(pi*turn);rect(gold,-14,-2,28,4)});
    disc('#fff',0,0,8.4);disc('#034694',0,0,4.6);disc(gold,0,0,2.8);
    for(const y of [9,13])rect(gold,-5,y,10,2.2);
    group(-dir*8*sin(pi*turn),19,dir*(1-.4*sin(pi*turn)),.87,()=>{
      path('#fff','M-15 14Q-17 1 -9 -5Q-3 -9 2 -8Q12 -7 14 0Q15 7 9 14Z');
      for(let i=0;i<4;i++){
        disc('#fff',-9+i*6.2,-4-(i%3?3:0),4.1);
        path(gold,'M'+(-11+i*6.2)+' '+(-7-(i%3?3:0))+'l2.6 -5 2.2 5Z');
        if(i)stroke('#034694',1.2,-12+i*6.2,-4,-12+i*6.2,3);
      }
    });
  });
}
// 코번트리의 첨탑 하나. 세인트 마이클은 탑 네 귀의 작은 뾰족탑과 팔각 층이 있어 셋 중 가장 높다.
function spire(x,top,w,grand){
  const stone='#a65f4b',shade='#7f4436',base=grand?28:32;
  rect(stone,x-w*1.25,base,w*2.5,20);rect(shade,x+w*.25,base,w,20);
  poly(stone,[x,top],[x+w,base],[x-w,base]);poly(shade,[x,top],[x+w,base],[x+w*.2,base]);
  if(!grand)return;
  rect(stone,x-w,base-4,w*2,5);rect(shade,x+w*.25,base-4,w*.75,5);
  for(const s of [-1,1])poly(shade,[x+s*w*1.15,base-5],[x+s*w*1.15+.9,base+1],[x+s*w*1.15-.9,base+1]);
}
// 차창 앞에서 검표기가 승차권의 원을 뚫어 O를 만들고, 양쪽 머플러가 펴지며 나머지 글자가 나온다.
export function awayTrain(t,dir,{accent}){
  const half=halfWidth(),S=span(),set=letters(),ink='#08283f';
  const run=-dir*(t*330-60*ease(t,.3,.7));
  const wrap=(x,n)=>((x%n)+n)%n;
  rect('#d7efff',220-half,0,2*half,56);
  // 먼 첨탑은 거의 멈춰 있고 벽돌집과 나무는 가까울수록 빨리 지나간다. 마지막에도 머플러 바깥에 첨탑이 남는다.
  const aside=max(S-34,128),drift=-dir*20*(t-.55);
  spire(220-aside+drift,15,1.9,false);
  spire(220+aside-12+drift,13.5,2,false);spire(220+aside+7+drift,7,2.7,true);
  rect('#a9c6b4',220-half,40,2*half,16);
  const row=(gap,speed,draw)=>{
    const count=Math.ceil((2*half+2*gap)/gap),width=count*gap;
    for(let i=0;i<count;i++)draw(220-half-gap+wrap(run*speed+i*gap,width),i);
  };
  row(19,.3,(x,i)=>{
    const y=40-i%3;
    rect(i%2?'#b9654c':'#c77a5b',x,y,19,16);poly(i%2?'#86402f':'#95503a',[x-1,y+.5],[x+3,y-5],[x+16,y-5],[x+20,y+.5]);
    rect('#74392c',x+3,y-8.5,3,5);rect('#fff3d2',x+4,y+3,3,3.5);rect('#fff3d2',x+11,y+3,3,3.5);
  });
  row(46,.8,(x,i)=>{
    ctx.fillStyle=i%2?'#4d8f79':'#3d7c62';ctx.beginPath();ctx.ellipse(x,56,27,10+i%3*2,0,0,tau);ctx.fill();
  });
  for(let i=0;i<5;i++){
    const n=2*half+60,x=220-half-30+wrap(run*1.7+i*n/5,n);
    stroke('#33536a',2.4,x,8,x,56);stroke('#33536a',2,x-8,13,x+8,13);
  }
  // 창틀은 멈춰 있어 바깥 풍경이 흐르는 것으로 읽힌다.
  const frame='#69b3e7';
  rect(frame,220-half,0,2*half,5);rect(frame,220-half,51,2*half,5);
  for(const s of [-1,1])for(const x of [118,max(S-7,190)]){rect(frame,220+s*x-6,0,12,56);rect('#3d85b8',220+s*x-6,0,1.5,56);rect('#3d85b8',220+s*x+4.5,0,1.5,56)}
  const O=220+set[1].x,w=set[1].w,unfold=ease(t,.4,.56);
  const left=O-w/2-3,right=O+w/2+3,ends=[220+set[0].x-set[0].w/2-14,220+set[3].x+set[3].w/2+14];
  for(const s of [-1,1]){
    const from=s<0?left:right,length=(s<0?left-ends[0]:ends[1]-right)*unfold;
    if(!length)continue;
    const x=s<0?from-length:from;
    const strip=box(x,0,length,56);
    rect('#fff',x,6,length,44);rect(accent,x,6,length,5);rect(accent,x,45,length,5);
    clipped(strip,()=>{for(const i of s<0?[0]:[2,3]){
      const at=220+set[i].x-from;
      glyph(set,i,ink,from+at*unfold-220,28,max(.05,unfold),1);
    }});
    // 접힌 주름은 펴질수록 옅어진다.
    if(unfold<1)for(let i=0;i<6;i++){
      ctx.save();ctx.globalAlpha*=.5*(1-unfold);rect(ink,x+i*length/6,6,length/12,44);ctx.restore();
    }
    const tip=s<0?x:x+length;
    for(let i=0;i<9;i++)stroke(i%2?'#fff':accent,2.6,tip,8+i*5,tip+s*8,8+i*5+1.5*sin(t*30+i));
  }
  const slide=ease(t,.12,.27),press=pulse(t,.3,.345,.36,.42),punched=t>.345;
  group(O+dir*(S+40)*(1-slide),28+2*press,1,1,()=>{
    ctx.rotate(dir*.3*(1-slide));
    round('#08283f',-w/2-4,-24,w+8,48,3);round('#fffaf0',-w/2-2.8,-22.8,w+5.6,45.6,2);
    for(const y of [-19.5,17.5])for(let i=0;i<4;i++)rect('#69b3e7',-w/2+2+i*(w-1)/4,y,w/4-3,2);
    if(!punched)disc(ink,0,0,set.height/2);
  });
  if(punched){
    glyph(set,1,ink);
    const p=ramp(t,.345,.5);
    if(p<1)group(O+dir*24*p,28+50*p*p,cos(p*9),1,()=>disc(ink,0,0,8));
  }
  if(press)for(const s of [-1,1])group(O,s<0?mix(-34,13,press):mix(90,43,press),1,s,()=>{
    round('#2c4759',-9,-40,18,34,3);round('#c9d8e2',-6.5,-9,13,9,2);
  });
}
// 독수리 발톱이 접힌 유리 지붕의 꼭짓점을 들어 올린다. 면이 펴지면 반으로 어긋난 글자가 맞는다.
export function glassRoof(t,dir,{bright}){
  const half=halfWidth(),S=span(),set=letters(),P=max(...set.map(l=>l.w))+7;
  const come=ease(t,.06,.2),open=ease(t,.27,.48),leave=ease(t,.54,.66);
  // 중앙의 큰 반원형 트랜셉트에서 양쪽으로 낮아지는 유리 회랑을 펼친다.
  const build=ease(t,.06,.24),vault=34+open*(P*1.65-34);
  const glass=ctx.createLinearGradient(0,0,0,56);
  glass.addColorStop(0,'#d7fbff');glass.addColorStop(.48,'#66b4e8');glass.addColorStop(1,'#2166b0');
  const land=ease(t,.47,.6);
  group(220,56*(1-build),1,1,()=>{
    for(const side of [-1,1])group(0,0,side,1,()=>{
      // 시드넘의 두 급수탑, 작은 아치 지붕과 긴 유리창을 남긴다. 독수리가 앉을 끝은 비운다.
      const tower=Math.max(vault+28,S-65);
      const length=tower-vault;
      const arch=vault+length*.57;
      ctx.beginPath();ctx.arc(arch,32,15,pi,tau);ctx.fillStyle=glass;ctx.fill();
      ctx.strokeStyle='#e4f4ff';ctx.lineWidth=2;ctx.stroke();
      for(let j=-3;j<=3;j++)stroke('#386599',1,arch,32,arch+14*sin(j*pi/8),32-14*cos(j*pi/8));
      rect(glass,vault,31,length,25);
      for(let x=vault;x<tower;x+=6)rect('#163669',x,31,1.2,24);
      for(const y of [31,39,47])rect('#deefff',vault,y,length,1.6);
      group(tower,0,1,1,()=>{
        path('#f0f7ff','M-7 55V18H-10V12L0 4 10 12V18H7V55Z');
        rect('#4580ba',-8,13,16,4);
        for(const x of [-5,-1,3])rect('#4580ba',x,18,2,36);
        for(const y of [25,34,43])rect('#fff',-7,y,14,1.5);
      });
    });
    const roof=new Path2D();roof.ellipse(0,34,vault,32,0,pi,tau);roof.lineTo(vault,56);roof.lineTo(-vault,56);roof.closePath();
    ctx.fillStyle=glass;ctx.fill(roof);
    clipped(roof,()=>{
      for(let x=-vault;x<vault;x+=7)rect('#3169a1',x,0,1.2,56);
      for(let y=7;y<56;y+=6)rect('#3169a1',-vault,y,2*vault,1);
      for(let i=-5;i<=5;i++)stroke('#fff',1.35,0,34,vault*sin(i*pi/10),34-32*cos(i*pi/10));
    });
    ctx.strokeStyle='#fff';ctx.lineWidth=2.5;ctx.stroke(roof);
    rect('#d7193f',-half,52,2*half,4);
  });
  const fold=1-open,pitch=P*mix(.5,.89,open),amp=15*fold,h=35;
  const top=mix(49,17,ease(t,.2,.45))+amp;
  const X=i=>220+(i-2)*pitch,Y=i=>top+(i%2?-amp:amp);
  for(let i=0;i<4;i++){
    const x=X(i),y=Y(i),slope=(Y(i+1)-y)/pitch;
    ctx.save();ctx.transform(pitch/P,slope*pitch/P,0,1,x,y);
    rect(i%2?'#14366f':'#183f82',0,0,P,h);
    ctx.save();ctx.globalAlpha*=.35;poly('#a9d2ff',[P*.12,0],[P*.42,0],[P*.1,h],[0,h],[0,h*.4]);ctx.restore();
    // 유리에 비친 글자는 위아래가 반대로 밀려 있다가 면이 펴지면서 만난다.
    const shift=(i%2?-1:1)*9*(1-ease(t,.4,.53));
    for(const s of [-1,1])clipped(box(0,s<0?0:h/2,P,h/2),()=>glyph(set,i,'#fff',P/2-220+s*shift,h/2,.88,.88));
    const glint=(dir>0?i:3-i)*.027;
    const pass=ramp(t,.54+glint,.615+glint);
    if(pass>0&&pass<1)clipped(box(0,0,P,h),()=>{
      const a=dir>0?mix(-18,P+18,pass):mix(P+18,-18,pass);
      poly('#ffffff55',[a,0],[a+10,0],[a-5,h],[a-15,h]);
    });
    ctx.strokeStyle='#e4f1ff';ctx.lineWidth=2;ctx.strokeRect(0,0,P,h);
    ctx.restore();
  }
  // 두 발이 안쪽 꼭짓점 두 곳을 쥔다.
  if(leave<1)for(const i of [1,3])group(X(i),Y(i)-56*(1-come)-60*leave,i===1?-1:1,1,()=>{
    path('#fff','M-10 -46L12 -46L8 -26L10 -17L5 -8L-5 -8L-8 -18L-6 -28Z');
    path('#c5d6f2','M4 -46L12 -46L8 -26L10 -17L5 -8L1 -8L3 -26Z');
    for(const [x,d] of [[-7,-1],[0,1],[7,1]])group(x,-9,d,1,()=>{
      path('#f7c948','M-4 -3Q1 -6 5 -1Q9 5 5 13Q4 6 -3 5Z');
      path('#1a1a1a','M6 4Q8 9 4 15Q4 10 2 7Z');
    });
  });
  if(land)group(220+dir*(S-30),mix(-40,28,land),-dir,1,()=>{
    emblem(bright?motifs.eagleDark:motifs.eagle,48);
  });
}
// 주먹 쥔 손이다. 소매가 바깥쪽, 엄지가 위로 온다.
function fist(x,y,s,sleeve,skin='#f0b98c'){
  group(x,y,s,1,()=>{
    round(sleeve,9,-9,46,19,3);rect('#fff',9,-9,4,19);
    round(skin,-7,-9,18,19,6);
    for(let i=0;i<3;i++)stroke('#a96b45',1.1,-6,-4+i*5,2,-4+i*5);
    round(skin,-5,-13,13,7,3.5);
  });
}
// 관중이 받아 올린 토피의 양쪽 매듭을 당기면 구겨진 은박이 펴지며 글자가 드러난다.
export function toffee(t,dir,{bg,ink}){
  const S=span(),set=letters(),blue='#00009e';
  // 팬의 소매는 팀색이다. 바탕과 같은 색이라 등번호색을 조금 섞어 띄운다.
  const sleeve=mixColor(bg,ink,.32);
  const toss=ramp(t,.08,.25),pull=ease(t,.33,.49),snap=.05*sin(pi*ramp(t,.49,.56));
  const full=min(set.total/2+14,S-64),w=mix(25,full,pull)*(1+snap),h=mix(16,21.5,pull);
  const x=220-dir*(S*.8)*(1-toss),y=mix(70,28,toss)-46*toss*(1-toss)+3*pulse(t,.25,.27,.28,.32);
  // 받아 올린 손들은 토피를 넘겨주고 아래로 내려간다.
  const crowd=ease(t,.06,.17)*(1-ease(t,.35,.45));
  for(let i=-6;i<=6;i++){
    const near=Math.exp(-(((220+i*30-x)/34)**2));
    group(220+i*30,75-24*crowd-7*near*crowd,1,1,()=>{
      round(i%2?sleeve:ink,-6,5,12,34,3);round(['#f0b98c','#8a5637','#d99a6c'][(i+6)%3],-6,-7,12,14,5);
      for(const f of [-1,0,1])stroke(['#f0b98c','#8a5637','#d99a6c'][(i+6)%3],3.4,f*3.6,-5,f*4.8,-12);
    });
  }
  group(x,y,1,1,()=>{
    ctx.rotate(dir*(1-toss)*-5);
    for(const s of [-1,1])group(s*(w-1),0,s,1,()=>{
      const k=mix(.75,1,pull);
      poly('#dfe7f4',[0,-3.5],[21*k,-15*k],[17*k,-5],[24*k,0],[17*k,5],[21*k,15*k],[0,3.5]);
      for(const a of [-9,0,9])stroke('#91a3c4',1.2,2,a*.12,19*k,a*k);
    });
    for(const s of [-1,1])group(s*w,0,s,1,()=>{
      poly('#afc4e5',[-2,-h],[4,-7],[4,7],[-2,h]);
      rect('#6181b6',2,-6,3,12);
    });
    const edge=[];
    for(let i=0;i<=16;i++)edge.push([-w+2*w*i/16,-h-(1-pull)*2.4*(i%2)]);
    for(let i=16;i>=0;i--)edge.push([-w+2*w*i/16,h+(1-pull)*2.4*(i%2)]);
    poly('#f4f7fc',...edge);
    const foil=box(-w,-h-3,2*w,2*h+6),k=w/full;
    clipped(foil,()=>{
      for(let i=0;i<4;i++)glyph(set,i,blue,set[i].x*k-220,(i%2?1:-1)*4*(1-pull),k,mix(.8,1,pull));
      ctx.save();ctx.globalAlpha*=1-pull;
      for(let i=0;i<9;i++){
        const a=-w+(i+.5)*2*w/9;
        poly(i%2?'#aebdd8':'#cbd6e9',[a-4,-h-2],[a+3,-h-2],[a+5*(noise(i)-.5)*4,h+2],[a-3,h+2]);
      }
      ctx.restore();
      const glint=ramp(t,.49,.62);
      if(glint>0&&glint<1){ctx.save();ctx.globalAlpha*=.45;const a=dir*mix(-w-20,w+20,glint);poly('#fff',[a-3,-h],[a+7,-h],[a-1,h],[a-11,h]);ctx.restore()}
    });
  });
  const grab=ease(t,.24,.33)*(1-ease(t,.52,.64));
  for(const s of [-1,1])fist(220+s*(w+27+90*(1-grab)),28,s,sleeve);
}
// 파빌리온의 중앙 박공과 철제 발코니를 먼저 보여 주고 창 네 칸에 차례로 불을 켠다.
export function cottage(t,dir,{bg,ink,bright}){
  const S=span(),set=letters(),pitch=max(...set.map(l=>l.w))*.85+6;
  const width=min(S-4,2*pitch+85),rise=ease(t,.05,.19);
  const ivory='#fff9e9',iron='#17191d';
  group(220,58*(1-rise),1,1,()=>{
    // 양옆의 낮은 경사지붕과 중앙의 한 박공은 한 건물로 연결된다.
    rect('#dbcdb6',-width,15,2*width,41);
    rect('#605b54',-width-2,9,2*width+4,7);
    for(let x=-width;x<width;x+=9)stroke('#847977',.8,x,10,x-3,15);
    rect('#ad693f',-width,8,2*width,1.8);
    rect(iron,-width-3,15,2*width+6,2.7);
    path(iron,'M-37 18L0 0 37 18Z');
    path(ivory,'M-29 17L0 3 29 17Z');
    for(let j=-3;j<=3;j++)rect(iron,j*7-1,3+abs(j)*3.5,2,14-abs(j)*3.5);
    for(const s of [-1,1])group(0,0,s,1,()=>{
      rect('#a65236',width-24,3,9,6);rect('#473830',width-25,2,11,2);
      for(let x=2*pitch+1;x<width;x+=28){
        rect(iron,x,16,3,32);
        pathAtPost(x);
        for(let j=0;j<2;j++){
          const seat=x+5+11*j;
          if(seat+9>width)continue;
          round('#82372b',seat,32,9,10,2);rect('#ac5341',seat,32,9,2);rect(iron,seat,42,10,3);
        }
      }
    });
    function pathAtPost(x){
      group(x,16,1,1,()=>path(iron,'M0 0H14Q3 3 3 13H0Z'));
    }
    for(let i=0;i<4;i++){
      const order=dir>0?i:3-i,x=(i-1.5)*pitch;
      const on=ease(t,.18+order*.043,.24+order*.043),up=ease(t,.33+order*.03,.46+order*.03);
      rect(iron,x-pitch/2,17,pitch,30);
      ctx.save();ctx.globalAlpha*=on;
      rect(ink,x-pitch/2+1.5,18,pitch-3,28);
      clipped(box(x-pitch/2,18,pitch,28),()=>glyph(set,i,bg,x-220,32+29*(1-up),.8,.8));
      ctx.restore();
      if(up<1)rect(bright?ivory:iron,x-pitch/2,31-14*up,pitch,1.5);
    }
    // 흰색 주철 난간의 원형 장식은 창 아래에서만 반복한다.
    rect(iron,-width,46,2*width,10);
    for(let x=-width+5;x<width;x+=10){
      ctx.beginPath();ctx.arc(x,51,3.8,0,tau);ctx.lineWidth=1.15;ctx.strokeStyle=ivory;ctx.stroke();
      stroke(ivory,1,x,47,x,55);
    }
    for(const y of [46,54])rect(ivory,-width,y,2*width,1.6);
  });
}
// 벌집 칸이다. 좌표는 막대 가운데가 원점이고 꿀은 fill만큼 아래에서 차오른다.
const combR=15.6;
function hexagon(shape,x,y,r,squash=1){
  for(let j=0;j<6;j++){const a=j*pi/3-pi/2;shape[j?'lineTo':'moveTo'](220+x+r*cos(a),28+y+r*sin(a)*squash)}
  shape.closePath();return shape;
}
function honeyCell(bg,ink,x,y,{show=1,fill=0,squash=1,dip=1,wave=0}){
  const R=combR,cell=hexagon(new Path2D(),x,y,(R-1.9)*dip,squash);
  ctx.save();ctx.globalAlpha*=show*.56;ctx.fillStyle=ink;ctx.fill(hexagon(new Path2D(),x,y,(R-.5)*dip,squash));ctx.restore();
  ctx.save();ctx.globalAlpha*=show;ctx.fillStyle=bg;ctx.fill(cell);
  if(fill){
    const top=28+y+R*squash*(1-2*fill);
    clipped(cell,()=>{
      const honey=new Path2D();honey.moveTo(220+x-R,70);
      for(let u=-R;u<=R;u+=R/4)honey.lineTo(220+x+u,top+1.1*sin(u*.35+wave));
      honey.lineTo(220+x+R,70);honey.closePath();
      ctx.fillStyle='#f5a800';ctx.fill(honey);
      clipped(honey,()=>{rect('#ffc933',220+x-R,top-2,2*R,7);ctx.globalAlpha*=.75;ctx.lineCap='round';stroke('#fff3c4',1.9,220+x-R*.55,28+y+2,220+x-R*.55,28+y-R*.25)});
    });
    ctx.lineJoin='round';ctx.lineWidth=1.3;ctx.strokeStyle='#b86f00';ctx.stroke(cell);
  }
  ctx.restore();
}
// 꿀벌은 벌집 위에서 8자로 춤춰 동료에게 먹이가 있는 곳을 알린다. 엠블럼의 벌이 춤추는 동안 꿀이 차고, 신호를 받은 동료가 모여든다.
export function waggleDance(t,dir,{bg,ink}){
  const S=span(),half=halfWidth(),R=combR,dx=R*Math.sqrt(3),dy=R*1.5,set=letters(),wide=set.total/2+13,room=S-wide;
  const landed=.19,stomp=.43,halo=rimFor(bg,'#130b0d','#fff3d0');
  const open=new Path2D();
  // 착지와 발 구르기의 충격은 가운데에서 바깥으로 번진다.
  const wave=(at,d)=>pulse(t,at+d*.0009,at+.014+d*.0009,at+.018+d*.0009,at+.075+d*.0009)*(1-.6*ramp(d,0,half));
  for(let row=-1;row<=1;row++)for(let i=-Math.ceil(half/dx);i<=Math.ceil(half/dx);i++){
    const x=(i+(row?.5:0))*dx,y=row*dy,d=Math.hypot(x,y),n=noise(i*3+row*17+60);
    const flips=abs(x)<wide,at=stomp+.01+d*.0011,k=flips?ease(t,at,at+.085):0,dip=1-.24*wave(landed,d)-.2*wave(stomp,d);
    if(k<.5){
      const squash=max(.02,abs(cos(pi*k))),show=ease(t,.05+d*.0002,.13+d*.0002);
      // 꿀은 춤추는 벌 둘레부터 차오른다. 바깥 칸은 일부만 차서 팀색이 남는다.
      const fill=flips||n>.56?ease(t,landed+.035+d*.0011,landed+.13+d*.0011)*(flips?.94:.45+.5*noise(i*7+row*5+90)):0;
      honeyCell(bg,ink,x,y,{show,fill,squash,dip,wave:t*55+n*9});
    }else{
      const squash=abs(cos(pi*k))*(1+.12*sin(pi*ramp(t,at+.085,at+.13)));
      hexagon(open,x,y,R+.7*k,squash);
    }
  }
  ctx.fillStyle=ink;ctx.fill(open);
  const done=t>stomp+.01+wide*.0011+.12;
  if(done)word(bg);else clipped(open,()=>word(bg));
  // 발을 구르면 차 있던 꿀이 튄다.
  for(let i=0;i<26;i++){
    const p=ramp(t,stomp+noise(i)*.05,stomp+.13+noise(i)*.09);
    if(p<=0||p>=1)continue;
    const side=i%2?1:-1,x=220+side*(12+noise(i+40)*wide*.8)+side*p*(20+45*noise(i+9)),y=36-46*p*(.6+noise(i+21)*.7)+66*p*p,r=(1.6+2.4*noise(i+30))*(1-.5*p);
    disc('#b86f00',x,y,r+.8);disc('#ffc021',x,y,r);disc('#fff3c4',x-r*.3,y-r*.35,r*.28);
  }
  const bee=(x,y,size,angle,beat)=>group(x,y,1+.07*sin(t*210+beat),1,()=>{
    ctx.rotate(angle);
    if(!halo){ctx.shadowColor='#fff';ctx.shadowBlur=3}
    emblem(motifs.bee,size,0,0,halo,1);ctx.shadowBlur=0;emblem(motifs.bee,size);
  });
  // 바깥에서 온 동료는 양옆에 앉아 같은 박자로 꼬리를 흔든다.
  const seats=[[-dir,.64,.5],[-dir,.24,.54],[dir,.24,.57]].filter(s=>room>70||s[1]>.5);
  for(const [n,[side,u,at]] of seats.entries()){
    const k=ease(t,at,at+.11),x=220+side*(mix(n===2?wide-30:S+40,wide+room*u,k)),y=mix(n===2?-30:28,28+(n%2?5:-3),k)-(n===2?0:16*sin(pi*k)),sway=k*sin(t*70+n);
    if(k)bee(x+1.5*sway,y,27,-side*.9*(1-k)+.2*sway,n*2);
  }
  // 주인공은 내려앉고, 8자를 두 번 그린 뒤 뛰어올라 발을 구른다.
  const come=ease(t,.05,landed),dance=ramp(t,landed+.03,stomp-.055),on=ease(dance,0,.1)*(1-ease(dance,.9,1)),phase=dance*2*tau;
  const jump=sin(pi*ramp(t,stomp-.055,stomp)),leave=ease(t,stomp+.03,stomp+.16),bounce=1-.16*pulse(t,landed-.01,landed+.006,landed+.01,landed+.05);
  const reach=min(46,S*.26),rest=dir*(wide+room*(room>70?.68:.5));
  const x=220+dir*mix(-S-40,0,come)+reach*sin(phase)*on+rest*leave;
  const y=28-22*sin(pi*come)*(1-come)+(2.5+6.5*sin(phase*2))*on-7*jump-12*sin(pi*leave);
  const shake=on*.24*sin(t*330)+leave*.2*sin(t*70);
  bee(x,y,mix(50-6*on,36,leave)*bounce*(1+.16*jump),dir*(.55*(1-come)+.55*sin(pi*leave))+.3*cos(phase)*on+shake,0);
}
// "Buck up, B's!"가 신문에서 Bees로 바뀐 이야기를 글자로 보여 준다. 읽을 글자가 많지 않게 한자리에서 B’S, BEES, GOAL로만 바뀐다.
export function beesHeadline(t,dir,{bg,ink}){
  const S=span(),set=letters(),paper='#f6eedb',print='#1c1814',k=.84,wide=set.total*k/2+17,room=S-wide;
  const halo=rimFor(bg,'#130b0d','#fff3d0'),band=teamColorContrastRatio(bg,'#f3dca0')>=1.8?bg:'#8c1018';
  const goal=[bg,ink].find(color=>teamColorContrastRatio(color,paper)>=TEAM_COLOR_MIN_TEXT_CONTRAST)||print;
  const said=.085,typo=.29,turn=ease(t,.495,.58),party=ease(t,.57,.62);
  const fans=max(1,min(3,Math.floor((room-4)/31))),size=min(1.06,(room-4)/fans/30);
  // 신문에서 나온 벌들이 종이 바깥으로 벌집을 지어 나가고 꿀을 채운다. 학생 쪽은 얼굴이 묻히지 않게 바닥에만 꿀을 둔다.
  const half=halfWidth(),dx=combR*Math.sqrt(3);
  if(t>.5)for(let row=-1;row<=1;row++)for(let i=-Math.ceil(half/dx);i<=Math.ceil(half/dx);i++){
    const x=(i+(row?.5:0))*dx,out=abs(x)-wide,n=noise(i*3+row*17+60),at=.515+max(0,out)*.0011+n*.02,build=ramp(t,at,at+.05);
    if(!build||out<-combR)continue;
    const crowd=x*dir<0,fill=(crowd?n>.7&&row>0:n>.3)?ease(t,at+.05,at+.15)*(.5+.45*noise(i*7+row*5+90)):0;
    honeyCell(bg,ink,x,row*combR*1.5,{show:min(1,build*2),fill,dip:mix(.3,1,build)*(1+.14*sin(pi*build)),wave:t*55+n*9});
  }
  const line=(items,i,color,x,grow=1)=>glyph(items,i,color,-220+x,0,grow,grow);
  group(220,0,dir,1,()=>{
    for(let i=0;i<fans;i++){
      const up=ease(t,.02+i*.012,.075+i*.012);
      const shout=max(pulse(t,said-.01,said+.01,.225,.255)*(.8+.2*sin(t*90+i)),party*abs(sin(t*30+i)));
      const hop=party*abs(sin(t*30+i*1.1))*4+2.5*shout*(1-party);
      group(-S+(room-4)*(i+.5)/fans+1,35+36*(1-up)-hop,dir*size,size,()=>beeStudent(i,shout,party*(i%2?0:i===fans-1?-dir:dir),band,dir));
    }
  });
  if(t<said)return;
  // 벌들은 글자를 가리지 않게 신문 뒤에서 양옆으로 나온다.
  for(let n=0;n<5;n++){
    const a=.505+n*.01,u=ease(t,a,a+.13);
    if(t<a)continue;
    const side=(n%3===2?-1:1)*dir,small=room<=80&&n>2;
    if(small&&u>=1)continue;
    const cx=side*(wide+room*.5),reach=room*(side===dir?.38:.3),beat=n*tau/5;
    const pos=time=>{const v=ease(time,a,a+.13),q=time*15+beat;return [mix(side*wide*.7,cx+reach*sin(q),v),mix(28,side===dir?27+14*sin(q*2+n):7+3*sin(q*2),v)-12*sin(pi*v)]};
    const [x,y]=pos(t),[p,q]=pos(t+.004),s=.48*ease(t,a,a+.03)*(small?1-u:1);
    group(220+x,y,s,s,()=>{ctx.rotate(Math.atan2(q-y,p-x)+pi/2);beeLetter(1,.5+.5*sin(t*230+n),ink,halo)});
  }
  // 말풍선이 그대로 신문 지면이 된다. 글자는 자리를 지키고 아포스트로피만 EE로 바뀐다.
  const page=ease(t,typo-.035,typo+.01),thud=pulse(t,typo-.004,typo+.004,typo+.008,typo+.05),pop=spring(t,said,.08);
  const old=letters('B’S'),next=letters('BEES'),w=mix(old.total*k/2+15,wide,page),sheetShape=pill(-w,-25,2*w,50,mix(15,1.5,page));
  const sheet=draw=>{
    ctx.fillStyle=mixColor('#ffffff',paper,page);ctx.fill(sheetShape);
    ctx.save();ctx.globalAlpha*=page;ctx.clip(sheetShape);
    for(const y of [-22.2,-20.4])rect(print,-wide+5,y,2*wide-10,.8);
    // 기사 본문은 글자로 읽히지 않는 줄로만 둔다.
    for(let c=0;c<4;c++)for(let r=0;r<2;r++)rect('#9b9180',-wide+6+c*(2*wide-9)/4,19+r*2.6,(2*wide-9)/4-(r?9:3),1);
    ctx.restore();
    group(0,-1,k,k,draw);
  };
  const from=-dir*(wide+8);
  group(220+from*(1-min(1,pop)),28+2.2*thud,pop,pop,()=>{
    ctx.rotate(-.02*dir*page*(1-turn));
    if(page<1){
      const tail=new Path2D(),x=-dir*w,reach=15*(1-page);
      tail.moveTo(x+dir*3,-3);tail.lineTo(x-dir*reach,10);tail.lineTo(x+dir*6,12);tail.closePath();
      ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle=print;ctx.stroke(tail);ctx.stroke(sheetShape);ctx.fillStyle='#fff';ctx.fill(tail);
    }
    ctx.lineJoin='round';ctx.lineWidth=2;ctx.strokeStyle='rgba(20,12,8,.55)';ctx.stroke(sheetShape);
    const edge=mix(wide,-wide,turn),fold=46*sin(pi*turn);
    if(turn<1)sheet(()=>{
      // 아포스트로피가 튕겨 나간 자리에 활자 EE가 찍힌다.
      const spread=ease(t,typo-.03,typo),press=ease(t,typo-.02,typo),gone=ramp(t,typo-.015,typo+.06);
      line(next,0,print,mix(old[0].x,next[0].x,spread));line(next,3,print,mix(old[2].x,next[3].x,spread));
      if(press)for(const i of [1,2]){ctx.save();ctx.globalAlpha*=press;line(next,i,'#c4161c',next[i].x,mix(2.1,1,press));ctx.restore()}
      if(gone<1)group(old[1].x+30*gone,-60*gone+70*gone*gone,1,1,()=>{ctx.rotate(7*gone);glyph(old,1,print,-220,0)});
    });
    if(turn)clipped(box(edge,-26,2*wide,52),()=>sheet(()=>{for(let i=0;i<4;i++)line(set,i,goal,set[i].x)}));
    if(turn&&turn<1){
      const g=ctx.createLinearGradient(edge-fold,0,edge,0);g.addColorStop(0,'#cfc4aa');g.addColorStop(.45,'#fffaf0');g.addColorStop(1,'#b9ad92');
      ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(edge,-25);ctx.lineTo(max(-wide-14,edge-fold),-29);ctx.lineTo(max(-wide-14,edge-fold),21);ctx.lineTo(edge,25);ctx.closePath();ctx.fill();
    }
  });
}
// 응원가 "Mauled by the Tigers"대로 호랑이가 화면을 정면에서 X자로 할퀸다. 찢긴 자국이 벌어지면 글자가 드러난다.
// 헐 시티의 호랑이는 어느 유니폼에서나 호박색 털을 지킨다.
function tigerHead(){
  emblem(motifs.hullFur,57);emblem(motifs.hullTiger,57);
}
export function maul(t,dir,{bg,reverse}){
  const S=span(),half=halfWidth(),set=letters(),ink=reverse?'#f28900':'#16110d',amber=reverse?'#16110d':bg,wide=set.total/2+16;
  const hits=[.2,.32],open=ease(t,.44,.54),reach=92,gap=33;
  const cuts=new Path2D(),claws=[];
  // 꼭짓점의 도는 방향을 맞춰야 겹친 자국이 서로 지워지지 않는다.
  const tear=points=>{
    const area=points.reduce((sum,[x,y],i)=>{const [u,v]=points[(i+1)%points.length];return sum+x*v-u*y},0);
    (area<0?[...points].reverse():points).forEach((point,i)=>cuts[i?'lineTo':'moveTo'](...point));cuts.closePath();
  };
  hits.forEach((at,n)=>{
    const way=n?-dir:dir; // 두 번째는 반대쪽 위에서 내려와 X자가 된다.
    for(let i=0;i<4;i++){
      const k=ease(t,at+i*.006,at+.06+i*.006);
      if(!k)continue;
      const shift=(i-1.5)*gap,trim=abs(i-1.5)>1?12:0,rough=j=>1+.5*(noise(n*40+i*9+j)-.5);
      const ax=shift*way-way*(reach-trim),ay=-16+trim*.4,bx=shift*way+way*(reach-trim),by=72-trim*.4;
      const len=Math.hypot(bx-ax,by-ay),nx=-(by-ay)/len,ny=(bx-ax)/len,w=mix(4.4,6,open)*(trim?.8:1);
      const at2=(u,side,j)=>{const e=w*sin(pi*min(1,u/k*.94+.03))**.7*rough(j)*side;return [220+mix(ax,bx,u)+nx*e,mix(ay,by,u)+ny*e]};
      const steps=[0,.14,.3,.46,.62,.78,.92,1].map(u=>u*k);
      tear([...steps.map((u,j)=>at2(u,1,j)),...[...steps].reverse().map((u,j)=>at2(u,-1,j+8))]);
      if(k<1)claws.push([220+mix(ax,bx,k),mix(ay,by,k),Math.atan2(by-ay,bx-ax)]);
    }
  });
  if(open){
    // 두 자국이 만난 가운데부터 바탕이 들쭉날쭉하게 뜯긴다.
    const edge=[];
    for(let j=0;j<=6;j++)edge.push([wide*open+(j%2?9:-1)*open+5*noise(j)*open,-6+68*j/6]);
    tear([...edge.map(([x,y])=>[220+x,y]),...[...edge].reverse().map(([x,y],j)=>[220-x-4*noise(j+20)*open,y])]);
  }
  const shock=hits.map(at=>pulse(t,at+.02,at+.045,at+.05,at+.13)),jolt=(shock[0]+1.5*shock[1])*sin(t*260)*1.5;
  group(0,jolt,1,1,()=>{
    if(t>hits[0]){
      ctx.lineJoin='round';ctx.lineWidth=3.4-2*open;ctx.strokeStyle='#fff';ctx.stroke(cuts);
      clipped(cuts,()=>{rect(ink,220-half,-6,2*half,68);if(open)for(let i=0;i<4;i++)glyph(set,i,amber,set[i].x,28,1,1)});
    }
    // 발톱 끝은 화면 앞에서 빠르게 지나가므로 흰 잔상만 남긴다.
    for(const [x,y,a] of claws)group(x,y,1,1,()=>{
      ctx.rotate(a);
      const claw=new Path2D('M-46 0Q-12 -9 14 1Q-8 4 -46 0Z');
      ctx.lineWidth=3;ctx.strokeStyle=ink;ctx.stroke(claw);ctx.fillStyle='#fff';ctx.fill(claw);
    });
    for(let i=0;i<22;i++){
      const n=i<8?0:1,at=hits[n]+.03,p=ramp(t,at+noise(i)*.03,at+.16+noise(i)*.08);
      if(p>0&&p<1)group(220+(noise(i+5)-.5)*(150+190*p),28+(noise(i+9)-.5)*(30+70*p)+16*p*p,1.25-p,1.25-p,()=>{
        ctx.rotate(i+p*8);poly(i%3?ink:'#fff',[-6,-2],[7,-4],[3,5]);
      });
    }
    // 머리는 할퀼 때마다 앞으로 덤벼든다.
    const enter=ease(t,.05,.16),lunge=hits.reduce((sum,at)=>sum+pulse(t,at-.03,at+.03,at+.05,at+.12),0);
    group(220-dir*(S-40+95*(1-enter)-16*lunge),29,-dir*(1+.2*lunge),1+.2*lunge,()=>{
      ctx.rotate(.1*(1-lunge)*enter-.1*lunge);
      tigerHead();
    });
  });
}
// 호랑이의 포효가 글자를 가린 검은 줄을 차례로 쓰러뜨린다.
export function roar(t,dir,{reverse,ink:number,bg}){
  const half=halfWidth(),S=span(),set=letters(),ink=reverse?(teamColorContrastRatio(bg,'#f28900')>=4.5?'#f28900':number):'#16110d';
  const count=Math.ceil((half+set.total/2+20)/15),from=S-86,blow=.27;
  const reach=mix(-from,half+20,ramp(t,blow,.5));
  const open=new Path2D();
  if(t>blow)open.rect(dir>0?220-half-5:220-reach,-2,reach+half+5,60);
  if(t>blow)clipped(open,()=>word(ink,25));
  rect(ink,220-half,51,2*half*ease(t,.45,.55),5);
  for(let i=0;i<count+4;i++){
    const at=-from+i*15;
    if(at>half+14)break;
    const start=blow+(at+from)/(half+20+from)*.23,fall=ramp(t,start,start+.09)**2;
    if(fall>=1)continue;
    group(220+dir*at,53,dir,1,()=>{
      ctx.rotate(fall*pi/2);
      const grow=ease(t,.05+i*.003,.14+i*.003);
      path(ink,'M-5 4L-4 '+(-30*grow)+'L0 '+(-60*grow)+'L5 '+(-30*grow)+'L5 4Z');
    });
  }
  if(t>blow&&t<.52)for(let i=0;i<4;i++){
    const p=ramp(t,blow+i*.03,blow+.15+i*.03);
    if(p>0&&p<1){
      ctx.save();ctx.globalAlpha*=(1-p)*.95;ctx.lineWidth=4-2*p;ctx.strokeStyle='#fff';ctx.beginPath();
      const c=220-dir*(S-64);
      ctx.ellipse(c,32,14+p*120,8+p*26,0,dir>0?-.8:pi-.8,dir>0?.8:pi+.8);ctx.stroke();ctx.restore();
    }
  }
  const enter=ease(t,.06,.2),shake=pulse(t,blow,blow+.02,.42,.5);
  group(220-dir*(S-39+90*(1-enter)),29+sin(t*170)*1.1*shake,-dir*(1+.09*shake),1+.09*shake,()=>{
    ctx.rotate(.13*pulse(t,.17,.24,.25,.3)-.1*shake);
    tigerHead();
  });
}
function tyre(x,y,r,turn,lugs,edge,core){
  group(x,y,r/20,r/20,()=>{
    ctx.rotate(turn);
    // 바깥쪽 돌기와 홈을 번갈아 남겨 작은 크기에서도 회전 방향이 보이게 한다.
    for(let i=0;i<lugs;i++)group(0,0,1,1,()=>{
      ctx.rotate(i*tau/lugs);path(edge,'M-4 -16L-2 -20H4L2 -16Z');
    });
    disc(edge,0,0,18);disc(core,0,0,14.8);disc(edge,0,0,10);
    disc('#dc243a',0,0,7);disc('#fff',0,0,3);
  });
}
// 큰 뒷바퀴가 지나간 자리에만 타이어 자국과 글자가 남는다.
export function tractor(t,dir,{track,print}){
  const S=span(),half=halfWidth();
  // 차체는 방패의 흰 면과 청색 면을 맞바꾼다. 빨간 펜더와 허브는 고정한다.
  const reverse=teamColorContrastRatio(print,'#ffffff')<3;
  const body=reverse?'#214781':'#ffffff',blue=reverse?'#ffffff':'#214781';
  const p=ramp(t,.08,.6),x=mix(-S-50,half+80,p*p*(3-2*p)*.45+p*.55);
  const wide=letters().total/2+24;
  // 자국은 뒷바퀴 축을 따라 생긴다.
  const rear=x-18,edge=max(-wide,min(wide,rear));
  const seen=box(dir>0?220-wide:220-edge,0,edge+wide,56);
  if(edge>-wide)clipped(seen,()=>{
    for(let i=-20;i<=20;i++){
      const u=220+i*12;
      for(const sign of [-1,1])group(u,28,dir,sign,()=>{
        path(track,'M-6 17H2L7 23H-1Z');
      });
    }
    rect(track,220-wide,12,2*wide,32);
    word(print,28,.91);
  });
  if(x<half+70)group(220+dir*x,0,dir,1,()=>{
    // 백마가 있는 방패의 파란 면, 흰 실루엣과 빨간 테두리를 차체와 바퀴에 쓴다.
    const bump=u=>2.5*Math.exp(-(((u+S-66)/12)**2));
    const front=bump(x+30),back=bump(x-18);
    group(0,-(front+back)/2,1,1,()=>{
      ctx.rotate((back-front)/48);
      path(body,'M-41 24L-33 15 -29 5H-33L-31 2H0L4 5H0L6 17H33L42 21V36H46V40H-23Z');
      path(blue,'M-28 15L-26 6H-17V14ZM-14 6H-4L1 17H-7L-14 14Z');
      path(body,'M15 18V7L20 4V8L18 9V18Z');
      path('#dc243a','M-31 2H0L4 5H-33ZM3 19H33L39 22H5Z');
      path(blue,'M5 25H39V33H24L19 38H4Z');
      for(let i=0;i<4;i++)rect(body,8+i*4,26,2,6);
      rect(body,33,26,6,4);
      path(body,'M-42 28Q-39 12 -18 11Q1 11 6 29H2Q-17 10 -37 30Z');
      path('#dc243a','M-39 24Q-18 1 3 24Q-18 8 -39 24Z');
    });
    tyre(-18,35-back,19,x/19,12,body,blue);
    tyre(30,43-front,11,x/11,9,body,blue);
  });
  if(p<1)for(let i=0;i<8;i++){
    const q=(t*7+noise(i))%1,k=rear-14-q*26;
    if(rear>-S&&x<half+15)disc(track,220+dir*k,52-q*(6+12*noise(i+4)),2.4*(1-q));
  }
}
function rose(x,y,r){
  for(const [color,size] of [['#0060a9',1.12],['#fff',1]])for(let i=0;i<5;i++){
    const a=i*tau/5-pi/2;disc(color,x+r*.55*cos(a),y+r*.55*sin(a),r*.46*size+(size>1?1:0));
  }
  for(let i=0;i<5;i++){
    const a=i*tau/5-pi/2;
    stroke('#0060a9',1,x+r*.35*cos(a+.63),y+r*.35*sin(a+.63),x+r*.72*cos(a+.63),y+r*.72*sin(a+.63));
  }
  disc('#0060a9',x,y,r*.34);disc('#ffde00',x,y,r*.27);
}
// 흰 장미를 축으로 공작 꼬리가 펼쳐지고 접혀 있던 띠가 글자를 세운다.
export function peacock(t,dir,{scarf,print}){
  const half=halfWidth(),set=letters(),blue='#0060a9',yellow='#ffde00';
  const fan=ease(t,.2,.42)*(1+.05*sin(pi*ramp(t,.42,.55))),n=17,stretch=min(3.4,half/68);
  for(const layer of [0,1])for(let i=0;i<n;i++){
    if(i%2!==layer)continue;
    const u=(i-(n-1)/2)/((n-1)/2),a=u*1.36*fan,L=(layer?62:55)*ease(t,.12,.3);
    // 깃은 넓은 자리에 맞춰 가로로 더 벌어지지만 끝의 눈무늬는 둥글게 남긴다.
    const x=220+sin(a)*L*stretch,y=62-cos(a)*L;
    if(!L)continue;
    stroke(layer?blue:'#e6bd00',2.4,220,62,x,y);
    group(x,y,1,1,()=>{
      ctx.rotate(Math.atan2(x-220,62-y));
      ctx.fillStyle=layer?blue:yellow;ctx.beginPath();ctx.ellipse(0,0,8.5,13,0,0,tau);ctx.fill();
      ctx.fillStyle=layer?yellow:blue;ctx.beginPath();ctx.ellipse(0,-2,4.8,6.8,0,0,tau);ctx.fill();
      disc('#fff',0,-3,2.4);
    });
  }
  const up=ease(t,.38,.48),open=ease(t,.43,.57),w=(set.total/2+17)*open;
  const bloom=ease(t,.06,.17),spin=dir*(1-bloom)*1.6;
  group(220,mix(31,51,up),bloom,bloom,()=>{ctx.rotate(spin);rose(0,0,mix(21,13,up))});
  if(w>1){
    const y=21+22*(1-up),h=36;
    for(const s of [-1,1])poly('#004a84',[220+s*(w-2),y-h/2+5],[220+s*(w+13*open),y-h/2+5],[220+s*(w+7*open),y+5],[220+s*(w+13*open),y+h/2+5],[220+s*(w-2),y+h/2+5]);
    const trim=teamColorContrastRatio(scarf,blue)<3?'#ffffff':blue;
    rect(blue,220-w,y-h/2,2*w,h);
    rect(trim,220-w,y-h/2+1,2*w,h-2);
    rect(scarf,220-w,y-h/2+2,2*w,h-4);
    clipped(box(220-w,0,2*w,56),()=>word(print,y,.9));
    if(open<1)for(const s of [-1,1]){rect('#ffde00',220+s*w-3,y-h/2-1,6,h+2);rect(blue,220+s*w-.6,y-h/2-1,1.2,h+2)}
  }
}
// 리치가 설계한 구디슨 파크의 2층 난간이다. 접힌 철골이 아코디언처럼 펴져 발코니가 되고, 가운데 네 칸의 X가 문처럼 열리며 글자가 나온다.
export function leitch(t,dir,{bg,ink}){
  const S=span(),half=halfWidth(),set=letters(),fit=min(1,(S-8)/104),pitch=50*fit;
  const top=15,bottom=54,mid=(top+bottom)/2,high=(bottom-top)/2-3,shade=mixColor(bg,ink,.3);
  const k=ramp(t,.05,.33),spread=1-(1-k)**3,jolt=sin(pi*ramp(t,.3,.37))*1.3;
  // 맨 끝 기둥은 막대 밖에 둔다. 득점 팀 엠블럼 쪽에 묶인 채 모든 칸이 같은 비율로 벌어진다.
  const count=Math.ceil((half+12)/pitch),base=-count*pitch,at=j=>base+(j*pitch)*(.05+.95*spread);
  const skin=['#f0b78e','#8d5a3c','#dd9c6d','#f4c7a1','#6f4630'];
  group(220,jolt,dir,1,()=>{
    // 위층 관중은 난간이 완성되면 차례로 일어나고, 글자가 나오면 팔을 들고 뛴다.
    const end=at(count*2);
    for(let i=0;i*17<half*2+20;i++){
      const x=-half+4+i*17+noise(i+3)*6,up=ease(t,.27+i*.004+noise(i)*.04,.35+i*.004+noise(i)*.04);
      if(!up||x>end)continue;
      const joy=ease(t,.48,.56),hop=joy*abs(sin(t*34+noise(i+9)*pi))*2.6,y=11.5+(1-up)*12-hop,tone=skin[Math.floor(noise(i+5)*5)%5];
      ctx.lineCap='round';
      // 셋 중 하나는 머플러를 펼쳐 들고, 하나는 주먹을 든다.
      if(i%3===0&&joy)stroke(ink,3.4*joy,x-6,y+5-joy*9.5,x+6,y+5-joy*9.5);
      if(i%3!==1)for(const s of [-1,1]){
        stroke(ink,2.9,x+s*4,y+7,x+s*(5.4+joy),y+5-joy*4);stroke(tone,2.5,x+s*(5.4+joy),y+5-joy*4,x+s*(5.2+joy),y+5-joy*9);
      }
      rect(ink,x-4.6,y+4,9.2,9);disc(tone,x,y,4.1);
      ctx.fillStyle=noise(i+7)>.5?'#2a1d18':'#6b4a2c';ctx.beginPath();ctx.arc(x,y,4.2,pi*1.02,tau-.06);ctx.quadraticCurveTo(x+1,y-2.6,x-4.2,y-.3);ctx.fill();
    }
    rect(ink,base,top,end-base,bottom-top);
    ctx.lineCap='butt';
    const beam=(x1,y1,x2,y2,w)=>{stroke(bg,w,x1,y1,x2,y2);stroke(shade,.7,x1,y1,x2,y2)};
    for(let j=0;j<count*2;j++){
      const a=at(j),b=at(j+1),x=(a+b)/2,wide=(b-a)/2;
      if(a>half+8)continue;
      const slot=j-count+2,opening=slot>=0&&slot<4?ease(t,.42+slot*.025,.54+slot*.025):0;
      if(opening){
        const i=dir>0?slot:3-slot,pop=ease(t,.45+slot*.025,.55+slot*.025)*(1+.1*sin(pi*ramp(t,.48+slot*.025,.6+slot*.025)));
        const size=min((high*2-4)/set.height,(pitch-13)/set[i].w);
        group(x,mid,dir,1,()=>glyph(set,i,bg,-220,0,size*pop,size*pop));
      }
      // 두 대각선이 가운데 핀에서 떨어져 양쪽 기둥으로 서서 붙는다.
      for(const s of [-1,1]){
        const cx=x+s*wide*opening,dx=wide*(1-opening);
        beam(cx-s*dx,mid-high,cx+s*dx,mid+high,min(4.4,wide*.5));
      }
      const fix=spring(t,.3+j*.007,.1);
      const pin=fix*max(0,1-opening*5);
      if(pin>0)group(x,mid,pin,pin,()=>{
        poly(bg,[0,-7],[7.5,0],[0,7],[-7.5,0]);for(const [u,v] of [[-3.4,0],[3.4,0],[0,-3.2],[0,3.2]])disc(ink,u,v,.85);
      });
    }
    for(let j=0;j<=count*2;j++){
      const x=at(j),fix=spring(t,.29+j*.007,.1);
      if(x>half+10)continue;
      rect(bg,x-2.3,top,4.6,bottom-top);
      if(fix>0)for(const y of [top+5.5,bottom-5.5])disc(ink,x,y,1.15*fix);
    }
    // 위아래 가로보가 마지막에 이어져 칸을 하나의 난간으로 묶는다.
    rect(bg,base,top-1,end-base+2,4.6);rect(bg,base,bottom-3.6,end-base+2,6);rect(shade,base,top+.4,end-base+2,.7);
  });
}
// 1980년대 배지의 왕관 쓴 공작이다. 발밑이 원점이고 오른쪽을 본다.
function peacockBird(step,bob,edge){
  const blue='#0060a9',body='M19.5 -37C18.5 -30 22 -23 18 -14.5C14.5 -7 7 -4.5 -1 -4.5C-12 -4.5 -19 -10 -23 -18C-15 -16.5 -8 -22 0 -23C7.5 -24 9 -30 10.5 -37A4.6 4.6 0 0 1 19.5 -37Z';
  const beak='M18 -40L26 -36.3L18 -34Z';
  const draw=(color,wide)=>{
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const s of [-1,1]){
      const x=-1+s*3.5,foot=x+s*step*7;
      stroke(color,1.9+wide,x,-6,foot,-.8);stroke(color,1.6+wide,foot,-.8,foot+4,-.8);
    }
    group(0,bob,1,1,()=>{
      for(const a of [-.55,0,.55]){
        const x=15+9*sin(a),y=-40-7.5*cos(a);
        stroke(color,1.7+wide,15,-40,x,y);disc(color,x,y,2+wide/2);
      }
      if(wide){ctx.lineWidth=wide;ctx.strokeStyle=color;for(const d of [body,beak])ctx.stroke(new Path2D(d))}
      path(color,body);disc(color,15,-37,5.4+wide/2);path(color,beak);
    });
  };
  if(edge)draw(edge,2.8);
  draw(blue,0);
  group(0,bob,1,1,()=>{
    path('#fff','M10.7 -38Q16 -42 19 -37Q16 -34 10.7 -38Z');
    disc('#002649',16,-37.6,1.15);
    ctx.lineWidth=2.3;ctx.strokeStyle='#ffde00';
    ctx.beginPath();ctx.arc(-3,-16,8,.15,2.5);ctx.stroke();
  });
}
// 공작이 막대를 가로질러 걸으면 지나간 자리마다 깃이 부채처럼 일어서 빈틈없이 덮는다. 깃을 떨고 나면 큰 눈무늬 네 개가 열리며 글자가 된다.
export function peacockTrain(t,dir,{bg,ink}){
  const S=span(),half=halfWidth(),set=letters(),blue='#0060a9',yellow='#ffde00';
  const walk=ramp(t,.05,.37),stop=S-31,bird=mix(-S-34,stop,walk*(1.35-.35*walk*walk));
  const fan=ramp(t,.33,.42),shake=ease(t,.38,.42)*(1-ease(t,.48,.55));
  group(220,0,dir,1,()=>{
    // 꼬리가 시작되는 곳에서 먼 깃부터 그려 가까운 깃이 비늘처럼 덮는다.
    const root=[stop-12,46],feathers=[];
    for(let row=0;row<4;row++)for(let x=-half-20-(row%2)*13;x<=half+30;x+=26)feathers.push([x,4+row*16.5]);
    feathers.sort((a,b)=>Math.hypot(b[0]-root[0],b[1]-root[1])-Math.hypot(a[0]-root[0],a[1]-root[1]));
    for(const [x,y] of feathers){
      // 걸음을 멈추면 남은 깃이 등 뒤에서 앞으로 돌아 나오며 부채를 마저 편다.
      const k=clampOut(max(ramp(bird-x,8,95),ramp(fan*70-(x-stop+10),0,26)*(fan>0&&x>stop-60?1:0)));
      if(k<=0)continue;
      const angle=Math.atan2(y-root[1]-14,x-root[0]);
      group(x-cos(angle)*26*(1-k),y+(60-y)*(1-k)*.7,k,k,()=>{
        ctx.rotate(angle+(1-k)*.9+shake*.07*sin(t*190+x*.3));
        ctx.beginPath();ctx.moveTo(-30,0);ctx.bezierCurveTo(-12,-17,13,-18,16,0);ctx.bezierCurveTo(13,18,-12,17,-30,0);
        ctx.fillStyle=yellow;ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle=blue;ctx.stroke();
        ctx.fillStyle=blue;ctx.beginPath();ctx.ellipse(4,0,7.6,6.6,0,0,tau);ctx.fill();
        disc('#9fd4f5',5.6,0,3.5);disc('#00345f',6.8,0,1.8);
      });
    }
    const near=bird>-half+40?'#ffffff':rimFor(bg,blue,'#ffffff','#00264a');
    group(bird,54,1.02,1.02,()=>peacockBird(walk<1?sin(walk*42):0,walk<1?-1.2*abs(sin(walk*42)):0,near));
  });
  // 눈무늬 안쪽은 유니폼, 글자는 팀명 색이다. 공작이 선 쪽을 비워 두고 가운데에 모은다.
  const fit=min(1,(S-62)/118),pitch=48*fit;
  for(let i=0;i<4;i++){
    const order=dir>0?i:3-i,k=ease(t,.45+order*.025,.56+order*.025),pop=k*(1+.12*sin(pi*ramp(t,.5+order*.025,.62+order*.025)));
    if(!k)continue;
    group(220+(i-1.5)*pitch,28,pop*fit,pop*fit,()=>{
      for(const [color,rx,ry] of [['#00345f',26.2,27],[yellow,25,25.8],[blue,23.4,24.2],[bg,20.6,21.6]]){
        ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,tau);ctx.fill();
      }
      const size=min(.8,30/set[i].w);
      glyph(set,i,ink,-220,0,size,size);
    });
  }
}
// 두 공작이 흰 장미에 고개를 숙이고 머플러를 양쪽에서 펼친다.
export function peacockScarf(t,dir,{scarf,print}){
  const S=span(),blue='#0060a9',navy='#00396e',gold='#ffde00';
  const size=min(1,S/185),w=min(122*size,S-63*size);
  const walk=ramp(t,.07,.265),pull=ease(t,.36,.56),snap=sin(pi*ramp(t,.51,.62));
  const width=w*(pull+.028*snap),end=width+size*(37+16*(1-pull))+22*(1-walk)**2;
  const bow=pulse(t,.215,.305,.32,.385);
  const rim=teamColorContrastRatio(scarf,blue)<3?'#fff':blue;
  if(width>0){
    const h=21+snap*1.6;
    rect(navy,220-width,28-h,width*2,h*2);
    rect(rim,220-width,30-h,width*2,h*2-4);
    rect(scarf,220-width,31-h,width*2,h*2-6);
    const show=ease(t,.412,.54);
    if(show)clipped(box(220-width,31-h,width*2,h*2-6),()=>word(print,28,(.93+.045*snap)*size*show));
    for(const s of [-1,1]){
      rect(blue,220+s*width-4,28-h,8,h*2);
      rect(gold,220+s*width-2,28-h,4,h*2);
    }
  }
  for(const side of [-1,1])group(220+side*end,28,side,1,()=>{
    // 바깥 깃부터 겹쳐 그린다. 끝은 둥근 호를 따라가고 안쪽 깃은 어깨 위로 솟는다.
    const room=min(100,S-end-10),n=S<184?5:7;
    for(let i=n-1;i>=0;i--){
      const u=i/(n-1),delay=.12+.08*(1-u)+(side===dir?.012:0);
      const k=ease(t,delay,delay+.16);
      if(!k)continue;
      const angle=(.67*u+.33*u*u)*1.57;
      const x=10*size+(room-10*size)*sin(angle)*k;
      const y=14-33*cos(angle)*k+sin(t*24+i)*1.1*(1-pull);
      const a=Math.atan2(y-14,x-6*size),len=Math.hypot(x-6*size,y-14);
      group(6*size,14,1,1,()=>{
        ctx.rotate(a);
        const r=k*min(1,room/49),fat=(10+2*(1-u))*r;
        const shape=new Path2D();
        shape.moveTo(0,0);
        shape.bezierCurveTo(len*.48,-fat*.42,len-4*r,-fat*1.5,len+6*r,-fat*.61);
        shape.bezierCurveTo(len+15*r,fat*.36,len+3*r,fat*1.18,len-9*r,fat*.8);
        shape.quadraticCurveTo(len*.46,fat*.13,0,0);
        ctx.fillStyle=i%2?'#087ab6':blue;ctx.fill(shape);
        ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.stroke(shape);
        stroke('#51b8d4',1.6,3,0,len,0);
        group(len,0,r,r,()=>{
          path(gold,'M-11 0C-6 -2 -6 -6 1 -6C10 -6 10 6 1 6C-6 6 -6 2 -11 0Z');
          disc('#27bdd5',1,0,4.2);disc(navy,-.2,0,2.85);
        });
      });
    }
    const appear=ease(t,.08,.17);
    group(0,0,-size*appear,size*appear,()=>{
      group(-2,22,.94,.94,()=>{
        ctx.rotate(.24*bow+.045*snap);
        peacockBird(sin(walk*tau*2),-abs(sin(walk*tau*2)),'#fff');
      });
    });
  });
  const bloom=ease(t,.15,.26),split=ease(t,.36,.47);
  if(bloom)for(const side of [-1,1]){
    if(!split&&side===dir)continue;
    group(220+side*width,28,bloom*size,bloom*size,()=>{
      ctx.rotate(side*(1-pull)*.85);
      rose(0,0,16-4*split);
    });
  }
}

// 한 마리가 돌아서는 동안 머리와 가슴의 중심을 차례로 옮긴다. 글자는 원정에서도 뒤집지 않는다.
export function peacockDisplay(t,dir,{scarf,print}){
  const S=span(),set=letters(),blue='#0060a9',navy='#003866',gold='#ffde00';
  const walk=ramp(t,.075,.315),turn=ease(t,.285,.38),face=ease(t,.27,.356);
  const x=220-dir*(S+16)*(1-walk)*(1+.64*walk);
  const spread=ease(t,.372,.515),wing=ease(t,.51,.63),lift=ease(t,.405,.494);
  const beat=sin(pi*ramp(t,.53,.655)),fit=min(1,S/169);
  const scale=min(.92,30/set.height)*fit,gap=20*fit;
  const panel=set.total*scale/2+12*fit;
  // 깃의 축은 발 뒤에 두고 노란 눈무늬가 바깥쪽으로 퍼지게 한다.
  const count=S>205?10:7;
  if(spread)for(let i=count;i>=1;i--)for(const side of [-1,1]){
    const u=(i-.5)/count,k=ease(t,.37+.065*u,.49+.065*u);
    if(!k)continue;
    // 글자판이 열릴 때 안쪽 깃을 바깥으로 모아 볏과 글자 위에 작은 조각이 남지 않게 한다.
    const a=(.76*u+.24*u*u)*1.54*spread,outer=min(S-14,262);
    const root=(gap+panel)*wing;
    const dx=side*mix(outer*sin(a)+16*(1-u)*spread,21+(outer-gap-panel-21)*sin(a),wing)*k;
    const dy=-(40-5*wing)*cos(a)*k,len=Math.hypot(dx,dy);
    group(220+side*root,51-5*wing,1,1,()=>{
      ctx.rotate(Math.atan2(dy,dx));
      const r=min(1,S/176)*k*(1-.15*wing);
      const feather=new Path2D();
      feather.moveTo(0,0);
      feather.bezierCurveTo(len*.46,-5*r,len,-18*r,len+10*r,0);
      feather.bezierCurveTo(len,18*r,len*.46,5*r,0,0);
      ctx.fillStyle=i%2?blue:'#008fae';ctx.fill(feather);
      ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.stroke(feather);
      group(len,0,r,r,()=>{
        path(gold,'M-11 0Q4 -12 8 0Q4 12 -11 0Z');
        disc(navy,2,0,3.4);disc('#55d3de',3,-1,1.5);
      });
    });
  }
  group(x,0,dir,1,()=>{
    // 접힌 꼬리는 옆모습에서만 보이고 몸을 돌리면 등 뒤로 들어간다.
    const profile=1-turn,phase=walk*tau*4;
    if(profile)group(-7,38,profile,1,()=>{
      path(navy,'M1 -8Q-28 -3 -58 11Q-32 13 1 3Z');
      stroke('#15a6bc',2,-6,-4,-51,10);
      for(let j=0;j<3;j++)disc(gold,-47+9*j,9-3*j,2);
    });
    for(const side of [-1,1]){
      const step=side*sin(phase)*profile,foot=side*4+6*step,y=53-4*max(0,step);
      stroke(navy,2,side*4,41,foot,y);
      stroke(navy,2,foot-2*turn,y,foot+4,y);
    }
    const bob=-1.7*abs(sin(phase))*profile+1.6*beat;
    group(0,bob,1,1,()=>{
      if(turn)for(const side of [-1,1])group(0,32,side*turn,turn,()=>{
        // 날개 끝이 먼저 올라갔다가 양쪽 글자판의 아래 모서리로 내려온다.
        ctx.rotate(.98-1.42*lift+.99*wing);
        const reach=14+lift*(31-27*wing);
        const shape=new Path2D(`M4 -4 Q16 -11 ${reach} -6 Q${reach-2} 0 ${reach-10} 1 L${reach-5} 3 Q${reach-13} 9 5 5Z`);
        ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke(shape);
        ctx.fillStyle=navy;ctx.fill(shape);
        stroke(gold,1.8,8,-1,reach-5,-4);
      });
      const hx=15*(1-face),hy=15+2*profile;
      ctx.lineCap='round';
      const body=new Path2D();
      body.ellipse(0,35,10+8*profile,11,0,0,tau);
      const neck=new Path2D();
      neck.moveTo(0,36);neck.bezierCurveTo(0,26,hx,30,hx,hy);
      for(const [color,w] of [['#fff',2.8],[blue,0]]){
        ctx.strokeStyle=color;ctx.lineWidth=10+w;ctx.stroke(neck);
        if(w&&!turn){ctx.lineWidth=w;ctx.stroke(body)}
        ctx.fillStyle=color;ctx.fill(body);disc(color,hx,hy,7+w/2);
      }
      for(const s of [-1,0,1]){
        stroke(navy,1.8,hx,hy-6,hx+s*6,hy-11+abs(s));
        disc(blue,hx+s*6,hy-11+abs(s),2.2);
      }
      for(const s of [-1,1]){
        if(s<0&&face<.46)continue;
        disc('#fff',hx+s*3.4,hy-1,2);
        disc(navy,hx+s*3.4+.45*(1-face),hy-1,1.05);
      }
      const beak=hx+6*(1-face);
      poly(gold,[beak-2.6,hy+1],[beak+2.6,hy+1],[beak+6*(1-face),hy+2+4*face]);
      for(const r of [5,8]){
        ctx.lineWidth=1.5;ctx.strokeStyle=gold;ctx.beginPath();ctx.arc(0,33,r,.42,pi-.42);ctx.stroke();
      }
    });
  });
  // 양쪽 날개 아래에서 팀색 천을 열고 공작의 얼굴부터 발까지 중앙에 남긴다.
  if(!wing)return;
  for(const side of [-1,1]){
    const w=panel*wing,end=220+side*(gap+w),left=side<0?end:220+gap;
    const h=20+1.4*beat;
    rect(navy,left,28-h,w,2*h);
    rect(gold,left,30-h,w,2*h-4);
    rect(scarf,left,31-h,w,2*h-6);
    rect(navy,220+side*gap-(side<0?min(w,2):0),28-h,min(w,2),2*h);
    clipped(box(left,31-h,w,2*h-6),()=>{
      for(const i of side<0?[0,1]:[2,3])glyph(set,i,print,set[i].x*scale+side*(gap+6*fit),28,scale,scale);
    });
    const bloom=ease(t,.55,.66)*(1+.08*beat)*fit;
    if(bloom)group(end+side*14*fit,28,bloom,bloom,()=>{
      ctx.rotate(side*(1-wing)*1.2);disc('#fff',0,0,17);rose(0,0,15);
    });
  }
}
function clampOut(k){return k>=1?1:k<=0?0:1-(1-k)**3+.16*sin(pi*k)*k}
// 1973년 배지의 두 조각이다. 아래 조각이 얼굴과 입, 위 조각이 눈가를 이루며 맞물린다. 원본과 같은 비율로 중심이 원점이다.
const smileyLower='M-145 -103C-176 -80 -192 -35 -192 8C-191 50 -165 75 -134 104C-98 150 -60 191 0 191C60 191 98 150 136 101C165 70 190 45 190 6C190 -35 172 -75 139 -104C128 -112 121 -108 114 -95C92 -50 40 42 -13 42C-62 42 -106 -52 -130 -94C-135 -102 -138 -105 -145 -103Z';
const smileyUpper='M-129 -117L-92 -152C-85 -160 -78 -158 -70 -153C-64 -158 -66 -165 -58 -172C-40 -186 -18 -191 0 -191C45 -190 85 -155 112 -131C118 -125 117 -118 112 -110C88 -68 38 23 -13 23C-60 20 -96 -58 -126 -105C-130 -110 -132 -113 -129 -117Z';
function smileyPiece(part){
  ctx.lineWidth=21;ctx.lineJoin='round';ctx.strokeStyle='#1d5fb4';
  const shape=new Path2D(part?smileyUpper:smileyLower);
  ctx.stroke(shape);ctx.fillStyle='#ffe01f';ctx.fill(shape);
  if(part){ctx.lineCap='round';ctx.lineWidth=21;ctx.beginPath();ctx.moveTo(-72,-160);ctx.lineTo(-10,-94);ctx.stroke()}
}
// 두 조각이 굴러와 웃는 얼굴로 맞물리고, 얼굴이 막대 끝까지 구르며 글자를 세운 뒤 돌아와 O가 된다.
export function smiley(t,dir,{bg,ink}){
  const S=span(),set=letters(),blue='#1d5fb4',yellow='#ffe01f',order=dir>0?[0,1,2,3]:[3,2,1,0];
  const r=min(22,set.height/2+1.5),start=-S+34,end=S-r-6,slot=dir*set[1].x,floor=28+set.height/2;
  const join=ease(t,.06,.17),snap=sin(pi*ramp(t,.165,.215)),go=ease(t,.2,.39),back=ease(t,.4,.56);
  const x=back?mix(end,slot,back):mix(start,end,go);
  // 구른 거리만큼 돌아 O 자리에서 똑바로 선다. 끝에서는 반동으로 고개를 한 번 갸웃한다.
  const turn=(x-slot)/r+.28*sin(ramp(t,.56,.74)*tau*1.5)*(1-ramp(t,.56,.74));
  const edge=rimFor(bg,blue,'#ffffff','#082b5c');
  group(220,0,dir,1,()=>{
    // 구른 자국은 70년대 유니폼의 줄처럼 세 가닥으로 남는다.
    const reach=max(mix(start,end,go),-S);
    if(go>0)[blue,yellow,ink].forEach((color,i)=>{rect(color,-S-10,floor+1.6+i*2.3,reach+S+10+(go>=1?S:0),1.8)});
  });
  for(const i of order){
    if(i===1)continue;
    const at=dir*set[i].x,when=passed(at,start,end,.2,.39),k=ease(t,when,when+.06);
    if(!k)continue;
    // 얼굴이 돌아오며 지나가는 글자는 살짝 눌렸다가 튄다.
    const again=slot<at?passed(-at,-end,-slot,.4,.56):2,hop=again<1?sin(pi*ramp(t,again-.01,again+.07)):0;
    const tall=k*(1+.16*sin(pi*ramp(t,when+.03,when+.11)))-.1*hop;
    ctx.save();ctx.beginPath();ctx.rect(0,-10,440,10+floor+.5);ctx.clip();
    glyph(set,i,ink,set[i].x,floor-set.height/2*tall,1,tall);ctx.restore();
  }
  const face=()=>{
    if(edge)disc(edge,0,0,r+1.6);
    disc(blue,0,0,r);group(0,0,r/213,r/213,()=>{smileyPiece(0);smileyPiece(1)});
  };
  const cy=floor-r+.5;
  if(join<1){
    for(const part of [0,1])group(220+dir*(start+(part?1:-1)*(1-join)*(part?S*1.1:70)),cy-(part?1:0)*10*sin(pi*join),r/213,r/213,()=>{
      ctx.rotate((part?1:-1)*dir*(1-join)*(part?7:3));
      if(edge){ctx.lineWidth=46;ctx.lineJoin='round';ctx.strokeStyle=edge;ctx.stroke(new Path2D(part?smileyUpper:smileyLower))}
      smileyPiece(part);
    });
  }else group(220+dir*x,cy+r*.1*snap,1+.1*snap,1-.1*snap,()=>{ctx.rotate(dir*turn-(go?0:dir*((start-slot)/r)));face()});
}
// 굴러가는 얼굴이 a에서 b로 가는 동안 x를 지나는 시각이다.
function passed(x,a,b,from,to){
  let lo=0,hi=1;
  for(let i=0;i<14;i++){const m=(lo+hi)/2;if(mix(a,b,m*m*(3-2*m))<x)lo=m;else hi=m}
  return from+(to-from)*lo;
}
// 샹클리 게이트가 열리면 뒤편 콥 관중석이 아래부터 일어서며 글자를 밀어 올린다.
export function shankly(t,dir,{bg,ink,bright,cup}){
  const S=span(),half=halfWidth(),set=letters(),iron=cup?'#639aca':'#0b3b33',gold='#e9c46a';
  const open=ease(t,.29,.46),up=ease(t,.36,.55),wide=S>=205;
  if(!cup)rect(bg,220-half,0,2*half,56);
  for(let row=0;row<3;row++)for(let i=-Math.ceil(half/13);i<=Math.ceil(half/13);i++){
    const x=220+i*13+(row%2)*6.5,k=ease(t,.31+row*.035+noise(i+row*31)*.04,.41+row*.035+noise(i+row*31)*.04);
    const y=60-(37-row*10)*k-3*k*abs(sin(t*30+i*.8))*(1-ease(t,.55,.7));
    ctx.save();if(bg!=='#c8102e')ctx.globalAlpha*=bright?.14:.38;
    const color=(cup?['#ec5167','#df1230','#912341']:['#5c0615','#6f0a1b','#430410'])[row];
    disc(color,x,y,4.3);round(color,x-5.5,y+4.5,11,40,3);
    if(row===0&&i%2)for(const s of [-1,1])stroke(color,2.6,x+s*4,y+8,x+s*7,y-7);
    ctx.restore();
  }
  for(let i=0;i<4;i++){
    const k=ease(t,.37+(dir>0?i:3-i)*.02,.51+(dir>0?i:3-i)*.02);
    glyph(set,i,ink,set[i].x,wide?mix(80,32,k):mix(80,28,k));
  }
  const width=112,arch=ease(t,.04,.12);
  group(220,56*(1-arch),1,1,()=>{
    // 두 문은 바깥 기둥의 경첩을 축으로 열린다.
    for(const s of [-1,1])group(s*width,0,s*max(.03,cos(open*pi/2*.97)),1,()=>{
      if(open>=1)return;
      ctx.save();ctx.globalAlpha*=1-ease(t,.43,.47);
      rect(iron,-width,17,width,3);rect(iron,-width,50,width,3);rect(iron,-width,33,width,2);
      for(let i=0;i<=12;i++){const x=-i*width/12;rect(iron,x-1.2,17,2.4,40);path(gold,'M'+(x-2.4)+' 18L'+x+' 12L'+(x+2.4)+' 18Z')}
      for(const x of [-width*.27,-width*.73])for(const [r,c] of [[10,gold],[7.6,iron],[5.2,'#8f0b20']])disc(c,x,34,r);
      ctx.restore();
    });
    const lift=wide?0:-34*open;
    for(const s of [-1,1])group(s*(width+4),lift*2,1,1,()=>{rect(iron,-4,4,8,60);disc(gold,0,3,4)});
    // 문구는 문이 닫혀 있을 때 크게 읽히고, 자리가 넓으면 위에 남는다.
    const small=wide?ease(t,.3,.44):0,h=mix(18,11,small),plate=width+4;
    group(0,lift,1,1,()=>{
      rect(iron,-plate,0,2*plate,h);rect(gold,-plate,h-1.3,2*plate,1.3);
      ctx.font='700 '+mix(13,8.6,small)+'px Georgia,serif';ctx.letterSpacing='.04em';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillStyle='#fff';ctx.fillText("YOU'LL NEVER WALK ALONE",0,h/2+.6,2*plate-10);
    });
  });
}
function banana(x,y,size,angle){
  group(x,y,size,size,()=>{
    ctx.rotate(angle);
    path('#0b2545','M-25 -9Q-22 14 3 14Q23 13 29 -6L31 -13L25 -14L22 -7Q15 2 2 2Q-12 1 -18 -12Z');
    path('#ffd91a','M-22.5 -8Q-19 12 3 12Q21 11 27 -7L28.6 -11.4L26.4 -11.8L24 -6Q16 4 2 4Q-13 3 -19 -8.4Z');
    path('#fff3a0','M-18 -3Q-11 8 4 8Q17 7 23 -3Q15 5.5 3 5.6Q-11 5 -18 -3Z');
  });
}
// 관중이 바나나 풍선을 옆으로 넘긴다. 풍선이 지나간 줄부터 흰 카드를 들어 글자를 맞춘다.
export function bananas(t,dir,{custom,accent,secondary}){
  const half=halfWidth(),S=span(),navy='#00285e',set=letters(),step=11.5;
  const p=ramp(t,.1,.56),bx=mix(-S-30,S-34,p),wide=set.total/2+15;
  const cols=Math.ceil(half/step);
  for(let row=0;row<2;row++)for(let i=-cols;i<=cols;i++){
    const x=i*step*1.25+(row?7:0),near=Math.exp(-(((x*dir-bx)/20)**2));
    const y=64-(row?24:36)*ease(t,.05,.14)-near*5+1.2*sin(t*22+i*2);
    const color=custom?(row?secondary:accent):(row?navy:'#3c74a8');
    disc(color,220+x,y,4.6);round(color,220+x-6,y+5,12,34,3);
    if(near>.25)for(const s of [-1,1])stroke(color,3,220+x+s*4,y+9,220+x+s*6,y-10*near);
  }
  // 카드 뒤에 획을 나눠 그려 두고, 카드가 서는 만큼만 보이게 한다.
  const n=Math.round(2*wide/step),w=2*wide/n;
  for(let i=0;i<n;i++){
    const x=-wide+(i+.5)*w,at=x*dir,start=.1+.46*ramp(at,-S-30,S-34);
    const k=ease(t,start+.005,start+.075);
    if(!k)continue;
    group(220+x,48,1,k,()=>{
      rect('#7faed2',-w/2,-40,w,40);rect('#fff',-w/2+.35,-39.5,w-.7,39.5);
      clipped(box(-w/2,-40,w,40),()=>group(-220-x,-48,1,1,()=>word(navy)));
    });
  }
  // 카드 이음매는 다 모인 뒤 사라져 획이 끊겨 보이지 않는다.
  const joined=ease(t,.56,.62);
  if(joined){ctx.save();ctx.globalAlpha*=joined;rect('#fff',220-wide,8.5,2*wide,39.5);word(navy);ctx.restore()}
  const hop=abs(sin(p*pi*6));
  banana(220+dir*bx,mix(14-hop*8,27,ease(t,.5,.58)),mix(1,1.02,p),dir*(.35*sin(p*19)));
}
// 배지의 세 강을 뜻하는 물결이 돛대를 감고 오르고, 바람이 불면 흰 돛이 펴진다.
export function threeRivers(t,dir,{custom,accent,secondary}){
  const half=halfWidth(),navy='#00285e',set=letters(),climb=ease(t,.12,.34),sail=ease(t,.38,.54);
  const w=set.total/2+20,puff=5*sin(pi*ramp(t,.4,.62));
  const sea=custom?[secondary,accent,'#1f6bb0']:['#ffffff','#5a9ed6','#1f6bb0'];
  for(let k=0;k<3;k++){
    ctx.beginPath();ctx.moveTo(220-half,60);
    for(let x=-half;x<=half+4;x+=4)ctx.lineTo(220+x,47+k*3.4+1.8*sin(x*.07+dir*t*20+k*2));
    ctx.lineTo(220+half,60);ctx.closePath();ctx.fillStyle=sea[k];ctx.fill();
  }
  if(sail){
    const x=220-w*sail;
    poly(navy,[x-2,5],[220+w*sail+2,5],[220+w*sail+2,8],[x-2,8]);
    ctx.fillStyle='#fff';ctx.strokeStyle=navy;ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(220-w*sail,8);ctx.lineTo(220+w*sail,8);
    ctx.quadraticCurveTo(220+w*sail+dir*puff*2+4,28,220+w*sail-4,46);
    ctx.quadraticCurveTo(220,50+puff,220-w*sail+4,46);ctx.quadraticCurveTo(220-w*sail+dir*puff*2-4,28,220-w*sail,8);
    ctx.fill();ctx.stroke();
    for(let i=0;i<4;i++)glyph(set,i,navy,set[i].x*sail,27,max(.04,sail),1);
  }
  const front=1-ease(t,.4,.47);
  rect(navy,217.6,-2,4.8,60);
  if(sail>.02){ctx.save();ctx.globalAlpha*=1-front;rect('#fff',216,8.8,8,37);for(let i=1;i<3;i++)glyph(set,i,navy,set[i].x*sail,27,max(.04,sail),1);ctx.restore()}
  if(front)for(let k=0;k<3;k++){
    ctx.save();ctx.globalAlpha*=front;ctx.lineWidth=5;ctx.strokeStyle=sea[k];ctx.lineCap='round';
    const top=50-44*climb;
    for(let y=50;y>top;y-=1.5){
      const a=y*.24+k*tau/3+t*14*dir,b=(y-1.5)*.24+k*tau/3+t*14*dir;
      if(cos(a)<-.1)continue;
      const R=mix(13,26,ramp(y,6,50))+20*sail;
      stroke(sea[k],5,220+R*sin(a),y,220+R*sin(b),y-1.5);
    }
    ctx.restore();
  }
}
// 세 강 위로 블루문이 뜨고 엠블럼의 범선이 그 앞을 지나간다. 달은 가운데가 가려지며 O가 되고 나머지 글자는 물에 비친 달빛에서 올라온다.
export function blueMoon(t,dir,{accent,secondary,custom,cup}){
  const S=span(),half=halfWidth(),set=letters(),night='#061a3c',light='#dcefff',blue='#8fc7f5';
  const mx=220+set[1].x,rise=ease(t,.05,.24),shrink=ease(t,.43,.54),ring=ease(t,.46,.56),done=ease(t,.55,.59);
  const r=mix(25,set.height/2,shrink),my=mix(86,mix(26,28,shrink),rise);
  if(!cup)rect(night,220-half,0,2*half,56);
  for(let i=0;i<34;i++){
    ctx.save();ctx.globalAlpha*=rise*(.35+.65*sin(t*16+i*2)**2);
    disc('#fff',220+(noise(i)*2-1)*half,3+30*noise(i+50),.5+.6*noise(i+90));ctx.restore();
  }
  const glow=ctx.createRadialGradient(mx,my,r*.6,mx,my,r+58);
  glow.addColorStop(0,'rgba(143,199,245,.6)');glow.addColorStop(1,'rgba(143,199,245,0)');
  ctx.fillStyle=glow;ctx.fillRect(mx-r-60,0,2*r+120,56);
  if(done<1){
    ctx.save();ctx.globalAlpha*=1-done;
    disc(blue,mx,my,r);
    clipped(new Path2D(`M${mx-r} ${my}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`),()=>{
      disc('#b9defb',mx-r*.22,my-r*.2,r*.86);
      for(const [x,y,q] of [[-.4,-.35,.2],[.2,-.5,.13],[.38,.05,.24],[-.2,.3,.17],[-.62,.12,.1],[.12,.62,.12]])disc('#86bde9',mx+x*r,my+y*r,q*r);
    });
    if(ring)disc(night,mx,my,r*.76*ring);
    ctx.restore();
  }
  // 글자를 가로로 얇게 나눠 물결처럼 흔들다가 멈춘다.
  for(const i of [0,2,3]){
    const k=ease(t,.38+.025*abs(i-1),.52+.025*abs(i-1)),calm=1-ease(t,.46,.61);
    if(!k)continue;
    ctx.save();ctx.globalAlpha*=k;
    if(calm<.01)glyph(set,i,light);
    else for(let y=0;y<56;y+=2)clipped(box(0,y,440,2.2),()=>glyph(set,i,light,set[i].x+calm*7*sin(y*.55+t*45),28+20*(1-k)));
    ctx.restore();
  }
  if(done){ctx.save();ctx.globalAlpha*=done;glyph(set,1,light);ctx.restore()}
  // 밤바다의 어두운 물은 그대로 두고 달 아래에 비친 빛만 팀색이다. 물보다 어두운 팀색이면 등번호색으로 비추고, 그래도 어두우면 흰빛을 섞는다.
  const water='#2f6fb0',brightness=color=>teamColorContrastRatio(color,'#000000');
  let shine=custom&&(brightness(accent)>=brightness(water)?accent:secondary);
  for(let i=0;shine&&i<8&&brightness(shine)<brightness(water)*1.7;i++)shine=mixColor(shine,'#ffffff',.15);
  const sea=[water,'#1c4f8c','#0f3466'],top=[43,47,51],low=8*ease(t,.4,.52);
  const wave=k=>{
    const crest=x=>top[k]+low*(1-k*.2)+1.7*sin(x*.06+dir*t*(20+k*5)+k*2);
    ctx.beginPath();ctx.moveTo(220-half,64);
    for(let x=-half;x<=half+4;x+=4)ctx.lineTo(220+x,crest(x));
    ctx.lineTo(220+half,64);ctx.closePath();ctx.fillStyle=sea[k];ctx.fill();
    if(!shine)return;
    const parent=ctx.globalAlpha;
    // 빛은 달 바로 아래에 모이고 양옆으로 갈수록 물색으로 돌아간다.
    const beam=ctx.createRadialGradient(mx,46,4,mx,46,105);
    beam.addColorStop(0,shine+'b0');beam.addColorStop(.45,shine+'48');beam.addColorStop(1,shine+'00');
    ctx.save();ctx.globalAlpha*=rise*[1,.8,.65][k];ctx.fillStyle=beam;ctx.fill();
    // 잔물결에 부서진 빛은 달에서 멀수록 짧고 옅다.
    for(let i=0;i<9;i++){
      const off=(noise(i+k*30)+noise(i+k*30+60)-1)*88,far=1-abs(off)/88,w=(3+8*noise(i+k*30+120))*far;
      const x=mx+off+2*sin(t*9+i*2);
      ctx.globalAlpha=parent*rise*far*(.45+.4*sin(t*13+i*2.4+k));
      ctx.beginPath();ctx.ellipse(x,crest(x)+2+3.5*noise(i+k*30+180),w,.7,0,0,tau);ctx.fillStyle=shine;ctx.fill();
    }
    ctx.restore();
  };
  wave(0);
  // 달 아래의 물길에는 반사된 빛이 끊어져 보인다.
  if(!shine)for(let j=0;j<4;j++){ctx.save();ctx.globalAlpha*=rise*(1-shrink)*.75;round(blue,mx-13+j*2+4*sin(t*30+j*2),45+j*2.6,26-j*4,1.3,.6);ctx.restore()}
  // 범선은 글자 바깥에 자리가 있을 때만 화면에 남는다.
  const sail=ramp(t,.08,.56),go=sail*sail*(3-2*sail)*.4+sail*.6,edge=set.total/2,room=S-edge;
  const x=mix(-S-34,room>54?edge+room/2:S+40,go);
  group(220+dir*x,24+low*.6+1.3*sin(t*24),-dir,1,()=>{ctx.rotate(.05*sin(t*20));emblem(motifs.ship,43)});
  wave(1);
  // 관중석의 바나나 풍선이 범선을 따라 떠내려오다가 글자 앞에 남는다. 자리가 좁으면 하나만 띄운다.
  const floats=room>150?2:room>60?1:0;
  for(let i=0;i<floats;i++){
    const k=ease(t,.2+i*.07,.6+i*.04),to=-(edge+room*(floats>1?[.3,.72][i]:.5));
    banana(220+dir*mix(-S-40,to,k),35+low*.7+i*2+2*sin(t*26+i*2),.78-i*.12,dir*(.16*sin(t*22+i*2)+(i?.25:-.12)));
  }
  wave(2);
}
// 삼지창이 말린 리본의 고리를 튕기면 양쪽 말림이 풀리며 금박 글자가 펼쳐진다.
export function trident(t,dir){
  const set=letters(),gold='#ffe500',deep='#8c0009',half=halfWidth();
  const strike=ease(t,.1,.23),flick=ease(t,.29,.35),open=ease(t,.33,.53),leave=ease(t,.34,.48);
  const w=mix(17,set.total/2+19,open)*(1+.025*sin(pi*ramp(t,.53,.62))),y=28-9*pulse(t,.29,.34,.35,.44),h=38;
  const roll=mix(15,6.5,open);
  for(const s of [-1,1]){
    // 풀린 끝은 제비꼬리로 남긴다.
    const tail=ease(t,.5,.6);
    if(tail)poly('#6d0007',[220+s*(w-4),y-h/2+7],[220+s*(w+27*tail),y-h/2+7],[220+s*(w+18*tail),y+5],[220+s*(w+27*tail),y+h/2+7],[220+s*(w-4),y+h/2+7]);
  }
  rect(gold,220-w,y-h/2,2*w,h);rect(deep,220-w,y-h/2+2,2*w,h-4);
  clipped(box(220-w,0,2*w,56),()=>word(gold,y));
  const curl=1-ease(t,.5,.57);
  if(curl)for(const s of [-1,1])group(220+s*w,y,s*curl,1,()=>{
    round(gold,-roll,-h/2-2,2*roll,h+4,roll);round('#c4000d',-roll+1.8,-h/2,2*roll-3.6,h,roll-1.6);
    ctx.strokeStyle=gold;ctx.lineWidth=1.7;ctx.beginPath();
    for(let a=0;a<11;a+=.35){const r=a*roll/14,q=a+s*open*13;ctx.lineTo(r*cos(q),r*sin(q)*1.15)}
    ctx.stroke();
  });
  // 고리에 걸린 창끝만 크게 보이고 위로 빠져나간다.
  if(leave<1)group(220+dir*24*leave,mix(92,31,strike)-7*flick-86*leave,1,1,()=>{
    ctx.rotate(dir*(.16*flick+.3*leave));
    const shape='M-2.8 40V7Q-17 6 -17 -9V-15L-21 -13L-15 -27L-9 -13L-12.4 -15V-9Q-12.4 0 -2.8 1V-18L-7 -16L0 -32L7 -16L2.8 -18V1Q12.4 0 12.4 -9V-15L9 -13L15 -27L21 -13L17 -15V-9Q17 6 2.8 7V40Z';
    ctx.lineWidth=4;ctx.strokeStyle='#5c0006';ctx.lineJoin='round';ctx.stroke(new Path2D(shape));path(gold,shape);
  });
  if(t>.3&&t<.42)for(let i=0;i<10;i++){
    const a=i*tau/10,k=ramp(t,.3,.42);
    stroke(gold,2*(1-k)+.1,220+cos(a)*(30+80*k),28+sin(a)*(12+20*k),220+cos(a)*(38+90*k),28+sin(a)*(16+24*k));
  }
  for(const s of [-1,1])for(let i=0;i<3;i++)
    stroke('#a80012',2,220+s*(half-4-i*11),0,220+s*(half-24-i*11),56);
}
// 아래에서 타오르는 불길이다. 혀 모양을 이어 그리고 좌우로 흔든다. rise(x)는 위치마다의 높이다.
function flames(color,from,to,base,t,seed,rise){
  const step=11;
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(from,base+4);ctx.lineTo(from,base);
  for(let x=from,i=0;x<to;x+=step,i++){
    const wobble=.55+.45*sin(t*(38+9*noise(i+seed))+i*2.3+seed),h=rise(x+step/2)*(.45+.55*noise(i*3+seed))*(.6+.6*wobble),lean=5*sin(t*26+i+seed);
    ctx.bezierCurveTo(x+1,base-h*.45,x+step*.35+lean,base-h*.55,x+step*.55+lean,base-h);
    ctx.bezierCurveTo(x+step*.55+lean*.4,base-h*.6,x+step,base-h*.4,x+step,base-h*.12);
  }
  ctx.lineTo(to,base+4);ctx.closePath();ctx.fill();
}
const tridentShape='M-2.4 40V-2Q-17 -3 -17 -14V-19L-21 -17L-15 -31L-9 -17L-12.6 -19V-14Q-12 -7 -2.4 -7V-20L-6.6 -18L0 -36L6.6 -18L2.4 -20V-7Q12 -7 12.6 -14V-19L9 -17L15 -31L21 -17L17 -19V-14Q17 -3 2.4 -2V40Z';
function fork(x,y,angle,size,color='#ffe500',edge='#5c0006'){
  group(x,y,size,size,()=>{
    ctx.rotate(angle);const p=new Path2D(tridentShape);
    ctx.lineWidth=3.4;ctx.lineJoin='round';ctx.strokeStyle=edge;ctx.stroke(p);ctx.fillStyle=color;ctx.fill(p);
  });
}
// 붉은 악마가 던진 삼지창이 가운데서 돌며 불의 고리를 만든다. 고리는 O가 되고 불길이 번져 나머지 글자에 붙는다.
export function inferno(t,dir,{bg,cup}){
  const S=span(),half=halfWidth(),set=letters(),dark='#1c0204',gold='#ffe500';
  const ox=set[1].x,R=set.height/2,hit=.27,stop=.47,plant=.6;
  const lit=ease(t,.03,.14),spread=ease(t,.42,.58),slam=pulse(t,plant-.01,plant+.01,plant+.02,plant+.13);
  const jolt=(pulse(t,hit-.01,hit+.01,hit+.02,hit+.07)+1.3*slam)*sin(t*260)*1.4;
  // 땅에 박히는 자리. 좁으면 글자에 가장 가까운 쪽에 붙인다.
  const post=min(S-20,set.total/2+max(26,(S-set.total/2)*.5));
  const headX=-(S-34);
  if(!cup)rect(dark,220-half,-4,2*half,64);
  const heat=ctx.createLinearGradient(0,0,0,56);
  // 열기 뒤의 하늘만 경기 색이다. 악마·불꽃·삼지창과 금빛 글자는 구단색을 유지한다.
  heat.addColorStop(0,bg+(cup?'00':'16'));heat.addColorStop(.55,bg+(cup?'12':'56'));heat.addColorStop(1,cup?'#da020e9a':'#da020ef2');
  ctx.save();ctx.globalAlpha*=lit;ctx.fillStyle=heat;ctx.fillRect(220-half,-4,2*half,64);ctx.restore();
  group(0,jolt,1,1,()=>{
    const bump=(x,c,w)=>Math.exp(-(((x-220-dir*c)/w)**2));
    const rise=scale=>x=>scale*lit*(20+24*bump(x,headX,34)+30*pulse(t,hit,hit+.05,stop,stop+.12)*bump(x,dir*ox,60)
      +22*pulse(t,stop-.03,stop+.05,stop+.08,stop+.22)+46*slam*bump(x,post,46)-7*ease(t,.6,.72));
    flames('#a80010',220-half,220+half,58,t,3,rise(1.25));
    flames('#f0360a',220-half,220+half,58,t,17,rise(.95));
    // 악마는 불길 뒤에서 솟고, 창을 던지는 순간 앞으로 나온다. 등 뒤의 노란 불빛은 엠블럼의 방패 색이다.
    const up=ease(t,.06,.16),throwing=pulse(t,.17,.2,.21,.3);
    group(220+dir*headX,28,1,1,()=>{
      const blaze=ctx.createRadialGradient(0,0,12,0,0,40+2*sin(t*40));
      blaze.addColorStop(0,'#ffe500');blaze.addColorStop(.55,'#ffc400');blaze.addColorStop(1,'rgba(240,54,10,0)');
      ctx.globalAlpha*=up;ctx.fillStyle=blaze;ctx.fillRect(-44,-34,88,68);
    });
    group(220+dir*(headX+7*throwing),31+62*(1-up)-2*throwing,dir,1,()=>{
      ctx.rotate(-.12*pulse(t,.13,.17,.17,.2)+.16*throwing);
      if(motifs.devil){const w=60*motifs.devil.width/motifs.devil.height;ctx.drawImage(motifs.devil,-w/2,-30,w,60)}
    });
    const spin=ramp(t,hit,stop),turn=spin*tau*2.75;
    const ringOn=ease(t,hit,hit+.06)*(1-ease(t,.56,.62));
    if(ringOn){
      // 삼지창 끝이 지나간 자리에 불이 남아 고리가 된다.
      ctx.save();ctx.globalAlpha*=ringOn;
      const drawn=min(tau,turn),wide=mix(9,set.height*.2,ease(t,.44,.54));
      for(const [c,extra,blur] of [['#f0360a',6,1],['#ff9a1f',2,.6],['#fff0a0',-3,.25]]){
        ctx.beginPath();
        const n=40,count=Math.ceil(n*drawn/tau);
        for(let i=0;i<=count;i++){
          const a=dir*(turn-i*tau/n)-pi/2,q=R*.83+blur*(1-spread)*3.4*sin(i*2.7+t*60);
          ctx.lineTo(220+ox+q*cos(a),28+q*sin(a));
        }
        ctx.lineWidth=max(.8,wide+extra*(1-spread*.8));ctx.lineCap='round';ctx.strokeStyle=c;ctx.stroke();
      }
      ctx.restore();
    }
    // 글자는 고리에서 가까운 순서로 불이 붙어 금빛으로 식는다.
    set.forEach((_,i)=>{
      const at=i===1?.53:stop-.02+.028*abs(i-1),k=ease(t,at,at+.09),cool=ease(t,at+.06,at+.17);
      if(!k)return;
      ctx.save();ctx.globalAlpha*=k;ctx.shadowColor='#ff5a00';ctx.shadowBlur=16-9*cool;
      const top=mix(60,0,k);
      if(i!==1)ctx.beginPath(),ctx.rect(0,top,440,70),ctx.clip();
      glyph(set,i,'#5c0006',set[i].x+1.2,29.6);glyph(set,i,cool<1?'#fff6c8':gold);
      if(cool&&cool<1){ctx.shadowBlur=0;ctx.globalAlpha*=cool;glyph(set,i,gold)}
      ctx.restore();
    });
    // 던진 창, 도는 창, 옆에 박히는 창이 하나로 이어진다.
    if(t>.19){
      if(t<hit){
        const k=ramp(t,.19,hit),x=mix(dir*headX+dir*18,ox,k);
        for(let j=5;j>0;j--){ctx.save();ctx.globalAlpha*=.16*(6-j);disc(j%2?'#ff9a1f':'#f0360a',220+x-dir*(24+j*9),24-6*sin(pi*k)+2*sin(j*4+t*90),8-j);ctx.restore()}
        fork(220+x,24-6*sin(pi*k)+4*k,dir*pi/2,.86);
      }else if(t<stop)fork(220+ox,28,dir*(pi/2+turn),mix(.86,.66,ease(t,hit,hit+.05)));
      else{
        const k=ramp(t,stop,plant),x=mix(ox,dir*post,k*k*(3-2*k)),y=mix(28,33,k)-88*sin(pi*k);
        fork(220+x,k<1?y:33+3*Math.exp(-(t-plant)*16),k<1?dir*mix(pi/2+turn,tau*4,k):dir*.13*Math.exp(-(t-plant)*13)*sin((t-plant)*60),mix(.66,.92,k));
      }
    }
    // 앞쪽 불길은 낮게 깔아 글자를 가리지 않는다.
    const front=x=>rise(.5)(x)*(1-.55*spread*Math.exp(-(((x-220)/(set.total/2+14))**6)));
    flames('#ff9a1f',220-half,220+half,58,t,31,front);
    flames('#ffe27a',220-half,220+half,58,t,47,x=>front(x)*.5);
    for(let i=0;i<26;i++){
      const life=(noise(i)+t*(1.6+noise(i+7)))%1;
      ctx.save();ctx.globalAlpha*=lit*(1-life);
      disc(i%3?'#ff9a1f':gold,220+(noise(i+20)*2-1)*half+6*sin(life*9+i),56-58*life,.7+1.1*noise(i+40));ctx.restore();
    }
  });
}
function magpie(x,y,dir,wing,tilt,scarf){
  group(x,y,dir*.8,.8,()=>{
    ctx.rotate(tilt);
    const shape='M31 -13L22 -15Q19 -23 10 -22Q2 -21 -1 -13Q-13 -11 -20 -2L-52 8L-50 12L-18 6Q-7 11 6 7Q18 1 21 -9Z';
    ctx.lineWidth=2.6;ctx.strokeStyle='#fff';ctx.lineJoin='round';ctx.stroke(new Path2D(shape));
    stroke('#fff',4.4,1,6,3,18);stroke('#fff',4.4,-5,6,-6,18);
    path('#0c0f14',shape);
    path('#fff','M-3 6Q8 6 13 -4Q3 -9 -6 -1Q-10 3 -3 6Z');
    path('#1d6fb5','M-16 0L-48 9L-20 4Z');
    group(0,-7,1,wing,()=>{
      path('#fff','M6 1Q-8 -30 -34 -27L-26 -19L-31 -15L-20 -12L-22 -7L-9 -4Z');
      path('#0c0f14','M6 3Q-4 -20 -25 -24Q-14 -14 -10 -2Z');
    });
    disc('#fff',14,-16,1.9);disc('#0c0f14',14.4,-16,.9);
    // 응원단의 흑백 목도리다. 한쪽 끝이 등 뒤로 날린다.
    if(scarf!=null){
      const band=(x,y,xx,yy)=>{
        stroke('#0c0f14',10,x,y,xx,yy);stroke('#fff',7.6,x,y,xx,yy);
        for(let i=1;i<4;i++){const k=(i-.5)/3,l=.055;stroke('#0c0f14',7.6,mix(x,xx,k-l),mix(y,yy,k-l),mix(x,xx,k+l),mix(y,yy,k+l))}
      };
      band(-1,-8,-19,-15+5*scarf);band(-4,-9,21,-6);
    }
    for(const [a,b] of [[1,3],[-5,-6]]){stroke('#0c0f14',2,a,6,b,17);stroke('#0c0f14',2,b-3,18,b+5,18)}
  });
}
// 까치가 흰 줄을 누르고 날아오르면 네 줄이 차례로 튀어 오르며 글자를 올린다.
export function magpies(t,dir,{custom,accent}){
  const S=span(),half=halfWidth(),set=letters(),P=max(...set.map(l=>l.w))+13,land=.25,off=.35;
  const press=ease(t,land-.01,land+.05);
  const n=Math.ceil(half/P)+1,fly=ramp(t,.08,land),away=ramp(t,off,.55);
  let perch=0;
  for(let i=-n;i<n;i++){
    const x=(i+.5)*P,letter=i+2,order=dir>0?letter:3-letter;
    const inside=letter>=0&&letter<4,start=off+max(-1,min(5,order))*.03;
    const weight=order===1?1:.45*Math.exp(-abs(order-1)*.7);
    const s=spring(t,start,.13),y=(inside?1:.55)*37*weight*press*(1-s);
    const top=y;
    rect('#fff',220+x-P/2+4.5,top,P-9,60);
    // 눌린 줄의 옆면을 조금 드러내 천이 휘는 것으로 읽힌다.
    if(y>1)rect(custom?accent:'#9aa4ad',220+x-P/2+4.5,top,P-9,2.4);
    if(order===1)perch=220+x;
    if(inside&&t>start)clipped(box(220+x-P/2+4.5,max(0,top),P-9,60),()=>glyph(set,letter,'#0c0c0c',x,28+44*(1-s)));

  }
  // 모든 줄을 그린 뒤 까치를 얹어 날개나 꼬리가 다음 줄에 가려지지 않게 한다.
  if(t<=off)magpiePose(t,dir,perch,37*press,land,fly);
  else magpie(mix(perch,220+dir*(S+62),away),23-5*sin(pi*away),dir,-.85*sin(t*43),-.1);
}
// 목도리를 두른 까치 응원단이 타인 브리지에 모여 TOON을 구르고, 다른 까치들이 글자를 물고 와 GOAL로 바꾼다.
export function toonArmy(t,dir,{custom,accent,cup}){
  const S=span(),half=halfWidth(),set=letters(),old=letters('TOON'),deck=51,steel='#3f6f5c';
  const swaps=[.375,.455,.535].map((at,k)=>[dir>0?[0,2,3][k]:[3,2,0][k],at]),beats=[.225,.265,.305],last=swaps[2][1];
  const beat=beats.reduce((sum,at)=>sum+pulse(t,at-.018,at,at,at+.022),0);
  const party=ease(t,last+.03,last+.07),hop=i=>party*abs(sin((t-last)*34+i*.5));
  const shake=1.6*beat+1.2*hop(0);
  if(!cup)rect('#0c0e11',220-half,0,2*half,56);
  // 아치 실루엣 뒤로 강변 건물과 불빛을 낮게 깐다.
  for(let j=-Math.ceil(half/17);j<=half/17;j++){
    const x=220+j*17,y=29+13*noise(j+35);
    rect('#182732',x,y,16,52-y);
    if(j%3===0)rect('#182732',x+2,y-7,4,8);
    for(let i=0;i<3;i++)rect(i===1?(custom?accent:'#bc9661'):'#385260',x+3+i*4,y+3,2,2);
  }
  // 다리는 도시를 가리키는 배경이다. 아치는 화면 폭에 맞추고 글자는 상판 위에 선다.
  const build=ease(t,.03,.13),arch=(x,rise,foot)=>foot-(foot-rise)*(1-(x/(half*.98))**2);
  ctx.save();ctx.globalAlpha*=build;
  for(let x=-Math.floor(half/13)*13;x<=half;x+=13)stroke('#29483c',1.2,220+x,arch(x,7,60),220+x,deck);
  for(let x=-Math.floor(half/13)*13;x<half;x+=13)stroke('#2f5546',1.1,220+x,arch(x,1,54),220+x+13,arch(x+13,7,60));
  for(const [rise,foot] of [[1,54],[7,60]]){
    ctx.lineWidth=2.2;ctx.strokeStyle=steel;ctx.beginPath();
    for(let x=-half;x<=half;x+=4)ctx[x===-half?'moveTo':'lineTo'](220+x,arch(x,rise,foot));
    ctx.stroke();
  }
  rect(steel,220-half,deck+shake,2*half,7);rect('#7fb39d',220-half,deck+shake,2*half,1.2);
  ctx.restore();
  const base=28+min(0,deck-28-set.height/2)+shake;
  const swapAt=i=>(swaps.find(s=>s[0]===i)?.[1]??9)-.06;
  // O는 두 단어에 함께 있으므로 자리만 조금 옮기고 끝까지 남는다.
  const slide=ease(t,swaps[0][1],last);
  for(let i=0;i<4;i++){
    const start=.12+(dir>0?i:3-i)*.022,at=swapAt(i),up=spring(t,start,.13);
    if(t>start&&t<at){
      const x=i===1?mix(old[1].x,set[1].x,slide):old[i].x;
      const jump=5*beat*(i%2?.6:1)+(i===1?5*hop(1):0);
      glyph(old,i,'#fff',x,base+60*(1-up)-jump);
    }
    // 새 글자가 닿기 직전에 옛 글자는 기울며 상판 아래로 빠진다.
    if(t>=at&&t<at+.055){
      const k=(t-at)/.055;
      group(220+old[i].x,base+62*k*k,1,1,()=>{ctx.rotate(dir*.5*k);group(-220,-28,1,1,()=>glyph(old,i,'#fff',0,28))});
    }
  }
  // 응원단의 수는 글자 바깥에 남는 폭으로 정한다.
  const edge=max(set.total,old.total)/2,room=S-edge,count=max(1,min(4,Math.floor(room/53))),big=min(.95,room/70);
  for(const s of [-1,1])for(const back of [1,0])for(let i=back;i<count;i+=2){
    // 홀수 번째는 뒷줄에 조금 작게 세워 대열로 보이게 한다.
    const size=big*(back?.84:1),land=.09+i*.025+(s===dir?.012:0),p=ease(t,land-.08,land+.03),x=s*(edge+(count===1?room/2+4:14+(room-22)*(i+.5)/count));
    const lift=6*beat+6*hop(i+(s>0?2:0)),flap=p<1?-1.1*sin(t*60+i):party>.1||beat>.1?-.25-.85*abs(sin(t*40+i)):.25;
    group(220+x+s*90*(1-p),deck+shake-5*back-18*size*.8-lift-34*(1-p),size,size,()=>magpie(0,0,-s,flap,.2*(1-p)-.1*beat,sin(t*30+i)));
  }
  // 까치마다 글자 하나를 매달고 와서 놓고 떠난다.
  for(const [i,at] of swaps){
    const come=ramp(t,at-.09,at),go=ramp(t,at+.02,at+.1),drop=ease(t,at+.01,at+.055);
    if(!come)continue;
    const x=set[i].x-dir*36*(1-come)**1.5+dir*70*go**1.3,y=mix(-20,15,1-(1-come)**3)-42*go**2;
    if(go<1)group(220+x,y,.67,.67,()=>magpie(0,0,dir,-.8*sin(t*52),-.08-.22*go));
    const k=mix(.52,1,drop),land=1+.16*Math.exp(-max(0,t-at-.05)*34)*cos(max(0,t-at-.05)*90)*(t>at+.05);
    const h=t>at?set[i].x:x;
    glyph(set,i,'#fff',h,mix(y+10+set.height*.26,base,drop)-5*hop(i)+set.height/2*(1-land)*drop,k*(2-land),k*land);
  }
}
function magpiePose(t,dir,perch,top,land,fly){
  if(t<land)magpie(mix(perch-dir*250,perch,fly),mix(25,20,fly),dir,-1.1*sin(t*52),.25*(1-fly));
  else magpie(perch,max(20,top-14.5),dir,.25,.08*sin((t-land)*60)*Math.exp(-(t-land)*30));
}
// 물에 거꾸로 비친 글자가 수평선을 축으로 뒤집혀 강 위에 선다.
export function reflection(t,dir,{bg,ink,cup}){
  // 대회 점수판에서는 흰 바탕을 깔지 않고 대회 배경 위에 흰 글자와 물결을 그린다.
  if(cup)[bg,ink]=[ink,bg];
  const S=span(),half=halfWidth(),set=letters(),red=bg;
  const paper=ease(t,.08,.2),flip=ease(t,.37,.53),grow=ease(t,.14,.3);
  if(!cup)rect(ink,220-half,28-30*paper,2*half,60*paper);
  const horizon=mix(17,46,ease(t,.32,.5)),wave=(1-ease(t,.5,.62))*mix(1,2.6,pulse(t,.28,.38,.4,.5));
  // 양옆의 나무 아래는 낮은 수면을 지키고 가운데 물만 부풀어 글자를 비춘다.
  const surface=x=>mix(47,horizon,Math.exp(-((x/(set.total/2+34))**4)));
  const crest=(x,w)=>surface(x)+w*4.4+(1.5+wave*.8)*sin(x*.085+dir*t*24+w*1.3);
  ctx.save();ctx.globalAlpha*=paper;
  const tree=teamColorContrastRatio(ink,'#c8102e')>=4?motifs.tree:
    teamColorContrastRatio(ink,'#ffffff')>=3?motifs.treeWhite:motifs.treeDark;
  for(const s of [-1,1])group(220+s*(S-27),50,grow,grow,()=>emblem(tree,49,0,-24.5));
  // 나무 밑동은 첫 물결에서 끝난다.
  ctx.beginPath();ctx.moveTo(220-half,60);
  for(let x=-half;x<=half+4;x+=4)ctx.lineTo(220+x,crest(x,0));
  ctx.lineTo(220+half,60);ctx.fillStyle=ink;ctx.fill();ctx.restore();
  // 물속의 글자는 가로로 잘게 나눠 물결만큼 어긋나게 그린다.
  const k=cos(pi*(1-flip)),show=ease(t,.18,.28),h=set.height+3;
  if(k<0)for(let i=0;i<40;i++){
    const y=horizon+i*(h+4)/40;
    ctx.save();ctx.globalAlpha*=show*.92;
    ctx.beginPath();ctx.rect(0,y,440,(h+4)/40+.2);ctx.clip();
    group(1.9*wave*sin(i*.42+t*30*dir),0,1,1,()=>{for(let j=0;j<4;j++)glyph(set,j,red,set[j].x,horizon-(h/2+1)*k,1,k)});
    ctx.restore();
  }else for(let j=0;j<4;j++)glyph(set,j,red,set[j].x,horizon-(h/2+1)*k,1,max(.02,k));
  for(let w=0;w<3;w++){
    ctx.beginPath();
    for(let x=-half;x<=half+4;x+=4)ctx.lineTo(220+x,crest(x,w));
    ctx.lineWidth=w?1.7:2.6;ctx.strokeStyle=red;
    ctx.save();ctx.globalAlpha*=paper*(w?mix(.55,1,flip):1);ctx.stroke();ctx.restore();
  }
}
function lighthouse(x,s){
  group(x,0,s,1,()=>{
    path('#fff','M-9 56L-6.5 18H6.5L9 56Z');
    path('#7a0a12','M-8.4 47L-7.8 38H7.8L8.4 47Z M-7.3 30L-6.9 23H6.9L7.3 30Z');
    rect('#1b0b0d',-9,15.5,18,3);rect('#fff4b8',-5,7,10,8.5);rect('#1b0b0d',-.7,7,1.4,8.5);
    path('#1b0b0d','M-7 7L0 .5L7 7Z');
  });
}
// 등대 불빛 속으로 고양이가 뛰어들고, 꼬리를 따라 빛이 벌어지며 글자 그림자가 남는다.
export function blackCat(t,dir,{custom,accent,cup}){
  const S=span(),half=halfWidth(),black='#130b0d',lamp=S-20;
  for(let x=-Math.ceil(half/34);x<=Math.ceil(half/34);x++)rect(cup?'#ffffff22':'#fff',220+x*34-8.5,0,17,56);
  // 빛이 닿지 않은 곳은 어두워 줄무늬 위에서도 빛의 모양이 보인다.
  const night=ease(t,.05,.13)*(1-ease(t,.5,.62)),open=mix(.13,1,ease(t,.36,.55));
  const beam=new Path2D(),far=-half-4;
  beam.moveTo(220+dir*lamp,11);beam.lineTo(220+dir*far,mix(15,-90,open));beam.lineTo(220+dir*far,mix(43,170,open));beam.closePath();
  const dark=box(220-half,0,2*half,56);dark.addPath(beam);
  ctx.save();ctx.globalAlpha*=(cup?.48:.78)*night;ctx.fillStyle='#3a060d';ctx.fill(dark,'evenodd');
  if(custom){ctx.globalAlpha*=.46;ctx.fillStyle=deepen(accent);ctx.fill(dark,'evenodd')}
  ctx.restore();
  ctx.save();ctx.globalAlpha*=.42*ease(t,.09,.16)*(1-ease(t,.5,.62));ctx.fillStyle=cup?'#ffffff':'#ffe98a';ctx.fill(beam);ctx.restore();
  const shade=ease(t,.38,.54);
  if(shade)clipped(beam,()=>{ctx.save();ctx.globalAlpha*=shade;word(cup?'#fff':black);ctx.restore()});
  lighthouse(220+dir*lamp,dir);
  // 같은 머리와 몸통을 유지하면서 앞발이 닿은 뒤에 뒷다리와 꼬리가 따라온다.
  const peek=ease(t,.12,.2),leap=ramp(t,.235,.45),reach=ease(t,.225,.29);
  const settle=ease(t,.392,.492),stretch=reach*(1-settle),fold=ease(t,.43,.51);
  const dip=pulse(t,.43,.465,.47,.54),turn=ease(t,.47,.56);
  const home=-(S-33),x=mix(lamp-65,home,leap),lift=4*leap*(1-leap);
  const y=32+37*(1-peek)+13*peek*(1-reach)-8*lift+5*dip;
  group(220+dir*x,y,-dir,1,()=>{
    const headX=17*stretch-3*turn,headY=-15+12*stretch+3*dip;
    const rump=-6-12*stretch,hip=14-14*stretch-4*dip;
    const shape=outline=>{
      ctx.lineJoin='round';ctx.strokeStyle='#fff';ctx.lineWidth=2.6;ctx.stroke(outline);
      ctx.fillStyle=black;ctx.fill(outline);
    };
    // 꼬리는 곡선 하나로 이어 착지 뒤에도 꼬리 끝만 천천히 움직인다.
    const tail=new Path2D();
    tail.moveTo(rump,hip+3);
    tail.bezierCurveTo(rump-22,hip+15-17*stretch,rump-23,hip-17+13*stretch,
      rump-15-19*stretch+3*sin(19*t),hip-19+8*sin(pi*leap)+3*sin(17*t));
    ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=7;ctx.stroke(tail);
    ctx.strokeStyle=black;ctx.lineWidth=4.5;ctx.stroke(tail);
    const tip=24-5*dip,front=headX+9+8*stretch,back=rump-6-9*stretch;
    const reachY=tip-13*stretch+7*ease(t,.34,.421)*(1-fold);
    const rearY=tip-13*stretch-6*(settle-fold);
    const body=new Path2D();
    // 뒤쪽 다리도 몸과 같은 윤곽을 두르고, 착지하면 앞쪽 다리 뒤로 접혀 들어간다.
    if(stretch>.02){
      const tuck=(x,y,x1,y1)=>[mix(x1,x,stretch),mix(y1,y,stretch)];
      const low=y=>min(tip-1.8,y),swing=ease(leap,.45,.95);
      const limb=(...points)=>{
        const leg=new Path2D(),[hipAt,knee,foot,toe]=points;
        leg.moveTo(...hipAt);leg.quadraticCurveTo(...knee,...foot);leg.lineTo(...toe);
        ctx.lineCap=ctx.lineJoin='round';
        const w=mix(2.4,4.2,stretch);
        ctx.strokeStyle='#fff';ctx.lineWidth=w+2.6;ctx.stroke(leg);
        ctx.strokeStyle=black;ctx.lineWidth=w;ctx.stroke(leg);
      };
      limb([headX-3,headY+8],tuck(headX-1,reachY+1,headX+5,reachY-9),
        tuck(headX+3,low(reachY+5),front-1,reachY-3),tuck(headX+7,low(reachY+5),front+1,reachY-2));
      limb([rump+2,hip+3],tuck(rump+5+4*swing,rearY+1,rump+1,rearY-6),
        tuck(rump-3+8*swing,low(rearY+5),back+2,rearY-3),tuck(rump-7+13*swing,low(rearY+5.5),back+3,rearY-2));
    }
    body.moveTo(rump-8,hip);
    body.bezierCurveTo(rump-8,hip-12,headX-11,headY+2,headX,headY+2);
    body.quadraticCurveTo(headX+10,headY+1,headX+8,headY+10);
    body.lineTo(front,reachY-4);
    body.quadraticCurveTo(front+6,reachY-3,front+3,reachY);
    body.lineTo(front-4,reachY);
    body.quadraticCurveTo(headX+2,headY+12,rump+4,hip+6);
    body.quadraticCurveTo(rump,hip+13,back+5,rearY);
    body.quadraticCurveTo(back-5,rearY+1,back,rearY-4);
    body.closePath();shape(body);
    group(headX,headY,1,1,()=>{
      shape(new Path2D('M-10 -2L-9 -13L-3 -8Q0 -9 4 -8L10 -13L10 -3Q14 4 4 9Q0 11 -5 8Q-13 4 -10 -2Z'));
      disc(black,0,8,4.4);
      for(const s of [-1,1]){
        group(s*4.4+1.4*(stretch-turn),0,s,1,()=>{
          path('#ffd838','M-2 1Q-1 -2 3 -2Q3 2 -2 1Z');
          rect(black,.1,-1.8,.85,3);
        });
      }
    });
  });
}
// 수탉의 발이 구르던 공을 세워 O를 완성하고, 배지의 자세 그대로 공 위에 남는다.
export function cockerel(t,dir,{bg,ink,bright}){
  const S=span(),half=halfWidth(),set=letters(),navy=ink,scale=min(.94,26/set.height);
  const O=220+set[1].x,stop=.33,down=ease(t,.44,.56);
  const y=mix(34,40,down),r=set.height/2,p=ramp(t,.08,stop),roll=1-(1-p)**2;
  const squash=.17*pulse(t,stop-.01,stop+.03,stop+.05,stop+.12)-.05*pulse(t,stop+.1,stop+.13,stop+.14,stop+.2);
  const place=mix(1,scale,down);
  for(const i of [0,2,3]){
    const k=ease(t,.12+i*.02,.24+i*.02),s=i?1:-1;
    group(O,y,place,place,()=>glyph(set,i,navy,set[i].x-set[1].x-220+s*10*(1-ease(t,stop,stop+.07)),40*(1-k)));
  }
  const x=mix(O-dir*(half+60),O,roll),turn=dir*(roll-1)*(half+60)/r;
  group(x,y+r*place,place*(1+squash),place*(1-squash),()=>{
    disc(navy,0,-r,r+.6);disc(bg,0,-r,r-3.6);
    // 옛 가죽 공처럼 굵은 솔기와 끈만 남긴다. 멈춘 뒤에는 안쪽을 비워 O로 읽힌다.
    ctx.save();ctx.globalAlpha*=1-ease(t,.42,.52);ctx.translate(0,-r);ctx.rotate(turn);
    ctx.beginPath();ctx.arc(0,0,r-3,0,tau);ctx.clip();
    ctx.strokeStyle=navy;ctx.lineWidth=1.7;
    for(const s of [-1,1]){ctx.beginPath();ctx.arc(s*r*1.35,0,r,0,tau);ctx.stroke()}
    stroke(navy,1.7,-r*.38,0,r*.38,0);for(const a of [-3,0,3])stroke(navy,1.4,a,-2.6,a,2.6);
    ctx.restore();
  });
  // 처음에는 발만 크게 내려오고, 공이 멈춘 뒤 전신이 보일 만큼 작아진다.
  const step=ease(t,.21,stop),size=mix(150,26,down);
  const foot=y+r*place-2*r*place*(1-squash);
  if(step)emblem(bright?motifs.cockerel:motifs.whiteBird,size,O,foot-size/2-70*(1-step)+1);
  for(let i=0;i<3;i++){
    const k=pulse(t,.1+i*.02,.14+i*.02,stop-.05,stop);
    if(k){ctx.save();ctx.globalAlpha*=k*.6;stroke(navy,2,x-dir*(r+9+i*9),y-8+i*9,x-dir*(r+30+i*13),y-8+i*9);ctx.restore()}
  }
}
// 남쪽 스탠드의 수탉이 내려앉은 지점에서 지붕의 조명이 차례로 켜진다.
export function southStand(t,dir,{bg,ink}){
  const S=span(),half=halfWidth(),set=letters(),navy='#071938',gold='#ffcd58';
  const scale=min(.98,(2*S-69)/set.total,32/set.height),width=set.total*scale;
  const anchor=220-dir*(width/2+16),center=220+dir*17;
  const hit=.25,land=ramp(t,.055,hit),bounce=pulse(t,hit,hit+.04,hit+.045,hit+.11);
  const roof=45+20*(1-ease(t,.025,.17))+2*bounce;
  const front=anchor+dir*(S+width/2+60)*ramp(t,hit,.59);
  rect(navy,220-half,roof,half*2,16);
  // 양쪽 지붕은 글자 바깥에서만 솟는다. 조명이 지날 때 난간에 금빛이 남는다.
  for(const side of [-1,1]){
    const edge=width/2+36,room=S-edge;
    if(room<12)continue;
    const rise=min(30,room*.45)*ease(t,.06,.25);
    group(220+side*edge,roof,side,1,()=>{
      poly(navy,[0,1],[room,-rise],[room,1]);
      for(let i=5;i<room;i+=8){
        const y=-rise*i/room;
        const lit=t>hit&&(front-220-side*(edge+i))*dir>0;
        stroke(lit?gold:'#6381ae',1.8,i,y,i+5,y-5*rise/room);
        stroke('#37557c',1.4,i,y+3,i,0);
      }
    });
  }
  for(let i=-Math.ceil(half/14);i<=half/14;i++){
    const x=220+i*14,d=(front-x)*dir,lit=t>=hit&&d>=0;
    stroke('#57729a',1,x,roof+11,x+7,roof+3);
    stroke('#57729a',1,x+7,roof+3,x+14,roof+11);
    rect(lit?gold:'#547094',x-6,roof,12,2);
    if(lit&&d<52){
      ctx.save();ctx.globalAlpha*=.32*(1-d/52);
      poly(ink,[x-4,roof],[x+4,roof],[x+dir*25+18,0],[x+dir*25-18,0]);ctx.restore();
    }
  }
  // 글자별로 지붕 위를 통과하는 빛의 위치에 맞춰 튀어 오르는 시점을 정한다.
  clipped(box(220-half,0,half*2,roof),()=>{
    for(let i=0;i<4;i++){
      const x=center+set[i].x*scale,start=hit+.34*(x-anchor)*dir/(S+width/2+60);
      const k=ease(t,start-.03,start+.055),hop=pulse(t,start,start+.06,start+.06,start+.13);
      if(k)glyph(set,i,ink,x-220,24+43*(1-k)-6*hop,scale,scale);
    }
  });
  if(!land)return;
  const y=roof-6-55*(1-land*land);
  group(anchor,y,1+.1*bounce,1-.1*bounce,()=>{
    // 남색 외곽은 노란색 유니폼에서도 금빛 윤곽을 분리한다.
    ctx.save();ctx.shadowColor=navy;ctx.shadowBlur=2;
    for(const [x,dy] of [[-1,0],[1,0],[0,1],[0,-1]])emblem(motifs.cockerel,32,x,-21+dy);
    ctx.restore();emblem(motifs.giltBird,32,0,-21);
    disc(navy,0,0,6.6);disc(gold,0,0,5.4);disc('#fff3bd',-1.7,-1.8,1.6);
    const flash=8*pulse(t,.53,.585,.59,.68);
    if(flash)group(8,-27,flash,flash,()=>path('#fff5bd','M0 -1L.2 -.2L1 0L.2 .2L0 1L-.2 .2L-1 0L-.2 -.2Z'));
  });
}
