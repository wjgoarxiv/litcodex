#!/usr/bin/env python3
"""Pack/install LitCodex, then exercise the real installer with bounded PTY input.

Run serially: npm pack rebuilds the workspace. Requires POSIX PTYs, Python 3,
and the repository's pinned Codex CLI; no authenticated model calls are made.
All profiles, npm state, transcripts and receipts stay in the ignored repo state.
"""

import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import signal
import struct
import subprocess
import tempfile
import termios
import time


ROOT = Path(__file__).resolve().parents[1]
ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
SGR = re.compile(rb"\x1b\[[0-9;]*m")
AGENT_FILE = "Your own text stays as it is. [Y/n] "
ATTRIBUTION = "commits or pull requests? [y/N] "
HANDOFF = "at what percent of the context? (1-99 or off) [40]: "
PACK = "skill of yours is never replaced. [y/N] "
QUESTION = re.compile("|".join([r"Select 0-\d+ \[\d+\]: ", "  Press Enter to install · Ctrl-C to abort: ",
                                *map(re.escape, (AGENT_FILE, ATTRIBUTION, HANDOFF, PACK))]))
# A question card, once its last line (the key hints) is on screen. Redraws repeat a step; a step is one question.
CARD = re.compile(r"LIT\]? +(?:[·-] )?(\d+/\d+|LitFamily extensions)[\s\S]*?Ctrl\+C stop")


def model_prompts():
    """Model, then the effort of the default model, for the lead and then for the helper."""
    catalog_path = ROOT / "packages/litcodex-ai/model-catalog.json"
    catalog = json.loads(catalog_path.read_text())
    prompts = []
    for role, default in (("lead", catalog["current"]["model"]), ("helper", catalog["roles"]["default"]["model"])):
        efforts = {model["id"]: model["installer_menu"][role] for model in catalog["models"]}
        for rows in (sum(1 for menu in efforts.values() if menu), len(efforts[default])):
            prompts.append((f"Select 0-{rows - 1} [0]: ", ""))
    return prompts


MODEL_PROMPTS = model_prompts()
STYLE_PROMPT = [("Select 0-4 [0]: ", "3")]
CONFIRM = [("  Press Enter to install · Ctrl-C to abort: ", "")]
AGENT_PROMPTS = [(AGENT_FILE, ""), (ATTRIBUTION, ""), (PACK, "")]
ALL_PROMPTS = MODEL_PROMPTS + STYLE_PROMPT + [(HANDOFF, "")] + CONFIRM + AGENT_PROMPTS
# The same questions as cards: Enter for the four model ones, the fourth style by arrows, Enter for the handoff and
# the route, `y`, then Right and Enter. The skill pack is offered once the install is done, outside the count.
DOWN, RIGHT = "\x1b[B", "\x1b[C"
PACK_CARD = ("LitFamily extensions", "\r")
ALL_CARDS = [("1/9", "\r"), ("2/9", "\r"), ("3/9", "\r"), ("4/9", "\r"), ("5/9", DOWN * 3 + "\r"), ("6/9", "\r"),
             ("7/9", "\r"), ("8/9", "y"), ("9/9", RIGHT + "\r"), PACK_CARD]
CARD_STOP = [("1/9", "\r"), ("2/9", "\x03")]
STYLE_CARDS = [("1/8", "\r"), ("2/8", "\r"), ("3/8", "\r"), ("4/8", "\r"), ("5/8", "\r"), ("6/8", "\r"),
               ("7/8", "\r"), ("8/8", "n"), PACK_CARD]


def environment(sandbox):
    # An allowlist prevents ambient credentials, config and npm options escaping isolation.
    env = {key: os.environ[key] for key in ("PATH", "SystemRoot") if key in os.environ}
    for name in ("home", "codex", "tmp", "cache", "config", "data"):
        (sandbox / name).mkdir(parents=True, exist_ok=True)
    env.update({
        "PATH": str(ROOT / "node_modules/.bin") + os.pathsep + env.get("PATH", ""),
        "HOME": str(sandbox / "home"),
        "CODEX_HOME": str(sandbox / "codex"),
        "TMPDIR": str(sandbox / "tmp"),
        "XDG_CACHE_HOME": str(sandbox / "cache"),
        "XDG_CONFIG_HOME": str(sandbox / "config"),
        "XDG_DATA_HOME": str(sandbox / "data"),
        "npm_config_cache": str(sandbox / "npm-cache"),
        "npm_config_userconfig": str(sandbox / "npmrc"),
        "npm_config_globalconfig": str(sandbox / "global-npmrc"),
        "LITCODEX_NO_UPDATE_NOTIFIER": "1",
        "TERM": "xterm-256color", "COLORTERM": "truecolor", "LC_ALL": "en_US.UTF-8",
    })
    return env


def asked(plain, cards):
    if not cards:
        return QUESTION.findall(plain)
    return list(dict.fromkeys(CARD.findall(plain)))


def run_pty(command, cwd, env, expected, cards, rows):
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, 100, 0, 0))
    child = None
    output = bytearray()
    answered = []
    failures = []
    try:
        child = subprocess.Popen(command, cwd=cwd, env=env, stdin=slave, stdout=slave,
                                 stderr=slave, start_new_session=True)
        os.close(slave)
        slave = None
        deadline = time.monotonic() + 60
        while True:
            if time.monotonic() > deadline:
                failures.append("installer exceeded 60-second deadline")
                break
            readable, _, _ = select.select([master], [], [], 0.1)
            if not readable:
                if child.poll() is not None:
                    break
                continue
            try:
                chunk = os.read(master, 65536)
            except OSError as error:
                if error.errno != errno.EIO:
                    raise
                break
            if not chunk:
                break
            output.extend(chunk)
            if len(output) > 2_000_000:
                failures.append("installer exceeded transcript bound")
                break
            plain = ANSI.sub("", output.decode("utf-8", errors="replace"))
            questions = asked(plain, cards)
            if len(questions) > len(answered):
                index = len(answered)
                if index >= len(expected) or questions[index] != expected[index][0]:
                    failures.append(f"unexpected prompt: {questions[index]!r}")
                    break  # Never answer a forbidden prompt just to get a green exit.
                if cards:
                    time.sleep(0.5)  # Past the moment in which an Enter still belongs to the letter before it.
                os.write(master, (expected[index][1] + ("" if cards else "\n")).encode())
                answered.append(questions[index])
        if not failures:
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                failures.append("installer did not exit after PTY closed")
    finally:
        if child is not None:
            # Also stop any child still holding the terminal after the installer exits.
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait()
        os.close(master)
        if slave is not None:
            os.close(slave)
    if len(answered) != len(expected):
        failures.append(f"answered {len(answered)}/{len(expected)} expected prompts")
    return child.returncode, bytes(output), answered, failures


def probe(binary, sandbox, evidence, case):
    name, flags, extra_env, expected, color, blocks, style = case[:7]
    rows = case[7] if len(case) > 7 else 40
    cards = expected in (ALL_CARDS, STYLE_CARDS, CARD_STOP)
    directory = sandbox / name
    env = environment(directory)
    env.update(extra_env)
    project = directory / "project"
    project.mkdir()
    command = [str(binary), "install", *flags]
    if name == "non-tty":
        result = subprocess.run(command, cwd=project, env=env, input=b"", stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, timeout=60, check=False)
        code, output, answered, failures = result.returncode, result.stdout, [], []
    else:
        code, output, answered, failures = run_pty(command, project, env, expected, cards, rows)
    (evidence / f"{name}.txt").write_bytes(output)
    plain = ANSI.sub("", output.decode("utf-8", errors="replace")).replace("\r", "")
    # Cards move the cursor even without colour; only SGR counts as colour there.
    escapes = len(SGR.findall(output)) if cards else output.count(b"\x1b")
    has_blocks = bool(re.search("[\u2580-\u259f]", plain))
    config = Path(env["CODEX_HOME"]) / "config.toml"
    installed = config.is_file() and (Path(env["CODEX_HOME"]) / "plugins/cache/litcodex/litcodex").is_dir()
    dry_run = "--dry-run" in flags
    stopped = expected == CARD_STOP
    if code != (1 if stopped else 0):
        failures.append(f"exit {code}, expected {1 if stopped else 0}")
    if cards and output.rfind(b"\x1b[?25h") < output.rfind(b"\x1b[?25l"):
        failures.append("the cursor was left hidden")
    if cards and QUESTION.search(plain):
        failures.append("a card run also printed a plain prompt")
    if not cards and CARD.search(plain):
        failures.append("a plain run drew a card")
    if installed == (dry_run or stopped):
        failures.append(f"installed={installed}, dryRun={dry_run}")
    if bool(escapes) != color:
        failures.append(f"escape count {escapes}, color expected={color}")
    if color and b"\x1b[38;2;" not in output:
        failures.append("positive color control lacks truecolor SGR")
    if has_blocks != blocks:
        failures.append(f"blocks={has_blocks}, expected={blocks}")
    # Cards without UTF-8 keep every byte they draw ASCII, the wordmark line included.
    wordmark = "LIT - codex cli" if cards else "LIT · codex cli"
    if not blocks and "--no-tui" not in flags and "--json" not in flags and wordmark not in plain:
        failures.append("plain LIT wordmark line missing")
    if not expected and (QUESTION.search(plain) or "Choose an output style" in plain):
        failures.append("noninteractive invocation printed a picker")
    config_text = config.read_text() if config.is_file() else ""
    actual_style = re.search(r'^litcodex_output_style = "([^"]+)"$', config_text, re.M)
    actual_style = actual_style[1] if actual_style else None
    if actual_style != style:
        failures.append(f"persisted style={actual_style!r}, expected={style!r}")
    return {"name": name, "exitCode": code, "ok": not failures, "failures": failures,
            "escapeCount": escapes, "blocks": has_blocks, "promptsAnswered": answered,
            "installed": installed, "style": actual_style}


def main():
    evidence_root = ROOT / ".litcodex/installer-tty-policy"
    evidence_root.mkdir(parents=True, exist_ok=True)
    evidence = Path(tempfile.mkdtemp(prefix="run-", dir=evidence_root))
    sandbox = evidence / "sandbox"
    env = environment(sandbox)
    receipt = {"cases": [], "setup": [], "cleaned": False}

    def setup(name, command, cwd):
        result = subprocess.run(command, cwd=cwd, env=env, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=180, check=False)
        (evidence / f"{name}.stdout").write_bytes(result.stdout)
        (evidence / f"{name}.stderr").write_bytes(result.stderr)
        receipt["setup"].append({"name": name, "exitCode": result.returncode})
        if result.returncode:
            raise RuntimeError(f"{name} failed: exit {result.returncode}")
        return result.stdout

    try:
        codex = ROOT / "node_modules/.bin/codex"
        receipt["codex"] = setup("codex-version", [str(codex), "--version"], sandbox).decode().strip()
        pack_dir = sandbox / "pack"
        pack_dir.mkdir()
        packed = json.loads(setup("pack", ["npm", "pack", "--workspace=packages/litcodex-ai",
                                "--pack-destination", str(pack_dir), "--json"], ROOT))[0]
        tarball = pack_dir / packed["filename"]
        receipt["packageSha256"] = hashlib.sha256(tarball.read_bytes()).hexdigest()
        receipt["packageFiles"] = len(packed["files"])
        prefix = sandbox / "prefix"
        setup("npm-install", ["npm", "install", "-g", "--prefix", str(prefix), "--offline",
                              "--no-audit", "--no-fund", str(tarball)], sandbox)
        binary = prefix / "bin/litcodex"
        cases = [
            ("yes-ci-empty", ["--yes"], {"CI": ""}, [], False, True, None),
            ("yes-no-color-empty", ["--yes"], {"NO_COLOR": ""}, [], False, True, None),
            ("yes-dumb", ["--yes"], {"TERM": "dumb"}, [], False, False, None),
            ("yes-non-utf8", ["--yes"], {"LC_ALL": "C"}, [], False, False, None),
            ("ci-empty", [], {"CI": ""}, [], False, True, None),
            ("explicit-style", ["--yes", "--style", "eli5"], {"NO_COLOR": ""}, [], False, True, "eli5"),
            ("non-tty", [], {}, [], False, False, None),
            ("yes-color", ["--yes"], {}, [], True, True, None),
            ("cards-color", [], {}, ALL_CARDS, True, True, "eli5"),
            ("cards-no-color", [], {"NO_COLOR": ""}, ALL_CARDS, False, True, "eli5"),
            ("cards-non-utf8", [], {"LC_ALL": "C"}, ALL_CARDS, False, False, "eli5"),
            ("cards-explicit-style", ["--style", "eli5-ko"], {}, STYLE_CARDS, True, True, "eli5-ko"),
            ("cards-ctrl-c", [], {}, CARD_STOP, True, True, None),
            ("plain-dumb", [], {"TERM": "dumb"}, ALL_PROMPTS, False, False, "eli5"),
            ("plain-short-window", [], {}, ALL_PROMPTS, True, True, "eli5", 10),
            ("no-tui", ["--no-tui"], {}, [], False, False, None),
            ("json", ["--json"], {}, [], False, False, None),
            ("dry-run", ["--dry-run"], {}, [], False, True, None),
        ]
        for case in cases:
            result = probe(binary, sandbox, evidence, case)
            receipt["cases"].append(result)
            print(f"{'PASS' if result['ok'] else 'FAIL'} {result['name']}: {result['failures']}", flush=True)
    except Exception as error:
        receipt["error"] = str(error)
    finally:
        shutil.rmtree(sandbox)
        receipt["cleaned"] = not sandbox.exists()
        receipt["ok"] = (not receipt.get("error") and len(receipt["cases"]) == len(cases)
                         and all(case["ok"] for case in receipt["cases"]) and receipt["cleaned"])
        (evidence / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
        print(f"Evidence: {evidence.relative_to(ROOT)}/receipt.json", flush=True)
        if receipt.get("error"):
            print(receipt["error"], flush=True)
    return 0 if receipt["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
