import requests
from bs4 import BeautifulSoup
from const import HEADERS, BASE_URL, DB_PATH, TEAMS_LINKS_INFIX, CHAMPION_LINK_INFIX, SLEEP_TIME
import time
import sqlite3
from datetime import datetime
from unidecode import unidecode

RUN_LAST_YEAR_AGAIN = True
FORCE_UPDATE = False

sql_commands = {
    "create_player_team_table": """
        CREATE TABLE IF NOT EXISTS playerTeam (
            player_id INTEGER,
            year INTEGER,
            player_number INTEGER,
            team_id TEXT,
            age_at_club INTEGER,
            position TEXT,
            PRIMARY KEY (player_id, year, team_id),
            FOREIGN KEY (player_id) REFERENCES players(player_id),
            FOREIGN KEY (team_id) REFERENCES teams(team_id)
        );
    """,
    "create_player_team_index": """
        CREATE INDEX IF NOT EXISTS playerTeam_team_year ON playerTeam (team_id, year);
    """,
    "create_team_season_table": """
        CREATE TABLE IF NOT EXISTS teamSeason (
            team_id TEXT,
            year INTEGER,
            league_id TEXT,
            PRIMARY KEY (team_id, year),
            FOREIGN KEY (team_id) REFERENCES teams(team_id),
            FOREIGN KEY (league_id) REFERENCES leagues(league_id)
        );
    """,
    "create_scrape_log_table": """
        CREATE TABLE IF NOT EXISTS scrapeLog (
            page TEXT PRIMARY KEY,
            result INTEGER
        );
    """,
    "create_specials_table": """
        CREATE TABLE IF NOT EXISTS specials (
            name TEXT UNIQUE,
            special_id TEXT UNIQUE PRIMARY KEY,
            ref TEXT,
            img_ref TEXT,
            type TEXT
        );
    """,
    "create_special_team_table": """
        CREATE TABLE IF NOT EXISTS specialTeam (
            special_id TEXT,
            year INTEGER,
            team_id TEXT,
            PRIMARY KEY (special_id, year, team_id),
            FOREIGN KEY (special_id) REFERENCES specials(special_id),
            FOREIGN KEY (team_id) REFERENCES teams(team_id)
        );
    """,
    "create_leagues_table": """
        CREATE TABLE IF NOT EXISTS leagues (
            name TEXT UNIQUE,
            league_id TEXT UNIQUE PRIMARY KEY,
            img_ref TEXT
        );
    """,
    "create_teams_table": """
        CREATE TABLE IF NOT EXISTS teams (
            name TEXT UNIQUE,
            league_id TEXT,
            ref TEXT,
            team_id TEXT UNIQUE PRIMARY KEY,
            img_ref TEXT
            );
            """,
    "create_players_table": """
        CREATE TABLE IF NOT EXISTS players (
            player_id INTEGER UNIQUE PRIMARY KEY,
            name TEXT,
            name_unaccented TEXT,  
            img_ref TEXT,
            birth_date DATE,
            nationality TEXT,
            ref TEXT
            );
            """,
}

def get_response(url, retries=10):
    """Get response from the URL with retries."""
    for attempt in range(retries):
        time.sleep(SLEEP_TIME)

        try:
            response = requests.get(url, headers=HEADERS)
            if response.status_code == 200:
                return response
            else:
                if response.status_code == 503:
                    print(f"Attempt {attempt + 1}: Received 503 Service Unavailable for {url}. Retrying...")
                    time.sleep(60)
                else:
                    print(f"Attempt {attempt + 1}: Failed to fetch {url}, status code: {response.status_code}")
        except requests.RequestException as e:
            print(f"Attempt {attempt + 1}: Error fetching {url}: {e}")
    print(f"WTF Gave up fetching {url} after {retries} attempts.")
    return None

# Custom adapter for datetime objects
def adapt_datetime(dt):
    return dt.strftime("%Y-%m-%d")

def full_year(year):
    return f"20{year}" if int(year) < 50 else f"19{year}"

# Register the adapter
sqlite3.register_adapter(datetime, adapt_datetime)
conn = sqlite3.connect(DB_PATH)
cursor = conn.cursor()


def handle_teams(teams_list):
    conn.commit()
    insert_teams_to_teams_table(cursor, teams_list)
    conn.commit()
    for team in teams_list:
        players, players_team = get_players_from_team(team[2], team[3])
        insert_player_team_to_player_team_table(cursor, players_team)
        conn.commit()
        insert_players_to_players_table(cursor, players)
        conn.commit()


def insert_teams_to_teams_table(cursor, teams_list):
    cursor.executemany(
        """
        INSERT OR IGNORE INTO teams (name, league_id, ref, team_id, img_ref)
        VALUES (?, ?, ?, ?, ?);
    """,
        teams_list,
    )


def insert_players_to_players_table(cursor, players_list):
    # Modify the query to include the new column
    cursor.executemany(
        """
        INSERT OR IGNORE INTO players (player_id, name, name_unaccented, img_ref, birth_date, nationality, ref)
        VALUES (?, ?, ?, ?, ?, ?, ?);
    """,
        [
            (
                player[0],
                player[1],
                unidecode(player[1]),
                player[2],
                player[3],
                player[4],
                player[5],
            )
            for player in players_list
        ],
    )


def insert_player_team_to_player_team_table(cursor, player_team_list):
    cursor.executemany(
        """
        INSERT OR IGNORE INTO playerTeam (player_id, year, player_number, team_id, age_at_club, position)
        VALUES (?, ?, ?, ?, ?, ?);
    """,
        player_team_list,
    )


def insert_special_to_specials_table(special):
    cursor.execute(
        """
        INSERT OR IGNORE INTO specials (name, special_id, ref, img_ref, type)
        VALUES (?, ?, ?, ?, ?);
    """,
        special,
    )


def insert_special_team_to_special_team_table(special_team_list):
    cursor.executemany(
        """
        INSERT OR IGNORE INTO specialTeam (special_id, year, team_id)
        VALUES (?, ?, ?);
    """,
        special_team_list,
    )


def insert_league_to_leagues_table(cursor, name, ref, img_ref):
    cursor.execute(
        """
        INSERT INTO leagues (name, league_id, img_ref)
        VALUES (?, ?, ?);
    """,
        (
            name,
            f"{ref.split('/')[1].replace('-', '_')}_{ref.split('/')[-1].replace('-', '_')}",
            img_ref,
        ),
    )


def get_max_year_from_team(cursor, team):
    cursor.execute("""select max(year) from playerTeam where team_id = ?""", (team,))
    return cursor.fetchone()[0]

def get_max_year():
    cursor.execute("""select max(year) from playerTeam""")
    return cursor.fetchone()[0]

def check_if_team_exists(team_id:str):
    cursor.execute("""select * from teams where team_id = ?""", (team_id,))
    return cursor.fetchone() is not None

def get_players_from_team(team_url, team_id):
    year = int(team_url.split("/")[-1])
    squad_url = "/".join(team_url.split("/")[:-1]) + "/"
    all_players = []
    all_playersTeam = []
    print("Starting with", team_url)
    start_team_time = time.time()
    while True:
        players_exists = get_max_year_from_team(cursor, team_id) == year and not FORCE_UPDATE
        if players_exists:
            print(f"{team_id} already have {year} in the database")
        if players_exists and not RUN_LAST_YEAR_AGAIN:
            break

        # if players exist and not DO_LAST_YEAR then break here
        output = get_players_from_squad(squad_url, year, team_id)
        if output == "Error":
            if year <= 1960:
                break
            year -= 1
            continue
        all_players += output[0]
        all_playersTeam += output[1]
        if players_exists and RUN_LAST_YEAR_AGAIN:
            break
        year -= 1

    end_team_time = time.time()
    print(team_url, "took", str(end_team_time - start_team_time), "seconds")
    return all_players, all_playersTeam


def get_players_from_squad(team_url: str, year: int, team_id: str):
    url = BASE_URL + team_url + str(year)

    # Send a GET request to the URL
    response = get_response(url)

    # Check if the request was successful (status code 200)
    if response and response.status_code == 200:
        # Parse the HTML content of the page
        soup = BeautifulSoup(response.text, "html.parser")

        # Find the div with class 'responsive-table'
        responsive_div = soup.find("div", class_="responsive-table")

        # Check if the div was found
        if responsive_div:
            # Find the table with class 'items' inside the responsive div
            items_table = responsive_div.find("table", class_="items")

            # Check if the table was found
            if items_table:
                # Extract all rows from the table

                player_list = []
                player_team_list = []
                rows = items_table.find_all("tr", class_=["odd", "even"])
                for row in rows:
                    player_number_elem = row.select_one(".rn_nummer")
                    player_number = (
                        player_number_elem.text.strip() if player_number_elem else None
                    )
                    player_number = int(player_number) if player_number != "-" else None

                    # Extracting image link
                    image_link_elem = row.select_one(".bilderrahmen-fixed.lazy")
                    img_ref = image_link_elem["data-src"] if image_link_elem else None

                    # Extracting player name
                    player_name_elem = row.select_one(".hauptlink")
                    player_name = (
                        player_name_elem.text.strip() if player_name_elem else None
                    )

                    # Extracting birth date
                    birth_date_elem = row.select_one("td.zentriert:nth-of-type(3)")
                    birth_date_text = (
                        birth_date_elem.text.strip() if birth_date_elem else None
                    )

                    birth_date, age_at_club = map(
                        str.strip,
                        birth_date_text.rsplit("(", 1)
                        if birth_date_text
                        else (None, None),
                    )
                    age_at_club = (
                        int(age_at_club[:-1])
                        if (age_at_club != "-)" and age_at_club != "N/A)")
                        else None
                    )
                    birth_date = (
                        datetime.strptime(birth_date, "%d.%m.%Y")
                        if (birth_date != "-" and birth_date != "N/A" and birth_date != "")
                        else None
                    )

                    # Extracting nationality
                    nationality_elem = row.select_one(".flaggenrahmen")
                    nationality = (
                        nationality_elem["title"] if nationality_elem else None
                    )

                    # Extracting profile reference
                    profile_ref_elem = row.select_one(".hauptlink a")
                    ref = profile_ref_elem["href"] if profile_ref_elem else None
                    player_id = int(ref.split("/")[-1])

                    position_elem = row.select(".posrela table td:nth-of-type(1)")[-1]
                    position = position_elem.text.strip() if position_elem else None

                    player_list.append(
                        (player_id, player_name, img_ref, birth_date, nationality, ref)
                    )
                    player_team_list.append(
                        (player_id, year, player_number, team_id, age_at_club, position)
                    )
                # print(rows[-1])
                # Print or return the rows as needed
                return player_list, player_team_list
            else:
                return "Error"
        else:
            print("Div with class 'responsive-table' not found.")

    # Return an empty list if something went wrong
    return "Error"


def get_teams_from_league(league_code):
    url = (
            BASE_URL + '/'
            + "_".join(league_code.split("_")[:-1])
            + TEAMS_LINKS_INFIX
            + league_code.split("_")[-1]
    )
    # Send a GET request to the URL
    response = get_response(url)

    # Check if the request was successful (status code 200)
    if response and response.status_code == 200:
        # Parse the HTML content of the page
        soup = BeautifulSoup(response.text, "html.parser")

        # Find the div with class 'responsive-table'
        responsive_div = soup.find("div", class_="responsive-table")

        # Check if the div was found
        if responsive_div:
            # Find the table with class 'items' inside the responsive div
            items_table = responsive_div.find("table", class_="items")

            # Check if the table was found
            if items_table:
                # Extract all rows from the table
                rows = items_table.find_all("td", class_="zentriert no-border-rechts")

                data_list = []

                # Iterate over each row and extract the required information

                for row in rows:
                    # Find the 'a' tag inside each 'td'
                    a_tag = row.find("a")
                    # Extract title and href attributes from the 'a' tag
                    title = a_tag.get("title") if a_tag else None
                    href = a_tag.get("href") if a_tag else None

                    # Find the 'img' tag inside 'td' to get the image source
                    img_src = row.find("img")["src"] if row.find("img") else None

                    # Append the data as a tuple to the list
                    data_list.append(
                        (
                            title,
                            league_code,
                            href,
                            href.split("/")[1].replace("-", "_"),
                            img_src,
                        )
                    )

                # Print or return the rows as needed
                return data_list
            else:
                print("Table with class 'items' not found.")
        else:
            print("Div with class 'responsive-table' not found.")
    else:
        print(f"Failed to fetch the page. Status code: {response.status_code}")

    # Return an empty list if something went wrong
    raise "Error retrieving the web page. Status code: " + str(response.status_code)


def print_tuple_list(tuple_list):
    print("\n".join(list(map(lambda x: str(x), tuple_list))))


def get_leagues():
    cursor.execute("""select * from leagues""")
    leagues = cursor.fetchall()
    return leagues


def execute_sql_commands(cursor, commands):
    for command in commands.values():
        cursor.execute(command)


def update_squads():
    leagues = get_leagues()
    for league in leagues:
        print(
            f"--------------------------------------Starting with the {league[0]}--------------------------------------"
        )
        teams = get_teams_from_league(league[1])
        handle_teams(teams)


def get_league_title_image(url):
    response = get_response(url)

    # Check if the request was successful (status code 200)
    if response and response.status_code == 200:
        # Parse the HTML content of the page
        soup = BeautifulSoup(response.text, "html.parser")

        # Find the div with class 'responsive-table'
        outer_box_of_trophy = soup.find("div", class_="large-4 columns")

        # Check if the div was found
        if outer_box_of_trophy:
            # Find the table with class 'items' inside the responsive div
            image_box = outer_box_of_trophy.find("div", class_="box")
            if image_box:
                img_ref = image_box.find("img")["src"] if image_box.find("img") else None
                return img_ref


def get_specials():
    cursor.execute("""select * from specials""")
    specials = cursor.fetchall()
    return specials


def get_special_teams_for_trophy_winner(url, special_id, link_place=0):
    response = get_response(url)

    # Check if the request was successful (status code 200)
    if response and response.status_code == 200:
        # Parse the HTML content of the page
        soup = BeautifulSoup(response.text, "html.parser")

        # Find the div with class 'responsive-table'
        responsive_table = soup.find("div", class_="responsive-table")
        special_teams = []
        # Check if the div was found
        if responsive_table:
            # Find the table with class 'items' inside the responsive div
            table = responsive_table.find("table", class_="items")
            if table:
                rows = table.find_all("tr", class_=["odd", "even"])
                for row in rows:
                    squad_code = row.find_all("a")[link_place]["href"] if row.find("a") else None
                    if squad_code is None:
                        continue
                    team_id = squad_code.split("/")[1].replace("-", "_")
                    year = int(squad_code.split("/")[-1])
                    special_teams.append((special_id, year, team_id))

        return special_teams

def get_special_teams_for_manager(url, special_id):
    response = get_response(url)

    # Check if the request was successful (status code 200)
    if response and response.status_code == 200:
        # Parse the HTML content of the page
        soup = BeautifulSoup(response.text, "html.parser")

        # Find the div with class 'responsive-table'
        responsive_table = soup.find("div", class_="responsive-table")
        special_teams = []
        # Check if the div was found
        if responsive_table:
            # Find the table with class 'items' inside the responsive div
            table = responsive_table.find("table", class_="items")
            if table:
                rows = table.find_all("tr")
                for row in rows:
                    if ("Manager" in row.text and "Assistant" not in row.text):
                        team_id = row.find('a')["href"].split("/")[1].replace("-", "_")
                        if check_if_team_exists(team_id):
                            tds = row.findAll('td')
                            start = full_year(tds[2].text.split("/")[0])
                            if 'expected' in tds[3].text or tds[3].text.split("/")[0] == '-':
                                end = get_max_year()
                            else:
                                end = full_year(tds[3].text.split("/")[0])
                            for year in range(int(start), int(end) + 1):
                                special_teams.append((special_id, year, team_id))

        return special_teams


def update_special_team():
    specials = get_specials()
    specials_teams = []
    for special in specials:
        print(f"--------------------------------------Starting with the {special[0]}--------------------------------------")
        type = special[4]
        match type:
            case "league_winner":
                specials_teams = get_special_teams_for_trophy_winner(BASE_URL + special[2], special[1], 0)
            case "cup_winner":
                specials_teams = get_special_teams_for_trophy_winner(BASE_URL + special[2], special[1], 1)
            case "manager":
                specials_teams = get_special_teams_for_manager(BASE_URL + special[2], special[1])
            case _:
                print(f"Unknown type {type} in {special}")
                continue
        insert_special_team_to_special_team_table(specials_teams)
        conn.commit()


def add_league_winners_to_special():
    leagues = get_leagues()
    for league in leagues:
        name, code, _ = league
        print(f"--------------------------------------Starting with the {name}--------------------------------------")
        url_suffix = '/' + "_".join(code.split("_")[:-1]) + CHAMPION_LINK_INFIX + code.split("_")[-1]
        url = BASE_URL + url_suffix
        # Send a GET request to the URL
        image_ref = get_league_title_image(url)
        if image_ref is None:
            continue
        # name, special_id, ref, img_ref, type
        insert_special_to_specials_table((f"{name} winner", f"{code}_winner", url_suffix, image_ref, "league_winner"))

    conn.commit()


def league_url(league_code):
    return "/" + "_".join(league_code.split("_")[:-1]) + TEAMS_LINKS_INFIX + league_code.split("_")[-1]


def get_teams_from_league_season(league_code, year):
    """Teams in a League in one Season, as (name, league_id, ref, team_id, img_ref) tuples.

    Returns None if the page couldn't be fetched, and [] if Transfermarkt has no table for
    that Season. For a Season before the League existed it silently serves the current
    Season instead, so every team link must carry the Season we asked for.
    """
    response = get_response(BASE_URL + league_url(league_code) + f"/saison_id/{year}")
    if response is None:
        return None
    soup = BeautifulSoup(response.text, "html.parser")
    div = soup.find("div", class_="responsive-table")
    table = div.find("table", class_="items") if div else None
    if table is None:
        return []
    teams = []
    for td in table.find_all("td", class_="zentriert no-border-rechts"):
        a = td.find("a")
        if a is None or not a.get("href"):
            continue
        href = a["href"]
        if not href.endswith(f"/saison_id/{year}"):
            return []
        img = td.find("img")
        teams.append((a.get("title"), league_code, href, href.split("/")[1].replace("-", "_"),
                      img["src"] if img else None))
    return teams


def logged(page):
    cursor.execute("select result from scrapeLog where page = ?", (page,))
    row = cursor.fetchone()
    return None if row is None else row[0]


def log(page, result):
    cursor.execute("INSERT OR REPLACE INTO scrapeLog (page, result) VALUES (?, ?)", (page, result))


def scrape_league_seasons(first_year=1960, last_year=None):
    """Record which League every Team was in, Season by Season (teamSeason).

    Walks each League back from `last_year` and stops at the first Season Transfermarkt
    doesn't have. Teams found this way that weren't known yet are added to `teams`.
    Resumable: pages already fetched are in scrapeLog.
    """
    last_year = last_year or get_max_year()
    for league_name, league_code, _ in get_leagues():
        print(f"---------- {league_name} ----------")
        for year in range(last_year, first_year - 1, -1):
            page = f"league:{league_code}:{year}"
            done = logged(page)
            if done is not None:
                if done == 0:
                    break
                continue
            teams = get_teams_from_league_season(league_code, year)
            if teams is None:
                print(f"Could not fetch {page}; will retry next run")
                continue
            log(page, len(teams))
            if teams:
                insert_teams_to_teams_table(cursor, teams)
                cursor.executemany("INSERT OR REPLACE INTO teamSeason (team_id, year, league_id) VALUES (?, ?, ?)",
                                   [(t[3], year, league_code) for t in teams])
            conn.commit()
            print(league_code, year, len(teams), "teams")
            if not teams:
                break
    # A Team's `league_id` is the League of its latest known Season.
    cursor.execute("""
        UPDATE teams SET league_id = (
            SELECT ts.league_id FROM teamSeason ts WHERE ts.team_id = teams.team_id ORDER BY ts.year DESC LIMIT 1)
        WHERE EXISTS (SELECT 1 FROM teamSeason ts WHERE ts.team_id = teams.team_id)""")
    conn.commit()


def scrape_missing_squads():
    """Scrape the Squad of every Team-Season in teamSeason that has no Squad Memberships yet."""
    cursor.execute("""
        SELECT ts.team_id, ts.year, t.ref FROM teamSeason ts JOIN teams t ON t.team_id = ts.team_id
        WHERE NOT EXISTS (SELECT 1 FROM playerTeam pt WHERE pt.team_id = ts.team_id AND pt.year = ts.year)
        ORDER BY ts.year DESC, ts.team_id""")
    missing = cursor.fetchall()
    print(len(missing), "Team-Seasons without a Squad")
    for i, (team_id, year, ref) in enumerate(missing, 1):
        page = f"squad:{team_id}:{year}"
        if logged(page) is not None:
            continue
        output = get_players_from_squad(ref.rsplit("/", 1)[0] + "/", year, team_id)
        if output == "Error":
            log(page, 0)
        else:
            players, player_teams = output
            insert_players_to_players_table(cursor, players)
            insert_player_team_to_player_team_table(cursor, player_teams)
            log(page, len(player_teams))
        conn.commit()
        if i % 50 == 0:
            print(f"{i}/{len(missing)} squads")


def refresh_recent_squads(seasons=2):
    """Re-scrape the Squads of the latest Seasons, to pick up Players who joined after the last scrape.

    Only adds Squad Memberships (INSERT OR IGNORE); nobody is removed. Resumable via scrapeLog.
    """
    cursor.execute("SELECT max(year) FROM teamSeason")
    latest = cursor.fetchone()[0]
    first = latest - seasons + 1
    cursor.execute("""
        SELECT ts.team_id, ts.year, t.ref FROM (
            SELECT team_id, year FROM teamSeason WHERE year >= ?
            UNION SELECT team_id, year FROM playerTeam WHERE year >= ?
        ) ts JOIN teams t ON t.team_id = ts.team_id
        ORDER BY ts.year DESC, ts.team_id""", (first, first))
    todo = cursor.fetchall()
    print(len(todo), f"Team-Seasons to refresh ({first}-{latest})")
    for i, (team_id, year, ref) in enumerate(todo, 1):
        page = f"refresh:{team_id}:{year}"
        if logged(page) is not None:
            continue
        cursor.execute("SELECT count(*) FROM playerTeam WHERE team_id = ? AND year = ?", (team_id, year))
        before = cursor.fetchone()[0]
        output = get_players_from_squad(ref.rsplit("/", 1)[0] + "/", year, team_id)
        if output == "Error":
            log(page, -1)
        else:
            players, player_teams = output
            insert_players_to_players_table(cursor, players)
            insert_player_team_to_player_team_table(cursor, player_teams)
            cursor.execute("SELECT count(*) FROM playerTeam WHERE team_id = ? AND year = ?", (team_id, year))
            log(page, cursor.fetchone()[0] - before)  # how many Players were new
        conn.commit()
        if i % 50 == 0:
            print(f"{i}/{len(todo)} squads refreshed")


if __name__ == "__main__":
    import argparse

    steps = {
        "squads": update_squads,  # every current Team, walking back through its Seasons
        "league-winners": add_league_winners_to_special,
        "specials": update_special_team,
        "league-seasons": scrape_league_seasons,
        "missing-squads": scrape_missing_squads,
        "refresh-squads": refresh_recent_squads,  # re-scrape the latest 2 Seasons for late transfers
    }
    parser = argparse.ArgumentParser(description="Scrape Transfermarkt into db.db. Run from the scraper/ folder.")
    parser.add_argument("steps", nargs="+", choices=steps)
    args = parser.parse_args()

    execute_sql_commands(cursor, sql_commands)
    start_time = datetime.now()
    for step in args.steps:
        print(f"===== {step} =====")
        steps[step]()
    print("Finished in " + str(datetime.now() - start_time))
    conn.close()
