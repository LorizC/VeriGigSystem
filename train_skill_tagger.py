"""TESTING ONLY, NOT FINAL: trains the experimental skill tagger.

This is a test version of the ML skill tagger. It is not a finished, production model.
It is trained on two public Kaggle datasets merged by prepare_skill_data.py (about 55,000
listings, mostly Upwork 2023), and the results have not been checked on VeriGig's own data.
Use it to try the feature out. Don't rely on its accuracy.

What it does: it learns to suggest skill tags from a job title and description. It only
suggests tags. The person posting always picks the tags, and nothing is applied automatically.

Data: the jobs.csv and skills.csv that prepare_skill_data.py writes. The listing text
belongs to its original authors and platforms, so keep the CSVs out of this repository:
    python train_skill_tagger.py <data>/jobs.csv <data>/skills.csv

It writes skill-tagger.json next to this script. skill-tagger.js reads that file in Node.
"""
import collections
import csv
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.multiclass import OneVsRestClassifier
from sklearn.preprocessing import MultiLabelBinarizer

MIN_LISTINGS = 10   # Skills with fewer labelled listings are left out: too few to learn from.
KEEP_WEIGHTS = 300  # Strongest word weights kept per skill, to keep the JSON small.
TOP_K = 5           # The most suggestions shown at once.
MAX_TERMS = 40000   # Vocabulary cap (most frequent words and word pairs), to keep the JSON small.
SEED = 0

csv.field_size_limit(10**9)


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def clean(text):
    # Arbeitnow appends a job-board footer to every description; it says nothing about skills.
    return re.sub(r"find jobs in .*? on arbeitnow.*", "", text, flags=re.I | re.S)


jobs = {row["job_id"]: row for row in read(sys.argv[1])}
labels = collections.defaultdict(set)
for row in read(sys.argv[2]):
    labels[row["job_id"]].add(row["skill_name"].strip().lower())
counts = collections.Counter(skill for skills in labels.values() for skill in skills)
kept = {skill for skill, n in counts.items() if n >= MIN_LISTINGS}

texts, targets = [], []
for job_id, skills in sorted(labels.items()):
    skills &= kept
    if skills and job_id in jobs:
        texts.append(clean(jobs[job_id]["job_title"] + " " + jobs[job_id]["job_description"]))
        targets.append(sorted(skills))

binarizer = MultiLabelBinarizer()
y = binarizer.fit_transform(targets)
train_x, test_x, train_y, test_y = train_test_split(texts, y, test_size=0.2, random_state=SEED)


def fit(x, y):
    # skill-tagger.js reproduces this exact text pipeline. Change both files together.
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=MAX_TERMS, sublinear_tf=True, stop_words="english")
    model = OneVsRestClassifier(LogisticRegression(alpha=0.1, max_iter=2000, class_weight="balanced"), n_jobs=-1)
    model.fit(vectorizer.fit_transform(x), y)
    return vectorizer, model


def export(vectorizer, model):
    vocabulary = vectorizer.get_feature_names_out().tolist()
    skills = []
    for name, estimator in zip(binarizer.classes_.tolist(), model.estimators_):
        coef = estimator.coef_[0]
        top = np.argsort(-np.abs(coef))[:KEEP_WEIGHTS]
        skills.append({"skill": name, "bias": float(estimator.intercept_[0]),
                       "weights": {vocabulary[i]: round(float(coef[i]), 6) for i in sorted(top)}})
    return {"idf": {term: round(float(v), 6) for term, v in zip(vocabulary, vectorizer.idf_)},
            "skills": skills}


# The same steps skill-tagger.js takes, used here to score the exported (pruned) model.
TOKEN = re.compile(r"(?u)\b\w\w+\b")


def predict(data, text):
    tokens = [t for t in TOKEN.findall(text.lower()) if t not in ENGLISH_STOP_WORDS]
    terms = collections.Counter(tokens + [a + " " + b for a, b in zip(tokens, tokens[1:])])
    vector = {t: (1 + math.log(n)) * data["idf"][t] for t, n in terms.items() if t in data["idf"]}
    norm = math.sqrt(sum(v * v for v in vector.values())) or 1
    out = []
    for skill in data["skills"]:
        z = skill["bias"] + sum(v / norm * skill["weights"].get(t, 0) for t, v in vector.items())
        out.append(1 / (1 + math.exp(-z)))
    return out


def predict_all(data, texts):
    """predict() for many texts at once: the same arithmetic, as sparse matrix products."""
    terms = {t: i for i, t in enumerate(data["idf"])}
    rows, cols, vals = [], [], []
    for r, text in enumerate(texts):
        tokens = [t for t in TOKEN.findall(text.lower()) if t not in ENGLISH_STOP_WORDS]
        counts = collections.Counter(tokens + [a + " " + b for a, b in zip(tokens, tokens[1:])])
        vector = {t: (1 + math.log(n)) * data["idf"][t] for t, n in counts.items() if t in terms}
        norm = math.sqrt(sum(v * v for v in vector.values())) or 1
        for t, v in vector.items():
            rows.append(r); cols.append(terms[t]); vals.append(v / norm)
    x = csr_matrix((vals, (rows, cols)), shape=(len(texts), len(terms)))
    w = np.zeros((len(terms), len(data["skills"])))
    for k, skill in enumerate(data["skills"]):
        for t, v in skill["weights"].items():
            w[terms[t], k] = v
    z = x @ w + np.array([skill["bias"] for skill in data["skills"]])
    return 1 / (1 + np.exp(-z))


def evaluate(data, x, y):
    scores = predict_all(data, x)
    report = {}
    for k in (1, 3, TOP_K):
        top = np.argsort(-scores, 1)[:, :k]
        hits = np.array([y[i, top[i]].sum() for i in range(len(y))])
        report[f"precision@{k}"] = round(float(np.mean(hits / k)), 3)
        report[f"recall@{k}"] = round(float(np.mean(hits / y.sum(1))), 3)
    # Lowest probability still shown: the one that gives the best F1 across top-5 suggestions.
    best = (0, 0.5)
    for threshold in np.arange(0.05, 0.96, 0.05):
        top = np.argsort(-scores, 1)[:, :TOP_K]
        shown = scores[np.arange(len(y))[:, None], top] >= threshold
        hit = (y[np.arange(len(y))[:, None], top] == 1) & shown
        p = hit.sum() / max(shown.sum(), 1)
        r = hit.sum() / y.sum()
        f1 = 2 * p * r / (p + r) if p + r else 0
        if f1 > best[0]:
            best = (round(f1, 3), round(float(threshold), 2))
    report["f1@threshold"], report["threshold"] = best
    return report


# 1. Score on held-out listings the model never saw.
held_out = evaluate(export(*fit(train_x, train_y)), test_x, test_y)
# 2. Retrain on every listing for the shipped file. The held-out score above is the honest estimate.
vectorizer, model = fit(texts, y)
data = export(vectorizer, model)
samples = ["Build a responsive WordPress website with PHP and HTML",
           "Edit a YouTube video and add motion graphics",
           "Write SEO blog articles for our marketing site"]
data = {
    "status": "TESTING ONLY, NOT FINAL: experimental model, do not rely on its accuracy",
    "source": "hammadfarooq-ai/freelance-job-market-dataset (snapshot 2026-09-16) + ahmedmyalo/upwork-freelance-jobs-60k (Upwork, Feb-Mar 2023), merged by prepare_skill_data.py",
    "listings": len(texts), "minListings": MIN_LISTINGS, "topK": TOP_K,
    "threshold": held_out["threshold"], "heldOut": held_out,
    "stopWords": sorted(ENGLISH_STOP_WORDS),
    # Lets skill-tagger.test.js check that JavaScript scores match Python's.
    "fixtures": [{"text": t, "scores": [round(s, 6) for s in predict(data, t)]} for t in samples],
    **data,
}
Path(__file__).with_name("skill-tagger.json").write_text(
    json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
print(f"Trained on {len(texts)} listings, {len(binarizer.classes_)} skills, {len(data['idf'])} terms")
print("Held-out:", held_out)
