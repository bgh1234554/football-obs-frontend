// 잉글랜드 구단의 골 장면이다. 좌표와 진행률의 기준은 scenes.js와 같다.
import {ctx,pi,tau,ramp,ease,noise,group,rect,disc,path,stroke,word,letters,glyph,dots,motifs,isolate,span,halfWidth,chantSpring as spring} from './scenes.js';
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
function emblem(layer,h,x=0,y=0){
  if(!layer)return;
  const w=h*layer.width/layer.height;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(layer,x-w/2,y-h/2,w,h);
}
function star(color,x,y,r,angle=0){
  poly(color,...Array.from({length:10},(_,i)=>{
    const a=angle+i*pi/5-pi/2,s=i%2?r*.42:r;
    return [x+s*cos(a),y+s*sin(a)];
  }));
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
  if(id===55)motifs.bee=cut([50,82,210,150],(r,g,b,x,y)=>
    Math.hypot(x-155,y-155)>99?0:1-ramp(min(r,g,b),120,225));
  if(id===49)for(const [key,color] of [['staffLion','#fff'],['staffPlate','#011a45']])motifs[key]=cut([92,68,136,176],(r,g,b,x,y)=>Math.hypot(x-155,y-155)>100?0:1-ramp(r,30,110),color);
  if(id===52)motifs.eagle=cut([22,0,212,216],(r,g,b,x,y)=>
    y>176&&(x<96||x>158)||y>184&&abs(x-126)>19||r>g+45?0:1-ramp(r,60,200),'#fff');
  if(id===64)motifs.hullTiger=cut([16,58,212,172],(r,g,b,x,y)=>
    y<51+27*((x-122)/110)**2+5||abs(x-122)>102-.0046*max(0,y-150)**2?0:ramp(Math.hypot(r-240,g-138,b),45,120));
  if(id===65)motifs.tree=cut([0,50,146,148],(r,g,b,x,y)=>y>173.5&&(x<59||x>88.6)?0:1,'#c8102e'); // 물결은 장면에서 이어 그리므로 나무만 남긴다.
  if(id===50)motifs.ship=cut([100,92,98,65],(r,g,b)=>ramp(r-b,45,110),'#ffd57a');
  if(id===33)motifs.devil=cut([104,132,90,110],(r,g,b,x,y)=>
    y>223&&(x<138||x>162)?0:1-ramp(g,60,150),'#b8000c');
  if(id===47)motifs.cockerel=cut([30,0,110,172],()=>1,'#0b1c56');
}
// 예전 빌라 파크의 조명탑은 전구를 A와 V 모양으로 달았다. 그 전구들이 날아올라 GOAL로 다시 모인다.
export function floodlights(t,dir){
  const S=span(),half=halfWidth(),blue='#95bfe5',bulb='#fff3c4';
  const rise=ease(t,.04,.15),drop=ease(t,.3,.42),done=ease(t,.45,.5);
  const pair=letters('AV'),from=dots('AV',3.1),to=dots('GOAL',3.1),apart=46;
  rect('#26000f',220-half,0,2*half,56);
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
    disc('#5e0630',x,y,4);round('#5e0630',x-5,y+4,10,16,3);
    if(i%3===0)stroke(i%2?blue:'#c2185b',2.6,x-8,y-4+2*sin(t*40+i),x+8,y-4-2*sin(t*40+i));
  }
  if(drop<1)for(const s of [-1,1])group(220+s*apart,62*(1-rise)+66*drop,1,1,()=>{
    for(const k of [-1,1])stroke(blue,2.4,k*9,48,k*14,70);
    stroke(blue,1.6,-10,50,13,64);stroke(blue,1.6,10,50,-13,64);
    round(blue,-27,3,54,47,4);round('#1a000b',-25.2,4.8,50.4,43.4,3);
    // 꺼진 자리에도 소켓이 보여 전구판으로 읽힌다.
    for(let x=-21;x<=21;x+=6)for(let y=9;y<=45;y+=6)disc('#3f0a22',x,y,1.3);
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
export function villa(t,dir){
  const S=span(),half=halfWidth(),set=letters(),hit=.27,land=.41;
  const swing=pulse(t,hit-.02,hit+.03,.35,land);
  const after=max(0,t-land);
  const dip=6*swing+(after?17*Math.exp(-after*24)*cos(after*58):0);
  const line=47,rise=after?spring(t,land,.19):0;
  for(let i=0;i<4;i++){
    const k=max(.05,rise),x=set[i].x;
    const y=line+dip*(1-(x/half)**2)-2;
    glyph(set,i,'#fff',x,y-set.height/2*k,1,k);
  }
  ctx.lineWidth=3.4;ctx.strokeStyle='#95bfe5';ctx.beginPath();
  ctx.moveTo(220-half,line);ctx.quadraticCurveTo(220,line+2*dip,220+half,line);ctx.stroke();
  // 사자는 장면이 끝날 때까지 남고 별은 튕겨 나가 반대쪽 끝에 멈춘다.
  const enter=ease(t,.06,.2);
  group(220-dir*(S-33+75*(1-enter)),36,-dir,1,()=>{
    ctx.rotate(.3*pulse(t,.17,hit-.02,hit-.01,hit+.05)-.16*pulse(t,hit,hit+.04,.33,.45));
    emblem(motifs.lion,72);
  });
  const paw=220-dir*(S-72);
  let x=paw,y=mix(-14,17,ease(t,.1,hit)),angle=t*9;
  if(t>hit){const p=ramp(t,hit,land);x=mix(paw,220,p);y=mix(17,line-8,p)-74*p*(1-p)}
  if(t>land){const p=ramp(t,land,.62);x=mix(220,220+dir*(S-28),p);y=mix(line-8,26,p)-60*p*(1-p);angle=land*9+(1-(1-p)**2)*tau}
  star('#ffe600',x,y,9.5,angle);
  if(t>hit&&t<hit+.06)for(let i=0;i<7;i++){
    const a=i*tau/7,k=ramp(t,hit,hit+.06);
    stroke('#ffe600',1.6*(1-k)+.2,paw+cos(a)*(9+9*k),17+sin(a)*(9+9*k),paw+cos(a)*(11+15*k),17+sin(a)*(11+15*k));
  }
}
// 본머스 엠블럼의 공이다. 검은 원 안에 다섯 군데가 패인 흰 면과 검은 오각형이 있다.
function crestBall(x,y,r,angle,ink){
  disc(ink,x,y,r);
  const ring=points=>points.map(([k,a])=>[x+r*k*cos(a+angle-pi/2),y+r*k*sin(a+angle-pi/2)]),five=[0,1,2,3,4].map(i=>i*tau/5);
  poly('#fff',...ring(five.flatMap(a=>[[.71,a],[.91,a+.41],[.94,a+tau/10],[.91,a+tau/5-.41]])));
  poly(ink,...ring(five.map(a=>[.4,a])));
}
// 줄기 하나에 달린 체리 두 알이다. 매달린 자리를 축으로 흔들린다.
function cherryPair(x,y,size,swing){
  group(x,y,size,size,()=>{
    ctx.rotate(swing);ctx.lineCap='round';
    const fruit=[[-10,33,11],[10,37,12]];
    for(const [color,w] of [['#fff',5.4],['#4f8f2f',2.6]])for(const [cx,cy] of fruit){
      ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(cx*.2,cy*.45,cx,cy-9);ctx.stroke();
    }
    for(const [color,grow] of [['#fff',1.6],['#4f9a35',0]]){
      ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(-1-grow,1);ctx.quadraticCurveTo(9,-9-grow*2,25+grow*1.5,2);ctx.quadraticCurveTo(12,10+grow*2,-1-grow,1);ctx.fill();
    }
    stroke('#2f6b1f',1.1,2,1,19,2);
    for(const [cx,cy,r] of fruit){
      disc('#fff',cx,cy,r+1.7);
      const shine=ctx.createRadialGradient(cx-r*.35,cy-r*.4,r*.1,cx,cy,r);
      shine.addColorStop(0,'#ff5a5f');shine.addColorStop(.45,'#d2151b');shine.addColorStop(1,'#7c0509');
      disc(shine,cx,cy,r);
      ctx.strokeStyle='#5a0306';ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(cx,cy-r*.95,r*.42,.35,pi-.35);ctx.stroke();
      ctx.fillStyle='#ffffffd0';ctx.beginPath();ctx.ellipse(cx-r*.42,cy-r*.3,r*.16,r*.32,.6,0,tau);ctx.fill();
    }
  });
}
// 배지의 옆얼굴이 배지에서 튀어나와 큰 공을 머리로 받아 친다. 부딪친 힘이 줄무늬를 밀어내고, 공은 화면 앞으로 튀어나왔다가 O에 꽂힌다.
export function cherries(t,dir){
  const S=span(),half=halfWidth(),set=letters(),hit=.25,stop=.42,step=26,black='#141010';
  const scale=.235,ballX=-(S-32),ballY=13,goal=set[1].x*dir;
  const wave=(x,at,start)=>{
    const p=ramp(t,start,start+.17),d=x-at;
    return p>0&&p<1?Math.sign(d)*11*(1-p)*Math.exp(-(((abs(d)-p*(S+90))/38)**2)):0;
  };
  const start=-Math.ceil(half/step)*step;
  for(let x=start;x<=half+step;x+=step){
    const u=x*dir,push=(wave(u,ballX,hit)+wave(u,goal,stop))*dir;
    poly(black,[220+x-6.5+push*.4,0],[220+x+6.5+push*.4,0],[220+x+6.5+push,28],[220+x+6.5+push*.4,56],[220+x-6.5+push*.4,56],[220+x-6.5+push,28]);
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
  for(const i of [0,2,3])if(out)glyph(set,i,'#fff',mix(set[1].x,set[i].x,out),28,mix(.4,1,out),mix(.4,1,out));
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
  if(settle){ctx.save();ctx.globalAlpha*=settle;glyph(set,1,'#fff');ctx.restore()}
  // 체리는 글자 바깥에 남는 폭만큼 한쪽에 한 쌍에서 세 쌍까지 매단다. 글자에 가까운 쪽부터 차례로 내려온다.
  const room=S-set.total/2-16,count=max(1,min(3,Math.floor(room/50)));
  for(const s of [-1,1])for(let i=0;i<count;i++){
    const at=.47+i*.03+(s===dir?0:.015),k=t>at?spring(t,at,.2):0;
    if(k)cherryPair(220+s*(set.total/2+16+room*(i+.5)/count),-58+(i%2?57:61)*k,min(.98,room/56),.42*Math.exp(-(t-at)*7)*sin((t-at)*36)*s);
  }
}
// 벌이 밟은 칸부터 육각 면이 뒤집힌다. 뒤집힌 면에만 글자가 보여 획이 차례로 맞는다.
export function beehive(t,dir){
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
      poly('#ffb3b3',...cell(R-.6));poly(i%2?'#c30410':'#b3030e',...cell(R-1.9));ctx.restore();
    }else{
      const points=cell(R-.35);
      points.forEach(([a,b],j)=>j?open.lineTo(a,b):open.moveTo(a,b));open.closePath();
    }
  }
  ctx.fillStyle='#fff';ctx.fill(open);
  // 모두 뒤집힌 뒤에는 칸 사이의 틈이 획을 자르지 않게 글자를 통째로 그린다.
  if(t>.6)word('#141414');else clipped(open,()=>word('#141414'));
  const come=ease(t,.08,landed),leave=ease(t,.31,.5),flap=.12*sin(t*150)*(leave&&leave<1||come<1?1:0);
  const x=220+dir*(mix(-S-40,0,come)+(S-27)*leave),y=28-19*sin(pi*come)*(1-come)-10*sin(pi*leave)+1.5*sin(t*40)*leave;
  const size=mix(46,34,leave);
  group(x,y,1,1,()=>{
    ctx.rotate(dir*(.5*(1-come)+.5*sin(pi*leave)));
    if(leave>0){ctx.save();ctx.globalAlpha*=leave;disc('#fff',0,0,24);ctx.restore()}
    ctx.scale(1+flap,1);emblem(motifs.bee,size);
  });
}
// 입장곡 "Liquidator"에 맞춘 박수 네 번이 G, O, A, L을 하나씩 불러낸다. 굴러 들어온 레코드판은 O가 된다.
export function liquidator(t,dir){
  const S=span(),half=halfWidth(),set=letters(),deep='#01285c',beats=[.3,.355,.41,.465],shout=.56;
  const ox=set[1].x,edge=set.total/2,room=S-edge,R=set.height/2;
  const clap=beats.reduce((sum,at)=>sum+pulse(t,at-.022,at,at+.004,at+.03),0),cheer=pulse(t,shout-.03,shout+.02,shout+.05,shout+.2);
  rect('#034694',220-half,0,2*half,56);
  const roll=ease(t,.05,.24),into=ease(t,beats[1]-.01,beats[1]+.06),x=mix(-dir*(S+34),ox,roll),r=mix(25,R,into);
  // 박자마다 레코드판의 홈 모양 물결이 퍼진다.
  for(const at of [.24,...beats,shout]){
    const k=ramp(t,at,at+.2);
    if(k>0&&k<1)for(let i=0;i<2;i++){
      ctx.save();ctx.globalAlpha*=(1-k)*.5;ctx.lineWidth=2.4;ctx.strokeStyle='#7fb2ee';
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
      rect('#e9eef7',-1.2,1,2.4,64);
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
      if(k)glyph(set,i,'#fff',mix(ox,l.x,min(1.06,k)),28,mix(.3,1,k),mix(.3,1,k));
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
    if(gone){ctx.save();ctx.globalAlpha*=gone;glyph(set,1,'#fff');ctx.restore()}
  }));
}
// 스탬퍼드 브리지 정문의 사자 조형물은 납작한 판 일곱 장을 이어 만드는 디자인이었다.
// 흩어진 판이 하나씩 맞물려 사자가 되고, 다시 갈라져 두 정문의 사자와 GOAL로 맞춰진다.
export function gateLions(t,dir){
  const S=span(),half=halfWidth(),set=letters(),edge=set.total/2,room=S-edge,post=edge+room/2+2,small=min(.92,room/47);
  const lock=.265,leave=.35,built=.52,tones=[.62,.86,.7,1,.78,.92,.66];
  rect('#02327a',220-half,0,2*half,56);
  // 뒤쪽에는 판이 지나간 결만 옅게 남긴다.
  for(let i=-Math.ceil(half/38);i<=half/38;i++){const x=220+i*38;poly(i%2?'#033a88':'#024194',[x-19,56],[x+3,0],[x+41,0],[x+19,56])}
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
    ctx.save();ctx.globalAlpha*=.55;ctx.translate(2,2.4);emblem(motifs.staffPlate,54);ctx.restore();
    ctx.globalAlpha*=mix(tones[i],1,tone);emblem(motifs.staffLion,54);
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
        ctx.save();ctx.globalAlpha*=.55;ctx.translate(2*s,2.4);emblem(motifs.staffPlate,54);ctx.restore();
        ctx.globalAlpha*=tone;emblem(motifs.staffLion,54);
      }));
      plates(set.total+8,(i,n)=>{
        const k=ease(t,leave+.045+n*.014,built-.085+n*.014);
        return {x:(i-3)*20*(1-k),y:(i%2?-1:1)*46*(1-k),turn:mix(.1,1,k),alpha:min(1,k*4)};
      },i=>{ctx.globalAlpha*=mix(tones[i],1,ease(t,built,built+.05));group(-220,-28,1,1,()=>set.forEach((_,j)=>glyph(set,j,'#fff')))});
      shine(-dir*S,dir*S,built+.02,()=>{set.forEach((_,j)=>glyph(set,j,'#fff'));if(small>.45)for(const s of [-1,1])plain(220+s*post,28,small,s)});
    }
  });
  function plain(x,y,size,flip=1){group(x,y,flip*size,size,()=>emblem(motifs.staffLion,54))}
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
    disc('#fff',0,0,8.4);disc('#034694',0,0,4.6);disc(gold,0,0,2.8);
    for(const y of [9,13])rect(gold,-5,y,10,2.2);
    group(-dir*8*sin(pi*turn),24,dir*(1-.5*sin(pi*turn)),1,()=>{
      path('#fff','M-15 14Q-17 1 -9 -5Q-3 -9 2 -8Q12 -7 14 0Q15 7 9 14Z');
      for(let i=0;i<4;i++){
        disc('#fff',-9+i*6.2,-4-(i%3?3:0),4.1);
        path(gold,'M'+(-11+i*6.2)+' '+(-7-(i%3?3:0))+'l2.6 -5 2.2 5Z');
        if(i)stroke('#034694',1.2,-12+i*6.2,-4,-12+i*6.2,3);
      }
    });
  });
}
// 차창 앞에서 검표기가 승차권의 원을 뚫어 O를 만들고, 양쪽 머플러가 펴지며 나머지 글자가 나온다.
export function awayTrain(t,dir){
  const half=halfWidth(),S=span(),set=letters(),ink='#08283f';
  const run=-dir*(t*330-60*ease(t,.3,.7));
  const wrap=(x,n)=>((x%n)+n)%n;
  rect('#d7efff',220-half,0,2*half,56);
  for(let i=0;i<Math.ceil(2*half/90)+2;i++){
    const x=220-half-90+wrap(run*.35+i*90,Math.ceil(2*half/90+2)*90);
    ctx.fillStyle=i%2?'#7fb7a0':'#99c9a9';ctx.beginPath();ctx.ellipse(x,56,72,27+i%3*6,0,0,tau);ctx.fill();
  }
  rect('#4d8f79',220-half,48,2*half,8);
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
    rect('#fff',x,6,length,44);rect('#69b3e7',x,6,length,5);rect('#69b3e7',x,45,length,5);
    clipped(strip,()=>{for(const i of s<0?[0]:[2,3]){
      const at=220+set[i].x-from;
      glyph(set,i,ink,from+at*unfold-220,28,max(.05,unfold),1);
    }});
    // 접힌 주름은 펴질수록 옅어진다.
    if(unfold<1)for(let i=0;i<6;i++){
      ctx.save();ctx.globalAlpha*=.5*(1-unfold);rect(ink,x+i*length/6,6,length/12,44);ctx.restore();
    }
    const tip=s<0?x:x+length;
    for(let i=0;i<9;i++)stroke(i%2?'#fff':'#69b3e7',2.6,tip,8+i*5,tip+s*8,8+i*5+1.5*sin(t*30+i));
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
export function glassRoof(t,dir){
  const half=halfWidth(),S=span(),set=letters(),P=max(...set.map(l=>l.w))+7;
  const come=ease(t,.06,.2),open=ease(t,.27,.48),leave=ease(t,.54,.66);
  // 배경의 철골은 수정궁의 둥근 지붕만 단순하게 남긴다.
  ctx.save();ctx.globalAlpha*=.5;
  for(let k=-Math.ceil(half/56);k<=Math.ceil(half/56);k++){
    ctx.lineWidth=1.2;ctx.strokeStyle='#7fa6e6';
    for(const r of [27,18]){ctx.beginPath();ctx.arc(220+k*56,56,r,pi,tau);ctx.stroke()}
    for(let i=1;i<6;i++)stroke('#7fa6e6',.9,220+k*56,56,220+k*56-27*cos(i*pi/6),56-27*sin(i*pi/6));
  }
  ctx.restore();
  const fold=1-open,pitch=P*mix(.5,1,open),amp=15*fold,h=44;
  const top=mix(40,6,ease(t,.2,.45))+amp;
  const X=i=>220+(i-2)*pitch,Y=i=>top+(i%2?-amp:amp);
  for(let i=0;i<4;i++){
    const x=X(i),y=Y(i),slope=(Y(i+1)-y)/pitch;
    ctx.save();ctx.transform(pitch/P,slope*pitch/P,0,1,x,y);
    rect(i%2?'#14366f':'#183f82',0,0,P,h);
    ctx.save();ctx.globalAlpha*=.35;poly('#a9d2ff',[P*.12,0],[P*.42,0],[P*.1,h],[0,h],[0,h*.4]);ctx.restore();
    // 유리에 비친 글자는 위아래가 반대로 밀려 있다가 면이 펴지면서 만난다.
    const shift=(i%2?-1:1)*9*(1-ease(t,.4,.53));
    for(const s of [-1,1])clipped(box(0,s<0?0:h/2,P,h/2),()=>glyph(set,i,'#fff',P/2-220+s*shift,h/2));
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
  const land=ease(t,.52,.66);
  if(land)group(220+dir*(S-30),mix(-40,28,land),dir,1,()=>emblem(motifs.eagle,51));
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
export function toffee(t,dir){
  const S=span(),set=letters(),blue='#274488';
  const toss=ramp(t,.08,.25),pull=ease(t,.33,.49),snap=.05*sin(pi*ramp(t,.49,.56));
  const full=min(set.total/2+14,S-64),w=mix(25,full,pull)*(1+snap),h=mix(16,21.5,pull);
  const x=220-dir*(S*.8)*(1-toss),y=mix(70,28,toss)-46*toss*(1-toss)+3*pulse(t,.25,.27,.28,.32);
  // 받아 올린 손들은 토피를 넘겨주고 아래로 내려간다.
  const crowd=ease(t,.06,.17)*(1-ease(t,.35,.45));
  for(let i=-6;i<=6;i++){
    const near=Math.exp(-(((220+i*30-x)/34)**2));
    group(220+i*30,75-24*crowd-7*near*crowd,1,1,()=>{
      round(i%2?'#0f2a66':'#fff',-6,5,12,34,3);round(['#f0b98c','#8a5637','#d99a6c'][(i+6)%3],-6,-7,12,14,5);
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
  const grab=ease(t,.24,.33);
  for(const s of [-1,1])fist(220+s*(w+27+90*(1-grab)),28,s,'#16306f');
}
// 박공지붕 아래 창 네 칸에 불이 켜지고, 창을 올리면 나뉘었던 글자가 맞는다.
export function cottage(t,dir){
  const half=halfWidth(),set=letters(),P=max(...set.map(l=>l.w))+9,W=2*P+8,rise=ease(t,.05,.18);
  // 양옆은 스티브니지 로드 쪽 관중석의 붉은 벽돌 벽이다.
  const brick=new Path2D();brick.rect(220-half,19,2*half,37);
  group(0,40*(1-rise),1,1,()=>{
    clipped(brick,()=>{
      rect('#8d2c22',220-half,19,2*half,37);
      for(let r=0;r<6;r++)for(let i=-Math.ceil(half/15);i<=Math.ceil(half/15);i++){
        rect('#5c1712',220+i*15+(r%2?7:0),19+r*6.5,1,6.5);
        if(i===0)rect('#5c1712',220-half,19+r*6.5,2*half,1);
      }
    });
    rect('#fff',220-half,17,2*half,3);
    // 지붕선 하나로 집 모양을 만든다.
    poly('#111',[220-W-34,22],[220,2],[220+W+34,22],[220+W+5,58],[220-W-5,58]);
    rect('#fff',220-W-8,14,4,46);rect('#fff',220+W+4,14,4,46);
    poly('#fff',[220-W-38,18],[220,-1],[220+W+38,18],[220+W+38,23],[220,4],[220-W-38,23]);
  });
  if(rise<1&&t<.1)return;
  for(let i=0;i<4;i++){
    const order=dir>0?i:3-i,x=220+(i-1.5)*(P+2),on=ease(t,.17+order*.045,.2+order*.045),lift=ease(t,.38+order*.026,.48+order*.026);
    const inner=set.height+4,top=36-inner/2+40*(1-rise),w=P-1;
    rect('#fff',x-w/2-1,top-1,w+2,inner+2);rect('#17130e',x-w/2+1,top+1,w-2,inner-2);
    ctx.save();ctx.globalAlpha*=on;rect('#a45a00',x-w/2+1,top+1,w-2,inner-2);ctx.restore();
    // 위 칸은 고정된 유리, 아래 칸은 위로 올리는 창이다.
    const middle=top+inner/2;
    if(on)for(const s of [-1,1])clipped(box(x-w/2+1,s<0?top+1:middle,w-2,inner/2-1),()=>{
      const away=(1-lift)*(s<0?5:13);
      ctx.save();ctx.globalAlpha*=on;glyph(set,i,'#fff',x-220+(1-lift)*s*(i%2?-4:4),middle+away);ctx.restore();
    });
    ctx.save();ctx.globalAlpha*=1-ease(t,.5,.57);rect('#fff',x-w/2+1,middle-1+(1-lift)*9,w-2,2);ctx.restore();
  }
}
// 응원가 "Mauled by the Tigers"대로 호랑이가 화면을 정면에서 X자로 할퀸다. 찢긴 자국이 벌어지면 글자가 드러난다.
export function maul(t,dir){
  const S=span(),half=halfWidth(),set=letters(),ink='#16110d',amber='#f28900',wide=set.total/2+16;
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
      ctx.rotate(.1*(1-lunge)*enter-.1*lunge);emblem(motifs.hullTiger,61);
    });
  });
}
// 호랑이의 포효가 글자를 가린 검은 줄을 차례로 쓰러뜨린다.
export function roar(t,dir){
  const half=halfWidth(),S=span(),set=letters(),ink='#16110d';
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
    emblem(motifs.hullTiger,59);
  });
}
function tyre(x,y,r,turn,lugs,hub){
  group(x,y,1,1,()=>{
    ctx.rotate(turn);
    for(let i=0;i<lugs;i++){ctx.save();ctx.rotate(i*tau/lugs);rect('#fff',-r*.13,-r-1.2,r*.26,r*.35);ctx.restore()}
    disc('#fff',0,0,r-.4);disc('#0a1636',0,0,r-1.9);disc(hub,0,0,r*.55);disc('#0a1636',0,0,r*.17);
    for(let i=0;i<5;i++)disc('#0a1636',r*.36*cos(i*tau/5),r*.36*sin(i*tau/5),r*.07);
  });
}
// 큰 뒷바퀴가 지나간 자리에만 타이어 자국과 글자가 남는다.
export function tractor(t,dir){
  const S=span(),half=halfWidth(),blue='#0032a5',light='#5d8bff';
  const p=ramp(t,.08,.6),x=mix(-S-50,half+80,p*p*(3-2*p)*.45+p*.55);
  const wide=letters().total/2+24;
  // 자국은 뒷바퀴 축을 따라 생긴다.
  const rear=x-17,edge=max(-wide,min(wide,rear));
  const seen=box(dir>0?220-wide:220-edge,0,edge+wide,56);
  if(edge>-wide)clipped(seen,()=>{
    for(const y of [4,45])for(let i=-20;i<=20;i++)
      poly('#fff',[220+i*10,y],[220+i*10+6,y],[220+i*10+6+dir*4,y+7],[220+i*10+dir*4,y+7]);
    rect('#fff',220-wide,12,2*wide,32);
    word(blue,28,.94);
  });
  if(x<half+70)group(220+dir*x,0,dir,1,()=>{
    const bump=x=>5*Math.exp(-(((x+S-66)/9)**2));
    const front=bump(x+25),back=1.6*bump(x-17);
    group(0,-(front+back)/2,1,1,()=>{
      ctx.rotate(-(front-back)*.022);
      path('#fff','M-28 27V-3H-3V13H33Q38 13 38 19V37H-10Z');
      path(light,'M-25 27V8H-6V16H32Q35 16 35 20V34H-10Z');
      path('#0a1636','M-24 0H-6V13H-24Z');
      rect('#fff',18,1,4,13);
      for(let i=0;i<4;i++)rect(blue,12+i*5,20,2.4,9);
      disc('#fffbd0',34.5,21,2.4);
    });
    tyre(-17,33-back,20,x/20,14,'#ffffff');
    tyre(25,43.5-front,10,x/10,10,'#ffffff');
  });
  if(p<1)for(let i=0;i<8;i++){
    const q=(t*7+noise(i))%1,k=rear-14-q*26;
    if(rear>-S)disc('#6f98ff',220+dir*k,52-q*(6+12*noise(i+4)),2.4*(1-q));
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
export function peacock(t,dir){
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
    rect(blue,220-w,y-h/2,2*w,h);rect('#fff',220-w,y-h/2+2,2*w,h-4);
    clipped(box(220-w,0,2*w,56),()=>word(blue,y));
    if(open<1)for(const s of [-1,1]){rect('#ffde00',220+s*w-3,y-h/2-1,6,h+2);rect(blue,220+s*w-.6,y-h/2-1,1.2,h+2)}
  }
}
// 샹클리 게이트가 열리면 뒤편 콥 관중석이 아래부터 일어서며 글자를 밀어 올린다.
export function shankly(t,dir){
  const S=span(),half=halfWidth(),set=letters(),iron='#0b3b33',gold='#e9c46a';
  const open=ease(t,.29,.46),up=ease(t,.36,.55),wide=S>=205;
  rect('#8f0b20',220-half,0,2*half,56);
  for(let row=0;row<3;row++)for(let i=-Math.ceil(half/13);i<=Math.ceil(half/13);i++){
    const x=220+i*13+(row%2)*6.5,k=ease(t,.31+row*.035+noise(i+row*31)*.04,.41+row*.035+noise(i+row*31)*.04);
    const y=60-(37-row*10)*k-3*k*abs(sin(t*30+i*.8))*(1-ease(t,.55,.7));
    const color=['#5c0615','#6f0a1b','#430410'][row];
    disc(color,x,y,4.3);round(color,x-5.5,y+4.5,11,40,3);
    if(row===0&&i%2)for(const s of [-1,1])stroke(color,2.6,x+s*4,y+8,x+s*7,y-7);
  }
  for(let i=0;i<4;i++){
    const k=ease(t,.37+(dir>0?i:3-i)*.02,.51+(dir>0?i:3-i)*.02);
    glyph(set,i,'#fff',set[i].x,wide?mix(80,32,k):mix(80,28,k));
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
export function bananas(t,dir){
  const half=halfWidth(),S=span(),navy='#00285e',set=letters(),step=11.5;
  const p=ramp(t,.1,.56),bx=mix(-S-30,S-34,p),wide=set.total/2+15;
  const cols=Math.ceil(half/step);
  for(let row=0;row<2;row++)for(let i=-cols;i<=cols;i++){
    const x=i*step*1.25+(row?7:0),near=Math.exp(-(((x*dir-bx)/20)**2));
    const y=64-(row?24:36)*ease(t,.05,.14)-near*5+1.2*sin(t*22+i*2);
    const color=row?navy:'#3c74a8';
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
export function threeRivers(t,dir){
  const half=halfWidth(),navy='#00285e',set=letters(),climb=ease(t,.12,.34),sail=ease(t,.38,.54);
  const w=set.total/2+20,puff=5*sin(pi*ramp(t,.4,.62));
  const sea=['#ffffff','#5a9ed6','#1f6bb0'];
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
export function blueMoon(t,dir){
  const S=span(),half=halfWidth(),set=letters(),night='#061a3c',light='#dcefff',blue='#8fc7f5';
  const mx=220+set[1].x,rise=ease(t,.05,.24),shrink=ease(t,.43,.54),ring=ease(t,.46,.56),done=ease(t,.55,.59);
  const r=mix(25,set.height/2,shrink),my=mix(86,mix(26,28,shrink),rise);
  rect(night,220-half,0,2*half,56);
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
  const sea=['#2f6fb0','#1c4f8c','#0f3466'],top=[43,47,51],low=8*ease(t,.4,.52);
  const wave=k=>{
    ctx.beginPath();ctx.moveTo(220-half,64);
    for(let x=-half;x<=half+4;x+=4)ctx.lineTo(220+x,top[k]+low*(1-k*.2)+1.7*sin(x*.06+dir*t*(20+k*5)+k*2));
    ctx.lineTo(220+half,64);ctx.closePath();ctx.fillStyle=sea[k];ctx.fill();
  };
  wave(0);
  // 달 아래의 물길에는 반사된 빛이 끊어져 보인다.
  for(let j=0;j<4;j++){ctx.save();ctx.globalAlpha*=rise*(1-shrink)*.75;round(blue,mx-13+j*2+4*sin(t*30+j*2),45+j*2.6,26-j*4,1.3,.6);ctx.restore()}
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
export function inferno(t,dir){
  const S=span(),half=halfWidth(),set=letters(),dark='#1c0204',gold='#ffe500';
  const ox=set[1].x,R=set.height/2,hit=.27,stop=.47,plant=.6;
  const lit=ease(t,.03,.14),spread=ease(t,.42,.58),slam=pulse(t,plant-.01,plant+.01,plant+.02,plant+.13);
  const jolt=(pulse(t,hit-.01,hit+.01,hit+.02,hit+.07)+1.3*slam)*sin(t*260)*1.4;
  // 땅에 박히는 자리. 좁으면 글자에 가장 가까운 쪽에 붙인다.
  const post=min(S-20,set.total/2+max(26,(S-set.total/2)*.5));
  const headX=-(S-34);
  rect(dark,220-half,-4,2*half,64);
  const heat=ctx.createLinearGradient(0,0,0,56);
  heat.addColorStop(0,'rgba(218,2,14,.12)');heat.addColorStop(1,'rgba(218,2,14,.95)');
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
export function magpies(t,dir){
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
    if(y>1)rect('#9aa4ad',220+x-P/2+4.5,top,P-9,2.4);
    if(order===1)perch=220+x;
    if(inside&&t>start)clipped(box(220+x-P/2+4.5,max(0,top),P-9,60),()=>glyph(set,letter,'#0c0c0c',x,28+44*(1-s)));
    if(order===1&&t<=off)magpiePose(t,dir,perch,top,land,fly);
  }
  if(t>off)magpie(mix(perch,220+dir*(S-6),away),mix(22,4,away)-10*sin(pi*away)-40*ease(t,.5,.57),dir,-.35-.9*abs(sin(t*44)),-.35);
}
// 목도리를 두른 까치 응원단이 타인 브리지에 모여 TOON을 구르고, 다른 까치들이 글자를 물고 와 GOAL로 바꾼다.
export function toonArmy(t,dir){
  const S=span(),half=halfWidth(),set=letters(),old=letters('TOON'),deck=51,steel='#3f6f5c';
  const swaps=[.375,.455,.535].map((at,k)=>[dir>0?[0,2,3][k]:[3,2,0][k],at]),beats=[.225,.265,.305],last=swaps[2][1];
  const beat=beats.reduce((sum,at)=>sum+pulse(t,at-.018,at,at,at+.022),0);
  const party=ease(t,last+.03,last+.07),hop=i=>party*abs(sin((t-last)*34+i*.5));
  const shake=1.6*beat+1.2*hop(0);
  rect('#0c0e11',220-half,0,2*half,56);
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
  const edge=max(set.total,old.total)/2,room=S-edge,count=max(1,min(7,Math.floor(room/25))),big=room<44?.52:.7;
  for(const s of [-1,1])for(const back of [1,0])for(let i=back;i<count;i+=2){
    // 홀수 번째는 뒷줄에 조금 작게 세워 대열로 보이게 한다.
    const size=big*(back?.84:1),land=.09+i*.025+(s===dir?.012:0),p=ease(t,land-.08,land+.03),x=s*(edge+(count===1?room/2+4:14+(room-22)*(i+.5)/count));
    const lift=11*beat+13*hop(i+(s>0?2:0)),flap=p<1?-1.1*sin(t*60+i):party>.1||beat>.1?-.25-.85*abs(sin(t*40+i)):.25;
    group(220+x+s*90*(1-p),deck+shake-9*back-18*size*.8-lift-34*(1-p),size,size,()=>magpie(0,0,-s,flap,.2*(1-p)-.1*beat,sin(t*30+i)));
  }
  // 까치마다 글자 하나를 매달고 와서 놓고 떠난다.
  for(const [i,at] of swaps){
    const come=ramp(t,at-.09,at),go=ramp(t,at+.02,at+.1),drop=ease(t,at+.01,at+.055);
    if(!come)continue;
    const x=set[i].x-dir*36*(1-come)**1.5+dir*70*go**1.3,y=mix(-34,11,1-(1-come)**2)-54*go**1.3;
    if(go<1)group(220+x,y,.62,.62,()=>magpie(0,0,dir,-1.05*sin(t*62),-.12-.3*go));
    const k=mix(.52,1,drop),land=1+.16*Math.exp(-max(0,t-at-.05)*34)*cos(max(0,t-at-.05)*90)*(t>at+.05);
    const h=t>at?set[i].x:x;
    glyph(set,i,'#fff',h,mix(y+10+set.height*.26,base,drop)-5*hop(i)+set.height/2*(1-land)*drop,k*(2-land),k*land);
  }
}
function magpiePose(t,dir,perch,top,land,fly){
  if(t<land)magpie(mix(perch-dir*250,perch,fly),mix(18,-14,fly),dir,-1.1*sin(t*52),.25*(1-fly));
  else magpie(perch,top-14.5,dir,.25,.08*sin((t-land)*60)*Math.exp(-(t-land)*30));
}
// 물에 거꾸로 비친 글자가 수평선을 축으로 뒤집혀 강 위에 선다.
export function reflection(t,dir){
  const S=span(),half=halfWidth(),set=letters(),red='#c8102e';
  const paper=ease(t,.08,.2),flip=ease(t,.37,.53),grow=ease(t,.14,.3);
  rect('#fff',220-half,28-30*paper,2*half,60*paper);
  const horizon=mix(17,46,ease(t,.32,.5)),wave=(1-ease(t,.5,.62))*mix(1,2.6,pulse(t,.28,.38,.4,.5));
  // 양옆의 나무 아래는 낮은 수면을 지키고 가운데 물만 부풀어 글자를 비춘다.
  const surface=x=>mix(47,horizon,Math.exp(-((x/(set.total/2+34))**4)));
  const crest=(x,w)=>surface(x)+w*4.4+(1.5+wave*.8)*sin(x*.085+dir*t*24+w*1.3);
  ctx.save();ctx.globalAlpha*=paper;
  for(const s of [-1,1])group(220+s*(S-27),50,grow,grow,()=>emblem(motifs.tree,49,0,-24.5));
  // 나무 밑동은 첫 물결에서 끝난다.
  ctx.beginPath();ctx.moveTo(220-half,60);
  for(let x=-half;x<=half+4;x+=4)ctx.lineTo(220+x,crest(x,0));
  ctx.lineTo(220+half,60);ctx.fillStyle='#fff';ctx.fill();ctx.restore();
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
export function blackCat(t,dir){
  const S=span(),half=halfWidth(),black='#130b0d',lamp=S-20;
  for(let x=-Math.ceil(half/34);x<=Math.ceil(half/34);x++)rect('#fff',220+x*34-8.5,0,17,56);
  // 빛이 닿지 않은 곳은 어두워 줄무늬 위에서도 빛의 모양이 보인다.
  const night=ease(t,.05,.13)*(1-ease(t,.5,.62)),open=mix(.13,1,ease(t,.36,.55));
  const beam=new Path2D(),far=-half-4;
  beam.moveTo(220+dir*lamp,11);beam.lineTo(220+dir*far,mix(15,-90,open));beam.lineTo(220+dir*far,mix(43,170,open));beam.closePath();
  const dark=box(220-half,0,2*half,56);dark.addPath(beam);
  ctx.save();ctx.globalAlpha*=.78*night;ctx.fillStyle='#3a060d';ctx.fill(dark,'evenodd');ctx.restore();
  ctx.save();ctx.globalAlpha*=.42*ease(t,.09,.16)*(1-ease(t,.5,.62));ctx.fillStyle='#ffe98a';ctx.fill(beam);ctx.restore();
  const shade=ease(t,.38,.54);
  if(shade)clipped(beam,()=>{ctx.save();ctx.globalAlpha*=shade;word(black);ctx.restore()});
  lighthouse(220+dir*lamp,dir);
  // 귀가 먼저 올라오고, 뛰어오른 고양이는 빛의 반대쪽 끝에 앉는다.
  const peek=ease(t,.13,.2),leap=ramp(t,.25,.43),sit=ease(t,.42,.48);
  const home=-(S-31),x=mix(lamp-74,home,leap),y=mix(50,33,leap)-66*leap*(1-leap);
  if(sit<1)group(220+dir*x,y,-dir,1,()=>{
    ctx.save();ctx.globalAlpha*=1-sit;
    if(leap){
      ctx.rotate(-.42+.8*leap);
      const swing=mix(-.7,.7,leap);
      ctx.strokeStyle=black;ctx.lineWidth=4.4;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-19,0);
      ctx.bezierCurveTo(-34,2+14*swing,-38,-16+10*swing,-50,-14-16*swing);ctx.stroke();
      path(black,'M-22 -5Q-8 -13 10 -9L15 -12L16 -19L21 -14L26 -15L28 -20L31 -12Q35 -5 28 -1Q23 2 18 1L31 8L29 12L13 5Q0 4 -9 5L-24 16L-28 13L-19 2Q-25 0 -22 -5Z');
      disc('#ffe600',26.5,-8,1.5);
    }else{
      const lift=22*(1-peek);
      path(black,'M-13 '+(14+lift)+'V'+(-3+lift)+'L-12 '+(-19+lift)+'L-4 '+(-10+lift)+'H5L13 '+(-19+lift)+'L14 '+(-3+lift)+'V'+(14+lift)+'Z');
      for(const s of [-1,1])disc('#ffe600',s*5,-2+lift,2);
    }
    ctx.restore();
  });
  if(sit)group(220+dir*home,28,dir,1,()=>{
    ctx.save();ctx.globalAlpha*=sit;
    const shape='M-9 28Q-17 11 -5 0L-8 -7L-7 -20L-1 -15H6L12 -20L13 -8Q13 -2 8 1Q16 12 14 28Z';
    ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.lineJoin='round';ctx.stroke(new Path2D(shape));
    ctx.lineCap='round';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(-9,24);ctx.bezierCurveTo(-27,25,-25,8,-19+3*sin(t*22),4);ctx.stroke();
    ctx.lineWidth=4.4;ctx.strokeStyle=black;ctx.stroke();path(black,shape);
    disc('#ffe600',.5,-8,1.7);disc('#ffe600',7.5,-8,1.7);ctx.restore();
  });
}
// 수탉의 발이 구르던 공을 세워 O를 완성하고, 배지의 자세 그대로 공 위에 남는다.
export function cockerel(t,dir){
  const S=span(),half=halfWidth(),set=letters(),navy='#0b1c56',scale=.8;
  const O=220+set[1].x,stop=.33,down=ease(t,.44,.56);
  const y=mix(34,40.5,down),r=set.height/2,p=ramp(t,.08,stop),roll=1-(1-p)**2;
  const squash=.17*pulse(t,stop-.01,stop+.03,stop+.05,stop+.12)-.05*pulse(t,stop+.1,stop+.13,stop+.14,stop+.2);
  const place=mix(1,scale,down);
  for(const i of [0,2,3]){
    const k=ease(t,.12+i*.02,.24+i*.02),s=i?1:-1;
    group(O,y,place,place,()=>glyph(set,i,navy,set[i].x-set[1].x-220+s*10*(1-ease(t,stop,stop+.07)),40*(1-k)));
  }
  const x=mix(O-dir*(half+60),O,roll),turn=dir*(roll-1)*(half+60)/r;
  group(x,y+r*place,place*(1+squash),place*(1-squash),()=>{
    disc(navy,0,-r,r+.6);disc('#fff',0,-r,r-3.6);
    // 옛 가죽 공처럼 굵은 솔기와 끈만 남긴다. 멈춘 뒤에는 안쪽을 비워 O로 읽힌다.
    ctx.save();ctx.globalAlpha*=1-ease(t,.42,.52);ctx.translate(0,-r);ctx.rotate(turn);
    ctx.beginPath();ctx.arc(0,0,r-3,0,tau);ctx.clip();
    ctx.strokeStyle=navy;ctx.lineWidth=1.7;
    for(const s of [-1,1]){ctx.beginPath();ctx.arc(s*r*1.35,0,r,0,tau);ctx.stroke()}
    stroke(navy,1.7,-r*.38,0,r*.38,0);for(const a of [-3,0,3])stroke(navy,1.4,a,-2.6,a,2.6);
    ctx.restore();
  });
  // 처음에는 발만 크게 내려오고, 공이 멈춘 뒤 전신이 보일 만큼 작아진다.
  const step=ease(t,.21,stop),size=mix(150,29.5,down);
  const foot=y+r*place-2*r*place*(1-squash);
  if(step)emblem(motifs.cockerel,size,O,foot-size/2-70*(1-step)+1);
  for(let i=0;i<3;i++){
    const k=pulse(t,.1+i*.02,.14+i*.02,stop-.05,stop);
    if(k){ctx.save();ctx.globalAlpha*=k*.6;stroke(navy,2,x-dir*(r+9+i*9),y-8+i*9,x-dir*(r+30+i*13),y-8+i*9);ctx.restore()}
  }
}
