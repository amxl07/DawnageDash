"""One-off: turns the Indian Nutrient Databank workbook into data/food-import/indb-dishes.csv.

Get INDB.xlsx from https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB- and run:
    python3 -I scripts/food-import/indb-to-csv.py path/to/INDB.xlsx data/food-import/indb-dishes.csv
Needs openpyxl. Values are per 100 g, as the databank gives them.
"""
import csv
import sys

import openpyxl

COLUMNS = {
    "code": "food_code", "name": "food_name", "kcal": "energy_kcal", "protein": "protein_g", "carbs": "carb_g",
    "fat": "fat_g", "serving_unit": "servings_unit", "serving_kcal": "unit_serving_energy_kcal",
}


def cell(value):
    if value is None:
        return ""
    if isinstance(value, (int, float)):
        return f"{value:.3f}".rstrip("0").rstrip(".")
    return " ".join(str(value).split())


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sheet = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True).worksheets[0]
    rows = sheet.iter_rows(values_only=True)
    header = list(next(rows))
    missing = [c for c in COLUMNS.values() if c not in header]
    if missing:
        sys.exit(f"The workbook has no column {', '.join(missing)}")
    at = [header.index(c) for c in COLUMNS.values()]
    count = 0
    with open(sys.argv[2], "w", encoding="utf-8", newline="") as f:
        out = csv.writer(f, lineterminator="\r\n")
        out.writerow(COLUMNS)
        for row in rows:
            if row[at[0]]:
                out.writerow([cell(row[i]) for i in at])
                count += 1
    print(f"{count} dishes -> {sys.argv[2]}")


main()
