#!/usr/bin/env python3
"""Consent texts copied from AI Qadam ID must match ID byte for byte (ADR-0060 §2).

The bot shows ID's consent texts and sends their version to `consent-set`. A copy that drifts from
ID means a person agrees to one text while ID records another. This check compares the bot's copies
in i18n/{ru,uz,en}.json with ID's i18n/{ru,uz,en}.json.

ID's repository is private, so CI cannot see it: without a checkout the check says so and exits 0.
Locally it looks next to this repo (../aiqadam-id) or at --id-repo.

    tools/check-id-texts.py                 # compare
    tools/check-id-texts.py --sync          # copy ID values into the bot files (then review the diff)
"""
import argparse
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
LANGS = ("ru", "uz", "en")

# bot key -> ID key. Same name unless the bot needs its own namespace.
KEYS = {k: k for k in (
    "age.text", "age.yes", "age.no", "age.no_result",
    "base.text", "base.yes", "base.no", "base.no_result",
    "module.events.text", "module.events.yes", "module.events.no", "module.events.no_result",
    "mailing.events.text", "mailing.events.yes", "mailing.events.no",
    "_v.base.id", "_v.module.events", "_v.mailing.events", "_v.withdraw.mailing",
)}
KEYS.update({
    "id.err.base_required": "err.base_required",
    "id.err.module_required": "err.module_required",
    "id.err.withdraw_pending": "err.withdraw_pending",
    "id.qa_banner": "qa.banner",
})


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--id-repo", default=str(ROOT.parent / "aiqadam-id"))
    ap.add_argument("--sync", action="store_true")
    args = ap.parse_args()
    id_root = pathlib.Path(args.id_repo)
    if not (id_root / "i18n" / "ru.json").is_file():
        print(f"check-id-texts: no ID checkout at {id_root}; skipped (ID repo is private)")
        return 0
    problems = 0
    for lang in LANGS:
        bot_path = ROOT / "i18n" / f"{lang}.json"
        bot, src = load(bot_path), load(id_root / "i18n" / f"{lang}.json")
        for bot_key, id_key in KEYS.items():
            if id_key not in src:
                print(f"{lang}: ID has no key {id_key}")
                problems += 1
                continue
            if bot.get(bot_key) != src[id_key]:
                if args.sync:
                    bot[bot_key] = src[id_key]
                else:
                    print(f"{lang}: {bot_key} differs from ID {id_key}")
                    problems += 1
        if args.sync:
            # Keep the file's own order: existing keys stay where they are, new ones go to the end.
            bot_path.write_text(json.dumps(bot, ensure_ascii=False, indent=2) + "\n",
                                encoding="utf-8")
    if not args.sync:
        print(f"check-id-texts: {problems} differences")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
