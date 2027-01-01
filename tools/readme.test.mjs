// tools/readme.test.mjs — M16 README content-invariant suite (node --test).
//
// RED -> GREEN gate for plan todo T21. Imports the frozen contract fixture, the M09
// LOOP_SUBCOMMANDS constant (for command-drift), and auditReadme/findBoundedToken/
// extractLitcodexSubcommand from tools/readme-audit.mjs.
//
// Self-immunity note: guarded values used as injection inputs are assembled from fragments so this
// file and its fixture stay raw-token-free. Test receipts use a temporary directory so this suite
// never mutates the live evidence ledger.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { LOOP_SUBCOMMANDS } from "@litcodex/lit-loop/dist/loop-cli.js";
import { auditReadme, extractLitcodexSubcommand, findBoundedToken } from "./readme-audit.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = join(HERE, "..");
const README_PATH = join(REPO_ROOT, "README.md");
const README_KO_PATH = join(REPO_ROOT, "README-Ko-KR.md");
const PKG_README_PATH = join(REPO_ROOT, "packages", "litcodex-ai", "README.md");
const PKG_README_KO_PATH = join(REPO_ROOT, "packages", "litcodex-ai", "README-Ko-KR.md");
const PKG_JSON = JSON.parse(readFileSync(join(REPO_ROOT, "packages", "litcodex-ai", "package.json"), "utf8"));
const NPM_CDN = "https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.30/readme-assets";
const NPM_COVER = `${NPM_CDN}/cover-motion.webp`;
const CHANGELOG_PATH = join(REPO_ROOT, "CHANGELOG.md");
const AUDIT = join(HERE, "readme-audit.mjs");
const CONTRACT = JSON.parse(readFileSync(join(HERE, "readme-contract.json"), "utf8"));
const FORBIDDEN_TOKENS = CONTRACT.forbiddenTokens.map(materializeFixtureValue);
const README = readFileSync(README_PATH, "utf8");
const README_KO = readFileSync(README_KO_PATH, "utf8");
const PKG_README = readFileSync(PKG_README_PATH, "utf8");
const PKG_README_KO = readFileSync(PKG_README_KO_PATH, "utf8");
const USAGE = readFileSync(join(REPO_ROOT, "docs/usage.md"), "utf8");
const USAGE_KO = readFileSync(join(REPO_ROOT, "docs/usage-Ko-KR.md"), "utf8");
const CHANGELOG = readFileSync(CHANGELOG_PATH, "utf8");
// Detail moved off the landing READMEs lives in these docs pages; each pair is [English, Korean].
const DOC_PAGES = Object.freeze({
	reference: ["docs/reference.md", "docs/reference-Ko-KR.md"],
	install: ["docs/install.md", "docs/install-Ko-KR.md"],
	skills: ["docs/skills.md", "docs/skills-Ko-KR.md"],
	autoHandoff: ["docs/auto-handoff.md", "docs/auto-handoff-Ko-KR.md"],
	media: ["docs/media.md", "docs/media-Ko-KR.md"],
});
const readDocPair = (key) => DOC_PAGES[key].map((rel) => readFileSync(join(REPO_ROOT, rel), "utf8"));
const [REFERENCE, REFERENCE_KO] = readDocPair("reference");
// The reference page keeps the contract for everything that moved off the landing README.
const REFERENCE_CONTRACT = { ...CONTRACT, ...CONTRACT.reference };
const GUIDES = [
	[README, CONTRACT],
	[REFERENCE, REFERENCE_CONTRACT],
];
const [MEDIA, MEDIA_KO] = readDocPair("media");
const [SKILLS_DOC, SKILLS_DOC_KO] = readDocPair("skills");
const [INSTALL_DOC, INSTALL_DOC_KO] = readDocPair("install");
const [AUTO_HANDOFF_DOC, AUTO_HANDOFF_DOC_KO] = readDocPair("autoHandoff");

// Test receipts stay isolated from the live LitCodex evidence ledger.
const EVIDENCE_DIR = mkdtempSync(join(tmpdir(), "litcodex-readme-evidence-"));
mkdirSync(EVIDENCE_DIR, { recursive: true });
function evidence(name, body) {
	writeFileSync(join(EVIDENCE_DIR, name), `${body}\n`);
}

// Legacy tokens assembled from fragments so this control logic stays literal-free where it
// constructs injection inputs (the fixture forbidden-set is the only literal carrier).
const SHORT_TOKEN_A = ["o", "m", "o"].join("");
const SHORT_TOKEN_B = ["u", "l", "w"].join("");
const START_WORK = ["start", "work"].join("-");

function materializeFixtureValue(value) {
	return typeof value === "string" ? value : value.parts.join("");
}

// The landing pages and the npm cards run the released package by name; the docs pages keep the pinned form.
const RUN = "npx @litfamily/litcodex@latest";
const PAGE_WORDS = {
	en: {
		install: "## Install",
		next: "## What you see",
		look: "- **Look first:**",
		out: "- **Take it out:**",
		todo: "**Then do this:**",
		no: "Enter means **No**",
		approve: "approve the LitCodex hooks",
		limits: "## Limits",
		independent: "independent project, not made by or affiliated with OpenAI",
	},
	ko: {
		install: "## 설치",
		next: "## 이런 화면을 봅니다",
		look: "- **먼저 살펴보기:**",
		out: "- **다시 빼기:**",
		todo: "**그다음 할 일:**",
		no: "Enter가 **아니요**",
		approve: "LitCodex 훅을 승인",
		limits: "## 알아 둘 한계",
		independent: "OpenAI가 만들었거나 OpenAI와 제휴한 제품이 아닙니다",
	},
};

// A reader must see what it is, how to install it, how to look first and how to take it out before anything else.
function assertPageShape(source, words) {
	const install = source.indexOf(`\n${words.install}\n\n\`\`\`sh\n${RUN} install\n\`\`\`\n`);
	assert.ok(install > 0, "the install section opens with the install line");
	assert.equal(source.indexOf("\n## "), install, "install is the first section");
	const top = source.slice(0, install);
	assert.equal(top.match(/<img /g)?.length, 1, "only the cover stands above the install line");
	assert.ok(!top.includes("<details>"), "nothing is folded above the install line");
	const end = source.indexOf(`\n${words.next}\n`);
	assert.ok(end > install, "the pictures come after the install section");
	const section = source.slice(install, end);
	const at = [words.look, words.out, words.todo, "<details>", "https://img.shields.io/"].map((mark) => {
		assert.ok(section.includes(mark), `the install section has ${mark}`);
		return section.indexOf(mark);
	});
	assert.deepEqual(
		at,
		[...at].sort((a, b) => a - b),
		"look first, take it out, what to do next, the agent prompt and the badges stand in this order",
	);
	const lineAt = (mark) => section.slice(section.indexOf(mark)).split("\n", 1)[0];
	assert.ok(lineAt(words.look).includes(`\`${RUN} --dry-run install\``), "looking first has its command");
	assert.ok(lineAt(words.out).includes(`\`${RUN} uninstall\``), "taking it out has its command");
	const steps = section.slice(at[2], at[3]);
	assert.ok(steps.includes(words.no), "the steps say where Enter means no");
	assert.ok(steps.includes(words.approve), "the steps say that the hooks need an approval");
	assert.ok(!section.slice(0, at[3]).includes("<img "), "no picture stands between the install line and its steps");
	assert.ok(source.indexOf("<!-- demo-gif -->") > end, "the film comes after the install section");
	assert.ok(source.includes(`\n${words.limits}\n`), "the page names its limits");
	assert.ok(source.includes(words.independent), "the page says it is independent of OpenAI");
	for (const row of source.match(/^\|(?: -{3,} \|)+$/gm) ?? [])
		assert.equal(row.split("---").length - 1, 2, "a table has two columns, so a phone does not cut it");
}

// Temp-fixture harness: write a README variant, return its absolute path.
let scratch;
before(() => {
	scratch = join(tmpdir(), `litcodex-readme-${process.pid}-${Date.now()}`);
	mkdirSync(scratch, { recursive: true });
});
after(() => {
	if (scratch) rmSync(scratch, { recursive: true, force: true });
	rmSync(EVIDENCE_DIR, { recursive: true, force: true });
});

function runAuditCli(args, opts = {}) {
	try {
		const stdout = execFileSync("node", [AUDIT, ...args], {
			cwd: REPO_ROOT,
			encoding: "utf8",
			...opts,
		});
		return { code: 0, stdout, stderr: "" };
	} catch (err) {
		return {
			code: typeof err.status === "number" ? err.status : 1,
			stdout: err.stdout ?? "",
			stderr: err.stderr ?? "",
		};
	}
}

describe("readme content invariants", () => {
	test("README cover and native icon match the product asset pins", () => {
		for (const [path, expected] of [
			["docs/assets/cover-motion.webp", "255a64071770665f454747530e496a3bfc7580fd3a72daf4a9b6f9262bcc0d99"],
			["docs/assets/cover-motion-still.webp", "c4631f03d65abc3e4db10b5c2983d37993d00ed36662d79f25a77c7924a7944c"],
			[
				"packages/litcodex-ai/readme-assets/cover-motion.webp",
				"255a64071770665f454747530e496a3bfc7580fd3a72daf4a9b6f9262bcc0d99",
			],
			[
				"packages/litcodex-ai/readme-assets/cover-motion-still.webp",
				"c4631f03d65abc3e4db10b5c2983d37993d00ed36662d79f25a77c7924a7944c",
			],
			["plugins/litcodex/assets/logo.png", "bb718ab43988aa059b17dea1ef9e83262f0cfe2c3c9679092eb3f03e327a7674"],
		]) {
			assert.equal(
				createHash("sha256")
					.update(readFileSync(join(REPO_ROOT, path)))
					.digest("hex"),
				expected,
				path,
			);
		}
		const motionCover = readFileSync(join(REPO_ROOT, "docs/assets/cover-motion.webp"));
		assert.ok(motionCover.length <= 2_621_440, "motion cover must stay under 2.5 MiB");
		const icon = readFileSync(join(REPO_ROOT, "plugins/litcodex/assets/logo.png"));
		assert.equal(icon.readUInt32BE(16), 512);
		assert.equal(icon.readUInt32BE(20), 512);
		const plugin = JSON.parse(readFileSync(join(REPO_ROOT, "plugins/litcodex/.codex-plugin/plugin.json"), "utf8"));
		assert.equal(plugin.interface.brandColor, "#FF6337");
		assert.equal(plugin.interface.logo, "./assets/logo.png");
		assert.equal(plugin.interface.composerIcon, "./assets/logo.png");
	});

	test("retired artwork is gone and no page shows it", () => {
		const retired = [
			"docs/assets/cover.svg",
			"docs/assets/cover.webp",
			"docs/assets/litcodex-ignition-1600.webp",
			"docs/assets/litcodex-continuity-1600.webp",
			"docs/assets/litfamily-machines.png",
			"docs/assets/readme/ignition-poster.png",
			"docs/assets/readme/ignition-film.mp4",
			"docs/assets/readme/ignition-readme.gif",
			"packages/litcodex-ai/readme-assets/cover.webp",
			"packages/litcodex-ai/readme-assets/ignition-poster.png",
			"packages/litcodex-ai/readme-assets/litcodex-ignition-1600.webp",
			"packages/litcodex-ai/readme-assets/litcodex-continuity-1600.webp",
			"packages/litcodex-ai/readme-assets/litfamily-machines.png",
		];
		for (const path of retired) assert.ok(!existsSync(join(REPO_ROOT, path)), `${path} stays retired`);
		for (const source of [README, README_KO, REFERENCE, REFERENCE_KO, PKG_README, PKG_README_KO, MEDIA, MEDIA_KO]) {
			for (const name of [
				"litfamily-machines",
				"ignition-1600",
				"continuity-1600",
				"ignition-film",
				"ignition-poster",
			])
				assert.ok(!source.includes(name), `no page shows ${name}`);
		}
	});

	test("the showcase shows LitCodex's own output, with one labelled extension row", () => {
		const shots = [
			"hud-midrun",
			"hud-turn",
			"hud-done",
			"footer-wide",
			"activation",
			"stop-continue",
			"turn-stop",
			"guard-ping",
			"inbox",
			"done",
			"statusline",
		];
		const extension = ["deck-newsroom", "page-landing", "pid-reactor-feed", "lab-rig-render"];
		for (const [source, base, names] of [
			[REFERENCE, "./assets", [...shots, "adhd-verdict-en"]],
			[REFERENCE_KO, "./assets", [...shots, "adhd-verdict-ko"]],
			[README, "./docs/assets", ["activation", "end-report"]],
			[README_KO, "./docs/assets", ["activation", "end-report"]],
		]) {
			for (const name of [...names, ...extension]) {
				assert.ok(source.includes(`src="${base}/gallery/${name}.webp"`), `the page shows ${name}`);
				const size = readFileSync(join(REPO_ROOT, "docs/assets/gallery", `${name}.webp`)).length;
				assert.ok(size <= 1_048_576, `${name}.webp stays under 1 MiB`);
			}
			const row = source.slice(source.indexOf(`gallery/${extension[0]}.webp`) - 600);
			assert.match(row.slice(0, 600), /wjgoarxiv-skills/, "the extension row says the pack made these files");
		}
	});

	test("README heroes match the selected Ignition banner and native product lockup", () => {
		const rows = JSON.parse(
			readFileSync(
				join(REPO_ROOT, "plugins/litcodex/components/lit-loop/src/fixtures/lit-mark-ignition.json"),
				"utf8",
			),
		);
		const expected = `${rows.banner.map((row) => row.text.trimEnd()).join("\n")}\nLIT · codex\n`;
		// The copyable ASCII lockup lives on the media pages; the landing and npm pages open with the cover only.
		for (const source of [MEDIA, MEDIA_KO]) {
			assert.equal(source.split("```", 3)[1], `\n${expected}`);
			assert.ok(!source.includes("\x1b"));
		}
	});

	test("README presentation retains the exact outlined mark, local badges, licensed icons and motion", () => {
		const assetPins = {
			"ascii-readme.svg": "a074e5ba5ff3f6f17611f0621669b3a14b0fa85410e5972157b8d2202760d80d",
			"badge-version.svg": "1f7c85278d5844ac27f6fc1cb3ba45393dfe9f18116580a586c6ad971f57c049",
			"badge-license.svg": "decba749e28b4b87635e62eae766899fdc3e91a8e312208ff152831f620b18d7",
			"lucide-book-open.svg": "3ae327cc4bbff19933a3ed535978ff558985b1bcca950e5484f61aa78764ebd2",
			"lucide-play.svg": "ab6e5f5c9e61ec2d8ddd6b93b5476b976c8a0086f5529142a7981284d85f8b83",
			"lucide-shield-check.svg": "aefbe606a9d7cf919208bbd64dfd453b83364f020585be43f32ba162fda4115c",
			"Lucide-LICENSE.txt": "b495047bd93a9b06913511076f504daba17d5bbeb3e0650f3bb53a4220329c57",
			"JetBrainsMono-OFL.txt": "a76abf002c49097d146e86740a3105a5d00450b1592e820a1109a8c5680cd697",
		};
		const assets = join(REPO_ROOT, "docs/assets/readme");
		assert.deepEqual(
			readdirSync(assets).sort(),
			[...Object.keys(assetPins), "README.md", "diagrams", "schematic"].sort(),
		);
		// The explainer pictures: one light and one dark copy per language, plus the moving plant.
		const pictures = {
			diagrams: ["core-extensions", "install-map", "lit-route"].flatMap((name) =>
				["en", "ko"].flatMap((lang) => ["dark", "light"].map((theme) => `${name}.${lang}.${theme}.png`)),
			),
			schematic: [
				"lit-plant-loop.en.dark.webp",
				...["en", "ko"].flatMap((lang) => ["dark", "light"].map((theme) => `lit-plant.${lang}.${theme}.png`)),
			],
		};
		for (const [dir, names] of Object.entries(pictures)) {
			assert.deepEqual(
				readdirSync(join(assets, dir)).sort(),
				names.sort(),
				`${dir} holds only the explainer pictures`,
			);
			for (const name of names) {
				const size = readFileSync(join(assets, dir, name)).length;
				assert.ok(size <= 1_048_576, `${dir}/${name} stays under 1 MiB`);
			}
			for (const source of [PKG_README, PKG_README_KO])
				assert.ok(!source.includes(`readme/${dir}/`), `npm cards do not show the ${dir} pictures`);
		}
		for (const [name, expected] of Object.entries(assetPins)) {
			assert.equal(
				createHash("sha256")
					.update(readFileSync(join(assets, name)))
					.digest("hex"),
				expected,
				name,
			);
		}
		const svg = readFileSync(join(assets, "ascii-readme.svg"), "utf8");
		assert.match(svg, /<path\b/);
		assert.doesNotMatch(svg, /<(?:text|script|foreignObject)\b/);
		const version = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).version;
		const badge = readFileSync(join(assets, "badge-version.svg"), "utf8");
		assert.ok(badge.includes(`release: ${version}`));
		assert.ok(readFileSync(join(assets, "badge-license.svg"), "utf8").includes("license: MIT"));
		assert.match(README, /src="\.\/docs\/assets\/cover-motion\.webp"/);
		assert.match(README_KO, /src="\.\/docs\/assets\/cover-motion\.webp"/);
		assert.ok(PKG_README.includes(NPM_COVER), "package README loads the cover from the published package");
		assert.doesNotMatch(PKG_README, /raw\.githubusercontent/);
		for (const source of [MEDIA, MEDIA_KO]) {
			assert.match(source, /<p align="center"><img src="\.\/assets\/readme\/ascii-readme\.svg"/);
			assert.match(source, /<details>\s*<summary>[^<]+<\/summary>\s*```\n[\s\S]*?```\s*<\/details>/);
			for (const name of Object.keys(assetPins).filter((name) => !name.endsWith(".txt"))) {
				assert.ok(source.includes(`./assets/readme/${name}`), `media page uses ${name}`);
			}
			assert.ok(source.includes("./assets/readme/README.md"), "media page links media and license credits");
			assert.doesNotMatch(source, /README visual draft|img\.shields\.io|unpkg\.com/);
		}
		// The landing READMEs carry live registry and repository badges: npm version, downloads, license, stars.
		for (const source of [README, README_KO]) {
			for (const badge of [
				"https://img.shields.io/npm/v/@litfamily/litcodex",
				"https://img.shields.io/npm/dm/@litfamily/litcodex",
				"https://img.shields.io/npm/l/@litfamily/litcodex",
				"https://img.shields.io/github/stars/wjgoarxiv/litcodex",
			]) {
				assert.ok(source.includes(badge), `landing README shows ${badge}`);
			}
			assert.doesNotMatch(source, /README visual draft|unpkg\.com/);
			assert.ok(source.includes("./docs/media"), "landing README links the media page");
		}
		const npmHeroAssets = [
			"badge-version.svg",
			"badge-license.svg",
			"lucide-book-open.svg",
			"lucide-play.svg",
			"lucide-shield-check.svg",
		];
		for (const source of [PKG_README, PKG_README_KO]) {
			assert.ok(source.includes(NPM_COVER), "npm README loads the cover from the published package");
			for (const name of npmHeroAssets) {
				assert.ok(source.includes(`${NPM_CDN}/${name}`), `npm README uses packed ${name}`);
			}
			assert.doesNotMatch(source, /README visual draft|img\.shields\.io|unpkg\.com|raw\.githubusercontent/);
		}
		assert.ok(README.includes('href="#install"'));
		assert.ok(README_KO.includes('href="#설치"'));
		assert.match(MEDIA_KO, /<summary>ASCII 로고 복사<\/summary>/);
	});

	test("README images and linked references resolve in the product repository", () => {
		const pkgAssets = join(REPO_ROOT, "packages", "litcodex-ai", "readme-assets");
		for (const path of [README_PATH, README_KO_PATH, PKG_README_PATH, PKG_README_KO_PATH]) {
			const source = readFileSync(path, "utf8");
			assert.ok(source.includes("cover-motion.webp"), `${path} includes the moving cover`);
			assert.ok(
				source.startsWith('<p align="center"><picture><source media="(prefers-reduced-motion: reduce)"'),
				"README opens with the motion cover and selects its still for reduced motion",
			);
			assert.ok(!source.includes('cover.webp"'), "README no longer shows the retired static cover");
			assert.ok(
				/<source media="\(prefers-reduced-motion: reduce\)" srcset="[^"]*cover-motion-still\.webp"/u.test(source),
				"README falls back to a still frame of the motion cover",
			);
			assert.ok(
				source.includes(
					path === README_KO_PATH || path === PKG_README_KO_PATH
						? 'alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. 위쪽에는 LitCodex의 hud 카드가 단계 지도, 작업 줄, 레인과 함께 있고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 CODEX가 켜지고, 아래에서는 litcodex hud 셸 프롬프트가 기다립니다."'
						: 'alt="LitFamily motion cover: a terminal in a sunset look. LitCodex\'s hud card sits at the top with its stage map, task line and lanes, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights CODEX, and a shell prompt with litcodex hud waits at the bottom."',
				),
				"README describes the motion cover",
			);
			const coverImgMatches = [...source.matchAll(/<img src="[^"]*cover-motion\.webp"/g)];
			assert.equal(coverImgMatches.length, 1, "the motion cover is the single cover image");
			const h1Match = /^#\s+/m.exec(source);
			assert.ok(h1Match, "README has an h1");
			const coverIdx = source.search(/<img src="[^"]*cover-motion\.webp"/);
			assert.ok(coverIdx >= 0 && coverIdx < h1Match.index, "the motion cover appears before the title");
			const targets = [
				...Array.from(source.matchAll(/\]\(([^)]+)\)/g), (match) => match[1]),
				...Array.from(source.matchAll(/\b(?:src|href)="([^"]+)"/g), (match) => match[1]),
			];
			for (const target of targets) {
				const local = target
					.replace("https://github.com/wjgoarxiv/litcodex/blob/main/", `${REPO_ROOT}/`)
					.replace("https://raw.githubusercontent.com/wjgoarxiv/litcodex/main/", `${REPO_ROOT}/`)
					.replace(`${NPM_CDN}/`, `${pkgAssets}/`)
					.split("#")[0];
				if (!local || /^[a-z]+:/i.test(local)) continue;
				assert.ok(existsSync(resolve(dirname(path), local)), `${path}: unresolved ${target}`);
			}
		}
	});

	test("no README or npm card carries the A/B comparison, and its pictures are gone", () => {
		const wording = /A\/B|blind judge|final verdict|블라인드|최종 판정|ab-simple|ab-plain|ab-기본/iu;
		for (const [path, source] of [
			[README_PATH, README],
			[README_KO_PATH, README_KO],
			[PKG_README_PATH, PKG_README],
			[PKG_README_KO_PATH, PKG_README_KO],
		]) {
			assert.doesNotMatch(source, wording, `${path} has no A/B wording, link or picture`);
		}
		for (const dir of ["docs/ab-simple", "packages/litcodex-ai/readme-assets/ab-simple"]) {
			assert.ok(!existsSync(join(REPO_ROOT, dir)), `${dir} is removed`);
		}
	});

	test("skills at a glance gives every bundled skill a row with its packed snapshot", () => {
		const skillsRoot = join(REPO_ROOT, "plugins/litcodex/skills");
		const bundled = readdirSync(skillsRoot)
			.filter((name) => existsSync(join(skillsRoot, name, "SKILL.md")))
			.sort();
		// The start route's skill id is a README-contract token, so its row is titled by its mode name.
		const shownAs = (name) => (name === "Start Work" ? ["start", "work"].join("-") : name);
		const docsSkills = join(REPO_ROOT, "docs/assets/skills");
		const pkgSkills = join(REPO_ROOT, "packages/litcodex-ai/readme-assets/skills");
		const snapshots = readdirSync(docsSkills).sort();
		assert.deepEqual(readdirSync(pkgSkills).sort(), snapshots, "package README ships the same snapshots");
		for (const name of snapshots) {
			const bytes = readFileSync(join(docsSkills, name));
			assert.ok(bytes.equals(readFileSync(join(pkgSkills, name))), `package copy of ${name} matches`);
			assert.ok(bytes.length <= 81_920, `${name} stays within 80 KB`);
		}
		for (const [source, landing, heading, next, nav, base] of [
			[
				SKILLS_DOC,
				README,
				"## Skills at a glance",
				"## Picking a skill by name",
				"(./docs/skills.md)",
				"./assets/skills",
			],
			[
				SKILLS_DOC_KO,
				README_KO,
				"## 스킬 한눈에 보기",
				"## 이름으로 스킬 고르기",
				"(./docs/skills-Ko-KR.md)",
				"./assets/skills",
			],
		]) {
			assert.ok(landing.includes(nav), `${heading} is linked from the landing README`);
			const start = source.indexOf(`\n${heading}\n`);
			const end = source.indexOf(`\n${next}\n`);
			assert.ok(start >= 0 && start < end, `${heading} sits before the next section`);
			const rows = [
				...source
					.slice(start, end)
					.matchAll(/<tr>\n<td><img src="([^"]+)" width="240" alt="[^"]+" \/><\/td>\n<td>(.*?)<br \/>/g),
			];
			assert.equal(rows.length, 46, `${heading} has one row per user-facing skill plus the automatic checks`);
			assert.deepEqual(
				rows.map(([, src]) => src).sort(),
				snapshots.map((name) => `${base}/${name}`),
				`${heading} uses every snapshot once`,
			);
			const named = rows.flatMap(([, , cell]) => {
				const ids = [...cell.matchAll(/<code>([^<]+)<\/code>/g)].map((match) => match[1]);
				return ids.length > 0 ? ids : [shownAs(cell)];
			});
			assert.deepEqual(named.sort(), bundled, `${heading} names every bundled skill`);
		}
		for (const source of [PKG_README, PKG_README_KO]) {
			assert.ok(!source.includes("<table>"), "npm README lists skills as text, without the picture gallery");
			for (const name of bundled) {
				const shown = name === START_WORK ? "Start Work" : `\`${name}\``;
				assert.ok(source.includes(shown), `npm README names bundled skill ${name}`);
			}
		}
	});

	test("h1 is LitCodex", () => {
		const firstH1 = README.split(/\r?\n/).find((line) => /^#\s+/.test(line));
		assert.equal(firstH1, "# LitCodex");
		const report = auditReadme(README, CONTRACT);
		assert.ok(!report.offenders.some((o) => o.kind === "missing-section" && o.value === "# LitCodex"));
		evidence("task-21-readme-h1.txt", `h1=${firstH1}\nSTATUS: PASS`);
	});

	test("section order enforced", () => {
		const report = auditReadme(README, CONTRACT);
		for (const [source, contract] of GUIDES) {
			const sectionOffenders = auditReadme(source, contract).offenders.filter(
				(o) => o.kind === "missing-section" || o.kind === "section-out-of-order",
			);
			assert.deepEqual(sectionOffenders, []);
		}
		// Negative: rename the real `## Install` heading and inject `## Install` AFTER `## Commands`
		// so the Install anchor appears out of its required position relative to Commands.
		const reordered = REFERENCE.replace("## Install\n", "## Setup\n").replace(
			"## Commands\n",
			"## Commands\n\n## Install\n",
		);
		const bad = auditReadme(reordered, REFERENCE_CONTRACT);
		assert.ok(bad.offenders.some((o) => o.kind === "section-out-of-order" || o.kind === "missing-section"));
		evidence("task-21-section-order.txt", `sections=${report.checked.sections}\nSTATUS: PASS`);
	});

	test("requires global install command", () => {
		assert.ok(README.includes("npm install -g @litfamily/litcodex"));
		evidence("task-21-install-cmd.txt", "found 'npm install -g @litfamily/litcodex'\nSTATUS: PASS");
	});

	test("install command uses the scoped installer", () => {
		const report = auditReadme(README, CONTRACT);
		assert.deepEqual(
			report.offenders.filter((o) => o.kind === "missing-command"),
			[],
		);
		assert.ok(CONTRACT.requiredCommands.includes(`${RUN} install`), "the contract asks for the npx install line");
		const without = auditReadme(README.replaceAll(`${RUN} install`, "see the docs"), CONTRACT);
		assert.ok(without.offenders.some((o) => o.kind === "missing-command" && o.value === `${RUN} install`));
		assert.ok(!report.offenders.some((o) => o.kind === "forbidden-token"));
		// Negative: a non-LitCodex install identity would be a forbidden-token hit.
		const bad = auditReadme(`${README}\n\n    ${["lazy", "codex"].join("")}-ai install\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-token"));
		evidence("task-21-install-identity.txt", "scoped installer command\nSTATUS: PASS");
	});

	test("documents only real subcommands", () => {
		const report = auditReadme(REFERENCE, REFERENCE_CONTRACT);
		for (const [source, contract] of GUIDES) {
			assert.deepEqual(
				auditReadme(source, contract).offenders.filter((o) => o.kind === "unknown-subcommand"),
				[],
			);
		}
		// Cross-check: every documented loop sub is a real LOOP_SUBCOMMANDS member.
		for (const sub of REFERENCE_CONTRACT.requiredCommands) {
			const m = /^litcodex loop (\S+)/.exec(sub);
			if (m) assert.ok(LOOP_SUBCOMMANDS.includes(m[1]), `loop sub ${m[1]} routable`);
		}
		// Negative: an unknown lit-loop subcommand and removed top-level routes are rejected.
		for (const command of ["litcodex loop wander", "litcodex skill-loop review", "litcodex observer"]) {
			const bad = auditReadme(`${README}\n\n    ${command}\n`, CONTRACT);
			assert.ok(
				bad.offenders.some((o) => o.kind === "unknown-subcommand" && o.value.includes(command.split(" ")[1])),
				`${command} must not be documented as a supported route`,
			);
		}
		evidence("task-21-command-consistency.txt", `commands=${report.checked.commands}\nSTATUS: PASS`);
	});

	test("names every contract-required bundled skill by exact bounded id", () => {
		for (const skillId of REFERENCE_CONTRACT.requiredSkillIds) {
			assert.notEqual(findBoundedToken(REFERENCE, skillId), null, `the reference names bundled skill ${skillId}`);
		}
		assert.notEqual(
			findBoundedToken(REFERENCE_KO, "lit-init"),
			null,
			"the Korean reference names bundled skill lit-init",
		);
		for (const skillId of ["browser-drive"]) {
			assert.notEqual(
				findBoundedToken(REFERENCE_KO, skillId),
				null,
				`the Korean reference names bundled skill ${skillId}`,
			);
		}
		evidence(
			"task-21-skill-catalog.txt",
			`english=${REFERENCE_CONTRACT.requiredSkillIds.length}; korean=browser-drive; canonical=lit-init\nSTATUS: PASS`,
		);
	});

	test("rejects legacy tokens", () => {
		for (const [source, contract] of GUIDES) {
			assert.deepEqual(
				auditReadme(source, contract).offenders.filter((o) => o.kind === "forbidden-token"),
				[],
			);
		}
		const injected = auditReadme(`${README}\n\nplain ${SHORT_TOKEN_A} here\n`, CONTRACT);
		const hit = injected.offenders.find((o) => o.kind === "forbidden-token" && o.value === SHORT_TOKEN_A);
		assert.ok(hit, "standalone legacy token flagged");
		assert.ok(typeof hit.line === "number" && hit.line > 0);
		evidence("task-21-readme-no-legacy.txt", "zero forbidden tokens in README\nSTATUS: PASS");
	});

	test("bounded match ignores embedded letters", () => {
		// homogeneous / chromosome / promo contain the letters o-m-o but are not the token.
		assert.equal(findBoundedToken("homogeneous chromosome promo", SHORT_TOKEN_A), null);
		assert.notEqual(findBoundedToken(`a ${SHORT_TOKEN_A} b`, SHORT_TOKEN_A), null);
		const benign = auditReadme(`${README}\n\nchromosome homogeneous promo\n`, CONTRACT);
		assert.deepEqual(
			benign.offenders.filter((o) => o.kind === "forbidden-token"),
			[],
		);
		evidence("task-21-bounded-match.txt", "embedded letters ignored\nSTATUS: PASS");
	});

	test("rejects legacy install route", () => {
		for (const [source, contract] of GUIDES) {
			assert.deepEqual(
				auditReadme(source, contract).offenders.filter((o) => o.kind === "forbidden-phrase"),
				[],
			);
		}
		const bad = auditReadme(
			`${README}\n\n    npx --package ${["oh-my-", "openagent"].join("")} ${SHORT_TOKEN_A} install\n`,
			CONTRACT,
		);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-phrase"));
		evidence("task-21-no-legacy-route.txt", "no legacy install route\nSTATUS: PASS");
	});

	test("rejects launch gating copy", () => {
		const bad = auditReadme(`${README}\n\nComing Soon — join the waitlist!\n`, CONTRACT);
		const phrases = bad.offenders.filter((o) => o.kind === "forbidden-phrase").map((o) => o.value);
		assert.ok(phrases.includes("coming soon"));
		assert.ok(phrases.includes("waitlist"));
		evidence("task-21-no-launch-gating.txt", "launch-gating rejected (case-insensitive)\nSTATUS: PASS");
	});

	test("no reference marketing copy", () => {
		const report = auditReadme(README, CONTRACT);
		assert.ok(!report.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "terrifying token burner"));
		const bad = auditReadme(`${README}\n\nthe terrifying token burner\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.value === "terrifying token burner"));
		evidence("task-21-no-marketing.txt", "no reference marketing\nSTATUS: PASS");
	});

	test("loop state dir is lit-loop", () => {
		for (const phrase of [".litcodex/lit-loop", "brief.md", "goals.json", "ledger.jsonl", "evidence/"]) {
			assert.ok(REFERENCE.includes(phrase), `the reference names ${phrase}`);
		}
		const report = auditReadme(README, CONTRACT);
		const historicalStatePath = [".o", "mo/"].join("");
		assert.ok(!report.offenders.some((o) => o.value === historicalStatePath));
		const bad = auditReadme(`${README}\n\nstate under ${historicalStatePath}lit-loop\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-token" && o.value === historicalStatePath));
		evidence("task-21-loop-state.txt", ".litcodex/lit-loop + 4 artifacts; no historical state path\nSTATUS: PASS");
	});

	test("documents bare-lit activation", () => {
		assert.ok(REFERENCE.includes("UserPromptSubmit"));
		assert.ok(REFERENCE.includes("<lit-loop-mode>"));
		evidence("task-21-activation.txt", "UserPromptSubmit + <lit-loop-mode> present\nSTATUS: PASS");
	});

	test("documents bare-lit negative set", () => {
		for (const word of ["split", "literal", "litmus"]) {
			assert.ok(REFERENCE.includes(word), `negative-set word ${word} present`);
		}
		evidence("task-21-negative-set.txt", "split/literal/litmus non-triggers documented\nSTATUS: PASS");
	});

	test("no unsafe commands / no interpolated session path", () => {
		for (const [source] of GUIDES) {
			assert.ok(!/\bcurl\b[^\n]*\|\s*sh\b/i.test(source), "no curl | sh");
			assert.ok(!/\bsudo\b/i.test(source), "no sudo");
			assert.ok(!/\beval\b/i.test(source), "no eval");
			assert.ok(!/\$\{?SESSION\}?/.test(source), "no $SESSION interpolation");
		}
		evidence("task-21-safe-commands.txt", "no unsafe commands / no $SESSION path\nSTATUS: PASS");
	});

	test("no gate-weakening prose", () => {
		const GATE_WEAKENING =
			/\b(skip|bypass|weaken|auto[-\s]?complete|mark complete|complete faster)\b.*\b(test|verification|evidence|criteria|gate)\b/i;
		for (const [source] of GUIDES) assert.ok(!GATE_WEAKENING.test(source), "no page weakens the evidence gate");
		evidence("task-21-no-gate-weakening.txt", "no gate-weakening prose\nSTATUS: PASS");
	});

	test("empty readme fails closed", () => {
		const report = auditReadme("", CONTRACT);
		assert.equal(report.ok, false);
		evidence("task-21-empty-fails.txt", `ok=${report.ok} (empty README)\nSTATUS: PASS`);
	});

	test("json report shape", () => {
		const report = auditReadme(README, CONTRACT);
		assert.equal(typeof report.ok, "boolean");
		assert.ok(Array.isArray(report.offenders));
		assert.ok(typeof report.readmePath === "string");
		assert.deepEqual(Object.keys(report.checked).sort(), ["commands", "phrases", "sections", "skills"]);
		assert.ok(Array.isArray(report.nonGatingClaims) && report.nonGatingClaims.length === 2);
		evidence("task-21-json-shape.txt", JSON.stringify(report.checked));
	});

	// --- G16.1 install-path identity ---
	test("npx install is the primary path", () => {
		const installIdx = README.indexOf("## Install");
		const nextSection = README.indexOf("\n## ", installIdx);
		const installSection = README.slice(installIdx, nextSection);
		const globalIdx = installSection.indexOf("npm install -g @litfamily/litcodex");
		const npxIdx = installSection.indexOf(`${RUN} install`);
		assert.ok(npxIdx >= 0, "npx install present in Install section");
		assert.ok(globalIdx === -1 || npxIdx < globalIdx, "npx install precedes optional global install");
		evidence("task-21-install-primary.txt", "npx install is first\nSTATUS: PASS");
	});

	test("both landing pages open with the install line, the way to look first and the way out", () => {
		assertPageShape(README, PAGE_WORDS.en);
		assertPageShape(README_KO, PAGE_WORDS.ko);
		const badge = '<img src="https://img.shields.io/npm/v/@litfamily/litcodex" alt="npm" />';
		for (const [what, broken] of [
			["a badge above the install line", README.replace("\n## Install\n", `\n${badge}\n\n## Install\n`)],
			["words before the install line", README.replace("\n## Install\n\n", "\n## Install\n\nSome words first.\n\n")],
			["another section first", README.replace("\n## Install\n", "\n## Why\n\nWords.\n\n## Install\n")],
			["no way to look first", README.replace("- **Look first:**", "- **Note:**")],
			["looking first without its command", README.replace(`${RUN} --dry-run install`, `${RUN} doctor`)],
			["no way out", README.replace("- **Take it out:**", "- **Note:**")],
			[
				"a picture between the line and its steps",
				README.replace("- **Look first:**", `${badge}\n\n- **Look first:**`),
			],
			["no word on Enter", README.replace("Enter means **No**", "Enter is fine")],
			["no word on the hooks", README.replace("approve the LitCodex hooks", "go on")],
			["a film above the install line", README.replace("\n## Install\n", "\n<!-- demo-gif -->\n\n## Install\n")],
			["a table with three columns", README.replace("\n| --- | --- |\n", "\n| --- | --- | --- |\n")],
			["no limits", README.replace("\n## Limits\n", "\n## Notes\n")],
			["no word on independence", README.replace(PAGE_WORDS.en.independent, "project")],
		]) {
			assert.notEqual(broken, README, `the case "${what}" changes the page`);
			assert.throws(() => assertPageShape(broken, PAGE_WORDS.en), what);
		}
	});

	test("documents npx no-global alternative", () => {
		assert.ok(REFERENCE.includes("npm exec --yes --package @litfamily/litcodex@1.1.30 -- litcodex install"));
		assert.ok(/>\s*Without a global install/i.test(REFERENCE), "labeled callout present");
		evidence("task-21-install-npx-alt.txt", "npx alt labeled\nSTATUS: PASS");
	});

	test("linked usage references retain managed lead/helper model and backend compatibility routes", () => {
		assert.ok(README.includes("./docs/usage.md"), "English quick start links the detailed usage reference");
		assert.ok(README_KO.includes("./docs/usage-Ko-KR.md"), "Korean quick start links its usage reference");
		assert.ok(
			PKG_README.includes("https://github.com/wjgoarxiv/litcodex/blob/main/docs/usage.md"),
			"the published quick start links the same product-owned reference",
		);
		assert.ok(
			PKG_README_KO.includes("https://github.com/wjgoarxiv/litcodex/blob/main/docs/usage-Ko-KR.md"),
			"the published Korean quick start links its usage reference",
		);
		for (const [name, content] of [["usage reference", USAGE]]) {
			const prose = content.replace(/\s+/g, " ");
			assert.match(
				prose,
				/fresh installs.*default lead route.*gpt-6\.3-astra.*xhigh/i,
				`${name} documents the fresh Astra lead default`,
			);
			assert.match(
				prose,
				/explicit managed `--reconfigure`.*applies the selected route.*does not override an explicit model choice/i,
				`${name} preserves explicit reconfigure selections`,
			);
			assert.match(
				prose,
				/models and efforts themselves come from your installed Codex.*`codex debug models --bundled`.*needs a newer Codex, not a new LitCodex release.*"new in your Codex"/i,
				`${name} says the installed Codex decides which models and efforts exist`,
			);
			assert.match(
				prose,
				/`model-catalog\.json`.*default and recommended routes.*safety limits for old models.*fallback list when Codex cannot answer.*neither list knows is refused/i,
				`${name} says what the shipped list is still for`,
			);
			assert.doesNotMatch(prose, /`model-catalog\.json` is authoritative/i);
			assert.match(
				prose,
				/`gpt-5\.5` takes `high` and `xhigh`.*`gpt-5\.6-luna` takes `low` to `max`/i,
				`${name} documents the effort limits that stay`,
			);
			assert.match(
				prose,
				/not a claim about host metadata.*entitlement.*model execution/i,
				`${name} avoids host capability or execution inference`,
			);
			assert.match(
				prose,
				/`--model luna`[^.]*`model = "gpt-5\.6-luna"`/,
				`${name} maps the LUNA selector to gpt-5.6-luna`,
			);
			assert.match(
				prose,
				/provider-qualified root models that pass the existing safety policy remain preserved/i,
				`${name} preserves provider-qualified roots`,
			);
			assert.match(
				prose,
				/existing explicit Sol representations remain preserved by a normal install/i,
				`${name} names safe migration`,
			);
			assert.match(
				prose,
				/one-time reviewed `litcodex install --reconfigure` updates an existing root/i,
				`${name} requires explicit reconfigure`,
			);
			assert.match(prose, /no recurring `-m gpt-5\.5` workaround/i, `${name} rejects the recurring workaround`);
			assert.match(
				prose,
				/catalog marks `gpt-5\.5` as retiring.*upgrade to `gpt-5\.6-sol`.*no recurring/i,
				`${name} avoids a deprecation claim`,
			);
			assert.match(
				prose,
				/bundled litwork routing is explicit.*gpt-6\.3-astra.*xhigh.*gpt-6-luna.*max/i,
				`${name} documents authored role routing`,
			);
			assert.match(
				prose,
				/validates these TOMLs before writing.*copies (?:all six named-role )?developer instructions unchanged.*route-looking text.*data/i,
				`${name} documents route-data and instruction preservation`,
			);
			assert.match(
				prose,
				/effort the model does not support.*?fails closed unchanged/i,
				`${name} retains safety boundaries`,
			);
			assert.doesNotMatch(prose, /dispatches through|subagents[^.]* run /i);
			assert.doesNotMatch(prose, /prevents GPT-5\.6|prevents grandchildren|hard 20-thread session cap/i);
			assert.match(
				prose,
				/leave `model_context_window` and `model_auto_compact_token_limit` unset/i,
				`${name} delegates context and compaction limits to Codex`,
			);
			assert.match(
				prose,
				/fresh\/default helper is GPT-6 Luna\/max.*native Codex.*agents\.default.*agents/i,
				`${name} documents the native generic helper route`,
			);
			assert.match(
				prose,
				/direct `litcodex config migrate --model`.*same models and efforts/i,
				`${name} distinguishes direct migration and install aliases`,
			);
		}

		const koreanProse = USAGE_KO.replace(/\s+/g, " ");
		assert.match(
			koreanProse,
			/새로 설치하면.*기본 리드 경로.*gpt-6\.3-astra.*xhigh/,
			"Korean README documents the fresh Astra lead default",
		);
		assert.match(
			koreanProse,
			/명시적으로 관리되는.*reconfigure.*선택한.*경로.*덮어쓰지 않습니다/,
			"Korean README preserves explicit reconfigure selections",
		);
		assert.match(
			koreanProse,
			/모델과 effort는 설치된 Codex에서 가져옵니다.*`codex debug models --bundled`.*Codex만 업데이트하면 되고.*"new in your Codex"/,
			"Korean README says the installed Codex decides which models and efforts exist",
		);
		assert.match(
			koreanProse,
			/`model-catalog\.json`.*기본 경로와 권장 경로.*오래된 모델의 안전 제한.*Codex가 답하지 못할 때.*두 목록 어디에도 없는 모델 이름은 거부/,
			"Korean README says what the shipped list is still for",
		);
		assert.match(
			koreanProse,
			/`gpt-5\.5`는 `high`와 `xhigh`.*`gpt-5\.6-luna`는 `low`부터 `max`까지/,
			"Korean README documents the effort limits that stay",
		);
		assert.match(koreanProse, /`--model luna`[^.]*`model = "gpt-5\.6-luna"`/, "Korean README maps the LUNA selector");
		assert.match(
			koreanProse,
			/기존 안전 정책을 통과하는 공급자 지정 루트 모델을 그대로 보존/,
			"Korean README preserves provider-qualified roots",
		);
		assert.match(koreanProse, /기존 명시적 Sol 표현은 일반 설치에서 보존/, "Korean README names safe migration");
		assert.match(
			koreanProse,
			/번들된 litwork 라우팅은.*gpt-6\.3-astra.*xhigh.*gpt-5\.6-luna.*max/,
			"Korean README documents authored role routing",
		);
		assert.match(
			koreanProse,
			/개발자 지시문은.*라우트처럼 보이는 텍스트는 데이터로만 처리/,
			"Korean README documents inert route data",
		);
		assert.match(
			koreanProse,
			/한 번 검토한 `litcodex install --reconfigure`[^.]*기존 루트/,
			"Korean README requires explicit reconfigure",
		);
		assert.match(
			koreanProse,
			/`-m gpt-5\.5`[^.]*반복해서 지정할 필요가 없습니다/,
			"Korean README rejects the recurring workaround",
		);
		assert.match(
			koreanProse,
			/기본.*helper.*gpt-6-luna.*max.*(?:native|네이티브).*litcodex-default\.toml/,
			"Korean README documents the native helper route",
		);
		assert.match(
			koreanProse,
			/직접.*config migrate.*같은 모델과 effort를 받습니다/,
			"Korean README documents the direct migration whitelist",
		);
		assert.match(
			koreanProse,
			/메뉴와 플래그는 모두 설치된 Codex의 모델과 effort, 그리고 `model-catalog\.json`의 짧은 이름을 받습니다/,
			"Korean README documents the normal install aliases",
		);
		assert.match(
			koreanProse,
			/`gpt-5\.6-sol`.*`gpt-5\.6-terra`.*유효하지 않거나 지원 중단되었거나 지원되지 않는다고 표현하지 않습니다/,
			"Korean README avoids a deprecation claim",
		);
		assert.match(
			koreanProse,
			/`model_context_window`과 `model_auto_compact_token_limit`을 설정하지 않고/,
			"Korean README delegates context and compaction limits to Codex",
		);
		assert.match(
			koreanProse,
			/모델이 지원하지 않는 effort를 쓰는 라우트.*?실패 종료/,
			"Korean README retains safety boundaries",
		);
		assert.doesNotMatch(koreanProse, /실제 요청|서브에이전트[^.]*실행/);

		const releasedSection = CHANGELOG.slice(
			CHANGELOG.indexOf("## [0.3.51]"),
			CHANGELOG.indexOf("\n## [", CHANGELOG.indexOf("## [0.3.51]") + 1),
		);
		const releasedProse = releasedSection.replace(/\s+/g, " ");
		assert.match(releasedProse, /backend-compatibility mitigation/i);
		assert.match(releasedProse, /`--model sol`[^.]*`model = "gpt-5\.6"`/i);
		evidence(
			"task-21-model-route.txt",
			"SOL selector/backend route documented across current surfaces\nSTATUS: PASS",
		);
	});

	test("npx is labeled not interchangeable", () => {
		for (const [source] of GUIDES) assert.ok(!/litcodex install\s+or\s+npx/i.test(source), "not joined with 'or'");
		const report = auditReadme(README, CONTRACT);
		assert.ok(!report.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "or-join"));
		const bad = auditReadme(
			`${README}\n\nlitcodex install or npm exec --yes --package @litfamily/litcodex@1.1.30 -- litcodex install\n`,
			CONTRACT,
		);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "or-join"));
		const badNpx = auditReadme(`${README}\n\nlitcodex install or ${RUN} install\n`, CONTRACT);
		assert.ok(badNpx.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "or-join"));
		evidence("task-21-install-not-interchangeable.txt", "npx not interchangeable\nSTATUS: PASS");
	});

	test("permits the exact scoped npm exec route and rejects other --package routes", () => {
		const report = auditReadme(README, CONTRACT);
		assert.ok(!report.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "--package "));
		const bad = auditReadme(`${README}\n\n    npx --package litcodex litcodex install\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "--package "));
		for (const target of [
			"@litfamily/litcodex-evil@1.0.4",
			"https://example.invalid/pkg",
			"@litfamily/litcodex/extra@1.0.4",
			"../codex",
			"@litfamily/litcodex@1.0.4 --ignore-scripts",
		]) {
			const invalid = auditReadme(`${README}\n\nnpm exec --yes --package ${target} -- litcodex install\n`, CONTRACT);
			assert.ok(
				invalid.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "--package "),
				target,
			);
		}
	});

	test("npx fetches this package by its exact name and tag only", () => {
		const foreign = (text) => auditReadme(text, CONTRACT).offenders.filter((o) => o.kind === "foreign-npx-package");
		for (const source of [README, README_KO, PKG_README, PKG_README_KO]) assert.deepEqual(foreign(source), []);
		assert.deepEqual(foreign(`${README}\n\nnpx --yes @litfamily/litcodex@latest doctor\n`), []);
		for (const target of [
			"@litfamily/litcodex-evil@latest",
			"@litfamily/litcodex/extra@latest",
			"@litfamily/litcodex@next",
			"@litfamily/litcodex",
			"litcodex",
			"https://example.invalid/pkg",
			"../codex",
			"@litfamily/litcodex@latest --ignore-scripts",
		]) {
			for (const yes of ["", "--yes "])
				assert.equal(foreign(`${README}\n\nnpx ${yes}${target} install\n`).length, 1, `${yes}${target}`);
		}
	});

	test("npx alias is route-checked too", () => {
		assert.equal(extractLitcodexSubcommand(`${RUN} install`), "install");
		assert.equal(extractLitcodexSubcommand("npx --yes @litfamily/litcodex@latest hud"), "hud");
		assert.equal(extractLitcodexSubcommand("npx @litfamily/litcodex-evil@latest install"), null);
		for (const command of ["steer", "loop wander"]) {
			const badNpx = auditReadme(`${README}\n\n    ${RUN} ${command}\n`, CONTRACT);
			assert.ok(badNpx.offenders.some((o) => o.kind === "unknown-subcommand" && o.value.endsWith(command)));
		}
		assert.equal(
			extractLitcodexSubcommand("npm exec --yes --package @litfamily/litcodex@1.1.30 -- litcodex install"),
			"install",
		);
		assert.equal(extractLitcodexSubcommand("litcodex doctor"), "doctor");
		assert.equal(extractLitcodexSubcommand("not a command"), null);
		const bad = auditReadme(
			`${README}\n\n    npm exec --yes --package @litfamily/litcodex@1.1.30 -- litcodex steer\n`,
			CONTRACT,
		);
		assert.ok(bad.offenders.some((o) => o.kind === "unknown-subcommand" && o.value.includes("steer")));
		evidence("task-21-npx-route-check.txt", "npx alias route-checked\nSTATUS: PASS");
	});

	// --- G16.2 config-path canonicality + non-gating claims ---
	test("names canonical codex config path", () => {
		assert.ok(README.includes("~/.codex/config.toml"));
		evidence("task-21-config-path.txt", "~/.codex/config.toml present\nSTATUS: PASS");
	});

	test("rejects non-canonical config path", () => {
		const report = auditReadme(README, CONTRACT);
		assert.ok(
			!report.offenders.some(
				(o) =>
					o.kind === "forbidden-phrase" &&
					[".codexrc", "~/.codex/config.json", "/.config/codex/"].includes(o.value),
			),
		);
		const bad = auditReadme(`${README}\n\nedit ~/.codex/config.json\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.value === "~/.codex/config.json"));
		evidence("task-21-config-path-canonical.txt", "canonical config path only\nSTATUS: PASS");
	});

	test("json report lists non-gating claims", () => {
		const report = auditReadme(README, CONTRACT);
		assert.ok(Array.isArray(report.nonGatingClaims));
		assert.equal(report.nonGatingClaims.length, 2);
		for (const c of report.nonGatingClaims) {
			assert.equal(c.reason, "live-host-descriptive");
			assert.equal(typeof c.claim, "string");
		}
		evidence("task-21-non-gating-claims.txt", JSON.stringify(report.nonGatingClaims));
	});

	test("loop surface routable not live-validated", () => {
		const report = auditReadme(README, CONTRACT);
		assert.deepEqual(
			report.offenders.filter((o) => o.kind === "unknown-subcommand"),
			[],
		);
		// audit is pure text — it touches no real filesystem path.
		evidence("task-21-loop-routable-only.txt", "loop surface routable (consistency only)\nSTATUS: PASS");
	});

	// --- G16.3 start-work token + fixture superset ---
	test("rejects start-work token", () => {
		const report = auditReadme(README, CONTRACT);
		assert.ok(!report.offenders.some((o) => o.value === START_WORK));
		const bad = auditReadme(`${README}\n\nrun ${START_WORK} now\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-token" && o.value === START_WORK));
		evidence("task-21-reject-start-work.txt", "start-work token rejected\nSTATUS: PASS");
	});

	test("bounded match ignores start-work substrings", () => {
		assert.equal(findBoundedToken(`re${START_WORK}flow start${START_WORK.slice(5)}space`, START_WORK), null);
		const benign = auditReadme(`${README}\n\nre${START_WORK}flow\n`, CONTRACT);
		assert.deepEqual(
			benign.offenders.filter((o) => o.value === START_WORK),
			[],
		);
		evidence("task-21-start-work-bounded.txt", "start-work substrings ignored\nSTATUS: PASS");
	});

	test("fixture covers every spec forbidden token", () => {
		const SPEC_FORBIDDEN_TOKENS = [
			SHORT_TOKEN_A,
			["O", "m", "O"].join(""),
			["lazy", "codex"].join(""),
			["Lazy", "Codex"].join(""),
			["sisyphus", "labs"].join(""),
			["oh-my-", "openagent"].join(""),
			SHORT_TOKEN_B,
			["ultra", "work"].join(""),
			`${SHORT_TOKEN_B}-loop`,
			`<${["ultra", "work"].join("")}-mode>`,
			`.${SHORT_TOKEN_A}/`,
			`${["lazy", "codex"].join("")}.ai`,
			["code", "-", "yeongyu"].join(""),
			["Job", "dori"].join(""),
			["Pro", "metheus"].join(""),
			["He", "phaestus"].join(""),
			["Boul", "der"].join(""),

			`${SHORT_TOKEN_B}-plan`,
			START_WORK,
		];
		for (const tok of SPEC_FORBIDDEN_TOKENS) {
			assert.ok(FORBIDDEN_TOKENS.includes(tok), `fixture includes forbidden token ${tok}`);
		}
		evidence(
			"task-21-fixture-superset.txt",
			`spec tokens=${SPEC_FORBIDDEN_TOKENS.length} all in fixture\nSTATUS: PASS`,
		);
	});

	// --- G16.4 loop vs lit-loop command spelling ---
	test("rejects litcodex lit-loop command spelling", () => {
		const cmd = /\blitcodex\s+lit-loop\s+(help|create|status|run|checkpoint|record-evidence|doctor)\b/;
		for (const [source] of GUIDES) assert.ok(!cmd.test(source), "no litcodex lit-loop <sub> command form");
		const bad = auditReadme(`${README}\n\n    litcodex lit-loop status\n`, CONTRACT);
		assert.ok(bad.offenders.some((o) => o.kind === "forbidden-phrase" && o.value === "litcodex lit-loop status"));
		evidence("task-21-loop-command-spelling.txt", "command is 'litcodex loop'\nSTATUS: PASS");
	});

	test("keeps lit-loop noun while forbidding the command form", () => {
		assert.ok(README.includes("lit-loop"));
		assert.ok(REFERENCE.includes("<lit-loop-mode>"));
		assert.ok(REFERENCE.includes(".litcodex/lit-loop"));
		const cmd = /\blitcodex\s+lit-loop\s+(help|create|status|run|checkpoint|record-evidence|doctor)\b/;
		for (const [source] of GUIDES) assert.ok(!cmd.test(source));
		evidence("task-21-lit-loop-noun-vs-command.txt", "noun kept, command form absent\nSTATUS: PASS");
	});

	// --- G16.5 bounded edges ---
	test("bounded match honors line-edge boundaries", () => {
		assert.notEqual(findBoundedToken(`trailing ${SHORT_TOKEN_A}`, SHORT_TOKEN_A), null);
		assert.notEqual(findBoundedToken(`${SHORT_TOKEN_A} leading`, SHORT_TOKEN_A), null);
		assert.notEqual(findBoundedToken(SHORT_TOKEN_A, SHORT_TOKEN_A), null);
		evidence("task-21-bounded-edges.txt", "line-edge boundaries honored\nSTATUS: PASS");
	});

	// --- G16.6 evidence root guard (self-referential) ---
	test("evidence root is .litcodex / no historical evidence root in harness", () => {
		const harness = readFileSync(fileURLToPath(import.meta.url), "utf8");
		assert.ok(!harness.includes(`.${SHORT_TOKEN_A}/evidence/`), "no legacy evidence root in harness");
		const targets = [...harness.matchAll(/evidence\("([^"]+)"/g)].map((m) => m[1]);
		assert.ok(targets.length > 0);
		for (const t of targets) {
			assert.match(t, /^task-21-[a-z0-9-]+\.(txt|json)$/);
		}
		evidence("task-21-evidence-root.txt", `evidence targets=${targets.length}; all .litcodex\nSTATUS: PASS`);
	});
});

// GitHub-style heading slugs, so in-page anchors can be checked against the headings that exist.
function headingSlugs(source) {
	const slugs = new Set();
	const seen = new Map();
	let fenced = false;
	for (const line of source.split("\n")) {
		if (/^\s*```/.test(line)) {
			fenced = !fenced;
			continue;
		}
		const heading = fenced ? null : /^#{1,6}\s+(.+?)\s*$/.exec(line);
		if (!heading) continue;
		const base = heading[1]
			.replace(/<[^>]+>/g, "")
			.toLowerCase()
			.replace(/[^\p{L}\p{N}\p{M} _-]/gu, "")
			.replace(/ /g, "-");
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		slugs.add(count === 0 ? base : `${base}-${count}`);
	}
	return slugs;
}

describe("GitHub and npm README split", () => {
	const GITHUB_READMES = [
		[README_PATH, README],
		[README_KO_PATH, README_KO],
	];
	const NPM_READMES = [
		[PKG_README_PATH, PKG_README, "https://github.com/wjgoarxiv/litcodex#readme"],
		[PKG_README_KO_PATH, PKG_README_KO, "https://github.com/wjgoarxiv/litcodex/blob/main/README-Ko-KR.md"],
	];
	const GITHUB_PAGES = new Map([
		["https://github.com/wjgoarxiv/litcodex", README],
		["https://github.com/wjgoarxiv/litcodex/blob/main/README.md", README],
		["https://github.com/wjgoarxiv/litcodex/blob/main/README-Ko-KR.md", README_KO],
		...Object.values(DOC_PAGES)
			.flat()
			.map((rel) => [
				`https://github.com/wjgoarxiv/litcodex/blob/main/${rel}`,
				readFileSync(join(REPO_ROOT, rel), "utf8"),
			]),
	]);
	const targetsOf = (source) => [
		...Array.from(source.matchAll(/\]\(([^)\s]+)\)/g), (match) => match[1]),
		...Array.from(source.matchAll(/\b(?:src|srcset|href)="([^"]+)"/g), (match) => match[1]),
	];

	test("npm READMEs pin every packed asset to the package version and use no relative targets", () => {
		const pin = `https://cdn.jsdelivr.net/npm/${PKG_JSON.name}@${PKG_JSON.version}/`;
		assert.equal(`${pin}readme-assets`, NPM_CDN, "the test pin follows the package version");
		for (const [path, source, guide] of NPM_READMES) {
			const cdn = [...source.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/[^"')\s]+/g)].map((match) => match[0]);
			assert.ok(cdn.length > 0, `${path} loads packed assets`);
			for (const url of cdn) {
				assert.ok(url.startsWith(`${pin}readme-assets/`), `${path}: ${url} is pinned to ${PKG_JSON.version}`);
				assert.ok(
					existsSync(join(REPO_ROOT, "packages", "litcodex-ai", url.slice(pin.length))),
					`${path}: ${url} is packed`,
				);
			}
			for (const target of targetsOf(source)) {
				assert.match(target, /^(?:https:\/\/|#)/, `${path}: ${target} must be absolute or an in-page anchor`);
			}
			assert.ok(source.includes(`](${guide})`), `${path} links the full guide on GitHub`);
		}
	});

	test("GitHub READMEs load every asset from the repository by relative path", () => {
		for (const [path, source] of GITHUB_READMES) {
			assert.ok(!source.includes("cdn.jsdelivr.net"), `${path} renders before any publish`);
			for (const target of targetsOf(source)) {
				if (/^(?:[a-z]+:|#)/i.test(target)) continue;
				assert.ok(existsSync(resolve(dirname(path), target.split("#")[0])), `${path}: ${target} exists`);
			}
		}
	});

	test("automatic handoff snapshots appear on the handoff and reference pages and stay out of the npm package", () => {
		const names = ["auto-handoff-on", "auto-handoff-status-off", "auto-handoff-saved", "auto-handoff-doctor"];
		const dir = join(REPO_ROOT, "docs/assets/auto-handoff");
		const files = names.flatMap((name) => [`${name}-dark.webp`, `${name}-light.webp`]);
		assert.deepEqual(
			readdirSync(dir).sort(),
			[...files, "README.md"].sort(),
			"docs/assets/auto-handoff holds the snapshots and the media notes",
		);
		for (const file of files) {
			const bytes = readFileSync(join(dir, file));
			assert.equal(bytes.subarray(0, 4).toString("latin1"), "RIFF", `${file} is a WebP`);
			assert.equal(bytes.subarray(8, 12).toString("latin1"), "WEBP", `${file} is a WebP`);
			assert.ok(bytes.length <= 65_536, `${file} stays under 64 KiB`);
			for (const source of [AUTO_HANDOFF_DOC, AUTO_HANDOFF_DOC_KO]) {
				assert.ok(source.includes(`./assets/auto-handoff/${file}`), `handoff page shows ${file}`);
			}
		}
		for (const source of [AUTO_HANDOFF_DOC, AUTO_HANDOFF_DOC_KO]) {
			assert.ok(source.includes("./assets/auto-handoff/README.md"), "handoff page links the media notes");
		}
		// The reference pages show the three key moments; they and the READMEs send readers to the page for the rest.
		for (const [path, source] of [
			["docs/reference.md", REFERENCE],
			["docs/reference-Ko-KR.md", REFERENCE_KO],
		]) {
			for (const name of ["auto-handoff-on", "auto-handoff-status-off", "auto-handoff-saved"]) {
				for (const theme of ["dark", "light"]) {
					assert.ok(source.includes(`./assets/auto-handoff/${name}-${theme}.webp`), `${path} shows ${name}`);
				}
			}
			assert.ok(!source.includes("auto-handoff-doctor"), `${path} leaves the doctor picture to the page`);
			assert.ok(/\]\(\.\/auto-handoff(?:-Ko-KR)?\.md\)/.test(source), `${path} links the handoff page`);
		}
		for (const [path, source] of GITHUB_READMES)
			assert.ok(/\]\(\.\/docs\/auto-handoff(?:-Ko-KR)?\.md\)/.test(source), `${path} links the handoff page`);
		const packed = join(REPO_ROOT, "packages", "litcodex-ai", "readme-assets");
		for (const file of files) assert.ok(!existsSync(join(packed, file)), `${file} is not in the npm payload`);
		for (const [, source] of NPM_READMES)
			assert.ok(!source.includes("docs/assets/auto-handoff"), "npm cards carry no snapshots");
	});

	test("install, doctor, activation and loop snapshots appear in both install guides and stay out of the npm package", () => {
		const names = [
			"screen-install-questions",
			"screen-install-receipt",
			"screen-doctor",
			"screen-lit-ignited",
			"screen-loop",
		];
		const dir = join(REPO_ROOT, "docs/assets/screens");
		const files = names.flatMap((name) => [`${name}-dark.webp`, `${name}-light.webp`]);
		assert.deepEqual(
			readdirSync(dir).sort(),
			[...files, "README.md"].sort(),
			"docs/assets/screens holds the snapshots and the media notes",
		);
		for (const file of files) {
			const bytes = readFileSync(join(dir, file));
			assert.equal(bytes.subarray(0, 4).toString("latin1"), "RIFF", `${file} is a WebP`);
			assert.equal(bytes.subarray(8, 12).toString("latin1"), "WEBP", `${file} is a WebP`);
			assert.ok(bytes.length <= 65_536, `${file} stays under 64 KiB`);
			for (const source of [INSTALL_DOC, INSTALL_DOC_KO]) {
				assert.ok(source.includes(`./assets/screens/${file}`), `install guide shows ${file}`);
			}
		}
		for (const source of [INSTALL_DOC, INSTALL_DOC_KO]) {
			assert.ok(source.includes("./assets/screens/README.md"), "install guide links the media notes");
		}
		// The landing READMEs show the session film, an animated WebP, in the demo slot after the install section;
		// the Korean page plays its own copy with Korean lines.
		const films = new Map([
			[README_PATH, "demo.webp"],
			[README_KO_PATH, "demo-ko.webp"],
		]);
		for (const name of new Set(films.values())) {
			const film = readFileSync(join(REPO_ROOT, "docs/assets", name));
			assert.equal(film.subarray(0, 4).toString("latin1"), "RIFF", `${name} is a RIFF container`);
			assert.equal(film.subarray(8, 12).toString("latin1"), "WEBP", `${name} is a WebP`);
			assert.ok(film.includes(Buffer.from("ANIM")), `${name} is animated`);
			assert.ok(film.length <= 8 * 1024 * 1024, `${name} stays within 8 MiB (${film.length} bytes)`);
		}
		assert.ok(!existsSync(join(REPO_ROOT, "docs/assets/demo.gif")), "the old demo GIF is gone");
		for (const [path, source] of GITHUB_READMES) {
			const demo = source.split("\n").find((line) => line.includes("<!-- demo-gif -->"));
			assert.ok(demo, `${path} marks its demo slot`);
			assert.ok(
				demo.includes(`<img src="./docs/assets/${films.get(path)}" width="960" alt="`),
				`${path} demo plays ${films.get(path)}`,
			);
			assert.match(demo, /alt="[^"]{80,}"/u, `${path} demo shows the session film with a full alt text`);
			const caption = source
				.slice(source.indexOf(demo) + demo.length)
				.trimStart()
				.split("\n", 1)[0];
			assert.match(caption, /earlier release|예전 릴리스/, `${path} says that the film shows an earlier release`);
		}
		const packed = join(REPO_ROOT, "packages", "litcodex-ai", "readme-assets");
		for (const file of [...files, "demo.webp", "demo-ko.webp", "demo.gif"])
			assert.ok(!existsSync(join(packed, file)), `${file} is not in the npm payload`);
		for (const [, source] of NPM_READMES) {
			assert.ok(!source.includes("docs/assets/screens"), "npm cards carry no snapshots");
			assert.doesNotMatch(source, /demo\.(gif|webp)/u, "npm cards carry no demo film");
		}
	});

	test("the motion promo is embedded on both media pages, stays under its caps and out of the npm package", () => {
		const dir = join(REPO_ROOT, "docs/assets/promo");
		assert.deepEqual(
			readdirSync(dir).sort(),
			[
				"Pretendard-OFL.txt",
				"README.md",
				"promo-ko-poster.png",
				"promo-ko-preview.webp",
				"promo-ko-still.webp",
				"promo-ko.mp4",
				"promo-poster.png",
				"promo-preview.webp",
				"promo-still.webp",
				"promo.mp4",
				"source",
			].sort(),
			"docs/assets/promo holds both films, their stills, the font license, the notes and the source",
		);
		assert.deepEqual(readdirSync(join(dir, "source")).sort(), [
			"index-ko.html",
			"index.html",
			"treatment-ko.json",
			"treatment.json",
		]);
		for (const [prefix, [path, source]] of [
			["promo", [DOC_PAGES.media[0], MEDIA]],
			["promo-ko", [DOC_PAGES.media[1], MEDIA_KO]],
		]) {
			const film = readFileSync(join(dir, `${prefix}.mp4`));
			assert.equal(film.subarray(4, 8).toString("latin1"), "ftyp", `${prefix}.mp4 is an MP4`);
			assert.ok(film.length <= 8 * 1_048_576, `${prefix}.mp4 stays under 8 MiB`);
			const preview = readFileSync(join(dir, `${prefix}-preview.webp`));
			assert.equal(preview.subarray(8, 12).toString("latin1"), "WEBP");
			assert.ok(preview.includes(Buffer.from("ANIM")), `${prefix} preview is animated`);
			assert.ok(preview.length <= 2_621_440, `${prefix} preview stays under 2.5 MiB`);
			const still = readFileSync(join(dir, `${prefix}-still.webp`));
			assert.equal(still.subarray(8, 12).toString("latin1"), "WEBP");
			assert.ok(!still.includes(Buffer.from("ANIM")), `${prefix} reduced-motion still is not animated`);
			const poster = readFileSync(join(dir, `${prefix}-poster.png`));
			assert.equal(poster.readUInt32BE(16), 1920);
			assert.equal(poster.readUInt32BE(20), 1080);
			assert.ok(poster.length <= 1_048_576 && still.length <= 1_048_576, `${prefix} stills stay under 1 MiB`);
			assert.ok(
				source.includes(
					`<source media="(prefers-reduced-motion: reduce)" srcset="./assets/promo/${prefix}-still.webp" /><img src="./assets/promo/${prefix}-preview.webp"`,
				),
				`${path} shows its promo with a reduced-motion still first`,
			);
			assert.ok(source.includes(`](./assets/promo/${prefix}.mp4)`), `${path} links the MP4`);
			assert.ok(source.includes(`](./assets/promo/${prefix}-poster.png)`), `${path} links the poster`);
		}
		const packed = join(REPO_ROOT, "packages", "litcodex-ai", "readme-assets");
		for (const file of [
			"promo.mp4",
			"promo-preview.webp",
			"promo-poster.png",
			"promo-still.webp",
			"promo-ko.mp4",
			"promo-ko-preview.webp",
			"promo-ko-poster.png",
			"promo-ko-still.webp",
		]) {
			assert.ok(!existsSync(join(packed, file)), `${file} is not in the npm payload`);
		}
		for (const [, source] of NPM_READMES)
			assert.ok(!source.includes("docs/assets/promo"), "npm cards do not embed the promo");
	});

	test("the promo pages set all copy in Pretendard and keep Archivo out", () => {
		const dir = join(REPO_ROOT, "docs/assets/promo");
		for (const name of ["source/index.html", "source/index-ko.html"]) {
			const page = readFileSync(join(dir, name), "utf8");
			assert.match(page, /font-family:"Pretendard"/, `${name} sets its body in Pretendard`);
			assert.ok(!page.includes("Archivo"), `${name} does not use Archivo`);
		}
		for (const name of ["treatment.json", "treatment-ko.json"]) {
			const treatment = JSON.parse(readFileSync(join(dir, "source", name), "utf8"));
			assert.deepEqual(treatment.typePlan.faces, ["Pretendard", "MesloLGS NF"], `${name} lists its faces`);
		}
		const license = readFileSync(join(dir, "Pretendard-OFL.txt"), "utf8");
		assert.ok(license.includes("SIL Open Font License"), "the Pretendard license text is present");
	});

	test("npm READMEs are a short install card that shares the GitHub title and tagline", () => {
		for (const [[, npm], [, github], reference, installHeading] of [
			[NPM_READMES[0], GITHUB_READMES[0], REFERENCE, "## Install"],
			[NPM_READMES[1], GITHUB_READMES[1], REFERENCE_KO, "## 설치"],
		]) {
			for (const source of [npm, github]) {
				assert.equal(
					source.split("\n").find((line) => line.startsWith("# ")),
					"# LitCodex",
				);
				assert.ok(source.includes("\n**Keep the work lit.**\n"));
			}
			assert.equal(
				npm.split("\n").find((line) => line.startsWith("## ")),
				installHeading,
				"install is the first section",
			);
			assert.ok(
				npm.includes(`${installHeading}\n\n\`\`\`sh\n${RUN} install\n\`\`\`\n`),
				"the card opens with the install line",
			);
			assert.ok(npm.includes(`${RUN} --dry-run install`), "the card says how to look first");
			assert.ok(npm.includes(`${RUN} uninstall`), "the card says how to take it out");
			for (const row of npm.match(/^\|(?: -{3,} \|)+$/gm) ?? [])
				assert.equal(row.split("---").length - 1, 2, "a table on the card has two columns");
			// The guide on GitHub is the landing README plus its reference page.
			const ratio = npm.length / (github.length + reference.length);
			assert.ok(ratio > 0.15 && ratio < 0.5, `npm README is ${Math.round(ratio * 100)}% of the GitHub guide`);
		}
		assert.ok(PKG_JSON.files.includes("README.md") && PKG_JSON.files.includes("README-Ko-KR.md"));
	});

	test("every in-page and cross-page README anchor resolves to a heading", () => {
		for (const [path, source] of [...GITHUB_READMES, ...NPM_READMES]) {
			const own = headingSlugs(source);
			for (const target of targetsOf(source)) {
				const [page, anchor] = target.split("#");
				if (anchor === undefined || anchor === "readme") continue;
				const slugs = page === "" ? own : GITHUB_PAGES.has(page) ? headingSlugs(GITHUB_PAGES.get(page)) : null;
				if (slugs === null) continue;
				assert.ok(slugs.has(decodeURIComponent(anchor)), `${path}: dead anchor ${target}`);
			}
		}
		// Pages that link into the landing README or the moved docs pages must hit a real heading.
		for (const rel of [
			...Object.values(DOC_PAGES).flat(),
			"README.md",
			"README-Ko-KR.md",
			"docs/usage.md",
			"docs/usage-Ko-KR.md",
			"docs/privacy.md",
			"plugins/litcodex/components/lit-loop/README.md",
		]) {
			const path = join(REPO_ROOT, rel);
			const source = readFileSync(path, "utf8");
			for (const target of targetsOf(source)) {
				if (/^(?:[a-z]+:)/i.test(target)) continue;
				const [page, anchor] = target.split("#");
				const file = page === "" ? path : resolve(dirname(path), page);
				assert.ok(existsSync(file), `${rel}: unresolved ${target}`);
				if (anchor === undefined || !file.endsWith(".md")) continue;
				const slugs = headingSlugs(page === "" ? source : readFileSync(file, "utf8"));
				assert.ok(slugs.has(decodeURIComponent(anchor)), `${rel}: dead anchor ${target}`);
			}
		}
		const migration = readFileSync(join(REPO_ROOT, "docs/npm-migration.md"), "utf8");
		for (const [, anchor] of migration.matchAll(/\.\.\/README\.md#([^)\s]+)/g)) {
			assert.ok(headingSlugs(README).has(anchor), `docs/npm-migration.md: dead README anchor #${anchor}`);
		}
		for (const [, anchor] of migration.matchAll(/\.\/reference\.md#([^)\s]+)/g)) {
			assert.ok(headingSlugs(REFERENCE).has(anchor), `docs/npm-migration.md: dead reference anchor #${anchor}`);
		}
	});
});

describe("readme-audit cli", () => {
	test("missing file exits 2", () => {
		const r = runAuditCli([join(scratch, "nope.md")]);
		assert.equal(r.code, 2);
		assert.match(r.stderr, /cannot read README/i);
		evidence("task-21-missing-exit2.txt", `exit=${r.code}\nSTATUS: PASS`);
	});

	test("malformed contract exits 2", () => {
		// Point the CLI at a broken contract via env override.
		const badContract = join(scratch, "broken-contract.json");
		writeFileSync(badContract, "{broken");
		const r = runAuditCli([README_PATH], { env: { ...process.env, LITCODEX_README_CONTRACT: badContract } });
		assert.equal(r.code, 2);
		assert.match(r.stderr, /cannot load readme-contract\.json/i);
		evidence("task-21-malformed-contract.txt", `exit=${r.code}\nSTATUS: PASS`);
	});

	test("audit passes on the real README", () => {
		const r = runAuditCli([README_PATH]);
		assert.equal(r.code, 0, r.stdout + r.stderr);
		assert.match(r.stdout, /readme-audit: PASS/);
		evidence("task-21-audit-pass.txt", r.stdout.trim());
	});

	test("json report shape from cli", () => {
		const r = runAuditCli([README_PATH, "--json"]);
		assert.equal(r.code, 0);
		const report = JSON.parse(r.stdout.trim());
		assert.equal(report.ok, true);
		assert.deepEqual(report.offenders, []);
		assert.ok(Array.isArray(report.nonGatingClaims) && report.nonGatingClaims.length === 2);
	});

	test("audit cross-checks the per-package README", (t) => {
		// The per-package README is M03's published-package quickstart, not M16's deliverable.
		// M16 only cross-checks it (token + phrase clean) when it exists; absent => out of M16 scope.
		if (!existsSync(PKG_README_PATH)) {
			evidence("task-21-pkg-readme.txt", "per-package README not authored yet (M03 scope) — cross-check skipped");
			t.skip("packages/litcodex-ai/README.md not present (M03 deliverable)");
			return;
		}
		const r = runAuditCli([PKG_README_PATH, "--json"]);
		assert.equal(r.code === 0 || r.code === 1, true);
		const report = JSON.parse(r.stdout.trim());
		assert.deepEqual(
			report.offenders.filter((o) => o.kind === "forbidden-token" || o.kind === "forbidden-phrase"),
			[],
			"per-package README is token + phrase clean",
		);
		evidence("task-21-pkg-readme.txt", "per-package README token/phrase clean\nSTATUS: PASS");
	});
});
