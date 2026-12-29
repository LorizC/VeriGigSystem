"""TESTING ONLY, NOT FINAL: learns which skills are related, for Find Projects matching.

This is a test version of related-skill matching. It is not a finished, production model.
It is learned from two public Kaggle datasets merged by prepare_skill_data.py (about 55,000
listings, mostly Upwork 2023), and the results have not been checked on VeriGig's own hires. Use it to try the feature out. Don't rely on its accuracy.

What it does: a freelancer with React should partly match a job that asks for JavaScript.
This script learns how related each pair of skills is from real job listings, in two ways:
  - co-occurrence: skills that are asked for together on the same jobs
  - description text: skills whose jobs are described with similar words
It keeps whichever works better on held-out jobs (or a blend), and saves the strongest
neighbours of each skill to skill-related.json. skill-match.js gives a related skill partial
credit, capped at MAX_CREDIT, so an exact skill always counts for more.

Data: the jobs.csv and skills.csv that prepare_skill_data.py writes. The listing text
belongs to its original authors and platforms, so keep the CSVs out of this repository:
    python train_related_skills.py <data>/jobs.csv <data>/skills.csv
"""
import collections
import csv
import json
import re
import sys
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import normalize

NEIGHBOURS = 5      # Related skills kept per skill.
MIN_SIMILARITY = 0.2  # Weaker relations are dropped.
MAX_CREDIT = 0.5    # The most a related skill can count, against 1 for the exact skill.
MIN_LISTINGS = 3    # Skills seen on fewer listings get no relations: too little evidence.
SEED = 0

csv.field_size_limit(10**9)


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def clean(text):
    return re.sub(r"find jobs in .*? on arbeitnow.*", "", text, flags=re.I | re.S)


jobs = {row["job_id"]: row for row in read(sys.argv[1])}
labels = collections.defaultdict(set)
for row in read(sys.argv[2]):
    labels[row["job_id"]].add(row["skill_name"].strip().lower())
ids = sorted(j for j in labels if j in jobs)
train_ids, test_ids = train_test_split(ids, test_size=0.2, random_state=SEED)


def similarity(job_ids, method):
    """A skills x skills similarity matrix learned from these jobs only."""
    counts = collections.Counter(s for j in job_ids for s in labels[j])
    skills = sorted(s for s, n in counts.items() if n >= MIN_LISTINGS)
    index = {s: i for i, s in enumerate(skills)}
    # Each skill as a vector over jobs (co-occurrence) ...
    occurrence = np.zeros((len(skills), len(job_ids)))
    for k, j in enumerate(job_ids):
        for s in labels[j]:
            if s in index:
                occurrence[index[s], k] = 1
    co = normalize(occurrence) @ normalize(occurrence).T
    # ... and as the average description of its jobs (text).
    vectorizer = TfidfVectorizer(min_df=2, sublinear_tf=True, stop_words="english")
    docs = vectorizer.fit_transform([clean(jobs[j]["job_title"] + " " + jobs[j]["job_description"]) for j in job_ids])
    centroids = normalize(normalize(occurrence, norm="l1") @ docs)
    text = (centroids @ centroids.T).toarray() if hasattr(centroids, "toarray") else centroids @ centroids.T
    matrix = {"co-occurrence": co, "text": text, "blend": (co + text) / 2}[method]
    np.fill_diagonal(matrix, 0)
    return skills, matrix


def recall(skills, matrix, job_ids, k=NEIGHBOURS):
    """Hide one skill of each held-out job; is it among the top k related to the others?"""
    index = {s: i for i, s in enumerate(skills)}
    hits = total = 0
    for j in job_ids:
        known = [s for s in labels[j] if s in index]
        for hidden in known:
            rest = [index[s] for s in known if s != hidden]
            if not rest:
                continue
            score = matrix[rest].max(0)
            score[rest] = -1
            hits += index[hidden] in np.argsort(-score)[:k]
            total += 1
    return round(hits / max(total, 1), 3), total


# Baseline: always suggest the most common skills. A method must beat this to be useful.
popular = [s for s, _ in collections.Counter(s for j in train_ids for s in labels[j]).most_common(NEIGHBOURS)]
base_hits = base_total = 0
for j in test_ids:
    for hidden in labels[j]:
        if len(labels[j]) > 1:
            base_total += 1
            base_hits += hidden in [s for s in popular if s not in labels[j] - {hidden}][:NEIGHBOURS]
results = {"popular baseline": round(base_hits / max(base_total, 1), 3)}
for method in ("co-occurrence", "text", "blend"):
    results[method] = recall(*similarity(train_ids, method), test_ids)[0]
best = max(("co-occurrence", "text", "blend"), key=lambda m: results[m])

# Rebuild from every listing with the best method. The held-out scores above are the honest estimate.
skills, matrix = similarity(ids, best)
peak = matrix.max() or 1
related = {}
for i, skill in enumerate(skills):
    order = [k for k in np.argsort(-matrix[i])[:NEIGHBOURS] if matrix[i, k] >= MIN_SIMILARITY]
    if order:
        # Scale to at most MAX_CREDIT, so a related skill never counts as much as the exact one.
        related[skill] = {skills[k]: round(float(matrix[i, k] / peak * MAX_CREDIT), 4) for k in order}

data = {
    "status": "TESTING ONLY, NOT FINAL: experimental related-skill data, do not rely on its accuracy",
    "source": "hammadfarooq-ai/freelance-job-market-dataset (snapshot 2026-09-16) + ahmedmyalo/upwork-freelance-jobs-60k (Upwork, Feb-Mar 2023), merged by prepare_skill_data.py",
    "method": best, "listings": len(ids), "maxCredit": MAX_CREDIT,
    "heldOut": {"metric": f"recall@{NEIGHBOURS} of a hidden skill from the job's other skills", **results},
    "related": related,
}
Path(__file__).with_name("skill-related.json").write_text(
    json.dumps(data, indent=1, ensure_ascii=False, sort_keys=False) + "\n", encoding="utf-8")
print(f"{len(related)} skills with related skills, method {best}")
print("Held-out:", results)
