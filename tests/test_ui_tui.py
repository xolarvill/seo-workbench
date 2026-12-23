from __future__ import annotations

import threading

from rich.console import Console

from seo_workbench import ui_tui
from seo_workbench.ui_tui import TuiState, _handle_key, render_screen, strip_ansi, terminal_size


def test_strip_ansi_and_classification_counters() -> None:
    assert strip_ansi("\x1b[32mINFO:\x1b[0m     Started server\r\n") == "INFO:     Started server"

    state = TuiState(url="http://localhost:8765", port=8765, status="running")
    e_sys = state.append_line("[seo] Building ui/dist...")
    e_ok = state.append_line('INFO:     127.0.0.1:50001 - "GET /api/v1/health HTTP/1.1" 200 OK')
    e_404 = state.append_line('INFO:     127.0.0.1:50002 - "GET /missing HTTP/1.1" 404 Not Found')
    e_500 = state.append_line('INFO:     127.0.0.1:50003 - "POST /api/v1/run HTTP/1.1" 500 Internal Server Error')
    e_warn = state.append_line("WARNING:  Slow query detected")
    e_err = state.append_line("ERROR:    Exception in ASGI application")

    assert e_sys.level == "system"
    assert (e_ok.level, e_ok.status_code) == ("access", 200)
    assert (e_404.level, e_404.status_code) == ("access", 404)
    assert (e_500.level, e_500.status_code) == ("access", 500)
    assert e_warn.level == "warning"
    assert e_err.level == "error"

    assert state.request_count == 3
    assert state.warning_count == 1
    assert state.error_count == 1


def test_scrolling_follow_filter_and_clear() -> None:
    state = TuiState(url="http://localhost:8765", port=8765)
    for i in range(1, 21):
        state.append_line(f"INFO:     line {i}")
    state.page_rows = 5

    # Following bottom shows last 5 lines
    assert [e.text for e in state.visible_slice(5)] == [f"INFO:     line {i}" for i in range(16, 21)]

    # Scroll up pauses follow and moves viewport up
    state.scroll_up(3)
    assert state.follow is False
    assert state.scroll_offset == 3
    assert [e.text for e in state.visible_slice(5)] == [f"INFO:     line {i}" for i in range(13, 18)]

    # Incoming line while paused preserves reading position
    state.append_line("WARNING:  line 21")
    assert state.scroll_offset == 4
    assert [e.text for e in state.visible_slice(5)] == [f"INFO:     line {i}" for i in range(13, 18)]

    # Jump top and bottom
    state.jump_top()
    assert state.follow is False
    assert [e.text for e in state.visible_slice(5)] == [f"INFO:     line {i}" for i in range(1, 6)]

    state.scroll_down(2)
    assert [e.text for e in state.visible_slice(5)] == [f"INFO:     line {i}" for i in range(3, 8)]

    state.jump_bottom()
    assert state.follow is True
    assert state.scroll_offset == 0
    assert state.visible_slice(5)[-1].text == "WARNING:  line 21"

    # Filter cycling
    state.append_line("ERROR:    boom 22")
    assert state.cycle_filter() == "warn"
    assert [e.text for e in state.visible_slice(5)] == ["WARNING:  line 21", "ERROR:    boom 22"]
    assert state.cycle_filter() == "error"
    assert [e.text for e in state.visible_slice(5)] == ["ERROR:    boom 22"]
    assert state.cycle_filter() == "all"

    # Clear
    state.clear()
    assert state.visible_slice(5) == []
    assert state.follow is True


def test_render_screen_standard_and_compact_dimensions() -> None:
    state = TuiState(url="http://localhost:8765/?project=default", port=8765, status="running")
    state.server_pid = 43210
    state.append_line("[seo] Starting SEO Workbench UI at http://localhost:8765/?project=default")
    state.append_line('INFO:     127.0.0.1:50001 - "GET /api/v1/health HTTP/1.1" 200 OK')
    state.append_line("WARNING:  example warning " + ("x" * 90))
    state.set_flash("Follow ON")

    for width, height in ((100, 30), (40, 12)):
        console = Console(width=width, height=height, record=True, color_system=None)
        layout = render_screen(state, width=width, height=height)
        console.print(layout)
        output = console.export_text()
        assert "localhost:8765" in output
        assert "RUNNING" in output
        assert "quit" in output


def test_handle_key_actions() -> None:
    state = TuiState(url="http://localhost:8765", port=8765, status="running")
    for i in range(1, 20):
        state.append_line(f"INFO:     line {i}")
    state.append_line("ERROR:    line 20")
    state.page_rows = 5

    opened: list[str] = []
    stop_event = threading.Event()

    _handle_key("o", state, stop_event, opened.append)
    assert opened == ["http://localhost:8765"]
    assert state.snapshot()["flash_message"] == "Opened in browser"

    _handle_key("f", state, stop_event, opened.append)
    assert state.follow is False
    _handle_key("f", state, stop_event, opened.append)
    assert state.follow is True

    _handle_key("UP", state, stop_event, opened.append)
    assert state.follow is False
    assert state.scroll_offset == 1
    _handle_key("PGUP", state, stop_event, opened.append)
    assert state.scroll_offset == 4
    _handle_key("HOME", state, stop_event, opened.append)
    assert state.scroll_offset == 15
    _handle_key("PGDN", state, stop_event, opened.append)
    assert state.scroll_offset == 12
    _handle_key("DOWN", state, stop_event, opened.append)
    assert state.scroll_offset == 11
    _handle_key("G", state, stop_event, opened.append)
    assert state.follow is True
    assert state.scroll_offset == 0

    _handle_key("l", state, stop_event, opened.append)
    assert state.filter_mode == "warn"
    _handle_key("c", state, stop_event, opened.append)
    assert state.visible_slice(5) == []

    _handle_key("q", state, stop_event, opened.append)
    assert stop_event.is_set()
    assert state.status == "stopping"

    stop_ctrl_c = threading.Event()
    state.status = "running"
    _handle_key("\x03", state, stop_ctrl_c, opened.append)
    assert stop_ctrl_c.is_set()
    assert state.status == "stopping"


def test_terminal_size_prefers_env_and_clamps_giant_scrollback(monkeypatch) -> None:
    monkeypatch.setattr(ui_tui, "_windows_console_window_size", lambda: None)
    monkeypatch.setenv("COLUMNS", "120")
    monkeypatch.setenv("LINES", "40")
    assert terminal_size() == (120, 40)

    monkeypatch.setenv("COLUMNS", "9000")
    monkeypatch.setenv("LINES", "9001")
    assert terminal_size() == (ui_tui.MAX_TERMINAL_WIDTH, ui_tui.MAX_TERMINAL_HEIGHT)

    monkeypatch.delenv("COLUMNS")
    monkeypatch.delenv("LINES")
    monkeypatch.setattr(
        ui_tui.shutil,
        "get_terminal_size",
        lambda fallback=(80, 24): ui_tui.os.terminal_size((90, 25)),
    )
    assert terminal_size() == (90, 25)


def test_render_screen_uses_small_window_height_not_scrollback_rows() -> None:
    state = TuiState(url="http://localhost:8765", port=8765, status="running")
    state.append_line("[seo] Starting SEO Workbench UI at http://localhost:8765")
    console = Console(width=100, height=24, record=True, color_system=None)
    console.print(render_screen(state, width=100, height=24))
    output = console.export_text()
    assert "localhost:8765" in output
    assert "Starting SEO Workbench UI" in output
    assert "quit" in output
