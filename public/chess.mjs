export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const color = p => p ? (p === p.toUpperCase() ? 'w' : 'b') : null;
export const other = c => c === 'w' ? 'b' : 'w';
export const square = i => 'abcdefgh'[i % 8] + (8 - (i >> 3));
export const index = s => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]);
export const uci = m => square(m.from) + square(m.to) + (m.promotion || '');
const KNIGHT = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const DIAGONAL = [[-1,-1],[-1,1],[1,-1],[1,1]];
const STRAIGHT = [[-1,0],[1,0],[0,-1],[0,1]];
const ALL = [...DIAGONAL,...STRAIGHT];

export class Position {
  constructor(fen = START) { this.load(fen); }
  load(fen) {
    const fields = fen.trim().split(/\s+/);
    if (fields.length !== 6) throw new Error('FEN needs all six fields: pieces, turn, castling, en passant, halfmove, fullmove.');
    const [placement, turn, rights, ep, half, full] = fields;
    const ranks = placement.split('/');
    if (ranks.length !== 8 || !['w','b'].includes(turn) || !/^(?:-|K?Q?k?q?)$/.test(rights) || !/^(?:-|[a-h][36])$/.test(ep) || !/^\d+$/.test(half) || !/^[1-9]\d*$/.test(full)) throw new Error('Invalid FEN fields.');
    const board = [];
    for (const rank of ranks) {
      const row = [];
      for (const ch of rank) {
        if (/^[1-8]$/.test(ch)) row.push(...Array(Number(ch)).fill(null));
        else if (/^[prnbqkPRNBQK]$/.test(ch)) row.push(ch);
        else throw new Error('Invalid piece in FEN.');
      }
      if (row.length !== 8) throw new Error('Each rank must contain eight squares.');
      board.push(...row);
    }
    if (board.filter(p=>p==='K').length !== 1 || board.filter(p=>p==='k').length !== 1) throw new Error('A position needs exactly one king of each color.');
    if ([...board.slice(0,8),...board.slice(56)].some(p=>p?.toLowerCase()==='p')) throw new Error('Pawns cannot be on the first or last rank.');
    const previous = this.board ? this.fen() : null;
    this.board=board; this.turn=turn; this.rights=rights==='-'?'':rights; this.ep=ep==='-'?-1:index(ep); this.half=Number(half); this.full=Number(full);
    if (this.inCheck(other(turn))) { if (previous) this.load(previous); throw new Error('The side that just moved cannot be in check. Check whose turn it is.'); }
  }
  placement() {
    const ranks=[];
    for(let r=0;r<8;r++){ let row='',n=0; for(let c=0;c<8;c++){const p=this.board[r*8+c];if(!p)n++;else {if(n)row+=n;n=0;row+=p;}}if(n)row+=n;ranks.push(row); }
    return ranks.join('/');
  }
  fen() { return `${this.placement()} ${this.turn} ${this.rights||'-'} ${this.ep<0?'-':square(this.ep)} ${this.half} ${this.full}`; }
  key() { return `${this.placement()} ${this.turn} ${this.rights||'-'} ${this.ep>=0 && this.legalMoves().some(m=>m.ep)?square(this.ep):'-'}`; }
  attacked(target, by) {
    const r=target>>3,c=target%8;
    const pawn=by==='w'?'P':'p', pr=r+(by==='w'?1:-1);
    if(pr>=0&&pr<8)for(const dc of [-1,1])if(c+dc>=0&&c+dc<8&&this.board[pr*8+c+dc]===pawn)return true;
    for(const [dr,dc] of KNIGHT){const rr=r+dr,cc=c+dc;if(rr>=0&&rr<8&&cc>=0&&cc<8&&this.board[rr*8+cc]===(by==='w'?'N':'n'))return true;}
    for(const [dr,dc] of ALL){let rr=r+dr,cc=c+dc,d=1;while(rr>=0&&rr<8&&cc>=0&&cc<8){const p=this.board[rr*8+cc];if(p){if(color(p)===by){const t=p.toLowerCase();if(t==='q'||(dr&&dc?t==='b':t==='r')||(d===1&&t==='k'))return true;}break;}rr+=dr;cc+=dc;d++;}}
    return false;
  }
  inCheck(side=this.turn) { const k=this.board.indexOf(side==='w'?'K':'k'); return k<0||this.attacked(k,other(side)); }
  pseudoMoves() {
    const moves=[],us=this.turn;
    const add=(from,to,extra={})=>{const p=this.board[from];if(this.board[to]?.toLowerCase()==='k')return;if(p.toLowerCase()==='p'&&(to<8||to>=56)){for(const promotion of ['q','r','b','n'])moves.push({from,to,promotion,...extra});}else moves.push({from,to,...extra});};
    for(let from=0;from<64;from++){
      const p=this.board[from];if(color(p)!==us)continue;
      const t=p.toLowerCase(),r=from>>3,c=from%8;
      if(t==='p'){
        const dr=us==='w'?-1:1,next=from+dr*8;
        if(next>=0&&next<64&&!this.board[next]){add(from,next);if(r===(us==='w'?6:1)&&!this.board[from+dr*16])add(from,from+dr*16);}
        for(const dc of [-1,1]){const to=next+dc;if(c+dc<0||c+dc>7||to<0||to>63)continue;if(this.board[to]&&color(this.board[to])!==us)add(from,to);else if(to===this.ep&&!this.board[to]&&this.board[to-dr*8]===(us==='w'?'p':'P'))add(from,to,{ep:true});}
      } else {
        const dirs=t==='n'?KNIGHT:t==='b'?DIAGONAL:t==='r'?STRAIGHT:ALL;
        for(const [dr,dc] of dirs){let rr=r+dr,cc=c+dc;while(rr>=0&&rr<8&&cc>=0&&cc<8){const to=rr*8+cc;if(color(this.board[to])===us)break;add(from,to);if(this.board[to]||t==='n'||t==='k')break;rr+=dr;cc+=dc;}}
        if(t==='k'&&from===(us==='w'?60:4)&&!this.inCheck()){
          const rook=us==='w'?'R':'r',enemy=other(us);
          if(this.rights.includes(us==='w'?'K':'k')&&this.board[from+3]===rook&&!this.board[from+1]&&!this.board[from+2]&&!this.attacked(from+1,enemy)&&!this.attacked(from+2,enemy))add(from,from+2,{castle:true});
          if(this.rights.includes(us==='w'?'Q':'q')&&this.board[from-4]===rook&&!this.board[from-1]&&!this.board[from-2]&&!this.board[from-3]&&!this.attacked(from-1,enemy)&&!this.attacked(from-2,enemy))add(from,from-2,{castle:true});
        }
      }
    }
    return moves;
  }
  make(m) {
    const p=this.board[m.from],captured=this.board[m.to];
    const undo={m,p,captured,rights:this.rights,ep:this.ep,half:this.half,full:this.full};
    this.board[m.from]=null;this.board[m.to]=m.promotion?(this.turn==='w'?m.promotion.toUpperCase():m.promotion):p;
    if(m.ep){undo.epSquare=m.to+(this.turn==='w'?8:-8);undo.epPiece=this.board[undo.epSquare];this.board[undo.epSquare]=null;}
    if(m.castle){undo.rookFrom=m.to>m.from?m.from+3:m.from-4;undo.rookTo=(m.from+m.to)/2;this.board[undo.rookTo]=this.board[undo.rookFrom];this.board[undo.rookFrom]=null;}
    for(const [sq,rights] of [[60,'KQ'],[4,'kq'],[63,'K'],[56,'Q'],[7,'k'],[0,'q']])if(m.from===sq||m.to===sq)for(const right of rights)this.rights=this.rights.replace(right,'');
    this.ep=p.toLowerCase()==='p'&&Math.abs(m.to-m.from)===16?(m.from+m.to)/2:-1;
    this.half=p.toLowerCase()==='p'||captured||m.ep?0:this.half+1;
    if(this.turn==='b')this.full++;this.turn=other(this.turn);return undo;
  }
  unmake(u) { const {m}=u;this.turn=other(this.turn);this.board[m.from]=u.p;this.board[m.to]=u.captured;if(m.ep)this.board[u.epSquare]=u.epPiece;if(m.castle){this.board[u.rookFrom]=this.board[u.rookTo];this.board[u.rookTo]=null;}this.rights=u.rights;this.ep=u.ep;this.half=u.half;this.full=u.full; }
  legalMoves() {const us=this.turn;return this.pseudoMoves().filter(m=>{const u=this.make(m),ok=!this.inCheck(us);this.unmake(u);return ok;});}
  findMove(text) { return this.legalMoves().find(m=>uci(m)===text); }
  san(m, legal=this.legalMoves()) {
    let text='';const piece=this.board[m.from],t=piece.toLowerCase(),capture=!!this.board[m.to]||m.ep;
    if(m.castle)text=m.to>m.from?'O-O':'O-O-O';
    else {if(t!=='p'){text=t.toUpperCase();const same=legal.filter(x=>x.to===m.to&&x.from!==m.from&&this.board[x.from]===piece);if(same.length)text+=same.every(x=>x.from%8!==m.from%8)?square(m.from)[0]:same.every(x=>(x.from>>3)!==(m.from>>3))?square(m.from)[1]:square(m.from);}else if(capture)text+=square(m.from)[0];if(capture)text+='x';text+=square(m.to);if(m.promotion)text+='='+m.promotion.toUpperCase();}
    const u=this.make(m);if(this.inCheck())text+=this.legalMoves().length?'+':'#';this.unmake(u);return text;
  }
  insufficient() {const pieces=this.board.map((p,i)=>({p,i})).filter(x=>x.p&&x.p.toLowerCase()!=='k');if(!pieces.length)return true;if(pieces.some(x=>/[pqr]/i.test(x.p)))return false;if(pieces.length===1)return true;return pieces.every(x=>x.p.toLowerCase()==='b')&&new Set(pieces.map(x=>((x.i>>3)+x.i%8)%2)).size===1;}
  status(repetitions=1) {if(!this.legalMoves().length)return this.inCheck()?{over:true,text:`${this.turn==='w'?'Black':'White'} wins by checkmate`}:{over:true,text:'Draw by stalemate'};if(this.half>=100)return {over:true,text:'Draw — fifty-move rule'};if(repetitions>=3)return {over:true,text:'Draw — threefold repetition'};if(this.insufficient())return {over:true,text:'Draw — insufficient material'};return {over:false,text:`${this.turn==='w'?'White':'Black'} to move${this.inCheck()?' · check':''}`};}
}
