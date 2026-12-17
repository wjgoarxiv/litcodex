import { describe, expect, it } from "vitest";
import { naturalCompanions } from "./skill-plan.js";

describe("X14: a refused, existing or only-asked-about deliverable is not run as a skill", () => {
	it("1. must never: `PPT 말고 워드 보고서로` routes Word, never slides", () => {
		const routes = naturalCompanions("lit PPT 말고 워드 보고서로 정리해줘");
		expect(routes).not.toContain("lit-pptx");
		expect(routes).toContain("lit-docx");
	});

	it("2. `no slides, just a summary` starts no slides skill", () => {
		expect(naturalCompanions("lit no slides, just write a summary")).not.toContain("lit-pptx");
		expect(naturalCompanions("lit write the summary without a deck")).not.toContain("lit-pptx");
		expect(naturalCompanions("lit 슬라이드 빼고 요약만 작성해줘")).not.toContain("lit-pptx");
	});

	it("3. a deliverable that already exists is the material, not the request", () => {
		expect(naturalCompanions("lit 예전에 만든 발표자료 내용 요약해서 작성해줘")).not.toContain("lit-pptx");
		expect(naturalCompanions("lit summarize the deck I made last week and write notes")).not.toContain("lit-pptx");
		expect(naturalCompanions("lit 기존 보고서 읽고 테스트 작성해줘")).not.toContain("lit-docx");
	});

	it("4. a question about ability is answered, not built", () => {
		expect(naturalCompanions("lit 피피티 만들 수 있어?")).toEqual([]);
		expect(naturalCompanions("lit can you make slides?")).toEqual([]);
	});

	it("5. a plain request still routes", () => {
		expect(naturalCompanions("lit make a 12-slide keynote")).toContain("lit-pptx");
		expect(naturalCompanions("lit 발표자료 10장 만들어줘")).toContain("lit-pptx");
	});
});

describe("Y05: the bare word 보고서 does not pick Word", () => {
	it("보고서 as a container or with no document-making verb is not Word", () => {
		expect(naturalCompanions("lit 보고서에 그래프 넣어줘")).not.toContain("lit-docx");
		expect(naturalCompanions("lit add the chart to the 보고서")).not.toContain("lit-docx");
		expect(naturalCompanions("lit 보고서 봐줘")).not.toContain("lit-docx");
	});

	it("보고서 with a making verb is still Word", () => {
		expect(naturalCompanions("lit 3분기 실적 보고서 작성해줘")).toContain("lit-docx");
		expect(naturalCompanions("lit make the 보고서")).toContain("lit-docx");
	});
});
