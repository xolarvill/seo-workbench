"""Deterministic skill lint checks: CLI invocations, audit paths, and hygiene."""

from __future__ import annotations

import json
from pathlib import Path

from scripts import skill_inventory


ROOT = Path(__file__).resolve().parents[1]


def test_skill_inventory_lint_has_zero_errors() -> None:
    inventory = json.loads(skill_inventory.MANIFEST.read_text(encoding="utf-8"))
    errors, _warnings = skill_inventory.lint(inventory)
    assert errors == []


def test_lint_cli_invocations_catches_broken_flags_and_missing_required_args(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(skill_inventory, "ROOT", tmp_path)
    sample = tmp_path / "sample.md"
    sample.write_text(
        "\n".join(
            [
                "- `./seo --project <id> changes add --url <url> --type cro --hypothesis \"x\" --metric clicks --json`",
                "- `./seo --project <id> clarity recordings --url <url> --rage-click --json`",
                "- `./seo --project <id> changes add --url <url> --type content --hypothesis \"x\" --metric clicks --json`",
                "- `./seo --project <id> clarity recordings --start YYYY-MM-DD --end YYYY-MM-DD --url <url> --json`",
            ]
        ),
        encoding="utf-8",
    )
    errors = skill_inventory.lint_cli_invocations([sample])
    assert len(errors) == 2
    assert any("--type cro" in e for e in errors)
    assert any("clarity recordings --url" in e for e in errors)


def test_lint_audit_paths_catches_unknown_directory(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(skill_inventory, "ROOT", tmp_path)
    sample = tmp_path / "sample.md"
    sample.write_text(
        "Read `audits/technical/latest.json` and `audits/tech-audit/latest.json`.\n",
        encoding="utf-8",
    )
    errors = skill_inventory.lint_audit_paths([sample])
    assert len(errors) == 1
    assert "audits/technical/" in errors[0]
