<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. 위쪽에는 LitCodex의 hud 카드가 단계 지도, 작업 줄, 레인과 함께 있고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 CODEX가 켜지고, 아래에서는 litcodex hud 셸 프롬프트가 기다립니다." /></picture></p>

# LitCodex

**Keep the work lit.**

LitCodex는 Codex CLI에 붙이는 추가 기능입니다. 요청 앞에 `lit`을 붙이면 Codex가 자기가 한 일을 직접 테스트하고, 무엇을
확인했고 무엇은 확인하지 못했는지 알려 줍니다. 어디까지 왔는지는 두 번째 터미널 창의 카드에서 실시간으로 볼 수 있습니다.

## 설치

```sh
npx @litfamily/litcodex@latest install
```

아무 터미널에서나 한 번만 실행하세요. Codex CLI와 Node.js 22 이상이 있어야 합니다.

- **먼저 살펴보기:** `npx @litfamily/litcodex@latest --dry-run install`은 할 일을 모두 보여 주기만 하고, 아무것도 쓰지 않습니다.
- **다시 빼기:** `npx @litfamily/litcodex@latest uninstall`은 LitCodex가 Codex에 넣은 것을 지웁니다.

**그다음 할 일:**

1. 설치기의 질문에 답합니다. 일을 이끌 모델, 거들 모델, 답변 말투, 인계 메모를 남길 시점을 묻습니다. Enter를 누르면 표시된
   답으로 넘어갑니다. 마지막 카드에서 확인하기 전에는 아무것도 쓰지 않습니다. 그 뒤에 짧은 질문이 몇 개 더 나옵니다.
   - 전역 `AGENTS.md`에 넣는 짧은 LitFamily 구역과 Codex 푸터의 작은 카드는 Enter가 예입니다.
   - 커밋에 AI 표기를 넣지 말라고 Codex에 부탁하는 줄, 추가 스킬 묶음, Tern 터미널용 카드는 Enter가 **아니요**입니다. Tern용
     카드는 컴퓨터에 Tern이 있을 때만 묻습니다.
   - 아이콘 글꼴이 하나도 없으면 작은 글꼴을 묻지 않고 넣습니다(macOS와 Linux).
2. Codex를 다시 시작하고, Codex가 물으면 LitCodex 훅을 승인합니다. 훅은 LitCodex가 Codex 안에서 일할 때 쓰는 작은
   프로그램입니다. 승인하기 전에는 `lit`을 써도 아무 일도 일어나지 않습니다.
3. 프로젝트를 열고 다음 요청 앞에 `lit`을 붙여 보세요.

[설치기 화면 전부](./docs/install-Ko-KR.md#설치부터-첫-작업까지-보이는-화면) ·
[`~/.codex/config.toml`의 항목까지, 설치기가 쓰는 곳](./docs/reference-Ko-KR.md#설치기가-쓰는-곳)

붙여 넣는 명령은 `npx`로 시작하므로 바로 쓸 수 있습니다. 이 페이지에서 짧게 `litcodex`라고 쓴 곳에는
`npx @litfamily/litcodex@latest`를 넣으세요. 짧은 이름을 그대로 쓰고 싶다면 `npm install -g @litfamily/litcodex`를 실행한 다음
`litcodex install`을 한 번 실행하면 됩니다.

코딩 에이전트에게 맡겨도 됩니다. 아래 프롬프트를 붙여 넣으면 무엇이 바뀌는지 먼저 보여 주고, 좋다고 답할 때까지 기다립니다.

<details>
<summary>코딩 에이전트용 설치 프롬프트</summary>

```text
이 컴퓨터에 Codex CLI용 플러그인 LitCodex를 설치해 줘. 아래 순서를 그대로 따라 줘. 같은 순서를
npx --yes @litfamily/litcodex@latest install --agent 로도 볼 수 있어.

먼저 Node.js 22 이상과 Codex CLI가 설치되어 있는지 확인해 (node --version, codex --version).
하나라도 없으면 멈추고 무엇을 설치해야 하는지 알려 줘.

1. 미리 보기. 아무것도 쓰지 않는 아래 명령을 실행하고 무엇이 바뀌는지 보여 줘:
   npx --yes @litfamily/litcodex@latest install --dry-run --yes --sunset-footer
2. 아래 질문을 하나씩 물어보거나, 전부 기본값으로 둘지 물어봐 (기본값은 "예"):
   - 리드 모델: 어떤 모델이 계획하고 검토할까? 기본값: gpt-6.3-astra · xhigh.
     다른 답: --model <id> --effort <effort>.
   - 도우미 모델: 도우미 에이전트는 어떤 모델을 쓸까? 기본값: gpt-6-luna · max.
     다른 답: --subagent-model <id> --subagent-effort <effort>.
   - 출력 스타일: 답변을 어떤 말투로 쓸까? 기본값: 지금 스타일 그대로.
     다른 답: --style off|asd-ste100|asd-ste100-ko|eli5|eli5-ko.
   - 자동 핸드오프: 컨텍스트가 몇 퍼센트 찼을 때 LIT이 핸드오프 노트를 쓸까? 기본값: 40.
     다른 답: --auto-handoff <percent|off>. 모든 프로젝트에 적용돼.
   - 설치를 시작할까? 기본값: 예. 3번에서 내가 하는 허락이 이 답이야.
   - LitFamily 블록: 전역 AGENTS.md에 짧은 블록을 넣을까? 기본값: 예. 다른 답: --no-agent-file.
     이 플래그는 한 번만 통하니 미리 보기와 아래 모든 설치 명령에 계속 붙여 줘.
   - AI 표기 금지 줄: 모델에게 AI 표기를 넣지 말라고 부탁할까? 기본값: 아니오. 나중에 내가
     npx --yes @litfamily/litcodex@latest config attribution off 로 고를 수 있어.
   - LIT 노을 푸터: Codex 푸터에 움직이는 노을을 띄울까? 기본값: 예 (--sunset-footer).
     다른 답: --sunset-footer를 빼 줘.
   - 확장 묶음: 발표자료, 문서, 엑셀, 그림, 웹 화면, 커버와 영상, 3D 장면을 만드는 스킬 17개를
     github.com/wjgoarxiv/wjgoarxiv-skills에서 가져와 더할까? 기본값: 아니오. 답이 없거나 전부 기본값으로
     두면 아니오야. 아무것도 설치하지 말고 이 묶음 얘기는 더 하지 마. 분명한 "예"일 때만 7번에서 더해.
     설치 명령의 --yes는 이 "예"가 아니야.
   config.toml에 모델이 이미 적혀 있으면 그대로 두고, --reconfigure를 붙이면 여기서 고른 모델로 바꿔.
   아이콘 글꼴: SymbolsNerdFontMono-Regular.ttf를 Mac은 ~/Library/Fonts, Linux는 ~/.local/share/fonts에
   넣어 (XDG_DATA_HOME이 있으면 그 아래). 설치와 업데이트는 묻지 않고, 이 컴퓨터에 아이콘 글꼴이 없을 때만
   넣어. Windows에는 넣지 않아 (Windows Terminal과 VS Code가 둥근 끝을 직접 그려). 내려받기가 실패하면 ICON_FONT 줄
   하나만 출력하고 설치는 그대로 끝나.
   화면: Codex 푸터의 LIT 노을은 기본으로 꺼져 있고 Codex 0.172 이상이 필요해.
   --sunset-footer가 켜 줘.
   권한: --permission-mode <mode>는 그 모드에 맞는 Codex 플래그만 출력하고 Codex 설정은 쓰지 않아.
   내가 고른 플래그는 미리 보기와 아래 모든 설치 명령에 붙이고, 이후에도 빼지 마.
3. 내 허락을 기다려. 이 패키지만 쓰고 다른 출처는 더하지 마. 다만 내가 분명히 "예"라고 한 확장 묶음은
   7번에서 더해. 훅 승인, 신뢰, 로그인을 나 대신 하지 마.
4. 설치:
   npx --yes @litfamily/litcodex@latest install --yes --sunset-footer
5. 업데이트를 부탁받으면 같은 플래그로 설치 명령을 다시 실행해. 내가 푸터를 꺼 두었다면
   --sunset-footer는 빼 줘.
6. 확인:
   npx --yes @litfamily/litcodex@latest doctor
   "All checks passed."가 나와야 해. 설치 출력에는 ROUND_ENDS: 로 시작하는 줄이 있어야 해.
   실패한 단계가 있으면 그 줄을 보여 주고 멈춰.
7. 확장 묶음. 2번에서 내가 분명히 "예"라고 했고 4번 설치가 끝난 뒤에만 아래 명령을 실행해. git과 네트워크가
   필요하고, 아무것도 묻지 않고, 더한 스킬마다 한 줄씩 출력해. 멈추면 그 줄을 보여 주고 멈춰. 3D 장면을
   그리려면 Blender가 필요한데 이 묶음은 Blender를 설치하지 않아. "예"가 없으면 이 단계는 건너뛰어:
   npx --yes @litfamily/litcodex@latest extensions install --all --yes
8. 둥근 끝. 이것을 보여 주고 양쪽 끝이 둥근지 물어봐 (설치가 아이콘 글꼴을 알아서 넣으니 고를 것은 없어):  LIT 
   - 둥글면: 더 할 일은 없어.
   - 네모로 보이면: 글꼴을 넣기 전에 터미널이 열려 있었을 수 있으니 내가 터미널을 다시 시작해. 그래도 네모면
     내가 온전한 Nerd Font를 터미널 글꼴로 고르거나 Symbols Nerd Font Mono를 대체 글꼴로 더하면 돼.
     Terminal.app에는 대체 글꼴 설정이 없으니 온전한 Nerd Font가 필요해. 둥근 끝을 끄려면
     LITCODEX_HUD_GLYPHS=square로 설정해.
   - SSH나 휴대폰이면: 그대로 둬.
9. 나만 할 수 있는 일을 알려 줘: 플러그인과 푸터를 불러오도록 Codex를 다시 시작하기, Codex가 검토해
   달라고 하면 LitCodex 훅을 승인하기, Codex에 로그인하기, Codex가 물으면 프로젝트 폴더나 Git 저장소를
   신뢰하기.
```

</details>

<p>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/v/@litfamily/litcodex?color=FF6337&label=npm" alt="npm 버전" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/dm/@litfamily/litcodex?color=FF6337" alt="월간 npm 다운로드" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/npm/l/@litfamily/litcodex?color=A3E635" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litcodex/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litcodex?color=A3E635" alt="GitHub 스타" /></a>
</p>

<p><a href="#설치">설치</a> · <a href="#이런-화면을-봅니다">화면 보기</a> · <a href="#빠른-시작">빠른 시작</a> · <a href="./docs/skills-Ko-KR.md">스킬</a> · <a href="./docs/reference-Ko-KR.md">참고 문서</a> · <a href="./README.md">English</a></p>

## 이런 화면을 봅니다

**쓰기 전에는** Codex에게 CSV에서 따옴표 안의 쉼표를 지켜 달라고 하면 코드를 쓰고 끝났다고 말합니다. 다음 날 보니 테스트는 한 번도
돌지 않았습니다.

**`lit`을 붙이면** 같은 요청이 이렇게 달라집니다. LitCodex가 먼저 답하면서 어떤 방식으로 일할지 알려 줍니다. 진행 중인 계획이
있으면 어디까지 왔는지도 보여 줍니다. 아래는 다섯 단계 중 두 단계를 마친 계획입니다.

<p align="center"><img src="./docs/assets/gallery/activation.webp" width="665" alt="lit loop make the CSV parser keep commas inside quoted fields를 입력한 뒤의 화면. LIT 마크와 LIT IGNITED · lit-loop 줄, interview와 plan에 체크되고 work 2/5가 켜진 단계 지도, 그 아래에 계획의 줄이 있다." /></p>

프로젝트에 테스트 명령이 있으면 "테스트가 통과하고 이 일이 끝나는 것"을 목표로 삼을지 LitCodex가 먼저 묻습니다. `yes`나 `no`로
답하면 됩니다. 그다음 Codex는 실패하는 테스트를 쓰고, 코드를 고치고, 테스트를 다시 돌립니다.

두 번째 터미널 창에서는 LIT 카드가 작업을 따라갑니다. 지금 단계, 다음 할 일, Codex 옆에서 일하는 도우미(카드에는 lanes로
나옵니다)를 볼 수 있습니다.

<p align="center"><img src="./docs/assets/app-card/hud-lanes.webp" width="820" alt="어두운 터미널에 뜬 litcodex hud. 둥근 네온 테두리 위쪽에 LIT · lit-loop와 WORK가 있고, 안에는 interview, plan, work 2/5, review, done 단계 지도와 작업 게이지, 도우미 셋, 바다 위로 지는 해가 있다. 아래 테두리에는 ctx 24%, 5h 22%, 1w 54%, git main과 프로젝트 폴더가 적혀 있다." /></p>

요청 하나가 처음부터 끝까지 처리되는 모습입니다.

<p align="center"><img src="./docs/assets/demo-ko.webp" width="960" alt="Codex CLI에서 LitCodex로 요청 하나를 처리하는 무음 반복 영상이며, 일곱 단계마다 자막이 붙습니다. 프롬프트 &quot;lit --shout 플래그가 대문자로 출력되게 고치고, 테스트도 같이 만들어 줘&quot;를 보내면 훅이 LIT 마크와 LIT IGNITED · lit-loop를 찍고, 입력창 아래의 LIT 푸터가 work, review, done 지도를 시작합니다. litcodex loop create가 확인할 기준 하나를 정하면 푸터가 work 0/1로 셉니다. 새 npm test가 먼저 실패하고 고친 뒤에 통과하며, node greet.js --shout Ada가 HELLO, ADA!를 출력합니다. 증거와 체크포인트를 남기면 작은 노을 옆의 푸터가 초록색 lit-loop done ✓로 바뀝니다." /></p> <!-- demo-gif -->

<p align="center"><sub>영상은 예전 릴리스에서 만들었습니다. LIT가 찍는 글과 푸터의 카드는 LitCodex가 직접 만든 출력이고, 그 주변의 Codex 채팅 화면은 다시 그린 것입니다. 이 페이지의 그림은 모두 지어낸 프로젝트에서 얻었습니다.</sub></p>

## 빠른 시작

프로젝트에서 Codex를 열고 평소처럼 부탁하세요. 앞이나 끝에 `lit`만 붙이면 됩니다.

```text
lit CSV에서 따옴표 안의 쉼표를 지켜 줘
```

답은 `🔥 LIT IGNITED · lit-loop 🔥`로 시작해 짧은 보고로 끝납니다. 대부분은 이것으로 충분합니다. 알아 두면 좋은 말이 몇 가지
더 있습니다.

| 입력 | 얻는 것 |
| --- | --- |
| `lit plan <할 일>` | 글로 쓴 계획. `yes`라고 답하기 전에는 아무것도 고치지 않습니다 |
| `lit review` | 다섯 갈래로 살펴본 검토. 문제부터 알려 줍니다 |
| `lit research <질문>` | 출처가 달린 답 |
| `handoff` | 결정한 것과 다음 할 일을 적은 파일 |
| `lit now` | 끝난 일, 돌아가는 일, 지금 내가 할 일 |
| `lit cancel` | 돌아가는 작업이 멈춥니다 |

`lit`을 붙이지 않으면 Codex는 평소처럼 일합니다. LitCodex의 짧은 기본 규칙과 위험한 명령을 막는 장치만 켜져 있습니다. 예외는 두
가지입니다. `이제 뭐 하면 돼?`처럼 지금 상황만 묻는 말에는 `lit now`와 같은 답이 나오고, 설치해 둔 확장에 맞는 요청이면 Codex에
그 스킬을 귀띔합니다.

[입력할 수 있는 말 전부](./docs/reference-Ko-KR.md#codex-작성창에서) · [모든 명령과 설정](./docs/reference-Ko-KR.md#cli-명령어)

## 이런 점이 좋습니다

### 두 번째 창에서 지켜봅니다

Codex에게 긴 일을 맡기고 다른 일을 하다 보면 궁금한 것은 하나입니다. 아직 일하는 중일까요, 내 답을 기다리는 중일까요? 터미널 창을
하나 더 열고 아무 폴더에서나 이렇게 실행하세요.

```sh
npx @litfamily/litcodex@latest hud
```

카드는 LIT가 가장 최근에 움직인 Codex 세션을 찾아 따라갑니다. 다른 세션에서 일하면 그리로 옮겨 갑니다. 지금 단계, 다음 할 일,
도우미, 컨텍스트가 얼마나 찼는지가 나옵니다. Codex가 내 답을 기다리면 테두리가 호박색으로 바뀌고 `YOUR TURN`이 뜹니다.

<p align="center"><img src="./docs/assets/gallery/hud-turn.webp" width="820" alt="Codex가 답을 기다리는 동안의 카드. 호박색 테두리 모서리에 YOUR TURN이 있고, interview와 plan에 체크되어 있으며 work 2/5, 다음 할 일 Handle escaped quotes inside a quoted field, 호박색 해가 있다." /></p>

카드는 읽기만 하므로 아무 때나 Ctrl-C로 닫아도 됩니다. 테두리가 있는 카드는 배경이 어둡고 색을 온전히 쓰는, 너비 40칸 이상의
터미널에서 나옵니다. 다른 곳에서는 같은 내용이 글 몇 줄로 나옵니다. macOS에서 확인했고, Linux와 Windows의 터미널은 아직 확인하지
못했습니다.

카드를 다른 곳에 둘 수도 있습니다.

- **Codex 푸터에** 작은 카드로. 설치기가 켤지 묻고, 나중에는 `litcodex sunset on`으로 켭니다. Codex 0.172 이상이 필요합니다.
- **같은 창에서 Codex 아래에.** `litcodex run`은 Codex를 시작하고 그 아래에 카드를 둡니다.
- **Codex 데스크톱 앱에** 대화 속 카드로. 앱의 MCP Apps 기능이 켜져 있어야 하는데, OpenAI는 이 기능을 아직 개발 중이라고 밝히고
  있습니다.

[자리마다 켜는 법](./docs/reference-Ko-KR.md#lit-카드-보기)

### 자리를 비워도 이어집니다

`lit plan <할 일>`을 입력하고, 계획을 읽은 뒤 `yes`라고 답하세요. LitCodex가 프로젝트 파일의 사본을 저장하고, Codex가 계획을 한 줄씩
처리합니다. 그동안 LitCodex는 아무것도 묻지 않습니다. 푸시, 배포, 태그, 버전 올리기, 비밀 정보 읽기, 프로젝트 밖에 쓰기는 하지 못하게
막습니다. 그런 단계는 건너뛰고 따로 적어 둡니다.

끝나면 보고서 하나가 나옵니다. 끝낸 것, 막힌 것과 그 이유, 건너뛴 것, 파일을 되돌리는 명령이 들어 있습니다. 결과가 마음에 들지
않으면 그 명령을 터미널에 붙여 넣으세요.

<p align="center"><img src="./docs/assets/gallery/end-report.webp" width="820" alt="묻지 않는 실행의 마지막 보고서. csv-export가 스스로 끝났고 답을 기다리는 것이 없다. 다섯 줄 중 네 줄을 끝냈고, 4번 Upload the sample file은 저장소 비밀번호가 필요해 막혔고, git push origin main은 건너뛰었으며, --exact 선택지와 함께 되돌리는 명령이 있다. 줄은 바꿈했고 경로는 줄였다." /></p>

자리를 비우기 전에 세 가지를 알아 두세요. Codex가 원래 묻는 권한 질문은 그대로 나오고, 그 질문에 답할 때까지 작업이 멈춰 있을 수
있습니다. 사본을 저장하려면 Git이 필요합니다. Git이 없으면 위험할 수 있는 단계를 모아 두었다가 끝에 한 번 묻습니다. 커밋은 계획에
`Run charter: commit on <branch> in <repo>` 줄이 있을 때만 합니다. [긴 작업이 움직이는 방식](./docs/reference-Ko-KR.md#계획을-끝까지-맡기기)

### 오늘 멈추고 내일 이어 갑니다

멈추기 전에 `handoff`만 따로 보내세요. Codex가 결정한 것과 다음 할 일을 파일에 적고 어디에 두었는지 알려 줍니다. 다음 세션에서 그 파일을
읽어 달라고 하면 프로젝트를 처음부터 설명하지 않아도 됩니다. 흐름을 놓쳤다면 `lit now`를 치세요.

채팅이 길어지면 이 메모를 LitCodex가 알아서 남기게 합니다. 이 자동 인계 메모는 처음부터 켜져 있습니다. 컨텍스트가 40% 차면 Codex가
메모를 쓰고 `/compact`를 실행하라고 알려 줍니다. 그 뒤의 대화는 메모에서 이어집니다. 설치할 때나 나중에 다른 비율을 고르거나 `off`로
끌 수 있습니다([자동 인계 메모](./docs/auto-handoff-Ko-KR.md)).

### 내 Codex에 있는 모델을 고릅니다

설치기는 컴퓨터에 설치된 Codex에서 모델과 추론 수준 목록을 가져옵니다. 새 모델이 나오면 Codex를 업데이트하고 고르면 됩니다. Codex에
이미 정해 둔 모델은 직접 바꾸기 전까지 그대로입니다([모델](./docs/usage-Ko-KR.md)).

## 이런 일도 합니다

- **계획의 약한 곳 찾기.** `lit crucible`은 계획이 깨질 만한 곳을 알려 줍니다. 일이 이미 진행 중이면 `CONTINUE`, `FIX`, `STOP` 중
  하나로 답합니다.
- **막연한 생각 정리하기.** `lit deep interview <아이디어>`는 목표가 분명해질 때까지 질문합니다.
- **도우미와 나눠서 하기.** 도우미들이 Codex 옆에서 계획, 테스트, 검토, 조사, 한국어 글 다듬기를 나눠 맡습니다.
- **세션 모아 보기.** `lit now 자세히`는 최근 세션을 보드 하나에 모아 보여 줍니다.

[그림으로 보는 모든 스킬](./docs/skills-Ko-KR.md)

### 확장

문서, 그림, 3D 장면은 따로 설치하는 스킬 17개가 만듭니다. [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에서 가져옵니다.
발표자료를 부탁하면 Codex가 스킬을 설치할지 한 번 묻고, `y`라고 답하면 설치한 뒤 바로 만듭니다.

<p align="center"><img src="./docs/assets/gallery/deck-newsroom.webp" width="270" alt="열한 장짜리 한국어 뉴스룸 스타일 덱의 한눈 보기. 핵심 수치 세 개가 있는 표지, 목차, 선과 막대 차트, 설문 쪽, 동별 표, 타임라인, 출처 쪽, 마무리 요약이 따뜻한 흰 바탕에 주황색 계열 하나로 이어진다." /> <img src="./docs/assets/gallery/page-landing.webp" width="270" alt="이용 브리핑 서비스의 네오 브루탈리즘 랜딩 페이지. 1440픽셀 너비에서는 노란색에서 연보라로 번지는 히어로에 큰 1.28M 수치와 테두리 있는 통계 카드 두 개가 있고, 그 옆에 390픽셀 너비에서 한 열로 쌓인 같은 히어로가 있다." /> <img src="./docs/assets/gallery/pid-reactor-feed.webp" width="270" alt="장치를 실제 모양대로 그린 A2 한 장짜리 반응기 원료 공급 계통 P&ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101이 있고 범례 열과 표제란이 있다." /></p>

| 만드는 것 | 스킬 |
| --- | --- |
| 파워포인트 발표자료 | `lit-pptx` |
| 워드 보고서, 제안서, 원고 | `lit-docx` |
| 수식이 살아 있는 엑셀 파일 | `lit-xlsx` |
| 다이어그램, 공정도(P&ID), 데이터 그래프 | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| 웹 화면, 다 만든 화면의 시각 검사 | `frontend-ui-ux`, `visual-qa` |
| 짧은 영상과 README 커버 | `lit-typographic-motion`, `readme-studio` |
| 3D 모델, 장면, 웹 3D, 플랜트 | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

3D 스킬 일곱 개는 Codex가 먼저 권하지 않습니다. 설치할 때 스킬 묶음에 예라고 답하거나
`npx @litfamily/litcodex@latest extensions install --family 3dscenes`를 실행하세요. 렌더링에 필요한 Blender는 직접 설치해야 합니다.
[직접 설치하기, 업데이트, 제거](./docs/reference-Ko-KR.md#확장)

<p align="center"><img src="./docs/assets/gallery/lab-rig-render.webp" width="820" alt="가스 하이드레이트 실험 장치의 사실적 렌더. 작업대에 시린지 펌프, 가스 크로마토그래프, 유리 수조에 담긴 관찰 셀이 있고, 한쪽 끝에 빨간 가스 실린더가 서 있으며, 칠러가 검은 호스 두 개로 수조에 이어진다." /><br /><sub>실험 장치의 공정도에서 <code>3d-plant</code>로 만든 그림입니다.</sub></p>

### Tern 터미널을 쓴다면

[Tern](https://docs.stencil.so/tern)은 `codex`를 자체 채팅창으로 여는 터미널입니다. 그 창에는 LIT 카드가 저절로 나오지 않습니다. 넣겠다고
답하면 LitCodex가 넣어 줍니다.

```sh
npx @litfamily/litcodex@latest tern install
```

그러면 입력칸 위에 카드가, 아래에 상태 줄이 나옵니다. 사이드바에는 Codex 채팅과 도우미가 모이고, 내 답을 기다리는 채팅이 맨 위에
옵니다. 누르면 그 채팅으로 갑니다. `tern remove`로 모두 다시 뺄 수 있습니다.
[Tern과 WSL에서 보는 카드](./docs/reference-Ko-KR.md#tern-터미널에서)

<p align="center"><img src="./docs/assets/gallery/tern-window.webp" width="820" alt="Tern 앱에서 쓰는 LitCodex, 어두운 화면. 왼쪽에는 Codex 대화 세 개가 있고 그 아래 LIT 목록에 1 for you가 보인다. Add a photo to the Jeju post가 Which one should come first?라고 묻고, Add a search by ingredient는 끝났고, Check the phone number는 3/6이다. 오른쪽에서는 Codex가 테스트 파일을 쓴 뒤이고, 그 아래로 LIT 그림, work 3/6과 다음 일 Send the baker a message가 적힌 카드, 입력창, 상태줄이 이어진다." /><br /><sub>Tern에서 연 Codex 채팅 세 개. 답은 같은 컴퓨터에서 도는 대역 모델이 냅니다.</sub></p>

## 알아 둘 한계

- **Codex는 여전히 틀릴 수 있습니다.** LitCodex는 테스트하고 보고하게 만들 뿐입니다. 결과를 쓰기 전에 보고를 읽어 보세요.
- **푸시를 막는 보호 장치가 모든 것을 막지는 못합니다.** Codex가 혼자 계획을 해 나가는 동안 명령을 글로 읽고 판단하는 방식입니다.
  프로젝트 안의 스크립트는 만든 사람이 쓴 대로 움직입니다. 샌드박스를 대신하지 않습니다.
- **사본에 들어가지 않는 파일이 있습니다.** 5 MB가 넘는 파일, `node_modules`, `.env` 파일, 키 파일입니다.
- **`codex exec`는 훅 메시지를 보여 주지 않습니다.** 카드와 보고서를 보려면 터미널 `codex`나 Codex 앱을 쓰세요.
- **업데이트는 알아서 설치됩니다.** 훅을 승인한 뒤에는 LitCodex가 하루에 한 번쯤 npm에서 새 릴리스를 찾아봅니다. 있으면 전역 npm
  패키지로 설치하고, 거기서 Codex에 넣습니다. 끄려면 `LITCODEX_NO_UPDATE_CHECK=1`을 설정하세요
  ([개인정보, 영어](./docs/privacy.md)).

## 점검, 업데이트, 제거

```sh
npx @litfamily/litcodex@latest doctor
```

`doctor`는 모두 제자리에 있는지 확인하고 `All checks passed.`로 끝납니다. 새 릴리스를 지금 받으려면
`npx @litfamily/litcodex@latest update`를 실행하세요. 다음 Codex 세션부터 적용됩니다. LitCodex를 빼려면
`npx @litfamily/litcodex@latest uninstall`을 실행하세요. 프로젝트의 `.litcodex/` 폴더에는 내 작업 기록이 있어서 `uninstall`이 지우지
않습니다. 이상한 점이 있으면 [문제 해결](./docs/reference-Ko-KR.md#문제-해결)부터 보세요.

## 더 알아보기

| 문서 | 내용 |
| --- | --- |
| [참고 문서](./docs/reference-Ko-KR.md) | 모든 명령과 설정, LIT 카드, 긴 작업, 확장, 문제 해결 |
| [설치 안내](./docs/install-Ko-KR.md) | 모든 설치 옵션, Windows, 설치기 화면 |
| [스킬 안내](./docs/skills-Ko-KR.md) | 스킬마다 한 줄과 그림 하나 |
| [자동 인계 메모](./docs/auto-handoff-Ko-KR.md) | 채팅이 차면 저절로 남는 메모 |
| [사용 참고서](./docs/usage-Ko-KR.md) | 모델, 플랫폼 제약, 복구 방법 |
| [개인정보](./docs/privacy.md), [예전 설치에서 옮기기](./docs/npm-migration.md) | 무엇이 밖으로 나가는지, 예전 패키지 이름 (영어) |
| [영상과 브랜드](./docs/media-Ko-KR.md), [릴리스 기록](./CHANGELOG.md) | 영상과 로고, 버전별 변경 |

## LitFamily

LitCodex는 LitFamily 제품 여덟 개 중 하나입니다. 제품마다 자기 코딩 에이전트에 맞춰 만들었고 따로 움직이니, 쓰는 것 하나만
설치하면 됩니다. [LitFamily 페이지](https://github.com/wjgoarxiv/litfamily)에서 나란히 볼 수 있습니다.

<p align="center"><img src="./docs/assets/readme/ascii-readme.svg" width="320" alt="LitCodex ASCII 로고" /></p>

같은 프로젝트를 두 번 설명하는 수고를 LitCodex가 덜어 줬다면, GitHub 스타 하나가 다른 Codex 사용자가 이 저장소를 찾는 데 도움이
됩니다.

함께 만들고 싶다면 [기여 안내](./CONTRIBUTING.md)부터 보세요. 질문은 [지원](./SUPPORT.md)으로, 보안 제보는
[보안](./SECURITY.md) 안내를 따라 주시고, 모두에게 [행동 강령](./CODE_OF_CONDUCT.md)이 적용됩니다. LitCodex는
[MIT 라이선스](./LICENSE)로 배포합니다. 독립된 프로젝트이며, OpenAI가 만들었거나 OpenAI와 제휴한 제품이 아닙니다.
LitCodex와 LitFamily 이름과 그림은 [상표 정책](./TRADEMARK.md)을 따릅니다.
