"""The route A instruction: experience_packet.py and the TypeScript packInstruction write the same text.

The fixtures are read by packages/lesson-session-host/src/pack-instruction.test.ts too (same inputs there).
"""
from pathlib import Path

import pytest

from experience_packet import MARKETPLACE_URL, PACK_TEXT

FIXTURES = Path(__file__).resolve().parent.parent / "packages" / "lesson-session-host" / "src" / "fixtures"
INPUT = {
    "title": "Les orbitales", "reviewer": "Élise Dumont", "date": "2026-11-27",
    "fingerprint": "0123456789ab", "file": "chem-l1.studium.zip",
}


@pytest.mark.parametrize("language", ["en", "fr"])
def test_pack_instruction_equals_the_shared_fixture(language):
    expected = (FIXTURES / f"pack-instruction.{language}.txt").read_text(encoding="utf-8")
    text = PACK_TEXT[language]["instruction"].format(marketplace=MARKETPLACE_URL, **INPUT)
    assert text == expected
