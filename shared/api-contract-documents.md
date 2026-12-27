# API contract: documents, services and guidance (Person 3)

Chat, voice and health are in `api-contract.md`.

## Errors (all documents endpoints)

```json
{"success": false, "error": {"code": "FILE_TOO_LARGE", "message": "Upload a file of 5 MB or less."}}
```

Messages are in English. The frontend can translate by `code`.

| Status | Codes |
|---|---|
| 400 | `EMPTY_FILE` |
| 404 | `DOCUMENT_NOT_FOUND`, `SERVICE_NOT_FOUND` |
| 413 | `FILE_TOO_LARGE`, `TOO_MANY_PAGES`, `IMAGE_TOO_LARGE` |
| 415 | `UNSUPPORTED_FILE_TYPE` |
| 422 | `INVALID_REQUEST`, `FILE_DAMAGED`, `PASSWORD_PROTECTED`, `NO_TEXT_FOUND`, `EXTRACTION_FAILED` |
| 503 | `OCR_UNAVAILABLE`, `STORAGE_FULL` |

## GET /api/v1/services?language=en

```json
{
  "success": true,
  "services": [
    {"id": "income_certificate", "name": "Income Certificate", "department": "Revenue Department",
     "state": "Tamil Nadu", "service_code": "REV-103", "verified": false,
     "intro": "Here is what you need...", "guidance": {"documents": ["..."], "steps": ["..."]},
     "document_labels": {"photo": "Photo of the applicant"}}
  ]
}
```

`language` can be `en`, `ta`, `te`, `kn`, `ml`, `hi` or `bn`. Anything else returns English. The website uses `intro`,
`guidance` and `document_labels` to redraw earlier answers when the user changes language.

## POST /api/v1/documents/upload

`multipart/form-data` with one field, `file`. PDF, JPG or PNG, up to 5 MB, PDFs up to 5 pages.

```json
{"success": true, "document_id": "9f0c...", "file_type": "pdf", "size_bytes": 48211, "expires_in_seconds": 900}
```

Files stay in server memory for up to 15 minutes. Reading an image also creates a temporary file, deleted right after.

## POST /api/v1/documents/analyze

Request. Only `document_ids` (1 to 5) is required.

```json
{"document_ids": ["9f0c..."], "service_id": "income_certificate", "language": "ta", "applicant_name": "Arun Kumar"}
```

Response

```json
{
  "success": true,
  "service_id": "income_certificate",
  "documents": [
    {"document_id": "9f0c...", "document_type": "aadhaar", "name": "Arun Kumar", "name_role": "holder",
     "text": "Aadhaar Arun Kumar DOB: 01/01/2004 XXXXXXXX9012"}
  ],
  "checklist": [
    {"id": "address_proof", "label": "ஏதேனும் ஒரு முகவரிச் சான்று", "required": true, "status": "found"}
  ],
  "name_checks": [
    {"first": "applicant", "second": "9f0c...", "first_name": "Arun Kumar", "second_name": "Arun Kumar",
     "status": "match", "reason": "same_name"}
  ]
}
```

- `document_type`: `aadhaar`, `voter_id`, `family_card`, `salary_certificate`, `income_certificate`, `self_declaration`, `unknown`
- `name_role`: `holder`, `family_head`, or null. A family head is not compared with the applicant.
- `checklist.status`: `found`, `missing`, `check_manually`
- `name_checks.status`: `match`, `minor_difference`, `possible_mismatch`, `cannot_compare`
- `name_checks.reason`: `same_name`, `initial_missing`, `initial_expanded`, `initials_differ`, `extra_name_part`,
  `spelling_differs`, `names_differ`, `different_scripts`, `name_unclear`
- `text` has Aadhaar, PAN, phone, email and other long numbers hidden. Names and addresses are still visible.

Show `possible_mismatch` as something to check, never as an error or a rejection.
