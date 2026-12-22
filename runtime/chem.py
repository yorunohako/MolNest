"""Single request, offline 3-D structure worker for MolNest."""
import json
import math
import os
import tempfile
import re
import sys
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET

from rdkit import Chem, rdBase
from rdkit.Chem import rdDistGeom, rdForceFieldHelpers as ff

WATER = Path(__file__).with_name("builtin") / "HOH.xsd"
ELEMENTS = {Chem.GetPeriodicTable().GetElementSymbol(i) for i in range(1, 119)}
BOND_TYPES = {1: "Single", 2: "Double", 3: "Triple"}


def integer(value, label, limit):
    if type(value) is not int or not 1 <= value <= limit:
        raise ValueError(f"{label}应为 1 到 {limit} 的整数")
    return value


def linear_chain(unit, count):
    ends = [a for a in unit.GetAtoms() if a.GetAtomicNum() == 0]
    if not ends and count == 1:
        return unit
    if (len(ends) != 2 or unit.GetNumAtoms() < 3
            or sorted(a.GetAtomMapNum() for a in ends) not in ([0, 0], [1, 2])
            or any(a.GetDegree() != 1 or a.GetBonds()[0].GetBondType() != Chem.BondType.SINGLE for a in ends)):
        raise ValueError("线性重复单元需要两个单键端点，例如 *CC(O)* 或 [*:1]CC(O)[*:2]")
    if (unit.GetNumAtoms() - 2) * count > 512:
        raise ValueError("分子过大，含氢最多 512 个原子")
    head, tail = [a.GetIdx() for a in sorted(ends, key=lambda a: a.GetAtomMapNum())]
    # Matching dummy labels join adjacent copies. Terminal dummies become H.
    chain = Chem.RWMol()
    for i in range(count):
        copy = Chem.Mol(unit)
        for idx, label in ((head, i), (tail, i + 1)):
            atom = copy.GetAtomWithIdx(idx)
            if label in (0, count):
                atom.SetAtomicNum(1)
                atom.SetAtomMapNum(0)
            else:
                atom.SetAtomMapNum(label)
        chain.InsertMol(copy)
    mol = Chem.molzip(chain) if count > 1 else chain.GetMol()
    Chem.SanitizeMol(mol)
    if len(Chem.GetMolFrags(mol)) != 1 or any(a.GetAtomicNum() == 0 for a in mol.GetAtoms()):
        raise ValueError("无法连接重复单元，请检查端点")
    return mol


def coordinates(mol, count, forcefield, warnings):
    single = mol.GetNumAtoms() == 1
    mode = "none" if single else forcefield
    if single:
        ids = [mol.AddConformer(Chem.Conformer(1))]
        if count > 1 or mode != forcefield:
            warnings.append("单原子只保存一个坐标，未进行力场优化或能量排序")
    else:
        settings = rdDistGeom.ETKDGv3()
        settings.randomSeed = 905
        settings.numThreads = 1
        settings.maxIterations = 100
        ids = list(rdDistGeom.EmbedMultipleConfs(mol, count, settings))
        if not ids:
            raise ValueError("ETKDGv3 未生成可用构象，请检查立体结构或缩短分子链")
        if len(ids) < count:
            warnings.append(f"生成了 {len(ids)}/{count} 个构象")
    if mode == "MMFF94":
        if not ff.MMFFHasAllMoleculeParams(mol):
            raise ValueError("MMFF94 缺少参数，请尝试 UFF 或关闭优化")
        results = ff.MMFFOptimizeMoleculeConfs(mol, numThreads=1, maxIters=1000)
    elif mode == "UFF":
        if not ff.UFFHasAllMoleculeParams(mol):
            raise ValueError("UFF 缺少参数，请关闭优化或更换力场")
        results = ff.UFFOptimizeMoleculeConfs(mol, numThreads=1, maxIters=1000)
    else:
        results = [(None, None)] * len(ids)
        if not single and count > 1:
            warnings.append("未进行优化或能量排序")

    candidates, positions, usable = [], [], []
    for number, (idx, (status, energy)) in enumerate(zip(ids, results, strict=True), 1):
        conf = mol.GetConformer(idx)
        xyz = [tuple(conf.GetAtomPosition(i)) for i in range(mol.GetNumAtoms())]
        valid = all(math.isfinite(x) for point in xyz for x in point)
        if not valid or (mode != "none" and (status not in (0, 1) or not math.isfinite(energy))):
            state, energy, xyz = "failed", None, None
        elif mode == "none":
            state = "unoptimized"
            usable.append((0, 0, number))
        else:
            state = "unconverged" if status else "converged"
            usable.append((status, energy, number))
        candidates.append({"id": number, "status": state, "energy": energy})
        positions.append(xyz)
    if not usable:
        raise ValueError("没有有效的构象坐标" if mode == "none" else f"{mode} 无法计算构象能量")
    if len(usable) < len(ids):
        warnings.append(f"已排除 {len(ids) - len(usable)} 个坐标或能量无效的构象")
    status, _, number = min(usable)
    if single:
        reason = "单原子仅有一个位置，无需进行构象筛选"
    elif mode == "none":
        reason = "未预优化，自动选取首个有效构象"
    elif status:
        reason = "没有已收敛构象，自动选取有效能量最低的未收敛构象"
    else:
        reason = "优先选取已收敛构象中能量最低者，同能量时取首个"
    report = {
        "rdkit": rdBase.rdkitVersion, "method": "singleAtom" if single else "ETKDGv3",
        "requestedOptimization": forcefield, "optimization": mode,
        "requested": count, "generated": len(ids), "usable": len(usable),
        "converged": sum(c["status"] == "converged" for c in candidates),
        "energyUnit": None if mode == "none" else "kcal/mol", "candidates": candidates,
        "automaticId": number, "selectedId": number, "selection": "auto", "reason": reason,
        "seed": None if single else settings.randomSeed, "maxIters": None if mode == "none" else 1000,
        "warnings": warnings,
    }
    return report, positions


def build(params, warnings):
    smiles = params["smiles"].strip()
    count = integer(params.get("conformers", 1), "构象数", 100)
    repeat = integer(params.get("repeat", 1), "重复次数", 100)
    mode = params.get("optimization", "MMFF94")
    if mode not in ("MMFF94", "UFF", "none"):
        raise ValueError("请选择 MMFF94、UFF 或不优化")
    if not smiles or len(smiles) > 4096 or not re.fullmatch(r"[!-~]+", smiles):
        raise ValueError("请填写单个 SMILES，最多 4096 字符，不能包含空白")
    options = Chem.SmilesParserParams()
    options.parseName = False
    options.allowCXSMILES = False
    unit = Chem.MolFromSmiles(smiles, options)
    if unit is None or not unit.GetNumAtoms():
        raise ValueError("无法解析 SMILES，请检查括号、键和原子价态")
    if len(Chem.GetMolFrags(unit)) != 1:
        raise ValueError("请将不相连的分子或离子分别建立为独立组分")
    if any(a.GetIsotope() for a in unit.GetAtoms()):
        raise ValueError("目前不支持保存同位素标记")
    mol = Chem.AddHs(linear_chain(unit, repeat))
    if mol.GetNumAtoms() > 512:
        raise ValueError("分子过大，含氢最多 512 个原子")
    report, positions = coordinates(mol, count, mode, warnings)
    Chem.Kekulize(mol, clearAromaticFlags=True)
    atoms = [(a.GetSymbol(), a.GetFormalCharge()) for a in mol.GetAtoms()]
    bonds = []
    for bond in mol.GetBonds():
        if bond.GetBondType() not in (Chem.BondType.SINGLE, Chem.BondType.DOUBLE, Chem.BondType.TRIPLE):
            raise ValueError("当前 XSD 导出仅支持单键、双键、三键及可凯库勒化的芳香键")
        bonds.append((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx(), int(bond.GetBondTypeAsDouble())))
    report.update(smiles=smiles, repeat=repeat)
    return report, {"atoms": atoms, "bonds": bonds, "positions": positions}


def read_pdb(path, warnings):
    if not path.is_absolute() or path.suffix.lower() != ".pdb" or ":" in path.name or not path.is_file():
        raise ValueError("请选择有效的 PDB 文件")
    if path.stat().st_size > 32 * 1024 * 1024:
        raise ValueError("PDB 文件大小上限为 32 MB")
    atoms, serials, directed = [], {}, Counter()
    inferred_element = False
    models = 0
    with path.open("rt", encoding="utf-8-sig", errors="replace") as source:
        for n, line in enumerate(source, 1):
            record = line[:6].strip()
            if record == "MODEL":
                models += 1
                if models > 1:
                    raise ValueError("请先从多模型 PDB 中选择一个模型")
            elif record == "CRYST1":
                warnings.append("仅保留笛卡尔坐标，未导入 CRYST1 周期晶胞")
            elif record in ("ATOM", "HETATM"):
                if line[16:17].strip():
                    raise ValueError(f"PDB 第 {n} 行有备选位置，请先选择一个构象")
                try:
                    serial = int(line[6:11])
                    xyz = tuple(float(line[i:i+8]) for i in (30, 38, 46))
                except ValueError:
                    raise ValueError(f"PDB 第 {n} 行的原子编号或坐标有误")
                if serial in serials or serial < 1:
                    raise ValueError(f"PDB 第 {n} 行的原子编号重复或无效")
                element = line[76:78].strip().capitalize()
                if not element:
                    inferred_element = True
                    name = line[12:16]
                    element = (name[1:2] if name[:1] == " " or name[:1].isdigit()
                               else re.sub("[^A-Za-z]", "", name[:2])).capitalize()
                if element not in ELEMENTS:
                    raise ValueError(f"PDB 第 {n} 行缺少明确的元素信息，请填写第 77–78 列")
                charge = line[78:80].strip()
                if charge and not re.fullmatch(r"\d[+-]", charge):
                    raise ValueError(f"PDB 第 {n} 行的形式电荷应为 1+、2- 等格式")
                serials[serial] = len(atoms)
                atoms.append((element, int(charge[::-1]) if charge else 0, xyz))
            elif record == "CONECT":
                try:
                    serial = int(line[6:11])
                    for i in (11, 16, 21, 26):
                        if line[i:i+5].strip():
                            directed[serial, int(line[i:i+5])] += 1
                except ValueError:
                    raise ValueError(f"PDB 第 {n} 行的 CONECT 编号无效")
    if not atoms:
        raise ValueError("PDB 文件中找不到 ATOM 或 HETATM 记录")
    bonds = []
    for a, b in sorted({tuple(sorted(pair)) for pair in directed}):
        order = max(directed[a, b], directed[b, a])
        if a == b or a not in serials or b not in serials or order not in BOND_TYPES:
            raise ValueError(f"PDB 键表无效，请检查 CONECT {a} {b}")
        bonds.append((serials[a], serials[b], order))
    if inferred_element:
        warnings.append("部分元素由 PDB 原子名推断，请检查元素和电荷")
    if not bonds and len(atoms) > 1:
        warnings.append("PDB 没有 CONECT 键表，已保存无键坐标，使用前请补全化学键")
    else:
        warnings.append("仅转换 PDB 明示的原子、形式电荷和 CONECT 键，未补氢或推断缺失的键")
    return atoms, bonds


def write_xsd(path, atoms, bonds):
    # Reuse only the standard nonperiodic XSD property declarations.
    tree = ET.parse(WATER)
    root = tree.getroot().find("AtomisticTreeRoot")
    root[:] = root.findall("Property")
    root.set("NumChildren", str(len(atoms) + len(bonds)))
    links = [[] for _ in atoms]
    start = len(atoms) + 2
    for idx, (a, b, _) in enumerate(bonds, start):
        links[a].append(str(idx))
        links[b].append(str(idx))
    for i, (symbol, charge, xyz) in enumerate(atoms):
        if not all(math.isfinite(x) for x in xyz):
            raise ValueError(f"第 {i+1} 个原子的坐标无效")
        atom = ET.SubElement(root, "Atom3d", ID=str(i+2), Name=f"{symbol}{i+1}", Components=symbol,
                             XYZ=",".join(map(str, xyz)), FormalCharge=f"{charge}/1", DisplayStyle="Ball and Stick")
        if links[i]:
            atom.set("Connections", ",".join(links[i]))
    for idx, (a, b, order) in enumerate(bonds, start):
        bond = ET.SubElement(root, "Bond", ID=str(idx), Connects=f"{a+2},{b+2}")
        if order != 1:
            bond.set("Type", BOND_TYPES[order])
    # Publish only complete structures and never replace a file from another request.
    pending = tempfile.NamedTemporaryFile(dir=path.parent, prefix=".molnest-", suffix=".tmp", delete=False)
    try:
        with pending:
            tree.write(pending, encoding="utf-8", xml_declaration=True)
        if os.name == "nt":
            os.rename(pending.name, path)  # Windows rejects an existing target.
        else:
            os.link(pending.name, path)
    finally:
        Path(pending.name).unlink(missing_ok=True)


def run(method, params):
    if method == "chemStatus":
        ET.parse(WATER)
        return {"available": True, "rdkit": rdBase.rdkitVersion}
    output = Path(params["outputPath"])
    if not output.is_absolute() or output.suffix.lower() != ".xsd" or ":" in output.name:
        raise ValueError("请提供 XSD 输出文件的绝对路径")
    if output.exists():
        raise ValueError("输出文件已存在，请更换名称")
    warnings = []
    result = {}
    if method == "buildMolecule":
        report, ensemble = build(params, warnings)
    elif method == "saveConformer":
        report, ensemble = params["report"], params["ensemble"]
        number = integer(params["id"], "构象编号", len(report["candidates"]))
        if report["candidates"][number - 1]["status"] == "failed":
            raise ValueError("该构象无有效结果，无法另存")
        report.update(selectedId=number, selection="manual")
        warnings = list(report["warnings"])
    elif method == "convertPdb":
        atoms, bonds = read_pdb(Path(params["inputPath"]), warnings)
    else:
        raise ValueError("未知建模操作")
    if method != "convertPdb":
        selected = report["selectedId"] - 1
        if report["candidates"][selected]["status"] == "unconverged":
            warnings.append(f"{report['optimization']} 优化 1000 步后仍未收敛，结构仅供初步建模")
        xyz = ensemble["positions"][selected]
        atoms = [(s, q, point) for (s, q), point in zip(ensemble["atoms"], xyz, strict=True)]
        bonds = ensemble["bonds"]
        result["build"] = report
        if method == "buildMolecule" and params.get("includeEnsemble"):
            result["ensemble"] = ensemble
    write_xsd(output, atoms, bonds)
    counts = Counter(atom[0] for atom in atoms)
    keys = sorted(counts, key=lambda k: ({"C": 0, "H": 1}.get(k, 2) if "C" in counts else 0, k))
    formula = "".join(k + (str(counts[k]) if counts[k] > 1 else "") for k in keys)
    result.update(atomCount=len(atoms), formula=formula, charge=sum(a[1] for a in atoms))
    if warnings:
        result["warning"] = "。".join(dict.fromkeys(warnings))
    return result


if __name__ == "__main__":
    try:
        response = run(**json.load(sys.stdin))
    except Exception as error:
        response = {"error": str(error) or type(error).__name__}
    print(json.dumps(response))

