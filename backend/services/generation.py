"""Tailored CV, cover letter and gap analysis generation, shared by the web app's
/api/generate and the Chrome extension's /api/extension/* endpoints, so both produce
exactly the same evidence-grounded output.

Grounding rules (unchanged from the original /api/generate):
- Contact details are never AI-written: always the verbatim, current profile data.
- Projects are never AI-rewritten: they are only re-ordered by keyword relevance.
- Gap analysis only reports requirements the job states explicitly and checks them
  against what the profile actually shows (see services/gap_analysis.py).
"""

import json
import re
from typing import Any, Dict, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

import models
import schemas
import services.ai.router as ai_router
from routers.profile import _serialize_profile
from services.ai.base import AiProvider
from services.gap_analysis import run_gap_analysis
from services.preferences import parse_preferences
from services.project_matching import rank_and_highlight_projects
from services.prompts.cover_letter import build_cover_letter_prompt
from services.prompts.cv import build_cv_prompt

CONTACT_FIELDS = ("full_name", "email", "phone", "location", "linkedin", "portfolio_url")


def clean_json_output(text: str) -> str:
    """Strips markdown code fences like ```json ... ``` if present."""
    text = text.strip()
    match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return text


def load_profile_data(db: Session, user_id: str) -> Dict[str, Any]:
    profile = db.query(models.Profile).filter(models.Profile.user_id == user_id).first()
    if not profile or (not profile.full_name and not profile.experiences and not profile.skills):
        raise HTTPException(
            status_code=400,
            detail="Your profile is empty. Please fill in and save your Profile first before generating a CV.",
        )
    return _serialize_profile(profile)


def resolve_provider(db: Session, user_id: str, provider_override: Optional[str] = None) -> ai_router.ResolvedProvider:
    # Looked up through the module so tests can substitute a mock provider.
    return ai_router.get_provider(db, user_id=user_id, provider_override=provider_override)


def generate_cv(
    ai_provider: AiProvider, profile_data: Dict[str, Any], job_description: str, company: str, position: str
) -> Dict[str, Any]:
    system_prompt, user_prompt = build_cv_prompt(
        profile=profile_data, job_description=job_description, company=company, position=position
    )
    try:
        raw = ai_provider.generate(prompt=user_prompt, system_prompt=system_prompt)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI Provider error during CV generation: {str(e)}")

    try:
        cv_json = json.loads(clean_json_output(raw))
    except Exception:
        # Fallback if the response wasn't strictly formatted.
        cv_json = {
            "summary": "Generated Tailored Summary",
            "skills": profile_data.get("skills", []),
            "experience": profile_data.get("experiences", []),
            "projects": profile_data.get("projects", []),
            "certifications": profile_data.get("certifications", []),
            "education": profile_data.get("education", []),
            "raw_output": raw,
        }

    # Contact info is never AI-tailored -- always the verbatim, current profile data.
    cv_json.update({field: profile_data.get(field, "") for field in CONTACT_FIELDS})

    # Projects are never AI-rewritten either -- models have repeatedly fabricated specifics
    # (invented client names, user counts, industries) when asked to "highlight" project
    # content. Relevance ordering is done with plain keyword matching, which can't invent facts.
    cv_json["projects"] = rank_and_highlight_projects(profile_data.get("projects", []), job_description)
    return cv_json


def generate_cover_letter(
    ai_provider: AiProvider, profile_data: Dict[str, Any], job_description: str, company: str, position: str
) -> str:
    system_prompt, user_prompt = build_cover_letter_prompt(
        profile=profile_data, job_description=job_description, company=company, position=position
    )
    try:
        raw = ai_provider.generate(prompt=user_prompt, system_prompt=system_prompt)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI Provider error during Cover Letter generation: {str(e)}")
    return raw.strip()


def gap_analysis_enabled(user: models.User) -> bool:
    return parse_preferences(user.preferences).gap_analysis_enabled


def analyze_gaps(
    user: models.User, ai_provider: AiProvider, job_description: str, profile_data: Dict[str, Any]
) -> Optional[schemas.GapAnalysis]:
    """Gap analysis, or None when the user turned it off in Settings -> Preferences (then no
    AI calls are spent on it). Never fails the caller: a bad or slow provider response here
    becomes a note, not an error."""
    if not gap_analysis_enabled(user):
        return None
    try:
        return run_gap_analysis(ai_provider, job_description, profile_data)
    except Exception:
        return schemas.GapAnalysis(note="Gap analysis is unavailable right now.")
