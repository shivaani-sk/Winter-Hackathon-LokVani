# backend/app/services/http.py  (Person 2)
import httpx

transport: httpx.AsyncBaseTransport | None = None  # tests replace this


def client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=httpx.Timeout(45.0, connect=10.0), transport=transport)
