"""One entry point for the toolkit:

    soc logs  auth.log security.evtx     log analyzer
    soc phish suspicious.eml             phishing email analyzer
    soc iocs  report.pdf -f stix         IOC extractor

Everything after the sub-command is passed to that tool unchanged, so `soc logs --help` shows the
log analyzer's own options. Each tool still works on its own as `python -m loganalyzer` and so on.
"""

from __future__ import annotations

import sys

TOOLS = {
    "logs": ("loganalyzer.cli", "Find attacker activity in Linux auth logs and Windows event logs"),
    "phish": ("phishanalyzer.cli", "Triage suspicious emails (.eml): headers, links, attachments"),
    "iocs": ("iocextract.cli", "Extract IOCs from reports, including defanged ones; text/CSV/JSON/STIX"),
}


def usage() -> str:
    lines = ["usage: soc <command> [options]", "", "commands:"]
    lines += [f"  {name:<6} {desc}" for name, (_, desc) in TOOLS.items()]
    lines += ["", "Run 'soc <command> --help' for that command's options."]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0] in ("-h", "--help", "help"):
        print(usage())
        return 0
    if argv[0] in ("-V", "--version"):
        from soccommon import __version__
        print(f"soc-toolkit {__version__}")
        return 0
    name, rest = argv[0], argv[1:]
    if name not in TOOLS:
        print(f"soc: unknown command '{name}'\n\n{usage()}", file=sys.stderr)
        return 2
    import importlib
    module = importlib.import_module(TOOLS[name][0])
    return module.main(rest)


if __name__ == "__main__":
    sys.exit(main())
