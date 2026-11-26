"""Enforce CLI self-documentation and enum completeness on seo_workbench.cli."""

from __future__ import annotations

import argparse

from seo_workbench.cli import build_parser


def _walk_parsers(parser: argparse.ArgumentParser, path: str = "seo-workbench"):
    yield path, parser
    for action in parser._actions:
        if isinstance(action, argparse._SubParsersAction):
            for name, subparser in action.choices.items():
                yield from _walk_parsers(subparser, f"{path} {name}")


def test_every_parser_subcommand_and_argument_has_help() -> None:
    root = build_parser()
    missing_descriptions = []
    missing_sub_helps = []
    missing_arg_helps = []

    for path, parser in _walk_parsers(root):
        if not (parser.description or "").strip():
            missing_descriptions.append(path)
        for action in parser._actions:
            if isinstance(action, argparse._SubParsersAction):
                for choice_action in action._choices_actions:
                    if not (choice_action.help or "").strip():
                        missing_sub_helps.append(f"{path} {choice_action.dest}")
            elif not isinstance(action, argparse._HelpAction):
                if not (action.help or "").strip():
                    missing_arg_helps.append(f"{path}: {action.option_strings or [action.dest]}")

    assert not missing_descriptions, missing_descriptions
    assert not missing_sub_helps, missing_sub_helps
    assert not missing_arg_helps, missing_arg_helps


def test_project_flag_help_uses_example_store_placeholder() -> None:
    root = build_parser()
    project_action = next(a for a in root._actions if "--project" in a.option_strings)
    assert "example-store" in (project_action.help or "")
    assert "wildone" not in (project_action.help or "").lower()
