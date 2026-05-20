#!/usr/bin/env python3
"""Local LLM proxy for the VPR demo viewer.

It serves project files and exposes one LLM endpoint:

    POST /api/llm/generate

The implementation intentionally uses only the Python standard library so the
demo can run without installing FastAPI/Flask.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import sys
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = Path(__file__).resolve().parent
OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses"
ORIGINALITY_CHECKER_PATH = (
    ROOT_DIR
    / "methodist_contour"
    / "служебное"
    / "проверки"
    / "сходство_с_пособием.py"
)


def load_env_file(path: Path) -> None:
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def load_environment() -> None:
    load_env_file(ROOT_DIR / ".env")
    load_env_file(BACKEND_DIR / ".env")


def json_response(handler: SimpleHTTPRequestHandler, status: int, payload: dict[str, Any]) -> None:
    body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def read_json_body(handler: SimpleHTTPRequestHandler) -> dict[str, Any]:
    length = int(handler.headers.get("Content-Length", "0"))
    raw = handler.rfile.read(length)
    if not raw:
        return {}
    return json.loads(raw.decode("utf-8"))


def extract_response_text(payload: dict[str, Any]) -> str:
    direct = payload.get("output_text")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()

    chunks: list[str] = []
    for item in payload.get("output", []) or []:
        for content in item.get("content", []) or []:
            text = content.get("text")
            if isinstance(text, str):
                chunks.append(text)
    return "\n".join(chunks).strip()


def call_openai(prompt: str, model: str, instructions: str) -> dict[str, Any]:
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is not configured")

    request_payload: dict[str, Any] = {
        "model": model,
        "input": prompt,
        "instructions": instructions,
    }

    max_output_tokens = os.environ.get("OPENAI_MAX_OUTPUT_TOKENS", "").strip()
    if max_output_tokens:
        request_payload["max_output_tokens"] = int(max_output_tokens)

    request = urllib.request.Request(
        OPENAI_RESPONSES_URL,
        data=json.dumps(request_payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            response_payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"OpenAI API error {error.code}: {body}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"OpenAI connection error: {error.reason}") from error

    text = extract_response_text(response_payload)
    if not text:
        raise RuntimeError("OpenAI response did not contain text output")

    return {
        "text": text,
        "model": model,
        "provider": "openai",
        "response_id": response_payload.get("id"),
    }


def check_originality(text: str) -> dict[str, Any]:
    if not ORIGINALITY_CHECKER_PATH.exists():
        raise RuntimeError(f"Originality checker not found: {ORIGINALITY_CHECKER_PATH}")

    spec = importlib.util.spec_from_file_location(
        "vpr_originality_checker",
        ORIGINALITY_CHECKER_PATH,
    )
    if spec is None or spec.loader is None:
        raise RuntimeError("Originality checker cannot be loaded")

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    similar, reason = module.is_similar(text)
    return {
        "ok": not similar,
        "similar": bool(similar),
        "status": "passed" if not similar else "failed",
        "reason": reason or "",
        "checker": "methodist_contour/служебное/проверки/сходство_с_пособием.py",
    }


def demo_instructions() -> str:
    return (
        "Ты помощник методиста в проекте генерации вариантов ВПР по информатике. "
        "Работай строго по переданной спецификации. Не меняй проверяемый навык, "
        "формат ответа и тип задания. Верни готовый вариант, эталонный ответ и "
        "краткий комментарий для ревью методиста."
    )


class VprDemoHandler(SimpleHTTPRequestHandler):
    server_version = "VprLlmProxy/0.1"

    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.end_headers()

    def do_GET(self) -> None:
        if self.path.startswith("/api/llm/status"):
            model = os.environ.get("OPENAI_MODEL", "gpt-5.5")
            json_response(
                self,
                200,
                {
                    "configured": bool(os.environ.get("OPENAI_API_KEY", "").strip()),
                    "provider": "openai",
                    "model": model,
                },
            )
            return
        super().do_GET()

    def do_POST(self) -> None:
        if self.path.startswith("/api/llm/generate"):
            self.handle_llm_generate()
            return
        if self.path.startswith("/api/originality/check"):
            self.handle_originality_check()
            return
        json_response(self, 404, {"error": "not_found"})

    def handle_llm_generate(self) -> None:
        try:
            payload = read_json_body(self)
            prompt = str(payload.get("prompt", "")).strip()
            if not prompt:
                json_response(self, 400, {"error": "empty_prompt"})
                return

            model = str(payload.get("model") or os.environ.get("OPENAI_MODEL") or "gpt-5.5")
            instructions = str(payload.get("instructions") or demo_instructions())
            result = call_openai(prompt=prompt, model=model, instructions=instructions)
            json_response(self, 200, result)
        except RuntimeError as error:
            status = 503 if "OPENAI_API_KEY" in str(error) else 502
            json_response(self, status, {"error": str(error)})
        except json.JSONDecodeError:
            json_response(self, 400, {"error": "invalid_json"})
        except Exception as error:  # noqa: BLE001
            json_response(self, 500, {"error": str(error)})

    def handle_originality_check(self) -> None:
        try:
            payload = read_json_body(self)
            text = str(payload.get("text", "")).strip()
            if not text:
                json_response(self, 400, {"error": "empty_text"})
                return

            result = check_originality(text)
            json_response(self, 200, result)
        except RuntimeError as error:
            json_response(self, 502, {"error": str(error)})
        except json.JSONDecodeError:
            json_response(self, 400, {"error": "invalid_json"})
        except Exception as error:  # noqa: BLE001
            json_response(self, 500, {"error": str(error)})


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the local VPR LLM proxy.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()

    load_environment()
    os.chdir(ROOT_DIR)

    server = ThreadingHTTPServer((args.host, args.port), VprDemoHandler)
    print(f"VPR viewer:       http://{args.host}:{args.port}/viewer.html")
    print(f"Methodist form:   http://{args.host}:{args.port}/methodist_viewer/viewer.html")
    print("Stop: Ctrl+C")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping LLM proxy...")
        return 0


if __name__ == "__main__":
    sys.exit(main())
