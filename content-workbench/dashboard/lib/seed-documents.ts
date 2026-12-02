import { hash } from "./domain";
import type { State } from "./model";
export function documentIdentity(relativePath: string, text: string) {
  const logicalId = relativePath.replaceAll("\\", "/");
  const contentHash = hash(text);
  return { logicalId, contentHash, id: hash(logicalId + ":" + contentHash) };
}
export function mergeDocuments(
  state: State,
  seed: Pick<State, "knowledge" | "prompts">,
) {
  for (const k of seed.knowledge) {
    const existing = state.knowledge.find((x) => x.id === k.id);
    for (const old of state.knowledge.filter(
      (x) =>
        x.kind === "guidance" &&
        (x.logicalId === k.logicalId || (!x.logicalId && x.title === k.title)),
    ))
      old.supersededBy = old.id === k.id ? undefined : k.id;
    if (existing) existing.supersededBy = undefined;
    else state.knowledge.push(k);
  }
  for (const p of seed.prompts) {
    const existing = state.prompts.find((x) => x.id === p.id);
    for (const old of state.prompts.filter(
      (x) =>
        x.logicalId === p.logicalId || (!x.logicalId && x.title === p.title),
    ))
      old.supersededBy = old.id === p.id ? undefined : p.id;
    if (existing) existing.supersededBy = undefined;
    else state.prompts.push(p);
  }
}
