"""Reconstruct and verify the original WebLLM checkpoint without network access."""
import hashlib
from pathlib import Path

root = Path(__file__).resolve().parent
target = root / "params_shard_0.bin"
expected = {name: digest for digest, name in (
    line.split() for line in (root / "SHA256SUMS").read_text().splitlines()
)}

def verify(path, digest):
    value = hashlib.sha256()
    with path.open("rb") as src:
        for block in iter(lambda: src.read(1024 * 1024), b""):
            value.update(block)
    if value.hexdigest() != digest:
        raise ValueError("Invalid checkpoint file: " + path.name)

if not target.exists():
    temp = root / (target.name + ".tmp")
    with temp.open("wb") as out:
        for part in sorted(root.glob(target.name + ".part-*")):
            with part.open("rb") as src:
                for block in iter(lambda: src.read(1024 * 1024), b""):
                    out.write(block)
    verify(temp, expected[target.name])
    temp.replace(target)
for name, digest in expected.items():
    verify(root / name, digest)
print(f"Verified {len(expected)} files. The checkpoint is ready for WebLLM.")
