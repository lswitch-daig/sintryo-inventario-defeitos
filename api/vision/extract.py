from __future__ import annotations

import base64
import json
import os
import re
from http.server import BaseHTTPRequestHandler

import cv2
import numpy as np

from ._extractor import extract_machine_info_serverless

MAX_BODY_BYTES = 4 * 1024 * 1024  # 4 MB (Vercel serverless limit is 4.5 MB)
DATA_URI_PREFIX_RE = re.compile(r"^data:image/[a-zA-Z0-9.+-]+;base64,")


def _allowed_origin(origin: str | None) -> str | None:
    if not origin:
        return None
    configured = [
        o.strip()
        for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
        if o.strip()
    ]
    if origin in configured or origin.endswith(".vercel.app"):
        return origin
    return None


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("X-Content-Type-Options", "nosniff")
        origin = _allowed_origin(self.headers.get("Origin"))
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send_json(204, {})

    def do_POST(self) -> None:
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"detail": "Cabeçalho Content-Length inválido."})
            return

        if content_length <= 0 or content_length > MAX_BODY_BYTES:
            self._send_json(413, {"detail": "Imagem vazia ou acima do limite de 4 MB."})
            return

        raw_body = self.rfile.read(content_length)
        try:
            data = json.loads(raw_body.decode("utf-8"))
        except Exception:
            self._send_json(400, {"detail": "JSON inválido."})
            return

        raw_b64 = str(data.get("image_base64") or "").strip()
        if not raw_b64:
            self._send_json(400, {"detail": "Campo image_base64 é obrigatório."})
            return

        clean_b64 = DATA_URI_PREFIX_RE.sub("", raw_b64)
        try:
            img_bytes = base64.b64decode(clean_b64, validate=True)
        except Exception:
            self._send_json(400, {"detail": "Base64 de imagem inválido."})
            return

        np_buf = np.frombuffer(img_bytes, dtype=np.uint8)
        image_bgr = cv2.imdecode(np_buf, cv2.IMREAD_COLOR)
        if image_bgr is None:
            self._send_json(400, {"detail": "Não foi possível decodificar a imagem com OpenCV."})
            return

        try:
            info = extract_machine_info_serverless(image_bgr)
            self._send_json(200, info.to_dict())
        except RuntimeError as exc:
            self._send_json(503, {"detail": str(exc)})
        except Exception:
            self._send_json(500, {"detail": "Erro interno ao processar imagem."})
