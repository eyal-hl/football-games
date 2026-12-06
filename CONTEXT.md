# Football Explorer

Football trivia games and exploration tools built on a scraped history of which players were in which club squads, season by season. Two games exist today: the Grid Game and the Connections Game.

## Language

### Football data

**Player**:
A footballer who has been in at least one scraped Squad. Identified by their Transfermarkt player number.
_Avoid_: Footballer, node (outside the Connections Graph)

**Team**:
A club. In each Season a Team is in at most one scraped League. Its current League is the League of its latest recorded Season.
_Avoid_: Club, squad, verein

**League**:
A domestic competition that is scraped Season by Season. Every Team that played in it in any covered Season is collected (see Coverage).
_Avoid_: Competition, wettbewerb

**Team-Season**:
One Team in one Season, together with the League it was in that Season (if that League is scraped).
_Avoid_: Team-year

**Season**:
A single football season, written as Transfermarkt's season number. For autumn-to-spring Leagues it is the year the season starts (2023 means 2023/24). For calendar-year Leagues (Brazil, MLS, Argentina) it is the previous year (2024 means the 2025 season).
_Avoid_: Year (in prose), saison

**Squad**:
The Players registered to one Team in one Season, including Players who never appeared in a match.
_Avoid_: Roster, lineup, team (when you mean a specific Season)

**Squad Membership**:
One Player being in one Team's Squad for one Season, with their shirt number, position and age that Season.
_Avoid_: Player-team, spell, stint

**Nationality**:
A Player's primary nationality: the first one Transfermarkt lists for them, under its current country name. A Player has exactly one.
_Avoid_: Country, citizenship

### Specials

**Special**:
A label attached to specific Team-Seasons: a Title or a Manager.
_Avoid_: Achievement, trophy (as the umbrella term)

**Title**:
A Special marking that a Team won a competition in a Season. It is either a league title or a cup title.
_Avoid_: Trophy, championship

**Manager**:
A Special marking the Team-Seasons a particular head coach was in charge of. Assistant roles don't count.
_Avoid_: Coach, trainer

### Relationships between Players

**Teammates**:
Two Players who were in the same Team's Squad in the same Season. Playing in the same match together is not required.
_Avoid_: Played together, link

**Connection**:
The list of Team-Seasons in which two specific Players were Teammates. If there are none, they are not connected.
_Avoid_: Link, edge (outside the Connections Graph)

**Path**:
The shortest chain of Teammates from one Player to another. Players or Teams can be excluded so a different Path is found.
_Avoid_: Route, degrees of separation

### Grid Game

**Grid Game**:
A game where the player names footballers who satisfy both the row Criterion and the column Criterion of each Cell.
_Avoid_: Grid, tic-tac-toe, immaculate grid

**Criterion**:
A condition a Player can satisfy. It is one of: a Nationality, a Team, a League, a Title, a Manager, or another Player.
_Avoid_: Filter (the code's name for it), category

**Cell**:
The meeting point of one row Criterion and one column Criterion.
_Avoid_: Grid item, square

**Answer**:
A Player who satisfies both Criteria of a Cell. A Team, League, Title or Manager Criterion is checked per Squad Membership: for a League, the League the Team was in that Season. A Player Criterion means "was Teammates with that Player". The two Criteria may be met in different Seasons.
_Avoid_: Solution, result

**Preset**:
A saved list of Criteria that the Grid Game draws its rows and columns from at random.
_Avoid_: Filter set, config

### Connections Game

**Connections Game**:
An exploration tool where the user adds Players to a graph and sees every Connection among them.
_Avoid_: Connect players, graph game

**Connections Graph**:
The visual graph of the Connections Game: Players are nodes and Connections are edges, with one edge per shared Team.
_Avoid_: Network, tree

## Relationships

- A **Squad** is the set of **Squad Memberships** for one **Team** and one **Season**.
- A **Title** or **Manager** applies to a **Team** in a **Season**. A **Player** "won a Title" or "played under a Manager" through a **Squad Membership** in that same Team and Season.
- Two **Players** are **Teammates** if they share at least one Team and Season. Their **Connection** lists every such Team and Season.
- A **Path** is a chain of **Teammates**.

## Coverage

- A League is covered from its earliest Season on Transfermarkt (or 1960) up to the latest scraped Season.
- Every Team-Season in a covered League has its Squad collected, including Teams that later dropped out of every scraped League.
- Teams that are in a scraped League today also have Squads for Seasons spent outside scraped Leagues (for example a lower division). Those Team-Seasons have no League. See ADR 0003.
