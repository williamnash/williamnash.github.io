"""Rebuild the resume this site links to from the resume repo, and show what changed.
Run from any folder: python3 path/to/site/_tools/resume.py [path to resume repo]

The Resume link always points at assets/wnash-resume.pdf, so only the file changes. Nothing is
committed here: read the changes it prints, then commit the PDF. Needs pdflatex and pdftotext."""
import difflib
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

site = Path(__file__).resolve().parent.parent
repo = Path(sys.argv[1] if len(sys.argv) > 1 else "~/workspace/resume").expanduser().resolve()
published = site / "assets/wnash-resume.pdf"


def text(pdf):
    return subprocess.run(["pdftotext", "-layout", pdf, "-"], check=True, capture_output=True, text=True).stdout.splitlines()


if not (repo / "document.tex").exists():
    sys.exit(f"No resume repo at {repo}. Give its path after the command.")
check = subprocess.run(["./check.sh"], cwd=repo, capture_output=True, text=True)
if check.returncode:
    sys.exit(f"The resume repo's check.sh failed, so nothing was changed:\n{check.stdout}{check.stderr}")

with tempfile.TemporaryDirectory() as tmp:
    for name in ("document.tex", "resume.cls"):
        shutil.copy(repo / name, tmp)
    for _ in range(2):
        run = subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", "document.tex"], cwd=tmp, capture_output=True, text=True, errors="replace")
    if run.returncode:
        sys.exit(f"LaTeX failed, so nothing was changed:\n{run.stdout[-1500:]}")
    if "(1 page," not in run.stdout or re.search(r"Overfull \\hbox", run.stdout):
        sys.exit("The resume runs past one page or has text outside the margins, so nothing was changed.")
    built = Path(tmp) / "document.pdf"
    changes = list(difflib.unified_diff(text(published) if published.exists() else [], text(built), "on the site", "new build", lineterm="", n=0))
    if not changes:
        print("The site already has the latest resume.")
        sys.exit()
    shutil.copy(built, published)

print("\n".join(changes))
print(f"\nUpdated {published}. Read the changes above before you commit it.")
if subprocess.run(["git", "status", "--porcelain", "document.tex", "resume.cls"], cwd=repo, capture_output=True, text=True).stdout.strip():
    print("Note: this includes resume edits that aren't committed in the resume repo yet.")
