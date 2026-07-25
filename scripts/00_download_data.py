"""Download the public Kaggle dataset to dataset.csv for the import script."""

from pathlib import Path
import shutil

import kagglehub

ROOT_DIR = Path(__file__).resolve().parents[1]
DATASET_HANDLE = "maharshipandya/-spotify-tracks-dataset"
DESTINATION = ROOT_DIR / "dataset.csv"
CACHE_DIR = ROOT_DIR / ".kagglehub"


def main() -> None:
    if DESTINATION.exists():
        print(f"{DESTINATION.name} already exists; download skipped.")
        return

    # Equivalent to kagglehub.dataset_download(DATASET_HANDLE), with output_dir
    # set inside the repository so the cache remains local and git-ignored.
    downloaded_path = Path(
        kagglehub.dataset_download(DATASET_HANDLE, output_dir=str(CACHE_DIR))
    )
    csv_files = sorted(downloaded_path.rglob("*.csv"))
    if not csv_files:
        raise FileNotFoundError(f"No CSV file was found in {downloaded_path}")

    source = csv_files[0]
    shutil.copy2(source, DESTINATION)
    print(f"Downloaded {source.name} to {DESTINATION}")


if __name__ == "__main__":
    main()
