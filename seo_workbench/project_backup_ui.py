"""Fixed local per-project Git backup configuration and sync routes."""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from seo_workbench import project_backup


class GitBackupConfigUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    remote_url: str | None = Field(default=None, max_length=512)
    branch: str = Field(default=project_backup.DEFAULT_BRANCH, min_length=1, max_length=128)
    profile: str | None = Field(default=None, max_length=32)
    categories: dict[str, bool] | None = None
    extra_excludes: list[str] | None = Field(default=None, max_length=200)
    extra_includes: list[str] | None = Field(default=None, max_length=200)
    max_file_mb: int | None = Field(default=None, ge=1, le=500)
    max_total_mb: int | None = Field(default=None, ge=1, le=2000)


class GitBackupScopeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile: str | None = Field(default=None, max_length=32)
    categories: dict[str, bool] | None = None
    extra_excludes: list[str] | None = Field(default=None, max_length=200)
    extra_includes: list[str] | None = Field(default=None, max_length=200)
    max_file_mb: int | None = Field(default=None, ge=1, le=500)
    max_total_mb: int | None = Field(default=None, ge=1, le=2000)
    prune_ignored: bool = False


class GitBackupScopePreview(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile: str | None = Field(default=None, max_length=32)
    categories: dict[str, bool] | None = None
    extra_excludes: list[str] | None = Field(default=None, max_length=200)
    extra_includes: list[str] | None = Field(default=None, max_length=200)
    max_file_mb: int | None = Field(default=None, ge=1, le=500)
    max_total_mb: int | None = Field(default=None, ge=1, le=2000)


class GitBackupPushRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str | None = Field(default=None, max_length=500)
    push: bool = True
    dry_run: bool = False
    allow_large: bool = False


async def _parse_body(request: Request, model):
    try:
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > 16 * 1024:
                raise HTTPException(413, "Git backup payload exceeds 16 KB limit")
        if not raw:
            return model.model_validate({})
        return model.model_validate(json.loads(raw))
    except HTTPException:
        raise
    except (ValueError, ValidationError) as exc:
        raise HTTPException(400, f"Invalid Git backup request fields: {exc}") from None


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
                    "integration": "git-backup",
                    "at": datetime.now(timezone.utc).isoformat(),
                }
            )

    @app.get("/api/v1/projects/{project_id}/integrations/git-backup")
    def git_backup_status(project_id: str, request: Request, preview: bool = False):
        target = project(project_id, request)
        return {"ok": True, "integration": project_backup.backup_status(target, include_preview=preview)}

    @app.put("/api/v1/projects/{project_id}/integrations/git-backup/config")
    async def save_git_backup_config(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, GitBackupConfigUpdate)
        try:
            result = await asyncio.to_thread(
                project_backup.init_backup,
                target,
                remote_url=payload.remote_url,
                branch=payload.branch,
                profile=payload.profile,
                categories=payload.categories,
                extra_excludes=payload.extra_excludes,
                extra_includes=payload.extra_includes,
                max_file_mb=payload.max_file_mb,
                max_total_mb=payload.max_total_mb,
            )
            publish_update(project_id)
            return {"ok": True, "integration": result}
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None

    @app.put("/api/v1/projects/{project_id}/integrations/git-backup/scope")
    async def save_git_backup_scope(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, GitBackupScopeUpdate)
        try:
            result = await asyncio.to_thread(
                project_backup.update_scope,
                target,
                profile=payload.profile,
                categories=payload.categories,
                extra_excludes=payload.extra_excludes,
                extra_includes=payload.extra_includes,
                max_file_mb=payload.max_file_mb,
                max_total_mb=payload.max_total_mb,
                prune_ignored=payload.prune_ignored,
            )
            publish_update(project_id)
            return {
                "ok": True,
                "pruned_files": result["pruned_files"],
                "integration": result["backup"],
            }
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None

    @app.post("/api/v1/projects/{project_id}/integrations/git-backup/scope/preview")
    async def preview_git_backup_scope(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, GitBackupScopePreview)
        try:
            base_scope = project_backup._load_config(target)["scope"]
            candidate = project_backup.normalize_scope(
                profile=payload.profile,
                categories=payload.categories,
                extra_excludes=payload.extra_excludes,
                extra_includes=payload.extra_includes,
                max_file_mb=payload.max_file_mb,
                max_total_mb=payload.max_total_mb,
                base=base_scope,
            )
            result = await asyncio.to_thread(project_backup.preview_scope, target, candidate)
            return {"ok": True, "preview": result}
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None

    @app.post("/api/v1/projects/{project_id}/integrations/git-backup/verify")
    async def verify_git_backup(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = await asyncio.to_thread(project_backup.verify_remote, target)
            publish_update(project_id)
            return {
                "ok": True,
                "reachable": result["reachable"],
                "remote_url": result["remote_url"],
                "remote_branches": result["remote_branches"],
                "integration": result["backup"],
            }
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None

    @app.post("/api/v1/projects/{project_id}/integrations/git-backup/push")
    async def push_git_backup(project_id: str, request: Request):
        target = project(project_id, request)
        payload = await _parse_body(request, GitBackupPushRequest)
        try:
            result = await asyncio.to_thread(
                project_backup.push_backup,
                target,
                message=payload.message,
                push=payload.push,
                dry_run=payload.dry_run,
                allow_large=payload.allow_large,
            )
            publish_update(project_id)
            backup = result.pop("backup")
            return {**result, "integration": backup}
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None

    @app.post("/api/v1/projects/{project_id}/integrations/git-backup/pull")
    async def pull_git_backup(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = await asyncio.to_thread(project_backup.pull_backup, target)
            publish_update(project_id)
            return {"ok": True, "pulled": result["pulled"], "integration": result["backup"]}
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None

    @app.delete("/api/v1/projects/{project_id}/integrations/git-backup/remote")
    async def disconnect_git_backup(project_id: str, request: Request):
        target = project(project_id, request)
        try:
            result = await asyncio.to_thread(project_backup.disconnect_backup, target)
            publish_update(project_id)
            return {"ok": True, "integration": result["backup"]}
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(502, str(exc)) from None
