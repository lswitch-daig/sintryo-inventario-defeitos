# Sintryo · Visão Computacional (OpenCV + Python)

Módulo em Python + OpenCV para capturar fotos da câmera do celular (via navegador, DroidCam/USB ou IP Webcam) e extrair **Fabricante**, **Modelo** e **Número de Série** da etiqueta do computador.

## 1. Instalação

```bash
cd vision
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

> **OCR**: Instale o [Tesseract OCR para Windows](https://github.com/UB-Mannheim/tesseract/wiki) (recomendado, mais rápido) **ou** utilize o `easyocr` incluído no `requirements.txt` como fallback automático.

## 2. Uso integrado ao site (API FastAPI)

Inicie o servidor de visão computacional na porta `8000`:

```bash
cd vision
uvicorn api:app --host 127.0.0.1 --port 8000
```

No modal **Registrar Defeito** do site, você poderá:
- **Tirar Foto com Câmera** (abre a câmera do celular/navegador ou envia foto da etiqueta);
- **Capturar via Câmera IP / OpenCV** (informa o índice da câmera USB/DroidCam ou a URL do app *IP Webcam* do celular, ex.: `http://192.168.1.50:8080/video`).

Os campos **Patrimônio / Tag (S/N)**, **Nome / Modelo** e **Categoria** serão preenchidos automaticamente.

## 3. Uso direto via script Python (registra direto no Supabase)

Com câmera USB/DroidCam/Iriun conectada:
```bash
python vision/camera_capture.py --sector "TI · Suporte" --severity alta
```

Ou apontando diretamente para o app **IP Webcam** no celular:
```bash
python vision/camera_capture.py --source http://192.168.1.50:8080/video --sector "Financeiro"
```

Pressione **ESPAÇO** na janela do OpenCV para tirar a foto, conferir os dados extraídos e gravar no Supabase.
