#!/usr/bin/python3
import base64
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

os.environ["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"


def send(value):
    data = json.dumps(value).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def download(url):
    if not re.fullmatch(r"https://x\.com/\w+/status/[0-9]+", url, re.ASCII):
        raise ValueError("Invalid tweet")
    with tempfile.TemporaryDirectory(prefix="xshare-") as folder:
        subprocess.run([
            str(Path(__file__).parent / ".venv/bin/yt-dlp"),
            "--ignore-config", "--no-playlist", "--max-downloads", "1",
            "--no-progress", "--quiet", "--no-simulate",
            "-f", "b[ext=mp4]/bv*+ba/b", "--remux-video", "mp4",
            "-o", "clip.%(ext)s", url
        ], cwd=folder, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=300, check=False)
        clip = Path(folder) / "clip.mp4"
        if not clip.is_file() or not clip.stat().st_size:
            raise ValueError("Missing file")
        send({"size": clip.stat().st_size})
        with clip.open("rb") as f:
            while chunk := f.read(384 * 1024):
                send({"chunk": base64.b64encode(chunk).decode()})
                if sys.stdin.buffer.read(4) != struct.pack("=I", 2) or sys.stdin.buffer.read(2) != b'{}':
                    return
    send({"done": True})


if __name__ == "__main__":
    try:
        length, = struct.unpack("=I", sys.stdin.buffer.read(4))
        if length > 2048:
            raise ValueError()
        request = json.loads(sys.stdin.buffer.read(length))
        download(request["url"])
    except (ValueError, OSError, KeyError, TypeError, subprocess.TimeoutExpired, struct.error):
        send({"error": "无法下载公开视频，请检查助手或选择本地视频"})
