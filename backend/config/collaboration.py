import json
import os
import urllib.request
import uuid


def notify_collaboration(path: str, payload: dict) -> None:
    base_url = os.getenv("COLLAB_INTERNAL_URL", "http://127.0.0.1:1234").rstrip("/")
    secret = os.getenv("INTERNAL_SERVICE_SECRET", "").strip()
    if not secret:
        return
    request = urllib.request.Request(
        f"{base_url}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {secret}",
            "X-Request-Id": str(uuid.uuid4()),
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=2):
            pass
    except Exception:
        # C1 revalidation remains the closed-failure fallback.
        return
