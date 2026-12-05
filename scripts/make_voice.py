#!/usr/bin/env python3
"""Voice the mascot (脳みそ君) lines with ElevenLabs text-to-speech.

    export ELEVENLABS_API_KEY=...   # set it in your shell; never commit it
    python3 scripts/make_voice.py [--force] [id ...]

Reads public/voice/lines.json and writes public/voice/<id>.mp3 at normal pitch
(the page shifts the pitch at playback). Existing files are kept unless --force;
pass ids to generate only those lines. Standard library only.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

VOICE_DIR = Path(__file__).resolve().parent.parent / "public" / "voice"
VOICE_ID = "IKne3meq5aSn9XLyUdCD"  # premade "Charlie - Deep, Confident, Energetic" (hyped)
MODEL_ID = "eleven_v3"
OUTPUT_FORMAT = "mp3_22050_32"
URL = f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}?output_format={OUTPUT_FORMAT}"
# eleven_v3 accepts stability 0.0 (creative), 0.5 (natural) or 1.0 (robust).
VOICE_SETTINGS = {"stability": 0.0, "similarity_boost": 0.75}


def synthesize(api_key: str, text: str) -> bytes:
    body = json.dumps(
        {"text": text, "model_id": MODEL_ID, "language_code": "ja", "voice_settings": VOICE_SETTINGS}
    ).encode()
    request = urllib.request.Request(
        URL,
        data=body,
        method="POST",
        headers={"xi-api-key": api_key, "Content-Type": "application/json", "Accept": "audio/mpeg"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def looks_like_mp3(data: bytes) -> bool:
    return len(data) > 500 and (data[:3] == b"ID3" or (data[0] == 0xFF and data[1] & 0xE0 == 0xE0))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--force", action="store_true", help="regenerate files that already exist")
    parser.add_argument("ids", nargs="*", help="only these line ids")
    args = parser.parse_args()

    api_key = os.environ.get("ELEVENLABS_API_KEY")
    if not api_key:
        print("ELEVENLABS_API_KEY is not set; nothing generated.", file=sys.stderr)
        return 1

    situations = json.loads((VOICE_DIR / "lines.json").read_text(encoding="utf-8"))["situations"]
    lines = [line for entries in situations.values() for line in entries]
    if args.ids:
        lines = [line for line in lines if line["id"] in set(args.ids)]

    failures = 0
    for line in lines:
        path = VOICE_DIR / f"{line['id']}.mp3"
        if path.exists() and not (args.force or args.ids):
            print(f"skip {path.name}")
            continue
        try:
            data = synthesize(api_key, line["text"])
        except urllib.error.HTTPError as error:
            print(f"FAIL {line['id']}: HTTP {error.code} {error.read().decode(errors='replace')[:300]}", file=sys.stderr)
            failures += 1
            continue
        if not looks_like_mp3(data):
            print(f"FAIL {line['id']}: response is not an MP3 ({len(data)} bytes)", file=sys.stderr)
            failures += 1
            continue
        path.write_bytes(data)
        print(f"wrote {path.name} ({len(data)} bytes) {line['text']}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
