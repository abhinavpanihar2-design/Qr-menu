// Shared logic: which ingredient layers are visible for a given customisation state.
export type FoodIng = { id: string; ingredientId: string; name: string; imageUrl?: string | null; kind: 'base' | 'extra'; extraPrice: number; sortOrder: number; enabled: boolean; removable: boolean; meshes: string[]; ingredientAvailable?: boolean };
export type ModelCfg = { type: 'none' | 'procedural' | 'glb'; proceduralKind?: string | null; glbUrl?: string | null; config?: any };
export type Selection = { removed: Set<string>; extras: Set<string>; hidden?: Set<string> };

export const PROCEDURAL_KEYS: { key: string; label: string; color: string }[] = [
  { key: 'top_bun', label: 'Top bun', color: '#d9902f' }, { key: 'bottom_bun', label: 'Bottom bun', color: '#cf8624' },
  { key: 'lettuce', label: 'Lettuce', color: '#58b83b' }, { key: 'tomato', label: 'Tomato', color: '#d8321f' },
  { key: 'onion', label: 'Onion', color: '#b04fa0' }, { key: 'cheese', label: 'Cheese', color: '#f7b708' },
  { key: 'patty', label: 'Patty', color: '#5a3520' }, { key: 'sauce', label: 'Sauce', color: '#efe0c0' },
  { key: 'pickle', label: 'Pickle', color: '#7a9a2e' }, { key: 'jalapeno', label: 'Jalapeño', color: '#3c8a2a' },
];
export const keyColor = (k?: string) => PROCEDURAL_KEYS.find((p) => p.key === k)?.color || '#999';

const GUESS: [RegExp, string][] = [[/top.*bun|crown/i, 'top_bun'], [/bottom.*bun|base.*bun|heel/i, 'bottom_bun'], [/bun/i, 'top_bun'], [/lettuce|salad|greens|cabbage/i, 'lettuce'], [/tomato/i, 'tomato'], [/onion/i, 'onion'],
  [/cheese|cheddar|mozz/i, 'cheese'], [/patty|paneer|tikki|chicken|meat|beef|egg/i, 'patty'], [/sauce|mayo|ketchup|dressing|mustard/i, 'sauce'], [/pickle|gherkin/i, 'pickle'], [/jalape/i, 'jalapeno']];
export const guessKey = (name: string) => GUESS.find(([r]) => r.test(name))?.[1] || '';

// Which food-ingredient ids are "on the plate" right now.
export function activeIds(ings: FoodIng[], sel: Selection) {
  const on = new Set<string>();
  for (const f of ings) {
    if (!f.enabled) continue;
    if (sel.hidden?.has(f.id)) continue;
    if (f.kind === 'base' && !sel.removed.has(f.id)) on.add(f.id);
    if (f.kind === 'extra' && sel.extras.has(f.id)) on.add(f.id);
  }
  return on;
}

// Procedural stack, top → bottom. An extra layer is inserted right after the base layer with the same key.
export function buildStack(ings: FoodIng[], sel: Selection): { id: string; key: string }[] {
  const on = activeIds(ings, sel);
  const base = ings.filter((f) => f.kind === 'base').sort((a, b) => a.sortOrder - b.sortOrder);
  const out: { id: string; key: string }[] = [];
  for (const f of base) {
    const key = f.meshes[0];
    if (!key) continue;
    if (on.has(f.id)) out.push({ id: f.id, key });
    // extras sharing this key sit directly beneath
    for (const x of ings) if (x.kind === 'extra' && on.has(x.id) && x.meshes[0] === key && !out.some((o) => o.id === x.id)) { if (f.id === base.filter((b) => b.meshes[0] === key).at(-1)?.id) out.push({ id: x.id, key }); }
  }
  // extras whose key has no base layer: add just above the bottom bun
  for (const x of ings) if (x.kind === 'extra' && on.has(x.id) && x.meshes[0] && !out.some((o) => o.id === x.id)) {
    const bi = out.map((o) => o.key).lastIndexOf('bottom_bun');
    out.splice(bi < 0 ? out.length : bi, 0, { id: x.id, key: x.meshes[0] });
  }
  return out;
}

// GLB: a mesh is shown unless it is mapped and none of its mapped ingredients are active.
export function glbMeshVisibility(ings: FoodIng[], sel: Selection) {
  const on = activeIds(ings, sel); const map = new Map<string, boolean>();
  for (const f of ings) for (const m of f.meshes) map.set(m, (map.get(m) || false) || on.has(f.id));
  return map;
}
