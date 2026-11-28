// One-time setup: installs the language runtimes the platform needs into a Piston instance.
//   node scripts/install-runtimes.js            (run from /backend; reads PISTON_URL from .env)
import { ENV } from "../src/lib/env.js";

const PACKAGES = [
  { language: "node", version: "18.15.0" }, // JavaScript
  { language: "python", version: "3.10.0" },
  { language: "java", version: "15.0.2" },
];

const headers = { "Content-Type": "application/json" };
if (ENV.PISTON_API_KEY) headers.Authorization = ENV.PISTON_API_KEY;

console.log(`Installing runtimes into ${ENV.PISTON_URL}`);

let failed = false;

for (const pkg of PACKAGES) {
  process.stdout.write(`- ${pkg.language} ${pkg.version} ... `);
  try {
    const response = await fetch(`${ENV.PISTON_URL}/packages`, {
      method: "POST",
      headers,
      body: JSON.stringify(pkg),
    });
    const body = await response.json().catch(() => ({}));

    if (response.ok) {
      console.log("installed");
    } else if (/already installed/i.test(body.message || "")) {
      console.log("already installed");
    } else {
      failed = true;
      console.log(`failed (HTTP ${response.status}) ${body.message || ""}`);
    }
  } catch (error) {
    failed = true;
    console.log(`failed (${error.message}) - is Piston running? try: docker compose up -d`);
  }
}

process.exit(failed ? 1 : 0);
