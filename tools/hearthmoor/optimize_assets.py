#!/usr/bin/env python3
"""Dedup identical Hearthmoor area assets into games/hearthmoor/shared/, meshopt-compress GLBs, then lossless-WebP large PNGs.

Referenced paths come from each area scene.json, its actors.json, and its trees.json.
Protected paths stay in areas/ and stay PNG (tests and game.js read them from disk).
"""
import hashlib
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
GAME = REPO / "games" / "hearthmoor"
AREAS = GAME / "areas"
SHARED = GAME / "shared"

SPECIAL = re.compile(r"^(https?:|data:|blob:|/|shared/)")
CATS = {"kit", "sprite", "trees", "gamefx", "spells", "particles", "palette"}
WEBP_MIN = 40_000


def rel_of(path: Path) -> str:
    return path.resolve().relative_to(GAME.resolve()).as_posix()


def is_protected(rel: str) -> bool:
    name = rel.rsplit("/", 1)[-1]
    if rel in {
        "areas/plaza/public/art/sprite/actors.json",
        "areas/plaza/public/art/sprite/actors.png",
        "areas/asgard/public/art/sprite/asvalk.png",
        "areas/asgard/public/art/sprite/asvalk.json",
        "areas/asgard/public/art/sprite/actors.json",
        "areas/ossuary2/public/art/sprite/boss_mordrath.png",
        "areas/ossuary2/public/art/sprite/boss_mordrath.json",
        "areas/ossuary2/public/art/sprite/actors.json",
        # burn_art.mjs reads this actors.json and requires the burnminis sheet to stay local
        "areas/niflheim/public/art/sprite/actors.json",
    }:
        return True
    if "/public/art/sprite/" in rel and name in {"burn_minis.png", "burn_minis.json", "dagna.png", "dagna_safe.png"}:
        return True
    if rel.startswith("areas/jotunheim/public/art/sprite/"):
        return True
    return False


def category_for(rel: str) -> str:
    parts = rel.split("/")
    if "art" in parts:
        i = parts.index("art")
        if i + 1 < len(parts) and parts[i + 1] in CATS:
            return parts[i + 1]
    return "misc"


def sha1_file(path: Path) -> str:
    h = hashlib.sha1()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def resolve_ref(base: Path, ref: str):
    if not isinstance(ref, str) or not ref:
        return None
    if ref.startswith("shared/"):
        return (GAME / ref).resolve()
    if SPECIAL.match(ref):
        return None
    return (base / ref).resolve()


def area_names():
    return sorted(p.parent.name for p in AREAS.glob("*/scene.json"))


class Ref:
    __slots__ = ("area", "json_file", "raw", "path")

    def __init__(self, area, json_file, raw, path):
        self.area = area
        self.json_file = json_file
        self.raw = raw
        self.path = path


def collect():
    """Every referenced asset in scene.json, actors.json (sheets + atlas image), and trees.json."""
    refs = []

    def add(area, json_file, base, raw):
        path = resolve_ref(base, raw)
        if path is None:
            return
        refs.append(Ref(area, json_file, raw, path))

    for area in area_names():
        area_dir = AREAS / area
        scene_path = area_dir / "scene.json"
        scene = _load(scene_path)
        for key in ("palette", "trees_meta"):
            if isinstance(scene.get(key), str):
                add(area, scene_path, area_dir, scene[key])
        for key in ("atlas", "particles", "spells", "gamefx"):
            block = scene.get(key)
            if isinstance(block, dict):
                for sub in ("json", "image"):
                    if isinstance(block.get(sub), str):
                        add(area, scene_path, area_dir, block[sub])
        for ob in scene.get("objects") or []:
            if isinstance(ob, dict) and isinstance(ob.get("glb"), str):
                add(area, scene_path, area_dir, ob["glb"])
        atlas = scene.get("atlas") if isinstance(scene.get("atlas"), dict) else {}
        actors_path = resolve_ref(area_dir, atlas.get("json")) if isinstance(atlas.get("json"), str) else None
        if actors_path and actors_path.is_file():
            actors = _load(actors_path)
            if isinstance(actors.get("image"), str):
                add(area, actors_path, actors_path.parent, actors["image"])
            for sheet in (actors.get("sheets") or {}).values():
                if not isinstance(sheet, dict):
                    continue
                for sub in ("json", "image"):
                    if isinstance(sheet.get(sub), str):
                        add(area, actors_path, actors_path.parent, sheet[sub])
        trees_raw = scene.get("trees_meta")
        trees_base_raw = scene.get("trees_base") or ""
        trees_path = resolve_ref(area_dir, trees_raw) if isinstance(trees_raw, str) else None
        trees_base = resolve_ref(area_dir, trees_base_raw) if isinstance(trees_base_raw, str) and trees_base_raw else None
        if trees_path and trees_path.is_file():
            trees = _load(trees_path)
            base = trees_base or trees_path.parent
            for spec in (trees.get("trees") or {}).values():
                if not isinstance(spec, dict):
                    continue
                for sub in ("trunk", "lowpoly"):
                    if isinstance(spec.get(sub), str) and spec[sub]:
                        add(area, trees_path, base, spec[sub])
                for card in spec.get("cards") or []:
                    if isinstance(card, dict) and isinstance(card.get("image"), str):
                        add(area, trees_path, base, card["image"])
    return refs


def _load(path: Path):
    import json
    return json.loads(path.read_text())


def atlas_rels(refs):
    """Game-relative paths of each area's atlas json (sheet paths resolve against its directory)."""
    out = set()
    for area in area_names():
        scene = _load(AREAS / area / "scene.json")
        atlas = scene.get("atlas") if isinstance(scene.get("atlas"), dict) else {}
        raw = atlas.get("json")
        if isinstance(raw, str):
            path = resolve_ref(AREAS / area, raw)
            if path is not None and path.is_file():
                try:
                    out.add(rel_of(path))
                except ValueError:
                    pass
    return out


def verify(refs=None):
    refs = collect() if refs is None else refs
    missing = []
    for ref in refs:
        if not ref.path.is_file():
            missing.append(f"{ref.area}: {ref.json_file.relative_to(GAME)} -> {ref.raw} ({ref.path})")
    if missing:
        print(f"UNRESOLVED REFERENCES ({len(missing)}):", file=sys.stderr)
        for line in missing[:40]:
            print(" ", line, file=sys.stderr)
        raise SystemExit(1)
    return refs


def apply_maps(per_file):
    for json_file, mapping in per_file.items():
        if not mapping:
            continue
        text = json_file.read_text()
        orig = text
        for old in sorted(mapping, key=len, reverse=True):
            new = mapping[old]
            if old == new:
                continue
            token = '"' + old + '"'
            n = text.count(token)
            if n == 0:
                raise SystemExit(f"expected {token} in {json_file}")
            text = text.replace(token, '"' + new + '"')
        if text != orig:
            json_file.write_text(text)


def prune_empty():
    for area in area_names():
        base = AREAS / area
        for dirpath, dirnames, filenames in os.walk(base, topdown=False):
            p = Path(dirpath)
            if p == base:
                continue
            try:
                if not any(p.iterdir()):
                    p.rmdir()
            except OSError:
                pass


def shared_dest(digest, basename, category, taken):
    for n in (8, 16, 40):
        rel = f"shared/{category}/{digest[:n]}_{basename}"
        prev = taken.get(rel)
        if prev is None or prev == digest:
            taken[rel] = digest
            return rel
    raise SystemExit(f"shared name collision for {basename}")


def plan_moves(groups, defer):
    """groups: digest -> list[Ref]. Returns (dest_by_digest, per_file replacements, delete_rels, create)."""
    taken = {}
    if SHARED.is_dir():
        for p in SHARED.rglob("*"):
            if p.is_file():
                taken[rel_of(p)] = sha1_file(p)
    dest_by_digest = {}
    per_file = defaultdict(dict)
    delete_rels = set()
    create = []  # (dest_rel, src_path)
    for digest, group in sorted(groups.items()):
        areas = {r.area for r in group}
        if len(areas) < 2:
            continue
        paths = {}
        for ref in group:
            try:
                r = rel_of(ref.path)
            except ValueError:
                continue
            paths.setdefault(r, ref.path)
        movable = []
        for ref in group:
            try:
                r = rel_of(ref.path)
            except ValueError:
                continue
            if is_protected(r) or r in defer:
                continue
            movable.append((ref, r))
        if not movable:
            continue
        existing_shared = sorted(r for r in paths if r.startswith("shared/"))
        if existing_shared and all(r.startswith("shared/") or is_protected(r) or r in defer for r in paths):
            # already collapsed (protected copies may remain)
            dest = existing_shared[0]
            if taken.get(dest) not in (None, digest):
                continue
            taken[dest] = digest
        elif existing_shared:
            dest = existing_shared[0]
            taken[dest] = digest
        else:
            sample = sorted(r for _, r in movable)[0]
            dest = shared_dest(digest, Path(sample).name, category_for(sample), taken)
            create.append((dest, paths[sample]))
        dest_by_digest[digest] = dest
        for ref, r in movable:
            if r == dest:
                continue
            prev = per_file[ref.json_file].get(ref.raw)
            if prev is not None and prev != dest:
                raise SystemExit(f"conflicting rewrite for {ref.raw} in {ref.json_file}: {prev} vs {dest}")
            per_file[ref.json_file][ref.raw] = dest
            delete_rels.add(r)
    return per_file, delete_rels, create


def group_refs(refs, hashes):
    groups = defaultdict(list)
    for ref in refs:
        digest = hashes.get(ref.path)
        if digest:
            groups[digest].append(ref)
    return groups


def hash_paths(refs):
    hashes = {}
    missing = []
    for ref in refs:
        if ref.path in hashes:
            continue
        if not ref.path.is_file():
            missing.append(str(ref.path))
            continue
        hashes[ref.path] = sha1_file(ref.path)
    if missing:
        print("missing before dedup:", file=sys.stderr)
        for m in missing[:20]:
            print(" ", m, file=sys.stderr)
        raise SystemExit(1)
    return hashes


def dedup():
    refs = collect()
    hashes = hash_paths(refs)
    defer = set()
    for ref in refs:
        try:
            r = rel_of(ref.path)
        except ValueError:
            continue
        if r.endswith("/trees.json"):
            defer.add(r)
    defer |= atlas_rels(refs)
    groups = group_refs(refs, hashes)
    per_file, delete_rels, create = plan_moves(groups, defer)
    created_bytes = 0
    for dest_rel, src in create:
        dest = GAME / dest_rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = src.read_bytes()
        dest.write_bytes(data)
        created_bytes += len(data)
    apply_maps(per_file)
    # trees.json (and any other deferred container) may now be identical across areas. Share those.
    refs2 = verify()
    hashes2 = hash_paths(refs2)
    tree_groups = defaultdict(list)
    for ref in refs2:
        try:
            r = rel_of(ref.path)
        except ValueError:
            continue
        if r.endswith("/trees.json") and not is_protected(r):
            tree_groups[hashes2[ref.path]].append(ref)
    per_file2, delete2, create2 = plan_moves(tree_groups, set())
    for dest_rel, src in create2:
        dest = GAME / dest_rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = src.read_bytes()
        dest.write_bytes(data)
        created_bytes += len(data)
    apply_maps(per_file2)
    delete_rels |= delete2
    refs3 = verify()
    live = set()
    for ref in refs3:
        try:
            live.add(rel_of(ref.path))
        except ValueError:
            pass
    removed_bytes = 0
    removed = 0
    for r in sorted(delete_rels):
        if r in live or r.startswith("shared/"):
            continue
        path = GAME / r
        if not path.is_file():
            continue
        removed_bytes += path.stat().st_size
        path.unlink()
        removed += 1
    prune_empty()
    saved = removed_bytes - created_bytes
    print(f"dedup: removed {removed} files, shared new {len(create) + len(create2)}, saved {saved} bytes ({saved / 1e6:.2f} MB)")
    verify()
    return saved


def convert_webp():
    refs = collect()
    # unique referenced pngs
    by_path = {}
    for ref in refs:
        if ref.path.suffix.lower() == ".png" and ref.path.is_file():
            by_path.setdefault(ref.path, []).append(ref)
    converted = []  # (path, new_path, refs)
    saved = 0
    checked = 0
    for path in sorted(by_path, key=lambda p: rel_of(p)):
        try:
            rel = rel_of(path)
        except ValueError:
            continue
        if is_protected(rel):
            continue
        size = path.stat().st_size
        if size < WEBP_MIN:
            continue
        checked += 1
        webp_path = path.with_suffix(".webp")
        try:
            with Image.open(path) as im:
                rgba = im.convert("RGBA").tobytes()
                im.save(webp_path, "WEBP", lossless=True, method=6)
            with Image.open(webp_path) as wim:
                wrgba = wim.convert("RGBA").tobytes()
        except Exception as exc:
            if webp_path.exists():
                webp_path.unlink()
            print(f"webp skip {rel}: {exc}", file=sys.stderr)
            continue
        wsize = webp_path.stat().st_size
        if wrgba != rgba or wsize >= size:
            webp_path.unlink()
            continue
        per_file = defaultdict(dict)
        for ref in by_path[path]:
            if not ref.raw.endswith(".png"):
                webp_path.unlink()
                raise SystemExit(f"png ref does not end with .png: {ref.raw} in {ref.json_file}")
            per_file[ref.json_file][ref.raw] = ref.raw[:-4] + ".webp"
        apply_maps(per_file)
        # sibling metadata next to an in-place conversion: "image": "<file>.png" -> "<file>.webp"
        for js in path.parent.glob("*.json"):
            try:
                if is_protected(rel_of(js)):
                    continue
            except ValueError:
                continue
            text = js.read_text()
            token = '"image": "' + path.name + '"'
            alt = '"image":"' + path.name + '"'
            if token not in text and alt not in text:
                continue
            text2 = text.replace(token, '"image": "' + webp_path.name + '"').replace(alt, '"image":"' + webp_path.name + '"')
            if text2 != text:
                js.write_text(text2)
        saved += size - wsize
        converted.append(path)
        if len(converted) % 25 == 0:
            print(f"webp progress {len(converted)} checked {checked} saved {saved / 1e6:.2f} MB")
    verify()
    for path in converted:
        if path.exists():
            path.unlink()
    prune_empty()
    verify()
    print(f"webp: converted {len(converted)} files, checked {checked}, saved {saved} bytes ({saved / 1e6:.2f} MB)")
    return saved


def compress():
    script = REPO / "tools" / "hearthmoor" / "compress_glbs.mjs"
    subprocess.run(["node", str(script), str(SHARED), str(AREAS)], check=True)


def main():
    dedup_saved = dedup()
    compress()
    webp_saved = convert_webp()
    print(f"optimize done: dedup saved {dedup_saved} bytes, webp saved {webp_saved} bytes")


if __name__ == "__main__":
    main()
