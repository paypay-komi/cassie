#!/usr/bin/env python3
"""HTTP bridge for abacusai/Smaug-AI-Image-Detector running on llama.cpp.

llama.cpp's server exposes the GGUF encoder but only returns embeddings, so
this bridge loads the model's classification head (head.json) and turns those
embeddings into a calibrated AI-generated probability.
"""

import argparse
import base64
import io
import json
import os
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image

_lock = threading.Lock()
_detector = None


def load_detector(model_dir):
    global _detector
    if _detector is not None:
        return _detector
    sys.path.insert(0, model_dir)
    from smaug_image_detect_gguf import SmaugImageDetectGGUF

    _detector = SmaugImageDetectGGUF(os.environ["SMAUG_ENDPOINT"])
    return _detector


def decode_image(value):
    if not value:
        raise ValueError("missing image")
    if "," in value:
        value = value.split(",", 1)[1]
    return Image.open(io.BytesIO(base64.b64decode(value))).convert("RGB")


class Handler(BaseHTTPRequestHandler):
    server_version = "smaug-bridge/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("[smaug] " + (fmt % args) + "\n")

    def _send(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/health", "/healthz"):
            self._send(200, {"ok": True, "model": "Smaug-AI-Image-Detector"})
            return
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path not in ("/detect", "/v1/detect"):
            self._send(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(length) or b"{}")
            image = decode_image(data.get("image"))
            crops = int(data.get("crops") or 3)
            if crops not in (1, 3):
                crops = 3
            with _lock:
                probability = float(load_detector(self.server.model_dir)(image, crops=crops))
            probability = min(1.0, max(0.0, probability))
            self._send(
                200,
                {
                    "probability": probability,
                    "percent": round(probability * 100),
                    "label": "ai" if probability >= 0.5 else "real",
                    "crops": crops,
                    "model": "Smaug-AI-Image-Detector",
                },
            )
        except Exception as error:  # noqa: BLE001
            traceback.print_exc()
            self._send(500, {"error": str(error)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8091)
    parser.add_argument("--model-dir", required=True)
    parser.add_argument("--encoder", default="http://127.0.0.1:8081")
    args = parser.parse_args()

    os.environ["SMAUG_ENDPOINT"] = args.encoder.rstrip("/")
    os.environ.setdefault("SMAUG_HEAD", os.path.join(args.model_dir, "head.json"))

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.model_dir = args.model_dir
    sys.stderr.write(f"[smaug] listening on http://{args.host}:{args.port}\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
