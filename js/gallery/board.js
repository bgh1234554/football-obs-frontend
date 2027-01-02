// 대시보드와 같은 마크업과 렌더러를 사용하되 경기 조회, 저장 복원, 메뉴 초기화는 실행하지 않는다.
const names = ['core/utils','core/event-icons','core/state','core/board-registry',
  'data/logo-fill-exceptions','core/logo-trim-analysis','core/logo-trim','core/scoreboard-logo-contrast',
  'core/team-nicknames','core/render','core/timer','core/fsm-board'];
async function read(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('점수판 원본을 읽지 못했습니다: '+url);
  return response.text();
}
const blobUrl = (body,type) => URL.createObjectURL(new Blob([body],{type}));
const scriptUrl = (text,path) => blobUrl(text+'\n//# sourceURL='+new URL(path,location.href),'text/javascript');
// 모아 보기는 점수판을 여러 개 만든다. 파일은 한 번만 받아 문서에 담고, 점수판마다 서버에 다시 묻지 않는다.
async function boardSource() {
  const page = read('overlay_dashboard.html').then(async text => {
    const template = document.createElement('template');
    template.innerHTML = text;
    const links = [...template.content.querySelectorAll('link[rel="stylesheet"][href^="css/core/"]')];
    return [template.content, await Promise.all(links.map(link => read(link.getAttribute('href'))))];
  });
  const [[root,styles],boardStyle,preview,animation,colors,scenes,england,...scripts] = await Promise.all([page,
    read('css/gallery-board.css'),read('js/gallery/preview.js'),read('js/gallery/animation.js'),read('js/gallery/scene-colors.js'),read('js/gallery/scenes.js'),read('js/gallery/scenes-england.js'),
    ...names.map(name => read('js/'+name+'.js'))]);
  const stage = root.querySelector('#boardStageWrap');
  stage.querySelector('#board').setAttribute('inert','');
  stage.querySelectorAll('img').forEach(img => img.removeAttribute('src'));
  // render가 동기화하는 수동 모드 입력은 화면 밖에 둔다.
  const controls = ['extraInput','secPerTick','startPause'].map(id=>root.querySelector('#'+id)?.outerHTML || '').join('');
  // blob에서는 상대 경로를 찾을 수 없으므로 Worker와 장면 모듈의 주소를 직접 넣는다.
  const classic = scripts.map((text,i) => scriptUrl(names[i]==='core/logo-trim'
    ? text.replace('document.currentScript.src',JSON.stringify(new URL('js/core/',location.href).href)) : text,'js/'+names[i]+'.js'));
  const link = (text,file,url) => text.replace("'./"+file+"'",JSON.stringify(url));
  const palette = scriptUrl(colors,'js/gallery/scene-colors.js');
  const base = scriptUrl(link(scenes,'scene-colors.js',palette),'js/gallery/scenes.js');
  const clubs = scriptUrl(link(england,'scenes.js',base),'js/gallery/scenes-england.js');
  const motion = scriptUrl(link(link(link(animation,'scenes.js',base),'scenes-england.js',clubs),'scene-colors.js',palette),'js/gallery/animation.js');
  return {
    keepLogos: scripts[names.indexOf('data/logo-fill-exceptions')],
    html: '<!doctype html><html lang="ko"><head><meta charset="utf-8">'+
      [...styles,boardStyle].map(text => '<style>'+text+'</style>').join('')+'</head><body>'+stage.outerHTML+
      '<div hidden>'+controls+'</div>'+[scriptUrl(preview,'js/gallery/preview.js'),...classic].map(url => '<script src="'+url+'"></script>').join('')+
      '<script type="module" src="'+motion+'"></script></body></html>'
  };
}
let source;
const getSource = () => source ??= boardSource().catch(error=>{source=null;throw error});
// 원본 엠블럼은 약 2000px라 점수판마다 풀면 화면이 멈춘다. 한 번만 줄여 모든 점수판이 함께 쓴다.
// SVG와 주소로 구분하는 채우기 예외 로고는 원본을 쓰고, 줄이지 못해도 원본으로 보여 준다.
const logos = new Map();
async function shrink(url) {
  const [response,{keepLogos}] = await Promise.all([fetch(url),getSource()]);
  if (!response.ok || keepLogos.includes("'"+url+"'")) return url;
  const bitmap = await createImageBitmap(await response.blob(),{resizeWidth:512,resizeQuality:'high'});
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap,0,0);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  return blob ? URL.createObjectURL(blob) : url;
}
export function boardLogo(url) {
  if (/\.svg$/i.test(url)) return Promise.resolve(url);
  if (!logos.has(url)) logos.set(url,shrink(url).catch(()=>{logos.delete(url);return url}));
  return logos.get(url);
}
// iframe을 치우면 그 안의 load와 requestAnimationFrame이 오지 않아 기다림이 끝나지 않는다. 취소하면 바로 끝낸다.
export function untilAborted(work,signal) {
  return new Promise((resolve,reject)=>{
    const cancel = () => reject(signal.reason);
    if (signal.aborted) cancel();
    signal.addEventListener('abort',cancel,{once:true});
    work.then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
  });
}
export async function loadBoard(frame) {
  const {html} = await getSource();
  await new Promise((resolve,reject)=>{
    frame.onload = () => frame.contentWindow.prepareGoal && frame.contentWindow.previewBoard
      ? resolve() : reject(new Error('점수판 스크립트를 읽지 못했습니다.'));
    frame.srcdoc = html;
  });
  return async match => {
    await Promise.all([match.home,match.away].map(async team => {team.logo = await boardLogo(team.logo)}));
    return frame.contentWindow.previewBoard(match);
  };
}
export function fitBoard(frame) {
  const width = frame.contentDocument?.querySelector('#board')?.offsetWidth;
  if (width) frame.style.setProperty('--fit',Math.min(1,(frame.parentElement.clientWidth-30)/width));
}
