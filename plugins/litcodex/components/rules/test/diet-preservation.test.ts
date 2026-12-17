import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Every sentence of the 1.0.60 always-on texts that a later rewrite touched must survive: verbatim, or mapped to the
// clauses that now carry its full meaning, with the reason. The sha256 pins the baseline sentence list itself.
// `carriedIn` names another always-on text that now holds the clauses (a duplicate removed from this one). `retired`
// marks a maintainer note removed by a named prompt-audit cut: the sentence must be gone and the reason must cite the cut.
// `moved` names the on-demand reference file that now holds the sentence whole; the always-on text must name that file.
interface PreservedSentence {
	readonly baseline: string;
	readonly now?: readonly string[];
	readonly reason?: string;
	readonly carriedIn?: string;
	readonly retired?: string;
	readonly moved?: string;
}

interface PreservedText {
	readonly path: string;
	readonly sha256: string;
	readonly sentences: readonly PreservedSentence[];
}

const repoRoot = fileURLToPath(new URL("../../../../..", import.meta.url));
const fixture = JSON.parse(readFileSync(new URL("./fixtures/diet-preservation.json", import.meta.url), "utf8")) as {
	readonly texts: readonly PreservedText[];
};

function currentText(path: string): string {
	return readFileSync(join(repoRoot, path), "utf8")
		.replace(/^---\n[\s\S]*?\n---\n/u, "")
		.replace(/\s+/gu, " ");
}

describe("diet preservation of the 1.0.60 always-on texts", () => {
	it("#given the fixture #when hashing each baseline sentence list #then it matches the pinned sha256", () => {
		expect(fixture.texts.length).toBe(5);
		for (const text of fixture.texts) {
			const digest = createHash("sha256")
				.update(text.sentences.map((sentence) => sentence.baseline).join("\n"))
				.digest("hex");
			expect(digest, text.path).toBe(text.sha256);
		}
	});

	for (const text of fixture.texts) {
		it(`#given ${text.path} #when reading it now #then every baseline sentence is present or its clauses are`, () => {
			const now = currentText(text.path);
			for (const sentence of text.sentences) {
				if (sentence.retired !== undefined) {
					expect(sentence.retired, `retired without a cut id: ${sentence.baseline}`).toMatch(/\bC-\d{2}\b/u);
					expect(now, `retired but still present: ${sentence.baseline}`).not.toContain(sentence.baseline);
					continue;
				}
				if (sentence.moved !== undefined) {
					expect(sentence.reason?.trim(), `unexplained move: ${sentence.baseline}`).toBeTruthy();
					const pointer = sentence.moved.slice(sentence.moved.lastIndexOf("references/"));
					expect(now, `moved but the always-on text does not name ${pointer}`).toContain(pointer);
					const movedText = currentText(sentence.moved);
					for (const clause of sentence.now ?? [sentence.baseline]) {
						expect(movedText, `lost in the move: ${sentence.baseline}`).toContain(clause);
					}
					continue;
				}
				if (sentence.now === undefined) {
					expect(now, `dropped: ${sentence.baseline}`).toContain(sentence.baseline);
					continue;
				}
				expect(sentence.reason?.trim(), `unexplained map: ${sentence.baseline}`).toBeTruthy();
				expect(sentence.now.length, sentence.baseline).toBeGreaterThan(0);
				const carrier = sentence.carriedIn === undefined ? now : currentText(sentence.carriedIn);
				for (const clause of sentence.now) {
					expect(carrier, `lost clause of: ${sentence.baseline}`).toContain(clause);
				}
			}
		});
	}
});
