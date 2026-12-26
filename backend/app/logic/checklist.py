"""Compares the documents a user uploaded with what the service needs."""
from .dataset import get_service, pick_language


def build_checklist(service_id: str, found_types: list[str], language: str = "en") -> list[dict]:
    """Status is 'found', 'missing', or 'check_manually' (we cannot detect it)."""
    service = get_service(service_id)
    if service is None:
        return []
    lang = pick_language(language)
    items = []
    for doc in service["documents"]:
        if not doc["accepts"]:
            status = "check_manually"
        elif set(doc["accepts"]) & set(found_types):
            status = "found"
        else:
            status = "missing"
        items.append(
            {"id": doc["id"], "label": doc["label"][lang], "required": doc["required"], "status": status}
        )
    return items
