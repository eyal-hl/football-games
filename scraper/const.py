from pathlib import Path
HEADERS = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3'}

BASE_URL = 'https://www.transfermarkt.com'
DB_PATH = str(Path(__file__).resolve().parent.parent / 'db.db')  # the repo's db.db, on any OS


SLEEP_TIME = 1