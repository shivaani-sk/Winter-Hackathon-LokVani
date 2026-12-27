"""Reads uploaded documents: file checks, text extraction, masking, fields.

No text or file content is ever logged here.
"""
import io
import os
import re
import threading

import pypdfium2 as pdfium
import pytesseract
from PIL import Image, ImageOps

MAX_BYTES = 5 * 1024 * 1024
MAX_PAGES = 5
MAX_PIXELS = 25_000_000  # after shrinking JPEGs, which keeps memory low
MAX_SIDE = 2500
OCR_TIMEOUT = 120  # free servers are slow
WANTED_OCR_LANGUAGES = ("eng", "tam")

# On Windows, Tesseract is often not on PATH. Set TESSERACT_CMD to tesseract.exe.
if os.getenv("TESSERACT_CMD"):
    pytesseract.pytesseract.tesseract_cmd = os.environ["TESSERACT_CMD"]

_pdf_lock = threading.Lock()  # pdfium is not thread-safe
_read_lock = threading.Lock()  # one document at a time, to limit memory


class DocumentError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


# --- File checks -----------------------------------------------------------

def detect_file_type(data: bytes) -> str:
    """Uses the file's first bytes, because names and content types can lie."""
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    raise DocumentError(415, "UNSUPPORTED_FILE_TYPE", "Only PDF, JPG and PNG files are supported.")


# --- Text extraction -------------------------------------------------------

def _ocr(image: Image.Image) -> str:
    try:
        installed = set(pytesseract.get_languages())
        languages = "+".join(l for l in WANTED_OCR_LANGUAGES if l in installed) or "eng"
        return pytesseract.image_to_string(image, lang=languages, timeout=OCR_TIMEOUT)
    except pytesseract.TesseractNotFoundError:
        raise DocumentError(503, "OCR_UNAVAILABLE", "Text reading for images is not set up on this server.")
    except (pytesseract.TesseractError, RuntimeError):
        raise DocumentError(422, "EXTRACTION_FAILED", "The text in this file could not be read.")


def _read_image(data: bytes) -> str:
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG")) as image:
            image.draft("RGB", (MAX_SIDE, MAX_SIDE))  # decodes big JPEG photos at a smaller size
            if image.width * image.height > MAX_PIXELS:
                raise DocumentError(413, "IMAGE_TOO_LARGE", "This image has too many pixels.")
            image.thumbnail((MAX_SIDE, MAX_SIDE))
            image = ImageOps.exif_transpose(image).convert("RGB")
    except DocumentError:
        raise
    except Exception:
        raise DocumentError(422, "FILE_DAMAGED", "This image could not be opened.")
    return _ocr(image)


def _read_pdf(data: bytes) -> str:
    texts, scans = {}, {}
    with _pdf_lock:
        try:
            pdf = pdfium.PdfDocument(data)
        except pdfium.PdfiumError as error:
            if "password" in str(error).lower():
                raise DocumentError(422, "PASSWORD_PROTECTED", "Remove the PDF password and upload it again.")
            raise DocumentError(422, "FILE_DAMAGED", "This PDF could not be opened.")
        try:
            if len(pdf) > MAX_PAGES:
                raise DocumentError(413, "TOO_MANY_PAGES", f"Upload a PDF with at most {MAX_PAGES} pages.")
            for number in range(len(pdf)):
                page = pdf[number]
                text = page.get_textpage().get_text_range()
                if len(text.strip()) >= 20:
                    texts[number] = text
                else:  # scanned page
                    scale = min(300 / 72, MAX_SIDE / max(page.get_size()))
                    scans[number] = page.render(scale=scale).to_pil().convert("RGB")
        except pdfium.PdfiumError:
            raise DocumentError(422, "FILE_DAMAGED", "This PDF could not be read.")
        finally:
            pdf.close()
    for number, image in scans.items():
        texts[number] = _ocr(image)
    return "\n".join(texts[n] for n in sorted(texts))


def extract_text(data: bytes) -> str:
    text = _read_pdf(data) if detect_file_type(data) == "pdf" else _read_image(data)
    text = re.sub("[\u200b-\u200d\ufeff]", "", text)  # invisible characters OCR adds to Tamil
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if len(re.sub(r"\W", "", text)) < 5:
        raise DocumentError(422, "NO_TEXT_FOUND", "No readable text was found. Try a clearer photo.")
    return text


# --- Sensitive data --------------------------------------------------------

def mask_sensitive(text: str) -> str:
    """Hides Aadhaar, PAN, phone, email and other long numbers. Keeps the last 4 digits."""
    text = re.sub(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", "[email hidden]", text)
    text = re.sub(r"\b[A-Z]{5}\d{4}[A-Z]\b", "[PAN hidden]", text)

    def hide(match: re.Match) -> str:
        digits = re.sub(r"\D", "", match.group())
        return "X" * (len(digits) - 4) + digits[-4:]

    text = re.sub(r"(?<!\d)\d{4}(?:[ -]?\d{4}){2,3}(?!\d)", hide, text)  # Aadhaar, VID
    text = re.sub(r"(?<!\d)\d{5}[ -]\d{5}(?!\d)", hide, text)            # 98765 43210
    return re.sub(r"(?<!\d)\d{9,}(?!\d)", hide, text)


# --- Fields ----------------------------------------------------------------

DOCUMENT_KEYWORDS = {
    "self_declaration": ["self declaration", "self-declaration", "சுய உறுதிமொழி", "சுயவாக்குமூலம்"],
    "salary_certificate": ["salary certificate", "salary slip", "pay slip", "payslip", "சம்பளச் சான்று"],
    "income_certificate": ["income certificate", "வருமானச் சான்று", "வருமான சான்று"],
    "voter_id": ["election commission of india", "elector photo identity"],
    "family_card": ["family card", "ration card", "smart card", "குடும்ப அட்டை"],
    "aadhaar": ["unique identification authority", "aadhaar", "ஆதார்"],
}


def detect_document_type(text: str) -> str:
    """The keyword nearest the top wins, since titles come first."""
    lowered = re.sub(r"\s+", " ", text.casefold())
    best, best_position = "unknown", len(lowered) + 1
    for kind, keywords in DOCUMENT_KEYWORDS.items():
        for keyword in keywords:
            position = lowered.find(keyword)
            if 0 <= position < best_position:
                best, best_position = kind, position
    return best


_RELATIVE = re.compile(r"father|mother|husband|wife|spouse|guardian|தந்தை|தாய்|கணவர்|மனைவி", re.I)
_FAMILY_HEAD = re.compile(
    r"^\W*(?:name of (?:the )?(?:family head|head of (?:the )?family)|(?:family head|head of (?:the )?family)(?: name)?"
    r"|குடும்ப(?:த்)? தலைவ\S*(?: பெயர்)?)\s*[:\-–]\s*(.+)$", re.I)
_HOLDER = re.compile(
    r"^\W*(?:பெயர்\s*/\s*)?(?:applicant(?:'s|’s)? name|name of (?:the )?(?:applicant|employee)|employee name|full name"
    r"|name|விண்ணப்பதாரர்(?:\S*)? பெயர்|பெயர்)(?:\s*/\s*(?:name|பெயர்))?\s*[:\-–]\s*(.+)$", re.I)
_CERTIFY = re.compile(
    r"certify that\s+(?:(?:thiru|tmt|selvi|selvan|mr|mrs|ms|smt|shri|sri)\b\.?\s*)?([A-Za-z][A-Za-z. ]{1,60}?)\s*,?\s+"
    r"(?:s/o|d/o|w/o|son of|daughter of|wife of|is|has|residing|working)\b", re.I)
_BIRTH = re.compile(r"\b(?:dob|date of birth|year of birth)\b|பிறந்த", re.I)


def _clean_name(value: str) -> str | None:
    value = re.split(r"\s{2,}|\t|\b(?:dob|age|s/o|d/o|w/o|date of birth|gender|sex)\b", value, flags=re.I)[0]
    value = value.strip(" .:;,-–|_")
    return value if 2 <= len(value) <= 80 and not re.search(r"\d", value) else None


def find_name(text: str, document_type: str) -> tuple[str | None, str | None]:
    """Returns (name, role). Role is 'holder' or 'family_head'."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    for line in lines:
        head = _FAMILY_HEAD.match(line)
        if head and (name := _clean_name(head.group(1))):
            return name, "family_head"
    for line in lines:
        label = re.split(r"[:\-–]", line)[0]
        holder = None if _RELATIVE.search(label) else _HOLDER.match(line)
        if holder and (name := _clean_name(holder.group(1))):
            # A family card is issued to the head of the family.
            return name, "family_head" if document_type == "family_card" else "holder"
    certified = _CERTIFY.search(re.sub(r"\s+", " ", text))
    if certified and (name := _clean_name(certified.group(1))):
        return name, "holder"
    if document_type == "aadhaar":  # the name is printed just above the birth date
        for previous, line in zip(lines, lines[1:]):
            if _BIRTH.search(line) and not _RELATIVE.search(previous) and (name := _clean_name(previous)):
                return name, "holder"
    return None, None


def analyze_document(data: bytes) -> dict:
    with _read_lock:
        text = extract_text(data)
    kind = detect_document_type(text)
    name, role = find_name(text, kind)
    return {"document_type": kind, "name": name, "name_role": role, "text": mask_sensitive(text)}
