"""GET /api/v1/services"""
from fastapi import APIRouter

from app.logic import list_services

router = APIRouter(prefix="/api/v1", tags=["services"])


@router.get("/services")
def get_services(language: str = "en") -> dict:
    return {"success": True, "services": list_services(language)}
