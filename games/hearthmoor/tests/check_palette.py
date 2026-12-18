#!/usr/bin/env python3
"""Hearthmoor palette check: every opaque pixel of the shipped atlases must be a cozy-village biome colour, or an
approved neon accent where neon is allowed.

  effects   each area's scene spells/particles/gamefx image (shared/ from the game root, otherwise the area
            directory; png and webp) plus any other areas/*/public/art/{spells,particles,gamefx}/*.{png,webp}, and
            the art packs' gamefx atlases (art/*/gamefx*.png, art/*/*_fx*.png): biome + NEON (red / violet / moss
            green / neon blue / cold fire) + ORB_NEON + FX_GD1030.
            That area's gamefx images also get AREA_FX_ALLOW[<a>] (per-area list, GD 2026-10-30).
  orbs      orb lantern / glow-orb pieces (role or effect names starting orb_ / glow_orb): biome + NEON + ORB_NEON.
  sprites   each area's scene atlas and actors.json sheets (shared/ from the game root, otherwise beside actors.json;
            png and webp; an 8-hex dedup prefix is ignored for sheet allow-lists) plus any other
            areas/*/public/art/sprite/*.{png,webp} (actors, pets, bosses): biome only, plus check_sprite's scoped
            NEON_PETS_ALLOW for the three pets. ORB_NEON is NOT allowed here.
  menu/UI   art/ui/frame_*.png, art/ui/panel_frames.png, art/ui/pulse/*.png (the 2026-10 menu restyle frames, cursor and
            highlight): biome + NEON + UI_FILLS. UI_FILLS (ui_navy #1a1d3a, ui_indigo #2a2458) are allowed ONLY here,
            for UI frame / panel assets; nowhere else in the game (see docs/HD2D_COZY_STYLE_LOCK.md "Menu restyle").

ORB_NEON (neon green #3cf08a and pink #ff4fc8, each with its _hi / _lo shade) came with the 2026-10 art packs
(verdant_heart, orb_lanterns) for glow orbs, fireflies and bioluminescence. Bill's rule: effects and orbs only.
Usage: python3 tests/check_palette.py [--areas a,b] [--extra path.png ...]
"""
import argparse
import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

GAME = Path(__file__).resolve().parents[1]
SUITE = GAME.parents[1]
_spec = importlib.util.spec_from_file_location("check_sprite", SUITE / "tools/check-sprite/check_sprite.py")
cs = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(cs)

NEON = {"#e0302a", "#a81c22", "#ff5a4a",          # red
        "#a45cf0", "#d4a8ff", "#6a34b8",          # violet
        "#5aec3c", "#c4ff8a", "#24a03a",          # moss green (moss-pup spores)
        "#2ab4ff", "#a6ecff", "#1c62d8",          # neon blue (portal / temple)
        "#5ab4f0", "#d8f4ff", "#2a6cb0"}          # cold fire (Sefa / Ravenhold: kit_harbor + kit_bifrost glow pixels)
UI_FILLS = {"#1a1d3a", "#2a2458"}               # ui_navy, ui_indigo: menu/UI frames + panels only
ORB_NEON = {"#3cf08a", "#b8ffd4", "#14a85a",      # neon green mid / hi / lo
            "#ff4fc8", "#ffb4ea", "#b82a8c"}      # neon pink mid / hi / lo
# GD call Oct 30, 2026: effects get exactly one orange ramp + one teal ramp, hexes taken as-is from the live gamefx.png sheets.
# Will, Nov 2, 2026 ("Do all the effects orange is ok"): orange ramp confirmed for effects.
FX_GD1030 = {"#e8321e", "#ff7a1a", "#ffd27a",     # orange lo / mid / hi (gamefx fire)
             "#16807f", "#2fd0d0", "#a8fff0",      # teal lo / mid / hi (gamefx water / spirit)
             "#7fd4ff"}                           # GD call Oct 30, 2026 (gamefx-remap-1030): fx ice-cyan, allowed for effects in every area
# GD call Oct 30, 2026: sprite neon allow-list += the six named companions, each scoped to its own role, same as moth / fox / mosspup:
# lumi (neon blue core + violet halo), tick (neon-blue eyes / core), flurry (neon-blue tips), bloop (blue frog glow),
# kindle (neon-red spots), dagna/gnome (Dagna's neon-red ember hammer; her sheet row is named "gnome" in some areas).
# These also cover Svartalfheim's neon twins, shipped as tick.png (= staged tick_neon.png) and dagna.png (= staged dagna_neon.png).
SPRITE_NEON_GD1030 = dict(cs.LUMI_NEON_ALLOW, **cs.SVART_NEON_ALLOW, **cs.JOT_NEON_ALLOW, **cs.CC_NEON_ALLOW, **cs.MUSP_NEON_ALLOW,
                          gnome=cs.SVART_NEON_ALLOW["dagna"])
# Will, Nov 2, 2026 (yes to the glow Moss Golem): its moss-green glow (the NEON moss-green ramp, exact 3 hexes), scoped to the
# moss_golem_glow sheet + moss_golem role only (areas vanaheim, vh_village, vh_garden, rotwood, verdant). Not other sprites.
MOSS_GLOW_ALLOW = {("moss_golem_glow", "moss_golem"): {"#5aec3c", "#24a03a", "#c4ff8a"}}

# GD call Oct 30, 2026 (gamefx-remap-1030): per-area allow-list for areas/<area>/public/art/gamefx/*.png ONLY.
# Colours each area's live gamefx.png already uses that have no near biome/neon match; allowed there instead of recoloured.
# Scope: effect judge for that one area's gamefx/ folder; not spells/particles, not sprites, not other areas.
AREA_FX_ALLOW = {
    "asgard": {"#4a3a66", "#5a5068", "#5e4c80", "#7a7090", "#8a8590", "#8aa0c8", "#b07a2a", "#e4eeff", "#e8fff8", "#ffc85a", "#fff0c0"},
    "barrow": {"#14a070", "#2a8aa8", "#3fe0a0", "#6ad8e8", "#b8ffe0"},
    "barrow2": {"#14a070", "#2a8aa8", "#3fe0a0", "#6ad8e8", "#b8ffe0"},
    "caldera": {"#4a4650", "#8a8590", "#e8fff8", "#ffb066", "#ffe0a0"},
    "caldera2": {"#4a4650", "#8a8590", "#e8fff8", "#ffb066", "#ffe0a0"},
    "clockdeep": {"#1c7a70", "#3ac8b0", "#a8f4e4", "#ffd890"},
    "clockdeep2": {"#1c7a70", "#3ac8b0", "#a8f4e4", "#ffd890"},
    "forge_hall": {"#1c7a70", "#3ac8b0", "#a8f4e4", "#ffd890"},
    "frozen_rift": {"#14a070", "#2a8aa8", "#2c5a60", "#3fe0a0", "#5e6e74", "#6a7ea8", "#6ad8e8", "#8a8590", "#b8c8e4", "#b8ffe0", "#e4eeff", "#e8fff8"},
    "frozenspire": {"#14a070", "#2a8aa8", "#2c5a60", "#3fe0a0", "#5e6e74", "#6a7ea8", "#6ad8e8", "#8a8590", "#b8c8e4", "#b8ffe0", "#e4eeff", "#e8fff8"},
    "frozenspire2": {"#14a070", "#2a8aa8", "#2c5a60", "#3fe0a0", "#5e6e74", "#6a7ea8", "#6ad8e8", "#8a8590", "#b8c8e4", "#b8ffe0", "#e4eeff", "#e8fff8"},
    "glowmines": {"#1c7a70", "#3ac8b0", "#a8f4e4", "#ffd890"},
    "gs_hall": {"#4a3a66", "#5a5068", "#5e4c80", "#7a7090", "#8a8590", "#8aa0c8", "#b07a2a", "#e4eeff", "#e8fff8", "#ffc85a", "#fff0c0"},
    "gs_temple": {"#4a3a66", "#5a5068", "#5e4c80", "#7a7090", "#8a8590", "#8aa0c8", "#b07a2a", "#e4eeff", "#e8fff8", "#ffc85a", "#fff0c0"},
    "helheim": {"#2a8aa8", "#3a2458", "#4a4060", "#5e5480", "#6a3fa8", "#6a7ea8", "#6ad8e8", "#8a8590", "#a86890", "#b8c8e4", "#c09060", "#d6b8ff", "#e4eeff", "#e8a8c8", "#e8fff8", "#ffd8a0"},
    "hh_archive": {"#2a8aa8", "#3a2458", "#4a4060", "#5e5480", "#6a3fa8", "#6a7ea8", "#6ad8e8", "#8a8590", "#a86890", "#b8c8e4", "#c09060", "#d6b8ff", "#e4eeff", "#e8a8c8", "#e8fff8", "#ffd8a0"},
    "hh_shore": {"#2a8aa8", "#3a2458", "#4a4060", "#5e5480", "#6a3fa8", "#6a7ea8", "#6ad8e8", "#8a8590", "#a86890", "#b8c8e4", "#c09060", "#d6b8ff", "#e4eeff", "#e8a8c8", "#e8fff8", "#ffd8a0"},
    "iceglow": {"#0c1220", "#14a070", "#2a8aa8", "#3fe0a0", "#6a7ea8", "#6ad8e8", "#8a8590", "#b8c8e4", "#b8ffe0", "#e4eeff", "#e8fff8"},
    "jotunheim": {"#14a070", "#2a8aa8", "#3fe0a0", "#6ad8e8", "#b8ffe0"},
    "jt_hall": {"#14a070", "#2a8aa8", "#3fe0a0", "#6ad8e8", "#b8ffe0"},
    "lavafalls": {"#4a4650", "#8a8590", "#e8fff8", "#ffb066", "#ffe0a0"},
    "mp_hall": {"#4a4650", "#8a8590", "#e8fff8", "#ffb066", "#ffe0a0"},
    "muspelheim": {"#4a4650", "#8a8590", "#e8fff8", "#ffb066", "#ffe0a0"},
    "nf_home": {"#0c1220", "#14a070", "#2a8aa8", "#3fe0a0", "#6a7ea8", "#6ad8e8", "#8a8590", "#b8c8e4", "#b8ffe0", "#e4eeff", "#e8fff8"},
    "niflheim": {"#0c1220", "#14a070", "#2a8aa8", "#3fe0a0", "#6a7ea8", "#6ad8e8", "#8a8590", "#b8c8e4", "#b8ffe0", "#e4eeff", "#e8fff8"},
    "ossuary": {"#2a8aa8", "#3a2458", "#4a4060", "#5e5480", "#6a3fa8", "#6a7ea8", "#6ad8e8", "#8a8590", "#a86890", "#b8c8e4", "#c09060", "#d6b8ff", "#e4eeff", "#e8a8c8", "#e8fff8", "#ffd8a0"},
    "ossuary2": {"#2a8aa8", "#3a2458", "#4a4060", "#5e5480", "#6a3fa8", "#6a7ea8", "#6ad8e8", "#8a8590", "#a86890", "#b8c8e4", "#c09060", "#d6b8ff", "#e4eeff", "#e8a8c8", "#e8fff8", "#ffd8a0"},
    "reliquary": {"#4a3a66", "#5a5068", "#5e4c80", "#7a7090", "#8a8590", "#8aa0c8", "#b07a2a", "#e4eeff", "#e8fff8", "#ffc85a", "#fff0c0"},
    "reliquary2": {"#4a3a66", "#5a5068", "#5e4c80", "#7a7090", "#8a8590", "#8aa0c8", "#b07a2a", "#e4eeff", "#e8fff8", "#ffc85a", "#fff0c0"},
    "rimecaves": {"#14a070", "#2a8aa8", "#3fe0a0", "#6ad8e8", "#b8ffe0"},
    "svartalfheim": {"#1c7a70", "#3ac8b0", "#a8f4e4", "#ffd890"},
    "vh_garden": {"#7fd8ff", "#b02a80", "#b6ff4a", "#e0f6ff", "#ff3fb4", "#ffa8de"},
    "vh_village": {"#7fd8ff", "#b02a80", "#b6ff4a", "#e0f6ff", "#ff3fb4", "#ffa8de"},
}


# Shared atlases are checked once per area that references them. The histogram depends only on the pixels.
_COLOUR_CACHE = {}


def colours(path, box=None):
    key = (str(Path(path).resolve()), box)
    hit = _COLOUR_CACHE.get(key)
    if hit is not None:
        return hit
    im = Image.open(path).convert("RGBA")
    if box:
        im = im.crop(box)
    hit = Counter("#%02x%02x%02x" % p[:3] for p in (im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata()) if p[3] > 0)
    _COLOUR_CACHE[key] = hit
    return hit


def _resolve_ref(base, ref):
    """shared/... lives at the game root; any other relative ref lives under base."""
    if not isinstance(ref, str) or not ref:
        return None
    if ref.startswith("shared/"):
        return GAME / ref
    return base / ref


def _logical_stem(stem):
    """Sheet allow-lists use the original name before deduplication."""
    if len(stem) > 9 and stem[8] == "_" and all(c in "0123456789abcdef" for c in stem[:8]):
        return stem[9:]
    return stem


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--areas", default="")
    ap.add_argument("--extra", nargs="*", default=[], help="extra effect atlases (e.g. staged packs)")
    a = ap.parse_args()
    pal = set(cs.load_biome("cozy-village", None)["colors"].values())
    areas = [x for x in a.areas.split(",") if x] or sorted(p.parent.name for p in (GAME / "areas").glob("*/scene.json"))
    fails, n = [], 0

    def judge(path, allowed, label, what=""):
        nonlocal n
        allowed = allowed | cs.area_palette(path)   # [VANAHEIM] vanaheim-gloom area palette (vh areas / staged pack only)
        n += 1
        off = {k: v for k, v in colours(path).items() if k not in allowed}
        if off:
            fails.append(f"{label}: {path.relative_to(GAME) if GAME in path.parents else path}{what} off-palette "
                         + ", ".join(f"{k}x{v}" for k, v in sorted(off.items(), key=lambda kv: -kv[1])[:6]))

    # [HELHEIM] one-time scoped exception approved by the check's owner (Cozy Builder, 2026-10-21), per Art's Helheim READY note
    # (/workspace/hearthmoor-staging/art/helheim/READY.txt): violet #a45cf0 / #3a2458 on these sheet + role rows only. No global allowance.
    HH_SHEET_NEON = {(sheet, role): {"#a45cf0", "#3a2458"} for sheet, role in (
        ("hhelite", "odric"), ("hhenemy", "gloam_knight"),
        ("boss_mordrath", "mordrath"), ("boss_mordrath", "mordrath_p2"), ("boss_mordrath", "mordrath_p3"))}
    fx_ok = pal | NEON | ORB_NEON | FX_GD1030
    for ar in areas:
        area_dir = GAME / "areas" / ar
        art = area_dir / "public/art"
        scene_path = area_dir / "scene.json"
        scene = json.loads(scene_path.read_text()) if scene_path.is_file() else {}
        for k in ("spells", "particles", "gamefx"):
            seen = set()
            block = scene.get(k) if isinstance(scene.get(k), dict) else {}
            targets = []
            ref = _resolve_ref(area_dir, block.get("image"))
            if ref is not None and ref.is_file():
                targets.append(ref)
            folder = art / k
            if folder.is_dir():
                targets.extend(sorted(folder.glob("*.png")))
                targets.extend(sorted(folder.glob("*.webp")))
            extra = AREA_FX_ALLOW.get(ar, set()) if k == "gamefx" else set()
            for img in targets:
                img = img.resolve()
                if img in seen:
                    continue
                seen.add(img)
                # Virtual area path: vanaheim-gloom follows the area even when the file lives in shared/.
                judge(img, fx_ok | extra | cs.area_palette(art / k / img.name), "effect")
        seen = set()
        atlas = scene.get("atlas") if isinstance(scene.get("atlas"), dict) else {}
        atlas_json = _resolve_ref(area_dir, atlas.get("json"))
        sheet_base = atlas_json.parent if atlas_json is not None else art / "sprite"
        actors_meta = json.loads(atlas_json.read_text()) if atlas_json is not None and atlas_json.is_file() else {}
        sprite_pairs = []

        def add_sprite(img, jp):
            if img is None or not img.is_file():
                return
            key = img.resolve()
            if key in seen:
                return
            seen.add(key)
            sprite_pairs.append((key, jp.resolve() if jp is not None and jp.is_file() else None))

        add_sprite(_resolve_ref(area_dir, atlas.get("image")), atlas_json)
        for sheet in (actors_meta.get("sheets") or {}).values():
            if not isinstance(sheet, dict):
                continue
            add_sprite(_resolve_ref(sheet_base, sheet.get("image")), _resolve_ref(sheet_base, sheet.get("json")))
        sprite_dir = art / "sprite"
        if sprite_dir.is_dir():
            for p in sorted(sprite_dir.glob("*.png")) + sorted(sprite_dir.glob("*.webp")):
                add_sprite(p, p.with_suffix(".json"))
        for img, jp in sprite_pairs:
            meta = json.loads(jp.read_text()) if jp is not None else {}
            stem = _logical_stem(img.stem)
            area_pal = cs.area_palette(art / "sprite" / img.name)
            roles = meta.get("roles", {})
            if not roles or "frame" not in meta:
                judge(img, pal | area_pal, "sprite"); continue
            # per role row: pets get their scoped neon, orb roles get ORB_NEON, everything else biome only
            fw, fh = meta["frame"] if isinstance(meta["frame"], list) else (meta["frame"], meta["frame"])
            im_w = Image.open(img).size[0]
            for r, rv in roles.items():
                if "row" not in rv or rv.get("sheet"):
                    continue
                allowed = pal | set(cs.NEON_PETS_ALLOW.get(r, ())) | set(SPRITE_NEON_GD1030.get(r, ())) | area_pal
                allowed |= MOSS_GLOW_ALLOW.get((stem, r), set())
                allowed |= HH_SHEET_NEON.get((stem, r), set())
                if stem == "boss_nettlecrown":   # [VANAHEIM] scoped: this sheet + role only (check_sprite.VANA_NEON_ALLOW)
                    allowed |= set(cs.VANA_NEON_ALLOW.get(r, ()))
                if r.startswith(("orb_", "glow_orb")):
                    allowed |= NEON | ORB_NEON
                n += 1
                off = {c: v for c, v in colours(img, (0, rv["row"] * fh, im_w, (rv["row"] + 1) * fh)).items() if c not in allowed}
                if off:
                    fails.append(f"sprite: {img.relative_to(GAME)} role {r} off-palette "
                                 + ", ".join(f"{k}x{v}" for k, v in sorted(off.items(), key=lambda kv: -kv[1])[:6]))
    for p in list((GAME / "art").glob("*/*fx*.png")) + [Path(x) for x in a.extra]:
        judge(p.resolve(), fx_ok, "effect")
    ui = GAME / "art" / "ui"
    for p in sorted(ui.glob("frame_*.png")) + sorted(ui.glob("panel_frames.png")) + sorted((ui / "pulse").glob("*.png")):
        judge(p, pal | NEON | UI_FILLS, "menu/UI")
    print(f"palette: {n} atlases / sprite rows checked, {len(fails)} failing")
    for f in fails:
        print("  FAIL", f)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
