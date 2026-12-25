# LitCodex 스킬

[README](../README-Ko-KR.md) · [English](./skills.md)

## 스킬 한눈에 보기

번들 스킬을 모두 모았습니다. 줄마다 시작하는 방법과 얻는 것을 적었고, 마지막 줄은 알아서 돌아가는 검사를 묶었습니다.

그중 열 개(`lit-pptx`, `lit-docx`, `lit-xlsx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `frontend-ui-ux`, `visual-qa`, `lit-typographic-motion`, `readme-studio`)는 이제 콘텐츠 스킬을 따로 모은 wjgoarxiv-skills에 있습니다. 표의 설명은 그 스킬을
`~/.codex/skills/`에 설치한 뒤의 모습입니다. 설치하기 전에는 같은 이름이 LitCodex의 짧은 스텁으로 가고, Codex가 y/n으로 한 번
물은 뒤 예라고 하면 설치하고 요청을 이어 갑니다.

<table>
<tr><th>이렇게 됩니다</th><th>스킬</th><th>얻는 것</th></tr>
<tr>
<td><img src="./assets/skills/lit-loop.webp" width="240" alt="요청에 lit만 붙이세요. 범위를 정하고 단계마다 확인하며 일하고, 확인하지 못한 것은 그대로 적어 둡니다." /></td>
<td><code>lit-loop</code><br /><sub><code>lit</code> · <code>$litcodex:lit-loop</code></sub></td>
<td>요청에 <code>lit</code>만 붙이세요. 범위를 정하고 단계마다 확인하며 일하고, 확인하지 못한 것은 그대로 적어 둡니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/litwork.webp" width="240" alt="처음부터 끝까지 꼼꼼한 구현이나 수정입니다. 실패하는 테스트 먼저, 그다음 실제 화면에서 증명합니다." /></td>
<td><code>litwork</code><br /><sub><code>litwork</code> · <code>$litcodex:litwork</code></sub></td>
<td>처음부터 끝까지 꼼꼼한 구현이나 수정입니다. 실패하는 테스트 먼저, 그다음 실제 화면에서 증명합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-plan.webp" width="240" alt=".litcodex/plans/에 번호 붙은 작업 목록을 만듭니다. 계획만 세웁니다." /></td>
<td><code>lit-plan</code><br /><sub><code>lit plan</code> · <code>$litcodex:lit-plan</code></sub></td>
<td><code>.litcodex/plans/</code>에 번호 붙은 작업 목록을 만듭니다. 계획만 세웁니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/start-approved-plan.webp" width="240" alt="승인된 계획을 다섯 관문으로 실행합니다. 끝에는 리뷰 다섯 개를 모두 통과해야 합니다." /></td>
<td>Start Work<br /><sub><code>lit start work &lt;approved-plan&gt;</code></sub></td>
<td>승인된 계획을 다섯 관문으로 실행합니다. 끝에는 리뷰 다섯 개를 모두 통과해야 합니다. 내가 직접 시작한 실행은 되돌리기 지점을 저장하고, 일하는 동안 아무것도 묻지 않으며, 푸시나 배포처럼 절대 대신 하면 안 되는 단계만 건너뜁니다. 건너뛴 단계는 프로젝트를 되돌리는 명령과 함께 끝 보고에 나옵니다. <code>litcodex config autonomy ask</code>를 쓰면 그런 단계를 보관해 두었다가 끝에 한 번에 답을 받습니다(<code>lit approve</code>, <code>lit approve x</code>, <code>lit deny</code>, 거부 없이 목록만 비우는 <code>lit clear</code>). 어느 쪽이든 모든 줄이 체크되고 <code>## Done when</code> 확인이 통과하면 스스로 끝납니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/review-work.webp" width="240" alt="Start Work 전에는 계획 검토, 뒤에는 작업 검토를 합니다. 검사 다섯 개가 따로 돌고 하나라도 통과하지 못하면 승인이 나지 않으며, 모드는 있는 것을 보고 고릅니다." /></td>
<td><code>review-work</code><br /><sub><code>lit review</code> · <code>$litcodex:review-work</code></sub></td>
<td>Start Work 전에는 계획 검토, 뒤에는 작업 검토를 합니다. 검사 다섯 개가 따로 돌고 하나라도 통과하지 못하면 승인이 나지 않으며, 모드는 있는 것을 보고 고릅니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/litgoal.webp" width="240" alt="눈으로 확인할 수 있는 기준을 단 목표 하나를 정해 lit-loop 상태에 보관하고, 루프와 Start Work가 그 기준을 향해 실행합니다. 세션이 바뀌어도 이어집니다." /></td>
<td><code>litgoal</code><br /><sub><code>lit goal</code> · <code>$litcodex:litgoal</code></sub></td>
<td>눈으로 확인할 수 있는 기준을 단 목표 하나를 정해 lit-loop 상태에 보관하고, 루프와 Start Work가 그 기준을 향해 실행합니다. 세션이 바뀌어도 이어집니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-handoff.webp" width="240" alt="handoff라고 치면 다음 세션이 읽고 이어갈 인수인계 파일이 생깁니다." /></td>
<td><code>lit-handoff</code><br /><sub><code>handoff</code> · <code>/lit-handoff</code></sub></td>
<td><code>handoff</code>라고 치면 다음 세션이 읽고 이어갈 인수인계 파일이 생깁니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/deep-interview.webp" width="240" alt="한 번에 한 질문씩 물어 만들 수 있을 만큼 분명하게 다듬습니다. Quick, Standard, Deep 중에서 목표를 고릅니다." /></td>
<td><code>deep-interview</code><br /><sub><code>deep-interview</code> · <code>$litcodex:deep-interview</code></sub></td>
<td>한 번에 한 질문씩 물어 만들 수 있을 만큼 분명하게 다듬습니다. Quick, Standard, Deep 중에서 목표를 고릅니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-brainstorm.webp" width="240" alt="서로 다른 선택지를 먼저 많이 내고, 고를 수 있도록 장단점이 붙은 짧은 목록으로 좁힙니다. 아이디어만 다루며 만들지는 않습니다." /></td>
<td><code>lit-brainstorm</code><br /><sub><code>lit brainstorm</code> · <code>$litcodex:lit-brainstorm</code></sub></td>
<td>서로 다른 선택지를 먼저 많이 내고, 고를 수 있도록 장단점이 붙은 짧은 목록으로 좁힙니다. 아이디어만 다루며 만들지는 않습니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/ultra-brainstorm.webp" width="240" alt="값싼 아이디어 에이전트를 몇 개 띄울지 묻고, 관점을 하나씩 주어 펼친 뒤 모으고 심사해 상위 10개를 보여 줍니다. 만들지는 않습니다." /></td>
<td><code>ultra-brainstorm</code><br /><sub><code>lit ultra-brainstorm</code> · <code>$litcodex:ultra-brainstorm</code></sub></td>
<td>값싼 아이디어 에이전트를 몇 개 띄울지 묻고, 관점을 하나씩 주어 펼친 뒤 모으고 심사해 상위 10개를 보여 줍니다. 만들지는 않습니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/litresearch.webp" width="240" alt="조사를 요청할 때만 움직입니다. 여러 갈래로 증거를 모아 출처와 함께 종합합니다." /></td>
<td><code>litresearch</code><br /><sub><code>lit research</code> · <code>$litcodex:litresearch</code></sub></td>
<td>조사를 요청할 때만 움직입니다. 여러 갈래로 증거를 모아 출처와 함께 종합합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-crucible.webp" width="240" alt="계획 전에 요구사항을 반박해 봅니다. 반박을 견딘 위험만 계획으로 넘어갑니다." /></td>
<td><code>lit-crucible</code><br /><sub><code>lit-crucible</code> · <code>$litcodex:lit-crucible</code></sub></td>
<td>계획 전에 요구사항을 반박해 봅니다. 반박을 견딘 위험만 계획으로 넘어갑니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-init.webp" width="240" alt="저장소에 실제로 있는 것을 근거로, 필요한 곳에만 짧은 AGENTS.md 안내를 만듭니다." /></td>
<td><code>lit-init</code><br /><sub><code>lit-init</code> · <code>$litcodex:lit-init</code></sub></td>
<td>저장소에 실제로 있는 것을 근거로, 필요한 곳에만 짧은 AGENTS.md 안내를 만듭니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-comprehend.webp" width="240" alt="에이전트가 쓴 작업을 이해하도록 돕는 설명 페이지입니다. 직관, 흐름 설명, 짧은 퀴즈 순서입니다." /></td>
<td><code>lit-comprehend</code><br /><sub><code>lit-comprehend</code> · <code>$litcodex:lit-comprehend</code></sub></td>
<td>에이전트가 쓴 작업을 이해하도록 돕는 설명 페이지입니다. 직관, 흐름 설명, 짧은 퀴즈 순서입니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-humanizer.webp" width="240" alt="딱딱한 AI 문장을 한국어나 영어로 다시 씁니다. 사실과 단서는 남기고 군더더기는 뺍니다." /></td>
<td><code>lit-humanizer</code><br /><sub><code>$litcodex:lit-humanizer</code></sub></td>
<td>딱딱한 AI 문장을 한국어나 영어로 다시 씁니다. 사실과 단서는 남기고 군더더기는 뺍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-diagram-drawer.webp" width="240" alt="슬라이드와 문서에 넣을 다이어그램을 편집 가능한 형태로 그리고, 검사한 뒤 PNG와 SVG로 내보냅니다." /></td>
<td><code>lit-diagram-drawer</code><br /><sub><code>$litcodex:lit-diagram-drawer</code></sub></td>
<td>슬라이드와 문서에 넣을 다이어그램을 편집 가능한 형태로 그리고, 검사한 뒤 PNG와 SVG로 내보냅니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-schematic.webp" width="240" alt="실제 장비를 축척에 맞게 그립니다. ISA 태그가 붙은 P&amp;ID와 PFD, 논문용 실험 장치 그림, 재질 색을 모두 입힌 아이소메트릭 컷어웨이를 QA 관문으로 검사해 SVG, PDF, 600 dpi PNG로 내보냅니다." /></td>
<td><code>lit-schematic</code><br /><sub><code>lit schematic</code> · <code>$litcodex:lit-schematic</code></sub></td>
<td>실제 장비를 축척에 맞게 그립니다. ISA 태그가 붙은 P&amp;ID와 PFD, 논문용 실험 장치 그림, 재질 색을 모두 입힌 아이소메트릭 컷어웨이를 QA 관문으로 검사해 SVG, PDF, 600 dpi PNG로 내보냅니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-hijack.webp" width="240" alt="게시물, 저장소, PDF의 기법을 내 스킬로 옮깁니다. 라이선스 확인, 원문 표현 없는 명세, 별도 구현, 전후 비교 증명까지 거칩니다." /></td>
<td><code>lit-hijack</code><br /><sub><code>lit hijack</code> · <code>$litcodex:lit-hijack</code></sub></td>
<td>다른 사람이 공개한 글, 게시물, 저장소, PDF에서 기법 하나를 내 스킬로 옮깁니다. 출처와 라이선스를 기록하고, 원문 표현이 없는 명세를 쓰고, 그 명세만으로 만든 뒤, 전후 비교 실행으로 확인합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-adhd.webp" width="240" alt="최근 Codex 세션 전체를 읽기 전용으로 한 번에 정리합니다. 각 세션의 요청, 나를 기다리는 것, 진행 게이지, 멈춘 작업, go로 실행할 다음 한 걸음을 보여줍니다." /></td>
<td><code>lit-adhd</code><br /><sub><code>lit now</code> · <code>lit adhd</code> · <code>$litcodex:lit-adhd</code></sub></td>
<td><code>lit now</code>는 이 세션의 상황과 지금 내가 할 일을 알려 주고, 새 세션에서는 최근 세션들을 모은 카드를 보여 줍니다. <code>lit adhd</code>가 그 카드이며, "나 어디까지 했지"에 최근 Codex 세션 전체를 건드리지 않고 답합니다. 세션마다 요청과 마지막 응답, 나를 기다리는 세션, 세션별·워크트리별 진행 게이지, 멈춘 작업, 그리고 <code>go</code>라고 입력해 시작하는 다음 한 걸음을 보여줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-pptx.webp" width="240" alt="lit으로 발표자료를 요청하면 내용에 맞는(또는 말씀하신 네오 브루탈리즘 같은) 디자인 방향 열세 가지 중 하나를 먼저 고르고, 고른 방향과 대안 두 가지를 밝힌 뒤 Pretendard로 빽빽하게 채운 편집 가능한 PowerPoint 파일과 원고 Markdown을 만듭니다. 배치, 제목 다양성, 채움을 검사하고 LibreOffice가 있으면 렌더링된 슬라이드도 확인합니다." /></td>
<td><code>lit-pptx</code><br /><sub><code>$litcodex:lit-pptx</code></sub></td>
<td><code>lit</code>으로 발표자료를 요청하면 내용에 맞는(또는 말씀하신 네오 브루탈리즘 같은) 디자인 방향 열세 가지 중 하나를 먼저 고르고, 고른 방향과 대안 두 가지를 밝힌 뒤 Pretendard로 빽빽하게 채운 편집 가능한 PowerPoint 파일과 원고 Markdown을 만듭니다. 배치, 제목 다양성, 채움을 검사하고 LibreOffice가 있으면 렌더링된 슬라이드도 확인합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-docx.webp" width="240" alt="lit으로 보고서를 요청하면 문서 방향 여섯 가지 중 하나를 고르고 대안 두 가지와 함께 밝힌 뒤, 절제된 인쇄물 품질의 Word 파일과 원고 Markdown을 만듭니다. 제목, 절제 규칙, LibreOffice가 있으면 렌더링된 페이지까지 검사합니다." /></td>
<td><code>lit-docx</code><br /><sub><code>$litcodex:lit-docx</code></sub></td>
<td><code>lit</code>으로 보고서를 요청하면 문서 방향 여섯 가지 중 하나를 고르고 대안 두 가지와 함께 밝힌 뒤, 절제된 인쇄물 품질의 Word 파일과 원고 Markdown을 만듭니다. 제목, 절제 규칙, LibreOffice가 있으면 렌더링된 페이지까지 검사합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-xlsx.webp" width="240" alt="lit으로 예산표나 재무 모델을 요청하면 시트를 먼저 설계하고, 숫자가 살아 있는 수식으로 계산되는 Excel 파일을 만든 뒤, LibreOffice로 다시 계산하고 수식을 점검하고 시트마다 PNG를 확인한 다음 넘겨줍니다." /></td>
<td><code>lit-xlsx</code><br /><sub><code>$litcodex:lit-xlsx</code></sub></td>
<td><code>lit</code>으로 예산표나 재무 모델을 요청하면 시트를 먼저 설계하고, 숫자가 살아 있는 수식으로 계산되는 Excel 파일을 만든 뒤, LibreOffice로 다시 계산하고 수식을 점검하고 시트마다 PNG를 확인한 다음 넘겨줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-fetch.webp" width="240" alt="보통 방법으로 부족할 때, 주소·DNS·본문 안전 검사를 거쳐 공개 페이지를 읽습니다." /></td>
<td><code>lit-fetch</code><br /><sub><code>$litcodex:lit-fetch</code></sub></td>
<td>보통 방법으로 부족할 때, 주소·DNS·본문 안전 검사를 거쳐 공개 페이지를 읽습니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-scientific-visualization.webp" width="240" alt="학술지 규격 그림을 벡터와 600 DPI로 내보냅니다. 그래프 종류는 데이터 성격에 맞춰 고릅니다." /></td>
<td><code>lit-scientific-visualization</code><br /><sub><code>lit-scientific-visualization</code> · <code>$litcodex:lit-scientific-visualization</code></sub></td>
<td>학술지 규격 그림을 벡터와 600 DPI로 내보냅니다. 그래프 종류는 데이터 성격에 맞춰 고릅니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-team.webp" width="240" alt="여러 작업자에게 겹치지 않는 몫을 나누고, 각자 증거와 함께 보고하게 합니다." /></td>
<td><code>lit-team</code><br /><sub><code>lit team</code> · <code>$litcodex:lit-team</code></sub></td>
<td><code>lit team &lt;목표&gt;</code>라고 쓰면 이 세션이 지휘합니다. 일을 나누고 서브에이전트, herdr 창 또는 worktree로 돌리고, 멈춘 멤버를 깨우고, 다시 검증한 보고 하나를 돌려줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/litcodex-doctor.webp" width="240" alt="업데이트나 설정 실패 뒤에 LitCodex와 Codex 설치 상태를 점검합니다." /></td>
<td><code>litcodex-doctor</code><br /><sub><code>$litcodex:litcodex-doctor</code></sub></td>
<td>업데이트나 설정 실패 뒤에 LitCodex와 Codex 설치 상태를 점검합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/litcodex-report-bug.webp" width="240" alt="LitCodex나 Codex의 버그 보고서를 출처와 함께 작성합니다." /></td>
<td><code>litcodex-report-bug</code><br /><sub><code>$litcodex:litcodex-report-bug</code></sub></td>
<td>LitCodex나 Codex의 버그 보고서를 출처와 함께 작성합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/litcodex-contribute-bug-fix.webp" width="240" alt="진단한 결함을 테스트가 붙은 수정 PR로 만듭니다." /></td>
<td><code>litcodex-contribute-bug-fix</code><br /><sub><code>$litcodex:litcodex-contribute-bug-fix</code></sub></td>
<td>진단한 결함을 테스트가 붙은 수정 PR로 만듭니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/coding-session-audit.webp" width="240" alt="지난 Codex 세션을 기록으로 읽고, 어디서 멈췄는지 보여줍니다." /></td>
<td><code>coding-session-audit</code><br /><sub><code>$litcodex:coding-session-audit</code></sub></td>
<td>지난 Codex 세션을 기록으로 읽고, 어디서 멈췄는지 보여줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/debugging.webp" width="240" alt="버그를 재현하고, 가설을 세 개 이상 세워 확인한 뒤, 확인된 원인만 고칩니다." /></td>
<td><code>debugging</code><br /><sub><code>$litcodex:debugging</code></sub></td>
<td>버그를 재현하고, 가설을 세 개 이상 세워 확인한 뒤, 확인된 원인만 고칩니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/refactor.webp" width="240" alt="동작을 테스트로 고정한 채 코드 구조를 바꿉니다. 단계마다 확인합니다." /></td>
<td><code>refactor</code><br /><sub><code>$litcodex:refactor</code></sub></td>
<td>동작을 테스트로 고정한 채 코드 구조를 바꿉니다. 단계마다 확인합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-code.webp" width="240" alt="엄격한 구현 규칙입니다. 테스트 먼저, 경계에서 타입 확인, 작은 파일." /></td>
<td><code>lit-code</code><br /><sub><code>$litcodex:lit-code</code></sub></td>
<td>엄격한 구현 규칙입니다. 테스트 먼저, 경계에서 타입 확인, 작은 파일.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-commit.webp" width="240" alt="변경을 저장소 스타일에 맞는 작은 커밋으로 나눕니다. 관계없는 작업은 건드리지 않습니다." /></td>
<td><code>lit-commit</code><br /><sub><code>$litcodex:lit-commit</code></sub></td>
<td>변경을 저장소 스타일에 맞는 작은 커밋으로 나눕니다. 관계없는 작업은 건드리지 않습니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lsp-setup.webp" width="240" alt="언어 서버 설정을 확인하고, 필요할 때 실제 진단 검사를 돌립니다." /></td>
<td><code>lsp-setup</code><br /><sub><code>$litcodex:lsp-setup</code></sub></td>
<td>언어 서버 설정을 확인하고, 필요할 때 실제 진단 검사를 돌립니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/readme-studio.webp" width="240" alt="사실에 맞는 README와 움직이는 커버를 만들고, 휴대폰과 데스크톱 폭, 라이트와 다크 모드에서 확인합니다." /></td>
<td><code>readme-studio</code><br /><sub><code>$litcodex:readme-studio</code></sub></td>
<td>사실에 맞는 README와 움직이는 커버를 만들고, 휴대폰과 데스크톱 폭, 라이트와 다크 모드에서 확인합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-typographic-motion.webp" width="240" alt="lit으로 영상을 요청하면 트리트먼트를 먼저 쓰고(하우스 스타일 4종), 영상 전에 스토리보드를 확인하고, 직접 만든 무대 페이지(피사체에 맞으면 3D)나 타입 엔진으로 영상을 만들고, 레이어드 스코어를 입힌 뒤 렌더링된 스틸을 보며 다듬습니다. README 커버는 3D 히어로까지 소리 없이 이음매 없이 도는 루프로 만들고, 인코딩된 파일로 검사합니다." /></td>
<td><code>lit-typographic-motion</code><br /><sub><code>$litcodex:lit-typographic-motion</code></sub></td>
<td><code>lit</code>으로 영상을 요청하면 트리트먼트를 먼저 쓰고, 직접 만든 무대 페이지나 타입 엔진으로 영상을 만들고, 사운드를 입힌 뒤 렌더링된 스틸을 보며 다듬습니다. README 커버는 소리 없이 이음매 없이 도는 루프로 만들고, 인코딩된 파일로 검사합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/structural-search.webp" width="240" alt="글자 대신 문법 구조로 코드를 찾고, 바꾸기 전에 결과를 미리 보여줍니다." /></td>
<td><code>structural-search</code><br /><sub><code>$litcodex:structural-search</code></sub></td>
<td>글자 대신 문법 구조로 코드를 찾고, 바꾸기 전에 결과를 미리 보여줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/visual-qa.webp" width="240" alt="실제 화면을 폭별로 확인해 결과를 정직하게 돌려줍니다. 막히면 무엇이 막았는지 정확히 알려줍니다." /></td>
<td><code>visual-qa</code><br /><sub><code>$litcodex:visual-qa</code></sub></td>
<td>실제 화면을 폭별로 확인해 결과를 정직하게 돌려줍니다. 막히면 무엇이 막았는지 정확히 알려줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/browser-drive.webp" width="240" alt="브라우저 드라이버를 먼저 확인한 뒤 실제 페이지를 조작합니다. 드라이버가 없으면 그렇다고 말합니다." /></td>
<td><code>browser-drive</code><br /><sub><code>browser-drive</code> · <code>$litcodex:browser-drive</code></sub></td>
<td>브라우저 드라이버를 먼저 확인한 뒤 실제 페이지를 조작합니다. 드라이버가 없으면 그렇다고 말합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/frontend-ui-ux.webp" width="240" alt="고정한 하우스 스타일과 토큰 전용 키트로 실제로 동작하는 화면을 만들고, 측정 프로브로 일곱 가지 보기를 렌더링합니다. 네 가지 폭, 다크 모드, 모션 줄이기, 200% 확대입니다." /></td>
<td><code>frontend-ui-ux</code><br /><sub><code>$litcodex:frontend-ui-ux</code></sub></td>
<td>고정한 하우스 스타일과 토큰 전용 키트로 실제로 동작하는 화면을 만들고, 측정 프로브로 일곱 가지 보기를 렌더링합니다. 네 가지 폭, 다크 모드, 모션 줄이기, 200% 확대입니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-burnoff.webp" width="240" alt="테스트로 동작을 먼저 묶어 두고, 변경분에 붙은 AI식 군더더기를 걷어냅니다." /></td>
<td><code>lit-burnoff</code><br /><sub><code>$litcodex:lit-burnoff</code></sub></td>
<td>테스트로 동작을 먼저 묶어 두고, 변경분에 붙은 AI식 군더더기를 걷어냅니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-burnoff-file.webp" width="240" alt="파일 하나만 정리합니다. 설명조 주석과 과한 방어 코드를 줄이고 중첩을 펴줍니다." /></td>
<td><code>lit-burnoff-file</code><br /><sub><code>$litcodex:lit-burnoff-file</code></sub></td>
<td>파일 하나만 정리합니다. 설명조 주석과 과한 방어 코드를 줄이고 중첩을 펴줍니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/wikify.webp" width="240" alt="검토를 거친 프로젝트 지식을 디스크에 두고, 나중 질문에 출처와 함께 답합니다." /></td>
<td><code>wikify</code><br /><sub><code>$litcodex:wikify</code></sub></td>
<td>검토를 거친 프로젝트 지식을 디스크에 두고, 나중 질문에 출처와 함께 답합니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/autoresearch.webp" width="240" alt="승인된 예산 안에서 실험을 반복합니다. 한 번에 하나만 바꾸고, 결과에 따라 남기거나 되돌립니다." /></td>
<td><code>autoresearch</code><br /><sub><code>$litcodex:autoresearch</code></sub></td>
<td>승인된 예산 안에서 실험을 반복합니다. 한 번에 하나만 바꾸고, 결과에 따라 남기거나 되돌립니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/autoconference.webp" width="240" alt="예산을 정한 연구 회의입니다. 연구자와 리뷰어가 따로 일하고, 종합에는 반대 의견도 남깁니다." /></td>
<td><code>autoconference</code><br /><sub><code>$litcodex:autoconference</code></sub></td>
<td>예산을 정한 연구 회의입니다. 연구자와 리뷰어가 따로 일하고, 종합에는 반대 의견도 남깁니다.</td>
</tr>
<tr>
<td><img src="./assets/skills/automatic-checks.webp" width="240" alt="알아서 돌아갑니다. 프롬프트마다 프로젝트 규칙을 넣고, 수정 뒤에는 LSP와 주석을 확인합니다." /></td>
<td><code>rules</code> · <code>lsp</code> · <code>comment-checker</code><br /><sub>자동 실행</sub></td>
<td>알아서 돌아갑니다. 프롬프트마다 프로젝트 규칙을 넣고, 수정 뒤에는 LSP와 주석을 확인합니다.</td>
</tr>
</table>

## 이름으로 스킬 고르기

`$litcodex:lit-fetch`처럼 `$litcodex:` 접두어를 붙인 이름으로 불러도 됩니다.

이름을 알아 두면 편한 스킬도 몇 가지 있습니다.

- **다이어그램.** 아키텍처, 워크플로, 시스템, 개념 다이어그램은 Codex skill picker에서 `lit-diagram-drawer`를
  고르세요. `lit`으로 다이어그램을 요청해도 이 스킬을 읽도록 안내합니다. 제품 화면과 측정 데이터 그래프는 각자
  전용 스킬이 있습니다.
- **장비 도면.** P&ID, PFD, 논문용 실험 장치 그림, 아이소메트릭 컷어웨이는 `lit schematic`을 쓰거나
  `lit-schematic`을 고르세요. 이런 요청을 담은 단독 `lit`도 이 스킬로 이어집니다. 공정의 실제 사실을 먼저 적고,
  자체 키트로 그린 뒤 QA 관문을 통과시켜 SVG, PDF, 600 dpi PNG로 내보냅니다.
- **기법 가져오기.** 다른 사람이 공개한 방법(X 게시물이나 아티클, 저장소, PDF, 블로그 글)을 내 스킬에 들이려면
  `lit hijack`을 쓰거나 `lit-hijack`을 고르세요. `lit` 뒤에 하이재킹이나 하이잭이라고 써도 됩니다. 출처마다 원본 위치와
  라이선스를 적고, 표현이 아니라 메커니즘만 가져오며, 명세가 원문과 겹치는 문장이 없는지 검사합니다. 구현은
  명세만 가진 새 에이전트 맥락에서 하고, 전후 비교 실행과 보고서로 마칩니다. 커밋은 대신 하지 않습니다.
- **스킬 여러 개를 한 번에.** 단독 `lit` 요청에는 스킬이 둘 이상 필요할 때가 많습니다. 그래프를 설명하는 짧은 영상에는
  영상 스킬과 그림 스킬이, 위험한 재설계에는 계획 전에 압력 시험이 필요합니다. 이제 훅이 요청 전체를 읽고 답의 첫머리에
  `Skill plan: 1 lit-loop (primary) → 2 …` 한 줄을 붙입니다. 주 스킬이 맨 앞이고, 함께 쓸 스킬은 최대 여덟 개까지 붙으며 빠진 스킬은 빠졌다고 적습니다. 설치하지 않은
  스킬은 설치 명령과 함께 한 번만 나오고, 읽기 전용 경로에는 무언가를 쓰는 스킬이 붙지 않습니다. `lit +viz +diagram <요청>`으로
  직접 고를 수도 있습니다. 턴이 끝나기 전에 Stop 훅이 계획한 스킬마다 읽었는지, 또는 `SKIP <skill>: <이유>` 줄로
  건너뛰었는지 한 번 묻습니다. 이 확인은 가벼운 알림이라서, 설치된 스킬 사본을 가리키는 도구 호출 하나면 읽은 것으로
  셉니다.
- **아이디어를 대량으로.** `lit ultra-brainstorm <주제>`(또는 `ultra-brainstorm <주제>`)는 먼저 하나만 묻습니다. 아이디어
  에이전트를 몇 개 띄울지(100개 권장)와 그 토큰 비용입니다. 에이전트마다 가장 싼 모델을 낮은 노력으로, 32개 관점 중 하나로
  돌려 아이디어를 최대 다섯 개 받습니다. 리듀서가 합치고, 심사자가 점수를 매기고 순위가 흔들리지 않는지 확인한 뒤, 상위 10개를
  `.litcodex/brainstorm/<주제>/`에 남깁니다. 만들지는 않습니다.
- **스스로 목표를 거는 계획.** `lit-plan` 계획은 `npm test` 같은 `## Done when` 확인으로 끝납니다. 계획을 승인하면 LitCodex가
  계획과 확인을 Codex `/goal` 한 줄로 바꾸고, `Approve plan and start work? (yes / yes goal / edit / no)`라고 묻고, 그 아래에 ``Goal for `yes goal`: /goal <조건>``
  줄을 붙입니다. 답하기 전에는 프로젝트의 어떤 명령도 실행하지 않습니다. 정확히 `yes`라고 하면 목표 없이 작업만 시작되고, 정확히 `yes goal`이라고 하면 작업이 시작되면서
  목표도 걸립니다. 작업을 시작할 수 없으면 목표도 걸지 않습니다. `lit cancel`은 LitCodex가 건 목표를 지우는 법을 알려 줍니다. 읽기 전용 스킬은 목표를 걸지 않습니다.
- **지금 어디쯤이고 내가 뭘 하면 되지.** `lit now`가 이 세션의 단계별 상황, 지금 하는 일, 내가 할 일을 알려 줍니다. 새 세션에서는
  아래의 카드를 보여 줍니다.
- **나 어디까지 했지.** 쉬었다 돌아오면 `lit adhd`(또는 `lit rewind`)가 "그래서 지금 뭘 하지?"에 여섯 줄 안팎으로
  답합니다. 지난번 본 뒤 바뀐 것, 할 일 하나와 정확한 입력, 이유와 안 하면 생기는 일, 나를 기다리는 다른 일 최대 두 개,
  읽지 못한 것이 나옵니다. 증거가 있는 완료만 세고, push나 배포는 언제나 질문으로만 나옵니다. 예전 `lit recap`은
  `lit adhd recap`이 됐고, 계획·HANDOFF·Start Work 실행 기록으로 그린 여정 지도(세션을 주면 그 세션 카드)를 보여 줍니다. `lit adhd 자세히`는 KPI 보드(끝남·진행 중·나를 기다림·남음 네 칸과 10칸 막대, 마일스톤,
  알림 최대 5개)를 보여 주고, 덧붙여 세션마다 요청, 나를 기다리는 것, `▉▉▉░░ 3/5` 같은 게이지(두 숫자를 모두 알 때만, 아니면 `12 steps · 4m · last: apply_patch` 같은
  확인된 사실을 말로), 멈춘 작업, 끝낸 일·지금·나중을 날짜와 함께 보여 주는 로드맵, 다음 한 걸음이 나옵니다.
  데스크톱 카드는 실행 중 무지개 모습으로 바뀌고, 쉬었다 돌아오면 카드와 세션 시작이 `lit adhd`를 조용히 권합니다. 2시간 안에 `go`라고 입력하면 그 걸음을 실행합니다. 루프 도중 곁가지 스킬을 시작했다면
  `lit continue`가 루프를 멈춘 단계와 개수 그대로 되살립니다. 아무것도 고치지 않으며, 묻는 Start Work가
  보류한 단계를 한꺼번에 정리하는 `lit approve`와 `lit deny`(둘 다 선택)와 `lit cancel`은 직접 입력해야 합니다.
- **Word와 PowerPoint.** 보고서·기획서는 `lit-docx`, 발표자료는 `lit-pptx`를 고릅니다. `lit`으로 둘 중 하나를
  요청하면 맞는 스킬을 알아서 읽고, 둘 다 요청하면 둘 다 씁니다. 두 스킬은 만들기 전에 자료를 읽고 이것이 어떤
  덱이나 문서인지부터 정합니다. 숫자 위주의 실적 보고인지, 발표용 피치인지, 강의인지, 읽히는 한국어 보고서형
  덱인지, 또는 보고서, 한 장짜리 안내문, 제안서, 절차서인지를 봅니다. 그러고는 고른 디자인 방향과 함께 검토한
  대안 두 가지를 밝히고, 질문 없이 바로 만듭니다. 발표자료는 Ledger, Signal, Atlas, Chalk, Paper, Gazette,
  Studio, Night, Computational Brutalism, Neo-Brutalism, Bauhaus, Riso, Newsroom 열세 방향이 있고, 방향마다 색과
  제목 처리와 레이아웃이 다르지만 모두 같은 슬라이드 격자를 쓰므로 어떤 방향을 골라도 제목은 같은 자리에 놓입니다.
  슬라이드마다 요점을 받치는 사실을 아래쪽까지 채워 넣습니다. "덱 10장, 네오 브루탈리즘 스타일로" 같은 요청도
  완성 덱 요청으로 읽어 그 방향을 고릅니다. 제목은 주제를 이름으로 붙이고 주장은 본문 첫 줄에 두며, 숫자는 잰 그대로 씁니다.
  문서는 Report, Brief, Manual, Proposal, Memo, Journal 여섯 방향이 있고, 첫 쪽에 무엇이 오는지, 요약을 어떻게
  쓰는지, 절에 번호를 붙이는지 같은 구조가 서로 다릅니다. 모두 연구기관 보고서처럼 검은 제목, 칸을 칠하지 않은
  표, 많아야 한 가지 강조색으로 인쇄되고, 한국어 문서는 날짜·표 캡션·단위·줄바꿈을 한국어 관례대로 씁니다.
  어느 쪽이든 편집 가능한 Markdown 원본이 DOCX/PPTX 옆에 남고, 다른 방향을 원하면 결과를 보고 말하면 됩니다. 두 스킬은 wjgoarxiv-skills로 옮겨 가면서 고정 버전 도구도
  함께 가져갔고, LitCodex는 더 이상 그 도구를 준비하지 않습니다. LibreOffice·pandoc·XeLaTeX처럼 선택적으로 쓰는 도구가
  있는지는 설치한 스킬의 doctor 명령이 알려 줍니다.
- **글 다듬기.** 영어·한국어 글은 `lit-humanizer`를 고르세요. 파일에 쓰기 직전에 훅이 누가 봐도 초안 티가 나는
  표현 몇 가지는 막고, 애매한 것은 막지 않고 짚어만 줍니다. Office·PDF 파일은 호스트가 텍스트를 꺼낼 수 있으면
  만들어진 직후에 확인합니다.

## 이름이 바뀐 스킬

전체 스킬은 Codex skill picker에서 볼 수 있습니다. 이름이 바뀐 스킬은 한 릴리스 동안 예전 이름으로도 불러집니다.
[이름 전환 정책](./usage-Ko-KR.md#스킬-이름-전환)과 [CHANGELOG.md](../CHANGELOG.md)를 참고하세요.
