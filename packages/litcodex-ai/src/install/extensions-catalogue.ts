// The extension pack's catalogue: its families and ids, and the words readers see for them. Counts and family lists in
// the notice, the offer, the help text and the agent guide are derived from here, so adding a family changes one place.

export const EXTENSION_FAMILIES = {
	decks: ["lit-pptx"],
	documents: ["lit-docx"],
	sheets: ["lit-xlsx"],
	figures: ["lit-diagram-drawer", "lit-schematic", "lit-scientific-visualization"],
	design: ["frontend-ui-ux", "visual-qa"],
	"video-covers": ["lit-typographic-motion", "readme-studio"],
	// These seven have no same-name stub in the plugin: nothing in LitCodex names them until they are installed.
	"3dscenes": ["3d-director", "3d-build", "3d-lookdev", "3d-assets", "3d-web", "3d-review", "3d-plant"],
} as const satisfies Record<string, readonly string[]>;

export type FamilyName = keyof typeof EXTENSION_FAMILIES;
export const EXTENSION_IDS: readonly string[] = Object.values(EXTENSION_FAMILIES).flat();

/** How a family is written for a reader; the keys are command words (`--family 3dscenes`). */
export const familyLabel = (family: string): string => (family === "3dscenes" ? "3D scenes" : family);

/** The families in catalogue order, as a reader sees them. */
export const EXTENSION_FAMILY_LIST: string = Object.keys(EXTENSION_FAMILIES).map(familyLabel).join(", ");
