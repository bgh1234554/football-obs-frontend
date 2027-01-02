import {loadBoard,boardLogo,untilAborted} from './board.js';
import {teamInfo} from './catalog.js';

// 모아 보기의 점수판을 움직이는 WebP나 MP4 영상으로 저장한다. 서버 없이 브라우저가 프레임을 그리고 파일로 묶는다.
const ms=3500, rest=1400, margin=16, batch=12;
// 첫 장면부터 마지막 장면까지 초당 fps번 찍는다. 끝까지 맞아떨어지도록 간격은 1ms 단위로 나눈다.
const moments=fps=>{const last=Math.round(ms*fps/1000);return Array.from({length:last+1},(_,i)=>Math.round(i*ms/last))};
export const frameCount=fps=>moments(fps).length;

const dataUrls=new Map();
async function dataUrl(url){
  if(url.startsWith('data:'))return url;
  if(!dataUrls.has(url))dataUrls.set(url,fetch(url).then(async response=>{
    if(!response.ok)throw new Error('파일을 읽지 못했습니다: '+url);
    const blob=await response.blob();
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }).catch(error=>{dataUrls.delete(url);throw error}));
  return dataUrls.get(url);
}
// 그림으로 바꾼 문서는 밖의 파일을 읽지 못한다. 점수판에 실제로 쓰인 규칙만 모으고 글꼴과 이미지는 안에 넣는다.
async function boardStyles(doc){
  const win=doc.defaultView,loaded=[...doc.fonts].filter(font=>font.status==='loaded');
  const plain=text=>text.replace(/["']/g,'').trim();
  const found=[];
  const used=selector=>{
    try{return !!doc.querySelector(selector.replace(/::?(before|after|placeholder|marker|selection|hover|focus-visible|focus|active)\b/g,''))}
    catch{return true}
  };
  function collect(rules,base){
    for(const rule of rules){
      if(rule instanceof win.CSSFontFaceRule){
        const {style}=rule,weight=style.getPropertyValue('font-weight')||'400',range=style.getPropertyValue('unicode-range');
        if(loaded.some(font=>plain(font.family)===plain(style.getPropertyValue('font-family'))
          &&font.weight.replace('normal','400').replace('bold','700')===weight.replace('normal','400').replace('bold','700')
          &&(!range||plain(font.unicodeRange)===plain(range))))found.push([rule.cssText,base]);
      }else if(rule instanceof win.CSSStyleRule){if(used(rule.selectorText))found.push([rule.cssText,base])}
      else if(rule instanceof win.CSSMediaRule){if(win.matchMedia(rule.conditionText).matches)collect(rule.cssRules,base)}
      else if(rule.cssRules&&!(rule instanceof win.CSSKeyframesRule))collect(rule.cssRules,base);
    }
  }
  for(const sheet of doc.styleSheets)collect(sheet.cssRules,sheet.href||location.href);
  const css=await Promise.all(found.map(async([text,base])=>{
    // 글꼴은 첫 번째 파일 하나면 충분하다.
    if(text.startsWith('@font-face'))text=text.replace(/src:[^;]*?(url\([^)]*\)(?:\s*format\([^)]*\))?)[^;]*;/,'src: $1;');
    const urls=[...new Set([...text.matchAll(/url\((["']?)(.*?)\1\)/g)].map(match=>match[2]))];
    for(const url of urls){
      if(url.startsWith('#')||url.startsWith('data:'))continue;
      text=text.replaceAll(url,await dataUrl(new URL(url,base).href).catch(()=>'data:,'));
    }
    return text;
  }));
  // 그림 안에서는 svg가 최상위 요소라 :root 대신 html에 적용한다.
  return css.join('\n').replaceAll(':root','html');
}
// 재생 중 바뀌는 것은 애니메이션이 걸린 요소의 모양, 점수, 장면 캔버스뿐이다. 나머지는 처음 한 번만 복제한다.
async function camera(frame){
  const doc=frame.contentDocument,css=await boardStyles(doc);
  const html=doc.documentElement.cloneNode(true);
  html.querySelectorAll('script,style,link,meta').forEach(node=>node.remove());
  const live=[...doc.body.querySelectorAll('*')].filter(node=>!node.matches('script,style'));
  const copies=[...html.querySelector('body').querySelectorAll('*')];
  const pair=new Map(live.map((node,i)=>[node,copies[i]]));
  await Promise.all(live.map(async(node,i)=>{
    // 방금 만든 로고는 아직 읽는 중이라 currentSrc가 비어 있을 수 있다. src로 직접 읽는다.
    if(node.localName==='img'&&node.getAttribute('src'))copies[i].setAttribute('src',await dataUrl(node.src));
  }));
  const moving=[...new Set(doc.getAnimations().map(animation=>animation.effect.target))].filter(node=>pair.has(node));
  const scores=['homeScore','awayScore'].map(name=>doc.querySelector('[data-fsm-part="'+name+'"]')).filter(Boolean);
  const canvases=live.filter(node=>node.localName==='canvas').map(node=>{
    const image=document.createElement('img');
    image.style.cssText='display:block;width:100%;height:100%';
    pair.get(node).replaceWith(image);
    return [node,image];
  });
  const {offsetWidth:width,offsetHeight:height}=frame;
  const serializer=new XMLSerializer();
  // 글꼴과 이미지를 읽는 시간이 길어 여러 시점을 한 그림에 세로로 이어 담는다. 스타일은 모든 시점이 함께 쓴다.
  return async(paint,moments)=>{
    const pages=moments.map((time,i)=>{
      paint(time);
      for(const node of moving){
        const now=doc.defaultView.getComputedStyle(node),copy=pair.get(node).style;
        for(const key of ['clipPath','opacity','translate','scale'])copy[key]=now[key];
      }
      for(const node of scores)pair.get(node).textContent=node.textContent;
      for(const [canvas,image] of canvases)image.setAttribute('src',canvas.toDataURL('image/webp',1));
      return '<foreignObject y="'+i*height+'" width="'+width+'" height="'+height+'">'+serializer.serializeToString(html)+'</foreignObject>';
    });
    const style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=css;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height*moments.length+'">'+serializer.serializeToString(style)+pages.join('')+'</svg>';
    const image=new Image();
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await image.decode();
    return {image,height};
  };
}
const encode=(canvas,quality)=>new Promise((resolve,reject)=>canvas.toBlob(blob=>
  blob?.type==='image/webp'?resolve(blob):reject(new Error('이 브라우저는 WebP 저장을 지원하지 않습니다. 크롬이나 엣지에서 열어 주세요.')),'image/webp',quality));

// 정지 WebP에서 그림 데이터만 꺼내 ANIM/ANMF 묶음에 넣는다. 형식은 WebP 컨테이너 규격을 따른다.
async function animate(frames,width,height){
  const parts=[];
  const chunk=(name,...body)=>{
    const size=body.reduce((sum,item)=>sum+item.length,0),head=new Uint8Array(8);
    head.set([...name].map(c=>c.charCodeAt(0)));
    new DataView(head.buffer).setUint32(4,size,true);
    return [head,...body,...(size%2?[new Uint8Array(1)]:[])];
  };
  const u24=value=>[value&255,value>>8&255,value>>16&255];
  let alpha=false;
  for(const {blob,duration} of frames){
    const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),images=[];
    for(let at=12;at<bytes.length;){
      const name=String.fromCharCode(...bytes.subarray(at,at+4)),size=view.getUint32(at+4,true);
      if(name==='ALPH')alpha=true;
      if(['ALPH','VP8 ','VP8L'].includes(name))images.push(...chunk(name,bytes.subarray(at+8,at+8+size)));
      at+=8+size+size%2;
    }
    parts.push(...chunk('ANMF',new Uint8Array([0,0,0,0,0,0,...u24(width-1),...u24(height-1),...u24(duration),2]),...images));
  }
  const body=[...chunk('VP8X',new Uint8Array([alpha?18:2,0,0,0,...u24(width-1),...u24(height-1)])),
    ...chunk('ANIM',new Uint8Array([0,0,0,0,0,0])),...parts];
  const head=new Uint8Array(12);
  head.set([...'RIFF'].map(c=>c.charCodeAt(0)));head.set([...'WEBP'].map(c=>c.charCodeAt(0)),8);
  new DataView(head.buffer).setUint32(4,4+body.reduce((sum,item)=>sum+item.length,0),true);
  return new Blob([head,...body],{type:'image/webp'});
}
// 캔버스를 그대로 압축하면 밝기 범위가 넓게 저장돼 흰색이 회색으로 보이는 재생기가 있다. 모든 재생기가 읽는 일반 영상 색(BT.709)으로 바꾼다.
function videoPixels(pen,width,height){
  const rgb=pen.getImageData(0,0,width,height).data,out=new Uint8Array(width*height*1.5);
  let u=width*height,v=u*1.25;
  for(let y=0;y<height;y+=2)for(let x=0;x<width;x+=2){
    let r=0,g=0,b=0;
    for(let i=0;i<4;i++){
      const at=(y+(i>>1))*width+x+(i&1),R=rgb[at*4],G=rgb[at*4+1],B=rgb[at*4+2];
      out[at]=16.5+.18259*R+.61423*G+.06201*B;r+=R;g+=G;b+=B;
    }
    out[u++]=128.5+(-.10064*r-.33857*g+.43922*b)/4;out[v++]=128.5+(.43922*r-.39894*g-.04027*b)/4;
  }
  return out;
}
// 영상은 앞 프레임과 달라진 부분만 담아 WebP보다 훨씬 작다. 크롬과 엣지에 들어 있는 H.264 압축기를 쓴다.
async function videoEncoder(width,height,fps,quality){
  const blocks=Math.ceil(width/16)*Math.ceil(height/16);
  // 재생 기기가 넓도록 크기에 맞는 가장 낮은 레벨을 쓴다.
  const level=blocks<=8192&&blocks*fps<=245760?'28':blocks<=8704&&blocks*fps<=522240?'2a':blocks*fps<=983040?'33':'34';
  const base={codec:'avc1.6400'+level,width,height,framerate:fps,avc:{format:'avc'}};
  // 화질을 고정하지 못하는 장치에서는 초당 용량을 정해 압축한다.
  const options=[{...base,bitrateMode:'quantizer'},{...base,bitrate:Math.round(width*height*fps*.12*quality)}];
  let config;
  for(const option of options)if(!config&&typeof VideoEncoder==='function'&&(await VideoEncoder.isConfigSupported(option).catch(()=>null))?.supported)config=option;
  if(!config)throw new Error(height>2160?'MP4로 만들기에는 너무 깁니다. 파일을 나눠 주세요.':'이 브라우저는 MP4 저장을 지원하지 않습니다. 크롬이나 엣지에서 열거나 WebP로 저장해 주세요.');
  const samples=[],quantizer={.6:28,.85:23,.95:18}[quality];
  let setup,failure;
  const encoder=new VideoEncoder({output(chunk,meta){
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    samples.push({data,key:chunk.type==='key',time:chunk.timestamp});
    setup??=meta?.decoderConfig;
  },error(error){failure=error}});
  encoder.configure(config);
  let count=0;
  return {
    async add(pixels){
      if(failure)throw failure;
      const frame=new VideoFrame(pixels,{format:'I420',codedWidth:width,codedHeight:height,timestamp:Math.round(count*1e6/fps),
        colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}});
      encoder.encode(frame,{keyFrame:count%(fps*2)===0,...(config.bitrateMode?{avc:{quantizer}}:{})});
      frame.close();count++;
      while(encoder.encodeQueueSize>8&&!failure)await new Promise(done=>encoder.addEventListener('dequeue',done,{once:true}));
    },
    async finish(){
      await encoder.flush();
      if(failure)throw failure;
      return mp4(samples,setup,width,height,fps);
    },
    close(){if(encoder.state!=='closed')encoder.close()}
  };
}
// 압축된 영상을 MP4 파일로 묶는다. 형식은 ISO 기본 미디어 파일 규격을 따른다.
function mp4(samples,setup,width,height,fps){
  const u16=value=>[value>>8&255,value&255],u32=value=>[value>>>24,value>>>16&255,value>>>8&255,value&255],zeros=n=>Array(n).fill(0);
  const text=value=>[...value].map(c=>c.charCodeAt(0));
  const box=(name,...parts)=>{const body=parts.flat();return [...u32(body.length+8),...text(name),...body]};
  const length=samples.length,matrix=[...u32(65536),...zeros(12),...u32(65536),...zeros(12),...u32(0x40000000)];
  const color=setup.colorSpace||{},code=(table,value)=>table[value]??2;
  const colr=box('colr',text('nclx'),u16(code({bt709:1,bt470bg:5,smpte170m:6},color.primaries)),
    u16(code({bt709:1,smpte170m:6,'iec61966-2-1':13},color.transfer)),u16(code({rgb:0,bt709:1,bt470bg:5,smpte170m:6},color.matrix)),[color.fullRange?128:0]);
  const avc1=box('avc1',zeros(6),u16(1),zeros(16),u16(width),u16(height),u32(0x480000),u32(0x480000),u32(0),u16(1),zeros(32),u16(24),u16(65535),
    box('avcC',[...new Uint8Array(setup.description.buffer??setup.description,setup.description.byteOffset??0,setup.description.byteLength)]),colr);
  const keys=samples.flatMap((sample,i)=>sample.key?[i+1]:[]);
  const moov=at=>box('moov',
    box('mvhd',zeros(12),u32(fps),u32(length),u32(65536),u16(256),zeros(10),matrix,zeros(24),u32(2)),
    box('trak',box('tkhd',u32(3),zeros(8),u32(1),zeros(4),u32(length),zeros(16),matrix,u32(width*65536),u32(height*65536)),
      box('mdia',box('mdhd',zeros(12),u32(fps),u32(length),u16(0x55c4),u16(0)),box('hdlr',zeros(8),text('vide'),zeros(13)),
        box('minf',box('vmhd',u32(1),zeros(8)),box('dinf',box('dref',zeros(4),u32(1),box('url ',u32(1)))),
          box('stbl',box('stsd',zeros(4),u32(1),avc1),box('stts',zeros(4),u32(1),u32(length),u32(1)),
            box('stss',zeros(4),u32(keys.length),keys.flatMap(u32)),box('stsc',zeros(4),u32(1),u32(1),u32(length),u32(1)),
            box('stsz',zeros(8),u32(length),samples.flatMap(sample=>u32(sample.data.length))),box('stco',zeros(4),u32(1),u32(at)))))));
  const head=box('ftyp',text('isom'),u32(512),text('isomiso2avc1mp41')),size=samples.reduce((sum,sample)=>sum+sample.data.length,0);
  // 목록을 앞에 두면 다 받기 전에도 재생할 수 있다. 영상 데이터의 위치는 목록의 길이로 정해진다.
  const index=moov(head.length+moov(0).length+8);
  return new Blob([new Uint8Array([...head,...index,...u32(size+8),...text('mdat')]),...samples.map(sample=>sample.data)],{type:'video/mp4'});
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^n>>>1:n>>>1;return n});
// 여러 파일을 ZIP 하나로 묶는다. WebP와 MP4는 이미 압축돼 있어 다시 압축하지 않고 담기만 한다.
export async function zip(files){
  const body=[],index=[],now=new Date();
  const time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1,date=now.getFullYear()-1980<<9|now.getMonth()+1<<5|now.getDate();
  let at=0,listed=0;
  for(const {name,blob} of files){
    const title=new TextEncoder().encode(name);
    let crc=-1;
    for(const byte of new Uint8Array(await blob.arrayBuffer()))crc=crcTable[(crc^byte)&255]^crc>>>8;
    // 두 머리말이 함께 쓰는 항목이다. 0x800은 파일 이름이 UTF-8이라는 표시다.
    const common=new DataView(new ArrayBuffer(26));
    [20,0x800,0,time,date].forEach((value,i)=>common.setUint16(i*2,value,true));
    [~crc,blob.size,blob.size].forEach((value,i)=>common.setUint32(10+i*4,value,true));
    common.setUint16(22,title.length,true);
    body.push(new Uint8Array([80,75,3,4]),common,title,blob);
    const tail=new DataView(new ArrayBuffer(14));tail.setUint32(10,at,true);
    index.push(new Uint8Array([80,75,1,2,20,0]),common,tail,title);
    at+=30+title.length+blob.size;listed+=46+title.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,listed,true);end.setUint32(16,at,true);
  return new Blob([...body,...index,end],{type:'application/zip'});
}
// 창을 최소화하거나 다른 창으로 가리면 브라우저가 화면 갱신을 멈춰 requestAnimationFrame과 이미지 decode()가 끝나지 않는다.
// 숨은 창에서도 느려지지 않는 Worker의 타이머를 함께 걸어 먼저 온 쪽으로 진행한다. 저장용 점수판에만 쓴다.
function keepRunning(win){
  const url=URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data),40)'],{type:'text/javascript'}));
  const clock=new Worker(url),waiting=new Map(),native=win.requestAnimationFrame.bind(win);
  let last=0;
  const run=id=>{const callback=waiting.get(id);waiting.delete(id);callback?.(win.performance.now())};
  clock.onmessage=event=>run(event.data);
  win.requestAnimationFrame=callback=>{const id=++last;waiting.set(id,callback);native(()=>run(id));clock.postMessage(id);return id};
  win.cancelAnimationFrame=id=>waiting.delete(id);
  // 캔버스에 그릴 때 어차피 풀리므로 다 불러왔는지만 기다린다.
  win.HTMLImageElement.prototype.decode=function(){
    return new Promise((resolve,reject)=>{
      const check=()=>this.naturalWidth?resolve():reject(new Error('로고를 읽지 못했습니다.'));
      if(this.complete)return check();
      this.addEventListener('load',check,{once:true});this.addEventListener('error',check,{once:true});
    });
  };
  return ()=>{clock.terminate();URL.revokeObjectURL(url)};
}
// 점수판과 시계를 모두 담는 영역이다.
function boardBox(doc){
  const boxes=[...doc.querySelectorAll('#board,#board *')].map(node=>node.getBoundingClientRect()).filter(box=>box.width&&box.height);
  const board=doc.querySelector('#board').getBoundingClientRect();
  return {x:board.left,width:board.width,
    y:Math.max(0,Math.min(...boxes.map(box=>box.top))),bottom:Math.min(doc.defaultView.innerHeight,Math.max(...boxes.map(box=>box.bottom)))};
}
// items는 {club,scene,league,colors} 목록이다. colors가 있으면 득점 팀을 경기 색으로 그린다. perFile개씩 나눠 한 파일이 끝날 때마다 save로 넘긴다.
export async function exportFiles({items,away,perFile,type,width,fps,quality,signal,progress,save}){
  const times=moments(fps),frame=document.createElement('iframe');
  Object.assign(frame,{width:1400,height:210,tabIndex:-1});
  frame.setAttribute('aria-hidden','true');
  frame.style.cssText='position:fixed;left:-9999px;top:0;transform:none';
  document.body.append(frame);
  let stop;
  try{
    const setup=await untilAborted(loadBoard(frame),signal);
    stop=keepRunning(frame.contentWindow);
    for(let from=0;from<items.length;from+=perFile){
      const group=items.slice(from,from+perFile),rows=[];
      for(const [i,{club,scene,league,colors}] of group.entries()){
        signal.throwIfAborted();
        const team={...teamInfo(club.id),...colors},other=teamInfo(club.opponent,club.opponentColors);
        await untilAborted(Promise.all([boardLogo(team.logo),boardLogo(other.logo)]),signal);
        frame.contentWindow.clearGoal();
        const theme=await untilAborted(setup({league,home:away?other:team,away:away?team:other}),signal);
        const paint=frame.contentWindow.prepareGoal(team,theme,scene,away,ms);
        paint(0);
        const shoot=await untilAborted(camera(frame),signal),box=boardBox(frame.contentDocument);
        const scale=Math.min(1,(width-2*margin)/box.width),canvas=document.createElement('canvas');
        canvas.width=width;canvas.height=Math.ceil((box.bottom-box.y)*scale)+margin;
        const pen=canvas.getContext('2d',{alpha:false}),shots=[];
        for(let k=0;k<times.length;k+=batch){
          signal.throwIfAborted();
          const part=times.slice(k,k+batch),{image,height}=await shoot(paint,part);
          for(const j of part.keys()){
            pen.fillStyle='#0d131e';pen.fillRect(0,0,canvas.width,canvas.height);
            pen.drawImage(image,box.x,j*height+box.y,box.width,box.bottom-box.y,
              (width-box.width*scale)/2,margin/2,box.width*scale,(box.bottom-box.y)*scale);
            // 여러 팀의 원본 프레임을 모두 들고 있으면 메모리가 커서 압축해 둔다.
            shots.push(await encode(canvas,.98));
          }
          progress((from+i+shots.length/times.length)/items.length,club.name);
        }
        rows.push({shots,height:canvas.height});
      }
      const canvas=document.createElement('canvas'),pen=canvas.getContext('2d',{alpha:false,willReadFrequently:type==='mp4'});
      canvas.width=width;canvas.height=rows.reduce((sum,row)=>sum+row.height,0);
      if(type==='mp4')canvas.height+=canvas.height%2; // H.264는 짝수 크기만 받는다.
      pen.fillStyle='#0d131e';pen.fillRect(0,0,canvas.width,canvas.height);
      const frames=[],video=type==='mp4'?await videoEncoder(canvas.width,canvas.height,fps,quality):null;
      try{
        for(const k of times.keys()){
          signal.throwIfAborted();
          const images=await Promise.all(rows.map(row=>createImageBitmap(row.shots[k])));
          let y=0;
          images.forEach((image,i)=>{pen.drawImage(image,0,y);y+=rows[i].height;image.close()});
          if(video){
            // 끝 장면은 같은 프레임을 이어 담아 멈춰 둔다.
            const pixels=videoPixels(pen,canvas.width,canvas.height);
          for(let i=k===times.length-1?Math.round(rest*fps/1000):1;i>0;i--)await video.add(pixels);
          }else frames.push({blob:await encode(canvas,quality),duration:k===times.length-1?rest:times[k+1]-times[k]});
        }
        save(video?await video.finish():await animate(frames,canvas.width,canvas.height),group,from/perFile);
      }finally{video?.close()}
    }
  }finally{stop?.();frame.remove()}
}
