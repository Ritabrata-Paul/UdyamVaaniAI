"""Create the two confirmed demo identities and keep their passwords in a local file."""
import os
import secrets
from pathlib import Path
from uuid import uuid4

import psycopg
from dotenv import dotenv_values, load_dotenv

ROOT = Path(__file__).resolve().parents[1]
CREDENTIALS = ROOT / ".env.demo-accounts"
ACCOUNTS = {
    "admin": "demo-admin@udyamvaani.example",
    "merchant": "demo-merchant@udyamvaani.example",
}


def create_account(db, email, password, role):
    user = uuid4()
    db.execute("""
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
            confirmation_token, recovery_token, email_change, email_change_token_new,
            email_change_token_current, phone_change, phone_change_token, reauthentication_token,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        ) values (
            '00000000-0000-0000-0000-000000000000', %s, 'authenticated', 'authenticated', %s,
            extensions.crypt(%s, extensions.gen_salt('bf')), now(), '', '', '', '', '', '', '', '',
            '{"provider":"email","providers":["email"],"udyamvaani_demo":true}', '{}', now(), now()
        )
    """, (user, email, password))
    db.execute("""
        insert into auth.identities(provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
        values (%s,%s,jsonb_build_object('sub',%s::text,'email',%s::text,'email_verified',true),'email',now(),now(),now())
    """, (str(user), user, str(user), email))
    db.execute("insert into udyam_private.demo_accounts(user_id,role) values (%s,%s)", (user, role))


def main():
    load_dotenv(ROOT / ".env.migrations")
    if not os.getenv("DATABASE_URL"):
        raise SystemExit("Set DATABASE_URL in .env.migrations.")
    try:
        connection = psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10)
    except psycopg.OperationalError:
        raise SystemExit("Could not connect to the configured migration database.") from None

    with connection as db:
        db.execute("select pg_advisory_xact_lock(hashtext('udyamvaani-demo-accounts'))")
        registered = dict(db.execute("""
            select a.role, u.email from udyam_private.demo_accounts a join auth.users u on a.user_id = u.id
        """).fetchall())
        if not CREDENTIALS.exists():
            if registered:
                raise SystemExit("The demo accounts already exist. Recover the original .env.demo-accounts file.")
            with CREDENTIALS.open("x", encoding="utf-8") as output:
                for role, email in ACCOUNTS.items():
                    output.write(f"DEMO_{role.upper()}_EMAIL={email}\nDEMO_{role.upper()}_PASSWORD={secrets.token_urlsafe(24)}\n")

        saved = dotenv_values(CREDENTIALS)
        for role, email in ACCOUNTS.items():
            prefix = f"DEMO_{role.upper()}"
            password = saved.get(prefix + "_PASSWORD")
            if saved.get(prefix + "_EMAIL") != email or not password:
                raise SystemExit("The local demo credential file is incomplete or has unexpected account names.")
            if role in registered:
                if registered[role] != email or not db.execute("""
                    select extensions.crypt(%s, encrypted_password) = encrypted_password from auth.users where email = %s
                """, (password, email)).fetchone()[0]:
                    raise SystemExit("An existing demo account differs from the local credentials.")
                continue
            if db.execute("select 1 from auth.users where email = %s", (email,)).fetchone():
                raise SystemExit("An account already uses a demo email. The existing account was retained.")
            create_account(db, email, password, role)
    print("Demo accounts are ready. Credentials saved in .env.demo-accounts.")


if __name__ == "__main__":
    main()
