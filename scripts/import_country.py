"""Importa datos y entregables públicos desde un commit de un repositorio de país."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "catalog.json"


def from_git(repository: Path, *args: str) -> bytes:
    return subprocess.check_output(["git", "-C", str(repository), *args])


def import_country(identifier: str, repository: Path, ref: str) -> tuple[int, str]:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    country = next((entry for entry in catalog["countries"] if entry["id"] == identifier), None)
    if country is None:
        raise ValueError(f"{identifier} no figura en el catálogo.")
    revision = from_git(repository, "rev-parse", "--verify", ref + "^{commit}").decode().strip()
    paths = {
        "forecasts.json": "forecasts.json",
        "source_manifest.json": "data/source_manifest.json",
        **country["imports"],
    }
    files = {local: from_git(repository, "show", f"{revision}:{remote}") for local, remote in paths.items()}
    forecast = json.loads(files["forecasts.json"])
    if forecast["meta"]["country"] != country["label"]:
        raise ValueError(f"El commit corresponde a {forecast['meta']['country']}, no a {country['label']}.")
    json.loads(files["source_manifest.json"])
    folder = ROOT / "data" / identifier
    folder.mkdir(exist_ok=True)
    for name, content in files.items():
        (folder / name).write_bytes(content)
    country["revision"] = revision
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return len(files), revision


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("country")
    parser.add_argument("repository", type=Path)
    parser.add_argument("--ref", default="HEAD", help="Commit o referencia que se quiere incorporar.")
    args = parser.parse_args()
    try:
        count, revision = import_country(args.country, args.repository, args.ref)
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")
    print(f"{args.country}: {count} archivos importados desde {revision[:7]}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
