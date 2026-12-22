"""Bootstrap four confirmed Auth identities on a private, disposable runner.

The Admin API is only used on an isolated local Supabase stack. We migrate
just those four users and their email identities atomically, using the
existing deploy connection. No live Auth keys, settings or sessions are copied.
"""
import json
import os
import re
import secrets
import subprocess
import sys
import uuid
from pathlib import Path
from urllib.request import Request, urlopen

import psycopg
from psycopg.types.json import Jsonb

NAMES = ("emma", "alex", "priya", "daniel")
PROFILE_FILE = "00000000-0000-4000-8000-000000000001.jpg"
ITEM_FILE = "00000000-0000-4000-8000-000000000002.jpg"


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def admin_create(local, profile, password):
    name = profile["username"]
    body = {
        "email": name + "@giftloop.example",
        "password": password,
        "email_confirm": True,
        "user_metadata": {"full_name": profile["name"], "username": name},
        "app_metadata": {"giftloop_demo": True},
    }
    key = local["SERVICE_ROLE_KEY"]
    endpoint = local["API_URL"]
    check(re.fullmatch(r"http://(127\.0\.0\.1|localhost):[0-9]+", endpoint), "Expected local Auth")
    req = Request(endpoint + "/auth/v1/admin/users", data=json.dumps(body).encode(),
                  headers={"Content-Type": "application/json", "apikey": key, "Authorization": "Bearer " + key})
    with urlopen(req, timeout=15) as response:
        user = json.load(response)
    check(user["email"] == body["email"] and user.get("email_confirmed_at"), "Admin confirmation failed")
    return uuid.UUID(user["id"])


def import_identity(source, target, uid, email):
    # Only the portable columns of a freshly created, confirmed email identity.
    # Skip generated columns and internal Auth history, sessions and tokens.
    user = source.execute("""
        select instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
               raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        from auth.users where id=%s and email=%s and email_confirmed_at is not null
        and role='authenticated' and aud='authenticated' and not is_anonymous
    """, (uid, email)).fetchone()
    check(user and user[5] and user[7].get("giftloop_demo") is True, "Unexpected Admin record")
    target.execute("""
        insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
              raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token,
              recovery_token, email_change_token_new, email_change, email_change_token_current,
              phone_change, phone_change_token, reauthentication_token)
        values(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'','','','','','','','')
    """, (*user[:7], Jsonb(user[7]), Jsonb(user[8]), *user[9:]))
    identity = source.execute("""
        select id, provider_id, user_id, identity_data, provider, created_at, updated_at
        from auth.identities where user_id=%s and provider='email'
    """, (uid,)).fetchone()
    check(identity and identity[3]["email"] == email, "Missing Admin identity")
    target.execute("""
        insert into auth.identities(id, provider_id, user_id, identity_data, provider, created_at, updated_at)
        values(%s,%s,%s,%s,%s,%s,%s)
    """, (*identity[:3], Jsonb(identity[3]), *identity[4:]))


def run():
    profiles = json.loads(Path(os.environ["DEMO_PROFILES"]).read_text())
    check([p["username"] for p in profiles] == list(NAMES), "Unexpected profile names")
    verifier = Path("scripts/demo/presenter.sha256").read_text().strip()
    check(re.fullmatch("[a-f0-9]{64}", verifier), "Invalid presenter verifier")
    origin = os.environ["PROJECT_ORIGIN"]
    check(re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", origin), "Invalid project")
    dsn = os.environ["SUPABASE_DB_URL"]
    check(origin.split("//")[1].split(".")[0] in dsn, "Wrong project for this fixture")
    with psycopg.connect(dsn, sslmode="require", prepare_threshold=None, connect_timeout=25) as target:
        target.execute("select pg_advisory_xact_lock(71820340)")
        existing = dict(target.execute("""
            select d.username,u.email from giftloop.demo_accounts d join auth.users u using(id)
        """).fetchall())
        if existing:
            check(existing == {n:n+'@giftloop.example' for n in NAMES}, "Incomplete demo registry")
            print("Four accounts already registered. Preserving progress.")
            return
        for name in NAMES:
            occupied = target.execute("select exists(select from auth.users where lower(email)=%s)",
                                      (name+"@giftloop.example",)).fetchone()[0]
            check(not occupied, "Identity already exists outside demo registry. Refusing adoption.")
        settings = target.execute("select 1 from giftloop.demo_settings where id=1 and not ready for update")
        check(settings.fetchone(), "Settings unavailable")
        local = json.loads(subprocess.check_output(["supabase","status","-o","json"],
                           cwd=os.environ["DEMO_STACK"], stderr=subprocess.DEVNULL))
        with psycopg.connect(local["DB_URL"], autocommit=True) as source:
            for p in profiles:
                name = p["username"]
                password = secrets.token_urlsafe(36) + "a1A!"
                uid = admin_create(local, p, password)
                import_identity(source, target, uid, name+"@giftloop.example")
                vault_id = target.execute("select vault.create_secret(%s,%s)",
                                  (password,"giftloop-demo-"+str(uid))).fetchone()[0]
                target.execute("""
                    insert into giftloop.people(id,name,location,photo) values(%s,%s,'Singapore',%s)
                """, (uid,p["name"],f"{uid}/profiles/{PROFILE_FILE}"))
                template = {key:p[key] for key in ["category","condition","description","wants"]}
                template.update(name=p["title"],photo=f"{uid}/items/{ITEM_FILE}")
                target.execute("""
                    insert into giftloop.demo_accounts(id,username,password_id,template) values(%s,%s,%s,%s)
                """, (uid,name,vault_id,Jsonb(template)))
                print("Registered", name)
        target.execute("""
           update giftloop.demo_settings set project_origin=%s, presenter_digest=%s where id=1 and not ready
        """, (origin,verifier))
    print("Confirmed Auth migration committed. Upload the eight images to activate the demo.")


if __name__ == "__main__":
    try:
        run()
    except Exception as exc:
        # Neither SQL parameters nor Admin HTTP error bodies should reach logs.
        print("Provisioning stopped at line", __import__('traceback').extract_tb(exc.__traceback__)[-1].lineno,
              "with", type(exc).__name__, getattr(exc,"sqlstate",""), file=sys.stderr)
        if isinstance(exc, RuntimeError):
            print(str(exc),file=sys.stderr)
        sys.exit(1)
