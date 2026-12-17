"""Create a private Python environment for this checkout, then start the loopback UI."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REQS = ROOT / "requirements.txt"


def main():
    if not (3, 10) <= sys.version_info[:2] <= (3, 13):
        raise SystemExit("请用 Python 3.10 到 3.13 运行。推荐 64 位 Python 3.12。")
    os.environ["PYTHONUTF8"] = "1"
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
    if not PYTHON.exists():
        if VENV.exists() and any(VENV.iterdir()):
            raise SystemExit("当前 .venv 不完整，请换一个全新的解压目录启动，以保留现有文件。")
        print("正在为婴儿达芬奇创建独立运行环境…", flush=True)
        venv.EnvBuilder(with_pip=True).create(VENV)
    signature = hashlib.sha256(REQS.read_bytes()).hexdigest()[:16]
    marker = VENV / (".ready-" + signature)
    if not marker.is_file():
        print("首次使用需要联网下载依赖，安装位置为当前目录下的 .venv。", flush=True)
        install = [str(PYTHON), "-m", "pip", "install", "--disable-pip-version-check",
                   "--only-binary=:all:", "--timeout", "60"]
        # Older bundled pip versions spend minutes parsing large package indexes.
        major = subprocess.check_output([str(PYTHON), "-c",
            "from importlib.metadata import version;print(version('pip').split('.')[0])"])
        if int(major) < 24:
            subprocess.run([*install, "pip==26.1.1"], cwd=ROOT, check=True)
        subprocess.run([*install, "-r", str(REQS)], cwd=ROOT, check=True)
        subprocess.run([str(PYTHON), "-B", "-c",
                        "import server,runtime;runtime.verify()"], cwd=ROOT, check=True)
        marker.touch(exist_ok=True)
    try:
        return subprocess.call([str(PYTHON), "-B", "server.py", *sys.argv[1:]], cwd=ROOT)
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
