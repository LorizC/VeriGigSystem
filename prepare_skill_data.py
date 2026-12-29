"""TESTING ONLY, NOT FINAL: merges the training datasets for VeriGig's skill models.

Combines two public Kaggle datasets into one pair of CSVs in the format the training scripts
read (jobs: job_id, job_title, job_description; skills: job_id, skill_name):
  1. hammadfarooq-ai/freelance-job-market-dataset (kaggle/ folder, snapshot 2026-09-16)
  2. ahmedmyalo/upwork-freelance-jobs-60k (Final_Upwork_Dataset.csv, Upwork, Feb-Mar 2023, Apache 2.0)

Upwork names skills its own way ("Search Engine Optimization", "HTML5", ...). ALIASES maps those
names onto VeriGig's skill names, and ADDED lists frequent Upwork skills VeriGig gains. Any other
Upwork skill is dropped, so every model learns the same skill list. Upwork rows repeated with the
same title and description are kept once.

The listing text belongs to its original authors and platforms: keep the CSVs (input and output)
outside this repository.
    python prepare_skill_data.py <job-market kaggle folder> <Final_Upwork_Dataset.csv> <output folder>
Then train on <output folder>/jobs.csv and <output folder>/skills.csv:
    python export_skills.py <out>/skills.csv
    python train_skill_tagger.py <out>/jobs.csv <out>/skills.csv
    python train_related_skills.py <out>/jobs.csv <out>/skills.csv
"""
import collections
import csv
import sys
from pathlib import Path

csv.field_size_limit(10**9)

# Upwork skill name (lower case) -> VeriGig skill name.
ALIASES = {
    "search engine optimization": "seo", "seo keyword research": "seo", "on-page seo": "seo",
    "off-page seo": "seo", "seo backlinking": "seo", "seo audit": "seo", "technical seo": "seo",
    "content seo": "seo", "local seo": "seo", "seo strategy": "seo", "seo setup & configuration": "seo",
    "facebook advertising": "facebook ads", "facebook ads manager": "facebook ads",
    "microsoft excel": "excel", "amazon web services": "aws", "microsoft power bi": "power bi",
    "microsoft sql server": "sql server", "natural language processing": "nlp", "expressjs": "express.js",
    "restful api": "rest api", "api development": "rest api",
    "ux & ui": "ui/ux", "user interface design": "ui/ux", "user experience design": "ui/ux",
    "customer relationship management": "crm", "salesforce crm": "crm",
    "html5": "html", "css 3": "css", "ios development": "ios", "android app development": "android",
    "angularjs": "angular", "customer service": "customer support", "virtual assistance": "virtual assistant",
    "data scraping": "web scraping", "scrapy": "web scraping", "3d design": "3d modeling",
    "chatgpt": "openai", "data analytics": "data analysis", "autodesk autocad": "cad",
    "ad copy": "copywriting", "email copywriting": "copywriting",
    "article writing": "content writing", "blog writing": "content writing", "blog content": "content writing",
    "email campaign setup": "email marketing", "email marketing strategy": "email marketing",
    "social media marketing strategy": "social media marketing",
    "internet marketing": "digital marketing", "digital marketing strategy": "digital marketing",
    "smart contract": "solidity", "blockchain development": "blockchain",
}
# Frequent Upwork skills (500+ listings) that VeriGig didn't list yet.
ADDED = {
    "web development", "web design", "mobile app development", "social media management", "marketing strategy",
    "data entry", "3d rendering", "3d animation", "market research", "woocommerce", "landing page",
    "cold calling", "logo design", "interior design", "architectural design", "influencer marketing",
    "google tag manager", "data mining",
}


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


kaggle, upwork_csv, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)

jobs, skills = [], []
base = read(kaggle / "freelance_job_market_2026.csv")
for row in base:
    jobs.append({"job_id": "jm-" + row["job_id"], "job_title": row["job_title"], "job_description": row["job_description"]})
vocabulary = set(ADDED)
for row in read(kaggle / "freelance_job_skills_2026.csv"):
    name = row["skill_name"].strip().lower()
    vocabulary.add(name)
    skills.append({"job_id": "jm-" + row["job_id"], "skill_name": name})

seen, kept, dropped, duplicates = set(), collections.Counter(), collections.Counter(), 0
for n, row in enumerate(read(upwork_csv)):
    title, description = (row.get("Job Title") or "").strip(), (row.get("Description") or "").strip()
    if not title or (title, description) in seen:
        duplicates += bool(title)
        continue
    seen.add((title, description))
    names = set()
    for k in range(1, 10):
        raw = (row.get(f"Category_{k}") or "").strip().lower()
        if not raw:
            continue
        name = ALIASES.get(raw, raw)
        if name in vocabulary:
            names.add(name)
        else:
            dropped[raw] += 1
    if not names:
        continue
    job_id = f"up-{n}"
    jobs.append({"job_id": job_id, "job_title": title, "job_description": description})
    for name in sorted(names):
        skills.append({"job_id": job_id, "skill_name": name})
        kept[name] += 1

for name, rows, fields in (("jobs.csv", jobs, ["job_id", "job_title", "job_description"]),
                           ("skills.csv", skills, ["job_id", "skill_name"])):
    with open(out / name, "w", encoding="utf-8", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)

upwork_jobs = sum(1 for j in jobs if j["job_id"].startswith("up-"))
print(f"{len(base)} job-market listings + {upwork_jobs} Upwork listings ({duplicates} repeats skipped)")
print(f"{len(vocabulary)} VeriGig skills; Upwork tags kept {sum(kept.values())}, dropped {sum(dropped.values())}")
print("VeriGig skills with no Upwork listings:", sorted(s for s in vocabulary if not kept[s]))
