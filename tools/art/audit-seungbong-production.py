"""Assemble the Appendix B 72-item manifest and validate GLB/PNG assets.
Run after Blender export and Chromium render. This does not generate audio."""
from pathlib import Path
from hashlib import sha256
from struct import unpack_from
from xml.etree import ElementTree
import json, re
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
P = ROOT / "art/seungbong/production"
NAMES = (
    "남색 천막|나무 기둥|벤치|구명환|조개 장식|풍경 몸체|풍경 추|귀항 팻말|"
    "공방 외곽|작업대|도구판|견본 받침|반원 무대|뒤쪽 천|전구 줄|빈 의자|"
    "마림바 틀|음판 묶음|왼 채|오른 채|핸드벨 몸체|나뭇결 손잡이|잔물결 손잡이|솔잎 손잡이|"
    "큰 해송|작은 해송|솔잎 묶음|풀|평데크|경사 연결재|난간|끝 기둥|"
    "둥근 자갈 묶음|젖은 모래 재질|포말띠|물가 관찰판|흔들의자|나무그네|버팀대|쉼점 벤치|"
    "바람 아저씨|해솔|여울|관찰 수첩|모래|구름이|옆 방석|반려동물 쉼자리|"
    "기본 해변 그림|작은 집게|전시 줄|선실 라디오|물결 무늬|솔잎 무늬|자갈 점 무늬|젖은 발자국 무늬|"
    "큰 파도 무늬|풍경 매듭 무늬|풀벌레 무늬|완성 자수|봄 꽃길|여름 깃발|가을 잎|겨울 별등|"
    "파도와 포말 음원|솔바람 음원|구르는 자갈 음원|모래 걸음 음원|풍경 음원|풀벌레 음원|마림바 음원|핸드벨 음원"
).split("|")
AUDIO = [
    ("waves_foam", "makeLayers; renderAmbience; renderRecipe", ["sea","breaker"]),
    ("pine_wind", "makeLayers; renderAmbience; renderRecipe", ["pine"]),
    ("rolling_pebbles", "addPebble; renderRecipe", ["pebble"]),
    ("wet_sand_steps", "addSteps; renderRecipe", ["wetStep"]),
    ("wind_chime", "addChime; renderRecipe", ["chime"]),
    ("crickets", "addCrickets; renderRecipe", ["cricket"]),
    ("marimba", "decodeRecording; renderNote", ["marimba"]),
    ("handbell", "decodeRecording; renderNote", ["handbell"]),
]
REQ_NODES = {
    1:["HemPivot"], 2:["CanopySocket"], 10:["SampleSocket1","SampleSocket2","SampleSocket3"],
    18:["Strike_"+n for n in ["C3","F3","G3","B3","C4","D4","E4","G4","A4"]],
    21:["HandleSocket","RestSocket"],22:["GripSocket","HandSocket","DisplaySocket"],
    23:["GripSocket","HandSocket","DisplaySocket"],24:["GripSocket","HandSocket","DisplaySocket"],
    37:["ChairPivot","FootL","FootR","SeatPelvis","SeatSurface"],
    38:["SwingPivot","FootL","FootR","SeatPelvis","SeatSurface"],
    **{n:["NeckSocket","HandSocketL","HandSocketR","FootL","FootR"] for n in (41,42,43)},
}
COMMON = ["idle","walk","turn","greet","speak","return"]
PET = ["idle","walk","prick_ears","lie_down","curl","yield"]
REQ_CLIPS = {
    1:["wind","settle"], 7:["wind"], 37:["rock","settle"],38:["swing","settle"],
    41:COMMON+["prepare","play_alternating","play_together","lift_mallet","wait_one_beat","lower_mallet"],
    42:COMMON+["hold_sample","place_sample"],43:COMMON+["open_notebook","close_notebook","look_distance"],
    45:PET,46:PET,
}
def digest(p):return sha256(p.read_bytes()).hexdigest()
def record(p,**details):return {"path":str(p.relative_to(P)),"sha256":digest(p),"bytes":p.stat().st_size,**details}
def png(p,wh):
    with Image.open(p) as im:
        assert im.format=="PNG" and im.size==wh and im.mode=="RGBA", (str(p),im.size,im.mode)
        alpha=im.getchannel("A"); bounds=alpha.getbbox()
        assert bounds and alpha.getextrema()[0]==0, str(p)
        return record(p,width=wh[0],height=wh[1],visibleBounds=bounds)
def glb(path):
    b=path.read_bytes()
    assert b[:4]==b"glTF" and unpack_from("<I",b,4)[0]==2 and unpack_from("<I",b,8)[0]==len(b),path
    ln,typ=unpack_from("<II",b,12)
    assert typ==0x4e4f534a, path
    g=json.loads(b[20:20+ln])
    assert g["asset"]["version"]=="2.0" and g.get("meshes") and g.get("materials"), path
    for primitive in (p for m in g["meshes"] for p in m["primitives"]):
        assert "POSITION" in primitive["attributes"] and "NORMAL" in primitive["attributes"],path
        assert primitive["attributes"]["POSITION"]<len(g["accessors"]),path
        if "indices" in primitive:assert primitive["indices"]<len(g["accessors"]),path
    if g.get("skins"):
        weighted=[p for m in g["meshes"] for p in m["primitives"] if "JOINTS_0" in p["attributes"] and "WEIGHTS_0" in p["attributes"]]
        assert weighted and all(len(s["joints"])>=15 for s in g["skins"]),path
    for material in g["materials"]:assert "pbrMetallicRoughness" in material,path
    for a in g.get("animations",[]):
        assert a.get("channels") and a.get("samplers"),(path,a.get("name"))
        assert all(c["target"]["node"]<len(g["nodes"]) and c["sampler"]<len(a["samplers"]) for c in a["channels"]),path
    for im in g.get("images",[]):
        assert "bufferView" in im and "mimeType" in im, (path,im)
    return g
def source_ref(rel):
    p=ROOT/rel
    return {"path":rel,"sha256":digest(p),"bytes":p.stat().st_size}

assert len(NAMES)==72
render={r["file"]:r for r in json.loads((P/"render-audit.json").read_text())}
assert len(render)==55
motion=json.loads((P/"motion-audit.json").read_text()) if (P/"motion-audit.json").is_file() else []
motion_by_file={r["file"]:r["clips"] for r in motion}
if motion:
    assert set(motion_by_file)=={n for n,r in render.items() if r["actions"]}
    assert all(len(motion_by_file[n])==len(render[n]["actions"]) and
        all(c["sampleCount"]>=7 and c["maxMatrixChange"]>0 for c in cs) for n,cs in motion_by_file.items())
entries=[]
for i,label in enumerate(NAMES,1):
    prefix=f"sb_{i:02}_"
    e={"id":f"SB{i:02}","nameKo":label}
    if i>=65:
        slug,fn,selectors=AUDIO[i-65]
        source=[source_ref("src/seungbong/sound.ts"),source_ref("src/seungbong/listen.ts"),source_ref("src/seungbong/memory.ts")]
        spec={"id":e["id"],"nameKo":label,"kind":"existing-runtime-reference","functions":fn.split("; "),"selectors":selectors,
            "sources":source,"runtimeSampleRates":[44100,48000],"sourceExcerptOnly":True,
            "status":"existing runtime; no new sound authored or rendered for this asset pack"}
        if i>=71:
            spec["sources"].extend([source_ref("src/seungbong/recorded-notes.ts"),source_ref("src/seungbong/score.ts")])
            notes=(ROOT/"src/seungbong/recorded-notes.ts").read_text()
            spec["recordedSourceSha256"]=re.search(r"Source SHA256: ([a-f0-9]+)",notes).group(1)
            spec["recordedSampleRate"]=22050
            spec["recordedMidi"]=[72] if i==72 else [int(n) for n in re.findall(r"^  (\d+):",notes,re.M) if n!="72"]
        p=P/(prefix+slug+".runtime.json")
        p.write_text(json.dumps(spec,ensure_ascii=False,indent=2)+"\n")
        e.update(type="audio-runtime-reference",status=spec["status"],files=[record(p)],source=spec["sources"])
    else:
        models=list(P.glob(prefix+"*.glb"))
        if models:
            assert len(models)==1
            p=models[0];g=glb(p);r=render[p.name]
            nodes=[n.get("name","") for n in g["nodes"]]
            clips=[a["name"] for a in g.get("animations",[])]
            assert all(n in nodes for n in REQ_NODES.get(i,[])),(i,REQ_NODES[i],nodes)
            assert sorted(clips)==sorted(REQ_CLIPS.get(i,[])),(i,clips)
            assert r["triangles"]>0 and all(d>0 for d in r["dimensions"]),p
            files=[record(p),png(p.with_suffix(".png"),(512,512))]
            for view,wh in [("front",(192,192)),("side",(192,192)),("back",(192,192)),("mobile",(180,320))]:
                files.append(png(P/"views"/(p.stem+"_"+view+".png"),wh))
            e.update(type="glb",status="authored and rendered; structural QA passed",
                files=files,dimensionsMeters=r["dimensions"],triangles=r["triangles"],meshCount=r["meshes"],
                materialCount=len(g["materials"]),embeddedImageCount=len(g.get("images",[])),skinCount=len(g.get("skins",[])),
                jointCount=sum(len(s["joints"]) for s in g.get("skins",[])),animationClips=r["actions"],
                namedNodes=nodes,motionSamples=motion_by_file.get(p.name,[]),source="tools/art/seungbong-production.py")
        else:
            vec=list(P.glob(prefix+"*.svg"));assert len(vec)==1,(i,vec)
            p=vec[0];tree=ElementTree.parse(p);assert tree.getroot().tag.endswith("svg"),p
            wh=(1024,768) if i==49 else (256,256)
            files=[record(p),png(p.with_suffix(".png"),wh)]
            for suffix,size in ([("_thumb",(256,192))] if i==49 else [(f"_{s}",(s,s)) for s in (24,32,48)]):files.append(png(P/(p.stem+suffix+".png"),size))
            e.update(type="svg",status="authored and rasterized; structural QA passed",files=files,
                source="tools/art/seungbong-graphics.mjs")
    entries.append(e)
counts={t:sum(e["type"]==t for e in entries) for t in ("glb","svg","audio-runtime-reference")}
assert counts=={"glb":55,"svg":9,"audio-runtime-reference":8}
assert len(list(P.glob("sb_*.glb")))==55 and len(list(P.glob("sb_*.svg")))==9
summary={"version":"1.2","spec":"docs/12_승봉도_리마스터_상세설계서_v1.0.md Appendix B",
    "coordinates":{"unit":"meter","up":"+Y","front":"+Z"},"counts":counts,
    "pngPreviews":sum(f["path"].endswith(".png") for e in entries for f in e["files"]),
    "sourceTexturePNGs":len(list((P/"textures").glob("*.png"))),
    "animationClips":sum(len(e.get("animationClips",[])) for e in entries),
    "riggedCharacters":sum(e.get("skinCount",0)>0 for e in entries),
    "sampledAnimationClips":sum(len(cs) for cs in motion_by_file.values()),
    "triangles":sum(e.get("triangles",0) for e in entries),
    "qaScope":"GLB loads with Three.js/Chromium; actual alpha renders in five camera views; GLB geometry/material/sockets/skin/clips and PNG size/alpha checks. Motion audit checks non-zero matrix transformations at seven time samples per clip when present. This is not whole-world visual QA, motion contact QA, custom/mobile LOD verification, or new audio QA.",
    "textures":[record(p) for p in sorted((P/"textures").glob("*.png"))],"assets":entries}
(P/"manifest.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n")
print(json.dumps({k:v for k,v in summary.items() if k not in ("assets","textures")},ensure_ascii=False,indent=2))
