"use strict";
// Game rules, copied verbatim from the page so the server can validate every move.
/* ================= grid rules ================= */
function winningLines(size){
  const ix=Array.from({length:size},(_,i)=>i);
  return[...ix.map(r=>ix.map(c=>r*size+c)),...ix.map(c=>ix.map(r=>r*size+c)),ix.map(i=>i*(size+1)),ix.map(i=>(i+1)*(size-1))];
}
function getWinner(board,size){
  for(const line of winningLines(size)){const m=board[line[0]];if(m&&line.every(i=>board[i]===m))return{mark:m,line}}
  return null;
}
const emptyCells=b=>b.map((c,i)=>c===null?i:-1).filter(i=>i!==-1);
/* ================= chess rules (chess-rules.ts) ================= */
const otherColor=c=>c==='white'?'black':'white';
const rowOf=i=>Math.floor(i/8),columnOf=i=>i%8;
const inBounds=(r,c)=>r>=0&&r<8&&c>=0&&c<8;
const backRank=['rook','knight','bishop','queen','king','bishop','knight','rook'];
function createBoard(){
  const b=Array(64).fill(null);
  backRank.forEach((type,c)=>{b[c]={color:'black',type};b[8+c]={color:'black',type:'pawn'};b[48+c]={color:'white',type:'pawn'};b[56+c]={color:'white',type}});
  return b;
}
function isSquareAttacked(board,square,by){
  const tr=rowOf(square),tc=columnOf(square);
  for(let from=0;from<64;from++){
    const p=board[from];if(!p||p.color!==by)continue;
    const row=rowOf(from),col=columnOf(from),rd=tr-row,cd=tc-col;
    if(p.type==='pawn'){const d=p.color==='white'?-1:1;if(rd===d&&Math.abs(cd)===1)return true;continue}
    if(p.type==='knight'){if((Math.abs(rd)===2&&Math.abs(cd)===1)||(Math.abs(rd)===1&&Math.abs(cd)===2))return true;continue}
    if(p.type==='king'){if(Math.max(Math.abs(rd),Math.abs(cd))===1)return true;continue}
    const diag=Math.abs(rd)===Math.abs(cd),straight=rd===0||cd===0;
    const can=p.type==='queen'||(p.type==='bishop'&&diag)||(p.type==='rook'&&straight);
    if(!can||(!diag&&!straight))continue;
    const rs=Math.sign(rd),cs=Math.sign(cd);let nr=row+rs,nc=col+cs,clear=true;
    while(nr!==tr||nc!==tc){if(board[nr*8+nc]){clear=false;break}nr+=rs;nc+=cs}
    if(clear)return true;
  }
  return false;
}
function isInCheck(board,color){
  const k=board.findIndex(p=>p?.color===color&&p.type==='king');
  return k!==-1&&isSquareAttacked(board,k,otherColor(color));
}
function applyMove(board,move){
  const next=board.map(p=>p?{...p}:null),piece=next[move.from];if(!piece)return next;
  next[move.to]={...piece,moved:true};next[move.from]=null;
  if(move.enPassant!==undefined)next[move.enPassant]=null;
  if(move.castle){
    const rf=move.castle==='king'?move.from+3:move.from-4,rt=move.castle==='king'?move.from+1:move.from-1;
    next[rt]=next[rf]?{...next[rf],moved:true}:null;next[rf]=null;
  }
  if(piece.type==='pawn'&&(rowOf(move.to)===0||rowOf(move.to)===7))next[move.to]={color:piece.color,type:'queen',moved:true};
  return next;
}
function getPseudoMoves(board,from,lastMove){
  const piece=board[from];if(!piece)return[];
  const row=rowOf(from),column=columnOf(from),moves=[];
  const add=(tr,tc)=>{
    if(!inBounds(tr,tc))return false;
    const to=tr*8+tc,t=board[to];
    if(!t){moves.push({from,to});return true}
    if(t.color!==piece.color&&t.type!=='king')moves.push({from,to});
    return false;
  };
  if(piece.type==='pawn'){
    const dir=piece.color==='white'?-1:1,startRow=piece.color==='white'?6:1,one=(row+dir)*8+column;
    if(inBounds(row+dir,column)&&!board[one]){
      moves.push({from,to:one});
      const two=(row+dir*2)*8+column;if(row===startRow&&!board[two])moves.push({from,to:two});
    }
    for(const off of[-1,1]){
      const nc=column+off;if(!inBounds(row+dir,nc))continue;
      const to=(row+dir)*8+nc;
      if(board[to]&&board[to]?.color!==piece.color&&board[to]?.type!=='king')moves.push({from,to});
      const adj=row*8+nc,ap=board[adj];
      if(!board[to]&&ap?.type==='pawn'&&ap.color!==piece.color&&lastMove?.to===adj&&lastMove.from===adj+dir*16)moves.push({from,to,enPassant:adj});
    }
    return moves;
  }
  if(piece.type==='knight'){[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(([r,c])=>add(row+r,column+c));return moves}
  if(piece.type==='king'){
    for(let r=-1;r<=1;r++)for(let c=-1;c<=1;c++)if(r||c)add(row+r,column+c);
    if(!piece.moved&&!isInCheck(board,piece.color)){
      const enemy=otherColor(piece.color),kr=board[from+3];
      if(kr?.type==='rook'&&kr.color===piece.color&&!kr.moved&&!board[from+1]&&!board[from+2]&&!isSquareAttacked(board,from+1,enemy)&&!isSquareAttacked(board,from+2,enemy))moves.push({from,to:from+2,castle:'king'});
      const qr=board[from-4];
      if(qr?.type==='rook'&&qr.color===piece.color&&!qr.moved&&!board[from-1]&&!board[from-2]&&!board[from-3]&&!isSquareAttacked(board,from-1,enemy)&&!isSquareAttacked(board,from-2,enemy))moves.push({from,to:from-2,castle:'queen'});
    }
    return moves;
  }
  const dirs=piece.type==='bishop'?[[-1,-1],[-1,1],[1,-1],[1,1]]:piece.type==='rook'?[[-1,0],[1,0],[0,-1],[0,1]]:[[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
  dirs.forEach(([rs,cs])=>{let nr=row+rs,nc=column+cs;while(inBounds(nr,nc)&&add(nr,nc)){nr+=rs;nc+=cs}});
  return moves;
}
function getLegalMoves(board,from,lastMove){
  const color=board[from]?.color;if(!color)return[];
  return getPseudoMoves(board,from,lastMove).filter(m=>!isInCheck(applyMove(board,m),color));
}
const hasLegalMove=(board,color,lastMove)=>board.some((p,i)=>p?.color===color&&getLegalMoves(board,i,lastMove).length>0);

module.exports={getWinner,createBoard,getLegalMoves,applyMove,isInCheck,hasLegalMove,otherColor};
