# backend/app/routes/chat.py  (Person 2)
from fastapi import APIRouter, Depends

from app.schemas import ChatRequest, ChatResponse, check_language
from app.services import assistant
from app.services.ratelimit import limit

router = APIRouter()


@router.post("/assistant/chat", response_model=ChatResponse, dependencies=[Depends(limit)])
async def chat(body: ChatRequest):
    return await assistant.answer(body.message, check_language(body.language), body.task)
