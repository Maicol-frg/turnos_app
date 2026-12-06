#!/usr/bin/env python3
"""Exporta los datos SQLite actuales a SQL compatible con Cloudflare D1.

Ejecutar desde la raíz del proyecto:
  python scripts/export-sqlite-to-d1.py

Genera migrations/data-import.sql. Ese archivo contiene datos de clientas,
por lo que está excluido de Git y no debe compartirse públicamente.
No modifica la base de datos original.
"""

from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "backend" / "src" / "data" / "beatifull-nails.db"
OUTPUT = ROOT / "migrations" / "data-import.sql"

# El orden respeta la relación turnos -> turno_servicios.
TABLES = [
    "horario_semanal",
    "cierres_fecha",
    "configuracion_dia",
    "horarios_exactos",
    "horarios_exactos_semanal",
    "turnos",
    "servicios",
    "ajustes",
    "turno_servicios",
]


def sql_value(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, bytes):
        return "X'" + value.hex() + "'"
    return "'" + str(value).replace("'", "''") + "'"


def main():
    if not DB_PATH.exists():
        raise SystemExit(f"No se encontró la base de datos: {DB_PATH}")

    # La conexión normal de SQLite lee también los cambios confirmados que
    # todavía estén en el archivo WAL, sin tocar el archivo original.
    connection = sqlite3.connect(f"file:{DB_PATH.as_posix()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row

    statements = [
        "-- DATOS PRIVADOS: no subir este archivo a GitHub ni compartirlo.\n",
        "-- Ejecutar únicamente después de aplicar 0001_initial_schema.sql.\n",
        "PRAGMA foreign_keys = ON;\n",
    ]
    counts = {}

    try:
        existing = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }

        for table in TABLES:
            if table not in existing:
                counts[table] = 0
                continue

            columns = [
                row[1] for row in connection.execute(f'PRAGMA table_info("{table}")')
            ]
            if not columns:
                counts[table] = 0
                continue

            rows = connection.execute(f'SELECT * FROM "{table}"').fetchall()
            counts[table] = len(rows)
            if not rows:
                continue

            quoted_columns = ", ".join('"' + c.replace('"', '""') + '"' for c in columns)
            for row in rows:
                values = ", ".join(sql_value(row[column]) for column in columns)
                statements.append(
                    f'INSERT OR REPLACE INTO "{table}" ({quoted_columns}) VALUES ({values});\n'
                )
    finally:
        connection.close()

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text("".join(statements), encoding="utf-8")

    print(f"Archivo generado: {OUTPUT}")
    print("Registros exportados:")
    for table, count in counts.items():
        print(f"  {table}: {count}")
    print("\nNo subas migrations/data-import.sql a GitHub: contiene datos personales.")


if __name__ == "__main__":
    main()
