"""Verifica los datos y descargas que utiliza el visor."""

from __future__ import annotations

import json
import math
import re
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

from build_country import build_dataset


ROOT = Path(__file__).resolve().parents[1]
ASSET_SIGNATURES = {
    "informe.pdf": b"%PDF-",
    "datos.xlsx": b"PK\x03\x04",
    "series.png": b"\x89PNG\r\n\x1a\n",
    "errores.png": b"\x89PNG\r\n\x1a\n",
}
IDENTIFIER = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def check(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def slug(label: str) -> str:
    label = unicodedata.normalize("NFD", label)
    label = "".join(char for char in label if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")


def numeric(value: object) -> bool:
    return type(value) in (int, float) and math.isfinite(value)


def validate_series(series: dict) -> None:
    check(bool(series), "Serie vacía.")
    check(all(re.fullmatch(r"[12]\d{3}", year) and numeric(value) for year, value in series.items()),
          "Serie con años o valores inválidos.")


def validate_country(root: Path, country: dict) -> None:
    identifier = country["id"]
    check(IDENTIFIER.fullmatch(identifier) is not None, "Identificador de país inválido.")
    repository = country.get("repository", "")
    revision = country.get("revision", "")
    if repository or revision:
        check(urlsplit(repository).scheme == "https", "Repositorio de origen sin HTTPS.")
        check(re.fullmatch(r"[0-9a-f]{40}", revision) is not None, "Commit de origen inválido.")
    folder = root / "data" / identifier
    dataset = read_json(folder / "forecasts.json")
    manifest = read_json(folder / "source_manifest.json")
    transcription = folder / "table1.json"
    if transcription.is_file():
        check(dataset == build_dataset(country["label"], read_json(transcription), manifest),
              "forecasts.json difiere de la transcripción de origen.")
    meta = dataset["meta"]
    check(meta["country"] == country["label"], "El país del catálogo y el de los datos difieren.")
    variables = dataset["actual"]
    check(bool(variables) and set(variables) == set(meta["variables"]), "Los metadatos de variables no coinciden.")
    aliases = country["indicators"]
    check(set(aliases.values()) <= set(variables) and len(set(aliases.values())) == len(aliases),
          "Hay un alias duplicado o que apunta a una variable inexistente.")
    keys_to_ids = {key: alias for alias, key in aliases.items()}
    identifiers = []
    for key, series in variables.items():
        validate_series(series)
        variable = meta["variables"][key]
        check(bool(variable["label"]) and bool(variable["unit"]), f"{key}: falta nombre o unidad.")
        check(type(variable["decimals"]) is int and 0 <= variable["decimals"] <= 10,
              f"{key}: decimales inválidos.")
        check(max(map(int, series)) <= meta["actualThrough"], f"{key}: histórico posterior al cierre declarado.")
        identifiers.append(keys_to_ids.get(key, slug(variable["label"])))
    check(len(set(identifiers)) == len(variables) and all(IDENTIFIER.fullmatch(alias) for alias in identifiers),
          "Los identificadores de los indicadores deben ser válidos y únicos.")

    vintages = dataset["vintages"]
    sources = manifest["sources"]
    check(len(sources) == len(vintages) and {entry["vintage"] for entry in sources} == set(vintages),
          "Los informes del manifiesto y las ediciones de la base difieren.")
    check(all(re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", source["publicationDate"]) for source in sources),
          "Fecha de publicación inválida.")
    latest = sorted(sources, key=lambda entry: entry["publicationDate"])[-1]
    check(latest["vintage"] == meta["latestVintage"] and latest["report"] == meta["latestReport"],
          "El informe más reciente no coincide con los metadatos.")
    for source in sources + manifest.get("supplementarySources", []):
        if source.get("url"):
            check(urlsplit(source["url"]).scheme == "https", "Enlace de fuente sin HTTPS.")
        else:
            check(bool(repository and revision), "La fuente necesita URL oficial o repositorio de origen.")
            path = Path(source["file"])
            check(not path.is_absolute() and ".." not in path.parts, "Ruta de fuente inválida.")

    for name, vintage in vintages.items():
        check(set(vintage["data"]) == set(variables), f"{name}: las variables proyectadas no coinciden.")
        for key, series in vintage["data"].items():
            validate_series(series)
            check(min(map(int, series)) == vintage["projStart"], f"{name}/{key}: inicio de proyección inválido.")
        for key, ranges in vintage.get("ranges", {}).items():
            for year, bounds in ranges.items():
                check(len(bounds) == 2 and all(numeric(bound) for bound in bounds) and bounds[0] < bounds[1],
                      f"{name}/{key}/{year}: intervalo inválido.")
                check(math.isclose(vintage["data"][key][year], sum(bounds) / 2),
                      f"{name}/{key}/{year}: el valor graficado difiere del punto medio.")

    for filename in country["imports"]:
        signature = ASSET_SIGNATURES[filename]
        with (folder / filename).open("rb") as handle:
            check(handle.read(len(signature)) == signature, f"{filename}: descarga inválida.")


def validate_catalog(root: Path = ROOT) -> list[str]:
    catalog = read_json(root / "data" / "catalog.json")
    countries = catalog["countries"]
    ids = {entry["id"] for entry in countries}
    errors = []
    if (catalog["version"] != 1 or len(ids) != len(countries) or catalog["defaultCountry"] not in ids
            or not IDENTIFIER.fullmatch(catalog["defaultIndicator"])):
        errors.append("Versión, identificadores o país inicial inválidos en el catálogo.")
    palette = catalog["palette"]
    colors = [palette["latest"], *palette["previous"]]
    if len(colors) < 2 or len(set(colors)) != len(colors) or not all(re.fullmatch(r"#[0-9a-f]{6}", c) for c in colors):
        errors.append("Paleta inválida.")
    for country in countries:
        try:
            validate_country(root, country)
        except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
            errors.append(f"{country['id']}: {error}")
    return errors


if __name__ == "__main__":
    errors = validate_catalog()
    if errors:
        raise SystemExit("\n".join(errors))
    print("Catálogo, series, fuentes y descargas verificados.")
