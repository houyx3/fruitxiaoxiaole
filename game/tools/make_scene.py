#!/usr/bin/env python3
"""Generate assets/scenes/Main.scene for Cocos Creator 3.8.8 and trim engine.json modules."""

import copy
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF_SCENE = Path(r"D:\work\project\gengwangluandou\deepseek\assets\Main.scene")
SCENE_UUID = "c617df7e-6347-4080-b3e0-48e72513dd64"
GAMEAPP_UUID = "4703540f-fdf4-4154-875a-f4fdfd7e7aa7"
GAMEAPP_COMPRESSED_UUID = "47035QP/fRBVIda9P39fnqn"


def short_id(rnd: random.Random) -> str:
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    return "".join(rnd.choice(alphabet) for _ in range(22))


def vec3(x=0.0, y=0.0, z=0.0):
    return {"__type__": "cc.Vec3", "x": x, "y": y, "z": z}


def node_base(name, parent_id, children, comps, x, y, z, layer, rnd):
    return {
        "__type__": "cc.Node",
        "_name": name,
        "_objFlags": 0,
        "__editorExtras__": {},
        "_parent": {"__id__": parent_id} if parent_id is not None else None,
        "_children": [{"__id__": i} for i in children],
        "_active": True,
        "_components": [{"__id__": i} for i in comps],
        "_prefab": None,
        "_lpos": vec3(x, y, z),
        "_lrot": {"__type__": "cc.Quat", "x": 0, "y": 0, "z": 0, "w": 1},
        "_lscale": vec3(1, 1, 1),
        "_mobility": 0,
        "_layer": layer,
        "_euler": vec3(0, 0, 0),
        "_id": short_id(rnd),
    }


def main():
    ref = json.loads(REF_SCENE.read_text(encoding="utf-8"))
    # Extract reference components / globals for faithful serialization defaults.
    ref_cam = next(o for o in ref if o.get("__type__") == "cc.Camera")
    ref_canvas = next(o for o in ref if o.get("__type__") == "cc.Canvas")
    ref_widget = next(o for o in ref if o.get("__type__") == "cc.Widget")
    ref_globals = next(o for o in ref if o.get("__type__") == "cc.SceneGlobals")
    globals_ids = {ref_globals[k]["__id__"] for k in ("ambient", "shadows", "_skybox", "fog", "octree", "skin", "lightProbeInfo", "postSettings")}
    globals_objs = [o for o in ref if ref.index(o) in globals_ids]

    rnd = random.Random(20261223)
    objs = []

    def add(o):
        objs.append(o)
        return len(objs) - 1

    scene_asset = copy.deepcopy(ref[0])
    scene_asset["_name"] = "Main"
    add(scene_asset)

    scene = copy.deepcopy(ref[1])
    scene["_name"] = "Main"
    scene["_id"] = SCENE_UUID
    add(scene)

    # Placeholders resolved after all objects exist.
    canvas_idx = add(node_base("Canvas", 1, [], [], 360, 640, 0, 33554432, rnd))
    cam_node_idx = add(node_base("Camera", canvas_idx, [], [], 0, 0, 1000, 1073741824, rnd))

    cam = copy.deepcopy(ref_cam)
    cam["node"] = {"__id__": cam_node_idx}
    cam["_orthoHeight"] = 640
    cam["_id"] = short_id(rnd)
    cam_comp_idx = add(cam)
    objs[cam_node_idx]["_components"] = [{"__id__": cam_comp_idx}]

    ui_canvas_idx = add({
        "__type__": "cc.UITransform",
        "_name": "",
        "_objFlags": 0,
        "__editorExtras__": {},
        "node": {"__id__": canvas_idx},
        "_enabled": True,
        "__prefab": None,
        "_contentSize": {"__type__": "cc.Size", "width": 720, "height": 1280},
        "_anchorPoint": {"__type__": "cc.Vec2", "x": 0.5, "y": 0.5},
        "_id": short_id(rnd),
    })
    canvas_comp = copy.deepcopy(ref_canvas)
    canvas_comp["node"] = {"__id__": canvas_idx}
    canvas_comp["_cameraComponent"] = {"__id__": cam_comp_idx}
    canvas_comp["_id"] = short_id(rnd)
    canvas_comp_idx = add(canvas_comp)
    widget = copy.deepcopy(ref_widget)
    widget["node"] = {"__id__": canvas_idx}
    widget["_id"] = short_id(rnd)
    widget_idx = add(widget)
    objs[canvas_idx]["_components"] = [{"__id__": ui_canvas_idx}, {"__id__": canvas_comp_idx}, {"__id__": widget_idx}]

    # GameRoot child node with UITransform + our GameApp component.
    game_root_idx = add(node_base("GameRoot", canvas_idx, [], [], 0, 0, 0, 33554432, rnd))
    ui_root_idx = add({
        "__type__": "cc.UITransform",
        "_name": "",
        "_objFlags": 0,
        "__editorExtras__": {},
        "node": {"__id__": game_root_idx},
        "_enabled": True,
        "__prefab": None,
        "_contentSize": {"__type__": "cc.Size", "width": 720, "height": 1280},
        "_anchorPoint": {"__type__": "cc.Vec2", "x": 0.5, "y": 0.5},
        "_id": short_id(rnd),
    })
    script_comp_idx = add({
        "__type__": GAMEAPP_COMPRESSED_UUID,
        "_name": "",
        "_objFlags": 0,
        "__editorExtras__": {},
        "node": {"__id__": game_root_idx},
        "_enabled": True,
        "__prefab": None,
        "_id": short_id(rnd),
    })
    objs[game_root_idx]["_components"] = [{"__id__": ui_root_idx}, {"__id__": script_comp_idx}]

    objs[canvas_idx]["_children"] = [{"__id__": cam_node_idx}, {"__id__": game_root_idx}]

    # SceneGlobals and its sub-objects appended at the end.
    globals_start = len(objs)
    globals_copy = copy.deepcopy(ref_globals)
    orig_indices = sorted(globals_ids)
    orig_to_new = {orig_i: globals_start + 1 + n for n, orig_i in enumerate(orig_indices)}
    for off, key in enumerate(("ambient", "shadows", "_skybox", "fog", "octree", "skin", "lightProbeInfo", "postSettings")):
        old_ref_idx = next(i for i, o in enumerate(ref) if o is globals_objs[off])
        globals_copy[key] = {"__id__": orig_to_new[old_ref_idx]}
    globals_copy_idx = add(globals_copy)
    objs[1]["_globals"] = {"__id__": globals_copy_idx}
    objs[1]["_children"] = [{"__id__": canvas_idx}]
    scene_asset["scene"] = {"__id__": 1}
    for o in globals_objs:
        add(copy.deepcopy(o))

    # Pure 2D game: disable 3D skybox & remove internal cubemap dependencies.
    for obj in objs:
        if obj.get("__type__") == "cc.SkyboxInfo":
            obj["_enabled"] = False
            obj["_useHDR"] = False
            for k in ("_envmapHDR", "_envmap", "_diffuseMapHDR", "_diffuseMapLDR", "_envmapLDR"):
                if k in obj:
                    obj[k] = None

    # Sanity check all __id__ references.
    for idx, obj in enumerate(objs):
        def walk(v):
            if isinstance(v, dict):
                if "__id__" in v:
                    assert 0 <= v["__id__"] < len(objs), f"bad id {v['__id__']} at {idx}"
                for vv in v.values():
                    walk(vv)
            elif isinstance(v, list):
                for vv in v:
                    walk(vv)
        walk(obj)

    out_path = ROOT / "assets" / "scenes" / "Main.scene"
    out_path.write_text(json.dumps(objs, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {out_path} with {len(objs)} objects")

    # Trim engine.json modules for fast builds and clean screen (no profiler / no physics / no spine).
    engine_path = ROOT / "settings" / "v2" / "packages" / "engine.json"
    eng = json.loads(engine_path.read_text(encoding="utf-8"))
    cfg = eng["modules"]["configs"]["defaultConfig"]
    keep = {
        "base", "gfx-webgl", "gfx-webgl2", "2d", "ui", "graphics", "rich-text",
        "mask", "affine-transform", "animation", "audio", "tween", "custom-pipeline", "primitive",
    }
    for key, val in cfg["cache"].items():
        if key.endswith("-2d") or key.startswith("physics") or key in ("3d", "skeletal-animation", "xr", "particle", "particle-2d", "tiled-map", "spine", "dragon-bones", "video", "webview", "profiler", "occlusion-query", "geometry-renderer", "debug-renderer", "terrain", "light-probe", "marionette"):
            val["_value"] = False
    cfg["includeModules"] = [m for m in cfg["includeModules"] if m in keep]
    for m in keep:
        if m not in cfg["includeModules"]:
            cfg["includeModules"].append(m)
        if m in cfg["cache"] and isinstance(cfg["cache"][m], dict) and "_value" in cfg["cache"][m]:
            cfg["cache"][m]["_value"] = True
    cfg["cache"]["physics-2d-box2d"]["_value"] = False
    engine_path.write_text(json.dumps(eng, ensure_ascii=False, indent=4), encoding="utf-8")
    print("includeModules:", cfg["includeModules"])


if __name__ == "__main__":
    main()
