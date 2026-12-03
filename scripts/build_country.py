"""Construye forecasts.json a partir de las columnas transcritas de la Tabla 1."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def build_dataset(country: str, table: dict, manifest: dict) -> dict:
    variables = table["variables"]
    actual = {key: {} for key in variables}
    references = {key: {} for key in variables}
    vintages = {}
    sources = sorted(manifest["sources"], key=lambda source: source["publicationDate"])
    names = [source["vintage"] for source in sources]
    if not names or set(names) != set(table["reports"]) or len(names) != len(set(names)):
        raise ValueError("Las ediciones de la transcripción y el manifiesto deben coincidir.")

    for source in sources:
        name = source["vintage"]
        rows = table["reports"][name]
        historical, forecast = source["actualYears"], source["forecastYears"]
        years = historical + forecast
        if not forecast or years != sorted(set(years)) or set(rows) != set(variables):
            raise ValueError(f"{name}: años o variables inválidos.")

        locator = {"page": source["pages"][0]} if source.get("pages") else {"indicator": source["section"]}
        data = {}
        for key, values in rows.items():
            if len(values) != len(years):
                raise ValueError(f"{name}/{key}: se esperaban {len(years)} columnas y hay {len(values)}.")
            by_year = dict(zip(years, values))
            for year in historical:
                actual[key][str(year)] = by_year[year]
                references[key][str(year)] = {"source": name, **locator}
            data[key] = {str(year): by_year[year] for year in forecast}

        vintages[name] = {
            "publicationDate": source["publicationDate"],
            "projStart": forecast[0],
            "data": data,
        }

    latest = sources[-1]
    return {
        "meta": {
            "schemaVersion": 2,
            "country": country,
            "updatedAt": latest["publicationDate"],
            "latestReport": latest["report"],
            "latestVintage": latest["vintage"],
            "actualThrough": max(year for source in sources for year in source["actualYears"]),
            "actualLabel": "Histórico / estimado",
            "actualMethodology": table["methodology"],
            "actualSourceByYear": references,
            "variables": variables,
        },
        "actual": actual,
        "vintages": vintages,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("country", help="Identificador del país en data/catalog.json.")
    args = parser.parse_args()

    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", args.country):
        parser.error("Identificador de país inválido.")
    catalog = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
    country = next((entry for entry in catalog["countries"] if entry["id"] == args.country), None)
    if country is None:
        parser.error("El país debe estar registrado en data/catalog.json.")

    folder = ROOT / "data" / args.country
    table = json.loads((folder / "table1.json").read_text(encoding="utf-8"))
    manifest = json.loads((folder / "source_manifest.json").read_text(encoding="utf-8"))
    dataset = build_dataset(country["label"], table, manifest)
    output = folder / "forecasts.json"
    output.write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Generado: {output.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
