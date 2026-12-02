"""Parity gate for the TypeScript approval/packer and the Python pack command.

The VS Code path approves and packs in TypeScript.  ``experience_packet.py pack`` must accept
that approved directory without rewriting either record.  This test deliberately starts with a
Python-spelled float (``1.0``): approval normalises it with JavaScript (``1``), after which both
packers preserve the exact approved bytes.

Run: /Users/nothiasl/git/prototype-build/.venv/bin/python -m pytest tools/test_approve_parity.py -q
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path


TOOLS = Path(__file__).resolve().parent
REPO_ROOT = TOOLS.parent
EXPERIENCE_PACKET = TOOLS / "experience_packet.py"
APPROVAL_MODULE = REPO_ROOT / "packages" / "lesson-session-host" / "src" / "lesson-approval.ts"
PACK_MODULE = REPO_ROOT / "packages" / "lesson-session-host" / "src" / "lesson-pack.ts"
TSX_CANDIDATES = (
    REPO_ROOT / "node_modules/.pnpm/node_modules/.bin/tsx",
    REPO_ROOT / "node_modules/.bin/tsx",
)
TSX_LOADER_CANDIDATES = (
    REPO_ROOT / "node_modules/.pnpm/node_modules/tsx/dist/loader.mjs",
    REPO_ROOT / "node_modules/tsx/dist/loader.mjs",
)


def _tsx() -> Path:
    for path in TSX_CANDIDATES:
        if path.exists():
            return path
    raise AssertionError(
        "tsx not found: run `pnpm install` at the repository root. This gate executes the "
        "TypeScript approval and packing functions, so it cannot skip the TypeScript side."
    )


def _tsx_loader() -> Path:
    _tsx()
    for path in TSX_LOADER_CANDIDATES:
        if path.exists():
            return path
    raise AssertionError("tsx is installed but its Node import hook could not be found")


def _typescript_runner(tmp_path: Path, body: str, *args: Path) -> subprocess.CompletedProcess[str]:
    tsx_loader = _tsx_loader()
    # The runner lives outside the repository package tree, so use .mts to make its ESM contract
    # (including top-level await) explicit rather than depending on a parent package.json.
    runner = tmp_path / "approve-parity-runner.mts"
    runner.write_text(
        (
            f'import {{ approveLesson, checkApprovable, lessonJsonBytes }} from "{APPROVAL_MODULE.as_uri()}";\n'
            f'import {{ writeLessonFile }} from "{PACK_MODULE.as_uri()}";\n'
            + body
        ),
        encoding="utf-8",
    )
    fake_home = tmp_path / "fake-home"
    fake_home.mkdir(exist_ok=True)
    env = {
        key: os.environ[key]
        for key in ("PATH", "LANG", "LC_ALL", "TMPDIR")
        if key in os.environ
    }
    env.update({
        "HOME": str(fake_home),
        "STUDIUM_EPHEMERAL": "1",
        "STUDIUM_HOME": str(tmp_path / "studium-home"),
        "STUDIUM_DATA_DIR": str(tmp_path / "studium-data"),
    })
    result = subprocess.run(
        # The tsx CLI opens an IPC socket for its cache on current Node versions; the managed
        # test sandbox forbids that socket. Node's documented tsx import hook uses the same local
        # transformer without the CLI's IPC side channel.
        ["node", "--import", tsx_loader.as_uri(), str(runner), *(str(arg) for arg in args)],
        cwd=REPO_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, f"TypeScript parity runner failed:\n{result.stderr[:2000]}"
    assert not (fake_home / ".studium").exists()
    return result


def _self_study_lesson() -> dict[str, object]:
    return {
        "schema_version": "1.4",
        "bundle_id": "self-study-parity",
        "source_plan_id": "source-set-parity",
        "metadata": {
            "title": "Équilibres chimiques",
            "target": "L1",
            # json.dumps intentionally spells this 1.0; TypeScript approval spells it 1.
            "duration_minutes": 1.0,
            "language": "fr",
            "discipline": "chimie",
            "authoring": {
                "mode": "self_study",
                "author_is_learner": False,
                "drafted_by": "agent",
                "note": "Vérifier l'équilibre",
            },
        },
        "concepts": [
            {
                "id": "c1",
                "title": "Équilibre",
                "description": "Un équilibre chimique dynamique.",
                "bloom_level_target": "understand",
            }
        ],
        "scenes": [
            {
                "id": "s1",
                "type": "intro",
                "title": "Introduction",
                "objective_refs": [],
                "concept_refs": ["c1"],
                "estimated_seconds": 30,
                "adaptation_hooks": [],
                "markdown": "Un équilibre met en jeu deux sens.",
            }
        ],
        "rules": [],
        "validated_by": "SELF-STUDY — not teacher-validated",
        "validated_at": "2026-12-01T09:00:00.000Z",
    }


def test_typescript_approved_lesson_has_identical_typescript_and_python_archives(tmp_path: Path) -> None:
    lesson_dir = tmp_path / "lesson"
    assets = lesson_dir / "assets"
    (assets / "nested").mkdir(parents=True)
    (assets / "alpha.txt").write_bytes(b"alpha\n")
    (assets / "nested" / "é.txt").write_bytes("accentué\n".encode())
    (assets / "zeta.txt").write_bytes(b"zeta\n")
    lesson_path = lesson_dir / "lesson.json"
    lesson_path.write_text(json.dumps(_self_study_lesson(), ensure_ascii=False), encoding="utf-8")

    typescript_out = tmp_path / "typescript-out"
    result = _typescript_runner(
        tmp_path,
        """
const [lessonDir, outDir] = process.argv.slice(2);
const checked = await checkApprovable(lessonDir!);
const approved = await approveLesson({
  lessonDir: lessonDir!, reviewer: "Élise Dumont", expectedSha256: checked.lessonSha256,
  toolVersion: "0.10.0", now: () => new Date("2026-12-01T10:15:30.000Z"),
});
const packed = await writeLessonFile({ lessonDir: lessonDir!, outDir: outDir! });
process.stdout.write(JSON.stringify({ approved, packed }));
""",
        lesson_dir,
        typescript_out,
    )
    typescript_report = json.loads(result.stdout)

    python_out = tmp_path / "python-out"
    python_out.mkdir()
    packed = subprocess.run(
        [
            sys.executable,
            str(EXPERIENCE_PACKET),
            "pack",
            "--bundle",
            str(lesson_path),
            "--out",
            str(python_out),
            "--json",
        ],
        cwd=REPO_ROOT,
        env={**os.environ, "STUDIUM_EPHEMERAL": "1", "STUDIUM_HOME": str(tmp_path / "studium-home")},
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert packed.returncode == 0, f"experience_packet.py pack failed:\n{packed.stderr[:2000]}"

    typescript_zip = Path(typescript_report["packed"]["path"])
    python_zip = Path(json.loads(packed.stdout)["path"])
    expected_members = [
        "lesson.json",
        "approval.json",
        "assets/alpha.txt",
        "assets/nested/é.txt",
        "assets/zeta.txt",
    ]
    with zipfile.ZipFile(typescript_zip) as ts_archive, zipfile.ZipFile(python_zip) as py_archive:
        assert ts_archive.namelist() == expected_members
        assert py_archive.namelist() == expected_members
        for member in ("lesson.json", "approval.json"):
            assert ts_archive.read(member) == py_archive.read(member) == (lesson_dir / member).read_bytes()

    lesson_bytes = lesson_path.read_bytes()
    assert b'"duration_minutes": 1,' in lesson_bytes
    assert b'"duration_minutes": 1.0,' not in lesson_bytes
    assert typescript_report["approved"]["lessonSha256"] == json.loads(packed.stdout)["sha256"]


def test_float_spelling_boundary_is_explicit_and_does_not_require_python_renormalisation(
    tmp_path: Path,
) -> None:
    typescript_bytes = tmp_path / "typescript-floats.json"
    _typescript_runner(
        tmp_path,
        """
import { writeFile } from "node:fs/promises";
const [output] = process.argv.slice(2);
await writeFile(output!, lessonJsonBytes({ one: 1.0, tiny: 1e-7 }));
""",
        typescript_bytes,
    )

    python_bytes = (
        json.dumps({"one": 1.0, "tiny": 1e-7}, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    ).encode()
    assert typescript_bytes.read_bytes() == b'{\n  "one": 1,\n  "tiny": 1e-7\n}\n'
    assert python_bytes == b'{\n  "one": 1.0,\n  "tiny": 1e-07\n}\n'
    assert typescript_bytes.read_bytes() != python_bytes
