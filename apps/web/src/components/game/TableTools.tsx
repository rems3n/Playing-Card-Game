"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useGameStore } from "@card-game/shared-store";
import { useSocket } from "@/hooks/useSocket";
import { useSession } from "next-auth/react";
import { playerApi } from "@/lib/game-session";
import { RulesModal } from "../RulesModal";
import { AuctionLessons, lessonFor } from "./AuctionLessons";
import { AuctionRanks } from "./AuctionRanks";
import { Dialog } from "../Dialog";

export function TableTools({ children }: { children: ReactNode }) {
  const s = useGameStore((x) => x.gameState),
    g = s?.guide,
    socket = useSocket(),
    { data } = useSession();
  const [panel, open] = useState(""),
    [cards, compare] = useState<string[]>([]),
    [input, write] = useState("");
  const [log, chat] = useState<{ you: boolean; text: string }[]>([]),
    [feedback, mark] = useState(""),
    [sync, setSync] = useState("");
  const [challenge, setChallenge] = useState(false);
  const lesson = !!s?.config.tutorial;
  const auction = s?.gameType === "forty-fives";
  const topic = s && g ? lessonFor(s) : undefined;
  const [seen, setSeen] = useState<string[]>([]);
  const [automatic, setAutomatic] = useState(true);
  const replay = panel === "Lesson";
  const teaching =
    topic &&
    s?.pausedBy === undefined &&
    (replay || (!panel && automatic && !seen.includes(topic)));
  const tip = g?.tip ?? "";
  const stop = tip.indexOf(". ") + 1 || tip.length;
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const footer = bar.current;
    const desk = footer?.parentElement;
    if (
      !footer ||
      !desk ||
      !auction ||
      !lesson ||
      typeof ResizeObserver === "undefined"
    )
      return;
    const measure = () =>
      desk.style.setProperty("--bar", footer.offsetHeight + "px");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(footer, { box: "border-box" });
    return () => {
      observer.disconnect();
      desk.style.removeProperty("--bar");
    };
  }, [auction, lesson, !!g]);
  const end = useRef<HTMLDivElement>(null);
  const key = [
    s?.gameId,
    s?.roundNumber,
    s?.phase,
    s?.trickNumber,
    s?.myHand.length,
    s?.rummyPhase,
    s?.backgammon?.revision,
    s?.declarerSeat,
    g?.quiz.question,
  ].join("-");
  useEffect(() => {
    compare([]);
    mark("");
    setSync("");
  }, [key]);
  useEffect(() => {
    const receive = ({
      gameId,
      answer,
    }: {
      gameId: string;
      answer: string;
    }) => {
      if (gameId === s?.gameId)
        chat((rows) => [...rows, { you: false, text: answer }]);
    };
    socket.on("game:answer", receive);
    return () => {
      socket.off("game:answer", receive);
    };
  }, [socket, s?.gameId]);
  useEffect(() => {
    if (log.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [log]);
  useEffect(() => {
    setSeen([]);
    setAutomatic(true);
    chat([]);
    open("");
    setChallenge(false);
  }, [s?.gameId]);
  useEffect(() => {
    if (replay && !topic) open("");
  }, [topic, replay]);
  const paused = s?.pausedBy !== undefined;
  function ask() {
    if (!s || (!input.trim() && !cards.length)) return;
    const question = input.trim() || "Compare my choices";
    chat((rows) => [
      ...rows,
      { you: true, text: [question, ...cards].join(" · ") },
    ]);
    socket.emit("game:ask", { gameId: s.gameId, question, cards });
    write("");
    compare([]);
  }
  function quiz(i: number) {
    if (!s || !g || feedback) return;
    const correct = i === g.quiz.answer;
    mark(
      (correct
        ? "Correct. "
        : "The correct answer is “" +
          g.quiz.choices[g.quiz.answer] +
          "”" +
          (/[.!?]$/.test(g.quiz.choices[g.quiz.answer]) ? " " : ". ")) +
        g.quiz.why,
    );
    if (data?.user)
      playerApi("club", { action: "lesson", game: s.gameType, correct })
        .then(() => setSync("Saved to your profile."))
        .catch(() => setSync("Progress couldn’t sync."));
    else setSync("Create an account to track future quizzes.");
  }
  return (
    <div className="play-desk" data-ready={!!g} data-lesson={lesson}>
      <div className="play-surface" inert={paused}>
        {children}
      </div>
      {s && g && (
        <>
          {paused && (
            <div className="pause-cover">
              <div>
                <h2>Game paused</h2>
                <p>
                  {s.players[s.pausedBy!]?.displayName} paused the table. Any
                  seated player can resume.
                </p>
                <button
                  onClick={() =>
                    socket.emit("game:pause", {
                      gameId: s.gameId,
                      paused: false,
                    })
                  }
                >
                  Resume game
                </button>
              </div>
            </div>
          )}
          <footer
            ref={bar}
            className="desk-bar"
            data-auction-lesson={auction && lesson}
          >
            {lesson &&
              (auction ? (
                <p className="auction-tip" role="status">
                  <strong>{tip.slice(0, stop)}</strong>
                  {tip.slice(stop)}
                </p>
              ) : (
                <button className="coach-preview" onClick={() => open("Coach")}>
                  {g.tip}
                </button>
              ))}
            <div>
              <button onClick={() => open("Rules")}>Rules</button>
              {!!g.ranks.length && (
                <button onClick={() => open("Rankings")}>
                  {g.trump.length ? "Trump & ranks" : "Card ranks"}
                </button>
              )}
              {lesson && <button onClick={() => open("Coach")}>Coach</button>}
              {s.phase !== "game_over" && !paused && (
                <button
                  onClick={() =>
                    socket.emit("game:pause", {
                      gameId: s.gameId,
                      paused: true,
                    })
                  }
                >
                  Pause
                </button>
              )}
            </div>
          </footer>
          {teaching && topic && (
            <AuctionLessons
              key={s.gameId + topic}
              s={s}
              topic={topic}
              replay={replay}
              close={() => {
                setSeen((old) => (old.includes(topic) ? old : [...old, topic]));
                open("");
              }}
            />
          )}
          {s.gameType === "backgammon" && panel === "Rules" ? (
            <RulesModal gameType="backgammon" open onClose={() => open("")} />
          ) : (
            <Dialog
              open={!!panel && !replay}
              onClose={() => open("")}
              titleId="tools-title"
            >
              <section className="ca-sheet tools-sheet">
                <header>
                  <h2 id="tools-title">
                    {auction && panel === "Rankings"
                      ? "Card rankings"
                      : g.title + " · " + panel}
                  </h2>
                  <button onClick={() => open("")}>Close</button>
                </header>
                {panel === "Rules" && g.rules.map((r) => <p key={r}>{r}</p>)}
                {panel === "Rankings" && auction && g.auctionRanks && (
                  <AuctionRanks ranks={g.auctionRanks} trump={s.trumpSuit} />
                )}
                {panel === "Rankings" && !(auction && g.auctionRanks) && (
                  <>
                    <strong>
                      {g.trump.length
                        ? "Trump · strongest first"
                        : s.gameType === "rummy"
                          ? "Melds and values"
                          : "No active trump"}
                    </strong>
                    <ol className="rank-strip">
                      {g.trump.map((v, i) => (
                        <li key={v}>
                          <small>{i + 1}</small>
                          {v}
                        </li>
                      ))}
                    </ol>
                    <strong>
                      {s.gameType === "rummy"
                        ? "Card values"
                        : "Plain suits · strongest first"}
                    </strong>
                    {g.ranks.map((r) => (
                      <p key={r} className="rank-row">
                        {r}
                      </p>
                    ))}
                    {auction && (
                      <p>
                        The ace of hearts is always the third strongest trump.
                      </p>
                    )}
                  </>
                )}
                {panel === "Coach" && (
                  <>
                    {auction && lesson && s.config.targetScore === 120 && (
                      <>
                        {topic && (
                          <button onClick={() => open("Lesson")}>
                            Review this lesson
                          </button>
                        )}
                        <label>
                          <input
                            type="checkbox"
                            checked={automatic}
                            onChange={(e) => setAutomatic(e.target.checked)}
                          />
                          Show new lessons automatically
                        </label>
                      </>
                    )}
                    <div className="coach-note">
                      <b>{auction ? "Why this move?" : "At this table"}</b>
                      <p>{g.tip}</p>
                    </div>
                    <details>
                      <summary>Strategy and rules</summary>
                      {g.rules.map((t) => (
                        <p key={t}>{t}</p>
                      ))}
                    </details>
                    <button onClick={() => setChallenge(!challenge)}>
                      {challenge ? "Hide quiz" : "Test me"}
                    </button>
                    {challenge && (
                      <div className="coach-note">
                        <p>{g.quiz.question}</p>
                        {g.quiz.choices.map((c, i) => (
                          <button
                            key={c}
                            disabled={!!feedback}
                            onClick={() => quiz(i)}
                          >
                            {c}
                          </button>
                        ))}
                        <p role="status">{feedback}</p>
                        <small>{sync}</small>
                      </div>
                    )}
                    <strong>Ask the coach</strong>
                    {!!g.moves.length && (
                      <>
                        <p>Pick up to two choices to compare.</p>
                        <div className="pick-compare">
                          {g.moves.map((m) => (
                            <button
                              key={m.label}
                              aria-pressed={cards.includes(m.label)}
                              onClick={() =>
                                compare((old) =>
                                  old.includes(m.label)
                                    ? old.filter((x) => x !== m.label)
                                    : [...old.slice(-1), m.label],
                                )
                              }
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {log.map((m, i) => (
                      <p className="answer-row" data-you={m.you} key={i}>
                        <b>{m.you ? "You" : "Coach"}</b>
                        <br />
                        {m.text}
                      </p>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        ask();
                      }}
                    >
                      <input
                        maxLength={450}
                        value={input}
                        onChange={(e) => write(e.target.value)}
                        placeholder="Why make this move?"
                        aria-label="Ask the coach"
                      />
                      <button>Ask</button>
                    </form>
                    <div ref={end} />
                  </>
                )}
              </section>
            </Dialog>
          )}
        </>
      )}
    </div>
  );
}
