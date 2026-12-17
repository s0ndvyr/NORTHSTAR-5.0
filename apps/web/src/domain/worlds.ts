/**
 * NORTHSTAR Theme Worlds (Experience Transformation, docs/5.0.6/DESIGN-LANGUAGE.md).
 *
 * A World changes how NORTHSTAR looks and feels, never what the academic data is or where it is written. Its visual
 * definition is one [data-theme="<id>"] block of design tokens in src/tokens.css (colour roles, materials, shape and
 * ambient light); this registry holds what the app needs to know about it: its name, its description and whether it
 * is a light or a dark world. The ids are stored in the personal appearance preferences (northstar-5-appearance-v1).
 */
export type WorldId = "midnight" | "nebula" | "ember" | "glass" | "frost" | "aurora" | "light";

export interface WorldDefinition {
  id: WorldId;
  name: string;
  /** One line describing the world's character (shown in Settings). */
  tagline: string;
  scheme: "dark" | "light";
  /** The official Theme Worlds of the Experience Transformation; Light is the classic light appearance. */
  official: boolean;
}

export const WORLDS: readonly WorldDefinition[] = [
  { id: "midnight", name: "Midnight", tagline: "The flagship: deep navy glass and a quiet blue glow.", scheme: "dark", official: true },
  { id: "nebula", name: "Nebula", tagline: "Violet depths with drifting cosmic colour.", scheme: "dark", official: true },
  { id: "ember", name: "Ember", tagline: "Warm black, amber heat and a firelit horizon.", scheme: "dark", official: true },
  { id: "glass", name: "Liquid Glass", tagline: "Translucent layers with bright rims over vivid colour.", scheme: "dark", official: true },
  { id: "frost", name: "Frost", tagline: "Crisp, icy and bright, for daytime focus.", scheme: "light", official: true },
  { id: "aurora", name: "Aurora", tagline: "Polar night with green and violet aurora.", scheme: "dark", official: true },
  { id: "light", name: "Light", tagline: "The classic bright NORTHSTAR workspace.", scheme: "light", official: false },
];

export const WORLD_IDS: readonly WorldId[] = WORLDS.map(world => world.id);

export const isWorldId = (value: unknown): value is WorldId => typeof value === "string" && (WORLD_IDS as readonly string[]).includes(value);

export function worldOf(id: WorldId): WorldDefinition {
  return WORLDS.find(world => world.id === id) ?? WORLDS[0];
}
