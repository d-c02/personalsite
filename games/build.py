"""Builds the games for the web: python build.py [game ...] (default: all).

SFML games compile against sfml-web/ (SFML 2.5's API on WebGL 2, OpenAL and the DOM)
and land in site/public/games/<slug>/ as index.html + .js + .wasm + .data.
Needs emsdk at ~/emsdk (or EMSDK set) and ffmpeg on PATH.

Godot games are their web export zips (Thread Support off), unpacked there too.
"""
import gzip, json, os, re, shutil, subprocess, sys, zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "site" / "public" / "games"
BUILD = HERE / ".build"
SFML = HERE / "sfml-web"
EMSDK = Path(os.environ.get("EMSDK", Path.home() / "emsdk"))
EMXX = EMSDK / "upstream" / "emscripten" / ("em++.bat" if os.name == "nt" else "em++")
if not EMXX.exists():
    EMXX = EMXX.with_suffix(".exe")

PORTS = ["-sUSE_FREETYPE=1", "-sUSE_OGG=1", "-sUSE_VORBIS=1"]
CXXFLAGS = ["-std=c++17", "-O2", "-DSFML_STATIC", f"-I{SFML / 'include'}", f"-I{SFML / 'src'}",
            f"-I{SFML / 'extlibs' / 'stb_image'}", "-Wno-deprecated-declarations", *PORTS]

# What MSVC provides that clang doesn't, which the games rely on.
MSVC_COMPAT = ["-include", str(HERE / "msvc-compat.h")]

GAMES = {
    "sproutfall": {
        "title": "Sproutfall",
        "src": HERE / "Sproutfall-main/Sproutfall-main/source/repos/Sproutfall/Sproutfall",
        "assets": ["Textures", "Sounds", "Fonts"],
        # Where it saves high scores. Shipped empty: Info/highscores.bin holds local scores.
        "empty_dirs": ["Info"],
        "size": (1280, 960),
        "flags": [],
    },
    "going-green": {
        "title": "Going Green",
        "src": HERE / "Going-Green-Game-main/Going-Green-Game-main/Going Green",
        "assets": ["Assets"],
        "size": (1280, 720),
        # Its scenes each run their own blocking loop; Asyncify lets display() wait for the next frame.
        "flags": ["-DSFML_WEB_YIELD"],
        "link": ["-sASYNCIFY", "-sASYNCIFY_STACK_SIZE=65536"],
    },
}

# Godot web exports, as zipped for itch.io.
GODOT = {
    "isleween": HERE / "isleween.zip",
    "monkey-makes-the-man": HERE / "mmtm.zip",
    "site-erasure": HERE / "realfinal.zip",
}

# Cloudflare Pages refuses files over 25 MiB.
PART = 24 * 1024 * 1024


def run(cmd):
    print(" ".join(str(c) for c in cmd[:3]), "...", cmd[-1] if len(cmd) > 3 else "")
    subprocess.run([str(c) for c in cmd], check=True)


def compile_all(sources, objdir, flags):
    objs = []
    for src in sources:
        obj = objdir / (src.stem + ".o")
        if not obj.exists() or obj.stat().st_mtime < max(src.stat().st_mtime, newest_header()):
            objdir.mkdir(parents=True, exist_ok=True)
            run([EMXX, *CXXFLAGS, *flags, "-c", src, "-o", obj])
        objs.append(obj)
    return objs


_newest = None
def newest_header():
    global _newest
    if _newest is None:
        _newest = max(p.stat().st_mtime for p in SFML.rglob("*") if p.suffix in (".hpp", ".inl", ".h"))
    return _newest


def needs_reencode(f):
    """Big WAVs, and Oggs far above what music needs: they'd push a game's .data past
    Cloudflare Pages' 25 MiB per-file limit, and make it slow to load."""
    if f.stat().st_size < 512 * 1024:
        return False
    if f.suffix.lower() == ".wav":
        return True
    if f.suffix.lower() != ".ogg":
        return False
    rate = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=bit_rate", "-of", "csv=p=0", str(f)],
                          capture_output=True, text=True).stdout.strip()
    return rate.isdigit() and int(rate) > 192_000


def stage_assets(game, slug):
    """Copy the game's assets, re-encoding big audio as Ogg Vorbis quality 5 (same file
    names: SFML picks the decoder by content, not extension)."""
    stage = BUILD / slug / "assets"
    for folder in game["assets"]:
        src = game["src"] / folder
        for f in src.rglob("*"):
            if not f.is_file():
                continue
            dst = stage / f.relative_to(game["src"])
            if dst.exists() and dst.stat().st_mtime >= f.stat().st_mtime:
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            if needs_reencode(f):
                run(["ffmpeg", "-loglevel", "error", "-y", "-i", f, "-c:a", "libvorbis", "-q:a", "5", "-f", "ogg", dst])
            else:
                shutil.copy2(f, dst)
    for folder in game.get("empty_dirs", []):
        (stage / folder).mkdir(parents=True, exist_ok=True)
        (stage / folder / ".keep").touch()
    return stage


def case_aliases(game, stage):
    """Windows ignores case in file names; the browser's file system doesn't. For each path
    the code names that only matches with different case, also package the file under the
    code's spelling (as --preload-file arguments: on Windows both names are one file)."""
    aliases = []
    exact = {f.relative_to(stage).as_posix() for f in stage.rglob("*") if f.is_file()}
    files = {p.lower(): stage / p for p in exact}
    code = "".join(f.read_text(errors="ignore") for f in game["src"].glob("*.[ch]*"))
    for path in sorted(set(re.findall(r'"([^"\n]+\.(?:png|ogg|wav|ttf|gif|bin))"', code, re.I))):
        if path in exact:  # not is_file(): Windows would match any case
            continue
        match = files.get(path.lower())
        if match:
            print(f"case: {path} -> {match.relative_to(stage).as_posix()}")
            aliases += ["--preload-file", f"{match}@/{path}"]
        else:
            print(f"missing (or built at runtime): {path}")
    return aliases


def build(slug):
    game = GAMES[slug]
    flags = game.get("flags", [])
    lib = compile_all(sorted((SFML / "src").rglob("*.cpp")), BUILD / slug / "sfml", flags)
    objs = compile_all(sorted(game["src"].glob("*.cpp")), BUILD / slug / "game", flags + MSVC_COMPAT)
    stage = stage_assets(game, slug)
    out = OUT / slug
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    shell = (HERE / "shell.html").read_text(encoding="utf-8")
    shell = shell.replace("{{TITLE}}", game["title"]).replace("{{WIDTH}}", str(game["size"][0])).replace("{{HEIGHT}}", str(game["size"][1]))
    (BUILD / slug / "shell.html").write_text(shell, encoding="utf-8")
    run([EMXX, *objs, *lib, *PORTS, "-O2", "-lopenal",
         "-sMIN_WEBGL_VERSION=2", "-sMAX_WEBGL_VERSION=2", "-sALLOW_MEMORY_GROWTH=1",
         "-sEXIT_RUNTIME=0", "-sINVOKE_RUN=0", "-sEXPORTED_RUNTIME_METHODS=callMain",
         *game.get("link", []),
         "--preload-file", f"{stage}@/", *case_aliases(game, stage), "--shell-file", BUILD / slug / "shell.html",
         "-o", out / "index.html"])


def build_godot(slug):
    """Unpack the export. Files over Cloudflare's limit are gzipped and cut into parts,
    which godot-loader.js (put into index.html) rejoins as Godot fetches them."""
    out = OUT / slug
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    split = {}
    with zipfile.ZipFile(GODOT[slug]) as z:
        for info in z.infolist():
            name = info.filename.split("/")[-1]  # some zips have a top folder, some don't
            if info.is_dir() or name.endswith(".import"):  # .import: Godot editor files
                continue
            data = z.read(info)
            if len(data) <= PART:
                (out / name).write_bytes(data)
                continue
            packed = gzip.compress(data, 9)
            parts = [packed[i:i + PART] for i in range(0, len(packed), PART)]
            for i, part in enumerate(parts):
                (out / f"{name}.gz.{i}").write_bytes(part)
            split[name] = len(parts)
            print(f"{slug}: {name} {len(data) / 2**20:.0f} MiB -> {len(parts)} part(s), {len(packed) / 2**20:.0f} MiB")
    if split:
        loader = (HERE / "godot-loader.js").read_text(encoding="utf-8").replace("__SPLIT__", json.dumps(split))
        html = (out / "index.html").read_text(encoding="utf-8")
        tag = '<script src="index.js"></script>'
        assert tag in html, "Godot's index.html changed: put the loader before its index.js"
        (out / "index.html").write_text(html.replace(tag, f"<script>\n{loader}</script>\n{tag}"), encoding="utf-8")


if __name__ == "__main__":
    for slug in sys.argv[1:] or [*GAMES, *GODOT]:
        build_godot(slug) if slug in GODOT else build(slug)
