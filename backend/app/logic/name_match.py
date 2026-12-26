"""Flags possible name differences between documents.

This only points things out for the user to check. It never decides that a
document is wrong. Initials get special care because Tamil Nadu names are
often written as "P Kumar", "Kumar P" or "Palani Kumar".
"""
import re
import unicodedata
from difflib import SequenceMatcher

HONORIFICS = {
    "mr", "mrs", "ms", "miss", "dr", "thiru", "tmt", "thirumathi", "selvi", "selvan", "smt", "shri", "sri",
    "திரு", "திருமதி", "செல்வி", "செல்வன்",
}


def _letters(token: str) -> int:
    """Visible letters: Tamil vowel signs do not count as separate letters."""
    return sum(1 for c in token if not unicodedata.category(c).startswith("M"))


def _split(name: str) -> tuple[list[str], list[str]]:
    words, initials = [], []
    text = unicodedata.normalize("NFKC", name).casefold()
    text = re.sub("[\\u200b-\\u200d\\ufeff]", "", text)  # invisible characters
    for token in re.split(r"[\s.,\-/'’()]+", text):
        if not token or token in HONORIFICS:
            continue
        if _letters(token) == 1:
            initials.append(token)
        elif re.fullmatch(r"[b-df-hj-np-tv-z]{2,3}", token):  # "PL" means P L
            initials.extend(token)
        else:
            words.append(token)
    return words, initials


def _script(words: list[str]) -> str:
    for char in "".join(words):
        if char.isalpha():
            return unicodedata.name(char, "?").split()[0]
    return "?"


def _result(status: str, reason: str) -> dict:
    return {"status": status, "reason": reason}


def compare_names(first: str, second: str) -> dict:
    """status: match, minor_difference, possible_mismatch or cannot_compare."""
    words_a, initials_a = _split(first)
    words_b, initials_b = _split(second)
    if not words_a or not words_b:
        return _result("cannot_compare", "name_unclear")
    if _script(words_a) != _script(words_b):
        return _result("cannot_compare", "different_scripts")

    if sorted(words_a) == sorted(words_b) or "".join(words_a) == "".join(words_b):
        if sorted(initials_a) == sorted(initials_b):
            return _result("match", "same_name")
        if not initials_a or not initials_b:
            return _result("minor_difference", "initial_missing")
        return _result("possible_mismatch", "initials_differ")

    # "P Kumar" and "Palani Kumar": the extra words must explain the initials.
    if set(words_a) & set(words_b):
        extra_a = [w for w in words_a if w not in words_b]
        extra_b = [w for w in words_b if w not in words_a]
        for extra, other_extra, initials in ((extra_a, extra_b, initials_b), (extra_b, extra_a, initials_a)):
            if extra and not other_extra:
                if sorted(w[0] for w in extra) == sorted(i[0] for i in initials):
                    return _result("minor_difference", "initial_expanded")
                return _result("possible_mismatch", "extra_name_part")

    similarity = SequenceMatcher(None, "".join(sorted(words_a)), "".join(sorted(words_b))).ratio()
    return _result("possible_mismatch", "spelling_differs" if similarity >= 0.8 else "names_differ")
