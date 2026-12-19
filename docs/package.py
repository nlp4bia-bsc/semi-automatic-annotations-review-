"""Package an explicit allowlist. Do not copy databases, caches or audit files."""

from pathlib import Path
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
import hashlib

release = Path("release")
release.mkdir(exist_ok=True)
target = release / "DT4H-Offline.zip"
wheels = Path(".deps/wheels")
assert list(wheels.glob("lab-*.whl")) and list(wheels.glob("pip-*.whl"))
with ZipFile(target, "w", compression=ZIP_DEFLATED) as z:
    for name in (
        "app.py",
        "metrics.py",
        "imports.py",
        "exports.py",
        "study.py",
        "storage.py",
        "start.sh",
        "README.md",
    ):
        z.write(name, "DT4H/" + name)
    for f in [
        Path("dist/index.html"),
        Path("dist/DT4H-Guide.pdf"),
        *Path("dist/assets").glob("*.css"),
        *Path("dist/assets").glob("*.js"),
    ]:
        z.write(f, "DT4H/" + str(f))
    z.write("public/DT4H-Guide.pdf", "DT4H/DT4H-Guide.pdf")
    for f in [wheels / "SHA256SUMS", *sorted(wheels.glob("*.whl"))]:
        z.write(f, "DT4H/wheels/" + f.name, compress_type=ZIP_STORED)
with target.open("rb") as f:
    checksum = hashlib.file_digest(f, "sha256").hexdigest()
target.with_suffix(".zip.sha256").write_text(checksum + "  " + target.name + "\n")
print(target, target.stat().st_size)
