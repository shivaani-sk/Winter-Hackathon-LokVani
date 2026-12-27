import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas

from app.logic import compare_names, dataset, get_guidance
from app.services import document_ai, document_store
from app.services.document_ai import detect_document_type, find_name, mask_sensitive
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def empty_store():
    document_store._items.clear()


def make_pdf(*lines, pages=1, password=None):
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, encrypt=password)
    for _ in range(pages):
        for i, line in enumerate(lines):
            pdf.drawString(60, 780 - 24 * i, line)
        pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def make_png(*lines):
    image = Image.new("RGB", (1200, 100 + 70 * len(lines)), "white")
    for i, line in enumerate(lines):
        ImageDraw.Draw(image).text((50, 40 + 70 * i), line, "black", font=ImageFont.load_default(40))
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def upload(data, name="file.pdf"):
    return client.post("/api/v1/documents/upload", files={"file": (name, data)})


def analyze(*files, **extra):
    ids = [upload(f).json()["document_id"] for f in files]
    return client.post("/api/v1/documents/analyze", json={"document_ids": ids, **extra})


AADHAAR = ("Government of India", "Aadhaar", "Hirthick Kumar", "DOB: 01/01/2004", "1234 5678 9012")
SALARY = ("SALARY CERTIFICATE", "Employee Name: Hirthik Kumar", "Father's Name: Palani", "Phone: 9876543210")


# --- guidance ---

def test_guidance_matches_contract():
    result = get_guidance("income_certificate", "ta-IN")
    assert result["language"] == "ta"
    assert len(result["guidance"]["documents"]) == 5
    assert result["guidance"]["steps"] and result["sources"]


def test_unknown_intent_and_language():
    assert get_guidance("passport")["guidance"] is None
    assert get_guidance("income_certificate", "fr")["language"] == "en"


@pytest.mark.parametrize("language", ["en", "ta", "te", "kn", "ml", "hi", "bn"])
def test_every_language_is_complete(language):
    result = get_guidance("income_certificate", language)
    assert result["language"] == language
    service = client.get(f"/api/v1/services?language={language}").json()["services"][0]
    assert service["guidance"] == result["guidance"] and service["intro"] == result["intro"]
    assert len(service["document_labels"]) == 5
    if language != "en":
        english = get_guidance("income_certificate", "en")["guidance"]
        for key in ("documents", "steps"):
            assert not set(result["guidance"][key]) & set(english[key])


def test_verified_needs_a_signed_review():
    service = {"sources": [1], "review": {"checked_by": None, "checked_on": None}}
    assert not dataset.is_verified(service)
    service["review"] = {"checked_by": "Someone", "checked_on": "2026-01-01"}
    assert dataset.is_verified(service)


def test_services_endpoint():
    body = client.get("/api/v1/services").json()
    assert body["success"] and body["services"][0]["id"] == "income_certificate"


# --- names ---

@pytest.mark.parametrize("a, b, status, reason", [
    ("P L Kumar", "KUMAR P.L.", "match", "same_name"),
    ("PL Kumar", "P.L.Kumar", "match", "same_name"),
    ("Thiru. Arun Kumar", "ArunKumar", "match", "same_name"),
    ("ப. குமார்", "குமார் ப", "match", "same_name"),
    ("Kumar", "P Kumar", "minor_difference", "initial_missing"),
    ("P Kumar", "Palani Kumar", "minor_difference", "initial_expanded"),
    ("P Kumar", "S Kumar", "possible_mismatch", "initials_differ"),
    ("S Kumar", "Palani Kumar", "possible_mismatch", "extra_name_part"),
    ("Arun Kumar", "Kumar", "possible_mismatch", "extra_name_part"),
    ("Hirthick", "Hirthik", "possible_mismatch", "spelling_differs"),
    ("Arun", "Divya", "possible_mismatch", "names_differ"),
    ("Kumar", "குமார்", "cannot_compare", "different_scripts"),
    ("P", "Kumar", "cannot_compare", "name_unclear"),
])
def test_compare_names(a, b, status, reason):
    assert compare_names(a, b) == compare_names(b, a) == {"status": status, "reason": reason}


# --- reading fields ---

def test_masking():
    masked = mask_sensitive("1234 5678 9012 ABCDE1234F a.b@mail.com +91 98765 43210 income 72000 on 26/12/2026")
    for secret in ("5678", "ABCDE1234F", "mail.com", "98765"):
        assert secret not in masked
    assert "9012" in masked and "72000" in masked and "26/12/2026" in masked


@pytest.mark.parametrize("text, kind, expected", [
    ("\n".join(AADHAAR), "aadhaar", ("Hirthick Kumar", "holder")),
    ("Father's Name: Palani\nName: Kumar P", "unknown", ("Kumar P", "holder")),
    ("பெயர் / Name: குமார்", "unknown", ("குமார்", "holder")),
    ("Name of Family Head: Palani", "family_card", ("Palani", "family_head")),
    ("This is to certify that Selvan. P Kumar, son of\nPalani", "income_certificate", ("P Kumar", "holder")),
    ("Father's Name: Palani", "unknown", (None, None)),
])
def test_find_name(text, kind, expected):
    assert find_name(text, kind) == expected


def test_title_decides_document_type():
    assert detect_document_type("Salary Certificate\nAadhaar: 1234") == "salary_certificate"
    assert detect_document_type("Hello") == "unknown"


# --- endpoints ---

def test_full_flow_flags_spelling_and_hides_numbers():
    response = analyze(make_pdf(*AADHAAR), make_pdf(*SALARY), applicant_name="Hirthick Kumar")
    body = response.json()
    assert [d["document_type"] for d in body["documents"]] == ["aadhaar", "salary_certificate"]
    assert [c["status"] for c in body["name_checks"]] == ["match", "possible_mismatch", "possible_mismatch"]
    status = {item["id"]: item["status"] for item in body["checklist"]}
    assert status == {"photo": "check_manually", "address_proof": "found", "family_card": "missing",
                      "self_declaration": "missing", "salary_certificate": "found"}
    assert "5678" not in response.text and "98765" not in response.text


def test_family_head_is_not_compared():
    body = analyze(make_pdf("Family Card", "Name of Family Head: Palani"), applicant_name="Kumar").json()
    assert body["name_checks"] == []


def test_ocr_on_image():
    body = analyze(make_png("SALARY CERTIFICATE", "Employee Name: Arun Kumar")).json()
    assert body["documents"][0]["name"] == "Arun Kumar"


def test_invisible_characters_from_tamil_ocr(monkeypatch):
    monkeypatch.setattr(document_ai, "_ocr", lambda image: "குடும்ப அட்டை\nபெயர்\u200c: குமார்\u200c")
    document = analyze(make_png("x")).json()["documents"][0]
    assert (document["name"], document["name_role"]) == ("குமார்", "family_head")
    assert compare_names("குமார்\u200c", "குமார்")["status"] == "match"


def test_ocr_on_scanned_pdf():
    buffer = io.BytesIO()
    Image.open(io.BytesIO(make_png("SALARY CERTIFICATE", "Employee Name: Arun Kumar"))).save(buffer, "PDF")
    assert analyze(buffer.getvalue()).json()["documents"][0]["name"] == "Arun Kumar"


@pytest.mark.parametrize("data, status, code", [
    (b"", 400, "EMPTY_FILE"),
    (b"hello", 415, "UNSUPPORTED_FILE_TYPE"),
    (b"%PDF-" + b"0" * document_ai.MAX_BYTES, 413, "FILE_TOO_LARGE"),
])
def test_bad_uploads(data, status, code):
    response = upload(data)
    assert (response.status_code, response.json()["error"]["code"]) == (status, code)


@pytest.mark.parametrize("data, status, code", [
    (b"%PDF-broken", 422, "FILE_DAMAGED"),
    (b"\x89PNG\r\n\x1a\nbroken", 422, "FILE_DAMAGED"),
    (make_pdf("secret text here", password="x"), 422, "PASSWORD_PROTECTED"),
    (make_pdf("some page text here", pages=6), 413, "TOO_MANY_PAGES"),
    (make_png(""), 422, "NO_TEXT_FOUND"),
])
def test_unreadable_files(data, status, code):
    response = analyze(data)
    assert (response.status_code, response.json()["error"]["code"]) == (status, code)


def test_large_photo_is_shrunk_and_large_png_is_refused(monkeypatch):
    sizes = []
    monkeypatch.setattr(document_ai, "_ocr", lambda image: sizes.append(image.size) or "Hello there")
    for kind in ("JPEG", "PNG"):
        buffer = io.BytesIO()
        Image.new("RGB", (8160, 6120), "white").save(buffer, kind)
        status = analyze(buffer.getvalue()).status_code
        assert status == (200 if kind == "JPEG" else 413)
    assert max(sizes[0]) == document_ai.MAX_SIDE


def test_missing_ocr_program(monkeypatch):
    def missing(*_):
        raise document_ai.pytesseract.TesseractNotFoundError()
    monkeypatch.setattr(document_ai.pytesseract, "get_languages", missing)
    response = analyze(make_png("Hello there"))
    assert (response.status_code, response.json()["error"]["code"]) == (503, "OCR_UNAVAILABLE")


def test_bad_requests():
    url = "/api/v1/documents/analyze"
    assert client.post(url, json={}).json()["error"]["code"] == "INVALID_REQUEST"
    assert client.post(url, json={"document_ids": ["nope"]}).json()["error"]["code"] == "DOCUMENT_NOT_FOUND"
    assert client.post(url, json={"document_ids": ["x"], "service_id": "y"}).json()["error"]["code"] == "SERVICE_NOT_FOUND"


def test_uploads_expire(monkeypatch):
    monkeypatch.setattr(document_store, "TTL_SECONDS", 0)
    document_id = document_store.save(b"data")
    assert document_store.load(document_id) is None
