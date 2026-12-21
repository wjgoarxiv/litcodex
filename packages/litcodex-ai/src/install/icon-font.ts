// The icon font behind LIT's round pill ends lives with the hooks that also ask for it (a session start with no font
// starts a background install once a day); the installer uses it from there.
export {
	addIconFont,
	ICON_FONT,
	ICON_FONT_FILE,
	ICON_FONT_SOURCE_ENV,
	type IconFontDeps,
	type IconFontPins,
	type IconFontResult,
	iconFontDir,
	iconFontPlanLine,
	removeIconFont,
} from "@litcodex/lit-loop/dist/icon-font.js";
