"""`experience_packet.py pack`: one distributable zip from an approved lesson folder."""
from __future__ import annotations

import json
import os
import sys
import zipfile
from pathlib import Path

import pytest

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))

from experience_packet import check_response, main, prepare_packet  # noqa: E402

EXAMPLE = TOOLS.parent / "examples" / "literature-experience"


def _fill(value: object) -> object:
    if isinstance(value, dict):
        return {key: _fill(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_fill(item) for item in value]
    if isinstance(value, str) and (value.lstrip().startswith("TODO") or "TODO:" in value):
        return "Finished authored content grounded in the cited passage."
    return value


def _build_lesson(tmp_path: Path, *, language: str | None = None) -> Path:
    """A finished teacher lesson folder (not yet approved), built by the tool's own steps."""
    from experience_packet import build_lesson_bundle

    packet = tmp_path / "packet"
    prepare_packet(passages_path=EXAMPLE / "passages.json", output_dir=packet, title="Spectral evidence", target=None)
    course = tmp_path / "course"
    check_response(packet_dir=packet, response_path=EXAMPLE / "author-response.json", output_dir=course)
    folder = tmp_path / "lesson-folder"
    folder.mkdir()
    lesson = build_lesson_bundle(course_dir=course, output_path=folder / "lesson.json")
    bundle = _fill(json.loads(lesson.read_text()))
    if language is not None:
        bundle["metadata"]["language"] = language
    lesson.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return lesson


def _approve(lesson: Path, name: str = "Marie Curie") -> None:
    assert main(["approve", "--bundle", str(lesson), "--validated-by", name]) == 0


@pytest.fixture(autouse=True)
def _ephemeral(monkeypatch, tmp_path):
    monkeypatch.setenv("STUDIUM_EPHEMERAL", "1")
    monkeypatch.setenv("STUDIUM_HOME", str(tmp_path / "studium-home"))


@pytest.fixture
def approved(tmp_path: Path) -> Path:
    lesson = _build_lesson(tmp_path)
    assets = lesson.parent / "assets"
    (assets / "img").mkdir(parents=True)
    (assets / "b.txt").write_bytes(b"bee")
    (assets / "a.txt").write_bytes(b"ay")
    (assets / "img" / "c.bin").write_bytes(b"\x00\x01")
    (assets / ".DS_Store").write_bytes(b"junk")
    _approve(lesson)
    return lesson


def _pack(lesson: Path, out: Path, *extra: str) -> int:
    return main(["pack", "--bundle", str(lesson), "--out", str(out), *extra])


def _bundle_id(lesson: Path) -> str:
    return json.loads(lesson.read_text())["bundle_id"]


def test_archive_holds_lesson_approval_and_sorted_assets_byte_identical(approved, tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 0
    archive = out / f"{_bundle_id(approved)}.studium.zip"
    with zipfile.ZipFile(archive) as z:
        assert z.namelist() == ["lesson.json", "approval.json", "assets/a.txt", "assets/b.txt", "assets/img/c.bin"]
        assert all(info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) for info in z.infolist())
        assert z.read("lesson.json") == approved.read_bytes()
        assert z.read("approval.json") == (approved.parent / "approval.json").read_bytes()
        assert z.read("assets/a.txt") == b"ay"
        assert z.read("assets/img/c.bin") == b"\x00\x01"
    assert str(archive) in capsys.readouterr().out


def test_reviews_community_and_hidden_files_are_not_packed(approved, tmp_path):
    (approved.parent / "community").mkdir()
    (approved.parent / "community" / "note.json").write_text("{}")
    (approved.parent / ".DS_Store").write_bytes(b"x")
    assert (approved.parent / "reviews").is_dir()  # approve wrote a receipt there
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 0
    with zipfile.ZipFile(out / f"{_bundle_id(approved)}.studium.zip") as z:
        names = z.namelist()
    assert not any(n.startswith(("reviews", "community")) or ".DS_Store" in n for n in names)
    assert not any(n.endswith("/") for n in names)


def test_without_approval_refuses_and_writes_nothing(tmp_path, capsys):
    lesson = _build_lesson(tmp_path)
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(lesson, out) == 1
    assert list(out.iterdir()) == []
    assert "approve" in capsys.readouterr().err


def test_lesson_edited_after_approval_refuses_and_writes_nothing(approved, tmp_path, capsys):
    approved.write_bytes(approved.read_bytes() + b" ")
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    assert list(out.iterdir()) == []
    assert "approve again" in capsys.readouterr().err


def test_symlink_under_assets_refuses(approved, tmp_path, capsys):
    target = tmp_path / "secret.txt"
    target.write_text("not for the course")
    os.symlink(target, approved.parent / "assets" / "link.txt")
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    assert list(out.iterdir()) == []
    assert "link.txt" in capsys.readouterr().err


def test_existing_output_is_kept_without_force_and_replaced_with_it(approved, tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    archive = out / f"{_bundle_id(approved)}.studium.zip"
    archive.write_bytes(b"precious")
    assert _pack(approved, out) == 1
    assert archive.read_bytes() == b"precious"
    assert _pack(approved, out, "--force") == 0
    assert zipfile.is_zipfile(archive)


def test_out_may_name_the_file_itself(approved, tmp_path):
    target = tmp_path / "chosen.studium.zip"
    assert _pack(approved, target) == 0
    assert zipfile.is_zipfile(target)


def _approved_as(lesson: Path, bundle_id: str, authoring: dict | None) -> None:
    """Give the built lesson an identifier and an authoring block, then approve those exact bytes."""
    bundle = json.loads(lesson.read_text())
    bundle["bundle_id"] = bundle_id
    if authoring is None:
        bundle["metadata"].pop("authoring", None)
    else:
        bundle["metadata"]["authoring"] = authoring
    lesson.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    _approve(lesson)


def test_an_approved_assistant_created_lesson_is_packed_without_self_study_in_its_name(tmp_path, capsys):
    lesson = _build_lesson(tmp_path)
    _approved_as(lesson, "self-study-spectral", {"mode": "teacher", "author_is_learner": False, "drafted_by": "agent"})
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()
    assert _pack(lesson, out, "--json", "--scorm12") == 0
    report = json.loads(capsys.readouterr().out)
    assert sorted(path.name for path in out.iterdir()) == ["spectral.scorm12.zip", "spectral.studium.zip"]
    assert report["path"] == str((out / "spectral.studium.zip").resolve())
    assert report["bundle_id"] == "self-study-spectral"
    assert "spectral.studium.zip" in report["instruction"]
    assert "self-study-" not in report["instruction"]
    with zipfile.ZipFile(out / "spectral.studium.zip") as archive:
        assert json.loads(archive.read("lesson.json"))["bundle_id"] == "self-study-spectral"


def test_file_stem_keeps_the_identifier_of_every_other_lesson():
    from experience_packet import _pack_file_stem

    teacher = {"authoring": {"mode": "teacher"}}
    assert _pack_file_stem("self-study-chimie", teacher) == "chimie"
    assert _pack_file_stem("chimie-l1", teacher) == "chimie-l1"
    assert _pack_file_stem("chimie-l1", {}) == "chimie-l1"
    assert _pack_file_stem("self-study-chimie", {"authoring": {"mode": "self_study"}}) == "self-study-chimie"
    assert _pack_file_stem("self-study-chimie", {}) == "self-study-chimie"
    assert _pack_file_stem("self-study-", teacher) == "self-study-"
    assert _pack_file_stem("self-study-con", teacher) == "self-study-con"


def test_bad_bundle_id_refuses(approved, tmp_path, capsys):
    bundle = json.loads(approved.read_text())
    bundle["bundle_id"] = "../evil"
    approved.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    _approve(approved)
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    assert list(out.iterdir()) == []


def test_instruction_follows_the_lesson_language_and_the_flag(tmp_path, capsys):
    english = _build_lesson(tmp_path / "en", language="en")
    french = _build_lesson(tmp_path / "fr", language="fr")
    _approve(english)
    _approve(french)
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()

    assert _pack(english, out) == 0
    text = capsys.readouterr().out
    assert "Validated by Marie Curie on " in text and "Install VS Code" in text
    assert "https://marketplace.visualstudio.com/items?itemName=holobiomicslab.studium-vscode" in text
    assert "Import a lesson file" in text and "Leçon :" not in text

    assert _pack(french, out, "--force") == 0
    text = capsys.readouterr().out
    assert "Validée par Marie Curie le " in text and "Installez VS Code" in text
    assert "Importer un fichier de leçon" in text and "Lesson:" not in text

    assert _pack(english, out, "--force", "--language", "fr") == 0
    assert "Installez VS Code" in capsys.readouterr().out
    assert _pack(french, out, "--force", "--language", "en") == 0
    assert "Install VS Code" in capsys.readouterr().out


def test_json_reports_path_id_hash_reviewer_and_asset_count(approved, tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()
    assert _pack(approved, out, "--json") == 0
    report = json.loads(capsys.readouterr().out)
    approval = json.loads((approved.parent / "approval.json").read_text())
    assert report["path"] == str((out / f"{_bundle_id(approved)}.studium.zip").resolve())
    assert report["bundle_id"] == _bundle_id(approved)
    assert report["sha256"] == approval["bundle_sha256"]
    assert report["reviewer"] == "Marie Curie"
    assert report["assets"] == 3


# --- follow-up: names the importer would refuse, incomplete approvals, labelled output ---------------

import experience_packet as ep  # noqa: E402


def _packed_names(lesson: Path, out: Path) -> list[str]:
    with zipfile.ZipFile(out / f"{_bundle_id(lesson)}.studium.zip") as z:
        return z.namelist()


def test_os_junk_is_skipped_like_hidden_files(approved, tmp_path):
    assets = approved.parent / "assets"
    (assets / "Icon\r").write_bytes(b"x")
    (assets / "Thumbs.db").write_bytes(b"x")
    (assets / "DESKTOP.INI").write_bytes(b"x")
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 0
    assert _packed_names(approved, out) == ["lesson.json", "approval.json", "assets/a.txt", "assets/b.txt", "assets/img/c.bin"]


@pytest.mark.parametrize(
    "name",
    ["fig:1.png", "a*b.png", 'q"x.png', "a<b", "a|b", "tab\there.png", "trail.", "trail ", "con", "NUL.txt", "Com1.png", "lpt9"],
)
def test_asset_name_the_importer_would_refuse_is_refused_with_its_name(approved, tmp_path, capsys, name):
    (approved.parent / "assets" / name).write_bytes(b"x")
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    assert list(out.iterdir()) == []
    err = capsys.readouterr().err
    assert len(err.strip().splitlines()) == 1
    assert "assets/" in err and "rename" in err


def test_backslash_in_a_directory_name_is_refused(approved, tmp_path):
    (approved.parent / "assets" / "d\\e").mkdir()
    (approved.parent / "assets" / "d\\e" / "f.png").write_bytes(b"x")
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1


def test_name_rules_cover_what_a_filesystem_cannot_hold():
    assert ep._pack_member_problem("é" * 128)  # 256 UTF-8 bytes in one segment
    assert ep._pack_member_problem("/".join(["d" * 200] * 6 + ["f.png"]))  # whole name over 1024 bytes
    assert ep._pack_member_problem("a//b") and ep._pack_member_problem("a/./b") and ep._pack_member_problem("../b")
    assert not ep._pack_member_problem("img/fig 1.png")


def test_limits_name_what_is_over(approved, tmp_path, monkeypatch, capsys):
    out = tmp_path / "out"
    out.mkdir()
    monkeypatch.setattr(ep, "PACK_MAX_MEMBERS", 4)
    assert _pack(approved, out) == 1
    assert "members" in capsys.readouterr().err
    monkeypatch.setattr(ep, "PACK_MAX_MEMBERS", 2000)
    monkeypatch.setattr(ep, "PACK_MAX_ASSET_BYTES", 2)
    assert _pack(approved, out) == 1
    assert "b.txt" in capsys.readouterr().err
    monkeypatch.setattr(ep, "PACK_MAX_ASSET_BYTES", 50 * 1024 * 1024)
    monkeypatch.setattr(ep, "PACK_MAX_TOTAL_BYTES", approved.stat().st_size)
    assert _pack(approved, out) == 1
    assert "total" in capsys.readouterr().err
    assert list(out.iterdir()) == []


@pytest.mark.parametrize("bundle_id", ["trail.", "CON", "nul.x", "Lesson.JSON", "approval.json", "ASSETS", "reviews", "community", "data", "node_modules", "dist"])
def test_reserved_bundle_ids_are_refused(approved, tmp_path, bundle_id):
    bundle = json.loads(approved.read_text())
    bundle["bundle_id"] = bundle_id
    approved.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    _approve(approved)
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    assert list(out.iterdir()) == []


@pytest.mark.parametrize("change", [{"reviewer": "  "}, {"reviewer": None}, {"reviewed_at": ""}, {"reviewed_at": None}, {"reviewed_at": 5}, "drop_reviewed_at"])
def test_incomplete_approval_is_refused(approved, tmp_path, capsys, change):
    path = approved.parent / "approval.json"
    record = json.loads(path.read_text())
    if change == "drop_reviewed_at":
        del record["reviewed_at"]
    else:
        record.update(change)
    path.write_text(json.dumps(record))
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    assert list(out.iterdir()) == []
    err = capsys.readouterr().err
    assert "incomplete" in err and "approve again" in err


def test_plain_output_is_labelled_in_the_instruction_language(approved, tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()
    assert _pack(approved, out) == 0
    lines = capsys.readouterr().out.splitlines()
    assert any(line.startswith("Approved by Marie Curie on ") for line in lines)
    assert any(line.startswith("Lesson fingerprint: ") and len(line.split(": ")[1]) == 12 for line in lines)
    assert "Figures and other assets: 3" in lines
    marker = lines.index("Text to paste next to the file in your course page:")
    assert lines[marker + 1].startswith("Lesson: ")
    assert not any("assets: " in line and "Figures" not in line for line in lines)
    assert _pack(approved, out, "--force", "--language", "fr") == 0
    lines = capsys.readouterr().out.splitlines()
    assert "Texte à coller à côté du fichier dans votre page de cours :" in lines
    assert any(line.startswith("Approuvée par Marie Curie le ") for line in lines)
    assert "Figures et autres fichiers : 3" in lines


def test_json_carries_the_instruction(approved, tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()
    assert _pack(approved, out, "--json") == 0
    report = json.loads(capsys.readouterr().out)
    assert report["instruction"].startswith("Lesson: ")


def test_title_and_reviewer_cannot_add_lines_to_the_instruction(approved, tmp_path, capsys):
    bundle = json.loads(approved.read_text())
    bundle["metadata"]["title"] = "Two\nlines\x00 \x07 here"
    approved.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    _approve(approved, "Prof\nX\r\ty")
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()
    assert _pack(approved, out, "--json") == 0
    instruction = json.loads(capsys.readouterr().out)["instruction"]
    assert instruction.splitlines()[0] == "Lesson: Two lines here"
    assert instruction.splitlines()[1].startswith("Validated by Prof X y on ")


def test_two_assets_one_name_on_a_student_computer_are_found():
    """The importer refuses two members that differ only by case or Unicode form; a case-sensitive
    file system can hold both, so the packer must find them (a macOS disk cannot build this on disk)."""
    from experience_packet import _pack_duplicate

    sharp_s = "stra" + chr(0xDF) + "e.png"
    decomposed = "e" + chr(0x301) + ".png"
    composed = chr(0xE9) + ".png"
    assert _pack_duplicate(["fig/a.png", "fig/b.png"]) is None
    assert _pack_duplicate(["fig/a.png", "FIG/A.PNG"]) == ("fig/a.png", "FIG/A.PNG")
    assert _pack_duplicate([sharp_s, "STRASSE.png"]) == (sharp_s, "STRASSE.png")
    assert _pack_duplicate([decomposed, composed]) == (decomposed, composed)


# --- second follow-up ---------------------------------------------------------------------------


def test_a_file_and_a_folder_of_one_folded_name_are_found():
    """A case-sensitive disk can hold assets/Img (a file) next to assets/img/x.png; the importer refuses it."""
    from experience_packet import _pack_duplicate

    assert _pack_duplicate(["Img", "img/x.png"]) == ("Img", "img/x.png")
    assert _pack_duplicate(["img/x.png", "IMG"]) == ("IMG", "img/x.png") or _pack_duplicate(["img/x.png", "IMG"]) == ("img/x.png", "IMG")
    assert _pack_duplicate(["a/B", "a/b/c/d.png"]) is not None
    assert _pack_duplicate(["img/x.png", "img/y.png", "imgs"]) is None


def test_lesson_over_the_importer_cap_is_refused_with_size_and_limit(approved, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(ep, "PACK_MAX_LESSON_BYTES", 100)
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    err = capsys.readouterr().err
    assert "lesson.json" in err and "100 bytes" in err
    assert list(out.iterdir()) == []


def test_approval_over_the_importer_cap_is_refused(approved, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(ep, "PACK_MAX_APPROVAL_BYTES", 50)
    out = tmp_path / "out"
    out.mkdir()
    assert _pack(approved, out) == 1
    err = capsys.readouterr().err
    assert "approval.json" in err and "50 bytes" in err and "approve again" in err
    assert list(out.iterdir()) == []


def test_importer_caps_match_the_contract():
    assert ep.PACK_MAX_LESSON_BYTES == 8388608 and ep.PACK_MAX_APPROVAL_BYTES == 65536


def test_a_name_that_is_not_utf8_is_a_bad_name_not_a_crash():
    broken = "fig" + chr(0xDC80) + ".png"
    assert ep._pack_member_problem(broken)
    assert ep._pack_member_problem("dir/" + broken)


def test_invisible_and_bidirectional_characters_are_dropped_from_the_text():
    marks = chr(0x202E) + chr(0x200B) + chr(0x2066) + chr(0x034F) + chr(0x180E) + chr(0x2028) + chr(0x2029)
    assert ep._plain_line("Pro" + marks + "f  X") == "Prof X"
    assert ep._plain_line("a" + chr(0x0A) + "b" + chr(0x07) + "c") == "a bc"


def test_reviewer_with_bidi_characters_gives_a_clean_instruction(approved, tmp_path, capsys):
    _approve(approved, "Prof" + chr(0x202E) + chr(0x200B) + chr(0x2066) + " X")
    out = tmp_path / "out"
    out.mkdir()
    capsys.readouterr()
    assert _pack(approved, out) == 0
    text = capsys.readouterr().out
    assert "Approved by Prof X on " in text
    assert not any(c in text for c in (chr(0x202E), chr(0x200B), chr(0x2066)))
