"""Portable runtime. The desktop editor needs Python packages only."""
import os
from functools import lru_cache
from pathlib import Path
import shutil
import subprocess

import av
from imageio_ffmpeg import get_ffmpeg_exe

FF = Path(os.environ.get("BABY_DAVINCI_FFMPEG") or get_ffmpeg_exe()).resolve()
NODE = os.environ.get("BABY_DAVINCI_NODE") or shutil.which("node")


@lru_cache(1)
def caption_font():
    explicit = os.environ.get("BABY_DAVINCI_FONT")
    win = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    candidates = [
        win / "msyhbd.ttc", win / "msyh.ttc", win / "simhei.ttf",
        Path("/System/Library/Fonts/PingFang.ttc"),
        Path("/System/Library/Fonts/STHeiti Medium.ttc"),
        Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"),
        Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
        Path("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"),
    ]
    if explicit:
        candidates.insert(0, Path(explicit).expanduser())
    for item in candidates:
        if item.is_file():
            return str(item)
    raise ValueError("未找到中文字幕字体，请将 BABY_DAVINCI_FONT 指向本机的 .ttf 或 .ttc 文件后重新启动。")


def probe(path):
    """Read the fields used by the editor without requiring a system ffprobe."""
    streams = []
    with av.open(str(path), options={"protocol_whitelist": "file,pipe"}) as container:
        duration = (container.duration or 0) / av.time_base
        for stream in container.streams:
            if stream.type not in ("video", "audio"):
                continue
            ctx = stream.codec_context
            # AV_DISPOSITION_ATTACHED_PIC is used for album art.
            disposition = stream.disposition
            cover = bool(int(getattr(disposition, "value", disposition)) & 0x400)
            data = dict(codec_type=stream.type, codec_name=ctx.name,
                        disposition={"attached_pic": int(cover)}, nb_frames=stream.frames)
            if stream.duration and stream.time_base:
                data["duration"] = float(stream.duration * stream.time_base)
            if stream.type == "video":
                ratio = stream.sample_aspect_ratio
                data.update(width=ctx.width, height=ctx.height,
                            pix_fmt=ctx.pix_fmt, sample_aspect_ratio="1:1" if not ratio else
                            f"{ratio.numerator}:{ratio.denominator}")
                rotation = float(stream.metadata.get("rotate", "0") or "0")
                if not cover:
                    frame = next(container.decode(stream), None)
                    rotation = getattr(frame, "rotation", rotation) or rotation
                    if frame:
                        data.update(width=frame.width, height=frame.height)
                data["side_data_list"] = [dict(rotation=round(rotation))]
            streams.append(data)
    return {"streams": streams, "format": {"duration": duration}}


def verify():
    if not FF.is_file():
        raise RuntimeError("找不到 FFmpeg，请检查 imageio-ffmpeg 的安装，或设置 BABY_DAVINCI_FFMPEG。")
    subprocess.run([str(FF), "-nostdin", "-v", "error", "-f", "lavfi", "-i",
                    "color=s=320x180:d=0.1", "-frames:v", "1", "-c:v", "libx264",
                    "-f", "null", "-"], check=True, timeout=20)
