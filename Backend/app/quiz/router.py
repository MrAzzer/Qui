from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlmodel import Session, col, select

from app.auth.deps import get_current_user
from app.db import get_session
from app.materials.router import get_owned_material
from app.models import GameSession, Quiz, QuizQuestion, User
from app.quiz.ai_schemas import MAX_TEXT_LENGTH, GenerateQuizRequest, QuizResponse
from app.quiz.generator import QuizGenerationError, generate_questions
from app.quiz.store import load_questions, make_title, save_quiz

router = APIRouter(prefix="/api/quizzes", tags=["quizzes"])


def get_generator():
    """Zależność podmieniana w testach (app.dependency_overrides)."""
    return generate_questions


@router.post(
    "/generate",
    response_model=QuizResponse,
    status_code=201,
    responses={
        401: {"description": "Trzeba być zalogowanym (chroni limit klucza AI)"},
        502: {"description": "Dostawca AI nie zwrócił poprawnego quizu"},
    },
)
def generate(
    body: GenerateQuizRequest,
    generator=Depends(get_generator),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> QuizResponse:
    if body.material_id is not None:
        material = get_owned_material(session, body.material_id, user)
        text, filename = material.text, material.filename
        if len(text) > MAX_TEXT_LENGTH:
            raise HTTPException(422, f"Materiał ma {len(text)} znaków, maks. {MAX_TEXT_LENGTH} na jeden quiz")
    else:
        text, filename = body.text, None

    # Funkcja synchroniczna: FastAPI uruchamia ją w puli wątków,
    # więc wolne zapytanie do AI nie blokuje WebSocketów gry.
    try:
        questions = generator(text, body.count, body.difficulty, body.time_limit)
    except QuizGenerationError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    quiz = save_quiz(
        session,
        user.id,
        questions,
        title=(body.title or "").strip() or make_title(filename or text),
        difficulty=body.difficulty.value,
        source_text=text,
        material_id=body.material_id,
    )
    return QuizResponse(id=quiz.id, title=quiz.title, questions=load_questions(session, quiz.id))


@router.get("/{quiz_id}", response_model=QuizResponse)
def get_quiz(quiz_id: str, session: Session = Depends(get_session)) -> QuizResponse:
    quiz = session.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(404, "Quiz not found")
    return QuizResponse(id=quiz.id, title=quiz.title, questions=load_questions(session, quiz.id))

#edytor pytan przez autora quizzu
class QuestionPatch(BaseModel):
    """zmiana pytania; podajesz tylko pola które zmieniasz"""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    text: Optional[str] = Field(default=None, min_length=1, max_length=500)
    choices: Optional[List[str]] = Field(default=None, min_length=4, max_length=4)
    correct: Optional[int] = Field(default=None, ge=0, le=3)
    explanation: Optional[str] = Field(default=None, max_length=1000)
    hint: Optional[str] = Field(default=None, max_length=500)

    @field_validator("choices")
    @classmethod
    def choices_ok(cls, choices: Optional[List[str]]) -> Optional[List[str]]:
        if choices is None:
            return None
        cleaned = [c.strip() for c in choices]
        if any(not c for c in cleaned):
            raise ValueError("odpowiedź nie może być pusta")
        if len({c.casefold() for c in cleaned}) != 4:
            raise ValueError("odpowiedzi muszą być różne")
        return cleaned

def get_editable_quiz(session: Session, quiz_id: str, user: User) -> Quiz:
    quiz = session.get(Quiz, quiz_id)
    if quiz is None or quiz.owner_id != user.id:
        raise HTTPException(404, "Quiz not found")
    # historia gier i powtórki łączą odpowiedzi z pytaniami po numerze wiec nie zmieniamy rozgrywanego juz quizzu
    played = session.exec(select(GameSession.id).where(GameSession.quiz_id == quiz.id)).first()
    if played is not None:
        raise HTTPException(409, "Ten quiz był już rozegrany i nie można go zmieniać")
    return quiz


def get_question_row(session: Session, quiz_id: str, question_id: str) -> QuizQuestion:
    try:
        position = int(question_id.removeprefix("q"))
    except ValueError:
        raise HTTPException(404, "Question not found") from None
    row = session.exec(
        select(QuizQuestion).where(QuizQuestion.quiz_id == quiz_id, QuizQuestion.position == position)
    ).first()
    if row is None:
        raise HTTPException(404, "Question not found")
    return row

@router.patch("/{quiz_id}/questions/{question_id}", response_model=QuizResponse)
def update_question(
    quiz_id: str,
    question_id: str,
    body: QuestionPatch,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> QuizResponse:
    quiz = get_editable_quiz(session, quiz_id, user)
    row = get_question_row(session, quiz.id, question_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is None:
            raise HTTPException(422, f"Pole {field} nie może być puste")
        setattr(row, field, value)
    if not 0 <= row.correct < len(row.choices):
        raise HTTPException(422, "correct musi wskazywać jedną z odpowiedzi")
    session.add(row)
    session.commit()
    return QuizResponse(id=quiz.id, title=quiz.title, questions=load_questions(session, quiz.id))

@router.delete("/{quiz_id}/questions/{question_id}", response_model=QuizResponse)
def delete_question(
    quiz_id: str,
    question_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> QuizResponse:
    quiz = get_editable_quiz(session, quiz_id, user)
    row = get_question_row(session, quiz.id, question_id)
    rows = session.exec(
        select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id).order_by(col(QuizQuestion.position))
    ).all()
    if len(rows) == 1:
        raise HTTPException(409, "Quiz musi mieć co najmniej jedno pytanie")
    deleted = row.position
    session.delete(row)
    session.flush()
    for later in rows:
        if later.position > deleted:  # po kolei od najmniejszego, żeby nie złamać UNIQUE(quiz_id, position)
            later.position -= 1
            session.add(later)
            session.flush()
    session.commit()
    return QuizResponse(id=quiz.id, title=quiz.title, questions=load_questions(session, quiz.id))
