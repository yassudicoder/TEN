from typing import Literal
from pydantic import BaseModel, Field, field_validator

Library = Literal["brief","deep_dive","thinking","decisions","playbook","room"]
Mode = Literal["auto","narration","dialogue"]

class Request(BaseModel):
    article_id: str = Field(min_length=1,max_length=128)
    title: str = Field(min_length=1,max_length=300)
    library: Library
    script: str = Field(min_length=1,max_length=50000)
    language: str = Field(default="en",min_length=2,max_length=20)
    locale_hint: str | None = Field(default=None,max_length=20)
    production_mode: Mode = "auto"
    revision: str = Field(default="1",max_length=80)

    @field_validator("article_id","title","script","revision")
    @classmethod
    def not_blank(cls,v):
        if not v.strip(): raise ValueError("must not be blank")
        return v.strip()

class Turn(BaseModel):
    speaker: str
    text: str
    direction: str = ""
    delivery: str = "standard"

class Cast(BaseModel):
    speaker: str
    voice_id: str
    locale: str
    lang_code: str
    speed: float
    role: str = "narrator"
    accent: str = ""
    direction: str = ""

class Plan(BaseModel):
    format: Literal["narration","dialogue"]
    library: Library
    language: str
    resolved_locale: str
    cast: list[Cast]
    turns: list[Turn]
    direction: str
    needs_editor_review: bool = True
    director_version: str = "legacy"
