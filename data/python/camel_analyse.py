"""Analyse Arabic word forms with CAMeL Tools (calima-msa-r13, MLE disambiguation).

Reads one JSON string (a word form, usually vowelled) per line on stdin and writes one JSON
object per line on stdout, in the same order:

  {"form": ..., "lex": ..., "root": ..., "pos": ..., "pattern": ..., "gloss": ..., "num": ...,
   "gen": ..., "score": ..., "alts": [{"lex", "root", "pos", "gloss", "score"}, ...]}

MLE disambiguation is context-free (it scores a word on its own), so callers send each distinct
form once. Forms with no analysis come back with "lex": null.
"""
import json
import sys

from camel_tools.disambig.mle import MLEDisambiguator


def pick(a):
    return {
        "lex": a.get("lex"),
        "root": a.get("root"),
        "pos": a.get("pos"),
        "pattern": a.get("pattern"),
        "gloss": a.get("stemgloss") or a.get("gloss"),
        "num": a.get("num"),
        "gen": a.get("gen"),
    }


def main():
    mle = MLEDisambiguator.pretrained("calima-msa-r13")
    out = sys.stdout
    batch = []

    def flush():
        if not batch:
            return
        for form, d in zip(batch, mle.disambiguate(batch)):
            row = {"form": form, "lex": None}
            if d.analyses:
                best = d.analyses[0]
                row.update(pick(best.analysis))
                row["score"] = round(float(best.score), 4)
                seen = {(row["lex"], row["pos"])}
                alts = []
                for s in d.analyses[1:]:
                    a = pick(s.analysis)
                    if (a["lex"], a["pos"]) in seen or a["lex"] is None:
                        continue
                    seen.add((a["lex"], a["pos"]))
                    alts.append({**{k: a[k] for k in ("lex", "root", "pos", "gloss")}, "score": round(float(s.score), 4)})
                    if len(alts) == 3:
                        break
                row["alts"] = alts
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
        out.flush()
        batch.clear()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        batch.append(json.loads(line))
        if len(batch) >= 500:
            flush()
    flush()


if __name__ == "__main__":
    main()
