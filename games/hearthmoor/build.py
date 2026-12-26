"""Build Hearthmoor: assemble the three area specs with the hd2d tools, copy the runtime once, prune each area to
the files its scene.json uses, draw the HUD item icons + app icons, write the service-worker file list, zip.

    python3 games/hearthmoor/build.py [--no-zip]
"""
import argparse
import hashlib
import os
import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

GAME = Path(__file__).resolve().parent
SUITE = GAME.parents[1]
sys.path.insert(0, str(SUITE))
from PIL import Image  # noqa: E402

from hd2d_common import load_biome  # noqa: E402

AREAS = ["plaza", "lane", "mossglen", "hollows", "rift", "vanaheim", "ravenhold", "bifrost", "temple", "rotwood", "verdant", "forge",
         "alfheim", "lumen_court", "wispwood", "prismvault",
         "svartalfheim", "forge_hall", "glowmines", "clockdeep", "clockdeep2",
         "vh_village", "vh_garden"]   # [VANAHEIM] Stage B: Mossbrook village + the Thorngarden (vanaheim kit reuse; tools/hearthmoor/vh_art.py adds the realm sheets)   # [ALFHEIM] Lumenvale (Glimmer Steps, Lumen Court, Wispwood) + the Prism Vault
# [JOTUNHEIM] the realm's areas join the build only once their specs exist (hold until art/jotunheim/READY.txt): no spec, no change
AREAS += [a for a in ("jotunheim", "jt_hall", "rimecaves", "barrow", "barrow2") if (Path(__file__).resolve().parent / "areas" / "src" / f"{a}.json").exists()]
# [MUSPELHEIM] the realm's areas join the build only once the art pack is ready (staging art/muspelheim/READY.txt) and their specs exist: no READY.txt, no change.
# HM_MUSP_SKELETON=1 lets a QA run include the skeleton specs without the pack (private build dir only: never commit that output).
if os.environ.get("HM_MUSP_SKELETON") or Path("/workspace/hearthmoor-staging/art/muspelheim/READY.txt").exists():
    AREAS += [a for a in ("muspelheim", "mp_hall", "lavafalls", "caldera", "caldera2") if (Path(__file__).resolve().parent / "areas" / "src" / f"{a}.json").exists()]
# [NIFLHEIM] the realm's areas join the build only once the art pack is ready (staging art/niflheim/READY.txt) and their specs exist: no READY.txt, no change.
# HM_NIFL_SKELETON=1 lets a QA run include the skeleton specs without the pack (private build dir only: never commit that output).
if os.environ.get("HM_NIFL_SKELETON") or Path("/workspace/hearthmoor-staging/art/niflheim/READY.txt").exists():
    AREAS += [a for a in ("niflheim", "nf_home", "iceglow", "frozenspire", "frozenspire2", "frozen_rift") if (Path(__file__).resolve().parent / "areas" / "src" / f"{a}.json").exists()]
# [ASGARD] the realm's areas join the build only once the art pack is ready (staging art/asgard/READY.txt) and their specs exist: no READY.txt, no change.
if Path("/workspace/hearthmoor-staging/art/asgard/READY.txt").exists():
    AREAS += [a for a in ("asgard", "gs_hall", "gs_temple", "reliquary", "reliquary2") if (Path(__file__).resolve().parent / "areas" / "src" / f"{a}.json").exists()]
# [HELHEIM] the realm's areas join the build only once the art pack is ready (staging art/helheim/READY.txt) and their specs exist: no READY.txt, no change.
if Path("/workspace/hearthmoor-staging/art/helheim/READY.txt").exists():
    AREAS += [a for a in ("helheim", "hh_shore", "hh_archive", "ossuary", "ossuary2") if (Path(__file__).resolve().parent / "areas" / "src" / f"{a}.json").exists()]
TMP = Path(os.environ.get("HM_BUILD_TMP", "/tmp/hearthmoor_build"))   # [ALFHEIM] private build dir per worker


def sh(*a):
    subprocess.run([str(x) for x in a], check=True)


def assemble(areas=AREAS):
    for a in areas:
        out = TMP / a
        if out.exists():
            shutil.rmtree(out)
        sh(SUITE / "bin" / "hd2d", "assemble", GAME / "areas" / "src" / f"{a}.json", "--out", out, "--no-zip")


def used_files(scene, root):
    """every asset path the runtime will fetch for this scene"""
    keep = {"scene.json"}
    keep.add(scene["palette"])
    for k in ("atlas", "particles", "spells", "gamefx"):
        if scene.get(k):
            keep.add(scene[k]["image"]); keep.add(scene[k]["json"])
    if scene.get("atlas"):   # boss sheets next to the actor atlas (meta.sheets)
        am = json.loads((root / scene["atlas"]["json"]).read_text())
        d = scene["atlas"]["json"].rsplit("/", 1)[0] + "/"
        for sh in am.get("sheets", {}).values():
            keep.add(d + sh["image"]); keep.add(d + sh["json"])
    for o in scene["objects"]:
        keep.add(o["glb"])
    if scene.get("trees_meta"):
        keep.add(scene["trees_meta"])
        meta = json.loads((root / scene["trees_meta"]).read_text())
        names = {t["tree"] for t in scene.get("trees", [])}
        for n, t in meta["trees"].items():
            if n in names:
                for v in t.values():
                    if isinstance(v, str) and v.endswith((".glb", ".png")):
                        keep.add(scene["trees_base"] + v)
                    if isinstance(v, dict):
                        for w in v.values():
                            if isinstance(w, str) and w.endswith((".glb", ".png")):
                                keep.add(scene["trees_base"] + w)
                    if isinstance(v, list):
                        for w in v:
                            if isinstance(w, str) and w.endswith((".glb", ".png")):
                                keep.add(scene["trees_base"] + w)
    # textures referenced by the glbs live inside them; texel pngs are kept for the kit (small)
    for p in (root / "public/art/texel").rglob("*.png"):
        keep.add(str(p.relative_to(root)))
    return keep


def copy_areas(areas=AREAS):
    for d in ("engine", "vendor"):
        if (GAME / d).exists():
            shutil.rmtree(GAME / d)
        # always the suite's current runtime (not the assemble output, which is stale with --skip-assemble)
        shutil.copytree(SUITE / "tools/runtime/web" / d, GAME / d, ignore=shutil.ignore_patterns("__pycache__"))
    for a in areas:
        src, dst = TMP / a, GAME / "areas" / a
        if dst.exists():
            shutil.rmtree(dst)
        scene = json.loads((src / "scene.json").read_text())
        keep = used_files(scene, src)
        missing = []
        for rel in sorted(keep):
            s = src / rel
            if not s.exists():
                missing.append(rel); continue
            (dst / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(s, dst / rel)
        # keep the tree folder whole if the meta points at files we did not resolve
        if (src / "public/art/trees").exists():
            shutil.copytree(src / "public/art/trees", dst / "public/art/trees", dirs_exist_ok=True)
        size = sum(f.stat().st_size for f in dst.rglob("*") if f.is_file())
        print(f"area {a}: {len(keep)} files, {size / 1e6:.1f} MB" + (f", missing {missing}" if missing else ""))


# ------------------------------------------------------------------ pets (Stage 6 part 2): one shared pet sheet in every area
# The pet art (art/pets/, from the Hearthmoor Art bot; pets.png is the NEON variant Bill approved 2026-10-05) follows
# the hero everywhere, so every area gets: the pet sheet next to its actor atlas (meta.sheets.pets + stub roles, the
# boss-sheet mechanism), the pet aura / pool effects appended under its spells atlas, and the pet particles appended
# under its particles atlas. Idempotent: a re-run strips the previous pet rows first (`pets_from` remembers the cut).
PET_ROLES = ("pet_wisp", "pet_moth", "pet_fox", "pet_mosspup", "pet_tick")
TICK = GAME / "art" / "svartalfheim" / "tick"   # [SVARTALFHEIM] Tick the clockwork owl: own 240x128 sheet (NEON primary) + 3 fx rows stacked under pets_fx


def _recell48(png, meta, tmp):
    """[VANAHEIM] vh_fx is drawn on 24 px cells but joins a 48 px gamefx atlas, and the engine reads every frame as
    row * cell (one cell size per atlas). Same fix as _critters48: re-seat each frame 1:1 (no scaling, never upscaled,
    same texel density) in a 48 px cell, horizontally centred; billboards stand on the cell floor, decals stay centred.
    Pivots move with the pixels. Without this, rows 23-24 fell past the sheet (empty crops) and 21-22 read wrong pixels."""
    m = json.loads(json.dumps(meta)); c = m["cell"]; C = 48
    if c == C:
        return png, m
    src = Image.open(png).convert("RGBA")
    fx = m["effects"]
    rows = max(v["row"] for v in fx.values()) + 1; cols = max(v["frames"] for v in fx.values())
    out = Image.new("RGBA", (cols * C, rows * C), (0, 0, 0, 0))
    for v in fx.values():
        ox = (C - c) // 2; oy = (C - c) // 2 if v.get("kind") == "decal" else C - c
        for i in range(v["frames"]):
            out.paste(src.crop((i * c, v["row"] * c, (i + 1) * c, (v["row"] + 1) * c)), (i * C + ox, v["row"] * C + oy))
        v["pivot"] = [v["pivot"][0] + ox, v["pivot"][1] + oy]
    out.save(tmp)
    return tmp, {**m, "cell": C, "size": [out.size[0], out.size[1]]}


def _append_atlas(img_path, meta, add_img, add_meta, key, rows_key=None, mark="pets_from"):
    base = Image.open(img_path).convert("RGBA")
    h0 = meta.get(mark, base.size[1])
    base = base.crop((0, 0, base.size[0], h0))
    add = Image.open(add_img).convert("RGBA")
    out = Image.new("RGBA", (max(base.size[0], add.size[0]), h0 + add.size[1]), (0, 0, 0, 0))
    out.paste(base, (0, 0)); out.paste(add, (0, h0))
    out.save(img_path)
    cell = meta["cell"]; row0 = h0 // cell
    items = meta[key]
    for k in list(items):
        if k in add_meta[key]:
            del items[k]
    for k, v in add_meta[key].items():
        v = json.loads(json.dumps(v)); v["row"] = v["row"] + row0
        for f in v.get("frame_list", []):
            f["y"] += h0
        items[k] = v
    if rows_key:
        meta[rows_key] = [r for r in meta[rows_key] if r not in add_meta[rows_key]][:row0] + list(add_meta[rows_key])
    meta[mark] = h0
    meta["size"] = [out.size[0], out.size[1]]
    return meta


# prismvault: pet_aura_moth's dust strip reads as sparse over the vault's dark floor (uniform 0.85 < 0.97); same call as spore_motes / faceless_gaze
PET_FX_SKIP = {"prismvault": {"pet_aura_moth"}}


def install_pets(areas=AREAS):
    P = GAME / "art" / "pets"
    pm = json.loads((P / "pets.json").read_text())
    fxm = json.loads((P / "pets_fx.json").read_text())
    ptm = json.loads((P / "pets_particles.json").read_text())
    tm = json.loads((TICK / "tick.json").read_text())
    tfx = json.loads((TICK / "tick_fx.json").read_text())
    fx_img = P / "pets_fx.png"
    if tfx:   # stack Tick's fx strip under the shared pet fx, so one appended block carries both
        base = Image.open(P / "pets_fx.png").convert("RGBA"); add = Image.open(TICK / "tick_fx.png").convert("RGBA")
        comb = Image.new("RGBA", (max(base.size[0], add.size[0]), base.size[1] + add.size[1]), (0, 0, 0, 0)); comb.paste(base, (0, 0)); comb.paste(add, (0, base.size[1]))
        TMP.mkdir(parents=True, exist_ok=True); fx_img = TMP / "pets_fx_tick.png"; comb.save(fx_img)
        row0, y0 = base.size[1] // fxm["cell"], base.size[1]
        fxm = json.loads(json.dumps(fxm))
        for k, v in tfx["effects"].items():
            v = json.loads(json.dumps(v)); v["row"] += row0
            for f in v.get("frame_list", []):
                f["y"] += y0
            fxm["effects"][k] = v
    for a in areas:
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        shutil.copy2(P / "pets.png", sp.parent / "pets.png")
        (sp.parent / "pets.json").write_text(json.dumps(pm, indent=1))
        am.setdefault("sheets", {})["pets"] = {"json": "pets.json", "image": "pets.png"}
        for r in PET_ROLES:
            if r == "pet_tick":   # Tick rides its own sheet (tick_neon.png is the primary look; tick.png is the palette-safe fallback)
                shutil.copy2(TICK / "tick_neon.png", sp.parent / "tick.png")
                (sp.parent / "tick.json").write_text(json.dumps(tm, indent=1))
                am["sheets"]["tick"] = {"json": "tick.json", "image": "tick.png"}
                am["roles"][r] = {"sheet": "tick", "row": tm["roles"][r]["row"], "kind": "creature", "pet": True, "anims": ["idle", "walk", "follow"]}
                continue
            am["roles"][r] = {"sheet": "pets", "row": pm["roles"][r]["row"], "kind": "creature", "pet": True, "anims": ["idle", "walk", "follow"]}
        sp.write_text(json.dumps(am, indent=1))
        for k, add_img, add_meta, key, rows in (("spells", fx_img, fxm, "effects", None),
                                                 ("particles", P / "pets_particles.png", ptm, "presets", "rows")):
            jp = root / scene[k]["json"]; ip = root / scene[k]["image"]
            if k == "spells" and a in PET_FX_SKIP:   # sparse strip stays out of this area's atlas (check-scene effects_sharp); the pet keeps its dust particles
                add_meta = {**add_meta, key: {n: v for n, v in add_meta[key].items() if n not in PET_FX_SKIP[a]}}
            m = _append_atlas(ip, json.loads(jp.read_text()), add_img, add_meta, key, rows)
            jp.write_text(json.dumps(m, indent=1))
    print(f"pets: sheet + {len(fxm['effects'])} effects + {len(ptm['presets'])} particle presets in {len(areas)} areas")


INKLING = GAME / "art" / "helheim" / "sprite"   # [HELHEIM] Inkling the gloam raven (story 9.5): its own small sheet (hh_inkling, row 'inkling')


def install_inkling_pet(areas=AREAS):
    """[HELHEIM] Inkling joins the pets: the hh_inkling sheet (same files hel_art.py gives the Helheim areas as 'hhinkling')
    and role pet_inkling in every area's actors.json. Additive and idempotent; it runs after the tracked restore, so the
    tracked tree carries it (a second build is a no-op)."""
    im = json.loads((INKLING / "hh_inkling.json").read_text())
    row = im["roles"]["inkling"]["row"]
    n = 0
    for a in areas:
        root = GAME / "areas" / a
        if not (root / "scene.json").is_file():
            continue
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        role = {"sheet": "hhinkling", "row": row, "kind": "creature", "pet": True, "anims": ["idle", "walk", "follow"]}
        png, js = sp.parent / "hhinkling.png", sp.parent / "hhinkling.json"
        if not png.is_file() or png.read_bytes() != (INKLING / "hh_inkling.png").read_bytes():
            shutil.copy2(INKLING / "hh_inkling.png", png)
        if not js.is_file():
            js.write_text(json.dumps(im, indent=1))
        if am.get("roles", {}).get("pet_inkling") == role and am.get("sheets", {}).get("hhinkling"):
            continue
        am.setdefault("sheets", {})["hhinkling"] = {"json": "hhinkling.json", "image": "hhinkling.png"}
        am.setdefault("roles", {})["pet_inkling"] = role
        sp.write_text(json.dumps(am, indent=1)); n += 1
    print(f"inkling pet: role pet_inkling added in {n} of {len(areas)} areas")


# Bloomtide keeps art/minigames/bloomtide/liss_vh_idle.png for the minigame. Village Liss is Stage C v2.
STAGE_C = GAME / "art" / "vanaheim" / "stage_c"
# copy_areas() deletes the area tree. Hollis and the sprout sheets are not in the tracked restore, so this
# pass (after restore) puts them back. mb_kid stays role mb_sprout if a generator wrote the old seer role.
STAGE_C_CAST = (
    ("lissvh", "liss_vh_v2.png", "liss_vh_v2.json", "liss_vh", "human"),
    ("hollis", "hollis.png", "hollis.json", "hollis", "creature"),
    ("mb_sprout", "mb_sprout.png", "mb_sprout.json", "mb_sprout", "human"),
)
HOLLIS_ACTOR = {"id": "hollis", "role": "hollis", "name": "Hollis", "pos": [-1.2, 1.4], "facing": "down", "behavior": "idle", "talkable": False}
MB_KID_ACTOR = {"id": "mb_kid", "role": "mb_sprout", "name": "Mossbrook sprout", "pos": [0.8, 4.2], "facing": "left", "behavior": "wander", "talkable": True, "say": ["I tied a hex-knot! Don't tell."]}


def _stage_c_meta(src_json, image_name, role_name):
    meta = json.loads(Path(src_json).read_text())
    meta["image"] = image_name
    roles = meta.setdefault("roles", {})
    if role_name not in roles and len(roles) == 1:
        roles[role_name] = roles.pop(next(iter(roles)))
    return meta


def _stage_c_role(sheet, meta, role_name, kind):
    rd = meta["roles"][role_name]
    anims = [a for a in rd.get("anims", []) if a in ("idle", "walk")] or ["idle"]
    return {"sheet": sheet, "row": rd["row"], "kind": kind, "enemy": False, "frame": meta["frame"], "anims": anims}


def _keep_stage_c_cast(scene):
    """mb_kid role mb_sprout, and the night frog, if a rebuild dropped either."""
    changed = False
    actors = scene.setdefault("actors", [])
    kid = next((ac for ac in actors if ac.get("id") == "mb_kid"), None)
    if kid is None:
        actors.append(json.loads(json.dumps(MB_KID_ACTOR))); changed = True
    elif kid.get("role") != "mb_sprout":
        kid["role"] = "mb_sprout"; changed = True
    frog = next((ac for ac in actors if ac.get("id") == "hollis"), None)
    if frog is None:
        actors.append(json.loads(json.dumps(HOLLIS_ACTOR))); changed = True
    else:
        if frog.get("role") != "hollis":
            frog["role"] = "hollis"; changed = True
        if frog.get("talkable") is not False:
            frog["talkable"] = False; changed = True
    return changed


def install_liss_vh(areas=AREAS):
    """[VANAHEIM C] nymph_vh keeps sheet lissvh from art/vanaheim/stage_c/liss_vh_v2.png (not the Bloomtide idle).
    The same pass puts hollis and mb_sprout back when copy_areas wiped those sheets, and keeps mb_kid on mb_sprout."""
    if not STAGE_C.is_dir():
        print("liss_vh: no stage_c art pack"); return
    n = 0
    for a in areas:
        root = GAME / "areas" / a
        if a != "vh_village" or not (root / "scene.json").is_file():
            continue
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        atlas_changed = False
        for sheet, png_name, json_name, role_name, kind in STAGE_C_CAST:
            src_png, src_json = STAGE_C / png_name, STAGE_C / json_name
            if not src_json.is_file():
                continue
            meta = _stage_c_meta(src_json, f"{sheet}.png", role_name)
            role = _stage_c_role(sheet, meta, role_name, kind)
            png, js = sp.parent / f"{sheet}.png", sp.parent / f"{sheet}.json"
            if src_png.is_file() and (not png.is_file() or png.read_bytes() != src_png.read_bytes()):
                shutil.copy2(src_png, png); n += 1
            if not js.is_file() or json.loads(js.read_text()) != meta:
                js.write_text(json.dumps(meta, indent=1)); n += 1
            ref = {"json": f"{sheet}.json", "image": f"{sheet}.png"}
            if am.get("sheets", {}).get(sheet) != ref or am.get("roles", {}).get(role_name) != role:
                am.setdefault("sheets", {})[sheet] = ref
                am.setdefault("roles", {})[role_name] = role
                atlas_changed = True
        if atlas_changed:
            sp.write_text(json.dumps(am, indent=1)); n += 1
        changed = _keep_stage_c_cast(scene)
        for ac in scene.get("actors", []):
            if ac.get("id") == "nymph_vh" and ac.get("role") != "liss_vh":
                ac["role"] = "liss_vh"; changed = True
        if changed:
            (root / "scene.json").write_text(json.dumps(scene, indent=1)); n += 1
    print(f"liss_vh: {n} file updates")


BURN_MINI_AREAS = ("niflheim",)   # [BURN] frost minis: Mistmere only, the frost area with no rare of its own (iceglow / rimecaves keep their own daily rares). frozen_rift is a boss arena and stays out.


def install_burn_minis(areas=AREAS):
    """[BURN] burn_minis.png/.json (byte copy of art/burn/) plus roles mini_shard_hound / mini_frost_moth on sheet
    burnminis. Runs after the tracked restore, like the inkling pet, so a rebuild keeps the sheet. The art json is
    copied, never rewritten."""
    src_png, src_js = GAME / "art" / "burn" / "burn_minis.png", GAME / "art" / "burn" / "burn_minis.json"
    if not src_png.is_file() or not src_js.is_file():
        return
    im = json.loads(src_js.read_text())
    roles = {
        "mini_shard_hound": {"sheet": "burnminis", "row": im["roles"]["mini_shard_hound"]["row"], "kind": "enemy", "anims": ["idle", "walk"], "enemy": True},
        "mini_frost_moth": {"sheet": "burnminis", "row": im["roles"]["mini_frost_moth"]["row"], "kind": "enemy", "anims": ["idle", "walk"], "enemy": True},
    }
    sheet = {"json": "burn_minis.json", "image": "burn_minis.png"}
    n = 0
    for a in areas:
        if a not in BURN_MINI_AREAS:
            continue
        root = GAME / "areas" / a
        if not (root / "scene.json").is_file():
            continue
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        png, js = sp.parent / "burn_minis.png", sp.parent / "burn_minis.json"
        if not png.is_file() or png.read_bytes() != src_png.read_bytes():
            shutil.copy2(src_png, png); n += 1
        if not js.is_file() or js.read_bytes() != src_js.read_bytes():
            shutil.copy2(src_js, js); n += 1
        am = json.loads(sp.read_text())
        if all(am.get("roles", {}).get(k) == v for k, v in roles.items()) and am.get("sheets", {}).get("burnminis") == sheet:
            continue
        am.setdefault("roles", {}).update(roles)
        am.setdefault("sheets", {})["burnminis"] = sheet
        sp.write_text(json.dumps(am, indent=1)); n += 1
    print(f"burn minis: {n} file updates in {BURN_MINI_AREAS}")


OLD_TEMPLE_AREAS = ["temple"]
OLD_TEMPLE_ROLES = ["templekeeper", "archivist"]


def install_old_temple(areas=AREAS):
    """The Old Temple art pack (art/old_temple/, Art bot 2026-10-05): Mother Ilse (templekeeper) and Brother Tamsin
    (archivist) ride in their own sheet like the pets; the riftgate / cold-fire / faceless-gaze / glasslight gamefx are
    appended to the area's gamefx atlas (48 px cells). The kit pieces build through tools/kit/kit_old_temple.py."""
    P = GAME / "art" / "old_temple"
    am_ot = json.loads((P / "sprite" / "old_temple_actors.json").read_text())
    fxm = json.loads((P / "gamefx" / "old_temple_fx.json").read_text())
    # faceless_gaze v2 (Hearthmoor Art 2026-11-15): redrawn eye-glint frames are measurable (42-78 px).
    skip = set()
    fxm = {**fxm, "effects": {k: v for k, v in fxm["effects"].items() if k not in skip}}
    n = 0
    for a in areas:
        if a not in OLD_TEMPLE_AREAS:
            continue
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        shutil.copy2(P / "sprite" / "old_temple_actors.png", sp.parent / "old_temple.png")
        (sp.parent / "old_temple.json").write_text(json.dumps(am_ot, indent=1))
        am.setdefault("sheets", {})["old_temple"] = {"json": "old_temple.json", "image": "old_temple.png"}
        for r in OLD_TEMPLE_ROLES:
            am["roles"][r] = {"sheet": "old_temple", "row": am_ot["roles"][r]["row"], "kind": "human", "anims": ["idle", "walk"]}
        sp.write_text(json.dumps(am, indent=1))
        jp = root / scene["gamefx"]["json"]; ip = root / scene["gamefx"]["image"]
        m = _append_atlas(ip, json.loads(jp.read_text()), P / "gamefx" / "old_temple_fx.png", fxm, "effects", mark="old_temple_from")
        for v in m["effects"].values():
            v.pop("strip", None)
        jp.write_text(json.dumps(m, indent=1))
        n += 1
    print(f"old temple: sheet ({len(OLD_TEMPLE_ROLES)} roles) + {len(fxm['effects'])} gamefx in {n} areas")


# ------------------------------------------------------------------ icons (biome palette only, 16 px, hard alpha)
def draw_icons():
    C = {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) + (255,) for k, v in load_biome("cozy-village")["colors"].items()}
    W = 16
    sheet = Image.new("RGBA", (W * 5, W), (0, 0, 0, 0))
    px = sheet.load()

    def put(i, x, y, c):
        if 0 <= x < W and 0 <= y < W:
            px[i * W + x, y] = C[c]

    def outline(i):
        pts = []
        for y in range(W):
            for x in range(W):
                if px[i * W + x, y][3] == 0 and any(0 <= x + dx < W and 0 <= y + dy < W and px[i * W + x + dx, y + dy][3] and px[i * W + x + dx, y + dy] != C["ink"]
                                                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    pts.append((x, y))
        for x, y in pts:
            put(i, x, y, "ink")

    # 0 loaf: a round hearthloaf with two score marks
    for y in range(4, 13):
        for x in range(2, 14):
            if ((x - 7.5) / 6.0) ** 2 + ((y - 9) / 4.6) ** 2 <= 1:
                put(0, x, y, "plaster" if y < 6 else "timber_hi" if y < 11 else "timber")
    for (x, y) in ((4, 7), (11, 7), (3, 9), (12, 9)):
        put(0, x, y, "timber")
    for (x, y) in ((5, 6), (6, 7), (9, 6), (10, 7)):
        put(0, x, y, "plaster")
    put(0, 6, 5, "plaster_hi")
    outline(0)
    # 1 moonpetal
    for y in range(8, 15):
        put(1, 8, y, "moss")
    put(1, 6, 11, "grass_hi"); put(1, 7, 12, "grass_hi"); put(1, 9, 12, "moss"); put(1, 10, 11, "moss")
    for (x, y) in ((5, 4), (6, 3), (6, 4), (10, 3), (10, 4), (11, 4), (7, 6), (9, 6), (8, 1), (8, 2), (5, 5), (11, 5)):
        put(1, x, y, "flower_blue")
    for (x, y) in ((6, 5), (10, 5), (8, 3), (7, 4), (9, 4), (7, 5), (9, 5)):
        put(1, x, y, "white")
    put(1, 8, 4, "flower_gold"); put(1, 8, 5, "flower_gold")
    outline(1)
    # 2 copper bits: one round copper with a square hole
    for y in range(W):
        for x in range(W):
            d = ((x - 7.5) ** 2 + (y - 7.5) ** 2) ** 0.5
            if d <= 6.2:
                put(2, x, y, "roof" if d > 5.0 else "roof_hi")
    for (x, y) in ((4, 5), (5, 4), (4, 6), (6, 3), (3, 7)):
        put(2, x, y, "flower_gold")
    for y in (6, 7, 8, 9):
        for x in (6, 7, 8, 9):
            put(2, x, y, "roof")
    for y in (7, 8):
        for x in (7, 8):
            px[2 * W + x, y] = (0, 0, 0, 0)
    outline(2)
    # 3 acorn
    for y in range(7, 14):
        for x in range(4, 12):
            if ((x - 7.5) / 3.6) ** 2 + ((y - 9.5) / 4.0) ** 2 <= 1:
                put(3, x, y, "timber_hi" if x < 8 else "timber")
    for x in range(3, 13):
        for y in (5, 6, 7):
            if abs(x - 7.5) <= 4.5 - (7 - y) * 0.6:
                put(3, x, y, "timber_lo" if (x + y) % 2 else "timber")
    put(3, 8, 3, "timber_lo"); put(3, 8, 4, "timber_lo"); put(3, 6, 9, "plaster")
    outline(3)
    # 4 tea tin
    for y in range(4, 14):
        for x in range(4, 12):
            put(4, x, y, "grass" if x > 5 else "grass_hi")
    for x in range(4, 12):
        put(4, x, 8, "flower_gold"); put(4, x, 9, "flower_gold"); put(4, x, 3, "stone_hi"); put(4, x, 13, "moss")
    put(4, 7, 8, "flower_blue"); put(4, 8, 8, "white"); put(4, 8, 9, "flower_blue")
    outline(4)
    (GAME / "art").mkdir(exist_ok=True)
    sheet.save(GAME / "art" / "items.png")
    sheet.resize((sheet.width * 6, sheet.height * 6), Image.NEAREST).save(GAME / "art" / "items_6x.png")

    # app icon: the moss gate (stone arch + this game's vortex frame) on a wood plate, nearest-scaled
    g = json.loads((GAME / "areas/plaza/public/art/gamefx/gamefx.json").read_text())
    atlas = Image.open(GAME / "areas/plaza/public/art/gamefx/gamefx.png").convert("RGBA")
    row = g["effects"]["portal_vortex"]["row"]
    vort = atlas.crop((0, row * 48, 48, row * 48 + 48))
    ic = Image.new("RGBA", (64, 64), C["timber"])
    ip = ic.load()
    for y in range(64):
        for x in range(64):
            if x in (0, 63) or y in (0, 63):
                ip[x, y] = C["ink"]
            elif x in (2, 61) or y in (2, 61):
                ip[x, y] = C["timber_hi"]
    # arch stones
    import math
    for y in range(64):
        for x in range(64):
            dx, dy = x - 31.5, y - 30
            r = (dx * dx + dy * dy) ** 0.5
            if (y <= 30 and 17 <= r <= 23) or (y > 30 and 17 <= abs(dx) <= 23 and y < 58):
                ip[x, y] = C["stone_hi"] if ((int(math.atan2(dy, dx) * 5) + y // 7) % 2) else C["stone"]
                if y < 26 and r > 21.5:
                    ip[x, y] = C["moss"]
    for x in range(6, 58):
        for y in (57, 58, 59):
            ip[x, y] = C["stone_lo"]
    ic.alpha_composite(vort, (8, 12))
    (GAME / "icons").mkdir(exist_ok=True)
    for s in (192, 512):
        ic.resize((s, s), Image.NEAREST).save(GAME / "icons" / f"icon-{s}.png")
    # maskable: same art with a safe margin
    m = Image.new("RGBA", (80, 80), C["timber_lo"]); m.alpha_composite(ic, (8, 8))
    m.resize((512, 512), Image.NEAREST).save(GAME / "icons" / "icon-maskable-512.png")


# ------------------------------------------------------------------ touch-button icons (16 px, palette only, ink outline)
# letters -> palette colours; '.' = clear. Drawn as ASCII so they stay easy to tweak. Outline is added after.
BTN_KEY = {"w": "white", "s": "stone_hi", "S": "stone", "k": "stone_lo", "t": "timber", "T": "timber_hi", "d": "timber_lo",
           "g": "flower_gold", "l": "lamp", "r": "flower_rose", "b": "flower_blue", "y": "sky", "G": "grass_hi", "m": "moss",
           "p": "plaster_hi", "P": "plaster", "o": "roof_hi", "R": "roof"}
BTN_ICONS = {
    "attack": [
        "............ws..", "...........wss..", "..........wss...", ".........wss....", "........wss.....", ".......wss......",
        "......wss.......", "..g..wss........", "..ggwss.........", "...ggs..........", "...tgg..........", "..tt.gg.........",
        ".tt.............", "dt..............", "d...............", "................"],
    "guard": [
        "................", "....kkkkkkkk....", "...ksssssssSk...", "..ksTTTTTTTTSk..", "..ksTTTggTTTSk..", "..ksTTgllgTTSk..",
        "..ksTTTggTTTSk..", "..ksTTTggTTTSk..", "..ksTTTggTTTSk..", "...ksTTggTTSk...", "...ksTTTTTTSk...", "....ksTTTTSk....",
        ".....ksTTSk.....", "......kSSk......", ".......kk.......", "................"],
    "jump": [
        "................", ".......pp.......", "......pppp......", ".....pppppp.....", "....pppppppp....", "...pppPppPppp...",
        "......pPPp......", "......pPPp......", "......pPPp......", "......pPPp......", "................", "....yy....yy....",
        "...y..y..y..y...", "................", "..GGGGGGGGGGGG..", "..mmmmmmmmmmmm.."],
    "dodge": [
        "................", ".....yyyyy......", "...yy.....yy....", "..y.........y...", ".y...........y..", ".y.....p.....y..",
        "y.....ppp....y..", "y....ppppp...y..", "y......p.....y..", ".y...........y..", ".y.........yyyy.", "..y.........yyy.",
        "...yy.....y.yy..", ".....yyyyy...y..", "................", "................"],
    "spell": [
        "................", ".......l........", ".......l........", "......lwl.......", "......lwl.......", ".....lwwwl...g..",
        "..llllwwwllll...", "...lwwwwwwwl....", "..llllwwwllll...", ".....lwwwl......", "......lwl.......", "..g...lwl.......",
        ".......l.....g..", ".......l........", "................", "................"],
    "summon": [
        "................", "..g.........w...", ".......GG.......", "......GmmG......", ".....GmGGmG.....", "......GmmG...g..",
        ".......GG.......", ".......mm.......", "...r...mm...r...", "..rwr..mm..rwr..", "...r..mmmm..r...", "......mddm......",
        ".....ttttttt....", ".....tTTTTTt....", "......ttttt.....", "................"],
    "log": [
        "................", "...dttttttttd...", "..dTppppppppTd..", "...dpppppppd....", "...pPPPPPPPp....", "...pppppppp.....",
        "...pPPPPPPp.....", "...pppppppp.....", "...pPPPPPp......", "...pppppppp.....", "...pPPPPPPPp....", "...pppppppp.....",
        "..dTppppppppTd..", "...dttttttttd...", "................", "................"],
    "talk": [
        "................", "................", "...pppppppppp...", "..pppppppppppp..", "..pppppppppppp..", "..ppdpppdpppdp..",
        "..pppppppppppp..", "..pppppppppppp..", "...pppppppppp...", ".....ppp........", "....pp..........", "...p............",
        "................", "................", "................", "................"],
}


def draw_button_icons():
    C = {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) + (255,) for k, v in load_biome("cozy-village")["colors"].items()}
    names = list(BTN_ICONS)
    W = 16
    sheet = Image.new("RGBA", (W * len(names), W), (0, 0, 0, 0))
    px = sheet.load()
    for n, name in enumerate(names):
        rows = BTN_ICONS[name]
        assert len(rows) == 16 and all(len(r) == 16 for r in rows), name
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch != ".":
                    px[n * W + x, y] = C[BTN_KEY[ch]]
        pts = []
        for y in range(W):
            for x in range(W):
                if px[n * W + x, y][3] == 0 and any(0 <= x + dx < W and 0 <= y + dy < W and px[n * W + x + dx, y + dy][3]
                                                    and px[n * W + x + dx, y + dy] != C["ink"] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    pts.append((x, y))
        for x, y in pts:
            px[n * W + x, y] = C["ink"]
    (GAME / "art").mkdir(exist_ok=True)
    sheet.save(GAME / "art" / "buttons.png")
    sheet.resize((sheet.width * 6, sheet.height * 6), Image.NEAREST).save(GAME / "art" / "buttons_6x.png")
    return names


CORE_AREAS = ["plaza", "lane", "mossglen", "hollows"]   # GD call Oct 30: a new game starts in the plaza; the first trip is lane -> mossglen -> hollows
PWA_SKIP = {"check_sprite_report.json", "contact_sheet.png"}   # QA reports under art/ (one is 24.8 MB): never fetched by the game


def finale_files():
    """?finale-only paths, sorted: every file under art/finale/, game/finale*.js, game/riftbreaker.js,
    and audio/sfx/finale_*.ogg (finale SFX). Kept out of SHELL, FIRST and LAZY so a flag-off install never precaches them."""
    art = [str(p.relative_to(GAME)) for p in (GAME / "art" / "finale").rglob("*") if p.is_file()]
    mods = [str(p.relative_to(GAME)) for p in (GAME / "game").glob("finale*.js")]
    rb = GAME / "game" / "riftbreaker.js"
    if rb.is_file():
        mods.append(str(rb.relative_to(GAME)))
    sfx_dir = GAME / "audio" / "sfx"
    sfx = [str(p.relative_to(GAME)) for p in sfx_dir.glob("finale_*.ogg") if p.is_file()] if sfx_dir.is_dir() else []
    return sorted(set(art + mods + sfx))


def _resolve_area_ref(base: Path, ref: str):
    if not isinstance(ref, str) or not ref:
        return None
    if ref.startswith("shared/"):
        return GAME / ref
    if re.match(r"^(https?:|data:|blob:|/)", ref):
        return None
    return base / ref


def area_shared_refs(area):
    """shared/... paths one built area fetches: scene.json plus its actors.json and trees.json.

    Sheet paths are resolved against the atlas json directory (a shared atlas keeps relative sheets under shared/).
    Tree trunk / card paths are shared only when the JSON already says shared/; relative names stay on trees_base."""
    scene_path = GAME / "areas" / area / "scene.json"
    if not scene_path.is_file():
        return set()
    scene = json.loads(scene_path.read_text())
    area_dir = scene_path.parent
    found = set()

    def consider(ref):
        if isinstance(ref, str) and ref.startswith("shared/"):
            found.add(ref)
        return ref if isinstance(ref, str) else None

    def disk(base, ref):
        return _resolve_area_ref(base, ref) if isinstance(ref, str) else None

    for key in ("palette", "trees_meta"):
        consider(scene.get(key))
    for key in ("atlas", "particles", "spells", "gamefx"):
        block = scene.get(key)
        if isinstance(block, dict):
            consider(block.get("json"))
            consider(block.get("image"))
    for ob in scene.get("objects") or []:
        if isinstance(ob, dict):
            consider(ob.get("glb"))
    atlas = scene.get("atlas") if isinstance(scene.get("atlas"), dict) else {}
    actors_path = disk(area_dir, atlas.get("json"))
    if actors_path and actors_path.is_file():
        actors = json.loads(actors_path.read_text())
        sheet_dir = actors_path.parent
        under_shared = SHARED_ROOT in sheet_dir.parents or sheet_dir == SHARED_ROOT
        if isinstance(actors.get("image"), str):
            image = actors["image"]
            if image.startswith("shared/"):
                found.add(image)
            elif under_shared and not re.match(r"^(https?:|data:|blob:|/)", image):
                found.add((sheet_dir / image).resolve().relative_to(GAME).as_posix())
        for sheet in (actors.get("sheets") or {}).values():
            if not isinstance(sheet, dict):
                continue
            for sub in ("json", "image"):
                raw = sheet.get(sub)
                if not isinstance(raw, str) or not raw:
                    continue
                if raw.startswith("shared/"):
                    found.add(raw)
                elif under_shared and not re.match(r"^(https?:|data:|blob:|/)", raw):
                    found.add((sheet_dir / raw).resolve().relative_to(GAME).as_posix())
    trees_path = disk(area_dir, scene.get("trees_meta"))
    if trees_path and trees_path.is_file():
        trees = json.loads(trees_path.read_text())
        for spec in (trees.get("trees") or {}).values():
            if not isinstance(spec, dict):
                continue
            for sub in ("trunk", "lowpoly"):
                consider(spec.get(sub))
            for card in spec.get("cards") or []:
                if isinstance(card, dict):
                    consider(card.get("image"))
    return found


SHARED_ROOT = GAME / "shared"
# art/ files the game fetches at runtime. Build-time realm packs (art/helheim, art/niflheim, ...) stay out of the precache.
RUNTIME_ART_EXACT = {
    "art/items.png",
    "art/buttons.png",
    "art/alfheim/lumi/lumi.png",
    "art/alfheim/lumi/lumi_portrait.png",
    # Vanaheim Stage C runtime atlases (vanaheim_c.js loadStageCArt). Source sheets and strips stay out.
    "art/vanaheim/stage_c/vh_c_fx.json",
    "art/vanaheim/stage_c/vh_c_fx.png",
    "art/vanaheim/stage_c/vh_c_props.json",
    "art/vanaheim/stage_c/vh_c_props.png",
}
RUNTIME_ART_PREFIX = ("art/fx/", "art/burn/", "art/minigames/", "art/vanaheim/icons/")


def precache_art_file(rel: str) -> bool:
    return rel in RUNTIME_ART_EXACT or rel.startswith(RUNTIME_ART_PREFIX)


def precache_area_file(rel: str) -> bool:
    """Drop unreferenced build leftovers (texel dumps, tree contact sheets, credits, *.base copies)."""
    name = rel.rsplit("/", 1)[-1]
    if "/public/art/texel/" in rel:
        return False
    if name in {"trees_preview.png", "CREDITS.txt"}:
        return False
    if name.endswith(".base.json") or name.endswith(".base.png"):
        return False
    return True


BURST_LAZY_PREFIXES = ("art/portraits/", "art/cgs/", "art/horizons/", "audio/sfx/barks/")


def is_burst_lazy(rel: str) -> bool:
    return rel.startswith(BURST_LAZY_PREFIXES)


def burst_lazy_files():
    """Existing burst files. Left out of every precache list; sw.js keeps their hashes for a first-fetch lazy cache."""
    found = []
    for prefix in BURST_LAZY_PREFIXES:
        root = GAME / prefix.strip("/")
        if not root.is_dir():
            continue
        for p in root.rglob("*"):
            if not p.is_file() or p.suffix == ".py" or p.name in PWA_SKIP:
                continue
            rel = p.relative_to(GAME)
            if "src" in rel.parts[:2]:
                continue
            s = rel.as_posix()
            if s.startswith(prefix):
                found.append(s)
    return sorted(set(found))


def write_pwa():
    """sw.js (GENERATED; never hand-edit): split precache (GD call Oct 30). Live 01fd760 never activated: one cache.addAll of
    6430 files / ~267 MB in install runs past Chrome's ~5 min service-worker event limit (and addAll is all-or-nothing).
      install  = SHELL only (index, manifest, engine, vendor, game, icons, art/ui; ~3.3 MB): activates in seconds even on slow links
      first    = the rest of art/ + CORE_AREAS (plaza first), same versioned core cache, filled in time-boxed batches after activate
      lazy     = every other area + audio, cache-first with a network fallback that writes into the lazy cache, plus a throttled fill
      finale   = art/finale/ + game/finale*.js + game/riftbreaker.js + audio/sfx/finale_*.ogg, own cache, filled only by a ?finale page (or an upgrade that already has one)
    Each fetch has a timeout and is stored per file, so one failure never wipes a batch (it is retried on the next pass).
    Entries are [path, sha1-8, bytes]: an upgrade copies unchanged files from older hearthmoor-* caches instead of refetching.
    Burst paths (art/portraits/, art/cgs/, art/horizons/, audio/sfx/barks/) are not precached. BURST_LAZY holds hashes of
    the files that exist; the fetch handler stores a successful response in LAZY and an upgrade copies ones whose hash matches."""
    man = {"name": "Hearthmoor", "short_name": "Hearthmoor", "description": "A cozy HD-2D action RPG: village errands, lantern light, and the Rainbow Rift to the Nine Realms.",
           "start_url": "./index.html", "scope": "./", "display": "fullscreen", "orientation": "landscape",
           "background_color": "#1b1716", "theme_color": "#4a2e20",
           "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                     {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
                     {"src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}
    (GAME / "manifest.webmanifest").write_text(json.dumps(man, indent=1))
    def ls(d):
        return sorted(str(p.relative_to(GAME)) for p in (GAME / d).rglob("*") if p.is_file() and "src" not in p.relative_to(GAME).parts[:2]
                      and p.suffix != ".py" and p.name not in PWA_SKIP)
    def ent(f):
        b = (GAME / f).read_bytes(); return [f, hashlib.sha1(b).hexdigest()[:8], len(b)]
    fin_list = finale_files()
    fin = set(fin_list)
    burst = [ent(f) for f in burst_lazy_files()]
    # game/ is in the shell, so this file must exist before the shell list is hashed.
    (GAME / "game" / "burst_present.js").write_text(
        "// GENERATED by build.py write_pwa(): burst files present on disk (art/portraits/, art/cgs/, art/horizons/, audio/sfx/barks/). Hooks skip any request for a path not listed, so an absent asset never 404s. Never hand-edit.\n"
        "export const BURST_PRESENT = new Set(" + json.dumps(sorted(e[0] for e in burst), separators=(",", ":")) + ");\n"
    )
    shell = [ent(f) for f in ["index.html", "manifest.webmanifest"] + [f for d in ("engine", "vendor", "game", "icons", "art/ui") for f in ls(d)] if f not in fin and not is_burst_lazy(f)]
    have = {e[0] for e in shell}
    plaza_shared = sorted(area_shared_refs(CORE_AREAS[0]))
    core_shared = sorted(set().union(*(area_shared_refs(a) for a in CORE_AREAS)))
    plaza_shared_set = set(plaza_shared)
    shared_first = plaza_shared + [s for s in core_shared if s not in plaza_shared_set]
    all_shared = ls("shared") if (GAME / "shared").is_dir() else []
    core_area_files = [f for a in CORE_AREAS for f in ls(f"areas/{a}") if precache_area_file(f)]
    art_files = [f for f in ls("art") if precache_art_file(f)]
    first = [ent(f) for f in core_area_files + art_files + shared_first if f not in have and f not in fin and not is_burst_lazy(f)]
    have |= {e[0] for e in first}
    lazy = [ent(f) for f in [f for f in ls("areas") if precache_area_file(f)] + ls("audio") + all_shared if f not in have and f not in fin and not is_burst_lazy(f)]
    finale = [ent(f) for f in fin_list if not is_burst_lazy(f)]
    areas = sorted({f.split("/")[1] for f, _, _ in lazy if f.startswith("areas/")})
    ver = lambda es: hashlib.sha1("".join(f + h for f, h, _ in es).encode()).hexdigest()[:10]
    cv, lv, fv = ver(shell + first), ver(lazy), ver(finale)
    j = lambda x: json.dumps(x, separators=(",", ":"))
    (GAME / "sw.js").write_text("// GENERATED by build.py write_pwa(): split precache (small shell in install; first realm + lazy areas filled after activate). Never hand-edit.\n"
                                f"const CORE = 'hearthmoor-core-{cv}';\nconst LAZY = 'hearthmoor-lazy-{lv}';\nconst FINALE = 'hearthmoor-finale-{fv}';\n"
                                f"const SHELL_FILES = {j(shell)};\nconst FIRST_FILES = {j(first)};\nconst LAZY_FILES = {j(lazy)};\nconst FINALE_FILES = {j(finale)};\n"
                                f"const BURST_LAZY = {j(burst)};\n"
                                f"const CORE_AREAS = {j(CORE_AREAS)};\nconst LAZY_AREAS = {j(areas)};\n"
                                f"const PLAZA_SHARED = new Set({j(plaza_shared)});\n" + SW_JS)
    mb = lambda es: round(sum(e[2] for e in es) / 1e6, 1)
    print(f"pwa: install shell {len(shell)} files {mb(shell)} MB, first realm {len(first)} files {mb(first)} MB (hearthmoor-core-{cv}), "
          f"lazy {len(lazy)} files {mb(lazy)} MB (hearthmoor-lazy-{lv}), "
          f"finale {len(finale)} files {mb(finale)} MB (hearthmoor-finale-{fv}), "
          f"burst {len(burst)} files {mb(burst)} MB")


SW_JS = r"""
const CORE_SET = new Set([...SHELL_FILES, ...FIRST_FILES].map((e) => e[0]));
const FINALE_SET = new Set(FINALE_FILES.map((e) => e[0]));
const HASH = new Map([...SHELL_FILES, ...FIRST_FILES, ...LAZY_FILES, ...FINALE_FILES, ...BURST_LAZY].map(([f, h]) => [f, h]));
const BURST_SET = new Set(BURST_LAZY.map((e) => e[0]));
const META = '__hm_hashes';   // per cache {path: sha1-8}: the next upgrade reuses unchanged entries from it
const FETCH_TIMEOUT = 45000, BATCH_MS = 100000;   // per request; per message event (well inside Chrome's ~5 min event cap)
const log = (...a) => console.log('[hm-sw]', ...a);
const abs = (f) => new URL(f, self.registration.scope).href;
const rel = (u) => { const s = self.registration.scope; return u.startsWith(s) ? u.slice(s.length).split(/[?#]/)[0] : null; };
async function tell(msg) { for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) c.postMessage(msg); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function readMeta(c) { const r = await c.match(abs(META)); return r ? r.json().catch(() => ({})) : {}; }
async function writeMeta(c, m) {
  const cur = await readMeta(c);   // a fill snapshot must not drop a burst hash recorded by a fetch that landed mid-pass
  for (const [f, h] of BURST_LAZY) if (cur[f] === h) m[f] = h;
  await c.put(abs(META), new Response(JSON.stringify(m), { headers: { 'content-type': 'application/json' } }));
}
async function donors() {   // older hearthmoor-* caches (their hash maps say which entries are still current)
  const out = [];
  for (const k of await caches.keys()) if (k.startsWith('hearthmoor-') && k !== CORE && k !== LAZY && k !== FINALE) { const c = await caches.open(k); out.push([c, await readMeta(c)]); }
  return out;
}
async function fetchOne(f, tries = 2) {
  for (let i = 0; i < tries; i++) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), FETCH_TIMEOUT);
    try { const r = await fetch(abs(f), { cache: 'no-cache', signal: ac.signal }); if (r.ok) { await r.clone().arrayBuffer(); return r; } if (r.status === 404) return null; }
    catch (e) { /* timeout / offline / reset: retried, then skipped */ } finally { clearTimeout(t); }
    await sleep(500 * (i + 1));
  }
  return null;
}
// fill a cache from a list, per file, inside a time budget; failures are skipped (retried next pass), never fail the batch
async function fill(name, list, { kind, conc = 4, gap = 0, budget = BATCH_MS } = {}) {
  const c = await caches.open(name), meta = await readMeta(c), cached = new Set((await c.keys()).map((q) => rel(q.url)));
  const old = await donors(), t0 = Date.now();
  // a versioned cache only ever holds current files (new content -> new cache name), so anything in it already counts
  for (const [f, h] of list) if (cached.has(f)) meta[f] = h;
  const todo = list.filter(([f]) => !cached.has(f));
  const total = list.reduce((s, e) => s + e[2], 0); let done = total - todo.reduce((s, e) => s + e[2], 0), n = list.length - todo.length;
  const failed = []; let i = 0, last = 0, reused = 0;
  async function worker() {
    while (i < todo.length && Date.now() - t0 < budget) {
      const [f, h, sz] = todo[i++];
      let r = null;
      for (const [oc, om] of old) if (om[f] === h) { r = await oc.match(abs(f)); if (r) { reused++; break; } }
      if (!r) r = await fetchOne(f);
      try { if (r) { await c.put(abs(f), r); meta[f] = h; n++; done += sz; } else failed.push(f); } catch (e) { failed.push(f); }   // e.g. quota
      if (Date.now() - last > 200 || n % 8 === 0) { last = Date.now(); tell({ type: 'hm-sw-progress', kind, files: n, nfiles: list.length, bytes: done, total }); }
      if ((n + failed.length) % 40 === 0) await writeMeta(c, meta);
      if (gap) await sleep(gap);
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  await writeMeta(c, meta);
  const complete = n === list.length;
  tell({ type: 'hm-sw-progress', kind, files: n, nfiles: list.length, bytes: done, total, done: complete, batchEnd: true, nfailed: failed.length, failed: failed.slice(0, 10) });
  log(kind, complete ? 'complete' : 'batch end', `${n}/${list.length} files`, failed.length ? `${failed.length} failed (retry next pass)` : '', reused ? `${reused} reused` : '');
  return { complete, failed };
}
self.addEventListener('install', (e) => {
  self.skipWaiting();   // take over as soon as install finishes (old page fill messages must not hold us in waiting)
  tell({ type: 'hm-sw-update', core: CORE }).catch(() => {});
  log('install', CORE, `${SHELL_FILES.length} shell files`);
  // the first area is cached at install so an offline reload right after a fresh install can boot the title/picker
  e.waitUntil(fill(CORE, [...SHELL_FILES, ...FIRST_FILES.filter(([f]) => f.startsWith('areas/' + CORE_AREAS[0] + '/') || PLAZA_SHARED.has(f))], { kind: 'shell', conc: 6, budget: 240000 }).then(async ({ failed }) => {
    const must = ['index.html', 'game/game.js', 'engine/main.js'];   // the rest of a short shell is refetched on use if a request failed
    if (failed.some((f) => must.includes(f))) throw new Error('hearthmoor shell incomplete: ' + failed.slice(0, 5).join(', '));
    log('install done'); await self.skipWaiting();
  }).catch((err) => { log('install failed', String(err)); throw err; }));
});
async function adoptBurst() {   // copy burst files out of older caches when the stored hash still matches; never fetch a missing one
  if (!BURST_LAZY.length) return;
  const old = await donors();
  if (!old.length) return;
  const hits = [];
  for (const [f, h] of BURST_LAZY) {
    let r = null;
    for (const [oc, om] of old) if (om[f] === h) { r = await oc.match(abs(f)); if (r) break; }
    if (r) hits.push([f, h, r]);
  }
  if (!hits.length) return;
  const c = await caches.open(LAZY), meta = await readMeta(c);
  for (const [f, h, r] of hits) {
    if (meta[f] === h) continue;
    try { await c.put(abs(f), r); meta[f] = h; } catch (e) { /* quota */ }
  }
  await writeMeta(c, meta);
}
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // someone who already played ?finale has an older finale cache: refresh it (donors reuse unchanged bytes) before those caches are deleted. Flag-off profiles have none, so this is a no-op.
    if (keys.some((k) => k.startsWith('hearthmoor-finale-') && k !== FINALE)) await fill(FINALE, FINALE_FILES, { kind: 'finale', conc: 4, budget: 60000 });
    await adoptBurst();   // before old caches are deleted: keep runtime-cached burst files whose hash still matches
    const olds = keys.filter((k) => k.startsWith('hearthmoor-') && k !== CORE && k !== LAZY && k !== FINALE);
    await Promise.all(olds.map((k) => (log('delete old cache', k), caches.delete(k))));
    await self.clients.claim();
    log('activated', CORE, LAZY); await tell({ type: 'hm-sw-active', core: CORE, lazy: LAZY });
    if (olds.length) {   // an upgrade: pages still running the previous build reload once into this one (the game saves on pagehide); activate runs once per version, so no loop
      const ws = (await self.clients.matchAll({ type: 'window' })).filter((c) => c.url.startsWith(self.registration.scope) && typeof c.navigate === 'function');
      log('reload clients', ws.length); ws.forEach((c) => c.navigate(c.url).catch(() => {}));   // not awaited: the reload's own fetch waits for this activate to finish
    }
  })());
});
// background fill, page-driven in time-boxed batches: first realm (core cache) then the lazy set (one file at a time, with a gap)
let filling = null;
async function fillStep(gap) {
  const a = await fill(CORE, FIRST_FILES, { kind: 'first', conc: 2 });
  if (!a.complete) return { phase: 'first', complete: false };
  const b = await fill(LAZY, LAZY_FILES, { kind: 'lazy', conc: 1, gap });
  return { phase: 'lazy', complete: b.complete };
}
const AREA_LIST = (id) => LAZY_FILES.filter(([f]) => f.startsWith('areas/' + id + '/'));
self.addEventListener('message', (e) => {
  const d = e.data || {}, port = e.ports && e.ports[0];
  if (d.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (d.type === 'hm-fill') {
    if (!filling) filling = fillStep(d.gap ?? 60).then((r) => tell({ type: 'hm-sw-fill', ...r }), (err) => log('fill error', String(err))).finally(() => { filling = null; });
    e.waitUntil(filling);
  } else if (d.type === 'hm-area') {   // a lazy area is fully cached (fetching what's missing) before the page boots it
    const list = AREA_LIST(d.id);
    const p = list.length ? fill(LAZY, list, { kind: 'area:' + d.id, conc: 6, budget: 240000 }) : Promise.resolve({ failed: [] });
    e.waitUntil(p.then(({ failed }) => port && port.postMessage({ ok: failed.length === 0, missing: failed.length, of: list.length }),
                       () => port && port.postMessage({ ok: false, missing: -1 })));
  } else if (d.type === 'hm-finale') {   // only a ?finale page sends this: cache the finale set (port optional, same reply shape as hm-area)
    const p = fill(FINALE, FINALE_FILES, { kind: 'finale', conc: 4, budget: 240000 });
    e.waitUntil(p.then(({ failed }) => port && port.postMessage({ ok: failed.length === 0, missing: failed.length, of: FINALE_FILES.length }),
                       () => port && port.postMessage({ ok: false, missing: -1 })));
  } else if (d.type === 'hm-status') {
    e.waitUntil((async () => {
      const [c, l] = await Promise.all([caches.open(CORE), caches.open(LAZY)]);
      const finaleHave = await caches.has(FINALE) ? Math.max(0, (await (await caches.open(FINALE)).keys()).length - 1) : 0;   // has() first: opening would create the finale cache
      port && port.postMessage({
        core: CORE, lazy: LAZY, finale: FINALE, coreHave: Math.max(0, (await c.keys()).length - 1), coreN: CORE_SET.size,
        lazyHave: Math.max(0, (await l.keys()).length - 1), lazyN: LAZY_FILES.length, finaleHave, finaleN: FINALE_FILES.length });
    })());
  }
});
self.addEventListener('fetch', (e) => {
  const q = e.request;
  if (q.method !== 'GET' || !q.url.startsWith(self.registration.scope)) return;
  let f = rel(q.url); if (f === '') f = 'index.html';
  e.respondWith((async () => {
    let hit = (await caches.match(abs(f), { cacheName: CORE })) || (await caches.match(abs(f), { cacheName: LAZY }));
    if (!hit && await caches.has(FINALE)) hit = await caches.match(abs(f), { cacheName: FINALE });   // has() first: match/open must not create a finale cache for flag-off players
    if (hit) return hit;
    try {
      const r = await fetch(FINALE_SET.has(f) ? new Request(q, { cache: 'no-cache' }) : q);   // a finale file is cached on first use and never refetched by a fill, so it must come from the network, not a stale HTTP-cache copy
      if (r.ok && HASH.has(f) && r.type === 'basic') {   // cache on first use; finale -> FINALE, core -> CORE, else (lazy precache + burst) -> LAZY
        const name = FINALE_SET.has(f) ? FINALE : CORE_SET.has(f) ? CORE : LAZY;
        const c = await caches.open(name); const rc = r.clone();
        e.waitUntil((async () => {
          try {
            await c.put(abs(f), rc);
            if (!BURST_SET.has(f)) return;   // precache lists record their hash on the next fill pass
            const h = HASH.get(f), meta = await readMeta(c);
            if (meta[f] !== h) { meta[f] = h; await writeMeta(c, meta); }
          } catch (e2) { /* quota */ }
        })());
      }
      return r;
    } catch (err) {
      if (q.mode === 'navigate') { const ix = await caches.match(abs('index.html'), { cacheName: CORE }); if (ix) return ix; }
      return new Response('offline', { status: 503, statusText: 'offline' });
    }
  })());
});
"""

VERDANT_AREAS = ["rotwood", "verdant"]
VERDANT_SHEETS = {"verdant_actors": ["rottreant", "sporeelemental"], "boss_blight_regent": ["blightregent"],
                  "boss_thornmother": ["thornmother"], "boss_hjortur": ["hjortur", "hjortur_corrupted"]}


def _critters48(P, root):
    cm = json.loads((P / "gamefx" / "verdant_critters.json").read_text())
    src = Image.open(P / "gamefx" / "verdant_critters.png").convert("RGBA")
    c = cm["cell"]; nrows = len(cm["effects"]); ncol = max(v["frames"] for v in cm["effects"].values())
    out = Image.new("RGBA", (ncol * 48, nrows * 48), (0, 0, 0, 0))
    for i, (k, v) in enumerate(sorted(cm["effects"].items(), key=lambda kv: kv[1]["row"])):
        fl = []
        for j, f in enumerate(v["frame_list"]):
            out.paste(src.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])), (j * 48 + 24 - c // 2, i * 48 + 48 - c))
            fl.append({"x": j * 48, "y": i * 48, "w": 48, "h": 48})
        v.update(row=i, frame_list=fl, pivot=[24, 47])
    tmp = root / "_critters48.png"; out.save(tmp)
    return tmp, {**cm, "cell": 48, "size": [out.size[0], out.size[1]]}


def install_verdant_heart(areas=AREAS):
    """Stage 6.4: the Verdant Heart art pack (art/verdant_heart/, Art bot 2026-10-06) for the Rotwood Hollow and the
    Verdant Heart: rot treant / spore elemental + the three big foes (Regent 5.5x, Thornmother 2.4x, Hjortur 6x) ride
    in their own sheets (drop-in boss_sheet output); verdant_fx + the glow-frog critters join the area's gamefx atlas.
    The kit pieces build through tools/kit/kit_verdant_heart.py."""
    P = GAME / "art" / "verdant_heart"
    n = 0
    for a in areas:
        if a not in VERDANT_AREAS:
            continue
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        for sheet, roles in VERDANT_SHEETS.items():
            sj = json.loads((P / "sprite" / f"{sheet}.json").read_text())
            shutil.copy2(P / "sprite" / f"{sheet}.png", sp.parent / f"{sheet}.png")
            (sp.parent / f"{sheet}.json").write_text(json.dumps(sj, indent=1))
            am.setdefault("sheets", {})[sheet] = {"json": f"{sheet}.json", "image": f"{sheet}.png"}
            for r in roles:
                rd = sj["roles"][r]
                am["roles"][r] = {"sheet": sheet, "row": rd["row"], "kind": "enemy", "enemy": True, "anims": rd.get("anims", ["idle", "walk", "attack", "die"]),
                                  **({"boss": True, "scale": rd["scale"], "frame": sj["frame"]} if rd.get("boss") else {})}
        sp.write_text(json.dumps(am, indent=1))
        jp = root / scene["gamefx"]["json"]; ip = root / scene["gamefx"]["image"]
        m = json.loads(jp.read_text())
        vfx = json.loads((P / "gamefx" / "verdant_fx.json").read_text())
        # spore_motes stays out: its motes are too sparse for check-scene's gamefx_sharp to measure (unverified = fail);
        # nothing places it yet (the Regent's spore fog uses glow_mist_violet). Same call as old_temple's faceless_gaze.
        vfx = {**vfx, "effects": {k: v for k, v in vfx["effects"].items() if k != "spore_motes"}}
        m = _append_atlas(ip, m, P / "gamefx" / "verdant_fx.png", vfx, "effects", mark="verdant_fx_from")
        cp, cm = _critters48(P, root)   # the glow frogs come in 24 px cells: re-seat them in 48 px cells (same pixels, frog at the bottom centre)
        m = _append_atlas(ip, m, cp, cm, "effects", mark="verdant_critters_from")
        for v in m["effects"].values():
            v.pop("strip", None)
        jp.write_text(json.dumps(m, indent=1)); (root / "_critters48.png").unlink()
        n += 1
    print(f"verdant heart: {len(VERDANT_SHEETS)} sheets + verdant fx / critters in {n} areas")


# [VANAHEIM] Stage B: Mossbrook + the Thorngarden, Hearthmoor Art batch 2026-10-28 (staging art/vanaheim/README.md).
# sync_vanaheim_art() copies the staging pack into games/hearthmoor/art/vanaheim/ (sprite, kit, icons, gamefx; never src/), so
# a polished Nettlecrown sheet at the same path drops in by re-running the build. boss_nettlecrown_neon.png is her APPROVED, locked main look,
# boss_nettlecrown.png the fallback. Palette: vanaheim-gloom area palette (art/palette/vanaheim-gloom, check_sprite.area_palette).
VH_STAGEB_AREAS = ["vh_village", "vh_garden"]
VH_STAGEB_SHEETS = {"boss_nettlecrown": ["nettlecrown"], "thornnymph": ["thornnymph"], "thornhex": ["thornhex"], "oldmorel": ["oldmorel"]}
VH_STAGING = Path("/workspace/hearthmoor-staging/art/vanaheim")
VH_KIT = {   # static props (decor; the collision grid is unchanged)
    "vh_village": [("hex_knot", p) for p in ((-5.4, -2.0), (3.0, 1.6), (8.8, -2.6))],
    "vh_garden": [("frost_thorn_root_open", p) for p in ((-2.8, -4.2), (6.2, -4.4), (6.4, 2.4))]
                 + [("thorn_wall_s1", (-3.0, -6.4)), ("thorn_wall_s2", (2.0, -7.0)), ("thorn_wall_s3", (7.0, -6.4)), ("thorn_wall_s2", (9.2, 0.0))],
}


def sync_vanaheim_art():
    S, D = VH_STAGING, GAME / "art" / "vanaheim"
    if not S.exists():
        return
    for sub in ("sprite", "kit", "icons", "gamefx", "gamefx/strips"):
        if not (S / sub).exists():
            continue
        (D / sub).mkdir(parents=True, exist_ok=True)
        for f in (S / sub).iterdir():
            if f.is_file() and f.suffix in (".png", ".json", ".glb") and "contact_sheet" not in f.name and not re.search(r"_(v\d+|polish\d*|backup\w*)\.", f.name):   # skip Art's backups
                shutil.copy2(f, D / sub / f.name)
    for f in ("README.md", "READY.txt"):
        if (S / f).exists():
            shutil.copy2(S / f, D / f)


def install_vanaheim_stageb(areas=AREAS):
    sync_vanaheim_art()
    P = GAME / "art" / "vanaheim"
    if not (P / "sprite").exists():
        print("vanaheim stage B: no art pack -> placeholders (hedgewitch / sporeling)"); return
    if not (P / "READY.txt").exists():
        print("vanaheim stage B: READY.txt missing (pack still in progress)")
    n, used = 0, set()
    for a in areas:
        if a not in VH_STAGEB_AREAS:
            continue
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        for sheet, roles in VH_STAGEB_SHEETS.items():
            if not (P / "sprite" / f"{sheet}.json").exists():
                continue
            sj = json.loads((P / "sprite" / f"{sheet}.json").read_text())
            src = P / "sprite" / f"{sheet}_neon.png"
            if not src.exists():
                src = P / "sprite" / f"{sheet}.png"
            shutil.copy2(src, sp.parent / f"{sheet}.png")
            (sp.parent / f"{sheet}.json").write_text(json.dumps(sj, indent=1))
            am.setdefault("sheets", {})[sheet] = {"json": f"{sheet}.json", "image": f"{sheet}.png"}
            used.add(sheet)
            for r in roles:
                rd = sj["roles"][r]
                npc = r == "oldmorel"
                am["roles"][r] = {"sheet": sheet, "row": rd["row"], "kind": "human" if npc else "enemy", "enemy": not npc, "frame": sj["frame"],
                                  "anims": rd.get("anims", ["idle", "walk"] if npc else ["idle", "walk", "attack", "die"]), **({"boss": True, "scale": rd["scale"]} if rd.get("boss") else {})}
        sp.write_text(json.dumps(am, indent=1))
        # area palette file (check-sprite --project areas/<a> --biome vanaheim-gloom works too)
        pd = root / "public/art/palette/vanaheim-gloom"; pd.mkdir(parents=True, exist_ok=True)
        shutil.copy2(GAME / "art/palette/vanaheim-gloom/biome.json", pd / "biome.json")
        # kit props
        kd = root / "public/art/kit"
        objs = [o for o in scene.get("objects", []) if not o.get("vh_kit")]
        for piece, (x, z) in VH_KIT.get(a, []):
            if (P / "kit" / f"{piece}.glb").exists():
                shutil.copy2(P / "kit" / f"{piece}.glb", kd / f"{piece}.glb")
                objs.append({"glb": f"public/art/kit/{piece}.glb", "pos": [x, 0, z], "vh_kit": True})
        scene["objects"] = objs
        if "oldmorel" in am["roles"]:   # Old Morel (mushroom-folk grocer) is the cap-seller's look
            for ac in scene.get("actors", []):
                if ac.get("id") == "capseller":
                    ac["role"] = "oldmorel"
        (root / "scene.json").write_text(json.dumps(scene, indent=1))
        # game fx (frost sparkle, bud pulse, firefly drift, thorn-wall tell)
        if (P / "gamefx/vh_fx.json").exists():
            jp = root / scene["gamefx"]["json"]; ip = root / scene["gamefx"]["image"]
            m = json.loads(jp.read_text())
            vp, vm = _recell48(P / "gamefx/vh_fx.png", json.loads((P / "gamefx/vh_fx.json").read_text()), root / "_vh_fx48.png")   # 24 px cells -> the atlas's 48
            m = _append_atlas(ip, m, vp, vm, "effects", mark="vh_fx_from")   # crops at the mark: re-runs replace, never stack
            if vp != P / "gamefx/vh_fx.png":
                vp.unlink()
            for v in m["effects"].values():
                v.pop("strip", None)
            jp.write_text(json.dumps(m, indent=1))
        n += 1
    print(f"vanaheim stage B: sheets {sorted(used)}, kit + vh_fx + gloom palette in {n} areas")


ZIP_SKIP = ("areas/src", "tests/shots", "shots", "__pycache__")


def make_zip():
    z = GAME.parent / "hearthmoor.zip"
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(GAME.rglob("*")):
            rel = p.relative_to(GAME)
            if p.is_dir() or any(str(rel).startswith(s) or s in rel.parts for s in ZIP_SKIP):
                continue
            zf.write(p, Path("hearthmoor") / rel)
        for p in sorted((GAME / "areas" / "src").glob("*.json")):
            zf.write(p, Path("hearthmoor") / p.relative_to(GAME))
    print(f"zip: {z} ({z.stat().st_size / 1e6:.1f} MB)")
    return z


FORGE_AREAS = ["forge"]
FORGE_ROLES = ["smith", "dwarfsmith"]


def install_forge(areas=AREAS):
    """6.7 Forge pack (art/forge/, Art seat 2026-10-05): Tova (smith) + Orri (dwarfsmith) in their own sheet like the
    temple pair; forge_fx (fire, sparks, quench steam, embers, red / blue pools) appended to the area's gamefx atlas."""
    P = GAME / "art" / "forge"
    am_f = json.loads((P / "forge_actors.json").read_text())
    fxm = json.loads((P / "forge_fx.json").read_text())
    # quench_steam / embers_drift / anvil_glow: chunk fix (Hearthmoor Art 2026-11-15) makes frames measurable.
    skip = set()
    fxm = {**fxm, "effects": {k: v for k, v in fxm["effects"].items() if k not in skip}}
    for a in [x for x in areas if x in FORGE_AREAS]:
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        shutil.copy2(P / "forge_actors.png", sp.parent / "forge.png")
        (sp.parent / "forge.json").write_text(json.dumps(am_f, indent=1))
        am.setdefault("sheets", {})["forge"] = {"json": "forge.json", "image": "forge.png"}
        for r in FORGE_ROLES:
            am["roles"][r] = {"sheet": "forge", "row": am_f["roles"][r]["row"], "kind": "human", "anims": ["idle", "walk"]}
        sp.write_text(json.dumps(am, indent=1))
        jp = root / scene["gamefx"]["json"]; ip = root / scene["gamefx"]["image"]
        m = _append_atlas(ip, json.loads(jp.read_text()), P / "forge_fx.png", fxm, "effects", mark="forge_from")
        for v in m["effects"].values():
            v.pop("strip", None)
        jp.write_text(json.dumps(m, indent=1))
        al = GAME / "art" / "alchemy"; alm = json.loads((al / "alchemy_fx.json").read_text())
        keep = {"cauldron_brew_blue", "cauldron_fire", "cauldron_pool_blue", "brew_puff_blue"}   # 6.8 the Still: Old Gurgle's blue brew
        alm = {**alm, "effects": {k: v for k, v in alm["effects"].items() if k in keep}}
        m = _append_atlas(ip, json.loads(jp.read_text()), al / "alchemy_fx.png", alm, "effects", mark="alchemy_from")
        for v in m["effects"].values():
            v.pop("strip", None)
        jp.write_text(json.dumps(m, indent=1))
    print(f"forge: sheet ({len(FORGE_ROLES)} roles) + {len(fxm['effects'])} gamefx in {', '.join(x for x in areas if x in FORGE_AREAS)}")


CAULDRON_AREAS = ["forge"]


def install_cauldron(areas=AREAS):
    """6.8 The Cold Cauldron: Bloop, Bryony's glowing frog (art/cold_cauldron/, Art seat 2026-10-16). His own 240x128 sheet (bloop_neon.png is
    the primary look, scoped check-sprite allow-list entry for role pet_bloop; bloop.png is the palette-safe twin) added as sheet 'bloop' / role
    'pet_bloop' to the forge's actors.json. Additive and idempotent (it only adds the sheet and the role), so it also runs on a built forge
    without a rebuild: python3 -c "import build; build.install_cauldron()"."""
    P = GAME / "art" / "cold_cauldron"
    bm = json.loads((P / "bloop.json").read_text())
    for a in [x for x in areas if x in CAULDRON_AREAS]:
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        sp = root / scene["atlas"]["json"]
        am = json.loads(sp.read_text())
        shutil.copy2(P / bm["primary"], sp.parent / "bloop.png")
        out = {k: bm[k] for k in ("tool", "biome", "frame", "pivot", "ground_row", "facings", "anims", "cols", "size")}
        out["image"] = "bloop.png"
        out["roles"] = {"pet_bloop": {k: v for k, v in bm["roles"]["pet_bloop"].items() if k != "frames"}}
        (sp.parent / "bloop.json").write_text(json.dumps(out, indent=1))
        am.setdefault("sheets", {})["bloop"] = {"json": "bloop.json", "image": "bloop.png"}
        r = bm["roles"]["pet_bloop"]
        am["roles"]["pet_bloop"] = {"sheet": "bloop", "row": r["row"], "kind": r.get("kind", "creature"), "anims": ["idle", "walk"], "desc": r.get("desc", "")}
        sp.write_text(json.dumps(am, indent=1))
    print(f"cauldron: Bloop sheet in {', '.join(x for x in areas if x in CAULDRON_AREAS)}")


ORB_AREAS = ["plaza", "lane"]


def install_orb_lanterns(areas=AREAS):
    """6.6 orb lanterns (art/orb_lanterns/, Art seat 2026-10-05): the 32 px orb billboards (orb_large_blue / violet / red,
    orb_grand_mix) appended under the spells atlas of the areas with lantern spots (cell 32 matches). Runs after
    install_pets (which crops at pets_from); a re-run crops at orbs_from first."""
    P = GAME / "art" / "orb_lanterns"
    fxm = json.loads((P / "orb_fx_32.json").read_text())
    for a in [x for x in areas if x in ORB_AREAS]:
        root = GAME / "areas" / a
        scene = json.loads((root / "scene.json").read_text())
        jp = root / scene["spells"]["json"]; ip = root / scene["spells"]["image"]
        m = _append_atlas(ip, json.loads(jp.read_text()), P / "orb_fx_32.png", fxm, "effects", None, mark="orbs_from")
        jp.write_text(json.dumps(m, indent=1))
    print(f"orb lanterns: {len(fxm['effects'])} orb effects in {', '.join(x for x in areas if x in ORB_AREAS)}")


# ------------------------------------------------------------------ realm art (QA 2026-10-28): copy_areas() rebuilds each area from the assemble
# output, which has none of the realm art the tools/hearthmoor/*_art.py installers wired in (kit .glb, extra sprite sheets, gamefx rows,
# gamefx.base.*). Without this a clean build silently dropped ~1600 tracked files (then 3295 of the tracked set; no fixed baseline: the
# guard below compares against the live `git ls-files` set). So: re-run the installers in their
# documented order (realm installers, then jot --stonefrost-all, then musp --school-all LAST), then fail loudly if any git-tracked
# file under a rebuilt area is still missing (HM_ALLOW_ART_DROP=1 to accept a drop on purpose).
REALM_ART = [("alf_art.py", ["alfheim", "lumen_court", "wispwood", "prismvault"]),
             ("svart_art.py", ["svartalfheim", "forge_hall", "glowmines", "clockdeep", "clockdeep2"]),
             ("jot_art.py", ["jotunheim", "jt_hall", "rimecaves", "barrow", "barrow2"]),
             ("musp_art.py", ["muspelheim", "mp_hall", "lavafalls", "caldera", "caldera2"]),
             ("nifl_art.py", ["niflheim", "nf_home", "iceglow", "frozenspire", "frozenspire2", "frozen_rift"]),
             ("asg_art.py", ["asgard", "gs_hall", "gs_temple", "reliquary", "reliquary2"]),
             ("hel_art.py", ["helheim", "hh_shore", "hh_archive", "ossuary", "ossuary2"])]

LUMI_AREAS = ["plaza", "lane", "mossglen", "hollows", "rift", "vanaheim", "ravenhold", "bifrost", "temple", "rotwood", "verdant", "forge",
              "svartalfheim", "forge_hall", "glowmines", "clockdeep", "clockdeep2"]   # areas that ship alf_art's lumi_only sheet


def tracked_files(areas):
    """git-tracked files under areas/<a>/ (empty set outside a git checkout)"""
    try:
        out = subprocess.run(["git", "-C", str(GAME), "ls-files", "-z", "--", *[f"areas/{a}" for a in areas]],
                             check=True, capture_output=True, text=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return set()
    return {f for f in out.split("\0") if f}


def install_realms(areas=AREAS):
    tools = SUITE / "tools" / "hearthmoor"
    for script, realm in REALM_ART:
        mine = [a for a in realm if a in areas]
        if mine:
            sh(sys.executable, tools / script, *mine)   # explicit areas: never an installer's "every built area" mode
    # alf_art's no-argument mode also gives Lumi's sheet to every other area. The shipped tree has it only in the areas that existed
    # back then (LUMI_AREAS), so re-add exactly those (alf_art's own lumi_only(), its run-on-import loops cut off).
    lumi = [a for a in LUMI_AREAS if a in areas]
    if lumi:
        src = (tools / "alf_art.py").read_text().split("\nif not sys.argv[1:]:")[0]
        argv, sys.argv = sys.argv, [str(tools / "alf_art.py"), "alfheim"]
        try:
            g = {"__file__": str(tools / "alf_art.py"), "__name__": "alf_lumi"}
            exec(compile(src, str(tools / "alf_art.py"), "exec"), g)
            for a in lumi:
                g["lumi_only"](a)
        finally:
            sys.argv = argv
        print(f"lumi sheet: {', '.join(lumi)}")
    sh(sys.executable, tools / "jot_art.py", "--stonefrost-all")
    sh(sys.executable, tools / "musp_art.py", "--school-all")   # RUN IT LAST (musp_art.py docstring)


# The tracked tree is the source of truth (publish ships `git archive main` as-is). Hand edits that live only in areas/<a>/ (e.g. the
# fix1028 lanterns/braziers in scene.json, lumen_court's copied stone_lantern.glb) are not in areas/src/*.json nor in any installer,
# so copy_areas()+installers can never regenerate them. So: snapshot every tracked area file before the build and put it back after.
def snapshot_tracked(before):
    snap = TMP / "_tracked_snapshot"
    if snap.exists():
        shutil.rmtree(snap)
    for f in before:
        if (GAME / f).is_file():
            (snap / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(GAME / f, snap / f)
    return snap


def restore_tracked(before, snap):
    n = 0
    for f in sorted(before):
        s, d = snap / f, GAME / f
        if s.is_file() and (not d.is_file() or d.read_bytes() != s.read_bytes()):
            d.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(s, d)
            n += 1
    print(f"tracked restore: {n} of {len(before)} tracked area files put back to their pre-build content")


def check_no_art_drop(before, snap=None):
    gone = sorted(f for f in before if not (GAME / f).exists())
    changed = sorted(f for f in before if snap is not None and (snap / f).is_file() and (GAME / f).is_file()
                     and (GAME / f).read_bytes() != (snap / f).read_bytes())
    if not gone and not changed:
        print(f"art check: all {len(before)} tracked area files present and unchanged")
        return
    gone = gone + changed
    print(f"\nBUILD WARNING: {len(gone) - len(changed)} git-tracked area files are missing and {len(changed)} differ from their pre-build"
          " content after the build (silent content drop?):", file=sys.stderr)
    for f in gone[:40]:
        print("  " + f, file=sys.stderr)
    if len(gone) > 40:
        print(f"  ... and {len(gone) - 40} more", file=sys.stderr)
    if os.environ.get("HM_ALLOW_ART_DROP"):
        print("HM_ALLOW_ART_DROP set: continuing.", file=sys.stderr)
        return
    print("Refusing to finish: do NOT commit this tree. Restore with `git checkout -- games/hearthmoor/areas` (or set HM_ALLOW_ART_DROP=1).", file=sys.stderr)
    sys.exit(3)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-zip", action="store_true")
    ap.add_argument("--skip-assemble", action="store_true")
    ap.add_argument("--areas", default=None, help="comma list: rebuild only these areas (the others stay as built)")
    ap.add_argument("--no-realm-art", action="store_true", help="skip the tools/hearthmoor/*_art.py re-install (the drop check still runs)")
    a = ap.parse_args()
    only = a.areas.split(",") if a.areas else AREAS
    before = tracked_files(only)
    snap = snapshot_tracked(before)
    if not a.skip_assemble:
        assemble(only)
    copy_areas(only)
    install_pets(only)
    install_old_temple(only)
    install_verdant_heart(only)
    install_vanaheim_stageb(only)
    install_orb_lanterns(only)
    install_forge(only)
    install_cauldron(only)
    if not a.no_realm_art:
        install_realms(only)
    if not os.environ.get("HM_NO_TRACKED_RESTORE"):   # set it to see what the generators alone produce (the guard then reports the drift)
        restore_tracked(before, snap)
    check_no_art_drop(before, snap)
    install_inkling_pet(only)
    install_liss_vh(only)
    install_burn_minis(only)   # [BURN] after restore, so the tracked actors.json keeps the roles and the png is recopied
    draw_icons()
    draw_button_icons()
    write_pwa()
    if not a.no_zip:
        make_zip()
