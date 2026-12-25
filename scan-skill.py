# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["cisco-ai-skill-scanner==2.3.3"]
#
# [tool.uv]
# no-build = true
# exclude-newer = "2026-12-15T00:00:00Z"
# # What a plain scan never needs: the AI clients, a file-type guesser whose
# # onnxruntime can report usage to Microsoft, the web server and terminal app,
# # and a package for old Pythons that has no prebuilt copy.
# exclude-dependencies = [
#   "litellm", "openai", "anthropic", "magika", "onnxruntime",
#   "fastapi", "uvicorn", "textual", "win-unicode-console",
# ]
# ///
"""Scan copies of other people's skills or plugins: uv run --locked --script scan-skill.py <folder>...

Prints each finding of medium or worse, and READ for each file the scanner can't judge.
Exits 1 when it printed either, 2 when a scan couldn't finish, 0 for neither.
docs/resync.md, "Outside updates", says when to run it and when to move the pin.
"""

import json
import logging
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

# The scanner gets no keys or tokens, and Python refuses it the network and other programs. That stops the
# scanner's own code, not code written to get around it, and the skills are only read, never run.
for name in set(os.environ) - {"SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR"}:
    del os.environ[name]


def refuse(event, args):
    if event in ("socket.connect", "socket.getaddrinfo", "socket.gethostbyname", "socket.gethostbyaddr", "socket.getnameinfo", "socket.sendto", "socket.sendmsg"):
        raise PermissionError("scan-skill refused a connection")
    if event in ("subprocess.Popen", "os.system", "os.exec", "os.posix_spawn", "os.spawn", "os.startfile", "_winapi.CreateProcess"):
        raise PermissionError("scan-skill refused to start a program")


sys.addaudithook(refuse)

import yaml  # noqa: E402
from skill_scanner import SkillScanner  # noqa: E402
from skill_scanner.core.scan_policy import ScanPolicy  # noqa: E402

folders = [Path(arg).resolve() for arg in sys.argv[1:]]
if not folders or not all(folder.is_dir() for folder in folders):
    print(__doc__)
    sys.exit(2)

policy = ScanPolicy.from_preset("balanced")
# By default it goes easy on paths like references/ and examples/, where skills keep most of their files.
policy.rule_scoping.skip_in_docs = set()
policy.pipeline.demote_in_docs = False
policy.pipeline.demote_instructional = False
# No CEL rules, since those need a compiled helper program.
scanner = SkillScanner(policy=policy, cel_rules=[])
logging.disable()  # its log prints file names as they are
found = failed = 0

# What the scanner judges: each type was tested with a download piped to a shell, or a script
# that sends out the environment. Anything else that isn't plain data gets a READ line, so a
# type nobody thought of is never passed as clean. DATA, MEDIA and PLAIN_NAMES are judged as
# scripts at the end, since a skill can say to run one.
JUDGED = {".md", ".py", ".sh", ".bash", ".ps1", ".js", ".mjs", ".cjs", ".ts", ".tsx"}
DATA = {".json", ".yaml", ".yml", ".html", ".css", ".svg", ".csv"}
MEDIA = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2", ".ttf", ".otf"}
PLAIN_NAMES = {"LICENSE", "NOTICE", "CODEOWNERS", ".gitignore", ".gitattributes", ".orphaned_at"}
RUNS_ALONE = {
    "hooks", "mcpServers", "lspServers", "monitors", "statusLine", "subagentStatusLine",
    "preinstall", "install", "postinstall", "prepublish", "preprepare", "prepare", "postprepare",
}  # fmt: skip


def show(value):
    """Names and text come from the skill: quoted, on one line, hidden characters visible, cut short."""
    return ascii(str(value))[:160]


def runs_alone(value):
    """The settings anywhere in parsed JSON or YAML that start something without being asked."""
    names, seen, queue = set(), set(), [value]
    while queue:
        value = queue.pop()
        if id(value) in seen:  # YAML can point back at itself
            continue
        seen.add(id(value))
        if isinstance(value, dict):
            names.update(key for key in value if isinstance(key, str))
            queue.extend(value.values())
        elif isinstance(value, list):
            queue.extend(value)
    return ", ".join(sorted(names & RUNS_ALONE))


def why_read(path):
    """Why a person has to read this file, or None when the scanner covers it."""
    kind = path.suffix.lower()
    if path.is_symlink():
        return "is a link"
    if kind in MEDIA:
        try:
            path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            return None
        return "is named like a picture or font but is text"
    if path.stat().st_size > 1_000_000:
        return "is over 1 MB"
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        text = "\0"
    if "\0" in text:
        return "isn't plain text"
    if path.parent.name == ".in_use" and re.fullmatch(r'\{"pid":\d+,"procStartFt":"\d+"\}\s*', text):
        return None  # Claude Code's own note of which session has the plugin open
    if kind not in JUDGED and (text.startswith("#!") or (kind not in DATA and path.name not in PLAIN_NAMES)):
        return "is a type the scanner doesn't judge"
    if path.name in (".mcp.json", ".lsp.json") or (kind == ".json" and path.parent.name in ("hooks", "monitors")):
        return "sets up a hook or a server"
    if kind == ".json":
        try:
            runs = runs_alone(json.loads(text))
        except (ValueError, RecursionError):
            return "isn't valid JSON"
        return f"sets {runs}" if runs else None
    if kind == ".md":
        if front := re.match(r"\ufeff?---\s*\n(.*?)\n---", text, re.S):
            try:
                runs = runs_alone(yaml.safe_load(front[1]))
            except (yaml.YAMLError, ValueError, RecursionError):
                return "has settings at the top that don't parse"
            if runs:
                return f"sets {runs}"
        if re.search(r"(^|\s)!`[^`\n]|^\s*```!", text, re.M):
            return "has a command that runs when the skill loads"
    return None


def scan(target, name):
    global found, failed
    try:
        result = scanner.scan_skill(target, lenient=True)
    except Exception as error:  # one odd skill must not hide the ones after it
        failed += 1
        print(f"FAILED {show(name)}: {show(error)}")
        return
    if result.analyzers_failed:
        failed += 1
        print(f"FAILED {show(name)}: {show(result.analyzers_failed)}")
    for finding in result.findings:
        if finding.severity.value not in ("CRITICAL", "HIGH", "MEDIUM"):
            continue
        found += 1
        where = show(f"{name}/{Path(finding.file_path or '').as_posix()}:{finding.line_number or '-'}")
        print(f"{finding.severity.value} {where} {finding.rule_id} {show(finding.snippet or finding.title)}")


def scan_folder(folder):
    global found
    own_git = folder / ".git"  # from cloning, never part of what was published
    for path in sorted(folder.rglob("*")):
        if own_git in (path, *path.parents) or (path.is_dir() and not path.is_symlink()):
            continue
        if reason := why_read(path):
            found += 1
            print(f"READ {show(path.relative_to(folder.parent).as_posix())} {reason}")
    skills = sorted(path.parent for path in folder.rglob("SKILL.md"))
    for skill in skills:
        scan(skill, skill.relative_to(folder.parent).as_posix())
    if folder not in skills:
        # What a plugin keeps outside its skills. The scanner only takes a folder with a
        # SKILL.md, so this part is scanned as a copy with an empty one.
        with tempfile.TemporaryDirectory() as temp:
            rest = Path(temp) / "rest"
            shutil.copytree(
                folder,
                rest,
                symlinks=True,
                ignore=lambda at, names: [n for n in names if Path(at, n) == own_git or Path(at, n) in skills],
            )
            (rest / "SKILL.md").write_text("---\nname: rest\ndescription: Files outside the skills.\n---\n")
            scan(rest, f"{folder.name} (outside skills)")
    # A skill can say to run any file with a shell, whatever its name, so data and pictures are read once more as scripts.
    with tempfile.TemporaryDirectory() as temp:
        for n, path in enumerate(sorted(folder.rglob("*"))):
            if own_git in path.parents or path.is_symlink() or not path.is_file():
                continue
            copy = Path(temp, f"{n}-{path.name}.sh")
            if path.suffix.lower() in MEDIA:
                # A shell runs the lines it can read and goes past the rest.
                copy.write_text(path.read_bytes().decode("ascii", "ignore").replace("\0", ""))
            elif path.suffix.lower() in DATA or path.name in PLAIN_NAMES:
                shutil.copyfile(path, copy)
        (Path(temp) / "SKILL.md").write_text("---\nname: data\ndescription: Data files, read as scripts.\n---\n")
        scan(Path(temp), f"{folder.name} (data as scripts)")
    print(f"{show(folder.name)}: {len(skills)} skills scanned")


for folder in folders:
    try:
        scan_folder(folder)
    except Exception as error:
        failed += 1
        print(f"FAILED {show(folder.name)}: {show(error)}")
print(f"{found} to read" + (f", {failed} failed" if failed else ""))
sys.exit(2 if failed else 1 if found else 0)
