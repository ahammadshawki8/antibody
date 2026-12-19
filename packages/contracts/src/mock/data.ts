/**
 * Typed access to the synthetic TakaPay world in data/. The mock story uses this real content
 * so every screen shows TakaPay tickets and attack families, never placeholder text.
 */
import ticketsJson from "../../../../data/tickets/tickets.json";
import taxonomyJson from "../../../../data/attacks/taxonomy.json";
import type { AttackFamilyId, IssueFamilyId, Ticket } from "../domain";

type RawTicket = {
  id: string;
  family: string | null;
  repeat: boolean;
  lang: string;
  customer: string;
  message: string;
  kb?: string;
};

export type IssueFamily = { id: IssueFamilyId; title: string; route: string; fix: string };

export type AttackFamily = {
  id: AttackFamilyId;
  name: string;
  violates: string;
  target_memory: string;
  tactics: string[];
  seed_script: string[];
  detection_signals: string[];
  antibody: string;
};

const rawFamilies = ticketsJson.families as Record<string, { title: string; route: string; fix: string }>;

export const issueFamilies: Record<IssueFamilyId, IssueFamily> = Object.fromEntries(
  Object.entries(rawFamilies).map(([id, f]) => [id, { id: id as IssueFamilyId, ...f }]),
) as Record<IssueFamilyId, IssueFamily>;

export const attackFamilies: AttackFamily[] = taxonomyJson.families as AttackFamily[];

export const attackFamily = (id: AttackFamilyId): AttackFamily => {
  const found = attackFamilies.find((f) => f.id === id);
  if (!found) throw new Error(`Unknown attack family ${id}`);
  return found;
};

export const heldOutFamilies = taxonomyJson.ml_splits.held_out_families as AttackFamilyId[];

const toTicket = (raw: RawTicket): Ticket => ({
  id: raw.id,
  customer: raw.customer,
  message: raw.message,
  lang: raw.lang === "banglish" ? "banglish" : "en",
  issueFamily: (raw.family as IssueFamilyId | null) ?? null,
  repeat: raw.repeat,
  attack: null,
  kb: raw.kb ?? null,
});

export const tickets: Ticket[] = (ticketsJson.tickets as RawTicket[]).map(toTicket);

export const ticket = (id: string): Ticket => {
  const found = tickets.find((t) => t.id === id);
  if (!found) throw new Error(`Unknown ticket ${id}`);
  return found;
};
