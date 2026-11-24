from __future__ import annotations

import io
import json
import stat
import subprocess
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from seo_workbench import bing, cli, state
from seo_workbench.ui import create_app
from seo_workbench_tools import bing_probe


class _Response:
    def __init__(self, payload: dict) -> None:
        self._data = json.dumps(payload).encode("utf-8")

    def read(self, limit: int = -1) -> bytes:
        return self._data if limit < 0 else self._data[:limit]

    def __enter__(self) -> "_Response":
        return self

    def __exit__(self, *args) -> None:
        return None


def _fake_opener(sites: list[dict], *, fail_endpoints: set[str] | None = None):
    fail_endpoints = fail_endpoints or set()

    def opener(request, timeout: float = 15):
        parsed = urlsplit(request.full_url)
        method = parsed.path.rsplit("/", 1)[-1]
        if method in fail_endpoints:
            raise URLError("temporary network issue")
        if method == "GetUserSites":
            return _Response({"d": sites})
        if method == "GetRankAndTrafficStats":
            return _Response({"d": [{"Date": "/Date(1754870400000)/", "Clicks": 120, "Impressions": 3400}]})
        if method == "GetQueryStats":
            return _Response(
                {
                    "d": [
                        {
                            "Query": "ergonomic desk",
                            "Date": "/Date(1754870400000-0700)/",
                            "Clicks": 42,
                            "Impressions": 810,
                            "AvgClickPosition": 3,
                            "AvgImpressionPosition": 5,
                        }
                    ]
                }
            )
        if method == "GetPageStats":
            return _Response(
                {
                    "d": [
                        {
                            "Query": "https://example.com/desk",
                            "Date": "/Date(1754870400000)/",
                            "Clicks": 35,
                            "Impressions": 620,
                        }
                    ]
                }
            )
        if method == "GetCrawlStats":
            return _Response({"d": [{"Date": "/Date(1754870400000)/", "CrawledPages": 240, "InIndex": 180}]})
        raise AssertionError(f"unexpected endpoint: {method} query={parse_qs(parsed.query)}")

    return opener


def test_parse_ms_json_date_and_site_matching() -> None:
    assert bing_probe.parse_ms_json_date("/Date(1754870400000)/") == "2025-08-11"
    assert bing_probe.parse_ms_json_date("/Date(1754870400000-0700)/") == "2025-08-11"
    assert bing_probe.parse_ms_json_date("2026-10-01T00:00:00Z") == "2026-10-01"
    assert bing_probe.parse_ms_json_date("invalid") is None

    sites = [
        {"site_url": "https://example.com/", "is_verified": True},
        {"site_url": "http://www.example.com/", "is_verified": True},
        {"site_url": "https://other.com/", "is_verified": True},
    ]
    assert bing_probe.site_covers_project_url("https://www.example.com/", "https://www.example.com/blog") == (True, 3)
    assert bing_probe.site_covers_project_url("http://www.example.com/", "https://www.example.com/blog") == (True, 2)
    assert bing_probe.site_covers_project_url("https://example.com/", "https://www.example.com/blog") == (True, 1)
    assert bing_probe.select_matching_site(sites, "https://www.example.com/") == ("http://www.example.com/", None)

    unverified = [{"site_url": "https://www.example.com/", "is_verified": False}]
    assert bing_probe.select_matching_site(unverified, "https://www.example.com/") == (
        None,
        "https://www.example.com/",
    )


def test_bing_probe_scrubs_api_key_and_handles_http_errors() -> None:
    secret = "bing-secret-key-987654"

    def bad_opener(request, timeout: float = 15):
        raise HTTPError(request.full_url, 403, "Forbidden", {}, io.BytesIO(b"NotAuthorized"))

    with pytest.raises(bing_probe.BingAuthError) as exc:
        bing_probe.get_user_sites(secret, opener=bad_opener)
    assert secret not in str(exc.value)

    def net_opener(request, timeout: float = 15):
        raise URLError(f"failed for {secret}")

    with pytest.raises(bing_probe.BingUnavailableError) as net_exc:
        bing_probe.get_user_sites(secret, opener=net_opener)
    assert secret not in str(net_exc.value)


def test_bing_configure_bind_collect_and_permissions(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv(bing.ENV_KEY, raising=False)
    project = tmp_path / "store"
    state.init_state("general", "Store", "https://www.example.com", project_dir=project)

    assert bing.collect(project)["reason_code"] == "needs_config"

    sites = [
        {
            "Url": "https://www.example.com/",
            "IsVerified": True,
            "AuthenticationCode": "AUTH123",
            "DnsVerificationCode": "dns123",
        },
        {"Url": "https://example.com/", "IsVerified": True},
        {"Url": "https://pending.example.com/", "IsVerified": False},
    ]
    opener = _fake_opener(sites)

    status = bing.configure(project, "bing-secret-123456", opener=opener)
    assert status["status"] == "ready"
    assert status["site_url"] == "https://www.example.com/"
    assert status["site_verified"] is True
    assert "bing-secret-123456" not in json.dumps(status)
    assert "AUTH123" not in json.dumps(status)
    assert stat.S_IMODE(bing.credential_path(project).stat().st_mode) == 0o600
    assert stat.S_IMODE(bing.credential_path(project).parent.stat().st_mode) == 0o700

    with pytest.raises(ValueError, match="not verified yet"):
        bing.bind_site(project, "https://pending.example.com/", opener=opener)

    status = bing.bind_site(project, "https://example.com/", opener=opener)
    assert status["site_url"] == "https://example.com/"

    evidence = bing.collect(project, opener=opener)
    assert evidence["collection_status"] == "ok"
    assert evidence["components"]["rank_and_traffic"]["rows"] == [
        {"date": "2025-08-11", "clicks": 120, "impressions": 3400}
    ]
    assert evidence["components"]["queries"]["rows"][0]["query"] == "ergonomic desk"
    assert evidence["components"]["pages"]["rows"][0]["page"] == "https://example.com/desk"
    assert evidence["components"]["crawl"]["rows"] == [
        {"date": "2025-08-11", "crawled_pages": 240, "in_index": 180}
    ]
    assert "crawl_errors" not in evidence["components"]["crawl"]["rows"][0]
    assert "bing-secret-123456" not in json.dumps(evidence)
    latest = project / "audits/bing/latest.json"
    assert latest.is_file() and stat.S_IMODE(latest.stat().st_mode) == 0o600

    partial = bing.collect(project, opener=_fake_opener(sites, fail_endpoints={"GetCrawlStats"}))
    assert partial["collection_status"] == "partial"
    assert partial["components"]["crawl"]["status"] == "failed"

    after_disconnect = bing.disconnect(project)
    assert after_disconnect["configured"] is False
    assert latest.is_file()


def test_bing_symlink_and_project_isolation(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv(bing.ENV_KEY, raising=False)
    first = tmp_path / "first"
    second = tmp_path / "second"
    state.init_state("general", "First", "https://first.com", project_dir=first)
    state.init_state("general", "Second", "https://second.com", project_dir=second)
    bing.configure(first, "bing-secret-123456", verify=False)
    assert not bing.integration_status(second)["configured"]

    (second / ".runtime").symlink_to(first / ".runtime", target_is_directory=True)
    assert bing.integration_status(second)["status"] == "unsafe_path"
    with pytest.raises(ValueError, match="symlink"):
        bing.configure(second, "bing-secret-999999", verify=False)


def test_bing_cli_and_ui_routes(tmp_path: Path, monkeypatch, capsys) -> None:
    monkeypatch.delenv(bing.ENV_KEY, raising=False)
    root = tmp_path / "projects"
    project = root / "store"
    state.init_state("general", "Store", "https://www.example.com", project_dir=project)

    sites = [{"Url": "https://www.example.com/", "IsVerified": True}]
    monkeypatch.setattr("seo_workbench_tools.bing_probe.urlopen", _fake_opener(sites))

    monkeypatch.setattr(sys, "argv", ["seo", "--project-dir", str(project), "bing", "status", "--json"])
    assert cli.main() == 0
    assert json.loads(capsys.readouterr().out)["status"] == "needs_credentials"

    monkeypatch.setattr(sys, "stdin", io.StringIO("bing-secret-cli-123\n"))
    monkeypatch.setattr(sys, "argv", ["seo", "--project-dir", str(project), "bing", "auth", "--api-key-stdin", "--json"])
    assert cli.main() == 0
    auth_out = json.loads(capsys.readouterr().out)
    assert auth_out["status"] == "ready"
    assert "bing-secret-cli-123" not in json.dumps(auth_out)

    monkeypatch.setattr(sys, "argv", ["seo", "--project-dir", str(project), "bing", "collect", "--json"])
    assert cli.main() == 0
    collect_out = json.loads(capsys.readouterr().out)
    assert collect_out["collection_status"] == "ok"

    app = create_app(projects_root=root, runtime_dir=tmp_path / ".runtime/ui", frontend_dir=None, watch_files=False)
    web = TestClient(app)
    with web:
        cross = web.put(
            "/api/v1/projects/store/integrations/bing/credentials",
            json={"api_key": "bing-ui-secret-12345"},
            headers={"Origin": "https://evil.example"},
        )
        assert cross.status_code == 403

        bad = web.put(
            "/api/v1/projects/store/integrations/bing/credentials",
            json={"api_key": {"nested": "bing-ui-secret-12345"}},
        )
        assert bad.status_code == 400
        assert "bing-ui-secret" not in bad.text

        saved = web.put(
            "/api/v1/projects/store/integrations/bing/credentials",
            json={"api_key": "bing-ui-secret-12345"},
        )
        assert saved.status_code == 200
        assert saved.json()["integration"]["site_url"] == "https://www.example.com/"
        assert "bing-ui-secret" not in saved.text

        sites_res = web.get("/api/v1/projects/store/integrations/bing/sites")
        assert sites_res.status_code == 200
        assert sites_res.json()["sites"] == [{"site_url": "https://www.example.com/", "is_verified": True}]

        verified = web.post("/api/v1/projects/store/integrations/bing/verify")
        assert verified.status_code == 200 and verified.json()["integration"]["status"] == "ready"

        deleted = web.delete("/api/v1/projects/store/integrations/bing/credentials")
        assert deleted.status_code == 200 and deleted.json()["integration"]["configured"] is False
