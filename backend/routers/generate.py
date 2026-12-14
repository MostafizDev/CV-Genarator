import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
import models
import schemas
from services import generation
from services.gap_analysis import serialize as serialize_gap_analysis
from core.firebase_auth import get_current_user

router = APIRouter(prefix="/api/generate", tags=["Generate"])

# The generation steps live in services/generation.py, shared with the Chrome extension's
# endpoints (routers/extension.py).


@router.post("", response_model=schemas.GenerateResponse)
def generate_cv_and_cover_letter(
    request: schemas.GenerateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if not request.job_description.strip():
        raise HTTPException(status_code=400, detail="Job description cannot be empty.")
    if not request.company.strip():
        raise HTTPException(status_code=400, detail="Company name cannot be empty.")
    if not request.position.strip():
        raise HTTPException(status_code=400, detail="Position title cannot be empty.")

    profile_data = generation.load_profile_data(db, current_user.id)
    resolved = generation.resolve_provider(db, current_user.id, request.provider)
    ai_provider = resolved.provider

    cv_json = generation.generate_cv(
        ai_provider, profile_data, request.job_description, request.company, request.position
    )
    cover_letter_text = generation.generate_cover_letter(
        ai_provider, profile_data, request.job_description, request.company, request.position
    )
    gap_analysis = generation.analyze_gaps(current_user, ai_provider, request.job_description, profile_data)

    # Record this generation in the application tracker
    application = models.Application(
        user_id=current_user.id,
        company=request.company,
        position=request.position,
        job_description=request.job_description,
        provider_used=resolved.provider_name,
        model_used=resolved.model,
        generated_cv=json.dumps(cv_json),
        generated_cover_letter=cover_letter_text,
        gap_analysis=serialize_gap_analysis(gap_analysis) if gap_analysis is not None else None,
        status="Generated",
    )
    db.add(application)
    db.commit()
    db.refresh(application)

    return schemas.GenerateResponse(
        cv=cv_json,
        cover_letter=cover_letter_text,
        application_id=application.id,
        gap_analysis=gap_analysis,
    )
