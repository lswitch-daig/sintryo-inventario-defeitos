from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

import cv2
from dotenv import load_dotenv
from supabase import create_client

from extractor import extract_machine_info

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")


def detect_available_cameras(max_index: int = 5) -> list[int]:
    """Probe OpenCV camera indices (USB / DroidCam / Iriun phone webcam)."""
    found: list[int] = []
    for idx in range(max_index + 1):
        cap = cv2.VideoCapture(idx, cv2.CAP_DSHOW if sys.platform.startswith("win") else cv2.CAP_ANY)
        if cap.isOpened():
            ok, _ = cap.read()
            if ok:
                found.append(idx)
        cap.release()
    return found


def open_camera_source(source: str | int) -> cv2.VideoCapture:
    if isinstance(source, int):
        cap = cv2.VideoCapture(source, cv2.CAP_DSHOW if sys.platform.startswith("win") else cv2.CAP_ANY)
    else:
        cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise RuntimeError(f"Não foi possível abrir a câmera: {source}")
    return cap


def capture_photo_interactive(source: str | int) -> "cv2.typing.MatLike":
    cap = open_camera_source(source)
    window_name = "Sintryo OpenCV - ESPACO para capturar | Q para sair"
    captured = None

    try:
        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                continue

            preview = frame.copy()
            cv2.putText(
                preview,
                "ESPACO: Tirar Foto | Q: Sair",
                (16, 34),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.8,
                (0, 220, 120),
                2,
            )
            cv2.imshow(window_name, preview)
            key = cv2.waitKey(1) & 0xFF
            if key == ord(" "):
                captured = frame.copy()
                break
            if key in (ord("q"), ord("Q"), 27):
                break
    finally:
        cap.release()
        cv2.destroyAllWindows()

    if captured is None:
        raise RuntimeError("Captura cancelada pelo usuário.")
    return captured


def register_in_supabase(
    serial_number: str,
    manufacturer: str,
    sector: str,
    defect_summary: str,
    defect_details: str,
    severity: str,
    reported_by: str,
) -> dict:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados no .env.")

    client = create_client(url, key)
    machine_name = manufacturer.strip() or "Computador Identificado via OpenCV"
    asset_tag = (serial_number or f"SNT-{os.getpid()}").upper()[:24]

    payload = {
        "asset_tag": asset_tag,
        "name": machine_name[:120],
        "category": "Desktop",
        "sector": sector[:100],
        "defect_summary": defect_summary[:200],
        "defect_details": defect_details[:2000],
        "severity": severity,
        "status": "em_triagem",
        "downtime_hours": 0,
        "estimated_cost": 0,
        "reported_by": reported_by,
    }
    res = client.table("defective_machines").upsert(payload, on_conflict="asset_tag").execute()
    return res.data[0] if res.data else payload


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Captura foto da câmera do celular via OpenCV, extrai S/N, modelo e fabricante e registra no Supabase."
    )
    parser.add_argument(
        "--source",
        default=None,
        help="Índice da câmera (ex: 0, 1) ou URL IP Webcam do celular (ex: http://192.168.1.50:8080/video)",
    )
    parser.add_argument("--sector", default="TI · Suporte", help="Setor do computador")
    parser.add_argument("--defect", default="", help="Resumo do defeito")
    parser.add_argument("--severity", default="media", choices=["critica", "alta", "media", "baixa"])
    parser.add_argument("--reported-by", default="inventario@sintryo.com", help="E-mail @sintryo.com do operador")
    parser.add_argument("--no-save", action="store_true", help="Apenas extrair sem gravar no banco")
    args = parser.parse_args()

    source: str | int
    if args.source is None:
        cams = detect_available_cameras()
        if not cams:
            print("Nenhuma câmera local/USB/DroidCam encontrada. Informe --source http://<IP-CELULAR>:8080/video")
            sys.exit(1)
        print(f"Câmeras detectadas: {cams} -> usando índice {cams[-1]}")
        source = cams[-1]
    elif args.source.isdigit():
        source = int(args.source)
    else:
        source = args.source

    frame = capture_photo_interactive(source)
    info = extract_machine_info(frame)

    print("\n--- Dados Extraídos via OpenCV ---")
    print(f"Fabricante : {info.manufacturer or '(não identificado)'}")
    print(f"Nº de Série: {info.serial_number or '(não identificado)'}")
    print(f"Motor OCR  : {info.ocr_engine}")

    if args.no_save:
        return

    defect_summary = args.defect.strip() or input("\nResumo do defeito: ").strip() or "Defeito registrado via câmera OpenCV"
    created = register_in_supabase(
        serial_number=info.serial_number,
        manufacturer=info.manufacturer,
        sector=args.sector,
        defect_summary=defect_summary,
        defect_details=f"OCR ({info.ocr_engine}):\n{info.raw_text[:500]}",
        severity=args.severity,
        reported_by=args.reported_by,
    )
    print("\nRegistrado no banco com sucesso:", created.get("id"), created.get("asset_tag"))


if __name__ == "__main__":
    main()
