import os
import requests

PIECES = ["wp", "wn", "wb", "wr", "wq", "wk", "bp", "bn", "bb", "br", "bq", "bk"]
OUTPUT_DIR = "peases"
THEME = "neo"
SIZE = 150  # 150px PNGs with transparent background


def download_pieces():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; ChessBoardReader/1.0)"
    }

    for piece in PIECES:
        url = f"https://images.chesscomfiles.com/chess-themes/pieces/{THEME}/{SIZE}/{piece}.png"
        out_path = os.path.join(OUTPUT_DIR, f"{piece}.png")
        print(f"Downloading {piece}.png ...")
        resp = requests.get(url, headers=headers, timeout=15)
        resp.raise_for_status()
        with open(out_path, "wb") as f:
            f.write(resp.content)

    print(f"\nDone! All {len(PIECES)} pieces saved in ./{OUTPUT_DIR}/")


if __name__ == "__main__":
    download_pieces()