"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { GamePhase, type BoardAction, type VisibleGameState } from "@card-game/shared-types";
import { useGameStore } from "@card-game/shared-store";
import { useSocket } from "@/hooks/useSocket";
import { useConnection } from "../ConnectionProvider";

import { Dialog } from "../Dialog";
import { ChatPanel } from "./ChatPanel";

// Each face has a fixed physical orientation. Rotate its normal toward
// the viewer at the end of the throw, including for identical rolls.
const faces = [[0,0], [0,90], [90,0], [-90,0], [0,-90], [0,180]];
function Throw({roll, opponent}:{roll:number[]; opponent:boolean}) {
  return <div className="bg-throw" aria-hidden="true" data-opponent={opponent}>
    {roll.map((value,index)=>{
      const [x,y] = faces[value-1];
      return <div className="bg-flight" key={index}>
        <div className="bg-bounce">
          <div className="bg-spin">
            <div className="bg-cube" style={{transform:"rotateY("+(-y)+"deg) rotateX("+(-x)+"deg)"}}>
              {faces.map(([rx,ry],i)=><div className="bg-side" key={i}
                style={{transform:"rotateX("+rx+"deg) rotateY("+ry+"deg) translateZ(calc(var(--edge) / 2))"}}>
                <Dice value={i+1} used={false}/>
              </div>)}
            </div>
          </div>
        </div>
      </div>;
    })}
  </div>;
}

function Dice({value,used}:{value:number;used:boolean}) {
  const dots = ["","5","19","159","1379","13579","134679"][value];
  return <span className="bg-die" data-used={used} aria-label={"Die "+value+(used?" used":"")}>
    {Array.from(dots,n=><i key={n} style={{gridColumn:(Number(n)-1)%3+1,gridRow:Math.ceil(Number(n)/3)}}/>)}
  </span>;
}

export function BackgammonTable({state:s,call}:{state:VisibleGameState;call:ReactNode}) {
  const socket=useSocket(), router=useRouter(), connection=useConnection();
  const error=useGameStore(v=>v.error);
  const [chat,setChat]=useState(false);
  const [pick,setPick]=useState<{from:number; revision:number} | null>(null);
  const b=s.backgammon;
  useEffect(()=>{if(s.nextGameId) router.replace("/game/"+s.nextGameId)},[s.nextGameId,router]);
  if (!b) return <p>Setting up the board…</p>;
  const me=s.mySeat, them=1-me, done=s.phase===GamePhase.GameOver;
  const mine=!done && s.currentPlayerSeat===me && connection.connected;
  const selected=b.bar[me] && mine && b.moves.length ? 25 : pick?.revision===b.revision?pick.from:null;
  const voted=s.rematchSeats?.includes(me);
  const color=(seat:number)=>seat?"Charcoal":"Ivory";
  const address=(n:number)=>me===0?n:25-n;
  const send=(kind:BoardAction["kind"],move?:BoardAction["move"])=>{
    if (mine) socket.emit("game:board",{gameId:s.gameId,action:{kind,revision:b.revision,move}});
  };
  const options=b.moves.filter(m=>m.from===selected);
  const out=options.find(m=>m.to===0);

  const canFinish=mine && !!b.roll.length && !b.moves.length;
  const lead=s.currentPlayerSeat;
  const status=done ? (s.winnerSeat===me?"You win":s.players[them].displayName+" wins")+" · "+["","Single","Gammon","Backgammon"][Math.max(...s.scores)] :
    !connection.connected?"Reconnecting…" : !s.players[them].isConnected && !s.players[them].isAI?"Waiting for opponent to reconnect" :
    !mine?s.players[them].displayName+"’s turn" : !b.roll.length?"Your turn · Roll the dice" :
    canFinish?(b.remaining.length?"No moves left":"All moves played") :
    b.bar[me]?"Enter from the bar · Choose a point":out?"Tap your tray to bear off":selected!==null?"Tap a highlighted point":"Tap a gold-ringed checker";
  function player(seat:number) {
    const pips=b!.points.reduce((total,count,i)=>total+Math.max(0,seat?-count:count)*(seat?25-i:i),25*b!.bar[seat]);
    const own=seat===me, canRemove=own && mine && !!out;
    const total=b!.off[seat];
    return <div className="bg-player" data-active={!done && lead===seat} data-own={own}>
      <div className="bg-player-name">
        <i className="bg-stone" data-color={seat} aria-hidden="true"/>
        <strong>{own?"You":s.players[seat].displayName}</strong>
        <small>{color(seat)}</small>
        <span>{pips} pips</span>
      </div>
      <button className="bg-tray" aria-label={(own?"Your":"Opponent’s")+" bear-off tray, "+total+" of 15"+(canRemove?", bear off":"")}
        data-color={seat} data-off={total} disabled={!canRemove} onClick={()=>send("move",out)}>
        <span className="bg-rack" aria-hidden="true">{Array.from({length:15},(_,i)=><i key={i} data-filled={i<total}/>)}</span>
        <span>{total+"/15 off"}</span>
      </button>
    </div>;
  }
  function point(n:number) {
    const id=address(n), count=b!.points[id], size=Math.abs(count);
    const legal=mine && b!.moves.some(m=>m.from===id);
    const target=options.find(m=>m.to===id);
    const description=size?size+" "+color(count<0?1:0):"empty";
    return <button key={id} className="bg-point" data-count={size} data-chosen={selected===id} data-target={!!target}
      data-source={legal} disabled={!mine || (!target && !legal)}
      aria-label={"Point "+n+", "+description+(target?", move here":"")}
      onClick={()=>target?send("move",target):setPick(selected===id?null:{from:id,revision:b!.revision})}>
      <small>{n}</small>
      <span className="bg-stack" style={{"--gaps":Math.max(1,Math.min(size,5)-1)} as React.CSSProperties}>
      {Array.from({length:Math.min(size,5)},(_,j)=><i className="bg-stone" data-color={count<0?1:0} key={j}>
        {j===Math.min(size,5)-1 && size>=3 && <em data-tall={size>5}>{size}</em>}
      </i>)}
      </span>
      {target && <b>{target.die}</b>}
    </button>;
  }
  const dice=b.roll[0] && b.roll[0]===b.roll[1]?Array(4).fill(b.roll[0]):b.roll;
  return <section className="bg-table table-main" aria-label="Backgammon">
    <header><Link href="/?game=backgammon" aria-label="Leave table">‹ Games</Link>
      <strong>Backgammon</strong>
      <button onClick={()=>setChat(true)}>Chat</button>{call}</header>
    <div data-video-slot="" />
    <div className="bg-felt felt-table">
      {player(them)}
      <div className="bg-frame" data-moving={!!b.canUndo || selected !== null && selected !== 25}>
        {!done && b.roll.length===2 && <Throw key={s.trickNumber} roll={b.roll} opponent={lead!==me}/>}
        <div className="bg-half">{Array.from({length:12},(_,i)=>point(13+i))}</div>
        <div className="bg-spine">
          <span aria-label={"Opponent on bar, "+b.bar[them]}>{b.bar[them]?<i className="bg-stone" data-color={them}>{b.bar[them]}</i>:<i className="bg-hinge"/>}</span>
          <button aria-label="Enter from bar" disabled={!mine || !b.bar[me] || !b.moves.length}
            data-chosen={selected===25} onClick={()=>setPick({from:25,revision:b.revision})}>{b.bar[me]?<i className="bg-stone" data-color={me}>{b.bar[me]}</i>:<i className="bg-hinge"/>}</button>
        </div>
        <div className="bg-half bg-bottom">{Array.from({length:12},(_,i)=>point(12-i))}</div>
      </div>
    <div className="bg-controls hand-panel">
      <div className="bg-info" aria-live="polite"><strong>{status}</strong><small>{error || b.last}</small></div>
      <div className="bg-actions">
        {done ? <button className="bg-primary" onClick={()=>socket.emit("game:rematch",{gameId:s.gameId,ready:!voted})}>{voted?"Cancel rematch":"Play again"}</button> : <>
          <div className="bg-dice">{dice.map((d,i)=><Dice key={i} value={d} used={dice.slice(0,i+1).filter(x=>x===d).length>b.remaining.filter(x=>x===d).length}/>)}</div>
          {mine && b.canUndo && <button onClick={()=>{setPick(null);send("undo")}}>Undo</button>}
          {mine && !b.roll.length && <button className="bg-primary" onClick={()=>send("roll")}>Roll dice</button>}
          {mine && out && <button className="bg-primary" onClick={()=>send("move",out)}>Bear off</button>}
          {canFinish && <button className="bg-primary" onClick={()=>send("end")}>{b.remaining.length && !b.canUndo?"Pass":"End turn"}</button>}
        </>}
      </div>
    </div>

      {player(me)}
    </div>
    <Dialog open={chat} titleId="bg-chat" onClose={()=>setChat(false)}><section className="vc-sheet bg-chat">
      <h2 id="bg-chat">Table chat</h2><ChatPanel/><button onClick={()=>setChat(false)}>Back to game</button>
    </section></Dialog>
  </section>;
}
