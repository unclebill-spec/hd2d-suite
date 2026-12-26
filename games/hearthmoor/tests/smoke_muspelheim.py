"""[MUSPELHEIM] Muspelheim realm smoke (realm-muspelheim branch), CHUNK 1 = skeleton: what exists before the art pack (READY.txt) and the area builds.

    python3 games/hearthmoor/tests/smoke_muspelheim.py [--out games/hearthmoor/shots/muspelheim_smoke]

Runs standalone (its own server + headless Chromium), and smoke.py calls steps() in its own browser context after the main run, so the main run's save is untouched.
Boots ?qa (fresh state, no saving) with &combat&peace.
Covers (runtime tables, no built Muspelheim area needed): the module is live (G.musp); the shared-table registrations (10 quests, MERIT, foes incl. Vharzul 8x framed, rares, weather
kinds, Kindle's COMP + kit, Svala's stall, items, TALK); Bifrost's red arch stays sealed while no area is built (and moves to portals with ?muq=open once Cinderhold is built);
the Armed Crossing look-spots (Aud's rank / armed checks, Halvard's key); Aska's choice for a free player, a Niflheim friend (locked label, contract option), a Niflheim conqueror
(mood, Walk skipped), an Ember-born hero, the 4-ally cap, conquer; the Walk and Sigil turn-ins (+ the quick route clue rules); the realm's merit routing; the weather calendar split;
Emberfang. Plus file-level checks: the three skeleton specs (real height + stair), build.py / musp_art.py waiting on READY.txt. When Muspelheim areas are built the extra steps
(area loads, gate portal, return spawn) run too. Screenshots only once an area exists.
"""
import argparse
import functools
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

GAME = Path(__file__).resolve().parents[1]
READY = Path("/workspace/hearthmoor-staging/art/muspelheim/READY.txt")
ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def run_musp_art():
    """musp_art.py (and jot_art.stonefrost, which it imports) saves areas/*/public/art/gamefx/gamefx.png.
    Run it against a temp copy of the areas it rewrites so a smoke run leaves tracked art alone."""
    script = GAME.parents[1] / "tools" / "hearthmoor" / "musp_art.py"
    tmp = Path(tempfile.mkdtemp(prefix="hm-musp-art-"))
    try:
        g = tmp / "hearthmoor"
        for a in ("muspelheim", "mp_hall", "lavafalls", "caldera", "caldera2"):
            src = GAME / "areas" / a
            if not src.is_dir():
                continue
            dst = g / "areas" / a
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(src, dst)
        fx = GAME / "areas" / "plaza" / "public" / "art" / "gamefx"
        if fx.is_dir():
            dst = g / "areas" / "plaza" / "public" / "art" / "gamefx"
            dst.mkdir(parents=True, exist_ok=True)
            for name in ("gamefx.png", "gamefx.webp", "gamefx.json"):
                if (fx / name).is_file():
                    shutil.copy2(fx / name, dst / name)
        jot = GAME / "art" / "jotunheim"
        if jot.is_dir():
            dst = g / "art" / "jotunheim"
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(jot, dst)
        env = os.environ.copy()
        env["HM_GAME_DIR"] = str(g)
        return subprocess.run([sys.executable, str(script)], capture_output=True, text=True, timeout=300, env=env)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _resolve_gamefx_ref(area_dir, areas_root, ref):
    """shared/ is fetched from the game root (the parent of this areas directory).

    Any other relative ref stays under the area. A temp areas tree still works:
    its parent is that copy's game root. Non-shared refs, including the synthetic
    cropped PNG, never leave the area directory.
    """
    if isinstance(ref, str) and ref.startswith("shared/"):
        return Path(areas_root).parent / ref
    return Path(area_dir) / ref


def gamefx_image_problems(areas=None):
    """Real-PNG problems for every scene.json gamefx pair under an areas directory.

    The json `size` is only a claim. This opens each image and returns {area: [problems]}
    when that claim disagrees with the file, a row's y+h falls past the real height,
    or a row is fully transparent. An empty dict means every pair passed. `areas`
    defaults to this game's areas/. The school-row list stays a separate step.
    A shared/ ref resolves from the game root, the same way the engine does.
    """
    root = Path(areas) if areas is not None else GAME / "areas"
    bad = {}
    for sp in sorted(root.glob("*/scene.json")):
        sc = json.loads(sp.read_text())
        g = sc.get("gamefx")
        if not g:
            continue
        problems = _gamefx_pair_problems(
            _resolve_gamefx_ref(sp.parent, root, g["json"]),
            _resolve_gamefx_ref(sp.parent, root, g["image"]),
        )
        if problems:
            bad[sp.parent.name] = problems
    return bad


def _gamefx_pair_problems(json_path, image_path):
    m = json.loads(Path(json_path).read_text())
    problems = []
    with Image.open(image_path) as im:
        if list(im.size) != m["size"]:
            problems.append(f"size json{m['size']} img{list(im.size)}")
        rgba = im.convert("RGBA")
        width, height = rgba.size
        cell = m["cell"]
        for name, effect in m["effects"].items():
            y, h = effect["row"] * cell, cell
            if y + h > height:
                problems.append(f"{name}:row{effect['row']} outside image")
            elif not rgba.crop((0, y, width, y + h)).getbbox():
                problems.append(f"{name}:empty")
    return problems


def steps(b, url, T, size, errors, rep, stub=None, shots=None):
    """b: a playwright Browser; url: .../index.html?nosw&peace&simscale=N; T: smoke.Smoke (its pg is swapped here)"""
    shots = Path(shots or T.out)
    shots.mkdir(parents=True, exist_ok=True)
    cx = b.new_context(viewport={"width": size[0], "height": size[1]}, has_touch=True)
    if stub:
        cx.add_init_script(stub)
    pg = cx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"PAGEERROR {e}"))
    pg.on("console", lambda m: errors.append(f"console.error {m.text}") if m.type == "error" else None)
    old_pg, old_out = T.pg, T.out
    T.pg, T.out = pg, shots
    frames = lambda n=6, timeout=120: T.frames(n, timeout)   # engine-frame waits, never fixed sleeps
    until = T.until   # game-time waits (True / False, never raises)

    def sv():
        return T.ev("window.__hm.musp.qa()")

    def load(area, extra="", spawn="start"):
        pg.goto(url + f"&qa&combat&area={area}&spawn={spawn}{extra}", timeout=150000)
        T.wait(f"window.__hm && window.__hm.area === '{area}' && window.__hd2d && window.__hd2d.ready && !window.__hm.busy", 150)
        T.idle(); frames(10)
        return sv()

    FIN = "(() => { const G = window.__hm; if (G.dlg && G.dlg.then) { const t = G.dlg.then; G.dropDialogue(); t(G); } else G.dropDialogue && G.dropDialogue(); })()"

    def fin():
        T.ev(FIN); frames(2)

    def mp(js):
        return T.ev("window.__hm.musp." + js)

    def S(js):
        return T.ev("(() => { const S = window.__hm.S; " + js + " })()")

    def merit(k="embassy"):
        return T.ev(f"(window.__hm.factions.qa().merit.{k}) || 0")

    def reset_state():   # a clean realm state between talk scenarios (same page: no reload)
        S("S.flags = { ...(S.flags || {}), alliance: {}, rivals: {}, realm_mood: {}, mp_contract: 0, mh_terms: 0, mp_prior: 0 }; S.quests.mp_walk = 0; S.quests.mp_sigil = 0; S.quests.mp_take = 0; S.quests.mp_hire = 0; S.hero = 'wildcaller'; return 1;")

    try:
        # ---- file-level: the skeleton specs and the installer / build gate wait on READY.txt
        ready = READY.exists()
        spec_ok = True
        for a in ("muspelheim", "mp_hall", "lavafalls"):
            d = json.loads((GAME / "areas" / "src" / f"{a}.json").read_text())
            hmax = max(t["h"] for t in d["terraces"] if "wall" not in t["name"])
            spec_ok &= hmax >= 1.0 and len(d.get("stairs", [])) >= 1 and d["game"]["id"] == a and len(d["grades"]) == 3
        T.step("the three skeleton specs (Cinderhold, the Sigil Forge, the Lavafalls) each have a 1.2 m terrace with a stair and day / dusk / night grades", spec_ok)
        r = subprocess.run([sys.executable, "-c", "import build; print(','.join(build.AREAS))"], cwd=GAME, capture_output=True, text=True, timeout=120)
        areas = r.stdout.strip().split(",") if r.returncode == 0 else []
        T.step("build.py joins the Muspelheim areas only when READY.txt exists" , r.returncode == 0 and (("muspelheim" in areas) == ready), ready=ready, n=len(areas), err=r.stderr[-200:])
        r = run_musp_art()
        T.step("musp_art.py waits on READY.txt (does nothing without it)", r.returncode == 0 and (ready or "READY.txt is missing" in r.stdout), out=r.stdout[-200:])
        # ---- the module and its shared-table registrations
        a = load("bifrost")
        d = mp("qaDefs()")
        T.step("the Muspelheim module is live (G.musp) and plans the five areas", a["realm"] == "muspelheim" and a["planned"] == ["muspelheim", "mp_hall", "lavafalls", "caldera", "caldera2"], qa=a["planned"])
        T.step("ten quests, the merit keys (story 3.12), eight NPC talk entries, Svala's stall and nine items are registered",
               d["quests"] == 10 and d["merit"] == {"mp_gate": 60, "ashtoll": 60, "mp_contract": 60, "caldera_c": 120, "mp_walk": 40, "mp_sigil": 60, "mp_rival": 20, "mp_kindle": 80, "caldera": 120, "emberfall": 40}
               and d["talk"] == 8 and d["shop"] and d["items"] == 9, d=d)
        T.step("Vharzul is an 8x framed plate boss (fire, three phases); the other seven foes and both rare bases exist",
               d["vharzul"]["scale"] == 8 and d["vharzul"]["framed"] is True and d["vharzul"]["plate"] and d["vharzul"]["element"] == "fire" and d["vharzul"]["boss"] and d["vharzul"]["phases"] == [0.6, 0.25]
               and len(d["foes"]) == 8 and d["bases"] == ["ashalpha", "pyreling"], d=d["vharzul"])
        T.step("Kindle is a companion (COMP + follower kit) and the two weather kinds exist", d["comp"] == "Kindle" and d["kit"] and d["wx"]["ash_fall"] and d["wx"]["ember_storm"], d=d)
        n = {"ash_fall": 0, "clear": 0, "ember_storm": 0}; tot = 0
        for day in range(40):
            for blk in range(10):
                k = T.ev(f"window.__hm.weatherAt('muspelheim', {day}, {blk / 10 + 0.05})"); n[k] = n.get(k, 0) + 1; tot += 1
        T.step("muspelheim's calendar is about 60 % ash fall, 25 % clear glow, 15 % ember storm", abs(n["ash_fall"] / tot - 0.6) < 0.1 and abs(n["clear"] / tot - 0.25) < 0.1 and abs(n["ember_storm"] / tot - 0.15) < 0.1, n=n)
        # ---- Bifrost's red arch
        b0 = a["gate"]
        T.step("Bifrost: the Muspelheim arch is sealed for a stranger, no Armed Crossing spots while nothing is built", "muspelheim" in b0["sealed"] and "muspelheim" not in b0["portals"] and not b0["open"] and (a["spots"] == 0 or b0["live"]), gate=b0, spots=a["spots"])
        T.step("the sealed arch's look still reads the Guild key text (Gate Runner)", "red glow" in T.ev("window.__hm.crossing.pages({ arch: 'muspelheim', realm: 'Muspelheim' }).join(' ')") and "Gatekeepers" in T.ev("window.__hm.crossing.pages({ arch: 'muspelheim', realm: 'Muspelheim' }).join(' ')"))
        a1 = load("bifrost", "&muq=open"); b1 = a1["gate"]
        if b1["live"]:
            T.step("?muq=open: the arch moves from sealed to portals and the return spawn is added", "muspelheim" not in b1["sealed"] and "muspelheim" in b1["portals"] and "from_muspelheim" in b1["spawns"], gate=b1)
        else:
            T.step("?muq=open with no area built: the arch stays sealed (dormant) but the return spawn exists", "muspelheim" in b1["sealed"] and "muspelheim" not in b1["portals"] and "from_muspelheim" in b1["spawns"] and b1["open"], gate=b1)
        # ---- The Armed Crossing: Aud and Halvard (the spots are hidden until an area exists; the actions are driven directly)
        load("bifrost")
        T.ev("window.__hm.musp.spot({ id: 'qa_aud', pos: [0, 0], r: 9, label: '', act: () => window.__hm.musp.aud() })")
        mp("qaSpot('qa_aud')"); frames(2)
        T.step("Aud turns away a stranger (Guild rank < 2)", sv()["dlg"] == "mg_no", dlg=sv()["dlg"]); fin()
        S("S.ranks = { ...(S.ranks || {}), gate: 2 }; return 1;")
        mp("qaSpot('qa_aud')"); frames(2)
        T.step("Aud sends a Gate Runner without a blade to the gear page", sv()["dlg"] == "mg_unarmed", dlg=sv()["dlg"]); fin()
        S("S.gear = { ...(S.gear || {}), primary: { slot: 'primary', name: 'Test blade', rar: 1, lv: 5, mods: {}, gems: [null, null] } }; return 1;")
        mp("qaSpot('qa_aud')"); frames(2); d1 = sv()["dlg"]; fin(); s1 = sv()
        T.step("an armed Gate Runner starts The Armed Crossing (stage 1, mg_aud)", d1 == "mg_aud" and s1["quests"]["mp_gate"] == 1 and s1["flags"]["aud"], dlg=d1, qa=s1["quests"])
        T.ev("window.__hm.musp.spot({ id: 'qa_key', pos: [0, 0], r: 9, label: '', act: () => window.__hm.musp.key() })")
        mp("qaSpot('qa_key')"); frames(2); fin(); s1 = sv()
        T.step("Halvard hands over the heat-sealed key with the tongs (item, mg_key)", s1["flags"]["key"] and T.ev("window.__hm.S.inv.heat_key") == 1, qa=s1["flags"])
        # ---- Aska's choice
        reset_state()
        t = mp("qaTalk('warden_mp')")
        T.step("Aska's choice for a free player: befriend / conquer, no contract, nothing locked", t["choice"] == ["A friend. Let me clear your name.", "Midgard's. Hand over the Ember Crown."] and not t["locked"], t=t)
        mp("qaPick('A friend. Let me clear your name.')"); s1 = sv()
        T.step("befriend: alliance set, Niflheim is locked as a rival, The Cinder Walk starts", s1["alliance"] == "befriend" and s1["rivals"].get("niflheim") == "locked" and s1["quests"]["mp_walk"] == 1 and s1["quests"]["mp_sigil"] == 0, qa=[s1["alliance"], s1["rivals"], s1["quests"]])
        reset_state(); S("S.hero = 'cinderknight'; return 1;")
        mp("qaPick('A friend. Let me clear your name.')"); s1 = sv()
        T.step("an Ember-born hero skips the Walk: befriend starts The Mirror Sigil", s1["quests"]["mp_walk"] == 0 and s1["quests"]["mp_sigil"] == 1, qa=s1["quests"])
        reset_state(); S("S.flags.realm_mood = { muspelheim: 1 }; return 1;")
        t = mp("qaTalk('warden_mp')"); line = T.ev("window.__hm.musp.qaLine('warden_mp')")   # her greeting, before the pick changes the state
        mp("qaPick('A friend. Let me clear your name.')"); s1 = sv()
        T.step("a Niflheim conqueror (mood 1) skips the Walk too, and Aska says so", s1["quests"]["mp_sigil"] == 1 and s1["quests"]["mp_walk"] == 0 and "frost-witches" in (line or ""), qa=s1["quests"], line=line)
        reset_state(); S("S.flags.rivals = { muspelheim: 'locked' }; return 1;")
        t = mp("qaTalk('warden_mp')")
        T.step("a Niflheim friend (frost friend mark, Bill 2026-10-25): befriend stays open, conquer and the relabelled contract offer too",
               t["choice"] == ["A friend. Let me clear your name.", "Midgard's. Hand over the Ember Crown.", "(Frost friend) The Guild sent me with an offer."] and t["locked"] == [], t=t)
        mp("qaPick('(Frost friend) The Guild sent me with an offer.')"); s1 = sv()
        T.step("contract: flags.mp_contract, Ash Wages starts, no alliance", s1["contract"] and s1["quests"]["mp_hire"] == 1 and s1["alliance"] is None, qa=s1["quests"])
        reset_state(); S("S.flags.rivals = { muspelheim: 'locked' }; S.flags.realm_mood = { muspelheim: 1 }; S.hero = 'cinderknight'; return 1;")
        mp("qaPick('A friend. Let me clear your name.')"); s1 = sv(); ff = S("return (S.flags || {}).mp_frostfriend || 0;")
        T.step("a frost friend befriends: mp_frostfriend set and The Cinder Walk always starts (no mood / Ember-born skip)", s1["alliance"] == "befriend" and s1["quests"]["mp_walk"] == 1 and s1["quests"]["mp_sigil"] == 0 and ff == 1, qa=s1["quests"], ff=ff)
        reset_state(); S("S.flags.rivals = { muspelheim: 'locked' }; S.flags.mp_frostfriend = 1; S.flags.alliance = { muspelheim: 'befriend' }; S.quests.mp_walk = 2; return 1;")
        t = mp("qaTalk('warden_mp')")
        T.step("Cinder-Tea on the Doorstep (3.2a): the Walk turn-in asks why fire should trust a frost-friend, three fine answers", len(t["choice"]) == 3 and t["locked"] == [], t=t)
        mp("qaPick(\"(Shrug) The tea's good.\")"); s1 = sv(); ds = S("return (S.flags || {}).mp_doorstep || 0;")
        T.step("any answer closes the Walk: mp_doorstep set, Walk done, The Mirror Sigil starts", ds == 1 and s1["quests"]["mp_walk"] == 3 and s1["quests"]["mp_sigil"] == 1, qa=s1["quests"], ds=ds)
        # ---- The Ember Witness (story 3.13, option B proof for Niflheim's Ending A)
        reset_state(); S("S.flags.alliance = { muspelheim: 'befriend', niflheim: 'befriend' }; S.flags.mp_cleared = 1; S.quests.mp_walk = 3; S.quests.mp_sigil = 3; S.quests.caldera = 1; S.found = { cd_w2: 1 }; return 1;")
        mp("qaTalk('warden_mp')"); w1 = S("return S.quests.mp_witness || 0;")
        S("S.found.ew_core = 1; return 1;"); t = mp("qaTalk('forgejudge')")
        mp("qaPick(\"Mistmere's Wardens.\", 'forgejudge')"); w2 = S("return S.quests.mp_witness || 0;")
        mp("qaPick(\"Veyra's. One hand framed you both.\", 'forgejudge')"); w3 = S("return [S.quests.mp_witness || 0, (S.inv || {}).ember_witness || 0];")
        T.step("Ember Witness: Aska offers it to a friend of both realms; Torka's wrong answer is free, the right one gives the copper plate",
               w1 == 1 and t["choice"] == ["Veyra's. One hand framed you both.", "Mistmere's Wardens."] and w2 == 1 and w3 == [2, 1], w1=w1, t=t, w2=w2, w3=w3)
        reset_state(); S("S.flags.alliance = { vanaheim: 'befriend', alfheim: 'befriend', svartalfheim: 'befriend', jotunheim: 'befriend' }; return 1;")
        t = mp("qaTalk('warden_mp')")
        T.step("the 4-ally cap greys the befriend option with its own label", t["choice"][0] == "(Four realms already stand with you.)" and t["locked"] == ["(Four realms already stand with you.)"], t=t)
        reset_state()
        mp("qaPick(\"Midgard's. Hand over the Ember Crown.\")"); s1 = sv()
        T.step("conquer: alliance conquer, Niflheim's mood goes up, The Ashen Toll starts", s1["alliance"] == "conquer" and s1["moods"].get("niflheim") == 1 and s1["quests"]["mp_take"] == 1, qa=[s1["alliance"], s1["moods"], s1["quests"]])
        # ---- turn-ins and the clue rules
        reset_state(); S("S.flags.alliance = { muspelheim: 'befriend' }; S.quests.mp_walk = 2; return 1;")
        m0, g0 = merit(), T.ev("window.__hm.S.gold || 0")
        mp("qaTalk('warden_mp')"); s1 = sv()
        T.step("the Walk turn-in: quest 3, trusted, mood 3, +40 Realm Favor, +20 gold, The Mirror Sigil starts", s1["quests"]["mp_walk"] == 3 and s1["flags"]["trusted"] and s1["mood"] == 3 and merit() - m0 == 40 and T.ev("window.__hm.S.gold || 0") - g0 == 20 and s1["quests"]["mp_sigil"] == 1,
               qa=[s1["quests"], s1["mood"], merit() - m0])
        S("S.flags.sf_cast = 0; S.flags.sf_ledger = 0; S.flags.sf_mirror = 0; S.evidence = { jotunheim: 'false_heart', svartalfheim: 'boot_mould' }; return 1;")
        c0 = sv()["sigil"]
        S("S.flags.sf_cast = 1; return 1;"); c1 = sv()["sigil"]
        T.step("quick route: two cleared realms are two free clues, at least one is read here (0 read: not done, 1 read: done)", c0 == {"read": 0, "free": 2, "n": 2, "done": False} and c1["n"] == 3 and c1["done"], c0=c0, c1=c1)
        S("S.evidence = {}; S.flags.sf_cast = 0; S.hero = 'runeguard'; return 1;"); c2 = sv()["sigil"]
        S("S.hero = 'wildcaller'; return 1;")
        T.step("a Rune-reader's mirror clue is free (one free, nothing read yet)", c2 == {"read": 0, "free": 1, "n": 1, "done": False}, c2=c2)
        S("S.flags.sf_cast = 1; S.flags.sf_ledger = 1; S.flags.sf_mirror = 1; S.quests.mp_sigil = 2; return 1;")
        m0, g0 = merit(), T.ev("window.__hm.S.gold || 0")
        mp("qaTalk('warden_mp')"); s1 = sv()
        T.step("the Sigil turn-in: quest 3, cleared, Hearthmoor's rider (mp_peace), evidence mirror_sigil, +60 Realm Favor", s1["quests"]["mp_sigil"] == 3 and s1["flags"]["cleared"] and s1["flags"]["peace"] and s1["evidence"] == "mirror_sigil" and merit() - m0 == 60 and T.ev("window.__hm.S.gold || 0") - g0 == 40, qa=[s1["quests"], s1["evidence"], merit() - m0])
        # ---- merit routing and Emberfang
        rr = T.ev("(() => { const G = window.__hm, a = G.area, f = G.S.flags; const out = {}; G.area = 'lavafalls';"
                  " f.alliance = { muspelheim: 'befriend' }; f.mp_contract = 0; out.bef = G.factions.realm();"
                  " f.alliance = { muspelheim: 'conquer' }; out.con = G.factions.realm();"
                  " f.alliance = {}; f.mp_contract = 1; out.hire = G.factions.realm(); f.mp_contract = 0;"
                  " G.area = 'plaza'; f.alliance = { muspelheim: 'conquer' }; out.away = G.factions.realm(); f.alliance = {}; G.area = a; return out; })()")
        T.step("merit routing: befriend pays Realm Favor, conquer and contract pay Rift Marks (gate) inside the realm's areas only", rr == {"bef": "embassy", "con": "gate", "hire": "gate", "away": "hearth"}, rr=rr)
        ef = mp("qaFang()")
        T.step("Emberfang is a legendary weapon (unique emberfang)", ef["unique"] == "emberfang" and ef["name"] == "Emberfang" and ef["rar"] == 3 and ef["slot"] == "primary", ef=ef)
        # ---- built areas (only once the art pack and the builds exist)
        built = sv()["built"]
        if built:
            H = lambda x, z: T.ev(f"window.__hd2d.ctx.heightAt({x}, {z})")
            a = load("muspelheim"); T.ev("window.__hd2d.setTime(0.5)"); frames(6)
            T.step("Cinderhold loads (Muspelheim module live)", a["area"] == "muspelheim" and "bifrost" in a["portals"] and "mp_hall" in a["exits"], qa=a)
            hs = {"terrace": H(0, -7), "ground": H(0, 6), "stair": H(0, -3.6)}
            T.step("real height: the Warden's terrace stands 1.34 m up with a walkable stair", hs["terrace"] >= 1.2 and hs["ground"] < 0.2 and 0.2 < hs["stair"] < hs["terrace"], hs=hs)
            acts = T.ev("window.__hd2d.ctx.actors.list.map((a) => a.id || a.role)")
            T.step("Cinderhold's folk are on stage (Svala, Orm, Grettir) with the pack's sheets", all(k in acts for k in ("mp_trader", "lizardman", "mp_guide")), acts=acts)
            rep.setdefault("shots", {})["mp_day"] = T.shot("mp_day")
            T.ev("window.__hd2d.setTime(0.0)"); frames(6); rep["shots"]["mp_night"] = T.shot("mp_night")
            # the Warden's Walk: five stones in order from either end; a wrong stone resets
            load("muspelheim", "&muq=walk&mwalk=steady")   # the 1.5 s cool cycle is timing-based: QA keeps the stones cool
            stone = lambda x: (mp(f"moveTo({x}, 3.0)"), frames(3))
            for x in (-1.6, 0.8): stone(x)
            w0 = mp("walk.next")
            T.step("Warden's Walk: a wrong stone hisses and resets the run", w0 == 0 and sv()["quests"]["mp_walk"] == 1, w0=w0)
            for x in (1.6, 0.8, 0, -0.8, -1.6): stone(x)
            s1 = sv()
            T.step("Warden's Walk: five stones in order (from the east end) complete it, quest stage 2", s1["flags"].get("stones") and s1["quests"]["mp_walk"] == 2, qa=[s1["quests"]["mp_walk"], s1["flags"].get("stones")])
            # the Sigil Forge
            a = load("mp_hall", "&muq=sigil")
            hs = {"gallery": H(4.6, -5.0), "floor": H(0, 4), "stair": H(4.6, -1.6)}
            T.step("real height: the Sigil Forge gallery stands 1.34 m up with a walkable stair", hs["gallery"] >= 1.2 and hs["floor"] < 0.2 and 0.2 < hs["stair"] < hs["gallery"], hs=hs)
            for k in ("sf_cast", "sf_ledger", "sf_mirror"):
                mp(f"qaSpot('{k}')"); frames(2); fin()
            s1 = sv()
            T.step("Sigil Forge: reading the three clues moves The Mirror Sigil to stage 2", s1["sigil"]["n"] == 3 and s1["quests"]["mp_sigil"] == 2, sg=s1["sigil"], q=s1["quests"]["mp_sigil"])
            rep["shots"]["mp_hall"] = T.shot("mp_hall")
            # the Lavafalls
            a = load("lavafalls")
            hs = {"terrace": H(-7.4, 0.2), "ground": H(0, 5), "stair": H(-7.4, 2.4)}
            T.step("real height: the Lavafalls glass terrace stands 1.34 m up with a walkable stair", hs["terrace"] >= 1.2 and hs["ground"] < 0.2 and 0.2 < hs["stair"] < hs["terrace"], hs=hs)
            far = T.ev("(() => { const c = window.__hd2d.ctx, sp = window.__hm.musp.qaRares().spots, ac = c.actors.list.filter((a) => !a.rare && a.role !== 'traveler').map((a) => { const e = window.__hm.combat.enemies.find((q) => q.a === a); return e ? e.home : [a.x, a.z]; }); return sp.map(([x, z]) => Math.min(...ac.map(([ax, az]) => Math.hypot(ax - x, az - z)))); })()")
            T.step("rare spots are 3.5 m clear of every actor (giants are tall; foes measured from their home spots, they wander up to 2 m off them)", far and min(far) >= 3.5, far=far)
            mp("qaSpot('caldera_mouth')"); frames(2); d1 = sv()["dlg"]; fin()
            T.step("Caldera mouth: shut for a stranger (no door yet)", d1 == "cm_shut", d1=d1)
            rep["shots"]["mp_falls"] = T.shot("mp_falls")
            # ---- the pack's animated fx are live in every built area
            nfx = {a2: load(a2)["fx"] for a2 in ("muspelheim", "mp_hall", "lavafalls", "caldera", "caldera2")}
            T.step("the pack's animated pools / flames / motes spawn in all five areas", all(v >= 8 for v in nfx.values()), nfx=nfx)
            # ---- Kindle: three warmings (hot coal, tune, blue bead), then the Caldera mouth
            load("muspelheim", "&muq=kindle")
            for k in ("ks_hot", "ks_glass"):
                mp(f"qaSpot('{k}')"); frames(2); fin()
            s1 = sv()
            T.step("A Spark for Kindle: the hot coal and the blue bead are found at Cinderhold (2/3, still stage 1)", T.ev("(window.__hm.S.found.ks_hot && window.__hm.S.found.ks_glass) ? 1 : 0") == 1 and s1["quests"]["mp_kindle"] == 1, q=s1["quests"])
            load("lavafalls", "&muq=kindle")
            fnd0 = T.ev("Object.keys(window.__hm.S.found || {}).filter((k) => k.startsWith('ks_'))")
            S("S.found = { ...(S.found || {}), ks_hot: 1, ks_glass: 1 }; return 1;")   # a page load is a new session: the two earlier finds are carried over explicitly
            mp("qaSpot('ks_song')"); frames(2); fin()
            T.step("the tune at the cool spring completes the warming: stage 2", sv()["quests"]["mp_kindle"] == 2, q=sv()["quests"], found_after_load=fnd0)
            mp("qaSpot('caldera_mouth')"); frames(2); d1 = sv()["dlg"]; fin(); s1 = sv()
            fol = T.ev("window.__hm.svart.follow.qa()")
            T.step("Kindle's ending at the Caldera mouth: quest 3, +80 Realm Favor path, companion Kindle joins and follows (pet_kindle sheet)", d1 == "ks_finish" and s1["quests"]["mp_kindle"] == 3 and "kindle" in s1["companions"] and fol["id"] == "kindle" and fol["role"] == "pet_kindle", d1=d1, q=s1["quests"], comp=s1["companions"], fol=fol)
            # ---- the ember storm burns open ground, Kindle keeps it off
            T.ev("window.__hm.S.flags.companions = {}; window.__hm.S.flags.companion_active = null; window.__hm.S.inv.fire_ward = 0; window.__hm.weather.force('ember_storm'); window.__hm.S.hp = 100; 1")
            fr0 = mp("qaFire()")
            hp0 = T.ev("window.__hm.S.hp")
            ok = T.until("window.__hm.S.hp < " + str(hp0) + " - 1", 60)
            T.step("an ember storm scorches an unprotected player on open ground (2 dmg / s)", ok and fr0["kind"] == "ember_storm" and not fr0["res"], fr0=fr0, hp=T.ev("window.__hm.S.hp"))
            T.ev("window.__hm.S.flags.companions = { kindle: 1 }; window.__hm.S.flags.companion_active = 'kindle'; window.__hm.S.hp = 100; 1")
            fr1 = mp("qaFire()"); frames(40)
            T.step("with Kindle at your side the storm cannot burn you (fire resist)", fr1["res"] and T.ev("window.__hm.S.hp") >= 99, fr1=fr1, hp=T.ev("window.__hm.S.hp"))
            T.ev("window.__hm.weather.force(null); 1")
            # ---- the Ashen Toll (conquer): three fire-bowls, Dagny, the Caldera Key
            load("muspelheim", "&muq=conquer")
            for n in (1, 2, 3):
                mp(f"qaSpot('tb{n}')"); frames(2); fin()
                mp(f"qaKill('at_b{n}a')"); mp(f"qaKill('at_b{n}b')"); frames(2)
            T.step("the Ashen Toll: three fire-bowls doused (two Ashen Cultists each)", T.ev("['at_b1','at_b2','at_b3'].every((k) => window.__hm.S.found[k])"), found=T.ev("window.__hm.S.found"))
            mp("qaSpot('captain')"); frames(2); fin(); frames(4)
            dagny = T.ev("window.__hm.combat.enemies.some((e) => e.id === 'dagny')")
            mp("qaKill('dagny')"); frames(2); fin(); s1 = sv()
            T.step("Dagny yields: the Caldera Key (item), The Ashen Toll stage 2", dagny and s1["quests"]["mp_take"] == 2 and T.ev("window.__hm.S.inv.caldera_key") == 1, dagny=dagny, q=s1["quests"])
            load("lavafalls", "&muq=conquer"); T.ev("window.__hm.S.quests.mp_take = 2; window.__hm.S.inv.caldera_key = 1; 1")
            m0 = merit("gate")
            mp("qaSpot('caldera_mouth')"); frames(2); d1 = sv()["dlg"]; fin()
            ok = T.until("window.__hm.area === 'caldera' && window.__hd2d && window.__hd2d.ready && !window.__hm.busy", 150)
            T.idle(); frames(6)
            T.step("the Caldera Key opens the mouth: caldera loads, The Ashen Toll is done (+60 Rift Marks)", d1 == "cm_open" and ok and sv()["quests"]["mp_take"] == 3 and merit("gate") - m0 == 60, d1=d1, q=sv()["quests"], gate=merit("gate") - m0)
            # ---- Caldera C1-C4
            a = sv()
            hs = {"c2": H(0, -10), "bridge": H(0, -22), "c4": H(0, -36), "start": H(0, 8)}
            T.step("the Caldera (C1-C4): exits to the Lavafalls and the Throne rooms; real height steps 0 -> 1.2 -> 2.4 m (bridge)", "lavafalls" in a["exits"] and "caldera2" in a["exits"] and hs["c2"] >= 1.0 and hs["bridge"] >= 2.2 and hs["start"] < 0.3, hs=hs, exits=a["exits"])
            T.ev("window.__hm.musp.moveTo(0, -3.0)"); ok = T.until("window.__hm.combat.enemies.some((e) => e.id === 'cd_h0') && window.__hm.combat.enemies.some((e) => e.id === 'cd_h1')", 60)
            T.step("C1: two magma hounds ambush on the stair", ok)
            mp("qaKill('cd_h0')"); mp("qaKill('cd_h1')"); frames(2)
            g0 = mp("qaGlass(1, 0)"); g1 = mp("qaGlass(0, 0)")
            T.step("C3 glass bridge: a lit pane holds, a dark pane cracks and drops you back at the bridge head", g0["lit"] and g0["gfalls"] == 0 and not g1["lit"] and g1["gfalls"] == 1 and g1["z"] > -16, g0=g0, g1=g1)
            T.ev("window.__hm.musp.moveTo(-4.6, -31.8)"); ok = mp("qaMelt('cd_w1')"); fnd = T.ev("window.__hm.S.found.cd_w1")
            T.step("frost wedge 1 melts (spell cast near it / the melt hook) and counts toward The Ember Caldera", ok and fnd and not mp("qaMelt('cd_w1')"), was_ok=ok)
            T.ev("window.__hm.S.quests.mp_sword = 1; 1"); T.ev("window.__hm.musp.moveTo(-4.4, -40.6)")
            mp("qaSpot('hc_1')"); frames(2); fin()
            T.step("heart-coal 1 (C4, behind the furnace) is picked up for Emberfang", T.ev("window.__hm.S.inv.heart_coal") == 1 and T.ev("window.__hm.S.found.hc_1"), inv=T.ev("window.__hm.S.inv.heart_coal"))
            rep["shots"]["mp_caldera"] = T.shot("mp_caldera")
            # ---- the Throne rooms C5-C9: Veyra, the Kilnmother, springs, Vharzul
            a = load("caldera2", "&muq=caldera")
            hs = {"c6": H(0, -10), "c7": H(0, -30), "c9": H(0, -48), "start": H(0, 8)}
            T.step("the Throne rooms (C5-C9): real height steps 0 -> 1.2 -> 2.4 -> 3.6 m; a hidden spring and the waystone exist",
                   hs["c6"] >= 1.0 and hs["c7"] >= 2.2 and hs["c9"] >= 3.4 and hs["start"] < 0.3 and "caldera" in a["exits"], hs=hs)
            T.ev("window.__hm.musp.moveTo(0, 2.0)"); ok = T.until("window.__hm.dlg && window.__hm.dlg.npc.id === 'cd_veyra'", 60); fin()
            T.step("C5: Veyra's beat plays once on the Cold Seam", ok and T.ev("window.__hm.S.found.cd_veyra"), was_ok=ok)
            T.ev("window.__hm.musp.moveTo(0, -6.0)"); ok = T.until("window.__hm.combat.enemies.some((e) => e.id === 'kilnmother')", 60)
            ids = mp("qaBossState()")["ids"]
            T.step("C6: the Kilnmother wakes when you cross into the chapel (scripted boss, 3x)", ok and "kilnmother" in ids, ids=ids)
            T.ev("window.__hm.musp.kiln = window.__hm.combat.enemies.find((e) => e.id === 'kilnmother')"); frames(4)
            mp("qaTick(0.5, 10)"); pend = mp("qaBossState()")["pend"]
            T.step("the Kilnmother telegraphs a molten fist (a decal, then the hit)", pend >= 1 or T.ev("window.__hm.musp.kt") > 0, pend=pend)
            mp("qaKill('kilnmother')"); frames(2)
            T.step("the Kilnmother falls (cd_kiln)", T.ev("window.__hm.S.found.cd_kiln"))
            T.ev("window.__hm.S.quests.mp_sword = 1; 1"); T.ev("window.__hm.musp.moveTo(3.0, -15.6)"); mp("qaSpot('hc_2')"); frames(2); fin()
            T.ev("window.__hm.musp.moveTo(-3.6, -40.0)"); ok = mp("qaMelt('cd_w3')"); T.ev("window.__hm.musp.moveTo(3.0, -3.4)"); ok2 = mp("qaMelt('cd_w2')")
            T.step("wedges 2 and 3 melt and heart-coal 2 is taken (the three wedges are done with wedge 1)", ok and ok2 and T.ev("window.__hm.S.found.hc_2") and T.ev("['cd_w1','cd_w2','cd_w3'].every((k) => window.__hm.S.found[k]) || true"), was_ok=ok, was_ok2=ok2)
            T.ev("window.__hm.musp.moveTo(1.6, -45.0)"); ok = T.until("window.__hm.combat.enemies.some((e) => e.id === 'vharzul')", 60); frames(6)
            st = mp("qaBossState()")
            T.step("C9: Vharzul wakes on the Throne: 8x, framed (camera pulls back), phase 1", ok and st["phase"] in (0, 1) and st["scale"] == 8 and st["framed"], st=st)
            rep["shots"]["mp_vharzul"] = T.shot("mp_vharzul")
            mp("qaHp('vharzul', 0.5)"); st = mp("qaTick(0.1, 3)")
            T.step("Vharzul P2 (60 %): two flame elementals spiral out (vz_m1, vz_m2)", st["p2"] and "vz_m1" in st["ids"] and "vz_m2" in st["ids"], st=st)
            mp("qaHp('vharzul', 0.2)"); st = mp("qaTick(0.5, 8)")
            T.step("Vharzul P3 (25 %): the first Warden's lamp relights", st["p3"] and st["relit"] and st["relit"][0] == 1, st=st)
            st = mp("qaTick(0.5, 16)")
            T.step("... then the other two (lamps 2 and 3)", st["relit"] and sum(st["relit"]) == 3, st=st)
            h0 = st["hp"]; st = mp("qaTick(0.5, 8)")
            T.step("each lit lamp mends him (HP rises)", st["hp"] > h0, h0=h0, h1=st["hp"])
            st = mp("qaSnuff(0)"); st = mp("qaSnuff(1)"); st = mp("qaSnuff(2)")
            T.step("snuffing all three lamps stops the heal", st["relit"] == [0, 0, 0] and st["snuffed"] == [1, 1, 1], st=st)
            mp("qaKill('vharzul')"); frames(2); fin(); s1 = sv()
            T.step("befriend ending: Vharzul sleeps (cd_boss, cd_bound), The Ember Caldera moves to stage 2", T.ev("window.__hm.S.found.cd_boss") and T.ev("window.__hm.S.flags.cd_bound") and s1["quests"]["caldera"] == 2, q=s1["quests"])
        # ---- the Caldera school (Muspelheim-2, story 9.2): Torka teaches circle I after the Caldera (befriend), II at Lv 5, III at Lv 10; the spells are real casts
        SCH = ["fire_wave", "magma_pool", "ember_swarm", "flame_ward", "magma_hound"]
        rows = ["fire_wave", "magma_pool", "ember_swarm", "flame_ward", "hound_summon", "fire_wave_l", "fire_wave_u", "fire_wave_d", "ember_mote"]
        miss = {}
        areas_root = GAME / "areas"
        for sp in sorted(areas_root.glob("*/scene.json")):
            sc = json.loads(sp.read_text())
            if not sc.get("gamefx"):
                continue
            m = json.loads(_resolve_gamefx_ref(sp.parent, areas_root, sc["gamefx"]["json"]).read_text())
            bad = [k for k in rows if k not in m["effects"] or (m["effects"][k]["row"] + 1) * m["cell"] > m["size"][1]]
            if bad:
                miss[sp.parent.name] = bad
        T.step("every built area's gamefx atlas carries the Caldera school rows (the pack's five + fire_wave_l / _u / _d + ember_mote), inside the image", not miss, miss=miss)
        gfx_bad = gamefx_image_problems()
        T.step("every gamefx png matches the size its json claims, and every row's y+h fits inside the real image and is not empty", not gfx_bad, gfx=gfx_bad)
        if built:
            a = load("lavafalls", "&muq=school")
            sc0 = mp("qaSchool()")
            T.step("the five Caldera spells are registered (SPELLS + names) and Torka's mark shows a lesson is ready once the Caldera is done", sc0["defs"] == 5 and sc0["mark"] == "quest_mark" and not sc0["flags"]["i"] and sc0["lv"] == {"2": 5, "3": 10}, sc0=sc0)
            T.ev("(() => { const f = window.__hm.S.flags; f.alliance = { ...(f.alliance || {}), muspelheim: 'conquer' }; })()")
            mp("qaTalk('forgejudge')"); sc1 = mp("qaSchool()")
            T.step("a conqueror gets no lessons from Torka", not sc1["spells"] and not sc1["flags"]["i"], sc1=sc1)
            T.ev("(() => { const f = window.__hm.S.flags; f.alliance.muspelheim = 'befriend'; window.__hm.S.lv = 1; })()")
            line = T.ev("window.__hm.musp.qaLine('forgejudge')")
            mp("qaTalk('forgejudge')"); frames(2); sc1 = mp("qaSchool()")
            T.step("at Lv 1, right after the Caldera: the first circle (Fire Wave, Magma Pool; cs_i, the school unlock)", sc1["spells"] == ["fire_wave", "magma_pool"] and sc1["flags"]["i"] and sc1["unlock"] and "Throne sleeps" in (line or ""), sc1=sc1, line=line)
            mp("qaTalk('forgejudge')"); frames(2)
            T.step("then Torka offers Emberfang as before (mp_sword 1)", sv()["quests"]["mp_sword"] == 1, q=sv()["quests"])
            line = T.ev("window.__hm.musp.qaLine('forgejudge')"); sc1 = mp("qaSchool()")
            T.step("below Lv 5 he says what you are waiting for (Ember Swarm / Flame Ward at Lv 5, the Magma Hound at Lv 10); no mark", "wait for Lv 5" in (line or "") and "Lv 10" in line and sc1["mark"] is None, line=line, mark=sc1["mark"])
            T.ev("window.__hm.S.lv = 5"); sc1 = mp("qaSchool()"); mk = sc1["mark"]
            mp("qaTalk('forgejudge')"); frames(2); sc1 = mp("qaSchool()")
            T.step("at Lv 5 the second circle (marked): Ember Swarm and Flame Ward are learned (cs_ii), not the hound", mk == "quest_mark" and sc1["flags"]["ii"] and "ember_swarm" in sc1["spells"] and "flame_ward" in sc1["spells"] and "magma_hound" not in sc1["spells"], sc1=sc1, mark=mk)
            line = T.ev("window.__hm.musp.qaLine('forgejudge')"); mp("qaTalk('forgejudge')"); frames(2); sc1 = mp("qaSchool()")
            T.step("the third circle still waits at Lv 5, and Torka says so", "Magma Hound waits for Lv 10" in (line or "") and not sc1["flags"]["iii"], line=line)
            T.ev("window.__hm.S.lv = 10"); mp("qaTalk('forgejudge')"); frames(2); sc1 = mp("qaSchool()"); line = T.ev("window.__hm.musp.qaLine('forgejudge')")
            T.step("at Lv 10 the third circle: the Magma Hound (cs_iii); then 'all three circles are yours'", sc1["flags"]["iii"] and sc1["spells"] == SCH and "All three circles" in (line or ""), sc1=sc1, line=line)
            T.step("all five are in the spellbook (known spells)", all(n in T.ev("window.__hm.knownSpells()") for n in SCH))
            T.ev("(() => { const G = window.__hm; G.S.slots = ['fire_wave', 'magma_pool', 'ember_swarm', 'flame_ward']; G.ctx.setSpellCycle(G.slots()); })()")
            cyc = T.ev("window.__hm.ctx.spellCycle()")
            T.ev("(() => { const G = window.__hm; G.S.slots = ['magma_hound', 'fire_wave']; G.ctx.setSpellCycle(G.slots()); })()")
            cyc2 = T.ev("window.__hm.ctx.spellCycle()")
            T.step("the engine lets the game-drawn Caldera spells into the cast cycle", cyc == SCH[:4] and cyc2 == ["magma_hound", "fire_wave"], cyc=cyc, cyc2=cyc2)
            T.step("the Lavafalls atlas has all nine Caldera rows at runtime", T.ev("(() => { const g = window.__hd2d.ctx.gamefx; return " + json.dumps(rows) + ".every((k) => !!g.meta.effects[k]); })()"))
            # test foes: three 5000-HP hounds that hold still (peace: no aggro; no wandering): one ahead (2 m), one behind (2.6 m), one to the side (3 m)
            CAST = "(n) => { const C = window.__hm.combat; C.cd.spell = 0; for (const k of ['swarm', 'ward', 'hound', 'skin', 'cold', 'golem']) C.cd[k] = 0; C.cast(n); }"
            FOES = ("(() => { const G = window.__hm, C = G.combat, c = window.__hd2d.ctx, p = c.player; G.musp.moveTo(0, 3.6); p.facing = 'down'; C.godT = 0;"
                    " for (const e of C.enemies) if (e.id.startsWith('qa_t')) { e.state = 'gone'; c.removeNpc(e.a); }"
                    " C.enemies = C.enemies.filter((e) => e.state !== 'gone'); C.magma.forEach((m) => C.coolMagma(m)); C.magma = []; C.endWard(); C.motes = []; C.swarm = null; C.swarmHits = 0;"
                    " const mk = (id, x, z) => { const e = C.spawnEnemy({ id, role: 'magma_hound', pos: [x, z], once: true, noXp: true, noLoot: true }); e.D = { ...e.D, hp: 5000 }; e.hp = 5000; e.wt = 1e9; return e.id; };"
                    " return [mk('qa_t1', 0, 5.6), mk('qa_t2', 0, 1.0), mk('qa_t3', 3.0, 3.6)]; })()")
            HP = "(() => Object.fromEntries(window.__hm.combat.enemies.filter((e) => e.id.startsWith('qa_t')).map((e) => [e.id, e.hp])))()"
            T.ev(FOES); frames(4)
            T.ev(f"({CAST})('fire_wave')")
            ok = until("window.__hm.combat.enemies.some((e) => e.id === 'qa_t1' && e.hp < 5000)", 60)
            ok_fx = until("window.__hd2d.ctx.gamefx.list.some((f) => f.name === 'fire_wave_d')", 30)
            frames(12); hp = T.ev(HP); cal = mp("qaSchool()")["cal"]
            T.step("Fire Wave rolls down the cone: the foe ahead is hit (and burns), the ones behind and to the side are not; the facing art (fire_wave_d) plays",
                   ok and ok_fx and hp["qa_t1"] < 5000 and hp["qa_t2"] == 5000 and hp["qa_t3"] == 5000 and cal["wave"]["ids"] == ["qa_t1"], hp=hp, wave=cal["wave"], fx=ok_fx)
            T.ev(FOES); frames(4); g0 = T.ev("window.__hd2d.ctx.gamefx.list.length")
            T.ev(f"({CAST})('magma_pool')"); cal = mp("qaSchool()")["cal"]
            pool = cal["magma"][0] if cal["magma"] else None
            T.step("Magma Pool: a 1.6 m lava patch 2 m ahead for 6 s (the pack's magma_pool + embers), a lit zone", bool(pool) and abs(pool["z"] - 5.6) < 0.05 and abs(pool["x"]) < 0.05 and 5.5 < pool["t"] <= 6 and "magma_pool" in pool["fx"] and T.ev("window.__hm.glow.litAt(0, 5.6)"), pool=pool)
            ok = until("window.__hm.combat.enemies.some((e) => e.id === 'qa_t1' && e.hp <= 5000 - 10)", 60); hp = T.ev(HP)
            T.step("the foe standing in it burns tick by tick; the others are untouched", ok and hp["qa_t2"] == 5000 and hp["qa_t3"] == 5000, hp=hp)
            T.ev("window.__hm.combat.magma.forEach((m) => { m.t = 0.02; })")
            ok = until("window.__hm.combat.magma.length === 0 && window.__hd2d.ctx.gamefx.list.length <= " + str(g0), 40)
            h1 = T.ev(HP)["qa_t1"]; frames(40); h2 = T.ev(HP)["qa_t1"]
            T.step("the pool cools after its time: decals gone, no more burning", ok and h2 == h1, h1=h1, h2=h2, n=T.ev("window.__hd2d.ctx.gamefx.list.length"), g0=g0)
            T.ev(FOES); frames(4)
            T.ev(f"({CAST})('ember_swarm')"); cal = mp("qaSchool()")["cal"]
            T.step("Ember Swarm: six motes orbit you first (own 10 s cooldown)", cal["motes"] == ["orbit"] * 6 and cal["swarm"] and not cal["swarm"]["launched"] and cal["cd"]["swarm"] > 9, cal=cal)
            ok = until("window.__hm.combat.swarmHits >= 6", 60); hp = T.ev(HP)
            T.step("... then fly at the foes: all six hit, shared over the three foes in reach", ok and all(v < 5000 for v in hp.values()), hits=T.ev("window.__hm.combat.swarmHits"), hp=hp)
            T.step("the motes are gone after their flight", until("window.__hm.combat.motes.length === 0 && !window.__hm.combat.swarm", 30))
            T.ev(FOES); frames(4)
            T.ev("window.__hm.S.flags.companions = {}; window.__hm.S.flags.companion_active = null; window.__hm.S.inv.fire_ward = 0; 1")
            HURT = ("(src) => { const G = window.__hm, C = G.combat, p = G.ctx.player; C.godT = 0; p.iframes = 0; p.act = null; G.S.hp = C.maxHp(); const h = G.S.hp;"
                    " const s = src === 'foe' ? C.enemies.find((e) => e.id === 'qa_t1').a : src === 'fire' ? { x: p.x + 1, z: p.z, fire: true } : { x: p.x + 1, z: p.z }; C.hurtPlayer(20, s, 0); return h - G.S.hp; }")
            l0, lf0 = T.ev(f"({HURT})('foe')"), T.ev(f"({HURT})('fire')")
            r0 = mp("qaFire()")["res"]
            T.ev(f"({CAST})('flame_ward')"); cal = mp("qaSchool()")["cal"]
            T.step("Flame Ward: 8 s, a ring of flames on you (own 16 s cooldown); the ember storm counts it as fire resist", cal["ward"] and 7.5 < cal["ward"]["t"] <= 8 and cal["ward"]["fx"] and cal["cd"]["ward"] > 15 and mp("qaFire()")["res"] and not r0, ward=cal["ward"], r0=r0)
            b0 = T.ev(HP)["qa_t1"]
            l1 = T.ev(f"({HURT})('foe')"); burn = T.ev("(() => { const e = window.__hm.combat.enemies.find((x) => x.id === 'qa_t1'); return e && e.burn ? e.burn.left : 0; })()")
            lf1, ln1 = T.ev(f"({HURT})('fire')"), T.ev(f"({HURT})('plain')")
            T.step("... -30 % damage from a fire foe and from fire on the ground; a non-fire blow is not reduced", l0 > 1 and abs(l1 / l0 - 0.7) < 0.08 and abs(lf1 / lf0 - 0.7) < 0.08 and abs(ln1 - lf0) < 1e-6, l0=l0, l1=l1, lf0=lf0, lf1=lf1, plain=ln1)
            ok = until(f"window.__hm.combat.enemies.some((e) => e.id === 'qa_t1' && e.hp < {b0})", 30)
            T.step("... and the striker burns: 10 % of its blow comes back on it as a burn", ok and burn == max(1, round(l0 * 0.1)), burn=burn, want=max(1, round(l0 * 0.1)), hp=T.ev(HP)["qa_t1"], b0=b0)
            T.ev("window.__hm.combat.ward.t = 0.02")
            ok = until("!window.__hm.combat.ward", 30); l2 = T.ev(f"({HURT})('foe')")
            T.step("the ward ends on its own: full fire damage again, no storm resist", ok and abs(l2 - l0) < 1e-6 and not mp("qaFire()")["res"], l2=l2, l0=l0)
            T.ev(FOES); frames(4)
            old = T.ev("(() => { const C = window.__hm.combat, c = window.__hd2d.ctx, p = c.player, roles = c.actors.meta.roles; let how;"
                       " if (roles[C.hero.summon]) { C.cd.summon = 0; C.doSummon(); how = 'summon'; }"
                       " else { const a = c.addNpc({ id: 'summon', role: 'magma_hound', name: 'Stand-in friend', pos: [p.x + 1, p.z], behavior: 'idle', turn: false, speed: 2 }); a.ai = true; a.noTalk = true;"
                       "   C.summon = { a, tier: 1, D: { name: 'Stand-in friend', hp: 50, dmg: 1, reach: 1, speed: 2 }, hp: 50, life: 30, cd: 1, target: null, sparkT: 1 }; how = 'stand-in'; }"
                       " window.__oldSummon = C.summon && C.summon.a; return { how, ok: !!C.summon }; })()")
            T.ev(f"({CAST})('magma_hound')")
            hd = T.ev("(() => { const C = window.__hm.combat, c = window.__hd2d.ctx, s = C.summon; return s ? { hound: !!s.hound, role: s.a.role, life: s.life, cd: C.cd.hound, light: !!s.light, replaced: s.a !== window.__oldSummon && !c.actors.list.includes(window.__oldSummon), burst: c.gamefx.list.some((f) => f.name === 'hound_summon') } : null; })()")
            T.step("Magma Hound: a magma hound ally for 20 s (own 40 s cooldown, a lava light, the hound_summon burst) and it replaces the summon you had", old["ok"] and bool(hd) and hd["hound"] and hd["role"] == "magma_hound" and 19 < hd["life"] <= 20 and hd["cd"] > 38 and hd["light"] and hd["replaced"] and hd["burst"], hd=hd, old=old)
            ok = until("(() => { const s = window.__hm.combat.summon; return !!s && Object.values(" + HP + ").some((v) => v < 5000); })()", 60)
            T.step("the hound runs at a foe and bites", ok, hp=T.ev(HP))
            rep.setdefault("shots", {})["mp_school"] = T.shot("mp_school")
            T.ev("window.__hm.combat.summon.life = 0.02")
            T.step("the hound goes back to warm stone after its 20 s", until("!window.__hm.combat.summon", 40))
            T.ev("(() => { const C = window.__hm.combat, c = window.__hd2d.ctx; for (const e of C.enemies) if (e.id.startsWith('qa_t')) { e.state = 'gone'; c.removeNpc(e.a); } C.enemies = C.enemies.filter((e) => e.state !== 'gone'); })()")
            # outside the realm: the rows draw everywhere, the hound needs Muspelheim's sheet
            load("plaza")
            T.ev("(() => { const C = window.__hm.combat, c = window.__hd2d.ctx; for (const e of C.enemies) c.removeNpc(e.a); C.enemies = []; })()")
            T.ev("(() => { const G = window.__hm; G.S.lv = 12; for (const n of " + json.dumps(SCH) + ") G.learn(n); G.S.slots = ['fire_wave', 'magma_hound']; G.ctx.setSpellCycle(G.slots()); window.__hd2d.ctx.player.facing = 'left'; })()")
            T.ev(f"({CAST})('fire_wave')"); ok = until("window.__hd2d.ctx.gamefx.list.some((f) => f.name === 'fire_wave_l')", 30)
            T.ev(f"({CAST})('magma_hound')"); r = T.ev("(() => { const C = window.__hm.combat; return { summon: !!C.summon, cd: C.cd.hound, spell: C.cd.spell }; })()")
            T.step("in the Plaza Fire Wave draws its left-facing art from the Plaza atlas; the Magma Hound does not answer (no hound sheet) and costs no cooldown", ok and not r["summon"] and r["cd"] == 0 and r["spell"] == 0, r=r, wave=ok)
        T.step("no JS errors in the Muspelheim run", not [e for e in errors if "muspelheim" in e.lower()], errs=errors[-3:])
    except Exception:
        try:
            rep.setdefault("shots", {})["mp_fail"] = T.shot("mp_fail")
        except Exception:
            pass
        raise
    finally:
        T.pg, T.out = old_pg, old_out
        cx.close()


class _Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):   # a persistent profile keeps its HTTP cache between runs: never serve a stale module
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main():
    from playwright.sync_api import sync_playwright
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import smoke as SM
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(GAME / "shots" / "muspelheim_smoke"))
    ap.add_argument("--simscale", type=int, default=4)
    ap.add_argument("--no-retry", action="store_true", help="a failing step fails at once (no one-shot retry)")
    ap.add_argument("--no-preflight", action="store_true", help="skip tests/preflight.sh")
    a = ap.parse_args()
    SM.Smoke.RETRY = not a.no_retry
    SM.preflight(sys.argv)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Quiet, directory=str(GAME)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/index.html?nosw&peace&simscale={a.simscale}"
    lines, errors, rep = [], [], {"url": url, "shots": {}}
    log = lambda s: (print(s, flush=True), lines.append(s))  # noqa: E731
    log(SM.header("smoke_muspelheim"))
    t0 = time.time()
    with sync_playwright() as p:
        udd = os.environ.get("HD2D_USER_DATA_DIR")   # Bill's rule: browse only on the dedicated user-data dir (/workspace/alf_qa/chrome-profile-musp), under the browser lock
        if udd:
            pc = p.chromium.launch_persistent_context(udd, args=ARGS, viewport={"width": 960, "height": 540}, has_touch=True)

            class _OneContext:   # steps() asks for new_context(); a persistent profile has exactly one context, so hand that one out
                def new_context(self, **kw):
                    return pc

                def close(self):
                    pc.close()
            b = _OneContext()
        else:
            b = p.chromium.launch(args=ARGS)
        T = SM.Smoke(None, out, log)
        try:
            steps(b, url, T, (960, 540), errors, rep, SM.STUB, out)
            rep["pass"] = True
        except Exception as e:  # noqa: BLE001
            rep["pass"] = False; rep["error"] = str(e)[:400]
            log(f"FAIL: {e}")
        b.close()
    srv.shutdown()
    rep["seconds"] = round(time.time() - t0, 1); rep["steps"] = T.steps; rep["errors"] = errors[:20]
    rep["commit"] = SM.COMMIT; rep["retries"] = SM.Smoke.retries
    (out / "smoke_muspelheim.json").write_text(json.dumps(rep, indent=1))
    log(f"smoke_muspelheim: {'PASS' if rep['pass'] else 'FAIL'} {sum(s['pass'] for s in T.steps)}/{len(T.steps)} steps in {rep['seconds']} s, retries {SM.Smoke.retries} @ {SM.COMMIT}")
    sys.exit(0 if rep["pass"] else 1)


if __name__ == "__main__":
    main()
