#!/usr/bin/python3
import base64
import json
import math
import statistics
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


def recommend(clip):
    duration = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "csv=p=0", str(clip)
    ], timeout=10, stderr=subprocess.DEVNULL))
    if not math.isfinite(duration) or duration <= 0:
        return {}

    def extract(t, *options):
        return subprocess.check_output([
            "ffmpeg", "-nostdin", "-v", "error", "-ss", str(t), "-i", str(clip),
            "-an", "-frames:v", "1", *options, "pipe:1"
        ], timeout=8, stderr=subprocess.DEVNULL)

    # 分散采样，避免长视频逐帧解码。用灰度梯度衡量细节，降低过曝和暗场权重。
    count = min(18, max(4, round(duration * 2)))
    best = -math.inf
    for i in range(count):
        t = duration * (.05 + .90 * (i + .5) / count)
        pixels = extract(t, "-vf", "scale=160:100", "-pix_fmt", "gray", "-f", "rawvideo")
        if len(pixels) != 16000:
            continue
        mean = sum(pixels) / len(pixels)
        edges = sum(abs(x-y) for offset in (1, 160)
                    for x, y in zip(pixels, pixels[offset:])) / len(pixels)
        clipped = sum(x < 14 or x > 242 for x in pixels) / len(pixels)
        score = edges + .4 * statistics.pstdev(pixels) - .11 * abs(mean-127) - 45 * clipped
        if score > best:
            best, time = score, t
    if best == -math.inf:
        return {}
    jpeg = extract(time, "-vf", "scale=1280:1280:force_original_aspect_ratio=decrease",
                   "-q:v", "3", "-f", "mjpeg")
    if not jpeg or len(jpeg) > 720 * 1024:
        return {}
    return {"time": time, "jpeg": base64.b64encode(jpeg).decode()}


def download(url, analyze=False):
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
        if analyze:
            send({"analyzing": True})
            try:
                frame = recommend(clip)
                if frame:
                    send(frame)
            except (ValueError, OSError, subprocess.SubprocessError):
                pass  # 解码失败仍需交付原视频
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
        download(request["url"], request.get("analyze"))
    except (ValueError, OSError, KeyError, TypeError, subprocess.TimeoutExpired, struct.error):
        send({"error": "无法下载公开视频，请检查助手或选择本地视频"})
