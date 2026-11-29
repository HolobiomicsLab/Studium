"""`experience_packet.py pack --scorm12`: the SCORM 1.2 launcher package written next to the .studium.zip."""
from __future__ import annotations

import json
import sys
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree

import pytest

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))

from experience_packet import main  # noqa: E402
from test_experience_pack import _approve, _build_lesson, _bundle_id, _ephemeral  # noqa: E402,F401

HOSTILE_TITLE = '<script>alert("x")</script> & "quoted" \'single\''
HOSTILE_REVIEWER = '<img src=x onerror=alert(1)> "Eve" & Co'
IMSCP = "{http://www.imsproject.org/xsd/imscp_rootv1p1p2}"
ADLCP = "{http://www.adlnet.org/xsd/adlcp_rootv1p2}"
MEMBERS = ["imsmanifest.xml", "index.html", "studium-scorm.js"]


def _lesson(tmp_path: Path, *, title: str | None = None, reviewer: str = "Marie Curie", language: str | None = None) -> Path:
    lesson = _build_lesson(tmp_path, language=language)
    if title is not None:
        bundle = json.loads(lesson.read_text())
        bundle["metadata"]["title"] = title
        lesson.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    assets = lesson.parent / "assets"
    assets.mkdir()
    (assets / "a.txt").write_bytes(b"ay")
    _approve(lesson, reviewer)
    return lesson


@pytest.fixture
def lesson(tmp_path: Path) -> Path:
    return _lesson(tmp_path)


def _scorm(lesson: Path, out: Path, *extra: str) -> int:
    out.mkdir(exist_ok=True)
    return main(["pack", "--bundle", str(lesson), "--out", str(out), "--scorm12", *extra])


def _paths(lesson: Path, out: Path) -> tuple[Path, Path]:
    bundle_id = _bundle_id(lesson)
    return out / f"{bundle_id}.studium.zip", out / f"{bundle_id}.scorm12.zip"


def _read(archive: Path, member: str) -> bytes:
    with zipfile.ZipFile(archive) as z:
        return z.read(member)


class _Tags(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: list[tuple[str, dict[str, str | None]]] = []
        self.text: list[str] = []

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

    def handle_data(self, data):
        self.text.append(data)


def _page(archive: Path) -> _Tags:
    parser = _Tags()
    parser.feed(_read(archive, "index.html").decode("utf-8"))
    return parser


def _words(page: _Tags) -> str:
    return " ".join("".join(page.text).replace("\xa0", " ").split())


def test_package_holds_exactly_the_manifest_page_script_and_the_lesson_zip(lesson, tmp_path, capsys):
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    studium, scorm = _paths(lesson, out)
    with zipfile.ZipFile(scorm) as z:
        assert z.namelist() == [*MEMBERS, studium.name]
        assert z.testzip() is None
    assert str(scorm) in capsys.readouterr().out


def test_embedded_lesson_zip_is_the_written_one_byte_for_byte(lesson, tmp_path):
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    studium, scorm = _paths(lesson, out)
    assert _read(scorm, studium.name) == studium.read_bytes()


def test_without_the_option_no_scorm_package_is_written(lesson, tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    assert main(["pack", "--bundle", str(lesson), "--out", str(out)]) == 0
    assert [p.name for p in out.iterdir()] == [f"{_bundle_id(lesson)}.studium.zip"]


def test_manifest_is_scorm_1_2_with_one_organization_one_item_one_sco(lesson, tmp_path):
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    studium, scorm = _paths(lesson, out)
    root = ElementTree.fromstring(_read(scorm, "imsmanifest.xml"))
    assert root.tag == f"{IMSCP}manifest"
    assert root.find(f"{IMSCP}metadata/{IMSCP}schema").text == "ADL SCORM"
    assert root.find(f"{IMSCP}metadata/{IMSCP}schemaversion").text == "1.2"
    organizations = root.find(f"{IMSCP}organizations")
    organization = organizations.findall(f"{IMSCP}organization")
    assert len(organization) == 1 and organizations.get("default") == organization[0].get("identifier")
    items = organization[0].findall(f"{IMSCP}item")
    assert len(items) == 1
    title = json.loads(lesson.read_text())["metadata"]["title"]
    assert organization[0].find(f"{IMSCP}title").text == title
    assert items[0].find(f"{IMSCP}title").text == title
    resources = root.find(f"{IMSCP}resources").findall(f"{IMSCP}resource")
    assert len(resources) == 1
    resource = resources[0]
    assert items[0].get("identifierref") == resource.get("identifier")
    assert resource.get("type") == "webcontent"
    assert resource.get(f"{ADLCP}scormtype") == "sco"
    assert resource.get("href") == "index.html"
    assert [f.get("href") for f in resource.findall(f"{IMSCP}file")] == ["index.html", "studium-scorm.js", studium.name]
    assert root.get("identifier") and root.get("identifier").isascii()


def test_two_runs_give_the_same_bytes(lesson, tmp_path):
    assert _scorm(lesson, tmp_path / "one") == 0
    assert _scorm(lesson, tmp_path / "two") == 0
    assert _paths(lesson, tmp_path / "one")[1].read_bytes() == _paths(lesson, tmp_path / "two")[1].read_bytes()
    with zipfile.ZipFile(_paths(lesson, tmp_path / "one")[1]) as z:
        assert {info.date_time for info in z.infolist()} == {(2020, 1, 1, 0, 0, 0)}


def test_hostile_title_and_reviewer_never_become_markup(tmp_path):
    lesson = _lesson(tmp_path, title=HOSTILE_TITLE, reviewer=HOSTILE_REVIEWER)
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    scorm = _paths(lesson, out)[1]
    html = _read(scorm, "index.html").decode("utf-8")
    assert "<script>alert" not in html and "<img" not in html
    assert "&lt;script&gt;alert" in html and "&amp;" in html
    page = _page(scorm)
    scripts = [attrs for tag, attrs in page.tags if tag == "script"]
    assert scripts == [{"src": "studium-scorm.js"}]
    assert "img" not in {tag for tag, _ in page.tags}
    assert HOSTILE_TITLE in "".join(page.text)
    assert HOSTILE_REVIEWER in "".join(page.text)
    manifest = _read(scorm, "imsmanifest.xml")
    root = ElementTree.fromstring(manifest)
    assert root.find(f"{IMSCP}organizations/{IMSCP}organization/{IMSCP}title").text == HOSTILE_TITLE
    assert b"<script>" not in manifest


def test_every_refusal_of_pack_writes_neither_file(tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    lesson = _build_lesson(tmp_path / "a")  # no approval
    assert _scorm(lesson, out) == 1
    edited = _lesson(tmp_path / "b")  # approved, then edited
    edited.write_bytes(edited.read_bytes() + b" ")
    assert _scorm(edited, out) == 1
    linked = _lesson(tmp_path / "c")  # a symbolic link under assets/
    secret = tmp_path / "secret.txt"
    secret.write_text("not for the course")
    (linked.parent / "assets" / "link.txt").symlink_to(secret)
    assert _scorm(linked, out) == 1
    assert list(out.iterdir()) == []
    assert capsys.readouterr().err.count("error:") == 3


def test_an_existing_scorm_file_refuses_without_force_and_nothing_is_written(lesson, tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    studium, scorm = _paths(lesson, out)
    scorm.write_bytes(b"mine")
    assert _scorm(lesson, out) == 1
    assert scorm.read_bytes() == b"mine" and not studium.exists()
    assert "--force" in capsys.readouterr().err
    assert _scorm(lesson, out, "--force") == 0
    assert zipfile.is_zipfile(scorm)


def test_an_existing_lesson_zip_refuses_without_force_and_no_scorm_is_written(lesson, tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    studium, scorm = _paths(lesson, out)
    studium.write_bytes(b"mine")
    assert _scorm(lesson, out) == 1
    assert studium.read_bytes() == b"mine" and not scorm.exists()
    assert [p.name for p in out.iterdir()] == [studium.name]


def test_no_partial_file_is_left_behind(lesson, tmp_path):
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    assert sorted(p.name for p in out.iterdir()) == sorted(p.name for p in _paths(lesson, out))


@pytest.mark.parametrize(
    "language, sentence, label",
    [
        ("en", "runs on your computer", "Download the lesson file"),
        ("fr", "se fait sur votre ordinateur", "Télécharger le fichier de la leçon"),
    ],
)
def test_page_is_in_the_lesson_language_with_the_same_instruction_pack_prints(tmp_path, capsys, language, sentence, label):
    lesson = _lesson(tmp_path, language=language)
    out = tmp_path / "out"
    capsys.readouterr()  # what approve printed
    assert _scorm(lesson, out, "--json") == 0
    report = json.loads(capsys.readouterr().out)
    assert report["language"] == language
    scorm = _paths(lesson, out)[1]
    assert f'lang="{language}"' in _read(scorm, "index.html").decode("utf-8")
    text = _words(_page(scorm))
    for line in report["instruction"].splitlines():
        if line.strip():
            assert " ".join(line.split()) in text
    assert sentence in text
    assert label in text


def test_language_option_overrides_the_lesson_language(lesson, tmp_path):
    out = tmp_path / "out"
    assert _scorm(lesson, out, "--language", "fr") == 0
    assert 'lang="fr"' in _read(_paths(lesson, out)[1], "index.html").decode("utf-8")


def test_page_links_to_the_lesson_file_and_the_extension_and_loads_nothing_external(lesson, tmp_path):
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    studium, scorm = _paths(lesson, out)
    page = _page(scorm)
    anchors = {attrs.get("href"): attrs for tag, attrs in page.tags if tag == "a"}
    assert "download" in anchors[studium.name]
    assert "vscode://holobiomicslab.studium-vscode/import" in anchors
    for tag, attrs in page.tags:
        for key in ("src", "href", "action", "data", "poster"):
            value = attrs.get(key)
            if value is not None and tag != "a":
                assert "://" not in value and not value.startswith("//"), (tag, key, value)
    assert not [t for t, _ in page.tags if t in ("link", "img", "iframe", "object", "embed", "form")]
    assert b"@import" not in _read(scorm, "index.html")


def test_embedded_script_never_reads_the_student_and_sends_no_score_time_or_data(lesson, tmp_path):
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    source = _read(_paths(lesson, out)[1], "studium-scorm.js").decode("utf-8")
    for forbidden in ("student_", "score", "session_time", "suspend_data", "http", "fetch(", "XMLHttpRequest"):
        assert forbidden not in source
    assert source == (TOOLS / "scorm12" / "studium-scorm.js").read_text(encoding="utf-8")


def test_every_file_the_manifest_names_is_in_the_zip_and_the_script_is_the_source_byte_for_byte(lesson, tmp_path):
    # Complements the checks above (member list, manifest file list, lesson zip bytes): a path the manifest
    # names but the zip lacks makes a platform reject the package, and the script is compared as bytes.
    out = tmp_path / "out"
    assert _scorm(lesson, out) == 0
    scorm = _paths(lesson, out)[1]
    root = ElementTree.fromstring(_read(scorm, "imsmanifest.xml"))
    resource = root.find(f"{IMSCP}resources").find(f"{IMSCP}resource")
    with zipfile.ZipFile(scorm) as z:
        members = set(z.namelist())
    assert resource.get("href") in members
    hrefs = [f.get("href") for f in resource.findall(f"{IMSCP}file")]
    assert hrefs and set(hrefs) <= members
    assert resource.get("href") in hrefs
    assert _read(scorm, "studium-scorm.js") == (TOOLS / "scorm12" / "studium-scorm.js").read_bytes()


def test_json_report_gains_the_package_path_only_with_the_option(lesson, tmp_path, capsys):
    out = tmp_path / "out"
    capsys.readouterr()
    assert _scorm(lesson, out, "--json") == 0
    report = json.loads(capsys.readouterr().out)
    assert report["scorm12"] == str(_paths(lesson, out)[1].resolve())
    assert report["path"] == str(_paths(lesson, out)[0].resolve())
    out2 = tmp_path / "out2"
    out2.mkdir()
    assert main(["pack", "--bundle", str(lesson), "--out", str(out2), "--json"]) == 0
    assert "scorm12" not in json.loads(capsys.readouterr().out)
