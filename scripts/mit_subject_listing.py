#!/usr/bin/env python3
"""Read the official MIT Subject Listing & Schedule (student.mit.edu/catalog).

FireRoad only knows the meeting times from the most recent term it has
loaded, so for an upcoming term (Spring 2027) its times can be a year old.
The Registrar's subject listing is updated as soon as a term's schedule is
published, so this module crawls it and turns every scheduled subject into
the same shape the site already uses.
"""

from __future__ import annotations

from html import unescape
import re
import time
from urllib.parse import urljoin

LISTING_ROOT = "https://student.mit.edu/catalog/"
LISTING_INDEX = LISTING_ROOT + "index.cgi"

PAGE_LINK = re.compile(r'href="(m[0-9A-Za-z]+[a-z]\.html)', re.I)
SUBJECT_LINE = re.compile(
    r"^((?:[0-9]{1,2}[A-Z]?|[A-Z]{2,5})\.[A-Z0-9]{1,6})(?:\[J\])?\s+(\S.*)$"
)
SCHEDULE_LABEL = re.compile(
    r"\b(Lecture|Recitation|Lab|Laboratory|Design|Studio|Seminar)\s*:\s*", re.I
)
MEETING = re.compile(
    r"(?P<days>[MTWRF]+)\s*"
    r"(?:EVE\s*\((?P<eve>\d{1,2}(?:[.:]\d{2})?(?:-\d{1,2}(?:[.:]\d{2})?)?)\s*PM\)"
    r"|(?P<time>\d{1,2}(?:\.\d{2})?(?:-\d{1,2}(?:\.\d{2})?)?))"
)


# ---------------------------------------------------------------- HTML → text
def html_to_text(html: str) -> str:
    """Approximate what a browser shows when the page is copied as text."""
    html = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", html)
    html = re.sub(r'(?is)<img\b[^>]*\balt="([^"]*)"[^>]*>', r" \1 ", html)
    html = re.sub(r"(?is)<br\s*/?>|</?(?:p|h[1-6]|hr|div|tr|li|table|blockquote)\b[^>]*>", "\n", html)
    html = re.sub(r"(?s)<[^>]+>", "", html)
    lines = (re.sub(r"[ \t ]+", " ", unescape(line)).strip() for line in html.split("\n"))
    return "\n".join(line for line in lines if line)


# ------------------------------------------------------------------- times
def _clock(hour: int, minute: int, evening: bool) -> str:
    if evening or hour < 8:
        hour += 12
    return f"{hour:02d}:{minute:02d}"


def _time_range(raw: str, evening: bool = False):
    match = re.fullmatch(r"(\d{1,2})(?:[.:](\d{2}))?(?:-(\d{1,2})(?:[.:](\d{2}))?)?", raw)
    if not match:
        return None
    sh, sm, eh, em = match.groups()
    start = _clock(int(sh), int(sm or 0), evening)
    if eh:
        end = _clock(int(eh), int(em or 0), evening)
    else:  # a bare start time means a one-hour meeting
        total = int(start[:2]) * 60 + int(start[3:]) + 60
        end = f"{total // 60:02d}:{total % 60:02d}"
    if end <= start:
        return None
    return start, end


def parse_option(raw: str):
    """'TR2.30-4,F9 (6-120)' → list of meetings, or None when it is TBA/unknown."""
    room_match = re.search(r"\(([^()]*)\)\s*$", raw)
    room = room_match.group(1).strip() if room_match else ""
    body = raw[: room_match.start()] if room_match else raw
    body = re.sub(r"\b(?:Ends|Begins)\s+\w{3}\s+\d{1,2}\.?", " ", body)
    meetings = []
    for part in body.split(","):
        part = part.strip()
        if not part:
            continue
        match = MEETING.fullmatch(part)
        if not match:
            return None
        span = _time_range(match["eve"] or match["time"], evening=bool(match["eve"]))
        if not span:
            return None
        meetings.append({"days": list(match["days"]), "start": span[0], "end": span[1], "room": room})
    return meetings or None


def parse_schedule(text: str) -> list[dict]:
    """Turn 'Lecture: MW9.30-11 (1-390) Lab: F9-11 (1-390) +final' into groups."""
    text = re.sub(r"\bAdd to schedule\b|\+final|\bTBA\.?", " ", text)
    text = re.sub(r"\b(?:Ends|Begins)\s+\w{3}\s+\d{1,2}\.", " ", text)
    labels = list(SCHEDULE_LABEL.finditer(text))
    groups = []
    for index, label in enumerate(labels):
        chunk = text[label.end(): labels[index + 1].start() if index + 1 < len(labels) else len(text)]
        options = []
        for raw in re.split(r"\s+or\s+", chunk.strip()):
            meetings = parse_option(raw.strip())
            if not meetings:
                continue
            option = dict(meetings[0])
            if len(meetings) > 1:
                option["also"] = [{k: m[k] for k in ("days", "start", "end")} for m in meetings[1:]]
            if option not in options:
                options.append(option)
        if options:
            kind = label.group(1).title()
            groups.append({"type": "Lab" if kind == "Laboratory" else kind, "options": options})
    return groups


# ------------------------------------------------------------- subject pages
def _value(lines: list[str], prefix: str) -> str:
    for line in lines:
        if line.startswith(prefix):
            return line[len(prefix):].strip()
    return ""


def parse_listing_text(text: str, page_url: str = LISTING_ROOT) -> list[dict]:
    lines = text.split("\n")
    starts = [
        i for i, line in enumerate(lines)
        if len(line) < 160 and SUBJECT_LINE.match(line) and not line.startswith("See ")
    ]
    subjects = []
    for position, start in enumerate(starts):
        block = lines[start: starts[position + 1] if position + 1 < len(starts) else len(lines)]
        code, title = SUBJECT_LINE.match(block[0]).groups()

        # Everything before the long description paragraph is subject metadata.
        head, description = [], ""
        for line in block[1:]:
            if len(line) > 220 and not SCHEDULE_LABEL.search(line):
                description = line
                break
            head.append(line)
        head_text = " ".join(head)
        schedule_text = " ".join(line for line in head if SCHEDULE_LABEL.search(line))

        seasons = re.search(r"\b(?:Undergrad|Graduate)\s*\(([^)]*)\)", head_text)
        terms = [t for t in ("fall", "spring") if seasons and t.title() in seasons.group(1)]
        subjects.append({
            "code": code,
            "title": re.sub(r"\s*\(New\)\s*$", "", title).strip(),
            "level": "G" if re.search(r"\bGraduate\b", head_text) else "U",
            "description": description,
            "groups": parse_schedule(schedule_text),
            "url": f"{urljoin(page_url, page_url.rsplit('/', 1)[-1])}#{code}",
            "terms": terms,
            "prerequisites": re.split(r"[.;]?\s*Coreq:", _value(head, "Prereq:"))[0].strip(),
            "corequisites": (re.search(r"Coreq:\s*(.*)", _value(head, "Prereq:")) or [None, ""])[1].strip(),
            "units": _value(head, "Units:"),
            "consultDepartment": "consult department" in head_text.lower(),
            "cancelled": "Subject Cancelled" in head_text,
        })
    return subjects


def page_term(text: str) -> str:
    match = re.search(r"\b((?:IAP/)?(?:Fall|Spring|Summer)\s+20\d\d)\b", text)
    return match.group(1) if match else ""


def crawl(fetch, expected_term: str, delay: float = 0.2) -> list[dict]:
    """Visit every department page linked from the listing index."""
    index_html = fetch(LISTING_INDEX).decode("utf-8", "replace")
    queue = sorted(set(PAGE_LINK.findall(index_html)))
    seen, subjects = set(), {}
    while queue:
        page = queue.pop(0)
        if page in seen:
            continue
        seen.add(page)
        url = LISTING_ROOT + page
        html = fetch(url).decode("utf-8", "replace")
        queue.extend(link for link in PAGE_LINK.findall(html) if link not in seen)
        text = html_to_text(html)
        term = page_term(text)
        if expected_term.lower() not in term.lower():
            raise RuntimeError(f"{url} lists {term or 'an unknown term'}, not {expected_term}")
        for subject in parse_listing_text(text, url):
            subjects.setdefault(subject["code"], subject)
        time.sleep(delay)
    return list(subjects.values())


def scheduled_for(subjects: list[dict], season: str) -> list[dict]:
    """Keep subjects offered this season that have real (non-TBA) meeting times."""
    return [
        s for s in subjects
        if season in s["terms"] and s["groups"] and not s["cancelled"]
    ]
