"""Find attacker activity in Linux auth logs and Windows event logs."""

__version__ = "0.1.0"

# Shared helpers live in <repo>/shared/soccommon. Installed with `pip install -e .` they are importable already;
# when a tool runs straight from its folder, add that directory to the path.
try:
    import soccommon  # noqa: F401
except ImportError:
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[2] / "shared"))
