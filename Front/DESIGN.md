# Front design

The frontend's visual identity, so later changes stay consistent. Read this before touching styles.

## Brief

- **Subject:** football trivia built on who was in which Squad, Season by Season.
- **Audience:** football fans playing alone or with friends, on a laptop or a phone.
- **Primary job:** play a Grid Game or explore Connections quickly, and see a Player's history.

## Concept: the sticker album

Every fan knows the sticker album: a page of empty slots, each waiting for one player's sticker.
The Grid Game is exactly that. A Cell is an empty slot, and a correct guess sticks the Player in.
The same language carries the rest: Criteria are foil badges, Players are portrait stickers, and
the Connections Graph is stickers on a page joined by their clubs' colours.

**The one bold thing:** the moment a sticker lands in its slot. Everything else stays quiet.

## Tokens (`src/styles/tokens.css`)

| Name  | Hex       | Use |
| ----- | --------- | --- |
| Turf  | `#0F4D34` | Page background on game screens |
| Line  | `#2F6B50` | Borders and dividers on Turf |
| Chalk | `#F4F6F1` | Slots, panels, text on Turf |
| Ink   | `#18231D` | Text on Chalk |
| Foil  | `#E8B931` | Found, complete, keyboard focus |
| Card  | `#E03A2F` | Wrong guesses and errors |

**Type:** Archivo (variable, with a width axis) for everything. Width is the type treatment:
headlines and sticker names are set condensed and heavy (`wdth` 62, weight 800), body text at normal
width. Sentence case everywhere; no all-caps labels.

**Layout:** left-aligned. A thin top bar holds the wordmark and the games. Game screens put
controls in one row above the board, and the board scrolls sideways on narrow screens instead of
shrinking below readable.

**Chain:** one vertical strand. Stickers are joined by handshakes: a short wire in the shared
club's colour (the same club colours as the Connections graph), labelled with the club and Seasons.
The gap still to close is a dashed wire, and the search sits in it, right above the target.

**Phones:** nothing ever floats over the game. On narrow screens a player search is a field-shaped
button that opens a full-screen search sheet: one line saying what you're looking for, the field at
the top (above where the keyboard rises), then the results. Picking closes the sheet, so the
sticker can be seen landing. Touch targets are at least 44px.

## Principles

- A slot looks empty until it is filled: dashed outline, the count of Players who fit, nothing else.
- Stickers are the only things with a shadow and a slight tilt, because they sit on the page.
- Motion only answers the player: a sticker landing, a panel opening. Reduced motion turns it off.
- Results never cover the board: on phones they open in the search sheet; on wide screens, in
  Chain, they push the strand down.
- Words name things as fans do: "Players who fit", not "answers"; "Whole board", not "all".

## Rejected defaults

- A home page of two identical game cards with icons: replaced by a headline and two entries
  that each show a piece of the game itself.
- Material UI's look (the old frontend): replaced by plain CSS on these tokens, so nothing reads as
  a component kit.
