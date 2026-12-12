"use strict";
const $ = id => document.getElementById(id);
const symbols={p:"♟︎",n:"♞︎",b:"♝︎",r:"♜︎",q:"♛︎",k:"♚︎"};
const files="abcdefgh";
let state=null,hints=[],feedback=null,reviews=[],selected=null,arrow=null,flipped=false,busy=false,retryAction=null;
let settings={color:"white",level:"starter",hints:true};
let promotionMoves=[];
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
function canMove(){return state&&!busy&&!state.result&&state.turn===settings.color;}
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
  const last=state?.history.at(-1)||"";
  for(let row=0;row<8;row++){
    for(let col=0;col<8;col++){
      const f=flipped?7-col:col,r=flipped?row+1:8-row,sq=files[f]+r;
      const piece=state?.pieces[sq];
      const b=node("button","sq "+((row+col)%2?"dark":"light"));
      b.type="button";b.dataset.square=sq;b.setAttribute("role","gridcell");
      b.setAttribute("aria-label",sq+(piece?" "+(piece===piece.toUpperCase()?"white ":"black ")+({p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"}[piece.toLowerCase()]):" empty"));
      if(last.slice(0,2)===sq||last.slice(2,4)===sq)b.classList.add("last");
      if(state?.check===sq)b.classList.add("checked");
      if(selected===sq)b.classList.add("selected");
      const target=selected&&state?.legal.some(m=>m.from===selected&&m.to===sq);
      if(target)b.classList.add("target",...(piece?["capture"]:[]));
      if(piece)b.append(node("span","piece "+(piece===piece.toUpperCase()?"white":"black"),symbols[piece.toLowerCase()]));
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
  renderHints();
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
function render(){
  drawBoard();renderHints();renderFeedback();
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
  if(busy)return;
  busy=true;selected=null;arrow=null;$("variation").hidden=true;$("retry").hidden=true;retryAction=null;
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
function play(m){if(!canMove())return;requestGame("/api/move",{...payload(state.history),move:m.uci},data=>{feedback={...data.feedback,ply:data.position.history.length};reviews.push(feedback);});}
$("new").onclick=()=>{
  if(busy)return;
  if(state?.history.length&&!confirm("Start a new game? Your current game will be replaced."))return;
  const next={...settings,color:$("color").value,level:$("level").value};
  requestGame("/api/position",{history:[],...next},()=>{settings=next;flipped=settings.color==="black";reviews=[];feedback=null;});
};
$("undo").onclick=()=>{if(!state||busy)return;const history=state.history.slice(0,-(state.result&&state.history.length%2===(settings.color==="white"?1:0)?1:2));load(history,()=>{reviews=reviews.filter(r=>r.ply<=history.length);feedback=reviews.at(-1)||null;});};
$("flip").onclick=()=>{flipped=!flipped;drawBoard();};
$("retry").onclick=()=>retryAction?.();
$("clear-arrow").onclick=()=>{arrow=null;$("variation").hidden=true;drawArrow();renderHints();};
$("hints-toggle").onchange=()=>{settings.hints=$("hints-toggle").checked;arrow=null;$("variation").hidden=true;if(state)load(state.history);};
$("cancel-promotion").onclick=()=>$("promotion").close();
$("pgn").onclick=()=>{
  if(!state)return;const moves=[];for(let i=0;i<state.san.length;i+=2)moves.push((i/2+1)+". "+state.san.slice(i,i+2).join(" "));
  const result=state.result||"*",pgn='[Event "Chess Academy Practice"]\n[White "'+(settings.color==="white"?"Learner":"Stockfish")+'"]\n[Black "'+(settings.color==="black"?"Learner":"Stockfish")+'"]\n[Result "'+result+'"]\n\n'+moves.join(" ")+" "+result+"\n";
  const url=URL.createObjectURL(new Blob([pgn],{type:"application/x-chess-pgn"}));const a=document.createElement("a");a.href=url;a.download="chess-academy.pgn";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
const previous=restore();$("color").value=settings.color;$("level").value=settings.level;$("hints-toggle").checked=settings.hints;
render();load(previous);
