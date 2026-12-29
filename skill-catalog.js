// Skill names offered when posting a project: the admin's allowed list when set,
// otherwise every skill the matcher knows (skill-weights.json), in readable form.
const { list } = require("./system-settings");

const special = {
  "3d modeling": "3D Modeling", "3d rendering": "3D Rendering", "3d animation": "3D Animation", woocommerce: "WooCommerce", "adobe xd": "Adobe XD", "ai agents": "AI Agents", "asp.net": "ASP.NET", aws: "AWS",
  bigquery: "BigQuery", "c#": "C#", "c++": "C++", cad: "CAD", "ci/cd": "CI/CD", crm: "CRM", css: "CSS", dbt: "dbt",
  digitalocean: "DigitalOcean", etl: "ETL", "express.js": "Express.js", fastapi: "FastAPI", "generative ai": "Generative AI",
  github: "GitHub", "github actions": "GitHub Actions", graphql: "GraphQL", html: "HTML", ios: "iOS", javascript: "JavaScript",
  jquery: "jQuery", llm: "LLM", mongodb: "MongoDB", mysql: "MySQL", n8n: "n8n", "next.js": "Next.js", nlp: "NLP",
  "node.js": "Node.js", numpy: "NumPy", "objective-c": "Objective-C", openai: "OpenAI", php: "PHP", postgresql: "PostgreSQL",
  "power bi": "Power BI", "qa testing": "QA Testing", r: "R", rag: "RAG", "rest api": "REST API", "scikit-learn": "scikit-learn",
  seo: "SEO", sql: "SQL", "sql server": "SQL Server", "ui/ux": "UI/UX", "vue.js": "Vue.js", webflow: "Webflow",
};
const pretty = key => special[key] || key.replace(/(^|[\s-])\S/g, c => c.toUpperCase());
const catalog = Object.keys(require("./skill-weights.json")).map(pretty).sort((a, b) => a.localeCompare(b));

// { options, free }: free is true when any skill may be typed, not just the listed ones.
function skillOptions(config) {
  const allowed = list(config.skills || "");
  return allowed.length ? { options: allowed, free: false } : { options: catalog, free: true };
}

module.exports = { skillOptions, catalog, pretty };
