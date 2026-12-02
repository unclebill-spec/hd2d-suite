"""In-play Feather Court: title keys, then Goldspire talks with Sigrun, Ragna, and Eydis.

Usage: python3 tests/feather_play.py [OUT_DIR] [URL]   (URL defaults to a local server on this checkout; pass the live
Pages URL for a live check). Turn-in reward is a socket gem: S.gems.rift_shard (side_quests.js _gem), not S.inv.
Uses /workspace/qa/keys/hearthmoor-play.json the same way game-qa does. If those keys
leave the title up, one DOM continue (New game / Begin / auto-level / skip intro) is
recorded as a fallback, still on the real title screen.
"""
import functools
import json
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from smoke import ARGS, Smoke  # noqa: E402

GAME = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/hm-feather")
OUT.mkdir(parents=True, exist_ok=True)
KEYS = json.loads(Path("/workspace/qa/keys/hearthmoor-play.json").read_text())


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def apply_keys(pg):
    st = pg.evaluate(
        """() => { const cs=[...document.querySelectorAll('canvas')];
          if (!cs.length) return null;
          const c = cs.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
          const r = c.getBoundingClientRect();
          return {x:r.x,y:r.y,cw:r.width,ch:r.height}; }"""
    )
    for step in KEYS:
        if "wait" in step:
            pg.wait_for_timeout(step["wait"])
        elif "key" in step:
            pg.keyboard.press(step["key"])
            pg.wait_for_timeout(150)
        elif "hold" in step:
            pg.keyboard.down(step["hold"])
            pg.wait_for_timeout(step.get("ms", 500))
            pg.keyboard.up(step["hold"])
        elif "click" in step:
            fx, fy = step["click"]
            if st:
                pg.mouse.click(st["x"] + st["cw"] * fx, st["y"] + st["ch"] * fy)
            else:
                pg.mouse.click(1280 * fx, 720 * fy)
            pg.wait_for_timeout(200)


def in_play(pg):
    return pg.evaluate("!!(window.__hm && window.__hm.ready && window.__hm.ctx && !window.__hm.title && !window.__hm.picking)")


def settle_title(pg, T):
    """Finish the real title flow if the key file stopped on the picker, the auto-level ask, or the intro."""
    notes = []
    for _ in range(8):
        if in_play(pg) and not pg.evaluate("!!(window.__hm.intro && window.__hm.intro.active)"):
            return notes
        state = pg.evaluate(
            """() => ({ title: !!window.__hm.title, picking: !!window.__hm.picking,
              asking: !!window.__hm.asking, intro: !!(window.__hm.intro && window.__hm.intro.active) })"""
        )
        notes.append(state)
        if state["asking"]:
            pg.keyboard.press("Enter")
        elif state["picking"]:
            pg.keyboard.press("Enter")
        elif state["title"]:
            pg.keyboard.press("Enter")
        elif state["intro"]:
            pg.keyboard.press("Escape")
        pg.wait_for_timeout(800)
        try:
            T.wait("window.__hm && window.__hm.ready && !window.__hm.busy", 30)
        except Exception:
            pass
    return notes


def shot_open(T, name):
    T.pg.wait_for_timeout(400)
    return T.shot(name)


def main():
    srv, url = None, (sys.argv[2] if len(sys.argv) > 2 else None)
    if not url:
        srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(GAME)))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{srv.server_address[1]}/index.html?nosw"
    errs = []
    rep = {"pass": False}
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=ARGS)
        pg = b.new_page(viewport={"width": 1280, "height": 720})
        pg.on("pageerror", lambda e: errs.append(f"PAGEERROR {e}"))
        pg.on("console", lambda m: errs.append(f"console.error {m.text}") if m.type == "error" else None)
        T = Smoke(pg, OUT, lambda s: print(s, flush=True))
        try:
            pg.goto(url, wait_until="domcontentloaded", timeout=60000)
            T.wait("window.__hm && window.__hm.ready && window.__hm.title && window.__hd2d.ready", 120)
            T.shot("01-title")
            apply_keys(pg)
            pg.wait_for_timeout(1000)
            keys_in = in_play(pg)
            T.shot("02-after-keys")
            fallback = []
            if not keys_in or pg.evaluate("!!(window.__hm.intro && window.__hm.intro.active) || !!window.__hm.title || !!window.__hm.asking"):
                fallback = settle_title(pg, T)
            T.wait("window.__hm.ctx && !window.__hm.title && !window.__hm.picking && !window.__hm.asking && !(window.__hm.intro && window.__hm.intro.active)", 60)
            T.shot("03-in-play")
            area0 = T.ev("window.__hm.area")
            T.ev("window.__hm.peace = true")
            T.ev("window.__hm.loadArea('asgard', 'start')")
            T.wait("window.__hm.area === 'asgard' && window.__hm.ctx && !window.__hm.busy", 120)
            T.idle()
            pg.wait_for_timeout(500)
            npcs = T.ev(
                """() => ['sigrun','captain_ragna','captain_eydis'].map(id => {
                  const a = window.__hm.ctx.npc(id); return a ? {id, name: a.name, role: a.role, x: +a.x.toFixed(2), z: +a.z.toFixed(2)} : null; })"""
            )
            T.walk(2.4, -3.4)
            T.shot("04-captains")
            T.walk(-4.2, -2.0)
            T.shot("05-sigrun")

            def talk_pages(npc, shot):
                pages, first = T.talk(npc, keep_open=True)
                path = shot_open(T, shot)
                text = T.ev("window.__hm.dlg && window.__hm.dlg.pages")
                T.read_all()
                return {"pages_n": pages, "first": first, "text": text, "shot": path}

            sig = talk_pages("sigrun", "06-sigrun-dialogue")
            q1 = T.ev("window.__hm.S.quests.sq_feather_court || 0")
            rag = talk_pages("captain_ragna", "07-ragna-letter")
            ey = talk_pages("captain_eydis", "08-eydis-reply")
            q2 = T.ev("window.__hm.S.quests.sq_feather_court || 0")
            T.talk("captain_ragna", keep_open=True)
            ch = T.to_choice()
            T.shot("09-ragna-choice")
            pg.keyboard.press("1")
            pg.wait_for_timeout(400)
            T.shot("10-ragna-turnin")
            T.read_all()
            done = T.ev(
                """() => { const S = window.__hm.S; return {
                  q: (S.quests||{}).sq_feather_court||0,
                  flag: (S.flags||{}).sq_feather||null,
                  tonic: (S.inv||{}).tonic||0,
                  shard: (S.gems||{}).rift_shard||0
                }; }"""
            )
            pg.keyboard.press("j")
            pg.wait_for_timeout(400)
            T.shot("11-quest-log")
            pg.keyboard.press("Escape")
            ok = (
                q1 == 1
                and q2 == 2
                and done["q"] == 3
                and done["tonic"] >= 3
                and done["shard"] >= 1
                and done["flag"] in ("honest", "soft")
                and sig["text"] and "captains" in (sig["text"][0] or "").lower()
                and not errs
            )
            rep = {
                "pass": bool(ok),
                "keys_entered_play": keys_in,
                "title_fallback": fallback,
                "area_after_keys": area0,
                "npcs": npcs,
                "sigrun": sig,
                "ragna": rag,
                "eydis": ey,
                "after_eydis_stage": q2,
                "after_sigrun_stage": q1,
                "turnin": done,
                "choice": ch,
                "errors": errs[:8],
            }
            print(("PASS" if ok else "FAIL") + " feather court", json.dumps(rep)[:800], flush=True)
        except Exception as e:
            rep = {"pass": False, "error": f"{type(e).__name__}: {e}"[:500], "errors": errs[:8]}
            try:
                T.shot("failure")
            except Exception:
                pass
            print("FAIL feather court", json.dumps(rep)[:800], flush=True)
        finally:
            (OUT / "feather.json").write_text(json.dumps(rep, indent=1, default=str))
            b.close()
    if srv is not None:
        srv.shutdown()
    return 0 if rep.get("pass") else 1


if __name__ == "__main__":
    raise SystemExit(main())
