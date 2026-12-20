import type { Card } from "@card-game/shared-types";
const symbol: Record<string, string> = { H: "♥", D: "♦", C: "♣", S: "♠" };
const suitName: Record<string, string> = {
  H: "Hearts",
  D: "Diamonds",
  C: "Clubs",
  S: "Spades",
};
const rank = (c: Card) => ["J", "Q", "K", "A"][c.rank - 11] ?? String(c.rank);
const id = (c: Card) => rank(c) + symbol[c.suit];
const cardName = (c: Card) =>
  (["Jack", "Queen", "King", "Ace"][c.rank - 11] ?? String(c.rank)) +
  " of " +
  suitName[c.suit];
const red = (s: string) => s === "H" || s === "D";
// Vector pips avoid the emoji substitution and clipping of system suit fonts.
const pips: Record<string, string> = {
  H: "M20 36C16 31 2 22 2 12C2 1 15 -1 20 8C25 -1 38 1 38 12C38 22 24 31 20 36Z",
  D: "M20 0L35 20L20 40L5 20Z",
  C: "M18 27C12 35 1 31 1 22C1 16 7 12 13 14C6 2 24 -5 29 6Q31 10 27 14C33 12 39 16 39 22C39 31 28 35 22 27Q22 34 28 38H12Q18 34 18 27Z",
  S: "M20 1C17 7 2 15 2 23C2 32 13 35 18 27Q18 34 12 39H28Q22 34 22 27C27 35 38 32 38 23C38 15 23 7 20 1Z",
};
function Pip({ suit }: { suit: string }) {
  return (
    <svg
      className="ca-pip"
      viewBox="0 0 40 40"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={pips[suit]} />
    </svg>
  );
}
function Face({ card }: { card: Card }) {
  return (
    <span
      aria-hidden="true"
      className={"ca-face " + (red(card.suit) ? "ca-red" : "")}
    >
      <b>{rank(card)}</b>
      <Pip suit={card.suit} />
      <b>{rank(card)}</b>
    </span>
  );
}

export { symbol, suitName, rank, id, cardName, red, Pip, Face };
