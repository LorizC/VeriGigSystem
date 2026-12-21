"""Export aggregate IDF weights from the downloaded job-skill CSV."""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer

jobs = defaultdict(set)
with open(sys.argv[1], encoding="utf-8-sig", newline="") as source:
    for row in csv.DictReader(source):
        jobs[row["job_id"]].add(row["skill_name"].strip().lower())

model = TfidfVectorizer(analyzer=sorted).fit(list(jobs.values()))
weights = dict(zip(model.get_feature_names_out(), model.idf_.tolist()))
Path(__file__).with_name("skill-weights.json").write_text(
    json.dumps(weights, indent=2, sort_keys=True) + "\n", encoding="utf-8"
)
print(f"Exported {len(weights)} skills from {len(jobs)} jobs")
