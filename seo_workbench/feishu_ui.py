"""Fixed local Feishu / Lark direct integration and chat-binding routes."""
from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Literal

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError

from seo_workbench import feishu


class FeishuCredentialUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    domain: Literal["feishu", "lark"] = "feishu"
    app_id: str = Field(min_length=4, max_length=80)
    app_secret: SecretStr
    chat_id: str | None = Field(default=None, max_length=160)


class FeishuBindingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    chat_id: str = Field(min_length=4, max_length=160)
    chat_name: str = Field(default="", max_length=200)


async def _parse_body(request: Request, model):
    try:
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > 8 * 1024:
                raise HTTPException(413, "Feishu payload exceeds 8 KB limit")
        return model.model_validate(json.loads(raw))
    except HTTPException:
        raise
    except (ValueError, ValidationError):
        # Never expose Pydantic error payloads containing submitted secrets.
        raise HTTPException(400, "Invalid Feishu request fields") from None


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
                    "integration": "feishu",
                    "at": datetime.now(timezone.utc).isoformat(),
                }
            )

    @app.get("/api/v1/projects/{project_id}/integrations/feishu")
    def feishu_status(project_id: str, request: Request):
        return {"ok": True, "integration": feishu.integration_status(project(project_id, request))}

    @app.put("/api/v1/projects/{project_id}/integrations/feishu/credentials")
    async def save_feishu_credentials(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, FeishuCredentialUpdate)
        try:
            result = await asyncio.to_thread(
                feishu.configure,
                target,
                payload.app_id,
                payload.app_secret.get_secret_value(),
                domain=payload.domain,
                chat_id=payload.chat_id,
            )
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except OSError:
            raise HTTPException(500, "Feishu credentials could not be stored securely") from None

    @app.post("/api/v1/projects/{project_id}/integrations/feishu/verify")
    async def verify_feishu(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = await asyncio.to_thread(feishu.verify_connection, target)
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except OSError:
            raise HTTPException(500, "Feishu verification failed") from None

    @app.get("/api/v1/projects/{project_id}/integrations/feishu/chats")
    async def list_feishu_chats(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            chats = await asyncio.to_thread(feishu.list_chats, target)
            return {"ok": True, **chats, "integration": feishu.integration_status(target)}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None

    @app.put("/api/v1/projects/{project_id}/integrations/feishu/binding")
    async def bind_feishu_chat(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, FeishuBindingUpdate)
        try:
            result = await asyncio.to_thread(
                feishu.bind_chat,
                target,
                payload.chat_id,
                chat_name=payload.chat_name,
            )
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except OSError:
            raise HTTPException(500, "Feishu binding could not be saved") from None

    @app.delete("/api/v1/projects/{project_id}/integrations/feishu/binding")
    def unbind_feishu_chat(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = feishu.unbind_chat(target)
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None

    @app.post("/api/v1/projects/{project_id}/integrations/feishu/test-message")
    async def test_feishu_message(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            return await asyncio.to_thread(feishu.send_test_message, target)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None

    @app.delete("/api/v1/projects/{project_id}/integrations/feishu/credentials")
    def delete_feishu_credentials(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = feishu.disconnect(target)
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
