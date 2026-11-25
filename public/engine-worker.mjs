import { analyse, chooseBotMove } from './engine.mjs';
self.onmessage=({data})=>{
  try{
    const result=analyse(data.fen,{time:data.time,maxDepth:data.maxDepth,history:data.history,onProgress:progress=>self.postMessage({type:'progress',...progress})});
    self.postMessage({type:'result',...result,chosen:chooseBotMove(result.lines,data)});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
