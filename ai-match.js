// AI Match: one score (0-100) from three parts, used by Find Client Projects, the freelancer and
// client dashboards, Find Verified Talent, Review Proposals and client profiles.
//   • Skill tags (skill-match.js): the project's required skills against the freelancer's offering
//     tags, rarer skills counting more, related skills earning partial credit.
//   • Meaning (semantic-match.js): the project's title and description against the freelancer's
//     offering titles and descriptions, compared by a sentence-embedding model.
//   • Verified credentials: how much of the required skills the freelancer's moderator-verified,
//     unexpired credentials show (the skills saved on each credential when it was verified).
// System settings → Recommendations sets the Meaning and Verified credential shares; skill tags get
// the rest. When the meaning model isn't available, its share goes back to skill tags.
const { skillMatcher, coverage } = require("./skill-match");
const semantic = require("./semantic-match");

const skillKeys = value => [...new Set((Array.isArray(value) ? value : String(value || "").split(","))
  .map(s => String(s).trim().toLowerCase()).filter(Boolean))];

function weights(config = {}) {
  const meaning = Math.max(0, Math.min(100, Number(config.semanticWeight ?? 30) || 0));
  const credential = Math.max(0, Math.min(100, Number(config.credentialWeight ?? 15) || 0));
  return { meaning, credential, skill: Math.max(0, 100 - meaning - credential) };
}

// parts: { skill: 0-1, meaning: 0-1 | null, credential: 0-1 } → 0-1.
function combine(parts, config) {
  const w = weights(config);
  const meaningWeight = parts.meaning == null ? 0 : w.meaning;
  const skillWeight = w.skill + (parts.meaning == null ? w.meaning : 0);
  const total = skillWeight + meaningWeight + w.credential;
  if (!total) return parts.skill || 0;
  return ((parts.skill || 0) * skillWeight + (parts.meaning || 0) * meaningWeight + (parts.credential || 0) * w.credential) / total;
}

// Skill-tag score of one set of skills against one project's skills.
const skillScore = (have, need) => {
  const owned = skillKeys(have), wanted = skillKeys(need);
  if (!owned.length || !wanted.length) return 0;
  return skillMatcher(owned, [wanted], { related: true })(wanted);
};

// Which required skills the verified credentials show exactly, and the weighted coverage.
function credentialPart(credentialSkills, need) {
  const own = skillKeys(credentialSkills), wanted = skillKeys(need);
  if (!own.length || !wanted.length) return { score: 0, shown: [] };
  return { score: coverage(own, wanted), shown: wanted.filter(skill => own.includes(skill)) };
}

// Every part for one project against one freelancer. `meaning` is precomputed (semantic.best) or null.
function parts({ need, have, meaning = null, credentialSkills = [] }) {
  const credential = credentialPart(credentialSkills, need);
  return { skill: skillScore(have, need), meaning, credential: credential.score, shown: credential.shown };
}

// For several projects and one freelancer's offerings: the meaning score of each project against
// the offering that fits it best. Null entries when the model isn't available.
async function meanings(projects, offerings) {
  if (!projects.length || !offerings.length) return projects.map(() => null);
  const result = await semantic.best(projects.map(semantic.jobText), offerings.map(semantic.offeringText));
  return result ? result : projects.map(() => null);
}

// Percent from parts, for the tag.
const percent = (value, config) => Math.round(100 * combine(value, config));

// The popup's breakdown rows (HTML). `esc` escapes text.
function breakdown(value, config, esc) {
  if (!value) return "";
  const w = weights(config);
  const meaningOn = value.meaning != null && w.meaning > 0;
  const skillShare = w.skill + (meaningOn ? 0 : w.meaning);
  const row = (label, score, share, note) => { const value = Math.round(100 * (score || 0));
    return `<li><div class="vg-ai-part-head"><span>${label}</span><small>${share}% share</small><b>${value}%</b></div>
      <div class="vg-ai-part-bar" aria-hidden="true"><span style="width:${value}%"></span></div><small class="vg-ai-part-note">${note}</small></li>`; };
  const pretty = s => s.replace(/\b\w/g, c => c.toUpperCase());
  return `<ul class="vg-ai-parts">
    ${row("Skill tags", value.skill, skillShare, "Required skills against offering tags")}
    ${meaningOn ? row("Meaning", value.meaning, w.meaning, "Project description against offering descriptions") : ""}
    ${w.credential ? row("Verified credentials", value.credential, w.credential,
      value.shown?.length ? "Verified credentials show " + value.shown.map(s => esc(pretty(s))).join(", ") : "No required skill is shown on a verified credential yet") : ""}
  </ul>${value.ranking ? `<p class="vg-ai-part-foot">These make up the skill match, ${Number(config?.skillWeight ?? 70)}% of your ranking; completed projects and client ratings make up the rest.</p>` : ""}`;
}

module.exports = { weights, combine, parts, meanings, percent, breakdown, skillKeys, skillScore, credentialPart };
