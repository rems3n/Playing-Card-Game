import { useState } from "react";
import { Suit, type Guide } from "@card-game/shared-types";
import { red, suitName, symbol } from "./TableCards";

export function AuctionRanks({
  ranks,
  trump,
}: {
  ranks: NonNullable<Guide["auctionRanks"]>;
  trump?: Suit;
}) {
  const [example, setExample] = useState(Suit.Spades);
  const active = trump ?? example;
  const columns = [active, ...Object.values(Suit).filter((s) => s !== active)];
  const trumps = ranks[active].trump;
  return (
    <div className="auction-ranks">
      {trump ? (
        <strong>{suitName[trump]} are trump.</strong>
      ) : (
        <label>
          Preview trump
          <select
            value={example}
            onChange={(e) => setExample(e.target.value as Suit)}
          >
            {Object.values(Suit).map((s) => (
              <option key={s} value={s}>
                {symbol[s]} {suitName[s]}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>
        {!trump && "No one has chosen trump yet. "}The ace of hearts <b>A♥</b>{" "}
        is always the third strongest trump.
      </p>
      <div className="rank-scale">
        <span>Strongest</span>
        <table
          aria-label={"Card strength with " + suitName[active] + " as trump"}
        >
          <thead>
            <tr>
              <th scope="col">Rank</th>
              {columns.map((s, i) => (
                <th key={s} data-suit={s} scope="col">
                  {i ? suitName[s] : "Trump " + symbol[s]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trumps.map((card, i) => (
              <tr key={card}>
                <th scope="row">{i + 1}</th>
                {columns.map((s, j) => {
                  const value = j === 0 ? card : ranks[s].plain[i];
                  const ace = value === "A♥";
                  return (
                    <td key={s} data-red={ace || red(s)} data-ace={ace}>
                      {value ?? ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <span>Weakest</span>
      </div>
      <p>
        Read down each column. Any trump beats any non-trump card. If no one
        plays a trump, the strongest card in the first suit wins.
      </p>
    </div>
  );
}
