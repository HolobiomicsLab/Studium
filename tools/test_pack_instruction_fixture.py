"""The route A instruction: experience_packet.py and the TypeScript packInstruction write the same text.

The fixtures are read by packages/lesson-session-host/src/pack-instruction.test.ts too (same inputs there).
"""
import hashlib
import json
from pathlib import Path

import pytest

from experience_packet import APPROVAL_SCHEMA, MARKETPLACE_URL, PACK_TEXT, pack_lesson

FIXTURES = Path(__file__).resolve().parent.parent / "packages" / "lesson-session-host" / "src" / "fixtures"
INPUT = {
    "title": "Les orbitales", "reviewer": "Élise Dumont", "date": "2026-11-27",
    "fingerprint": "0123456789ab", "file": "chem-l1.studium.zip",
}


@pytest.mark.parametrize(
    ("language", "fixture_name", "draft_notice"),
    [
        ("en", "pack-instruction.en.txt", ""),
        ("fr", "pack-instruction.fr.txt", ""),
        ("en", "pack-instruction-agent.en.txt", "Drafted with an AI assistant.\n"),
        ("fr", "pack-instruction-agent.fr.txt", "Rédigée avec un assistant d'IA.\n"),
    ],
)
def test_pack_instruction_equals_the_shared_fixture(language, fixture_name, draft_notice):
    expected = (FIXTURES / fixture_name).read_text(encoding="utf-8")
    text = PACK_TEXT[language]["instruction"].format(
        marketplace=MARKETPLACE_URL, draft_notice=draft_notice, **INPUT
    )
    assert text == expected


@pytest.mark.parametrize(
    ("language", "drafted_by", "fixture_name"),
    [
        ("en", "teacher", "pack-instruction.en.txt"),
        ("fr", "teacher", "pack-instruction.fr.txt"),
        ("en", "agent", "pack-instruction-agent.en.txt"),
        ("fr", "agent", "pack-instruction-agent.fr.txt"),
    ],
)
def test_pack_lesson_uses_the_matching_instruction(language, drafted_by, fixture_name, tmp_path):
    lesson = {
        "bundle_id": "chem-l1",
        "metadata": {
            "title": INPUT["title"],
            "language": language,
            "authoring": {"mode": "teacher", "drafted_by": drafted_by},
        },
    }
    lesson_bytes = json.dumps(lesson, ensure_ascii=False).encode("utf-8")
    lesson_path = tmp_path / "lesson.json"
    lesson_path.write_bytes(lesson_bytes)
    approval = {
        "schema": APPROVAL_SCHEMA,
        "bundle_sha256": hashlib.sha256(lesson_bytes).hexdigest(),
        "reviewer": INPUT["reviewer"],
        "reviewed_at": INPUT["date"] + "T12:00:00Z",
    }
    (tmp_path / "approval.json").write_text(json.dumps(approval), encoding="utf-8")

    report = pack_lesson(bundle_path=lesson_path, out=tmp_path)

    expected = (FIXTURES / fixture_name).read_text(encoding="utf-8")
    expected = expected.replace(INPUT["fingerprint"], hashlib.sha256(lesson_bytes).hexdigest()[:12])
    assert report["instruction"] == expected
