import {Position, START, color, other, square, uci} from './chess.mjs';
import {loadTemplates,readBoard,placement} from './vision.mjs';

const $=id=>document.getElementById(id);
let pos=new Position(),rootFen=START,history=[],keys=[pos.key()],mode='play',flipped=false,selected=null,promotionMoves=[];
let worker=null,botTimer=null,generation=0,lastResult=null,thinking=false,stream=null,source=null,crop=null,templates=null;
let scanTimer=null,scanBusy=false,detected=null,stablePlacement='',stableCount=0,selectionStart=null,selectionRect=null,sourceSize=null,captureConfirmed=false;
let toastTimer;
function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),4500);}
function preferences(){return {strength:$('strength').value,mistakes:Number($('mistakes').value),time:Number($('think-time').value),side:$('human-side').value,arrow:$('show-arrow').checked};}
try{const saved=JSON.parse(localStorage.getItem('knightshift-settings')||'null');if(saved){if(['casual','club','tough','full'].includes(saved.strength))$('strength').value=saved.strength;if(Number.isFinite(saved.mistakes))$('mistakes').value=Math.max(0,Math.min(60,saved.mistakes));if([300,1000,3000].includes(saved.time))$('think-time').value=saved.time;if(['w','b','both'].includes(saved.side))$('human-side').value=saved.side;if(typeof saved.arrow==='boolean')$('show-arrow').checked=saved.arrow;}}catch{}
function savePreferences(){try{localStorage.setItem('knightshift-settings',JSON.stringify(preferences()));}catch{}}
function repetitions(){return keys.filter(k=>k===keys.at(-1)).length;}
function gameStatus(){return pos.status(repetitions());}
function botTurn(){return mode==='play'&&$('human-side').value!=='both'&&pos.turn!==$('human-side').value&&!gameStatus().over;}
function cancelEngine(){generation++;worker?.terminate();worker=null;clearTimeout(botTimer);botTimer=null;thinking=false;$('engine-state').textContent='READY';$('engine-state').classList.remove('thinking');$('analyse').disabled=false;}
function resetAnalysis(){lastResult=null;$('best-move').textContent='—';$('score').textContent='0.00';$('depth').textContent='—';$('nodes').textContent='—';$('elapsed').textContent='—';$('variations').replaceChildren();const p=document.createElement('p');p.className='empty-copy';p.textContent='Candidate moves appear here after analysis.';$('variations').append(p);$('play-suggestion').disabled=true;$('eval-white').style.height='50%';$('eval-label').textContent='0.0';$('engine-description').textContent=mode==='play'?'Your move. The bot is ready when you are.':'Confirm a captured position or load a FEN to analyse.';renderArrow();}
function render(){
  const legal=selected===null?[]:pos.legalMoves().filter(m=>m.from===selected),last=history.at(-1)?.move,check=pos.inCheck()?pos.board.indexOf(pos.turn==='w'?'K':'k'):-1;
  const fragment=document.createDocumentFragment();
  const names={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
  for(let visual=0;visual<64;visual++){
    const i=flipped?63-visual:visual,p=pos.board[i],button=document.createElement('button');button.className='square';button.dataset.square=i;
    if(((i>>3)+i%8)%2)button.classList.add('dark');if(last&&(last.from===i||last.to===i))button.classList.add('last');if(selected===i)button.classList.add('selected');if(legal.some(m=>m.to===i))button.classList.add('legal');if(i===check)button.classList.add('check');
    button.setAttribute('aria-label',`${square(i)}${p?', '+(color(p)==='w'?'white ':'black ')+names[p.toLowerCase()]:', empty'}`);
    if(p){const img=document.createElement('img');img.src=`/peases/${color(p)}${p.toLowerCase()}.png`;img.alt='';img.draggable=false;button.append(img);}
    if(visual%8===0){const span=document.createElement('span');span.className='coordinate rank';span.textContent=square(i)[1];button.append(span);}
    if(visual>=56){const span=document.createElement('span');span.className='coordinate file';span.textContent=square(i)[0];button.append(span);}
    fragment.append(button);
  }
  $('board').replaceChildren(fragment);$('fen-input').value=pos.fen();
  const status=gameStatus();$('game-status').textContent=thinking?(botTurn()?'Bot is thinking…':'Analysing position…'):status.text;
  $('white-turn').classList.toggle('on',pos.turn===(flipped?'b':'w')&&!status.over);$('black-turn').classList.toggle('on',pos.turn===(flipped?'w':'b')&&!status.over);
  $('opponent-name').textContent=mode==='play'?'Knightshift Bot':'Shared board';
  $('opponent-detail').textContent=mode==='play'?`${$('strength').selectedOptions[0].textContent.split(' — ')[0]} · local chess engine`:'Screen capture · local recognition';
  $('opponent-tag').textContent=mode==='play'?'BOT':'LIVE';
  $('player-detail').textContent=mode==='screen'?'Confirmed position':$('human-side').value==='both'?'Controlling both sides':`Playing as ${$('human-side').value==='w'?'White':'Black'}`;
  $('undo').disabled=!history.length;$('export-pgn').disabled=!history.length;
  $('play-suggestion').disabled=thinking||!lastResult?.chosen||lastResult.fen!==pos.fen()||status.over;
  renderHistory();renderArrow();
}
function renderHistory(){
  $('move-count').textContent=`${history.length} ${history.length===1?'ply':'plies'}`;
  $('history').replaceChildren();
  if(!history.length){const p=document.createElement('p');p.className='empty-copy';p.textContent='Every game starts with a possibility.';$('history').append(p);return;}
  let row=null;
  history.forEach((entry,n)=>{
    if(!row||entry.turn==='w'){row=document.createElement('div');row.className='history-row';const number=document.createElement('span');number.textContent=`${entry.full}.`;row.append(number);if(entry.turn==='b'){const empty=document.createElement('span');empty.textContent='…';row.append(empty);}$('history').append(row);}
    const move=document.createElement('span');move.textContent=entry.san;if(n===history.length-1)move.className='latest';row.append(move);
  });
  $('history').scrollTop=$('history').scrollHeight;
}
function renderArrow(){
  const line=$('move-arrow'),move=lastResult?.fen===pos.fen()&&(lastResult.chosen?.move||lastResult.lines[0]?.move);
  if(!$('show-arrow').checked||!move||selected!==null){line.style.display='none';return;}
  const m=pos.findMove(move);if(!m){line.style.display='none';return;}
  const from=flipped?63-m.from:m.from,to=flipped?63-m.to:m.to;
  const x1=from%8*100+50,y1=(from>>3)*100+50,x2=to%8*100+50,y2=(to>>3)*100+50;
  const length=Math.hypot(x2-x1,y2-y1);line.setAttribute('x1',x1);line.setAttribute('y1',y1);line.setAttribute('x2',x2-(x2-x1)/length*15);line.setAttribute('y2',y2-(y2-y1)/length*15);line.style.display='';
}
function commit(m,{auto=true}={}){
  cancelEngine();const before=pos.fen(),san=pos.san(m),turn=pos.turn,full=pos.full;
  pos.make(m);history.push({before,san,move:{...m},turn,full});keys.push(pos.key());selected=null;resetAnalysis();render();
  if(auto)scheduleBot();
}
function scheduleBot(){clearTimeout(botTimer);if(botTurn())botTimer=setTimeout(()=>runEngine(true),180);}
$('board').addEventListener('click',event=>{
  const button=event.target.closest('button[data-square]');if(!button)return;const i=Number(button.dataset.square);
  if(mode==='screen'){toast('The shared board is a mirror. Make moves on the original board, or switch to Play the bot.');return;}
  if(thinking&&botTurn()||botTurn()||gameStatus().over)return;
  const options=selected===null?[]:pos.legalMoves().filter(m=>m.from===selected&&m.to===i);
  if(options.length){if(options[0].promotion){promotionMoves=options;$('promotion-choices').replaceChildren();for(const m of options){const b=document.createElement('button');b.setAttribute('aria-label',`Promote to ${m.promotion}`);const img=document.createElement('img');img.src=`/peases/${pos.turn}${m.promotion}.png`;img.alt=m.promotion;b.append(img);b.onclick=()=>{$('promotion-dialog').close();commit(m);};$('promotion-choices').append(b);}$('promotion-dialog').showModal();}else commit(options[0]);return;}
  selected=color(pos.board[i])===pos.turn&&selected!==i?i:null;render();
});
$('cancel-promotion').onclick=()=>$('promotion-dialog').close();
function scoreText(score){if(Math.abs(score)>29000){const n=Math.max(1,Math.ceil((30000-Math.abs(score))/2));return `${score<0?'-':''}M${n}`;}return `${score>=0?'+':''}${(score/100).toFixed(2)}`;}
function renderAnalysis(result,fen,done=false){
  if(fen!==pos.fen())return;
  const line=result.lines[0],move=line&&pos.findMove(line.move);$('best-move').textContent=move?pos.san(move):'—';
  const whiteScore=(result.score||0)*(pos.turn==='w'?1:-1);$('score').textContent=scoreText(whiteScore);
  $('depth').textContent=result.depth;$('nodes').textContent=result.nodes>1000?`${(result.nodes/1000).toFixed(1)}k`:result.nodes;$('elapsed').textContent=`${(result.elapsed/1000).toFixed(2)}s`;
  $('eval-white').style.height=`${Math.max(4,Math.min(96,50+46*Math.tanh(whiteScore/500)))}%`;$('eval-label').textContent=Math.abs(whiteScore)>29000?'M':Math.abs(whiteScore/100).toFixed(1);
  $('variations').replaceChildren();
  result.lines.slice(0,3).forEach((candidate,i)=>{
    const row=document.createElement('div');row.className='variation';const number=document.createElement('span');number.className='number';number.textContent=`0${i+1}`;
    const p=new Position(fen),tokens=[];for(const text of candidate.pv||[candidate.move]){const m=p.findMove(text);if(!m)break;tokens.push(p.san(m));p.make(m);}
    const name=document.createElement('strong');name.textContent=tokens.shift()||candidate.move;const pv=document.createElement('span');pv.className='line';pv.textContent=tokens.join(' ');const score=document.createElement('span');score.className='value';score.textContent=scoreText(candidate.score*(pos.turn==='w'?1:-1));row.append(number,name,pv,score);$('variations').append(row);
  });
  if(done){lastResult={...result,fen};const chosen=result.chosen&&pos.findMove(result.chosen.move);$('engine-description').textContent=chosen?`Bot choice: ${pos.san(chosen)}${result.chosen.varied?' · personality variation':' · top candidate'}. Evaluation is from White’s perspective.`:'No legal moves in this position.';render();}
  else $('engine-description').textContent=`Searching locally · completed depth ${result.depth}.`;
}
function runEngine(autoMove=false){
  cancelEngine();if(gameStatus().over){toast(gameStatus().text);return;}
  const fen=pos.fen(),token=generation,p=preferences();thinking=true;selected=null;lastResult=null;render();
  $('engine-state').textContent='THINKING';$('engine-state').classList.add('thinking');$('analyse').disabled=true;$('play-suggestion').disabled=true;
  worker=new Worker('/engine-worker.mjs',{type:'module'});
  worker.onmessage=({data})=>{
    if(token!==generation||fen!==pos.fen())return;
    if(data.type==='error'){cancelEngine();render();toast(`Engine error: ${data.message}`);return;}
    if(data.type==='progress'){renderAnalysis(data,fen);return;}
    if(data.type==='result'){
      worker?.terminate();worker=null;thinking=false;$('engine-state').textContent='READY';$('engine-state').classList.remove('thinking');$('analyse').disabled=false;renderAnalysis(data,fen,true);
      if(autoMove&&botTurn()&&data.chosen){const m=pos.findMove(data.chosen.move);if(m)botTimer=setTimeout(()=>{if(token===generation&&fen===pos.fen())commit(m);},250);}
    }
  };
  worker.onerror=()=>{if(token!==generation)return;cancelEngine();render();toast('The engine could not start. Reload the page and try again.');};
  worker.postMessage({fen,...p,maxDepth:{casual:2,club:3,tough:5,full:8}[p.strength],history:keys});
}
$('analyse').onclick=()=>runEngine(false);
$('play-suggestion').onclick=()=>{if(lastResult?.fen!==pos.fen())return;const m=pos.findMove(lastResult.chosen?.move);if(m)commit(m,{auto:mode==='play'});};
$('undo').onclick=()=>{cancelEngine();if(!history.length)return;let entry=history.pop();keys.pop();pos=new Position(entry.before);if(mode==='play'&&$('human-side').value!=='both'&&pos.turn!==$('human-side').value&&history.length){entry=history.pop();keys.pop();pos=new Position(entry.before);}selected=null;resetAnalysis();render();};
function loadPosition(fen){const next=new Position(fen);cancelEngine();pos=next;rootFen=fen;history=[];keys=[pos.key()];selected=null;resetAnalysis();render();}
$('load-fen').onclick=()=>{try{loadPosition($('fen-input').value);toast('Position loaded.');scheduleBot();}catch(error){toast(error.message);}};
$('copy-fen').onclick=async()=>{try{await navigator.clipboard.writeText(pos.fen());toast('FEN copied.');}catch{toast('Select and copy the FEN from the position editor.');}};
$('new-game').onclick=()=>{loadPosition(START);if(mode==='play')flipped=$('human-side').value==='b';render();scheduleBot();};
$('flip-board').onclick=()=>{flipped=!flipped;render();};
$('show-arrow').onchange=()=>{savePreferences();renderArrow();};
$('mistakes').oninput=()=>{$('mistakes-value').textContent=$('mistakes').value+'%';savePreferences();};
for(const id of ['strength','think-time','human-side'])$(id).onchange=()=>{cancelEngine();if(id==='strength'&&$('strength').value==='full'){$('mistakes').value=0;$('mistakes-value').textContent='0%';}savePreferences();if(id==='human-side')flipped=$('human-side').value==='b';resetAnalysis();render();scheduleBot();};
$('export-pgn').onclick=()=>{
  const status=gameStatus(),result=status.over?(status.text.startsWith('White wins')?'1-0':status.text.startsWith('Black wins')?'0-1':'1/2-1/2'):'*';
  const date=new Date().toLocaleDateString('en-CA').replaceAll('-','.');
  const headers=['[Event "Knightshift local practice"]',`[Date "${date}"]`,`[White "${$('human-side').value==='b'?'Knightshift Bot':'Local player'}"]`,`[Black "${$('human-side').value==='w'?'Knightshift Bot':'Local player'}"]`,`[Result "${result}"]`];if(rootFen!==START)headers.push('[SetUp "1"]',`[FEN "${rootFen}"]`);
  let text='';for(const entry of history)text+=(entry.turn==='w'?`${entry.full}. `:!text?`${entry.full}... `:'')+entry.san+' ';
  const blob=new Blob([headers.join('\n')+'\n\n'+text+result+'\n'],{type:'application/x-chess-pgn'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='knightshift-game.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function setMode(next){
  if(next===mode)return;cancelEngine();mode=next;selected=null;resetAnalysis();
  $('nav-play').classList.toggle('active',mode==='play');$('nav-screen').classList.toggle('active',mode==='screen');$('capture-toolbar').classList.toggle('hidden',mode!=='screen');$('recognition').classList.toggle('hidden',mode!=='screen');
  $('crumb').textContent=mode==='play'?'Play the bot':'Shared board';$('page-title').replaceChildren(document.createTextNode(mode==='play'?'Meet your next opponent':'Bring your board into focus'));const dot=document.createElement('span');dot.textContent='.';$('page-title').append(dot);
  $('page-subtitle').textContent=mode==='play'?'Set the personality. Take a seat. See how far you get.':'Share a board. See the position. Let the local engine think.';
  $('play-suggestion').classList.toggle('hidden',mode==='screen');
  if(mode==='play')stopSharing(false);render();if(mode==='play')scheduleBot();
}
$('nav-play').onclick=()=>setMode('play');$('nav-screen').onclick=()=>setMode('screen');

function dimensions(){return source?{width:source.videoWidth||source.naturalWidth||source.width,height:source.videoHeight||source.naturalHeight||source.height}:null;}
function stopSharing(notify=true){
  clearInterval(scanTimer);scanTimer=null;const old=stream;stream=null;old?.getTracks().forEach(t=>{t.onended=null;t.stop();});source=null;crop=null;detected=null;sourceSize=null;captureConfirmed=false;$('capture-video').srcObject=null;
  $('select-board').disabled=true;$('stop-share').disabled=true;$('scan-now').disabled=true;$('confirm-detection').disabled=true;$('capture-dot').classList.remove('live');$('capture-status').textContent='No screen shared';$('capture-help').textContent='Share a window, then drag around the 8 × 8 board. Neo pieces work best.';$('recognition-title').textContent='Waiting for a board';$('recognition-description').textContent='Share a window or upload a screenshot, then select the board.';$('crop-preview').getContext('2d').clearRect(0,0,256,256);
  if(notify)toast('Screen sharing stopped.');
}
$('stop-share').onclick=()=>stopSharing();
function captureProblem(){
  if(!window.isSecureContext)return 'Live screen sharing requires a trusted HTTPS link. The HTTP local-IP link supports playing and screenshot uploads, but cannot capture your screen.';
  if(!navigator.mediaDevices?.getDisplayMedia)return 'This browser does not provide screen capture. On iPhone, try Safari on a supported iOS version. You can upload a board screenshot here instead.';
  return null;
}
const captureIssue=captureProblem();
if(captureIssue){$('capture-help').textContent=captureIssue;$('share-screen').title=captureIssue;}
$('share-screen').onclick=async()=>{
  const problem=captureProblem();if(problem){$('capture-help').textContent=problem;toast(problem);return;}
  let next;
  try{next=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});}
  catch(error){toast(error.name==='NotAllowedError'?'Screen sharing was cancelled or denied. You can try again.':`Could not share the screen: ${error.message}`);return;}
  stopSharing(false);stream=next;source=$('capture-video');source.srcObject=stream;
  try{await source.play();}catch{stopSharing(false);toast('The shared video could not start. Please try again.');return;}
  stream.getVideoTracks()[0].onended=()=>stopSharing();
  $('capture-status').textContent=stream.getVideoTracks()[0].label||'Screen connected';$('capture-dot').classList.add('live');$('select-board').disabled=false;$('stop-share').disabled=false;$('capture-help').textContent='Connected. Select the board area; keep the original window visible and its size stable.';
  openSelection();
};
$('upload-image').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;if(file.size>15*1024*1024){toast('Choose an image smaller than 15 MB.');return;}
  const url=URL.createObjectURL(file),img=new Image();img.src=url;
  try{await img.decode();if(img.naturalWidth*img.naturalHeight>40000000)throw new Error('Image is too large. Use a smaller screenshot.');stopSharing(false);source=img;$('capture-status').textContent=file.name;$('select-board').disabled=false;$('stop-share').disabled=false;$('capture-help').textContent='Screenshot loaded locally. Select the board area.';openSelection();}catch(error){toast(error.message||'Could not read this image.');}finally{URL.revokeObjectURL(url);}
};
let selectionImage=null;
function openSelection(){
  const dim=dimensions();if(!dim?.width)return;const canvas=$('selection-canvas'),scale=Math.min(1,1200/dim.width,750/dim.height);canvas.width=Math.round(dim.width*scale);canvas.height=Math.round(dim.height*scale);
  selectionImage=document.createElement('canvas');selectionImage.width=canvas.width;selectionImage.height=canvas.height;selectionImage.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);selectionRect=null;selectionStart=null;$('apply-selection').disabled=true;$('selection-size').textContent='No board selected';drawSelection();$('selection-dialog').showModal();
}
function drawSelection(){const canvas=$('selection-canvas'),ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(selectionImage,0,0);ctx.fillStyle='#0008';ctx.fillRect(0,0,canvas.width,canvas.height);if(selectionRect){const {x,y,width,height}=selectionRect;ctx.drawImage(selectionImage,x,y,width,height,x,y,width,height);ctx.strokeStyle='#d9f778';ctx.lineWidth=2;ctx.strokeRect(x,y,width,height);ctx.lineWidth=.5;ctx.strokeStyle='#d9f77877';for(let i=1;i<8;i++){ctx.beginPath();ctx.moveTo(x+i*width/8,y);ctx.lineTo(x+i*width/8,y+height);ctx.moveTo(x,y+i*height/8);ctx.lineTo(x+width,y+i*height/8);ctx.stroke();}}}
function pointerPoint(event){const c=$('selection-canvas'),r=c.getBoundingClientRect();return {x:Math.max(0,Math.min(c.width,(event.clientX-r.left)*c.width/r.width)),y:Math.max(0,Math.min(c.height,(event.clientY-r.top)*c.height/r.height))};}
$('selection-canvas').onpointerdown=event=>{selectionStart=pointerPoint(event);$('selection-canvas').setPointerCapture(event.pointerId);};
$('selection-canvas').onpointermove=event=>{if(!selectionStart)return;const end=pointerPoint(event),dx=end.x-selectionStart.x,dy=end.y-selectionStart.y,size=Math.min(Math.abs(dx),Math.abs(dy));selectionRect={x:dx<0?selectionStart.x-size:selectionStart.x,y:dy<0?selectionStart.y-size:selectionStart.y,width:size,height:size};drawSelection();const px=Math.round(size*dimensions().width/$('selection-canvas').width);$('selection-size').textContent=`${px} × ${px} pixels`;$('apply-selection').disabled=px<120;};
$('selection-canvas').onpointerup=()=>{selectionStart=null;};$('selection-canvas').onpointercancel=()=>{selectionStart=null;};
$('select-board').onclick=openSelection;$('close-selection').onclick=()=>$('selection-dialog').close();
$('apply-selection').onclick=async()=>{
  if(!selectionRect)return;const dim=dimensions(),canvas=$('selection-canvas');crop={x:selectionRect.x*dim.width/canvas.width,y:selectionRect.y*dim.height/canvas.height,width:selectionRect.width*dim.width/canvas.width,height:selectionRect.height*dim.height/canvas.height};sourceSize=dim;stablePlacement='';stableCount=0;detected=null;captureConfirmed=false;$('confirm-detection').disabled=true;$('selection-dialog').close();$('scan-now').disabled=false;$('recognition-title').textContent='Reading selected board…';
  clearInterval(scanTimer);scanTimer=setInterval(()=>scanBoard(),900);await scanBoard(true);
};
async function scanBoard(force=false){
  if(!source||!crop||scanBusy||mode!=='screen')return;scanBusy=true;
  try{
    const dim=dimensions();if(dim.width!==sourceSize.width||dim.height!==sourceSize.height){clearInterval(scanTimer);crop=null;$('scan-now').disabled=true;$('confirm-detection').disabled=true;$('recognition-title').textContent='Shared surface changed size';$('recognition-description').textContent='Select the board area again to align its squares.';return;}
    const currentSource=source,currentCrop=crop;
    templates ||= await loadTemplates();if(source!==currentSource||crop!==currentCrop)return;
    const result=readBoard(source,crop,templates,$('capture-orientation').value==='b');
    const ctx=$('crop-preview').getContext('2d');ctx.drawImage(source,crop.x,crop.y,crop.width,crop.height,0,0,256,256);
    const boardPlacement=placement(result.board);if(boardPlacement===stablePlacement)stableCount++;else {stablePlacement=boardPlacement;stableCount=1;}
    detected={...result,placement:boardPlacement};
    const kings=result.board.filter(p=>p==='K').length===1&&result.board.filter(p=>p==='k').length===1;
    $('recognition-title').textContent=`${Math.round(result.confidence*100)}% match · ${result.uncertain.length} uncertain squares`;
    $('confirm-detection').disabled=!kings||result.uncertain.length>8;
    if(!kings){$('recognition-description').textContent='Could not find both kings. Check the crop, board orientation, and Neo piece theme.';return;}
    if(result.uncertain.length){$('recognition-description').textContent=`Check ${result.uncertain.map(square).join(', ')}. Automatic updates are paused until the frame is clear.`;return;}
    if(!force&&stableCount<2){$('recognition-description').textContent='Waiting for the board to settle…';return;}
    if(!captureConfirmed){$('recognition-description').textContent='Board read. Set whose turn it is and confirm the detected position to begin.';return;}
    if(boardPlacement===pos.placement()){$('recognition-description').textContent='Board matches the confirmed position. Watching for the next legal move.';return;}
    const matches=pos.legalMoves().filter(m=>{const undo=pos.make(m),matches=pos.placement()===boardPlacement;pos.unmake(undo);return matches;});
    if(matches.length===1){commit(matches[0],{auto:false});$('recognition-description').textContent='Legal move detected. Position updated; analysing locally.';if(!gameStatus().over)runEngine(false);return;}
    $('recognition-description').textContent='New position detected. Set whose turn it is, then confirm it below. Castling and en passant can be edited in FEN.';
  }catch(error){$('recognition-description').textContent=`Could not read the board: ${error.message}`;}
  finally{scanBusy=false;}
}
$('scan-now').onclick=()=>scanBoard(true);
$('capture-orientation').onchange=()=>{stablePlacement='';stableCount=0;detected=null;captureConfirmed=false;$('confirm-detection').disabled=true;scanBoard(true);};
$('confirm-detection').onclick=()=>{
  if(!detected)return;try{
    const turn=$('capture-turn').value,isStart=detected.placement===START.split(' ')[0];const fen=`${detected.placement} ${turn} ${isStart?'KQkq':'-'} - 0 1`;
    loadPosition(fen);captureConfirmed=true;toast('Detected position confirmed. Review the board and FEN before using the analysis.');if(!gameStatus().over)runEngine(false);
  }catch(error){toast(error.message);}
};
window.addEventListener('beforeunload',()=>{worker?.terminate();stream?.getTracks().forEach(t=>t.stop());});
$('mistakes-value').textContent=$('mistakes').value+'%';flipped=$('human-side').value==='b';resetAnalysis();render();scheduleBot();
