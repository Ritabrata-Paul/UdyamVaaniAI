"""Apply the repository's Supabase migrations through an encrypted database connection."""
import argparse
import os
from pathlib import Path

import psycopg
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Run migrations inside a rolled-back transaction.")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env.migrations")
    if not os.getenv("DATABASE_URL"):
        parser.error("Set DATABASE_URL in .env.migrations or the process environment.")
    try:
        connection = psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10)
    except psycopg.OperationalError:
        raise SystemExit("Could not connect to the configured migration database.") from None
    with connection as db:
        db.execute("select pg_advisory_xact_lock(hashtext('udyamvaani-migrations'))")
        db.execute("create schema if not exists supabase_migrations")
        db.execute("""
            create table if not exists supabase_migrations.schema_migrations
            (version text primary key, statements text[], name text)
        """)
        applied = {row[0] for row in db.execute("select version from supabase_migrations.schema_migrations")}
        for migration in sorted((ROOT / "supabase" / "migrations").glob("*.sql")):
            version, name = migration.stem.split("_", 1)
            if version not in applied:
                sql = migration.read_text(encoding="utf-8")
                db.execute(sql)
                db.execute(
                    "insert into supabase_migrations.schema_migrations(version, statements, name) values (%s,%s,%s)",
                    (version, [sql], name),
                )
                print(f"{'Checked' if args.check else 'Applied'} {migration.name}")
        if args.check:
            db.rollback()


if __name__ == "__main__":
    main()

