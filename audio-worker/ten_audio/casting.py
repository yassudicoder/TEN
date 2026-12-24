"""Local, deterministic content-aware director; no external LLM or fabricated speakers."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from .models import Request, Turn, Cast, Plan

ROOT = Path(__file__).resolve().parent.parent
VOICE_BANK = json.loads((ROOT/"config"/"voices.json").read_text(encoding="utf-8"))
VOICE_BY_ID = {v["id"]: v for v in VOICE_BANK}
DEFAULT_LOCALES = {"en":"en-US", "hi":"hi-IN", "ar":"ar", "fr":"fr-FR",
                   "es":"es-ES", "de":"de-DE", "pt":"pt-BR"}
DIRECTIONS = {
 "brief": ("clear factual news delivery, confident and concise, moderately brisk", 1.02),
 "deep_dive": ("serious analytical documentary narration, measured speaking pace", .96),
 "thinking": ("reflective calm editorial narration, deliberate pace, nuanced emphasis", .94),
 "decisions": ("balanced authoritative executive delivery, careful pacing", .97),
 "playbook": ("structured explanatory mentor, clear moderate pace", .96),
 "room": ("warm conversational podcast delivery, natural pacing, professional and expressive", .99),
}
PREFIX = re.compile(r"^\s*([^:\n]{1,40}):\s*(\S.*)$")

def resolve_locale(language, locale_hint=None):
    loc = language.lower().replace("_", "-")
    choices = {v["locale"].lower():v["locale"] for v in VOICE_BANK}
    if loc in DEFAULT_LOCALES:
        if locale_hint:
            hint = locale_hint.lower().replace("_", "-")
            if hint in choices and hint.split("-")[0] == loc:
                return choices[hint]
            raise ValueError("Locale hint must match the selected language and be supported")
        return DEFAULT_LOCALES[loc]
    if loc in choices:
        if locale_hint and locale_hint.lower().replace("_","-") != loc:
            raise ValueError("Locale hint conflicts with the requested locale")
        return choices[loc]
    raise ValueError(f"No candidate voice profiles for {language}; no silent accent fallback")

def eligible(language, locale_hint=None):
    locale = resolve_locale(language, locale_hint)
    return [v for v in VOICE_BANK if v["locale"] == locale]

def parse_turns(script, mode):
    if mode == "narration":
        return "narration", [Turn(speaker="Narrator", text=script)]
    lines = [l for l in script.splitlines() if l.strip()]
    matches = [PREFIX.match(l) for l in lines]
    if lines and all(matches):
        turns = [Turn(speaker=m.group(1).strip(), text=m.group(2)) for m in matches]
        if len({t.speaker for t in turns}) >= 2:
            return "dialogue", turns
    if mode == "dialogue":
        raise ValueError("Dialogue requires a speaker label on every nonempty line and at least two speakers")
    return "narration", [Turn(speaker="Narrator", text=script)]

def speaker_role(name):
    lower = name.lower()
    if any(k in lower for k in ("host","moderator","presenter")): return "host"
    if any(k in lower for k in ("analyst","researcher")): return "analyst"
    if any(k in lower for k in ("expert","advisor","strategist","operator","leader")): return "expert"
    return "narrator" if lower == "narrator" else "guest"

TECHNICAL = re.compile(r"\b(semiconductor|infrastructure|regulatory|macroeconomic|valuation|earnings|financial|algorithm|percentage|interest rate|inflation|supply chain)\b", re.I)
SENSITIVE = re.compile(r"\b(crisis|losses|layoffs|recession|uncertainty|fatalities|tragedy|bankruptcy|disaster|conflict|died)\b", re.I)
# Literal, bounded Hindi indicators; other languages use the library style plus
# language-neutral sentence punctuation, not unsupported semantic guesses.
HINDI_TECHNICAL = ("मुद्रास्फीति", "ब्याज दर", "सेमीकंडक्टर", "वित्तीय", "आपूर्ति श्रृंखला")
HINDI_SENSITIVE = ("संकट", "छंटनी", "मंदी", "अनिश्चितता", "दुर्घटना", "निधन")
ROLE_STYLE = {
    "host": "engaging, clear moderation",
    "analyst": "measured, precise explanation",
    "expert": "composed, grounded explanation",
    "guest": "natural conversational phrasing",
    "narrator": "clear editorial delivery",
}

def content_flags(text, locale):
    if locale.startswith("en-"):
        return bool(TECHNICAL.search(text)), bool(SENSITIVE.search(text))
    if locale == "hi-IN":
        return any(word in text for word in HINDI_TECHNICAL), any(word in text for word in HINDI_SENSITIVE)
    return False, False

def turn_direction(base, role, text, locale, overall_sensitive=False):
    technical, sensitive = content_flags(text, locale)
    # Use only curated instructions, never interpolate untrusted article text.
    parts = [base, ROLE_STYLE[role]]
    delivery = "standard"
    if technical or re.search(r"\d", text):
        parts.append("precise articulation of numbers and technical terms")
        delivery = "precise"
    if text.rstrip().endswith(("?", "？", "؟")):
        parts.append("natural questioning intonation")
        delivery = "question"
    if sensitive or overall_sensitive:
        # Avoid contradictory upbeat cues on serious subject matter.
        parts = ["serious, composed, respectful factual delivery", "composed moderation" if role == "host" else ROLE_STYLE[role]]
        if technical or re.search(r"\d", text):
            parts.append("precise articulation of numbers and technical terms")
        if text.rstrip().endswith(("?", "？", "؟")):
            parts.append("gentle questioning intonation")
        delivery = "sober"
    return "; ".join(parts), delivery

def analyse(req: Request, recent=(), excluded=()):
    available = eligible(req.language, req.locale_hint)
    locale = available[0]["locale"]
    blocked = set(excluded)
    voices = [v for v in available if v["id"] not in blocked]
    mode, turns = parse_turns(req.script, req.production_mode)
    speakers = list(dict.fromkeys(t.speaker for t in turns))
    if len(speakers) > len(voices):
        raise ValueError(f"{len(speakers)} speakers but only {len(voices)} eligible voice profiles in this locale after review exclusions")
    base, speed = DIRECTIONS[req.library]
    if mode == "dialogue" and req.library != "room":
        base += "; natural conversational phrasing"
    technical, sensitive = content_flags(req.title + " " + req.script, locale)
    direction = base
    if technical:
        direction += "; technical terms, precise articulation, measured pacing"
        speed -= .03
    if sensitive:
        direction = "serious editorial narration, sober, restrained delivery" + ("; technical terms, precise articulation" if technical else "")
    chosen, used = [], set()
    recent = Counter(recent)
    for speaker in speakers:
        role = speaker_role(speaker)
        candidates = [v for v in voices if v["id"] not in used]
        def rank(v):
            score = 4*(req.library in v["styles"]) + 3*(role in v["roles"]) - 5*min(recent[v["id"]], 3)
            tie = hashlib.sha256(f"{req.article_id}|{req.revision}|{speaker}|{v['id']}".encode()).hexdigest()
            return score, tie
        v = max(candidates,key=rank)
        used.add(v["id"])
        chosen.append(Cast(speaker=speaker,voice_id=v["id"],locale=v["locale"],lang_code=v["lang_code"],
                           speed=speed,role=role,accent=v["accent"],direction=f"{direction}; {ROLE_STYLE[role]}"))
    roles = {c.speaker:c.role for c in chosen}
    directed_turns = []
    for t in turns:
        instruction, delivery = turn_direction(base, roles[t.speaker], t.text, locale, sensitive)
        directed_turns.append(t.model_copy(update={"direction": instruction, "delivery": delivery}))
    turns = directed_turns
    return Plan(format=mode,library=req.library,language=req.language,resolved_locale=locale,
                cast=chosen,turns=turns,direction=direction,director_version="0.4.0")
