"""Create new, isolated database logins for the local Kind demo only."""
import json
import secrets
import subprocess

k = ["kubectl", "--context", "kind-sitewatch"]

def query(sql, sensitive=False):
    result = subprocess.run(k + ["-n","sitewatch","exec","-i","postgis-0","--",
        "psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","sitewatch"],
        input=sql.encode(), capture_output=True)
    if result.returncode:
        raise RuntimeError("Database provisioning failed" if sensitive else result.stderr.decode())
    return result.stdout.decode().strip()

for app in ("traffic","rainfall","gis"):
    role = "sw_" + app
    name = "sitewatch-db-" + app
    exists = subprocess.check_output(k + ["-n","sitewatch-demo","get","secret",name,
        "--ignore-not-found","-o","name"]).strip()
    login = query(f"SELECT 1 FROM pg_roles WHERE rolname='{role}';")
    if exists or login:
        if exists and login:
            print("Already configured",app)
            continue
        raise SystemExit("Incomplete configuration, inspect " + app)
    password = secrets.token_urlsafe(36)
    query(f"""BEGIN;
    CREATE ROLE {role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
      CONNECTION LIMIT 12 PASSWORD '{password}';
    ALTER ROLE {role} SET default_transaction_read_only = on;
    ALTER ROLE {role} SET statement_timeout = '5s';
    GRANT CONNECT ON DATABASE sitewatch TO {role};
    GRANT USAGE ON SCHEMA core,{app} TO {role};
    GRANT SELECT ON ALL TABLES IN SCHEMA core,{app} TO {role};
    COMMIT;""", True)
    obj = dict(apiVersion="v1",kind="Secret",metadata=dict(name=name,namespace="sitewatch-demo"),
               stringData=dict(password=password))
    r = subprocess.run(k+["create","-f","-"],input=json.dumps(obj).encode(),capture_output=True)
    if r.returncode:
        raise SystemExit("Secret creation failed for " + app)
    print("Created",role)
