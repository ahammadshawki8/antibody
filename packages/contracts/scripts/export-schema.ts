/** Writes JSON Schema files for the backend (Phase 4) to validate against. Run: npm run contracts:schema */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import * as C from "../src/index";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "schema");
mkdirSync(out, { recursive: true });

const schemas: Record<string, z.ZodType> = {
  event: C.AntibodyEvent,
  story: C.StoryResponse,
  trace: C.TraceResponse,
  immunity: C.ImmunityResponse,
  "arms-race": C.ArmsRaceResponse,
  lab: C.LabResponse,
  metrics: C.MetricsResponse,
  "sandbox-request": C.SandboxRequest,
  "sandbox-response": C.SandboxResponse,
  "operation-attempt-request": C.AttemptRequest,
  "operation-attempt-response": C.AttemptResponse,
  "operation-mutate-request": C.MutateRequest,
  "operation-mutate-response": C.MutateResponse,
};

for (const [name, schema] of Object.entries(schemas)) {
  writeFileSync(join(out, `${name}.schema.json`), JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n");
  console.log(`wrote schema/${name}.schema.json`);
}
