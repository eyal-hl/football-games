from unidecode import unidecode
import sqlite3

# Connect to your SQLite database
conn = sqlite3.connect('../db.db', timeout=60)
cursor = conn.cursor()

def add_unaccented():
    # Update existing data
    cursor.execute("SELECT player_id, name FROM players")
    rows = cursor.fetchall()

    for player_id, name in rows:
        name_unaccented = unidecode(name)
        cursor.execute("UPDATE players SET name_unaccented = ? WHERE player_id = ?", (name_unaccented, player_id))

def update_league_id():
    cursor.execute("SELECT * FROM leagues")
    rows = cursor.fetchall()
    for _, _, ref, _ in rows:
        league_id = f"{ref.split('/')[1].replace('-', '_')}_{ref.split('/')[-1].replace('-', '_')}"
        cursor.execute("UPDATE leagues SET league_id = ? WHERE ref = ?", (league_id, ref))

# Transfermarkt renames countries now and then. Older rows keep the old name, which splits one
# Nationality into two. Map every old name to the current one.
NATIONALITY_RENAMES = {"Turkey": "Türkiye"}


def normalize_nationalities():
    for old, new in NATIONALITY_RENAMES.items():
        cursor.execute("UPDATE players SET nationality = ? WHERE nationality = ?", (new, old))
        print(f"{old} -> {new}: {cursor.rowcount} players")


if __name__ == "__main__":
    import sys
    {"add-unaccented": add_unaccented, "update-league-id": update_league_id,
     "normalize-nationalities": normalize_nationalities}[sys.argv[1]]()
    conn.commit()
    conn.close()
