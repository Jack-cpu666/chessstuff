import { Position, color, uci } from './chess.mjs';
const VALUES={p:100,n:320,b:335,r:500,q:900,k:0};
const MATE=30000;
export function evaluate(pos) {
  let value=0,nonPawn=0;for(const p of pos.board)if(p&&!/[pk]/i.test(p))nonPawn+=VALUES[p.toLowerCase()];
  const endgame=nonPawn<2400;
  const bishops={w:0,b:0};
  for(let i=0;i<64;i++){
    const p=pos.board[i];if(!p)continue;const side=color(p),t=p.toLowerCase(),rank=side==='w'?7-(i>>3):(i>>3),file=i%8;
    const center=3.5-(Math.abs(file-3.5)+Math.abs((i>>3)-3.5))/2;
    let bonus=0;
    if(t==='p')bonus=rank*8+center*4+(rank>=5?rank*9:0);
    if(t==='n')bonus=center*22-(rank===0?16:0);
    if(t==='b'){bonus=center*12;bishops[side]++;}
    if(t==='r')bonus=rank===6?24:rank*2;
    if(t==='q')bonus=center*5;
    if(t==='k')bonus=endgame?center*25:-center*18+(rank===0&&(file<3||file>5)?35:0)-rank*12;
    value+=(side==='w'?1:-1)*(VALUES[t]+bonus);
  }
  if(bishops.w>=2)value+=28;if(bishops.b>=2)value-=28;
  return Math.round(value)*(pos.turn==='w'?1:-1);
}
function moveOrder(pos,m,preferred) {return uci(m)===preferred?100000:(pos.board[m.to]||m.ep?10000+10*VALUES[(pos.board[m.to]||'p').toLowerCase()]-VALUES[pos.board[m.from].toLowerCase()]:0)+(m.promotion?VALUES[m.promotion]:0)+(m.castle?50:0);}

export function analyse(fen,{time=800,maxDepth=6,onProgress=()=>{},history=[]}={}) {
  const pos=new Position(fen),start=performance.now(),deadline=start+Math.max(100,Math.min(time,10000));
  let nodes=0;const tt=new Map(),abort=Symbol('timeout');
  const path=new Map();for(const k of history)path.set(k,(path.get(k)||0)+1);
  function checkTime(){nodes++;if((nodes&127)===0&&performance.now()>deadline)throw abort;}
  function key(){return `${pos.placement()} ${pos.turn} ${pos.rights} ${pos.ep}`;}
  function quiesce(alpha,beta,ply,qply=0){
    checkTime();const check=pos.inCheck(),moves=pos.legalMoves();
    if(!moves.length)return check?-MATE+ply:0;
    if(pos.half>=100||pos.insufficient())return 0;
    const stand=evaluate(pos);if(qply>=8)return stand;
    if(!check){if(stand>=beta)return stand;alpha=Math.max(alpha,stand);}
    const options=check?moves:moves.filter(m=>pos.board[m.to]||m.ep||m.promotion);
    options.sort((a,b)=>moveOrder(pos,b)-moveOrder(pos,a));
    for(const m of options){const u=pos.make(m);let score;try{score=-quiesce(-beta,-alpha,ply+1,qply+1);}finally{pos.unmake(u);}if(score>=beta)return score;alpha=Math.max(alpha,score);}
    return alpha;
  }
  function search(depth,alpha,beta,ply){
    checkTime();if(depth<=0)return quiesce(alpha,beta,ply);
    const k=key(),original=alpha,cached=tt.get(k);
    if(cached&&cached.depth>=depth){if(cached.bound==='exact')return cached.score;if(cached.bound==='lower')alpha=Math.max(alpha,cached.score);else beta=Math.min(beta,cached.score);if(alpha>=beta)return cached.score;}
    const moves=pos.legalMoves();if(!moves.length)return pos.inCheck()?-MATE+ply:0;
    if(pos.half>=100||pos.insufficient())return 0;
    // Repetition keys retain castling/en-passant state, including legal EP availability.
    const repetition=pos.key();if((path.get(repetition)||0)>=3)return 0;
    moves.sort((a,b)=>moveOrder(pos,b,cached?.move)-moveOrder(pos,a,cached?.move));
    let best=-Infinity,bestMove;
    for(const m of moves){const u=pos.make(m),child=pos.key();path.set(child,(path.get(child)||0)+1);let score;try{score=-search(depth-1,-beta,-alpha,ply+1);}finally{path.set(child,path.get(child)-1);pos.unmake(u);}if(score>best){best=score;bestMove=uci(m);}alpha=Math.max(alpha,score);if(alpha>=beta)break;}
    if(tt.size>100000)tt.clear();
    tt.set(k,{depth,score:best,move:bestMove,bound:best<=original?'upper':best>=beta?'lower':'exact'});return best;
  }
  const legal=pos.legalMoves();if(!legal.length)return {lines:[],depth:0,nodes,elapsed:performance.now()-start,score:pos.inCheck()?-MATE:0};
  let lines=legal.map(m=>{const u=pos.make(m);const score=-evaluate(pos);pos.unmake(u);return {move:uci(m),score,pv:[uci(m)]};}).sort((a,b)=>b.score-a.score);
  let completed=0;
  for(let depth=1;depth<=maxDepth;depth++){
    const next=[];
    try{
      for(const line of lines){if(performance.now()>deadline)throw abort;const m=pos.findMove(line.move),u=pos.make(m),child=pos.key();path.set(child,(path.get(child)||0)+1);let score;try{score=-search(depth-1,-Infinity,Infinity,1);}finally{path.set(child,path.get(child)-1);pos.unmake(u);}next.push({move:line.move,score,pv:[line.move]});}
    }catch(error){if(error!==abort)throw error;break;}
    lines=next.sort((a,b)=>b.score-a.score);completed=depth;
    for(const line of lines.slice(0,3)){
      const copy=new Position(fen),first=copy.findMove(line.move);copy.make(first);const seen=new Set();
      for(let n=1;n<Math.min(depth+2,8);n++){const k=`${copy.placement()} ${copy.turn} ${copy.rights} ${copy.ep}`;if(seen.has(k))break;seen.add(k);const entry=tt.get(k),m=entry&&copy.findMove(entry.move);if(!m)break;line.pv.push(entry.move);copy.make(m);}
    }
    onProgress({lines:lines.slice(0,3),depth,nodes,elapsed:performance.now()-start,score:lines[0].score});
    if(Math.abs(lines[0].score)>MATE-100)break;
  }
  return {lines,depth:completed,nodes,elapsed:Math.round(performance.now()-start),score:lines[0].score};
}

export function chooseBotMove(lines,{strength='club',mistakes=15,random=Math.random}={}) {
  if(!lines.length)return null;
  const settings={casual:{loss:240,chance:.65},club:{loss:110,chance:.25},tough:{loss:55,chance:.08},full:{loss:0,chance:0}};
  const s=settings[strength]||settings.club;
  const chance=Math.min(.95,s.chance+Number(mistakes)/100);
  const loss=s.loss+Number(mistakes)*3;
  const candidates=lines.slice(1).filter(l=>lines[0].score-l.score<=loss&&Math.abs(l.score)<29000);
  if(!candidates.length||random()>=chance)return {...lines[0],varied:false};
  const weights=candidates.map(l=>Math.exp(-(lines[0].score-l.score)/Math.max(40,loss/2)));
  let value=random()*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<candidates.length;i++){value-=weights[i];if(value<=0)return {...candidates[i],varied:true};}
  return {...candidates[0],varied:true};
}
