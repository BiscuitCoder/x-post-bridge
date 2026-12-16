import base64
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

folder = Path(__file__).resolve().parent
manifest = json.loads((folder.parent / "public/manifest.json").read_text())
digest = hashlib.sha256(base64.b64decode(manifest["key"])).hexdigest()
extension = "".join(chr(97 + int(c, 16)) for c in digest[:32])
target = Path.home() / "Library/Application Support/Google/Chrome/NativeMessagingHosts/local.xshare.video.json"
if "--uninstall" in sys.argv:
    target.unlink(missing_ok=True)
    sys.exit()
if sys.platform != "darwin" or not shutil.which("ffmpeg"):
    sys.exit("仅支持安装到 macOS Chrome，请先安装 FFmpeg")
subprocess.run([sys.executable, "-m", "venv", str(folder / ".venv")], check=True)
subprocess.run([str(folder / ".venv/bin/python"), "-m", "pip", "install", "-U", "yt-dlp"], check=True)
host = folder / "host.py"
host.chmod(0o755)
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps(dict(name="local.xshare.video", description="X Share XHS video",
    path=str(host), type="stdio", allowed_origins=[f"chrome-extension://{extension}/"])))
print("已注册 Chrome 视频助手", extension)
