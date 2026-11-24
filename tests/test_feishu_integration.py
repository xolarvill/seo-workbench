from __future__ import annotations

import io
import json
import stat
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from seo_workbench import cli, feishu, state
from seo_workbench.feishu_notify import send_report_via_feishu_gateway
from seo_workbench.ui import create_app


class _Response:
    def __init__(self, payload: dict, status: int = 200) -> None:
        self.status = status
        self._data = json.dumps(payload).encode("utf-8")

    def read(self, limit: int = -1) -> bytes:
        return self._data if limit < 0 else self._data[:limit]

    def __enter__(self) -> "_Response":
        return self

    def __exit__(self, *args) -> None:
        return None


def _fake_feishu_opener(
    *,
    chats: list[dict] | None = None,
    deny_chats: bool = False,
    fail_auth: bool = False,
    captured_posts: list[dict] | None = None,
):
    chats = chats if chats is not None else [{"chat_id": "oc_review_1", "name": "SEO Review", "chat_mode": "group"}]

    def opener(request, timeout: float = 15):
        parsed = urlsplit(request.full_url)
        if parsed.path.endswith("/open-apis/auth/v3/tenant_access_token/internal"):
            if fail_auth:
                return _Response({"code": 10014, "msg": "app secret is invalid"})
            return _Response({"code": 0, "msg": "success", "tenant_access_token": "t-secret-token", "expire": 7200})
        if parsed.path.endswith("/open-apis/bot/v3/info"):
            return _Response({"code": 0, "msg": "ok", "bot": {"app_name": "SEO Bot", "open_id": "ou_bot1", "activate_status": 2}})
        if parsed.path.endswith("/open-apis/im/v1/chats"):
            if deny_chats:
                return _Response({"code": 99991672, "msg": "No permission for scope im:chat:readonly"})
            return _Response({"code": 0, "data": {"items": chats}})
        if parsed.path.endswith("/open-apis/im/v1/messages"):
            body = json.loads((request.data or b"{}").decode("utf-8"))
            query = parse_qs(parsed.query)
            if captured_posts is not None:
                captured_posts.append({"query": query, "body": body})
            return _Response({"code": 0, "data": {"message_id": "om_test_123"}})
        raise AssertionError(f"unexpected Feishu path: {parsed.path}")

    return opener


def test_feishu_configure_chats_binding_rotation_and_secret_redaction(tmp_path: Path) -> None:
    project = tmp_path / "store"
    state.init_state("shopify", "Store", "https://www.example.com", project_dir=project)

    assert feishu.infer_receive_id_type("oc_group123") == "chat_id"
    assert feishu.infer_receive_id_type("ou_user123") == "open_id"
    with pytest.raises(ValueError, match="oc_"):
        feishu.infer_receive_id_type("bad_123")

    with pytest.raises(feishu.FeishuAuthError) as bad_auth:
        feishu.configure(
            project,
            "cli_a12345",
            "feishu-super-secret",
            opener=_fake_feishu_opener(fail_auth=True),
        )
    assert "feishu-super-secret" not in str(bad_auth.value)

    def net_error(request, timeout: float = 15):
        raise URLError("failed for feishu-super-secret")

    with pytest.raises(feishu.FeishuUnavailableError) as net_exc:
        feishu.configure(project, "cli_a12345", "feishu-super-secret", opener=net_error)
    assert "feishu-super-secret" not in str(net_exc.value)

    status = feishu.configure(
        project,
        "cli_a12345",
        "feishu-super-secret",
        opener=_fake_feishu_opener(),
    )
    assert status["status"] == "not_bound"
    assert status["bot_name"] == "SEO Bot"
    assert "feishu-super-secret" not in json.dumps(status)
    assert "t-secret-token" not in json.dumps(status)
    assert stat.S_IMODE(feishu.credential_path(project).stat().st_mode) == 0o600
    assert stat.S_IMODE(feishu.credential_path(project).parent.stat().st_mode) == 0o700

    listed = feishu.list_chats(project, opener=_fake_feishu_opener())
    assert listed["warning"] is None
    assert listed["chats"] == [{"chat_id": "oc_review_1", "name": "SEO Review", "description": None, "chat_mode": "group"}]

    bound = feishu.bind_chat(project, "oc_review_1", chat_name="SEO Review")
    assert bound["status"] == "ready"
    assert bound["receive_id_type"] == "chat_id"

    rotated = feishu.configure(
        project,
        "cli_a12345",
        "feishu-rotated-secret",
        opener=_fake_feishu_opener(),
    )
    assert rotated["status"] == "ready"
    assert rotated["chat_id"] == "oc_review_1"
    assert rotated["chat_name"] == "SEO Review"

    posts: list[dict] = []
    sent = feishu.send_test_message(project, opener=_fake_feishu_opener(captured_posts=posts))
    assert sent == {"ok": True, "message_id": "om_test_123", "chat_id": "oc_review_1"}
    assert posts[0]["query"]["receive_id_type"] == ["chat_id"]
    assert posts[0]["body"]["receive_id"] == "oc_review_1"

    unbound = feishu.unbind_chat(project)
    assert unbound["status"] == "not_bound" and unbound["configured"] is True


def test_feishu_missing_chat_list_scope_degrades_with_warning(tmp_path: Path) -> None:
    project = tmp_path / "store"
    state.init_state("general", "Store", "https://www.example.com", project_dir=project)
    status = feishu.configure(
        project,
        "cli_a12345",
        "feishu-super-secret",
        opener=_fake_feishu_opener(deny_chats=True),
    )
    assert status["configured"] is True
    assert "im:chat:readonly" in (status["chats_warning"] or "")


def test_feishu_symlink_isolation_and_notify_bridge(tmp_path: Path, monkeypatch) -> None:
    first = tmp_path / "first"
    second = tmp_path / "second"
    state.init_state("shopify", "First", "https://first.com", project_dir=first)
    state.init_state("shopify", "Second", "https://second.com", project_dir=second)

    feishu.configure(first, "cli_first123", "secret-first-123", chat_id="oc_first1", verify=False)
    assert not feishu.integration_status(second)["configured"]

    posts: list[dict] = []
    monkeypatch.setattr(feishu, "urlopen", _fake_feishu_opener(captured_posts=posts))
    report = first / "content/reports/daily.md"
    report.write_text("# Weekly Summary\n\n- Indexed ok\n", encoding="utf-8")
    result, output_path = send_report_via_feishu_gateway(
        first,
        Path("content/reports/daily.md"),
        title="Weekly Summary",
        role="ignored_role",
        profile="project",
    )
    assert result["notification_sent"] is True
    assert result["profile"] == "project"
    assert output_path.is_file()
    assert posts[0]["body"]["receive_id"] == "oc_first1"

    (second / ".runtime").symlink_to(first / ".runtime", target_is_directory=True)
    assert feishu.integration_status(second)["status"] == "unsafe_path"
    with pytest.raises(ValueError, match="symlink"):
        feishu.configure(second, "cli_second1", "secret-second-1", verify=False)


def test_feishu_cli_and_ui_routes(tmp_path: Path, monkeypatch, capsys) -> None:
    root = tmp_path / "projects"
    project = root / "store"
    state.init_state("shopify", "Store", "https://www.example.com", project_dir=project)

    posts: list[dict] = []
    monkeypatch.setattr(feishu, "urlopen", _fake_feishu_opener(captured_posts=posts))

    monkeypatch.setattr(sys, "argv", ["seo", "--project-dir", str(project), "feishu", "status", "--json"])
    assert cli.main() == 0
    assert json.loads(capsys.readouterr().out)["status"] == "needs_credentials"

    monkeypatch.setattr(sys, "stdin", io.StringIO("cli-secret-999999\n"))
    monkeypatch.setattr(
        sys,
        "argv",
        ["seo", "--project-dir", str(project), "feishu", "auth", "--app-id", "cli_abc123", "--app-secret-stdin", "--json"],
    )
    assert cli.main() == 0
    auth_out = json.loads(capsys.readouterr().out)
    assert auth_out["status"] == "not_bound"
    assert "cli-secret-999999" not in json.dumps(auth_out)

    monkeypatch.setattr(
        sys,
        "argv",
        ["seo", "--project-dir", str(project), "feishu", "bind", "--chat-id", "oc_review_1", "--name", "Review", "--json"],
    )
    assert cli.main() == 0
    assert json.loads(capsys.readouterr().out)["status"] == "ready"

    monkeypatch.setattr(sys, "argv", ["seo", "--project-dir", str(project), "feishu", "test-message", "--json"])
    assert cli.main() == 0
    assert json.loads(capsys.readouterr().out)["message_id"] == "om_test_123"

    app = create_app(projects_root=root, runtime_dir=tmp_path / ".runtime/ui", frontend_dir=None, watch_files=False)
    web = TestClient(app)
    with web:
        cross = web.put(
            "/api/v1/projects/store/integrations/feishu/credentials",
            json={"domain": "feishu", "app_id": "cli_ui1234", "app_secret": "ui-secret-123456"},
            headers={"Origin": "https://evil.example"},
        )
        assert cross.status_code == 403

        bad = web.put(
            "/api/v1/projects/store/integrations/feishu/credentials",
            json={"app_id": "cli_ui1234", "app_secret": {"nested": "ui-secret-123456"}},
        )
        assert bad.status_code == 400
        assert "ui-secret" not in bad.text

        saved = web.put(
            "/api/v1/projects/store/integrations/feishu/credentials",
            json={"domain": "lark", "app_id": "cli_ui1234", "app_secret": "ui-secret-123456"},
        )
        assert saved.status_code == 200
        assert saved.json()["integration"]["domain"] == "lark"
        assert "ui-secret" not in saved.text

        chats_res = web.get("/api/v1/projects/store/integrations/feishu/chats")
        assert chats_res.status_code == 200
        assert chats_res.json()["chats"][0]["chat_id"] == "oc_review_1"

        bound = web.put(
            "/api/v1/projects/store/integrations/feishu/binding",
            json={"chat_id": "ou_owner_9", "chat_name": "Victor"},
        )
        assert bound.status_code == 200
        assert bound.json()["integration"]["receive_id_type"] == "open_id"

        sent = web.post("/api/v1/projects/store/integrations/feishu/test-message")
        assert sent.status_code == 200 and sent.json()["message_id"] == "om_test_123"

        deleted = web.delete("/api/v1/projects/store/integrations/feishu/credentials")
        assert deleted.status_code == 200 and deleted.json()["integration"]["configured"] is False
