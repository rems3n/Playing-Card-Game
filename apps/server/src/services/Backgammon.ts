import { randomInt } from "node:crypto";
import { GameEngine, StateMachine } from "@card-game/game-engine";
import { GameType, GamePhase, GameEventType, AIDifficulty,
  type BoardAction, type BoardMove, type GameState, type GameConfig,
  type VisibleGameState, type TrickResult } from "@card-game/shared-types";

export interface Position {
  points: number[]; // 1..24, positive ivory, negative charcoal
  bar: number[];
  off: number[];
  remaining: number[];
}
const die = () => randomInt(1,7);
const sign = (seat: number) => seat === 0 ? 1 : -1;
const point = (seat: number, distance: number) => seat === 0 ? distance : 25-distance;

export function opening(): Position {
  const points = Array(25).fill(0);
  for (const [p,n] of [[24,2],[13,5],[8,3],[6,5]]) {
    points[p] = n;
    points[25-p] = -n;
  }
  return { points, bar:[0,0], off:[0,0], remaining:[] };
}

// Input has already been checked against the server's legal continuations.
export function advance(b: Position, seat: number, m: BoardMove): Position {
  const next = structuredClone(b);
  const s = sign(seat);
  next.remaining.splice(next.remaining.indexOf(m.die),1);
  if (m.from === 25) next.bar[seat]--;
  else next.points[m.from] -= s;
  if (!m.to) next.off[seat]++;
  else {
    if (next.points[m.to] === -s) {
      next.bar[1-seat]++;
      next.points[m.to] = 0;
    }
    next.points[m.to] += s;
  }
  return next;
}

function candidates(b: Position, seat: number) {
  const moves: BoardMove[] = [];
  let far = b.bar[seat] ? 25 : 24;
  while (far && far < 25 && b.points[point(seat,far)]*sign(seat) <= 0) far--;
  for (const d of new Set(b.remaining)) {
    for (let i=far; i>0; i--) {
      const from = i===25 ? 25 : point(seat,i);
      if (i!==25 && b.points[from]*sign(seat)<=0) continue;
      if (i>d) {
        const to = point(seat,i-d);
        if (b.points[to]*sign(seat)>=-1) moves.push({from,to,die:d});
      } else if (far<=6 && (i===d || i===far)) moves.push({from,to:0,die:d});
      if (far===25) break;
    }
  }
  return moves;
}

// A legal first step must leave a way to use the maximum number of dice.
function depth(b: Position, seat: number): number {
  let best = 0;
  for (const m of candidates(b,seat)) {
    best = Math.max(best,1+depth(advance(b,seat,m),seat));
    if (best===b.remaining.length) break;
  }
  return best;
}
export function legal(b: Position, seat: number) {
  const moves = candidates(b,seat);
  const counts = moves.map(m=>1+depth(advance(b,seat,m),seat));
  const max = Math.max(...counts);
  const high = Math.max(...moves.map(m=>m.die));
  return moves.filter((m,i)=>counts[i]===max && (max!==1 || m.die===high));
}

export function pointsWon(b: Position, seat: number) {
  if (b.off[1-seat]) return 1;
  if (b.bar[1-seat]) return 3;
  for (let i=1;i<=6;i++) if (b.points[point(seat,i)]*sign(seat)<0) return 3;
  return 2;
}

export class Backgammon extends GameEngine {
  private board = opening();
  private history: Position[] = [];
  private roll: number[] = [];
  private revision = 0;
  private last = "";
  constructor(id: string, config?: Partial<GameConfig>) {
    super(id,{gameType:GameType.Backgammon,maxPlayers:2,targetScore:1,aiDifficulty:config?.aiDifficulty});
  }
  protected createInitialState(gameId: string, config: GameConfig): GameState {
    return {gameId, config, gameType:GameType.Backgammon, phase:GamePhase.Waiting,
      players:[0,1].map(seatIndex=>({seatIndex,userId:null,displayName:"",hand:[],tricksWon:0,
        score:0,isAI:false,isConnected:false})),currentTrick:[],currentPlayerSeat:0,leadSeat:0,
      roundNumber:1,trickNumber:0,heartsBroken:false,scores:[0,0],roundScores:[0,0]};
  }
  protected createStateMachine() {
    return new StateMachine(GamePhase.Waiting,[
      {from:GamePhase.Waiting,to:GamePhase.Playing},
      {from:GamePhase.Playing,to:GamePhase.GameOver}
    ]);
  }
  setPlayer(seat:number,userId:string|null,displayName:string,isAI:boolean) {
    Object.assign(this.state.players[seat],{userId,displayName,isAI,isConnected:true});
  }
  startGame(){ this.deal(); }
  deal(){
    this.setPhase(GamePhase.Playing);
    do { this.roll=[die(),die()]; } while(this.roll[0]===this.roll[1]);
    this.board.remaining=[...this.roll];
    this.state.currentPlayerSeat=this.roll[0]>this.roll[1]?0:1;
    this.last="Opening roll · Ivory "+this.roll[0]+" · Charcoal "+this.roll[1];
    this.addEvent(GameEventType.GameCreated,undefined,{roll:this.roll});
  }
  isLegalMove(){return false;}
  getLegalMoves(){return [];}
  resolveTrick(): TrickResult { throw Error("No tricks in backgammon"); }
  calculateRoundScores(){return this.state.scores;}
  isGameOver(){return this.state.phase===GamePhase.GameOver;}
  getWinnerSeat(){return this.state.scores.findIndex(n=>n>0);}
  serialize(){
    return {...super.serialize(),board:this.board,history:this.history,roll:this.roll,revision:this.revision,last:this.last};
  }
  restore(data: Record<string,unknown>){
    super.restore(data);
    this.board=data.board as Position;
    this.history=data.history as Position[];
    this.roll=data.roll as number[];
    this.revision=Number(data.revision);
    this.last=String(data.last);
  }
  getVisibleState(seat:number):VisibleGameState {
    const active=this.state.phase===GamePhase.Playing && seat===this.state.currentPlayerSeat;
    return {...super.getVisibleState(seat), winnerSeat:this.isGameOver()?this.getWinnerSeat():undefined,
      backgammon:{...this.board,roll:this.roll,revision:this.revision,last:this.last,
        canUndo:active && !!this.history.length,moves:active?legal(this.board,seat):[]}};
  }
  act(seat:number,a:BoardAction){
    if (this.state.phase!==GamePhase.Playing || seat!==this.state.currentPlayerSeat ||
        a?.revision!==this.revision) throw Error("Wait for your turn.");
    const moves=legal(this.board,seat);
    const name=seat===0?"Ivory":"Charcoal";
    let step: BoardMove|undefined;
    if (a.kind==="roll" && !this.roll.length) {
      this.roll=[die(),die()];
      this.board.remaining=this.roll[0]===this.roll[1]?Array(4).fill(this.roll[0]):[...this.roll];
      this.last=name+" rolled "+this.roll.join(" · ");
    } else if (a.kind==="move" && (step=moves.find(m=>m.from===a.move?.from && m.to===a.move.to && m.die===a.move.die))) {
      this.history.push(this.board);
      const hit=step.to && this.board.points[step.to]===-sign(seat);
      this.board=advance(this.board,seat,step);
      this.last=name+" · "+(step.from===25?"Bar":point(seat,step.from))+" → "+(step.to?point(seat,step.to):"Off")+(hit?" · Hit":"");
    } else if (a.kind==="undo" && this.history.length) {
      this.board=this.history.pop()!;
      this.last=name+" took back a move";
    } else if (a.kind==="end" && this.roll.length && !moves.length) {
      if (!this.history.length) this.last=name+" was blocked";
      this.history=[];
      this.roll=[];
      this.board.remaining=[];
      this.state.currentPlayerSeat=1-seat;
      this.state.trickNumber++;
    } else throw Error("Choose a highlighted move.");
    this.revision++;
    this.addEvent(GameEventType.BoardAction,seat,{kind:a.kind,move:step,roll:this.roll});
    if (this.board.off[seat]===15) {
      this.state.scores[seat]=pointsWon(this.board,seat);
      this.setPhase(GamePhase.GameOver);
      this.addEvent(GameEventType.GameEnded,seat,{finalScores:this.state.scores});
    }
  }
  bot(level:AIDifficulty) {
    const seat=this.state.currentPlayerSeat;
    const moves=legal(this.board,seat);
    const score=(m:BoardMove)=>{
      const after=advance(this.board,seat,m);
      const protection=after.points.reduce((n,v)=>n+(v*sign(seat)>=2?2:v*sign(seat)===1?-1:0),0);
      const home=after.points.reduce((n,v,i)=>n+(point(seat,i)<=6 && v*sign(seat)>=2?1:0),0);
      const hit=after.bar[1-seat]-this.board.bar[1-seat];
      const safety=level===AIDifficulty.Intermediate?1:1.5;
      return m.die*0.35 + hit*2 + after.off[seat]*6 + protection*safety + home*2 +
        (level===AIDifficulty.Expert && m.to && after.points[m.to]===sign(seat)?-1:0);
    };
    const move=level===AIDifficulty.Beginner && moves.length?moves[randomInt(moves.length)]:moves.sort((a,b)=>score(b)-score(a))[0];
    this.act(seat,{revision:this.revision,kind:!this.roll.length?"roll":move?"move":"end",move});
  }
}
