"""Build MolNest's isolated Windows x64 worker using Python 3.12 + NumPy 2.3.5.
Run with python -IB chem_bundle.py <rdkit-2026.9.1-cp312-cp312-win_amd64.whl>.
Only reads installed files and an offline wheel. Destination must not exist.
"""
import hashlib
import shutil
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

base = Path(sys.base_prefix)
lib = base / "Lib"
site = Path(sys.prefix) / "Lib" / "site-packages"
target = Path(__file__).with_name("chem-python")
wheel = Path(sys.argv[1])
if sys.version_info[:2] != (3, 12) or sys.platform != "win32":
    raise SystemExit("Expected CPython 3.12 x64 on Windows")
with wheel.open("rb") as src:
    if hashlib.file_digest(src, "sha256").hexdigest() != "fa4f8bed07bd6a49f71f49a579b99dc07cd45b9c66af8d5f133adb0a0876361e":
        raise SystemExit("Unexpected wheel, expected rdkit 2026.9.1 cp312 win_amd64")
target.mkdir()
for filename in ["python.exe", "python3.dll", "python312.dll", "vcruntime140.dll", "vcruntime140_1.dll", "LICENSE.txt"]:
    shutil.copyfile(base / filename, target / filename)
(target / "python312._pth").write_text("python312.zip\nDLLs\npackages\n", encoding="ascii")
(target / "DLLs").mkdir()
for name in ("_bz2", "_ctypes", "_decimal", "_elementtree", "_lzma", "_queue", "_socket", "_uuid",
             "pyexpat", "select", "unicodedata"):
    shutil.copyfile(base / "DLLs" / (name + ".pyd"), target / "DLLs" / (name + ".pyd"))
shutil.copyfile(base / "DLLs/libffi-8.dll", target / "DLLs/libffi-8.dll")
with ZipFile(target / "python312.zip", "w", ZIP_DEFLATED, compresslevel=1) as stdlib:
    for src in lib.glob("*.py"):
        stdlib.write(src, src.name)
    for folder in ("collections", "ctypes", "email", "encodings", "html", "importlib", "json", "logging",
                   "re", "tomllib", "unittest", "urllib", "xml", "zipfile"):
        for src in (lib / folder).rglob("*.py"):
            stdlib.write(src, src.relative_to(lib))

packages = target / "packages"
for folder in ("numpy", "numpy.libs", "numpy-2.3.5.dist-info"):
    shutil.copytree(site / folder, packages / folder,
                    ignore=shutil.ignore_patterns("tests", "__pycache__", "*.pyi", "*.pyc", "_pyinstaller",
                                                 "include", "doc", "f2py", "distutils", "RECORD"))
# Keep native libraries, the chemistry API modules used by chem.py, and licenses.
modules = {"__init__", "inchi", "rdinchi", "rdchem", "rdmolfiles", "rdmolops", "rdDistGeom",
           "rdForceFieldHelpers", "rdCIPLabeler", "rdMolDescriptors"}
with ZipFile(wheel) as archive:
    for item in archive.infolist():
        name = item.filename
        if (name.startswith(("rdkit.libs/", "rdkit/DataStructs/", "rdkit/ForceField/", "rdkit/Geometry/"))
                or name in {"rdkit/license.txt", "rdkit/__init__.py", "rdkit/rdBase.pyd", "rdkit/RDConfig.py",
                            "rdkit/RDPaths.py", "rdkit/RDLogger.py", "rdkit-2026.9.1.dist-info/LICENSE.md",
                            "rdkit-2026.9.1.dist-info/METADATA"}
                or (name.startswith("rdkit/Chem/") and name.count("/") == 2 and Path(name).stem in modules)):
            archive.extract(item, packages)

