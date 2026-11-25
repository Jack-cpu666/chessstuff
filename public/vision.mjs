const SIZE=40;
const PIECES=['wp','wn','wb','wr','wq','wk','bp','bn','bb','br','bq','bk'];
export async function loadTemplates(){
  const templates=[];
  for(const name of PIECES){const img=new Image();img.src=`/peases/${name}.png`;await img.decode();
    for(const scale of [.86,.94,1,1.06]){const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;const ctx=canvas.getContext('2d',{willReadFrequently:true});const size=SIZE*scale;ctx.drawImage(img,(SIZE-size)/2,(SIZE-size)/2,size,size);templates.push({name,scale,data:ctx.getImageData(0,0,SIZE,SIZE).data});}
  }
  return templates;
}
export function background(data,size=SIZE){const sums=[0,0,0];let n=0;for(const [x0,y0] of [[2,2],[size-5,2],[2,size-5],[size-5,size-5]])for(let y=y0;y<y0+3;y++)for(let x=x0;x<x0+3;x++){const i=(y*size+x)*4;for(let c=0;c<3;c++)sums[c]+=data[i+c];n++;}return sums.map(x=>x/n);}
export function classifySquare(data,templates,size=SIZE){
  const bg=background(data,size),scores=[];
  let empty=0,contrastPixels=0,count=0;
  for(let y=4;y<size-4;y++)for(let x=4;x<size-4;x++){const i=(y*size+x)*4;let delta=0;for(let c=0;c<3;c++){const d=(data[i+c]-bg[c])/255;empty+=d*d;delta+=d*d;}if(delta>.025)contrastPixels++;count++;}
  if(contrastPixels/count<.035)return {piece:null,confidence:1,error:empty/(count*3)};
  for(const t of templates){let error=0;for(let y=4;y<size-4;y++)for(let x=4;x<size-4;x++){const i=(y*size+x)*4,a=t.data[i+3]/255;for(let c=0;c<3;c++){const expected=t.data[i+c]*a+bg[c]*(1-a),d=(data[i+c]-expected)/255;error+=d*d;}}scores.push({name:t.name,error:error/(count*3)});}
  scores.sort((a,b)=>a.error-b.error);const best=scores[0],second=scores.find(s=>s.name!==best.name);
  const emptyError=empty/(count*3);
  if(emptyError<best.error*.80)return {piece:null,confidence:Math.max(0,1-emptyError/.018),error:emptyError};
  const margin=(second.error-best.error)/Math.max(second.error,.0001);
  const confidence=Math.max(0,Math.min(1,(1-best.error/.055)*.55+margin*.75));
  const piece=best.name[0]==='w'?best.name[1].toUpperCase():best.name[1];
  return {piece,confidence,error:best.error};
}
export function readBoard(source,rect,templates,flipped=false){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const board=Array(64).fill(null),uncertain=[];let confidence=0;
  for(let row=0;row<8;row++)for(let col=0;col<8;col++){
    ctx.clearRect(0,0,SIZE,SIZE);ctx.drawImage(source,rect.x+col*rect.width/8,rect.y+row*rect.height/8,rect.width/8,rect.height/8,0,0,SIZE,SIZE);
    const result=classifySquare(ctx.getImageData(0,0,SIZE,SIZE).data,templates);const i=flipped?63-(row*8+col):row*8+col;
    board[i]=result.piece;confidence+=result.confidence;if(result.confidence<.48)uncertain.push(i);
  }
  return {board,uncertain,confidence:confidence/64};
}
export function placement(board){let out=[];for(let r=0;r<8;r++){let text='',empty=0;for(let c=0;c<8;c++){const p=board[r*8+c];if(!p)empty++;else{if(empty)text+=empty;empty=0;text+=p;}}if(empty)text+=empty;out.push(text);}return out.join('/');}
