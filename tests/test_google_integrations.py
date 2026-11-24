from __future__ import annotations

import io
import json
import os
from datetime import date
from pathlib import Path
from urllib.error import HTTPError

import pytest

from seo_workbench_tools import crux_probe, ga4_probe, gsc_probe


class Credentials:
    token = "test-token"


def project(tmp_path: Path, url: str = "https://shop.example.com/path/") -> Path:
    (tmp_path / "project.json").write_text(json.dumps({"project": {"url": url}}))
    return tmp_path


def bind(tmp_path: Path, property_url: str = "sc-domain:example.com") -> None:
    path = gsc_probe.binding_path(tmp_path)
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({"profile": "default", "property": property_url}))


def test_property_coverage_supports_domain_and_url_prefix() -> None:
    assert gsc_probe.property_covers_url("sc-domain:example.com", "https://shop.example.com/a")
    assert not gsc_probe.property_covers_url("sc-domain:example.com", "https://notexample.com/a")
    assert gsc_probe.property_covers_url("https://example.com/shop/", "https://example.com/shop/a")
    assert not gsc_probe.property_covers_url("https://example.com/shop/", "http://example.com/shop/a")
    assert not gsc_probe.property_covers_url("https://example.com/shop/", "https://example.com/other")


def test_bind_requires_accessible_covering_property(tmp_path, monkeypatch) -> None:
    project(tmp_path)
    monkeypatch.setattr(gsc_probe, "load_credentials", lambda profile: Credentials())

    def requester(method, url, body, credentials, timeout):
        return {
            "siteEntry": [
                {"siteUrl": "sc-domain:example.com", "permissionLevel": "siteOwner"},
                {"siteUrl": "https://other.example.net/", "permissionLevel": "siteFullUser"},
            ]
        }

    result = gsc_probe.bind_property(tmp_path, "sc-domain:example.com", requester=requester)
    assert result["permission_level"] == "siteOwner"
    assert gsc_probe.binding_path(tmp_path).stat().st_mode & 0o777 == 0o600
    with pytest.raises(ValueError, match="does not cover"):
        gsc_probe.bind_property(tmp_path, "https://other.example.net/", requester=requester)


def test_search_analytics_collects_current_previous_and_paginates(tmp_path, monkeypatch) -> None:
    project(tmp_path)
    bind(tmp_path)
    monkeypatch.setattr(gsc_probe, "load_credentials", lambda profile: Credentials())
    calls = []

    def requester(method, url, body, credentials, timeout):
        calls.append(body)
        if body.get("dimensions") == ["page"] and body["startRow"] == 0:
            return {"rows": [{"keys": [f"https://example.com/{i}"]} for i in range(25000)]}
        return {"rows": [], "metadata": {"first_incomplete_date": "2026-07-10"}}

    report = gsc_probe.collect_performance(
        tmp_path,
        tmp_path / "audits/gsc/search-analytics",
        days=28,
        requester=requester,
        today=date(2026, 7, 17),
    )

    assert report["collection_status"] == "ok"
    assert report["windows"]["current"]["page"]["row_count"] == 25000
    assert any(call["startRow"] == 25000 for call in calls)
    dimensions = {tuple(call.get("dimensions", [])) for call in calls if call["startRow"] == 0}
    assert {("date", "page"), ("date", "page", "device"), ("query", "page"), ("country",)} <= dimensions
    assert report["windows"]["current"]["query_page"]["request"]["dimensions"] == ["query", "page"]
    assert report["windows"]["current"]["date_page_device"]["request"]["dimensions"] == ["date", "page", "device"]
    assert report["windows"]["current"]["date"]["request"]["endDate"] == "2026-07-14"
    assert (tmp_path / "audits/gsc/search-analytics/latest.json").stat().st_mode & 0o777 == 0o600


def test_change_performance_collects_url_scoped_windows_around_change_day(tmp_path, monkeypatch) -> None:
    project(tmp_path)
    bind(tmp_path)
    monkeypatch.setattr(gsc_probe, "load_credentials", lambda profile: Credentials())
    calls = []

    def requester(method, url, body, credentials, timeout):
        calls.append(body)
        return {"rows": []}

    report = gsc_probe.collect_change_performance(
        tmp_path,
        tmp_path / "audits/gsc/change-outcomes/change-1",
        urls=["https://shop.example.com/path/article"],
        changed_at=date(2026, 8, 1),
        review_date=date(2026, 8, 29),
        requester=requester,
        today=date(2026, 9, 5),
    )

    assert report["windows"]["previous"]["page"]["request"]["endDate"] == "2026-07-31"
    assert report["windows"]["current"]["page"]["request"]["startDate"] == "2026-08-02"
    assert {tuple(call["dimensions"]) for call in calls} == {
        ("page",),
        ("date", "page"),
        ("date", "page", "device"),
        ("query", "page"),
    }
    assert all(call["dimensionFilterGroups"][0]["filters"][0]["operator"] == "equals" for call in calls)
    assert (tmp_path / "audits/gsc/change-outcomes/change-1/latest.json").stat().st_mode & 0o777 == 0o600

    with pytest.raises(ValueError, match="newer than finalized GSC data"):
        gsc_probe.collect_change_performance(
            tmp_path,
            tmp_path / "audits/gsc/change-outcomes/future",
            urls=["https://shop.example.com/path/article"],
            changed_at=date(2026, 8, 10),
            review_date=date(2026, 9, 4),
            requester=requester,
            today=date(2026, 9, 5),
        )

    with pytest.raises(ValueError, match="at most 25 URLs"):
        gsc_probe.collect_change_performance(
            tmp_path,
            tmp_path / "audits/gsc/change-outcomes/too-many",
            urls=[f"https://shop.example.com/path/{index}" for index in range(26)],
            changed_at=date(2026, 8, 1),
            review_date=date(2026, 8, 29),
            requester=requester,
            today=date(2026, 9, 5),
        )


def test_inspection_stops_after_quota_error_and_marks_indexed_only(tmp_path, monkeypatch) -> None:
    project(tmp_path)
    bind(tmp_path)
    monkeypatch.setattr(gsc_probe, "load_credentials", lambda profile: Credentials())
    calls = 0

    def requester(method, url, body, credentials, timeout):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise gsc_probe.GscQuotaExceeded("quota")
        return {"inspectionResult": {"indexStatusResult": {"verdict": "PASS"}}}

    report = gsc_probe.collect_inspection(
        tmp_path,
        tmp_path / "audits/gsc/inspection",
        urls=["https://shop.example.com/path/", "https://shop.example.com/path/two", "https://shop.example.com/path/three"],
        requester=requester,
    )
    assert calls == 2
    assert report["collection_status"] == "partial"
    assert report["quota_exhausted"] is True
    assert report["indexed_version_only"] is True


def test_sitemaps_omit_deprecated_indexed_field(tmp_path, monkeypatch) -> None:
    project(tmp_path)
    bind(tmp_path)
    monkeypatch.setattr(gsc_probe, "load_credentials", lambda profile: Credentials())

    def requester(method, url, body, credentials, timeout):
        return {
            "sitemap": [
                {
                    "path": "https://shop.example.com/sitemap.xml",
                    "errors": "2",
                    "warnings": "1",
                    "contents": [{"type": "web", "submitted": "100", "indexed": "80"}],
                }
            ]
        }

    report = gsc_probe.collect_sitemaps(tmp_path, tmp_path / "audits/gsc/sitemaps", requester=requester)
    assert report["sitemaps"][0]["contents"] == [{"type": "web", "submitted": 100}]


def test_representative_urls_prioritize_failed_and_canonical_pages(tmp_path) -> None:
    project(tmp_path, "https://example.com/")
    raw = tmp_path / "audits/raw"
    raw.mkdir(parents=True)
    (raw / "latest.json").write_text(
        json.dumps(
            {
                "pages": [
                    {"url": "https://example.com/ok"},
                    {"url": "https://example.com/canonical", "canonical_audit": {"issues": ["mismatch"]}},
                    {"url": "https://example.com/failed", "error": "timeout"},
                ]
            }
        )
    )
    assert gsc_probe.representative_urls(tmp_path, 3) == [
        "https://example.com/",
        "https://example.com/failed",
        "https://example.com/canonical",
    ]


def test_binding_rejects_symlinked_runtime_directory(tmp_path) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (tmp_path / "project").mkdir()
    (tmp_path / "project/.runtime").symlink_to(outside, target_is_directory=True)
    with pytest.raises(ValueError, match="symlink"):
        gsc_probe.binding_path(tmp_path / "project")


def test_ga4_import_service_account_replaces_oauth_token(tmp_path, monkeypatch) -> None:
    seen: dict[str, object] = {}

    class FakeServiceAccountCredentials:
        @staticmethod
        def from_service_account_info(payload, scopes=None):
            seen["payload"] = payload
            seen["scopes"] = scopes
            return object()

    class FakeServiceAccount:
        pass

    FakeServiceAccount.Credentials = FakeServiceAccountCredentials
    monkeypatch.setattr(ga4_probe, "_load_google_auth", lambda: (None, None, FakeServiceAccount, ValueError))
    directory = tmp_path / "profiles/ga4"
    directory.mkdir(parents=True)
    (directory / "ga4-token.json").write_text("{}")
    payload = {
        "type": "service_account",
        "client_email": "seo@example.iam.gserviceaccount.com",
        "private_key": "-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----\n",
    }

    result = ga4_probe.import_credentials("ga4", payload, runtime_root=tmp_path)

    assert result["credential_type"] == "service_account"
    assert seen["payload"] == payload
    assert seen["scopes"] == ga4_probe.SCOPES
    stored = directory / "ga4-service-account.json"
    assert json.loads(stored.read_text(encoding="utf-8"))["client_email"] == payload["client_email"]
    assert not (directory / "ga4-token.json").exists()
    if os.name != "nt":
        assert stored.stat().st_mode & 0o777 == 0o600


def test_ga4_import_oauth_removes_service_account(tmp_path) -> None:
    directory = tmp_path / "profiles/ga4"
    directory.mkdir(parents=True)
    (directory / "ga4-service-account.json").write_text("{}")
    (directory / "service-account.json").write_text("{}")

    result = ga4_probe.import_credentials(
        "ga4",
        {
            "access_token": "access",
            "refresh_token": "refresh",
            "client_id": "client",
            "client_secret": "secret",
        },
        runtime_root=tmp_path,
    )

    assert result["credential_type"] == "oauth"
    assert not (directory / "ga4-service-account.json").exists()
    assert (directory / "ga4-token.json").is_file()
    assert (directory / "service-account.json").exists()


def test_ga4_import_rejects_invalid_service_account(tmp_path, monkeypatch) -> None:
    class FakeServiceAccountCredentials:
        @staticmethod
        def from_service_account_info(payload, scopes=None):
            raise ValueError("bad key")

    class FakeServiceAccount:
        pass

    FakeServiceAccount.Credentials = FakeServiceAccountCredentials
    monkeypatch.setattr(ga4_probe, "_load_google_auth", lambda: (None, None, FakeServiceAccount, ValueError))
    with pytest.raises(ValueError, match="invalid Google service account key"):
        ga4_probe.import_credentials(
            "ga4",
            {"type": "service_account", "client_email": "seo@example.com", "private_key": "broken"},
            runtime_root=tmp_path,
        )


def test_ga4_load_credentials_refreshes_service_account(tmp_path, monkeypatch) -> None:
    refreshes: list[object] = []

    class FakeServiceAccountCredentials:
        valid = False
        token = None
        service_account_email = "seo@example.iam.gserviceaccount.com"

        def refresh(self, request):
            refreshes.append(request)
            self.valid = True
            self.token = "service-account-token"

    class FakeCredentialsFactory:
        @staticmethod
        def from_service_account_file(path, scopes=None):
            assert Path(path).name == "ga4-service-account.json"
            assert scopes == ga4_probe.SCOPES
            return FakeServiceAccountCredentials()

    class FakeServiceAccount:
        pass

    FakeServiceAccount.Credentials = FakeCredentialsFactory

    def request_factory():
        return "auth-request"

    monkeypatch.setattr(
        ga4_probe, "_load_google_auth", lambda: (request_factory, None, FakeServiceAccount, ValueError)
    )
    directory = tmp_path / "profiles/ga4"
    directory.mkdir(parents=True)
    (directory / "ga4-service-account.json").write_text(
        json.dumps({"type": "service_account", "client_email": "seo@example.iam.gserviceaccount.com"})
    )

    credentials = ga4_probe.load_credentials("ga4", runtime_root=tmp_path)

    assert credentials.token == "service-account-token"
    assert refreshes == ["auth-request"]


def test_ga4_authenticate_desktop_oauth_and_service_account(tmp_path, monkeypatch) -> None:
    from google_auth_oauthlib.flow import InstalledAppFlow

    seen: dict[str, object] = {}

    class FakeCredentials:
        def to_json(self) -> str:
            return json.dumps({"token": "tok", "refresh_token": "ref", "client_id": "cid", "client_secret": "csec"})

    class FakeFlow:
        def run_local_server(self, port=0, open_browser=True):
            seen["port"] = port
            seen["open_browser"] = open_browser
            return FakeCredentials()

    def fake_from_file(path, scopes):
        seen["client_secret_path"] = path
        seen["scopes"] = scopes
        return FakeFlow()

    monkeypatch.setattr(InstalledAppFlow, "from_client_secrets_file", staticmethod(fake_from_file))
    secret_src = tmp_path / "desktop.json"
    secret_src.write_text(json.dumps({"installed": {"client_id": "cid", "client_secret": "csec"}}), encoding="utf-8")
    profile_dir = tmp_path / "profiles/ga4"
    profile_dir.mkdir(parents=True)
    (profile_dir / "ga4-service-account.json").write_text("{}", encoding="utf-8")

    result = ga4_probe.authenticate("ga4", client_secret=secret_src, open_browser=False, runtime_root=tmp_path)

    assert result["credential_type"] == "oauth"
    assert seen["scopes"] == ga4_probe.SCOPES
    assert seen["open_browser"] is False
    assert (profile_dir / "ga4-client-secret.json").is_file()
    assert (profile_dir / "ga4-token.json").is_file()
    assert not (profile_dir / "ga4-service-account.json").exists()
    if os.name != "nt":
        assert (profile_dir / "ga4-token.json").stat().st_mode & 0o777 == 0o600

    class FakeServiceAccountCredentials:
        @staticmethod
        def from_service_account_info(payload, scopes=None):
            return object()

    class FakeServiceAccount:
        Credentials = FakeServiceAccountCredentials

    monkeypatch.setattr(ga4_probe, "_load_google_auth", lambda: (None, None, FakeServiceAccount, ValueError))
    sa_src = tmp_path / "sa.json"
    sa_src.write_text(json.dumps({"type": "service_account", "client_email": "ga4@example.iam.gserviceaccount.com"}), encoding="utf-8")
    sa_result = ga4_probe.authenticate("ga4", service_account_path=sa_src, runtime_root=tmp_path)

    assert sa_result["credential_type"] == "service_account"
    assert (profile_dir / "ga4-service-account.json").is_file()
    assert not (profile_dir / "ga4-token.json").exists()
    assert not (profile_dir / "ga4-client-secret.json").exists()


def test_ga4_authenticate_rejects_web_oauth_and_preserves_gsc_on_failure(tmp_path, monkeypatch) -> None:
    from google_auth_oauthlib.flow import InstalledAppFlow

    web_src = tmp_path / "web.json"
    web_src.write_text(json.dumps({"web": {"client_id": "cid", "client_secret": "csec"}}), encoding="utf-8")
    with pytest.raises(ValueError, match="Web application OAuth"):
        ga4_probe.authenticate("ga4", client_secret=web_src, runtime_root=tmp_path)

    profile_dir = tmp_path / "profiles/shared"
    profile_dir.mkdir(parents=True)
    (profile_dir / "client-secret.json").write_text('{"installed":{}}', encoding="utf-8")
    (profile_dir / "token.json").write_text('{"refresh_token":"r"}', encoding="utf-8")

    class FailingFlow:
        def run_local_server(self, port=0, open_browser=True):
            raise RuntimeError("cancelled")

    monkeypatch.setattr(InstalledAppFlow, "from_client_secrets_file", staticmethod(lambda p, s: FailingFlow()))
    desktop_src = tmp_path / "desktop.json"
    desktop_src.write_text(json.dumps({"installed": {"client_id": "cid", "client_secret": "csec"}}), encoding="utf-8")
    with pytest.raises(RuntimeError, match="cancelled"):
        ga4_probe.authenticate("shared", client_secret=desktop_src, runtime_root=tmp_path)

    assert not (profile_dir / "ga4-client-secret.json").exists()
    assert (profile_dir / "client-secret.json").is_file()
    assert (profile_dir / "token.json").is_file()


def test_crux_verify_api_key_handles_success_no_data_and_scrubs_errors(monkeypatch) -> None:
    class FakeResponse:
        def __init__(self, body: dict) -> None:
            self._body = body

        def __enter__(self):
            return io.BytesIO(json.dumps(self._body).encode("utf-8"))

        def __exit__(self, *args):
            return False

    monkeypatch.setattr(crux_probe, "urlopen", lambda req, timeout=10: FakeResponse({"record": {"key": {"origin": "https://example.com"}}}))
    ok = crux_probe.verify_api_key("AIzaTestSecretKey", target_url="https://example.com/blog")
    assert ok["verified"] is True
    assert ok["has_data"] is True
    assert ok["origin"] == "https://example.com"

    def raise_404(req, timeout=10):
        raise HTTPError(req.full_url, 404, "Not Found", {}, io.BytesIO(b"{}"))

    monkeypatch.setattr(crux_probe, "urlopen", raise_404)
    no_data = crux_probe.verify_api_key("AIzaTestSecretKey", target_url="https://example.com/")
    assert no_data["verified"] is True
    assert no_data["has_data"] is False

    def raise_400(req, timeout=10):
        payload = json.dumps({"error": {"message": "API key AIzaTestSecretKey is invalid for CrUX"}}).encode("utf-8")
        raise HTTPError(req.full_url, 400, "Bad Request", {}, io.BytesIO(payload))

    monkeypatch.setattr(crux_probe, "urlopen", raise_400)
    with pytest.raises(ValueError, match="\\[redacted\\]") as exc_info:
        crux_probe.verify_api_key("AIzaTestSecretKey")
    assert "AIzaTestSecretKey" not in str(exc_info.value)

    def raise_429(req, timeout=10):
        raise HTTPError(req.full_url, 429, "Too Many Requests", {}, io.BytesIO(b"{}"))

    monkeypatch.setattr(crux_probe, "urlopen", raise_429)
    with pytest.raises(ValueError, match="rate limit"):
        crux_probe.verify_api_key("AIzaTestSecretKey")


def test_load_credentials_wraps_transport_errors_as_runtime_error(tmp_path, monkeypatch) -> None:
    from google.auth.exceptions import TransportError

    class BrokenCredentials:
        valid = False
        refresh_token = "ref"

        def refresh(self, request):
            raise TransportError("offline")

    class FakeUserCreds:
        @staticmethod
        def from_authorized_user_file(path, scopes):
            return BrokenCredentials()

    class FakeUserCredsModule:
        Credentials = FakeUserCreds

    monkeypatch.setattr(gsc_probe, "_load_google_auth", lambda: (lambda: None, FakeUserCredsModule, None))
    gsc_dir = tmp_path / "profiles/default"
    gsc_dir.mkdir(parents=True)
    (gsc_dir / "client-secret.json").write_text('{"installed":{}}', encoding="utf-8")
    (gsc_dir / "token.json").write_text('{"refresh_token":"ref"}', encoding="utf-8")

    with pytest.raises(RuntimeError, match="token refresh failed"):
        gsc_probe.load_credentials("default", runtime_root=tmp_path)

    class FakeGa4UserCreds:
        def __init__(self, **kwargs):
            pass

        valid = False
        refresh_token = "ref"

        def refresh(self, request):
            raise TransportError("offline")

    class FakeGa4CredsModule:
        Credentials = FakeGa4UserCreds

    monkeypatch.setattr(ga4_probe, "_load_google_auth", lambda: (lambda: None, FakeGa4CredsModule, None, ValueError))
    (gsc_dir / "ga4-token.json").write_text('{"token":"tok","refresh_token":"ref"}', encoding="utf-8")

    with pytest.raises(RuntimeError, match="token refresh failed"):
        ga4_probe.load_credentials("default", runtime_root=tmp_path)
