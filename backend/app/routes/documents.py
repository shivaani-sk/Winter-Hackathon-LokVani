"""POST /api/v1/documents/upload and POST /api/v1/documents/analyze"""
from itertools import combinations

from fastapi import APIRouter, File, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field

from app.logic import build_checklist, compare_names, get_service
from app.services import document_store
from app.services.document_ai import MAX_BYTES, DocumentError, analyze_document, detect_file_type


class ErrorRoute(APIRoute):
    """Gives every error on these endpoints the same JSON shape."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def wrapped(request: Request):
            try:
                return await handler(request)
            except DocumentError as error:
                status, code, message = error.status, error.code, error.message
            except RequestValidationError:
                status, code, message = 422, "INVALID_REQUEST", "The request is missing a field or has a wrong value."
            return JSONResponse({"success": False, "error": {"code": code, "message": message}}, status)

        return wrapped


router = APIRouter(prefix="/api/v1/documents", tags=["documents"], route_class=ErrorRoute)


class AnalyzeRequest(BaseModel):
    document_ids: list[str] = Field(min_length=1, max_length=5)
    service_id: str = "income_certificate"
    language: str = "en"
    applicant_name: str | None = Field(default=None, max_length=100)


@router.post("/upload")
def upload(file: UploadFile = File(...)) -> dict:
    data = file.file.read(MAX_BYTES + 1)
    if not data:
        raise DocumentError(400, "EMPTY_FILE", "This file is empty.")
    if len(data) > MAX_BYTES:
        raise DocumentError(413, "FILE_TOO_LARGE", "Upload a file of 5 MB or less.")
    file_type = detect_file_type(data)
    document_id = document_store.save(data)
    if document_id is None:
        raise DocumentError(503, "STORAGE_FULL", "The server is busy. Try again in a few minutes.")
    return {
        "success": True,
        "document_id": document_id,
        "file_type": file_type,
        "size_bytes": len(data),
        "expires_in_seconds": document_store.TTL_SECONDS,
    }


@router.post("/analyze")
def analyze(body: AnalyzeRequest) -> dict:
    if get_service(body.service_id) is None:
        raise DocumentError(404, "SERVICE_NOT_FOUND", "This service is not supported yet.")

    ids = list(dict.fromkeys(body.document_ids))
    files = {i: document_store.load(i) for i in ids}
    if None in files.values():
        raise DocumentError(404, "DOCUMENT_NOT_FOUND", "A document was not found or has expired. Upload it again.")

    documents = [{"document_id": i, **analyze_document(data)} for i, data in files.items()]

    # A family card shows the head of the family, who may not be the applicant,
    # so only the document holder's name is compared.
    names = [(d["document_id"], d["name"]) for d in documents if d["name_role"] == "holder"]
    if body.applicant_name and body.applicant_name.strip():
        names.insert(0, ("applicant", body.applicant_name.strip()))
    name_checks = [
        {"first": a, "second": b, "first_name": name_a, "second_name": name_b, **compare_names(name_a, name_b)}
        for (a, name_a), (b, name_b) in combinations(names, 2)
    ]

    return {
        "success": True,
        "service_id": body.service_id,
        "documents": documents,
        "checklist": build_checklist(body.service_id, [d["document_type"] for d in documents], body.language),
        "name_checks": name_checks,
    }
