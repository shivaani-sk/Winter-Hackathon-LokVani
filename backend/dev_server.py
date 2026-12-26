"""Runs only Person 3's endpoints, for testing before app/main.py is ready.

    uvicorn dev_server:app --reload --port 8000
"""
from fastapi import FastAPI

from app.routes import documents, services

app = FastAPI(title="LokVani backend-logic (dev)")
app.include_router(services.router)
app.include_router(documents.router)
