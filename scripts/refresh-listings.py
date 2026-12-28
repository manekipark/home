#!/usr/bin/env python3
"""Build both public listing snapshots from the already-public Sheets feeds.
The browser still refreshes live; failed or invalid feeds must not erase a snapshot.
Use --root dist in preview and --root <public build directory> in Pages CI.
"""
import argparse
import csv
import datetime as dt
import html
import io
from pathlib import Path
import re
import urllib.request
from urllib.parse import urlsplit

SHEET = "https://docs.google.com/spreadsheets/d/1BjRAC35G74CYgUUkntD-I8NwLE8aiNt6KH_8lLLQALQ/gviz/tq?tqx=out:csv&gid={}&headers=1"
FEEDS = [
    ("work", "20261227", "開催日", "主催・開催先", "実績名"),
    ("media", "0", "掲載日", "媒体", "掲載内容"),
]
ESC = html.escape

def date_iso(value):
    try:
        return dt.date(*map(int, re.split(r"[-/]", value))).isoformat()
    except (TypeError, ValueError):
        return ""

def safe_url(value):
    try:
        parsed = urlsplit(value)
        return value if parsed.scheme in ("http", "https") and parsed.hostname and not parsed.username and not parsed.password else ""
    except ValueError:
        return ""

def fetch_rows(gid, required):
    req = urllib.request.Request(SHEET.format(gid), headers={"User-Agent": "abejin.com static listing build"})
    with urllib.request.urlopen(req, timeout=30) as response:
        body = response.read(2_000_001)
        if len(body) > 2_000_000:
            raise ValueError("Feed exceeds size limit")
    reader = csv.DictReader(io.StringIO(body.decode("utf-8-sig"), newline=""))
    if not reader.fieldnames or not set(required).issubset(reader.fieldnames):
        raise ValueError(f"Unexpected sheet columns for gid {gid}")
    return [{k: (v or "").strip() for k, v in row.items() if k is not None} for row in reader]

def render_row(row, kind, date_col, provider_col, title_col):
    date, provider, title = (row.get(k, "") for k in (date_col, provider_col, title_col))
    if not title and not provider:
        return ""
    date_attr = date_iso(date)
    url = safe_url(row.get("URL", ""))
    lines = ['        <article class="media-item">', '          <div>']
    if date:
        attr = f' datetime="{date_attr}"' if date_attr else ""
        lines.append(f'            <time{attr}>{ESC(date)}</time>')
    if provider:
        lines.append(f'            <span class="media-source">{ESC(provider)}</span>')
    lines.append('          </div>')
    label = ESC(title or provider)
    if url:
        label = f'<a href="{ESC(url, quote=True)}" target="_blank" rel="noopener noreferrer">{label}</a>'
    lines.append(f'          <h3>{label}</h3>')
    role = "｜".join(x for x in (row.get("区分", ""), row.get("役割・所属等", "")) if x) if kind == "work" else ""
    if role:
        lines.append(f'          <p>{ESC(role)}</p>')
    if row.get("概要"):
        lines.append(f'          <p>{ESC(row["概要"])}</p>')
    lines.append('        </article>')
    return "\n".join(lines)

def snapshot(root, spec):
    kind, gid, date_col, provider_col, title_col = spec
    rows = fetch_rows(gid, (date_col, provider_col, title_col, "URL"))
    rows = [r for r in rows if r.get(title_col) or (kind == "media" and r.get(provider_col))]
    if not rows:
        raise ValueError(f"Empty feed {kind}; retaining existing snapshot")
    if kind == "work":
        rows.sort(key=lambda r: date_iso(r.get(date_col, "")), reverse=True)
    body = "\n".join(render_row(r, kind, date_col, provider_col, title_col) for r in rows)
    path = root / f"{kind}.html"
    original = path.read_text(encoding="utf-8")
    start = f"<!-- {kind}:sheet-snapshot:start -->"
    end = f"<!-- {kind}:sheet-snapshot:end -->"
    pattern = re.escape(start) + r"[\s\S]*?" + re.escape(end)
    replacement = f"{start}\n{body}\n        {end}"
    updated, count = re.subn(pattern, lambda _: replacement, original)
    if count != 1:
        raise ValueError(f"Missing or duplicate snapshot markers: {path}")
    print(f"{kind}: {len(rows)} records")
    return path, updated

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path("dist"))
    args = parser.parse_args()
    outputs = [snapshot(args.root, spec) for spec in FEEDS]
    for path, text in outputs:
        if text != path.read_text(encoding="utf-8"):
            temp = path.with_suffix(".html.tmp")
            temp.write_text(text, encoding="utf-8")
            temp.replace(path)

if __name__ == "__main__":
    main()
