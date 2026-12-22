"""Upload the demo assets through Storage RLS, then enable the profile selector once."""
import json
import os
import re
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

origin = os.environ["VITE_SUPABASE_URL"].rstrip("/")
key = os.environ["VITE_SUPABASE_PUBLISHABLE_KEY"]
code = os.environ["GIFTLOOP_PRESENTER_CODE"].strip()
if not code or not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", origin):
    raise SystemExit("Check the project and presenter configuration.")


def call(path, token, body, jpeg=False):
    headers = {"apikey": key, "Content-Type": "image/jpeg" if jpeg else "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = body if jpeg else json.dumps(body).encode()
    try:
        with urlopen(Request(origin+path, headers=headers, data=data), timeout=30) as res:
            result = res.read()
    except HTTPError as e:
        if jpeg and e.code in (400,409) and json.loads(e.read()).get("error") in ("Duplicate","KeyAlreadyExists"):
            return
        raise SystemExit(f"Supabase {path.split('/')[1]} request failed ({e.code}).") from None
    return json.loads(result) if result else {}


def check_session(profile, actor):
    grant = call("/rest/v1/rpc/giftloop_demo_login", actor,
                 {"chosen": profile, "project_key":key, "presenter_code":code})
    if "access_token" not in grant:
        raise SystemExit("Sign-in unavailable for "+profile+": "+str(grant.get("error")))
    token = grant["access_token"]
    uid = grant["uid"]
    try:
        snapshot = call("/rest/v1/rpc/giftloop_snapshot", token, {})
        if snapshot["demoUsername"] != profile or snapshot["uid"] != uid:
            raise SystemExit("Unexpected identity. Stopped.")
        if snapshot["demoReady"]:
            print("Already enabled. Existing demo progress preserved.")
            return False
        owner = next(p for p in snapshot["profiles"] if p["id"]==uid)
        if owner["location"] != "Singapore":
            raise SystemExit("Missing profile location.")
        files = {"avatar":owner["photo"],"item":uid+"/items/00000000-0000-4000-8000-000000000002.jpg"}
        for kind, path in files.items():
            if not path.startswith(uid+"/"):
                raise SystemExit("Invalid storage path.")
            call("/storage/v1/object/giftloop/"+path, token,
                  Path("public/presenters/"+profile+"-"+kind+".jpg").read_bytes(), jpeg=True)
        signed = call("/storage/v1/object/sign/giftloop",token,{"expiresIn":60,"paths":list(files.values())})
        if len(signed)!=2 or not all(x.get("signedURL") for x in signed):
            raise SystemExit("Missing signed files.")
        print(profile + " authenticated, profile verified, two private photos available.")
        if profile=="daniel":
            enabled=call("/rest/v1/rpc/giftloop_demo_reset",token,
                         {"mode":"activate","confirmed":True,"presenter_code":code})
            if not enabled.get("ok"):
                raise SystemExit("Activation failed: "+str(enabled.get("error")))
            snapshot = call("/rest/v1/rpc/giftloop_snapshot",token,{})
            if not snapshot["demoReady"] or len(snapshot["listings"])!=4:
                raise SystemExit("Check initialization.")
            print("Ready to Swap activated.")
        return True
    finally:
        call("/auth/v1/logout?scope=local",token,{})


guest=call("/auth/v1/signup",None,{"data":{}})["access_token"]
try:
    for profile in ("emma","alex","priya","daniel"):
        if not check_session(profile,guest):
            break
finally:
    call("/auth/v1/logout?scope=local",guest,{})
