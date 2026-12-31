"""Terminal output helpers used by every tool's report."""

from __future__ import annotations

import os
import sys

RESET, BOLD, DIM = "\033[0m", "\033[1m", "\033[2m"


def setup_output(no_color: bool = False) -> bool:
    """Prepare stdout and decide whether to use colour.

    Odd characters in logs or email subjects must never crash a report, so stdout replaces
    what it can't encode. Colour is used only on a real terminal, never when NO_COLOR is set.
    """
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    color = not no_color and sys.stdout.isatty() and "NO_COLOR" not in os.environ
    if color and os.name == "nt":
        os.system("")  # switches on ANSI colour handling in older Windows consoles
    return color


def painter(color: bool):
    """Returns c(code, text): wraps text in an ANSI code when colour is on."""
    if color:
        return lambda code, s: f"{code}{s}{RESET}"
    return lambda code, s: s
