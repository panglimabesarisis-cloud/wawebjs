import os, json, sys, urllib.request
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
from pymongo import MongoClient

SK = os.environ["CLERK_SECRET_KEY"]


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


def get_or_create(email):
    found = bapi(f"/users?email_address={urllib.parse.quote(email)}", method="GET")
    if found:
        return found[0]
    return bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True, "first_name": email.split("+")[0].title()})


import urllib.parse
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
out = {}
for email, role in [("testadmin+clerk_test@example.com", "master_admin"), ("testagent+clerk_test@example.com", "agent")]:
    u = get_or_create(email)
    db.users.update_one({"user_id": u["id"]}, {"$set": {"role": role, "env": "preview", "email": email, "name": email.split("+")[0].title()}}, upsert=True)
    if len(sys.argv) > 1:
        s = bapi("/sessions", {"user_id": u["id"]})
        out[role] = bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3600})["jwt"]
    out[role + "_id"] = u["id"]
print(json.dumps(out))
