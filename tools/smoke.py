"""End-to-end check using only locally generated media in a separate workspace."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import project as db
import encode
from runtime import verify


def clip(track, asset="", frames=48):
    return dict(id=db.uid(), track=track, asset=asset, at=0, len=frames, src=0, speed=1,
                x=0, y=0, zoom=100, rotation=0, alpha=100, gain=100, keys={},
                grade=db.basegrade.copy(), silence=False, fi=0, fo=0, text="婴儿达芬奇",
                color="#FFFFFF", size=8)


def main():
    verify()
    root = db.DB / "自测" / db.uid()
    db.DB = encode.DB = root
    db.MEDIA = encode.MEDIA = root / "导入"
    db.PREV = encode.PREV = root / "预览"
    db.OUT = encode.OUT = root / "导出"
    for folder in [db.MEDIA, db.PREV, db.OUT]:
        folder.mkdir(parents=True)
    db.boot()
    source = db.MEDIA / "测试画面.mp4"
    db.run([db.FF, "-nostdin", "-n", "-v", "error", "-f", "lavfi", "-i",
            "testsrc2=size=640x360:rate=24:duration=2", "-f", "lavfi", "-i",
            "sine=frequency=440:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-shortest", source])
    asset = db.ingest(source)
    item = db.assets()[asset]
    db.guard(item["wave"] and db.normal(item["strip"]).is_file(), "未生成波形或缩略图。")
    state = db.state()
    p = state["doc"]
    p["name"] = "两秒自测"
    p["items"] = [clip("V1", asset), clip("T1", frames=24)]
    db.save(p, state["pid"], state["rev"])
    saved = db.state(state["pid"])
    db.guard(saved["doc"] == p and saved["rev"] == 2, "重开工程时版本不一致。")
    dest = encode.export(saved["doc"], 540, mode="cpu")
    v, a = db.probe(dest)["streams"][:2]
    db.guard((v["width"], v["height"], v["nb_frames"], v["codec_name"], a["codec_name"])
             == (960, 540, 48, "h264", "aac"), "导出格式或帧数不符合预期。")
    db.guard(max(db.peaks(dest, 2), default=0) > 0, "未检出声音。")
    print("通过 · 导入、字幕、保存、重开、导出 48 帧及声音", dest)


if __name__ == "__main__":
    main()
