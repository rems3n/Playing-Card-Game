import {describe,it,expect} from "vitest";
import {Backgammon,opening,legal,advance,pointsWon} from "../services/Backgammon.js";
import {AIDifficulty} from "@card-game/shared-types";

describe("Backgammon",()=>{
  it("enters first, hits blots and cannot move through a block",()=>{
    const b=opening();
    b.bar[0]=1; b.points[24]=1; b.remaining=[1,2];
    b.points[23]=-2; b.points[24]=-1;
    expect(legal(b,0)).toEqual([{from:25,to:24,die:1}]);
    expect(advance(b,0,legal(b,0)[0]).bar).toEqual([0,1]);
    b.points[24]=-2;
    expect(legal(b,0)).toEqual([]);
  });
  it("requires the higher die when only one can play, and uses both when possible",()=>{
    const b=opening(); b.points.fill(0); b.points[7]=1; b.remaining=[3,5];
    expect(legal(b,0)).toHaveLength(2);
    b.points[7]=0; b.points[3]=1;
    expect(legal(b,0)).toEqual([{from:3,to:0,die:5}]);
    b.points[6]=1; b.remaining=[5];
    expect(legal(b,0)).toEqual([{from:6,to:1,die:5}]);
    b.points.fill(0); b.points[8]=1; b.points[1]=-2; b.remaining=[3,4];
    expect(legal(b,0)).toEqual([{from:8,to:4,die:4}]);
  });
  it("disallows a shorter sequence and uses all four doubles",()=>{
    const b=opening(); b.points.fill(0); b.points[6]=1; b.remaining=[6,1];
    expect(legal(b,0).some(m=>m.from===6 && m.die===6)).toBe(false);
    b.points.fill(0); b.points[24]=1; b.remaining=[4,4,4,4];
    let p=b;
    for(let i=0;i<4;i++) p=advance(p,0,legal(p,0)[0]);
    expect(p.points[8]).toBe(1);
    expect(p.remaining).toEqual([]);
  });
  it("counts singles, gammons and backgammons",()=>{
    const b=opening();
    expect(pointsWon(b,0)).toBe(3);
    b.points[1]=0;
    expect(pointsWon(b,0)).toBe(2);
    b.off[1]=1;
    expect(pointsWon(b,0)).toBe(1);
  });
  it("rejects out-of-turn and stale actions and restores undo across a reload",()=>{
    const g=new Backgammon("a");g.startGame();
    const seat=g.getState().currentPlayerSeat;
    const b=g.getVisibleState(seat).backgammon!;
    const a={kind:"move" as const,move:b.moves[0],revision:0};
    expect(()=>g.act(1-seat,a)).toThrow();
    expect(()=>g.act(seat,{kind:"end",revision:0})).toThrow();
    g.act(seat,a);
    expect(()=>g.act(seat,a)).toThrow();
    const saved=new Backgammon("a");
    saved.restore(JSON.parse(JSON.stringify(g.serialize())));
    saved.act(seat,{kind:"undo",revision:1});
    expect(saved.getVisibleState(seat).backgammon!.points).toEqual(b.points);
  });
  it("finishes full games without losing checkers",()=>{
    const g=new Backgammon("a");g.startGame();
    for(let i=0;i<1500 && !g.isGameOver();i++){
      g.bot(AIDifficulty.Intermediate);
      const b=g.getVisibleState(0).backgammon!;
      for(const s of [0,1]) expect(b.points.reduce((n,p)=>n+Math.max(0,s?-p:p),0)+b.off[s]+b.bar[s]).toBe(15);
    }
    expect(g.isGameOver()).toBe(true);
  });
});
