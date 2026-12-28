"""Servicio de solo lectura de GitHub. Se instala fuera del checkout de la aplicación."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.request

REPO = "7-cats/tuCliente"
ORIGEN = f"https://github.com/{REPO}.git"
FLUJO = ".github/workflows/feria.yml"


def consultar(ruta):
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/actions/{ruta}",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "TuCliente-deploy"},
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        return json.load(response)


def autorizado(sha, api=consultar):
    if not re.fullmatch("[0-9a-f]{40}", sha):
        return None
    query = f"workflows/feria.yml/runs?branch=main&head_sha={sha}&status=in_progress"
    for run in api(query)["workflow_runs"]:
        if not (run["path"] == FLUJO and run["head_branch"] == "main" and run["head_sha"] == sha
                and run["event"] in ("push", "workflow_dispatch") and run["status"] == "in_progress"
                and run["head_repository"] and run["head_repository"]["full_name"] == REPO):
            continue
        numero = int(run["id"])
        jobs = api(f"runs/{numero}/jobs?filter=latest")["jobs"]
        estado = {j["name"]: (j["status"], j["conclusion"]) for j in jobs if j["head_sha"] == sha}
        if (estado.get("verificar") == ("completed", "success")
                and estado.get("publicar") == ("in_progress", None)):
            return numero
    return None


def git(*args):
    return subprocess.check_output(["git", *args], text=True, timeout=90).strip()


def punta():
    sha, ref = git("ls-remote", "--exit-code", ORIGEN, "refs/heads/main").split()
    if ref != "refs/heads/main" or not re.fullmatch("[0-9a-f]{40}", sha):
        raise SystemExit("No se pudo verificar main.")
    return sha


def revisar():
    root = Path(os.environ["FERIA_ROOT"])
    if not (root / "config/feria.env").is_file() or (root / "pendiente").exists():
        raise SystemExit("Revisar la configuración o una publicación pendiente.")
    sha = punta()
    actual = root / "actual"
    if actual.exists() and actual.read_text().strip() == sha:
        return
    numero = autorizado(sha)
    if not numero:
        print(f"Sin autorización activa para {sha}.")
        return
    print(f"Publicando {sha} por ejecución {numero}.", flush=True)
    git("fetch", "--no-tags", ORIGEN, "refs/heads/main")
    if git("rev-parse", "FETCH_HEAD") != sha or git("status", "--porcelain"):
        raise SystemExit("Cambió main o hay cambios locales.")
    git("switch", "--detach", sha)
    subprocess.run(["bash", "deploy/operar.sh", "publicar"], check=True,
                   env={**os.environ, "GITHUB_SHA": sha, "FERIA_RUN": str(numero),
                        "FERIA_CONTROL": str(Path(__file__).resolve())})


if __name__ == "__main__":
    if sys.argv[1:] == ["confirmar"]:
        revision = os.environ["GITHUB_SHA"]
        if punta() != revision or autorizado(revision) != int(os.environ["FERIA_RUN"]):
            raise SystemExit("La ejecución ya no está autorizada para activar esta revisión.")
    else:
        revisar()
