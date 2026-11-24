"""Fixed local Bing Webmaster Tools credential and binding routes."""
from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError

from seo_workbench import bing
from seo_workbench_tools.bing_probe import BingAuthError, BingRateLimitError


class BingCredentialUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: SecretStr
    site_url: str | None = Field(default=None, max_length=2048)


class BingBindingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    site_url: str = Field(min_length=1, max_length=2048)


async def _parse_body(request: Request, model):
    try:
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > 8 * 1024:
                raise HTTPException(413, "Bing payload exceeds 8 KB limit")
        return model.model_validate(json.loads(raw))
    except HTTPException:
        raise
    except (ValueError, ValidationError):
        # Never echo Pydantic error payloads that might contain submitted secrets.
        raise HTTPException(400, "Invalid Bing request fields") from None


def register(app, projects_root, project_resolver, require_local, hub=None):
    def project(project_id: str, request: Request):
        require_local(request)
        return project_resolver(project_id, projects_root)

    def publish_update(project_id: str) -> None:
        if hub is not None:
            hub.publish(
                {
                    "type": "integration.updated",
                    "project_id": project_id,
                    "integration": "bing",
                    "at": datetime.now(timezone.utc).isoformat(),
                }
            )

    @app.get("/api/v1/projects/{project_id}/integrations/bing")
    def bing_status(project_id: str, request: Request):
        return {"ok": True, "integration": bing.integration_status(project(project_id, request))}

    @app.put("/api/v1/projects/{project_id}/integrations/bing/credentials")
    async def save_bing_credentials(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, BingCredentialUpdate)
        try:
            result = await asyncio.to_thread(
                bing.configure,
                target,
                payload.api_key.get_secret_value(),
                site_url=payload.site_url,
            )
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except BingRateLimitError as exc:
            raise HTTPException(429, str(exc)) from None
        except BingAuthError as exc:
            raise HTTPException(400, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except OSError:
            raise HTTPException(500, "Bing credentials could not be stored securely") from None

    @app.post("/api/v1/projects/{project_id}/integrations/bing/verify")
    async def verify_bing(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = await asyncio.to_thread(bing.verify_connection, target)
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except BingRateLimitError as exc:
            raise HTTPException(429, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except OSError:
            raise HTTPException(500, "Bing verification failed") from None

    @app.get("/api/v1/projects/{project_id}/integrations/bing/sites")
    async def list_bing_sites(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            sites = await asyncio.to_thread(bing.list_sites, target)
            return {"ok": True, "sites": sites, "integration": bing.integration_status(target)}
        except BingRateLimitError as exc:
            raise HTTPException(429, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None

    @app.put("/api/v1/projects/{project_id}/integrations/bing/binding")
    async def bind_bing_site(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, BingBindingUpdate)
        try:
            result = await asyncio.to_thread(bing.bind_site, target, payload.site_url)
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except BingRateLimitError as exc:
            raise HTTPException(429, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except OSError:
            raise HTTPException(500, "Bing binding could not be saved") from None

    @app.delete("/api/v1/projects/{project_id}/integrations/bing/credentials")
    def delete_bing_credentials(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = bing.disconnect(target)
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
