from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass

import cv2
import numpy as np

KNOWN_MANUFACTURERS = [
    ("HP", re.compile(r"\b(?:hewlett[-\s]?packard|hp|chp|elitebook|probook|zbook|pavilion|prodesk|elitedesk)\b", re.I)),
    ("Dell", re.compile(r"\b(?:dell|optiplex|latitude|poweredge|vostro|inspiron|precision)\b", re.I)),
    ("Lenovo", re.compile(r"\b(?:lenovo|thinkpad|thinkcentre|ideapad|ideacentre|legion)\b", re.I)),
    ("Apple", re.compile(r"\b(?:apple|macbook|imac|mac\s*mini|mac\s*studio|mac\s*pro)\b", re.I)),
    ("Asus", re.compile(r"\b(?:asus|zenbook|vivobook|rog|tuf)\b", re.I)),
    ("Acer", re.compile(r"\b(?:acer|aspire|travelmate|nitro|predator)\b", re.I)),
    ("Samsung", re.compile(r"\b(?:samsung|galaxy\s*book)\b", re.I)),
    ("LG", re.compile(r"\b(?:lg|gram)\b", re.I)),
    ("Positivo", re.compile(r"\b(?:positivo|motion|master)\b", re.I)),
    ("Vaio", re.compile(r"\bvaio\b", re.I)),
    ("MSI", re.compile(r"\bmsi\b", re.I)),
    ("Avell", re.compile(r"\bavell\b", re.I)),
    ("Gigabyte", re.compile(r"\bgigabyte\b", re.I)),
    ("Supermicro", re.compile(r"\bsupermicro\b", re.I)),
]

SERIAL_PATTERNS = [
    re.compile(
        r"(?:service\s*tag|s\s*/\s*n|serial(?:[\s\-]*(?:no\.?|number|num))?|n[úu]mero\s*de\s*s[ée]rie|patrim[ôo]nio)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\-]{3,23})",
        re.I,
    ),
    re.compile(r"\bsn\s*[:#\-]\s*([A-Z0-9][A-Z0-9\-]{3,23})", re.I),
    re.compile(r"\b(SNT-[A-Z0-9]{2,18})\b", re.I),
]


@dataclass
class ExtractedMachineInfo:
    manufacturer: str
    serial_number: str
    raw_text: str
    ocr_engine: str

    def to_dict(self) -> dict[str, str]:
        return {
            "manufacturer": self.manufacturer,
            "serial_number": self.serial_number,
            "raw_text": self.raw_text,
            "ocr_engine": self.ocr_engine,
        }


def preprocess_full_frame_png(image_bgr: np.ndarray) -> bytes:
    """Enhance full frame with OpenCV (upscale + bilateral denoise + CLAHE) preserving all labels."""
    h, w = image_bgr.shape[:2]
    frame = image_bgr
    if min(h, w) < 1000:
        scale = min(2.0, 1000.0 / float(max(min(h, w), 1)))
        frame = cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    denoised = cv2.bilateralFilter(gray, 7, 60, 60)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    enhanced = clahe.apply(denoised)

    ok, encoded = cv2.imencode(".png", enhanced)
    if not ok:
        raise RuntimeError("Falha ao codificar imagem pré-processada pelo OpenCV.")
    return encoded.tobytes()


def parse_machine_metadata(raw_text: str, ocr_engine: str = "opencv") -> ExtractedMachineInfo:
    """Extract ONLY manufacturer and serial_number from OCR text."""
    cleaned = re.sub(r"[<>]", "", raw_text or "")

    manufacturer = ""
    mfg_explicit = re.search(
        r"(?:manufacturer|fabricante|brand|marca|mfg)\s*[:#\-]?\s*([A-Za-z][A-Za-z0-9\s\-]{1,28})",
        cleaned,
        re.I,
    )
    if mfg_explicit:
        manufacturer = mfg_explicit.group(1).strip().splitlines()[0][:40]

    if not manufacturer:
        for brand, pattern in KNOWN_MANUFACTURERS:
            if pattern.search(cleaned):
                manufacturer = brand
                break

    serial_number = ""
    for pat in SERIAL_PATTERNS:
        m = pat.search(cleaned)
        if m:
            candidate = re.sub(r"[^A-Z0-9-]", "", m.group(1).upper())
            if 4 <= len(candidate) <= 24:
                serial_number = candidate
                break

    return ExtractedMachineInfo(
        manufacturer=manufacturer,
        serial_number=serial_number,
        raw_text=cleaned[:2000],
        ocr_engine=ocr_engine,
    )


def _extract_with_gemini(png_bytes: bytes, api_key: str) -> ExtractedMachineInfo | None:
    b64 = base64.b64encode(png_bytes).decode("ascii")
    prompt = (
        "Analise esta foto de etiqueta de computador e extraia APENAS o fabricante e o número de série. "
        "Observe também logotipos na etiqueta (ex.: logo HP, Dell, Lenovo, Apple, Acer, Asus). "
        'Responda APENAS em JSON válido com as chaves: "manufacturer", "serial_number", "raw_text". '
        "Ignore MAC-address, UUID e Product No no campo serial_number. "
        "Se algum campo não estiver visível, retorne string vazia."
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": "image/png", "data": b64}},
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={urllib.parse.quote(api_key)}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        return ExtractedMachineInfo(
            manufacturer=re.sub(r"[<>]", "", str(parsed.get("manufacturer", "")).strip())[:40],
            serial_number=re.sub(r"[^A-Z0-9-]", "", str(parsed.get("serial_number", "")).upper())[:24],
            raw_text=re.sub(r"[<>]", "", str(parsed.get("raw_text", "")).strip())[:2000],
            ocr_engine="opencv+gemini",
        )
    except Exception:
        return None


def _extract_with_ocr_space(png_bytes: bytes, api_key: str) -> ExtractedMachineInfo:
    b64_data_uri = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
    form = urllib.parse.urlencode(
        {
            "apikey": api_key,
            "base64Image": b64_data_uri,
            "language": "eng",
            "OCREngine": "2",
            "scale": "true",
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://api.ocr.space/parse/image",
        data=form,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            result = json.loads(resp.read().decode("utf-8"))
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Erro ao consultar serviço OCR na nuvem: {exc.reason}") from exc

    if result.get("IsErroredOnProcessing"):
        err_msg = result.get("ErrorMessage") or "Falha no processamento OCR."
        raise RuntimeError(str(err_msg))

    parsed_results = result.get("ParsedResults") or []
    raw_text = "\n".join(str(item.get("ParsedText", "")) for item in parsed_results).strip()
    return parse_machine_metadata(raw_text, ocr_engine="opencv+ocrspace")


def extract_machine_info_serverless(image_bgr: np.ndarray) -> ExtractedMachineInfo:
    """OpenCV preprocessing in Vercel serverless + cloud OCR/Vision extraction."""
    png_bytes = preprocess_full_frame_png(image_bgr)

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        gemini_res = _extract_with_gemini(png_bytes, gemini_key)
        if gemini_res is not None:
            return gemini_res

    ocr_space_key = os.getenv("OCR_SPACE_API_KEY", "").strip() or "helloworld"
    return _extract_with_ocr_space(png_bytes, ocr_space_key)
