"use strict";
const $ = id => document.getElementById(id);
const symbols={p:"♟︎",n:"♞︎",b:"♝︎",r:"♜︎",q:"♛︎",k:"♚︎"};
const files="abcdefgh";
let state=null,hints=[],feedback=null,reviews=[],selected=null,arrow=null,flipped=false,busy=false,retryAction=null;
let settings={color:"white",level:"starter",hints:true};
let promotionMoves=[];
let focusMode=false, reviewPosition=null, reviewing=false, hintIndex=-1;
let pendingView=null, coachEpoch=0, coachPending=0, gameEpoch=0;
const pieceShapes={
 p:`<circle cx="50" cy="23" r="12"/><path d="M40 34Q33 40 40 45H44Q42 57 31 65L26 78H74L69 65Q58 57 56 45H60Q67 40 60 34Z"/>`,
 n:`<path d="M27 78Q25 62 40 52L47 44 35 48 27 43 19 44 15 37 31 21 40 9 47 18Q70 17 77 40Q82 57 72 78Z"/><path class="detail" d="M49 25Q66 32 65 47M25 36L29 34"/><circle class="detail-fill" cx="40" cy="29" r="2.5"/>`,
 b:`<path d="M50 8C36 19 28 30 28 42Q28 55 41 60L35 68 29 78H71L65 68 59 60Q72 55 72 42C72 30 64 19 50 8Z"/><circle cx="50" cy="10" r="6"/><path class="detail" d="M55 22L44 42"/><path class="detail" d="M39 62H61"/>`,
 r:`<path d="M22 15H36V26H43V15H57V26H64V15H78V35L68 43 64 66 74 78H26L36 66 32 43 22 35Z"/><path class="detail" d="M32 43H68M36 65H64M25 34H75"/>`,
 q:`<path d="M19 25L35 43 37 17 50 40 63 17 65 43 81 25 70 58 65 68 73 78H27L35 68 30 58Z"/><circle cx="18" cy="21" r="6"/><circle cx="37" cy="13" r="6"/><circle cx="50" cy="10" r="6"/><circle cx="63" cy="13" r="6"/><circle cx="82" cy="21" r="6"/><path class="detail" d="M31 57H69M35 67H65"/>`,
 k:`<path d="M46 7H54V17H65V25H54V36H46V25H35V17H46Z"/><path d="M50 40Q35 21 23 35Q10 49 31 62L36 68 27 78H73L64 68 69 62Q90 49 77 35Q65 21 50 40Z"/><path class="detail" d="M50 41V61M36 67H64"/><path class="detail" d="M31 43Q39 40 44 50M69 43Q61 40 56 50"/>`
};
function makePiece(piece){const el=document.createElementNS("http://www.w3.org/2000/svg","svg");el.setAttribute("viewBox","0 0 100 100");el.setAttribute("class","piece-art "+(piece===piece.toUpperCase()?"white":"black"));el.setAttribute("aria-hidden","true");el.innerHTML=pieceShapes[piece.toLowerCase()]+`<path d="M27 77H73Q80 77 80 86V91H20V86Q20 77 27 77Z"/><path class="detail" d="M24 85H76"/>`;return el;}
const STORE="chess-academy-v1";
function restore(){
  try{
    const s=JSON.parse(localStorage.getItem(STORE)||"null");
    if(s && Array.isArray(s.history)){
      settings={color:s.settings?.color==="black"?"black":"white",level:["starter","beginner","improving","challenge"].includes(s.settings?.level)?s.settings.level:"starter",hints:s.settings?.hints!==false};
      reviews=Array.isArray(s.reviews)?s.reviews:[];feedback=reviews.at(-1)||null;
      flipped=settings.color==="black";return s.history;
    }
  }catch{}
  return [];
}
function save(){try{localStorage.setItem(STORE,JSON.stringify({history:state?.history||[],settings,reviews}));}catch{}}
function text(el,value){el.textContent=value;}
function node(tag,cls,content){const e=document.createElement(tag);if(cls)e.className=cls;if(content!==undefined)e.textContent=content;return e;}
function status(msg,error=false){text($("status"),msg);$("status").classList.toggle("error",error);}
function score(l){if(!l)return "—";if(l.mate!==null)return (l.mate<0?"−":"+")+"M"+Math.abs(l.mate);return (l.cp>=0?"+":"")+(l.cp/100).toFixed(2);}
function canMove(){return state&&!busy&&!reviewing&&!reviewPosition&&!state.result&&state.turn===settings.color;}
function coords(sq){const x=files.indexOf(sq[0]), y=8-Number(sq[1]);return flipped?[7-x,7-y]:[x,y];}
function drawArrow(){
  const g=$("arrow-layer");g.replaceChildren();
  if(!arrow)return;
  const a=coords(arrow.from),b=coords(arrow.to);
  const line=document.createElementNS("http://www.w3.org/2000/svg","line");
  line.setAttribute("x1",a[0]*100+50);line.setAttribute("y1",a[1]*100+50);
  line.setAttribute("x2",b[0]*100+50);line.setAttribute("y2",b[1]*100+50);
  line.setAttribute("stroke","#e9d47e");line.setAttribute("stroke-width","18");line.setAttribute("stroke-linecap","round");line.setAttribute("opacity",".92");line.setAttribute("marker-end","url(#head)");g.append(line);
}
function drawBoard(){
  const board=$("board");board.replaceChildren();
  const view=reviewPosition||pendingView||state;
  const last=view?.history.at(-1)||"";
  for(let row=0;row<8;row++){
    for(let col=0;col<8;col++){
      const f=flipped?7-col:col,r=flipped?row+1:8-row,sq=files[f]+r;
      const piece=view?.pieces[sq];
      const b=node("button","sq "+((row+col)%2?"dark":"light"));
      b.type="button";b.dataset.square=sq;b.setAttribute("role","gridcell");
      b.setAttribute("aria-label",sq+(piece?" "+(piece===piece.toUpperCase()?"white ":"black ")+({p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"}[piece.toLowerCase()]):" empty"));
      if(last.slice(0,2)===sq||last.slice(2,4)===sq)b.classList.add("last");
      if(view?.check===sq)b.classList.add("checked");
      if(selected===sq)b.classList.add("selected");
      const target=selected&&state?.legal.some(m=>m.from===selected&&m.to===sq);
      if(target)b.classList.add("target",...(piece?["capture"]:[]));
      if(piece)b.append(makePiece(piece));
      if(col===0)b.append(node("span","coord rank",r));
      if(row===7)b.append(node("span","coord file",files[f]));
      b.addEventListener("click",()=>selectSquare(sq));
      if(piece&&canMove()&&state.legal.some(m=>m.from===sq)){
        b.draggable=true;
        b.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",sq);e.dataTransfer.effectAllowed="move";});
      }
      b.addEventListener("dragover",e=>{if(canMove())e.preventDefault();});
      b.addEventListener("drop",e=>{e.preventDefault();if(!canMove())return;selected=e.dataTransfer.getData("text/plain");selectSquare(sq);});
      board.append(b);
    }
  }
  drawArrow();
}
function selectSquare(sq){
  if(!canMove())return;
  const matches=selected?state.legal.filter(m=>m.from===selected&&m.to===sq):[];
  if(matches.length>1){promotionMoves=matches;const box=$("promotion-options");box.replaceChildren();for(const m of matches){const b=node("button","",symbols[m.promotion]);b.setAttribute("aria-label","Promote to "+({q:"queen",r:"rook",b:"bishop",n:"knight"}[m.promotion]));b.onclick=()=>{$("promotion").close();play(m);};box.append(b);}$("promotion").showModal();return;}
  if(matches.length===1){play(matches[0]);return;}
  selected=selected===sq?null:state.legal.some(m=>m.from===sq)?sq:null;drawBoard();
}
function showArrow(m){
  if(!canMove())return;
  arrow=m;drawArrow();
  const v=$("variation");v.hidden=false;text(v,m.line?"Possible continuation: "+m.line:"Legal move: "+m.san);
  renderHints();renderFocus();
}
function renderHints(){
  const container=$("hints");container.replaceChildren();
  if(!settings.hints){container.append(node("p","muted","Hints are hidden. Trust your own calculation."));return;}
  if(!hints.length){container.append(node("p","muted",state?.result?"Game finished.":"Suggestions will appear when the coach is ready."));return;}
  hints.forEach((m,i)=>{
    const b=node("button","hint"+(arrow?.uci===m.uci?" chosen":""));
    b.append(node("span","num","0"+(i+1)));
    const label=node("span");label.append(node("strong","",m.san),node("small","",m.piece+" · "+m.from+" → "+m.to));b.append(label,node("span","score",score(m)));b.onclick=()=>showArrow(m);b.disabled=!canMove();container.append(b);
  });
}
function renderFeedback(){
  const c=$("feedback-content");c.replaceChildren();
  const card=c.parentElement;
  if(!feedback){card.removeAttribute("data-grade");c.append(node("h2","","Every move is a lesson."),node("p","","Choose a piece and make your own decision. Your coach will compare it with Stockfish's best move."));return;}
  card.dataset.grade=feedback.label;
  c.append(node("h2","review-title",feedback.label+" · "+feedback.played.san),node("p","",feedback.message));
  const row=node("div","comparison");row.append(node("span","","You: "+feedback.played.san));
  if(feedback.best)row.append(node("span","","Best: "+feedback.best.san),node("span","","Est. loss: "+(feedback.loss/100).toFixed(2)));
  c.append(row);
  if(feedback.best?.line)c.append(node("p","muted","Suggested continuation from your previous position: "+feedback.best.line));
  if(feedback.alternatives?.length)c.append(node("p","muted","Other engine candidates: "+feedback.alternatives.map(m=>m.san+" ("+score(m)+")").join(" · ")));
}
function renderFocus(){
  const view=reviewPosition||state, ply=view?.history.length||0;
  let title="White to move", msg="Choose a move or tap Hint for a suggestion.";
  if(reviewing){title="Loading position…";msg="Reviewing your game.";}
  else if(busy){title=pendingView?"Move played · "+pendingView.san.at(-1):"Stockfish is thinking…";msg=pendingView?"Your move is on the board. Waiting for the opponent.":"Preparing the position.";}
  else if(reviewPosition){title="Move "+ply+" of "+state.history.length;msg=(view.san.at(-1)||"Starting position")+". Tap Forward to return to the live game.";}
  else if(state?.result){title="Game over · "+state.result;msg=state.reason+(feedback?" · "+feedback.message:"");}
  else if(arrow){title="Try "+arrow.san;msg=arrow.line?"Possible line: "+arrow.line:"Move your "+arrow.piece+" from "+arrow.from+" to "+arrow.to+".";}
  else if(coachPending){title=(state?.turn==="black"?"Black":"White")+" to move";msg="Your coach is reviewing the last move. You can keep playing.";} 
  else if(feedback){title=feedback.label+" · "+feedback.played.san;msg=feedback.message+(feedback.best&&feedback.best.uci!==feedback.played.uci?" Best: "+feedback.best.san+".":"")+" "+(state?.turn==="black"?"Black":"White")+" to move.";}
  else if(state){title=(state.turn==="black"?"Black":"White")+" to move";}
  text($("coach-title"),title);text($("coach-message"),msg);
  $("focus-hint").disabled=!canMove();
  $("focus-back").disabled=!state||busy||reviewing||ply<=0;
  $("focus-forward").disabled=!state||busy||reviewing||!reviewPosition;
}
function setFocus(on){
  focusMode=on;document.body.classList.toggle("focus-mode",on);
  $("focus-toggle").setAttribute("aria-pressed",String(on));
  text($("focus-toggle"),on?"✕ Exit training":"⛶ Training board");
  try{localStorage.setItem("chess-academy-focus",on?"1":"0");}catch{}
  renderFocus();
}
async function browsePly(delta){
  if(!state||busy||reviewing)return;
  const ply=(reviewPosition||state).history.length+delta;
  if(ply<0||ply>state.history.length)return;
  arrow=null;selected=null;$("variation").hidden=true;
  if(ply===state.history.length){reviewPosition=null;render();return;}
  reviewing=true;render();
  try{
    const r=await fetch("/api/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({history:state.history.slice(0,ply)})});
    const data=await r.json();if(!r.ok)throw Error(data.error||"Review failed.");
    reviewPosition=data.position;
  }catch(e){status(e.message,true);}
  finally{reviewing=false;render();}
}
function render(){
  drawBoard();renderHints();renderFeedback();renderFocus();
  const label=$("eval-label"), top=hints[0];
  if(top&&settings.hints){
    const cp=state.turn==="white"?top.cp:-top.cp;
    $("eval-white").style.height=(50+48*Math.tanh(cp/500))+"%";
    text(label,top.mate!==null?(cp>=0?"+":"−")+"M"+Math.abs(top.mate):(cp>=0?"+":"")+(cp/100).toFixed(1));
  }else{$("eval-white").style.height="50%";text(label,"—");}
  const playerTurn=state?.turn===settings.color&&!state?.result;
  text($("human-turn"),state?.result?"Finished":playerTurn?"Your move":"Waiting");$("human-turn").classList.toggle("active",!!playerTurn);
  text($("bot-turn"),state?.result?"Finished":busy?"Thinking…":playerTurn?"Waiting":"Bot turn");$("bot-turn").classList.toggle("active",!playerTurn&&!state?.result);
  text($("player-color"),settings.color[0].toUpperCase()+settings.color.slice(1)+" · learner");
  text($("bot-level"),settings.level[0].toUpperCase()+settings.level.slice(1)+" · practice");
  $("new").disabled=busy;$("undo").disabled=busy||!state||state.history.length<(settings.color==="white"?2:3);
  $("hints-toggle").disabled=busy;$("level").disabled=busy;$("color").disabled=busy;$("pgn").disabled=!state;
  text($("opening-name"),state?.opening.name||"Starting position");const book=$("book");book.replaceChildren();
  for(const san of state?.opening.moves||[]){const m=state.legal.find(v=>v.san===san);if(m){const b=node("button","",san);b.onclick=()=>showArrow(m);b.disabled=!canMove();book.append(b);}}
  if(!book.children.length)book.append(node("span","muted","No curated continuation for this position."));
  const legal=$("legal-list");legal.replaceChildren();text($("legal-count"),"("+ (state?.legal.length||0)+")");
  for(const m of state?.legal||[]){const b=node("button","",m.san);b.onclick=()=>showArrow(m);b.disabled=!canMove();legal.append(b);}
  const hist=$("history");hist.replaceChildren();const sans=state?.san||[];
  for(let i=0;i<sans.length;i+=2){const row=node("div","move-row");row.append(node("span","",Math.floor(i/2)+1+"."),node("span","",sans[i]),node("span","",sans[i+1]||""));hist.append(row);}
  hist.scrollTop=hist.scrollHeight;text($("move-count"),Math.ceil(sans.length/2)+" moves");
  const scored=reviews.filter(r=>typeof r.loss==="number");text($("accuracy"),scored.length?(scored.reduce((n,r)=>n+r.loss,0)/scored.length/100).toFixed(2):"—");text($("best-count"),reviews.filter(r=>r.label==="Best move").length);text($("reviewed"),reviews.length);
}
async function requestGame(path,body,apply){
  if(busy||reviewing)return;
  gameEpoch++;coachEpoch++;coachPending=0;pendingView=null;reviewPosition=null;hintIndex=-1;busy=true;selected=null;arrow=null;$("variation").hidden=true;$("retry").hidden=true;retryAction=null;
  status(path==="/api/move"?"Reviewing your move and waiting for Stockfish…":"Preparing your position…");render();
  try{
    const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout?AbortSignal.timeout(25000):undefined});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Request failed.");
    state=data.position;hints=data.hints||[];apply(data);save();
    status(state.result?"Game over · "+state.result+" · "+state.reason:(state.check?"You are in check. ":"")+"Your turn — choose a move.");
  }catch(e){status(e.message||"Connection problem. Please try again.",true);retryAction=()=>requestGame(path,body,apply);$("retry").hidden=false;}
  finally{busy=false;render();}
}
function payload(history){return {history,color:settings.color,level:settings.level,hints:settings.hints};}
function load(history,apply=()=>{}){return requestGame("/api/position",payload(history),apply);}
// The server's legal-move list authorizes this local visual preview.
function previewMove(before,m){
  const pieces={...before.pieces},p=pieces[m.from],color=p===p.toUpperCase()?"white":"black";
  delete pieces[m.from];
  if(p.toLowerCase()==="p" && m.from[0]!==m.to[0] && !pieces[m.to]){
    delete pieces[m.to[0]+m.from[1]]; // en passant
  }
  if(p.toLowerCase()==="k" && Math.abs(files.indexOf(m.from[0])-files.indexOf(m.to[0]))===2){
    const rank=m.from[1],short=m.to[0]==="g";
    const rookFrom=(short?"h":"a")+rank,rookTo=(short?"f":"d")+rank;
    pieces[rookTo]=pieces[rookFrom];delete pieces[rookFrom];
  }
  pieces[m.to]=m.promotion?(color==="white"?m.promotion.toUpperCase():m.promotion):p;
  return {...before,pieces,history:[...before.history,m.uci],san:[...before.san,m.san],turn:color==="white"?"black":"white",legal:[],check:null};
}
async function jsonPost(path,body){
  const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(25000):undefined});
  const data=await r.json();if(!r.ok)throw Error(data.error||"Request failed.");
  return data;
}
async function backgroundCoach(before,m,after,epoch,sequence){
  try{
    const data=await jsonPost("/api/coach",{...payload(before.history),move:m.uci,after:after.history});
    if(epoch!==gameEpoch)return;
    const review={...data.feedback,ply:after.history.length};
    if(!reviews.some(r=>r.ply===review.ply))reviews.push(review);
    reviews.sort((a,b)=>a.ply-b.ply);
    feedback=reviews.at(-1)||null;
    if(sequence===coachEpoch && state?.history.join(" ")===after.history.join(" ") && settings.hints)hints=data.hints||[];
    save();
  }catch(e){
    if(epoch===gameEpoch && sequence===coachEpoch && !busy)status("Move saved. Coach analysis unavailable; keep playing.",true);
  }finally{
    if(epoch===gameEpoch){
      if(sequence===coachEpoch)coachPending=0;
      if(!busy)render();
    }
  }
}
async function play(m){
  if(!canMove())return;
  const before=state,epoch=gameEpoch,sequence=++coachEpoch;
  busy=true;coachPending=sequence;selected=null;arrow=null;hintIndex=-1;retryAction=null;
  $("retry").hidden=true;$("variation").hidden=true;
  pendingView=previewMove(before,m);
  status("Move played · waiting for Stockfish…");
  // Paint the player's move before starting any network work.
  drawBoard();renderFocus();$("new").disabled=true;$("undo").disabled=true;
  $("hints-toggle").disabled=true;
  try{
    const data=await jsonPost("/api/turn",{...payload(before.history),move:m.uci});
    state=data.position;pendingView=null;hints=[];busy=false;save();
    status(state.result?"Game over · "+state.result+" · "+state.reason:"Your turn · coach is analyzing.");
    render();
    void backgroundCoach(before,m,state,epoch,sequence);
  }catch(e){
    pendingView=null;busy=false;coachPending=0;
    status("Move not confirmed. "+e.message,true);
    retryAction=()=>play(m);$("retry").hidden=false;render();
  }
}
$("new").onclick=()=>{
  if(busy)return;
  if(state?.history.length&&!confirm("Start a new game? Your current game will be replaced."))return;
  const next={...settings,color:$("color").value,level:$("level").value};
  requestGame("/api/position",{history:[],...next},()=>{settings=next;flipped=settings.color==="black";reviews=[];feedback=null;});
};
$("undo").onclick=()=>{if(!state||busy)return;const history=state.history.slice(0,-(state.result&&state.history.length%2===(settings.color==="white"?1:0)?1:2));load(history,()=>{reviews=reviews.filter(r=>r.ply<=history.length);feedback=reviews.at(-1)||null;});};
$("flip").onclick=()=>{flipped=!flipped;drawBoard();};
$("retry").onclick=()=>retryAction?.();
$("clear-arrow").onclick=()=>{arrow=null;hintIndex=-1;$("variation").hidden=true;drawArrow();renderHints();renderFocus();};
$("hints-toggle").onchange=async()=>{
  settings.hints=$("hints-toggle").checked;arrow=null;$("variation").hidden=true;save();render();
  if(settings.hints&&canMove()&&!hints.length&&!coachPending){
    const key=state.history.join(" ");
    try{const d=await jsonPost("/api/position",payload(state.history));if(canMove()&&state.history.join(" ")===key){hints=d.hints||[];render();}}
    catch(e){status(e.message,true);}
  }
};
$("cancel-promotion").onclick=()=>$("promotion").close();
$("pgn").onclick=()=>{
  if(!state)return;const moves=[];for(let i=0;i<state.san.length;i+=2)moves.push((i/2+1)+". "+state.san.slice(i,i+2).join(" "));
  const result=state.result||"*",pgn='[Event "Chess Academy Practice"]\n[White "'+(settings.color==="white"?"Learner":"Stockfish")+'"]\n[Black "'+(settings.color==="black"?"Learner":"Stockfish")+'"]\n[Result "'+result+'"]\n\n'+moves.join(" ")+" "+result+"\n";
  const url=URL.createObjectURL(new Blob([pgn],{type:"application/x-chess-pgn"}));const a=document.createElement("a");a.href=url;a.download="chess-academy.pgn";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$("focus-toggle").onclick=()=>setFocus(!focusMode);
$("focus-back").onclick=()=>browsePly(-1);
$("focus-forward").onclick=()=>browsePly(1);
$("focus-flip").onclick=()=>$("flip").click();
$("focus-hint").onclick=async()=>{
  if(!canMove())return;
  if(!settings.hints){settings.hints=true;$("hints-toggle").checked=true;}
  if(!hints.length){
    if(coachPending){text($("coach-message"),"The coach is preparing hints. You can still make a move.");return;}
    const key=state.history.join(" ");
    try{const data=await jsonPost("/api/position",payload(state.history));if(canMove()&&state.history.join(" ")===key){hints=data.hints||[];renderHints();}}
    catch(e){status(e.message,true);}
  }
  if(canMove()&&hints.length){hintIndex=(hintIndex+1)%hints.length;showArrow(hints[hintIndex]);}
};
try{setFocus(localStorage.getItem("chess-academy-focus")==="1");}catch{}
const previous=restore();$("color").value=settings.color;$("level").value=settings.level;$("hints-toggle").checked=settings.hints;
render();load(previous);
