"""Endpoints for the Chrome extension. They run the same generation steps as the web app's
/api/generate (services/generation.py), so the output is grounded in the user's profile
in exactly the same way: nothing is invented.

The extension only sends the one job the user has open, after they click a button.
"""

import json
import re
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

import models
import schemas
from core.firebase_auth import get_current_user
from database import get_db
from services import generation
from services.gap_analysis import serialize as serialize_gap_analysis

router = APIRouter(prefix="/api/extension", tags=["Extension"])

# Matches the extension's own MAX_DESCRIPTION_CHARS (extension/src/shared/job.ts).
MAX_DESCRIPTION_CHARS = 30000
_LINKEDIN_JOB_URL = re.compile(r"https://www\.linkedin\.com/jobs/view/\d+/?")


class ExtensionJob(BaseModel):
    title: str = Field(max_length=300)
    company: str = Field(max_length=300)
    description: str = Field(max_length=MAX_DESCRIPTION_CHARS)
    url: Optional[str] = Field(default=None, max_length=300)

    @field_validator("title", "company", "description")
    @classmethod
    def _not_blank(cls, value: str, info) -> str:
        value = value.strip()
        if not value:
            label = {"title": "Job title", "company": "Company", "description": "Job description"}[info.field_name]
            raise ValueError(f"{label} cannot be empty.")
        return value

    @field_validator("url")
    @classmethod
    def _linkedin_job_url(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return None
        if not _LINKEDIN_JOB_URL.fullmatch(value):
            raise ValueError("url must be a LinkedIn job link like https://www.linkedin.com/jobs/view/<id>/")
        return value


class ExtensionAnalyzeResponse(BaseModel):
    gap_analysis_enabled: bool
    gap_analysis: Optional[schemas.GapAnalysis] = None


class ExtensionGenerateRequest(ExtensionJob):
    provider: Optional[str] = None
    # The result of an earlier /analyze for this job, so it isn't paid for twice.
    gap_analysis: Optional[schemas.GapAnalysis] = None


@router.post("/analyze", response_model=ExtensionAnalyzeResponse)
def analyze_job(
    job: ExtensionJob,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """How well the user's profile matches the job's stated requirements."""
    if not generation.gap_analysis_enabled(current_user):
        return ExtensionAnalyzeResponse(gap_analysis_enabled=False)

    profile_data = generation.load_profile_data(db, current_user.id)
    resolved = generation.resolve_provider(db, current_user.id)
    gap_analysis = generation.analyze_gaps(current_user, resolved.provider, job.description, profile_data)
    return ExtensionAnalyzeResponse(gap_analysis_enabled=True, gap_analysis=gap_analysis)


@router.post("/generate", response_model=schemas.GenerateResponse)
def generate_for_job(
    request: ExtensionGenerateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Tailored CV + cover letter (+ gap analysis) for the job, saved to the tracker."""
    profile_data = generation.load_profile_data(db, current_user.id)
    resolved = generation.resolve_provider(db, current_user.id, request.provider)
    ai_provider = resolved.provider

    cv_json = generation.generate_cv(ai_provider, profile_data, request.description, request.company, request.title)
    cover_letter_text = generation.generate_cover_letter(
        ai_provider, profile_data, request.description, request.company, request.title
    )

    if not generation.gap_analysis_enabled(current_user):
        gap_analysis = None
    elif request.gap_analysis is not None:
        gap_analysis = request.gap_analysis
    else:
        gap_analysis = generation.analyze_gaps(current_user, ai_provider, request.description, profile_data)

    application = models.Application(
        user_id=current_user.id,
        company=request.company,
        position=request.title,
        job_description=request.description,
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
