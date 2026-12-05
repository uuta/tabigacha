#!/usr/bin/env python3
"""Generate the page's sounds with ElevenLabs: short effects from sound generation, the pull music from the music API.

    ELEVENLABS_API_KEY=... python3 scripts/make_sfx.py [--force]

Writes public/sfx/<name>.mp3 and public/sfx/index.json (the names the page loads).
Files that already exist are kept unless --force. Standard library only.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

SFX_URL = "https://api.elevenlabs.io/v1/sound-generation"
MUSIC_URL = "https://api.elevenlabs.io/v1/music"
SFX_DIR = Path(__file__).resolve().parent.parent / "public" / "sfx"
PROMPT_INFLUENCE = 0.6

# name: (kind, prompt, seconds); kind is "sfx" (sound generation) or "music" (music API, instrumental)
SOUNDS = {
    "press": ("sfx", "Chunky arcade button press, satisfying mechanical clunk", 0.5),
    # The pull sequence's music: calm documentary underscore, against the silly visuals. The page picks one (SPIN_SOUND).
    "spin_a": ("music", "Warm slow string pad, gentle and wondrous, slowly swelling, nature documentary underscore, no percussion", 10),
    "spin_b": ("music", "Sparse soft piano notes over an airy ambient pad, contemplative, sense of a vast landscape, slowly rising, travel documentary", 10),
    "spin_c": ("music", "Epic cinematic documentary build, deep drone, swelling orchestra and choir rising to a climax, no drums until the very end", 10),
    "spin_old": ("sfx", "Gacha capsule machine crank turning with rising tension, rattling capsule inside, building whoosh", 3.0),
    "step_r": ("sfx", "Sparkling rising chime, short magical rarity upgrade sound", 1.0),
    "step_sr": ("sfx", "Bigger golden shimmer hit, bright magical rarity upgrade sting with sparkles", 1.2),
    "step_ssr": ("sfx", "Huge epic impact with choir-like shine, legendary rarity upgrade stinger", 1.8),
    "open": ("sfx", "Capsule bursting open with a burst of light, bright impact and sparkle", 1.0),
    "fanfare_n": ("sfx", "Modest pleasant single ding, soft reward chime", 1.0),
    "fanfare_r": ("sfx", "Short cheerful reward jingle with bright chimes", 1.5),
    "fanfare_sr": ("sfx", "Bright celebratory win fanfare with sparkles", 2.5),
    "fanfare_ssr": ("sfx", "Triumphant orchestral jackpot fanfare with brass, falling coins and sparkles", 4.0),
    "flip": ("sfx", "Card flip whoosh, quick paper swish", 0.5),
    "levelup": ("sfx", "Bright victorious video game level-up jingle", 2.0),
}


def request_body(kind: str, prompt: str, seconds: float) -> tuple[str, dict]:
    if kind == "music":
        return MUSIC_URL, {"prompt": prompt, "music_length_ms": int(seconds * 1000), "force_instrumental": True}
    return SFX_URL, {"text": prompt, "duration_seconds": seconds, "prompt_influence": PROMPT_INFLUENCE}


def generate(api_key: str, kind: str, prompt: str, seconds: float) -> bytes:
    url, fields = request_body(kind, prompt, seconds)
    body = json.dumps(fields).encode()
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"xi-api-key": api_key, "Content-Type": "application/json", "Accept": "audio/mpeg"},
    )
    with urllib.request.urlopen(request, timeout=300) as response:
        return response.read()


def looks_like_mp3(data: bytes) -> bool:
    # An ID3 tag or an MPEG frame sync at the start, and more than a stub.
    return len(data) > 1000 and (data[:3] == b"ID3" or (data[0] == 0xFF and data[1] & 0xE0 == 0xE0))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--force", action="store_true", help="regenerate files that already exist")
    args = parser.parse_args()

    api_key = os.environ.get("ELEVENLABS_API_KEY")
    if not api_key:
        print("ELEVENLABS_API_KEY is not set; nothing generated.", file=sys.stderr)
        return 1

    SFX_DIR.mkdir(parents=True, exist_ok=True)
    failures = 0
    for name, (kind, prompt, seconds) in SOUNDS.items():
        path = SFX_DIR / f"{name}.mp3"
        if path.exists() and not args.force:
            print(f"keep   {name} (exists)")
            continue
        try:
            data = generate(api_key, kind, prompt, seconds)
        except urllib.error.HTTPError as error:
            print(f"failed {name}: HTTP {error.code} {error.read()[:300].decode(errors='replace')}", file=sys.stderr)
            failures += 1
            continue
        except urllib.error.URLError as error:
            print(f"failed {name}: {error.reason}", file=sys.stderr)
            failures += 1
            continue
        if not looks_like_mp3(data):
            print(f"failed {name}: response is not an mp3 ({len(data)} bytes)", file=sys.stderr)
            failures += 1
            continue
        path.write_bytes(data)
        print(f"wrote  {name} ({len(data):,} bytes)")

    # The page loads only the names listed here, so missing files never cause requests.
    present = [name for name in SOUNDS if (SFX_DIR / f"{name}.mp3").exists()]
    (SFX_DIR / "index.json").write_text(json.dumps(present) + "\n")
    print(f"index.json lists {len(present)} of {len(SOUNDS)} sounds")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
