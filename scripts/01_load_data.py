"""Load the Spotify CSV into the spotify.tracks_raw MongoDB collection."""

import os
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from pymongo import MongoClient
from tqdm import tqdm

ROOT_DIR = Path(__file__).resolve().parents[1]
load_dotenv(ROOT_DIR / ".env")

MONGO_URI = (
    os.getenv("MONGO_URI")
    or os.getenv("MONGODB_URI")
    or os.getenv("CONNECTION_STRING")
)
DB_NAME = "spotify"
CSV_PATH = ROOT_DIR / "dataset.csv"
# Keep the assignment's safe default; an operator may raise it for a faster
# one-off import over a high-latency connection (for example BATCH_SIZE=10000).
BATCH_SIZE = int(os.getenv("BATCH_SIZE", "1000"))


def require_columns(frame: pd.DataFrame, columns: list[str]) -> None:
    missing = sorted(set(columns) - set(frame.columns))
    if missing:
        raise ValueError(f"dataset.csv has no required columns: {', '.join(missing)}")


def main() -> None:
    if not MONGO_URI:
        raise RuntimeError(
            "Set MONGO_URI in .env (or provide MONGODB_URI in atlas-credentials.env)."
        )
    if not CSV_PATH.exists():
        raise FileNotFoundError(
            f"CSV file not found: {CSV_PATH}. Download the Kaggle dataset and rename it dataset.csv."
        )

    df = pd.read_csv(CSV_PATH)
    int_cols = ["popularity", "duration_ms", "key", "mode", "time_signature"]
    float_cols = [
        "danceability",
        "energy",
        "loudness",
        "speechiness",
        "acousticness",
        "instrumentalness",
        "liveness",
        "valence",
        "tempo",
    ]
    required_columns = [
        "track_id",
        "track_name",
        "album_name",
        "artists",
        "explicit",
        "track_genre",
        *int_cols,
        *float_cols,
    ]
    require_columns(df, required_columns)

    # Pandas reads the source explicit column as bool. This fallback also handles
    # a CSV where it was exported as the strings "true" and "false".
    if not pd.api.types.is_bool_dtype(df["explicit"]):
        df["explicit"] = (
            df["explicit"].astype(str).str.strip().str.lower().map({"true": True, "false": False})
        )

    # Invalid/missing numeric values cannot be represented as BSON integers/floats.
    df[int_cols] = df[int_cols].apply(pd.to_numeric, errors="coerce")
    df[float_cols] = df[float_cols].apply(pd.to_numeric, errors="coerce")
    df = df.dropna(subset=["artists", "track_name", "explicit", *int_cols, *float_cols])
    df[int_cols] = df[int_cols].astype(int)
    df[float_cols] = df[float_cols].astype(float)
    df["explicit"] = df["explicit"].astype(bool)

    records = df.to_dict("records")
    client = MongoClient(MONGO_URI, appname="spotify-nosql-homework")
    try:
        db = client[DB_NAME]
        # Idempotent reruns: raw data is always rebuilt from the CSV.
        db["tracks_raw"].drop()
        print(
            f"Loading {len(records)} tracks into {DB_NAME}.tracks_raw "
            f"(batch size: {BATCH_SIZE}) …"
        )
        for start in tqdm(range(0, len(records), BATCH_SIZE), unit="batch"):
            db["tracks_raw"].insert_many(records[start : start + BATCH_SIZE])

        print(f"Loaded documents: {db.tracks_raw.count_documents({})}")
        print("Example raw document:")
        print(db.tracks_raw.find_one())
    finally:
        client.close()


if __name__ == "__main__":
    main()
