"""Build the Claude Desktop extension: dist/antibody.mcpb, one file that installs with a double click.

Usage: python scripts/build_desktop.py
It holds the manifest, a small starter, and the meko_immune package itself, so nothing has to be on PyPI. The app
gets the libraries with uv the first time it starts. Check it with: npx @anthropic-ai/mcpb validate dist/antibody-desktop
"""
import shutil
import tomllib
import zipfile
from pathlib import Path

REPO = Path(__file__).parents[1]
FROM, PACKAGE = REPO / "plugins" / "antibody-desktop", REPO / "packages" / "meko-immune"
OUT = REPO / "dist" / "antibody-desktop"

shutil.rmtree(OUT, ignore_errors=True)
(OUT / "src").mkdir(parents=True)
shutil.copy(FROM / "manifest.json", OUT)
shutil.copy(FROM / "server.py", OUT / "src")
shutil.copy(REPO / "LICENSE", OUT)
shutil.copytree(PACKAGE / "meko_immune", OUT / "meko_immune", ignore=shutil.ignore_patterns("__pycache__"))
project = tomllib.loads((PACKAGE / "pyproject.toml").read_text(encoding="utf-8"))["project"]
needs = ",\n".join(f'  "{d}"' for d in project["dependencies"])
(OUT / "pyproject.toml").write_text(
    f'[project]\nname = "antibody-desktop"\nversion = "{project["version"]}"\nrequires-python = "{project["requires-python"]}"\ndependencies = [\n{needs},\n]\n\n[tool.uv]\npackage = false\n',
    encoding="utf-8",
    newline="\n",
)
bundle = OUT.with_name("antibody.mcpb")
with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(p for p in OUT.rglob("*") if p.is_file()):
        z.write(f, f.relative_to(OUT).as_posix())
print(f"{bundle.relative_to(REPO)}: {bundle.stat().st_size / 1024:.0f} KB")
