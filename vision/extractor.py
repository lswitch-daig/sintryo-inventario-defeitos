from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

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

_EASYOCR_READER: Any = None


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


def preprocess_variants(image_bgr: np.ndarray) -> list[np.ndarray]:
    """Generate full-frame OpenCV-enhanced grayscale/inverted variants preserving all stickers."""
    h, w = image_bgr.shape[:2]
    frame = image_bgr
    if min(h, w) < 1000:
        scale = min(2.0, 1000.0 / float(max(min(h, w), 1)))
        frame = cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    denoised = cv2.bilateralFilter(gray, 7, 60, 60)

    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    enhanced = clahe.apply(denoised)
    inverted = cv2.bitwise_not(enhanced)

    return [enhanced, inverted]


def _run_tesseract(variants: list[np.ndarray]) -> str | None:
    try:
        import pytesseract
    except ImportError:
        return None

    chunks: list[str] = []
    for img in variants:
        try:
            text = pytesseract.image_to_string(img, config="--oem 3 --psm 6")
            if text and text.strip():
                chunks.append(text.strip())
        except Exception:
            return None
    return "\n".join(chunks).strip()


def _run_easyocr(variants: list[np.ndarray]) -> str | None:
    global _EASYOCR_READER
    try:
        import easyocr
    except ImportError:
        return None

    if _EASYOCR_READER is None:
        _EASYOCR_READER = easyocr.Reader(["pt", "en"], gpu=False, verbose=False)

    results = _EASYOCR_READER.readtext(variants[0], detail=0, paragraph=True)
    return "\n".join(str(line) for line in results).strip()


def run_ocr(image_bgr: np.ndarray) -> tuple[str, str]:
    variants = preprocess_variants(image_bgr)

    tess_text = _run_tesseract(variants)
    if tess_text is not None:
        return tess_text, "tesseract"

    easy_text = _run_easyocr(variants)
    if easy_text is not None:
        return easy_text, "easyocr"

    raise RuntimeError(
        "Nenhum motor OCR disponível. Instale Tesseract OCR + pytesseract ou easyocr."
    )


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


def extract_machine_info(image_bgr: np.ndarray) -> ExtractedMachineInfo:
    try:
        raw_text, engine = run_ocr(image_bgr)
        return parse_machine_metadata(raw_text, ocr_engine=engine)
    except RuntimeError:
        import importlib.util
        import sys
        from pathlib import Path

        extractor_path = (
            Path(__file__).resolve().parent.parent / "api" / "vision" / "_extractor.py"
        )
        spec = importlib.util.spec_from_file_location("serverless_extractor", extractor_path)
        if spec is None or spec.loader is None:
            raise RuntimeError("Módulo extrator serverless não encontrado.")
        module = importlib.util.module_from_spec(spec)
        sys.modules["serverless_extractor"] = module
        spec.loader.exec_module(module)

        res = module.extract_machine_info_serverless(image_bgr)
        return ExtractedMachineInfo(
            manufacturer=res.manufacturer,
            serial_number=res.serial_number,
            raw_text=res.raw_text,
            ocr_engine=res.ocr_engine,
        )
