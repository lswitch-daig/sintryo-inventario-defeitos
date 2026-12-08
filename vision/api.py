from __future__ import annotations

import base64
import os
import re
from typing import Optional

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from camera_capture import detect_available_cameras, open_camera_source
from extractor import extract_machine_info

ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # 4 MB
DATA_URI_PREFIX_RE = re.compile(r"^data:image/[a-zA-Z0-9.+-]+;base64,")
SAFE_CAMERA_URL_RE = re.compile(r"^https?://[A-Za-z0-9.\-:]+(?:/[A-Za-z0-9._\-/?=&]*)?$")

app = FastAPI(title="Sintryo OpenCV Vision API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


class CaptureDeviceRequest(BaseModel):
    source: Optional[str] = None


class ExtractBase64Request(BaseModel):
    image_base64: str


@app.get("/api/vision/health")
def vision_health() -> dict[str, str]:
    return {"status": "ok", "service": "opencv-vision"}


@app.get("/api/vision/cameras")
def list_cameras() -> dict[str, list[int]]:
    return {"cameras": detect_available_cameras()}


@app.post("/api/vision/extract")
async def extract_from_upload(payload: ExtractBase64Request) -> dict[str, str]:
    clean_b64 = DATA_URI_PREFIX_RE.sub("", payload.image_base64.strip())
    if not clean_b64:
        raise HTTPException(status_code=400, detail="Imagem vazia.")

    try:
        raw_bytes = base64.b64decode(clean_b64, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Base64 de imagem inválido.") from exc

    if not raw_bytes or len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Imagem vazia ou acima do limite de 4 MB.")

    np_buf = np.frombuffer(raw_bytes, dtype=np.uint8)
    image_bgr = cv2.imdecode(np_buf, cv2.IMREAD_COLOR)
    if image_bgr is None:
        raise HTTPException(status_code=400, detail="Não foi possível decodificar a imagem com OpenCV.")

    try:
        info = extract_machine_info(image_bgr)
        return info.to_dict()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/vision/capture-device")
def capture_from_device(payload: CaptureDeviceRequest) -> dict[str, str]:
    src: str | int
    raw_src = (payload.source or "").strip()

    if not raw_src:
        cams = detect_available_cameras()
        if not cams:
            raise HTTPException(
                status_code=404,
                detail="Nenhuma câmera detectada. Conecte o celular via DroidCam/USB ou informe a URL do IP Webcam.",
            )
        src = cams[-1]
    elif raw_src.isdigit():
        idx = int(raw_src)
        if idx < 0 or idx > 10:
            raise HTTPException(status_code=400, detail="Índice de câmera inválido.")
        src = idx
    else:
        if not SAFE_CAMERA_URL_RE.match(raw_src):
            raise HTTPException(status_code=400, detail="URL de câmera IP inválida.")
        src = raw_src

    try:
        cap = open_camera_source(src)
        try:
            ok, frame = cap.read()
        finally:
            cap.release()
        if not ok or frame is None:
            raise HTTPException(status_code=502, detail="Falha ao capturar frame da câmera.")
        info = extract_machine_info(frame)
        return info.to_dict()
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
