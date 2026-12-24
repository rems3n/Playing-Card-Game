# Auction 45s

The [Railway preview](https://cardarena-web-production.up.railway.app) uses Auction 45s to 120. Choose a private table with 2, 4 or 6 seats or practice against bots. No account is required. Open invites in the browser you intend to play in. Keep using that browser to return to a guest seat.

## House rules

Based on [Merrimack Valley play](https://fortyfives.net/rules). Rules vary by family. Four players form two pairs. Six players form three pairs, with seats 1 and 4, 2 and 5, and 3 and 6 together. Two play head to head. The host can tap two seat numbers before the game starts to set partners. A swap clears ready votes.

1. Deal five each and set aside a face-down three-card kitty. Bid once clockwise from left of dealer. Pass or raise to 15, 20, 25 or 30. The dealer takes 15 if everyone else passes. No matching a bid or double score for 30.
2. The bidder names trump before looking at the kitty. The bidder chooses from eight cards and everyone else chooses from five. Tap the cards to **keep**. A check means keep, a plus marks the kitty, and a gold line marks trump. Confirm one to five cards. With six seats keep at least two so a single deck always covers all draws. The server deals replacements clockwise from left of dealer once all choices are final.
3. The bidder leads. Follow a plain suit or play trump. When void play anything. Follow a trump lead if possible, unless every trump held is among the top three and outranks the lead. The ace of hearts always counts as trump. Highest trump wins, otherwise the highest card in the led suit wins. Winner leads next.
4. Top trumps are 5, J, A♥, the suit ace if different, K and Q, then 10, 9, 8, 7, 6, 4, 3, 2 in every suit. Plain suits start K, Q, J. A plain black ace ranks below J and above 2. The plain diamond ace ranks last. Plain red numbers run high to low and plain black numbers low to high. For example, 2♣ beats 3♣ when clubs are led and another suit is trump. When clubs are trump, 3♣ beats 2♣.
5. Each trick earns five and highest trump played earns five more. If no trump appears there is no bonus. A side that misses its bid loses the bid instead of scoring. First to 120 wins. If the bidding side reaches 120 it wins first. If only the defenders cross, the higher score wins. An exact tie goes to the first tied pair clockwise after the bidder. Deal passes clockwise.

## During a match

Open the menu to check teams, review the last trick, read rules or toggle automatic dealing for everyone. Select a card and confirm to play. After a disconnect, allow 30 seconds before choosing a permanent replacement bot. A rematch needs every remaining human to opt in.

Only seated players can fetch table chat. Messages are temporary. Up to 60 messages and 12 voice notes are available, with a four-hour history window. Notes use mono 12 kHz PCM and are limited to 20 seconds. Give microphone access only to record. Preview or cancel before sending. Audio is fetched on demand.

## Compatibility

The web app and private-room default select 120. Existing six-seat games retain their original teams. Previously saved games at other targets retain their old no-draw auction and ranking. Run the server as a single replica. The active engine and timers run in memory with Redis snapshots for recovery. Postgres stores completed results.
