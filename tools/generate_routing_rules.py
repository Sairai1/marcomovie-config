#!/usr/bin/env python3
"""Generate exact-host routing rules from trusted local subscription data."""
import argparse
import ipaddress
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
RULES = ROOT / "rules"

def normalize(value):
    if not isinstance(value, str):
        raise ValueError("Expected host or HTTP(S) URL")
    value = value.strip()
    if "://" in value:
        parsed = urlsplit(value)
        if parsed.scheme not in ("http", "https") or parsed.username or parsed.password:
            raise ValueError("Unsupported URL")
        value = parsed.hostname or ""
    host = value.rstrip(".").lower().encode("idna").decode("ascii")
    labels = host.split(".")
    if len(host) > 253 or len(labels) < 2 or not all(
        re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
        for label in labels
    ) or not re.search(r"[a-z]", labels[-1]):
        raise ValueError("Invalid domain")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        raise ValueError("IP addresses are not accepted")
    if host.endswith((".local", ".localhost", ".internal", ".test", ".invalid", ".example")):
        raise ValueError("Non-public suffix")
    return host

def read_hosts(path):
    result = set()
    for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = line.strip()
        if line and not line.startswith("#"):
            # Never accept URLs, tokens or query strings in public manual lists.
            if any(c in line for c in "/:@?#"):
                raise ValueError(f"{path.name}:{i}: enter a hostname only")
            result.add(normalize(line))
    return result

def collect(config, extra, exclude):
    sites = config["sites"]
    if not isinstance(sites, list) or not sites:
        raise ValueError("Missing sites; refusing to overwrite existing rules")
    hosts = set()
    for site in sites:
        api = site.get("api")
        if isinstance(api, str) and api.startswith(("https://", "http://")):
            hosts.add(normalize(api))
    if not hosts:
        raise ValueError("No API hosts; refusing to overwrite existing rules")
    return sorted((hosts | extra) - exclude)

def render(hosts):
    if not hosts:
        raise ValueError("Empty ruleset")
    lines = [f"DOMAIN,{h}" for h in hosts]
    return {
        "MarcoMovie.list": "\n".join(lines) + "\n",
        "MarcoMovie.yaml": "payload:\n" + "".join(f"  - '{line}'\n" for line in lines),
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    hosts = collect(json.loads((ROOT / "all.json").read_text(encoding="utf-8")),
                    read_hosts(RULES / "extra-domains.txt"),
                    read_hosts(RULES / "exclude-domains.txt"))
    for name, content in render(hosts).items():
        path = RULES / name
        if args.check:
            if not path.exists() or path.read_bytes() != content.encode("utf-8"):
                raise SystemExit(f"Outdated: {name}")
        else:
            path.write_bytes(content.encode("utf-8"))
    print(f"{len(hosts)} exact domains")

if __name__ == "__main__":
    main()
