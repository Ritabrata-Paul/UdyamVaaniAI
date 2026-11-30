"""Run the browser smoke test with an isolated, disposable Supabase test account."""
import os
from pathlib import Path
import secrets
import subprocess
from uuid import uuid4

import psycopg
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


def main():
    load_dotenv(ROOT / ".env.migrations")
    if not os.getenv("DATABASE_URL"):
        raise SystemExit("Set up the migration connection first.")
    try:
        connection = psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10)
    except psycopg.OperationalError:
        raise SystemExit("Could not connect to the configured migration database.") from None
    user = uuid4()
    email = f"udyam-test-{user.hex}@example.com"
    password = secrets.token_urlsafe(24)
    with connection as db:
        try:
            db.execute("""
                insert into auth.users (
                    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                    confirmation_token, recovery_token, email_change, email_change_token_new,
                    email_change_token_current, phone_change, phone_change_token, reauthentication_token,
                    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
                ) values (
                    '00000000-0000-0000-0000-000000000000', %s, 'authenticated', 'authenticated', %s,
                    extensions.crypt(%s, extensions.gen_salt('bf')), now(),
                    '', '', '', '', '', '', '', '',
                    '{"provider":"email","providers":["email"]}', '{}', now(), now()
                )
            """,(user,email,password))
            db.execute("""
                insert into auth.identities(provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
                values (%s,%s,jsonb_build_object('sub',%s::text,'email',%s::text,'email_verified',true),'email',now(),now(),now())
            """,(str(user),user,str(user),email))
            db.commit()
            env = {k:v for k,v in os.environ.items() if k != "DATABASE_URL"}
            return subprocess.run(
                ["node","tests/smoke.mjs"],cwd=ROOT/"frontend",
                env={**env,"UDYAM_TEST_EMAIL":email,"UDYAM_TEST_PASSWORD":password},check=False,
            ).returncode
        finally:
            db.rollback()
            db.execute("delete from auth.users where id=%s and email=%s",(user,email))
            db.commit()


if __name__ == "__main__":
    raise SystemExit(main())

