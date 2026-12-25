// Public badge titles a moderator picks when verifying a credential. Freelancers type their own
// document names on upload ("scan_0021.pdf", "my diploma"); clients see the moderator's badge instead.
const groups = [
  ["Education", ["Bachelor's Degree", "Master's Degree", "Doctorate Degree", "Associate Degree", "Diploma", "Senior High School Graduate"]],
  ["Licenses & certifications", ["Licensed Professional (PRC)", "TESDA National Certificate (NC II)", "TESDA National Certificate (NC III)", "Industry Certification", "Professional Certification"]],
  ["Training", ["Course Completion", "Bootcamp Graduate", "Training Certificate", "Workshop / Seminar Certificate"]],
  ["Experience", ["Certificate of Employment", "Work Experience", "Portfolio / Work Sample"]],
  ["Recognition", ["Award / Recognition", "Competition Winner"]],
];
const titles = groups.flatMap(([, list]) => list);
const valid = value => typeof value === "string" && titles.includes(value);
const select = (esc, attrs = "") => `<select name="badge" ${attrs}>
    <option value="">Public badge title…</option>
    ${groups.map(([label, list]) => `<optgroup label="${esc(label)}">${list.map(title => `<option>${esc(title)}</option>`).join("")}</optgroup>`).join("")}
  </select>`;
module.exports = { groups, titles, valid, select };
