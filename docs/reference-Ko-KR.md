# LitCodex 참고 문서

[README](../README-Ko-KR.md) · [English](./reference.md)

[README](../README-Ko-KR.md)가 짧게 적은 내용이 여기 모두 있습니다. 설치기 화면은 [설치 안내](./install-Ko-KR.md)에,
모델 설정과 복구 방법은 [사용 참고서](./usage-Ko-KR.md)에 있습니다.

## 차례

- [이런 분께 맞습니다](#이런-분께-맞습니다)
- [두 가지 사용법](#두-가지-사용법)
- [설치](#설치)
  - [설치기가 쓰는 곳](#설치기가-쓰는-곳)
  - [코딩 에이전트에게 설치 맡기기](#코딩-에이전트에게-설치-맡기기)
- [lit으로 시작하기](#lit으로-시작하기)
  - [작은 결과물 하나부터](#작은-결과물-하나부터)
- [할 수 있는 일](#할-수-있는-일)
  - [그 밖의 스킬](#그-밖의-스킬)
- [확장](#확장)
- [눈으로 보는 LitCodex](#눈으로-보는-litcodex)
  - [계획이 돌아가는 동안의 카드](#계획이-돌아가는-동안의-카드)
  - [Codex 안에서](#codex-안에서)
  - [긴 실행은 혼자 갑니다](#긴-실행은-혼자-갑니다)
  - [쉬었다 돌아왔을 때](#쉬었다-돌아왔을-때)
  - [확장 팩으로 만든 파일](#확장-팩으로-만든-파일)
- [핸드오프를 LitCodex에 맡기기](#핸드오프를-litcodex에-맡기기)
- [LIT 카드 보기](#lit-카드-보기)
  - [Codex 앱에서](#codex-앱에서)
  - [두 번째 창에서](#두-번째-창에서)
  - [색 넣기](#색-넣기)
  - [Codex 맨 아래에](#codex-맨-아래에)
  - [한 터미널에서 Codex 아래에](#한-터미널에서-codex-아래에)
- [어떻게 동작하나요](#어떻게-동작하나요)
- [계획을 끝까지 맡기기](#계획을-끝까지-맡기기)
  - [묻지 않는 실행](#묻지-않는-실행)
  - [묻는 실행](#묻는-실행)
  - [두 방식 모두에서](#두-방식-모두에서)
- [명령어](#명령어)
  - [Codex 작성창에서](#codex-작성창에서)
  - [CLI 명령어](#cli-명령어)
  - [설정](#설정)
- [알아서 쓰는 스킬과 helper](#알아서-쓰는-스킬과-helper)
- [작업 기록이 남는 곳](#작업-기록이-남는-곳)
- [설치 확인](#설치-확인)
- [업데이트와 제거](#업데이트와-제거)
- [문제 해결](#문제-해결)
- [기여하는 분께](#기여하는-분께)

## 이런 분께 맞습니다

한 번에 끝나지 않는 일을 Codex CLI에 맡기는 분께 잘 맞습니다. 며칠 걸리는 기능 개발, 손대기 전에 계획부터 세우고 싶은
리팩터링, 출처가 꼭 필요한 조사, 실제 파일로 나와야 하는 보고서나 발표자료 같은 일입니다. 계획, 코드 리뷰, 조사, 디버깅,
Word·PowerPoint 파일, 영어·한국어 글 다듬기를 맡는 스킬이 마흔 개 넘게 들어 있고, 모두 내 컴퓨터의 Codex 안에서 내 로그인과
내 모델로 돌아갑니다.

## 두 가지 사용법

**간단하게.** 평소처럼 요청을 쓰고, 앞이나 끝에 `lit`을 붙입니다.

```text
src/dates.js의 날짜 파싱 버그 고쳐줘 lit
```

Codex가 목표를 정하고, 실패하는 테스트를 쓰고, 버그를 고치고, 결과를 확인한 뒤 무엇을 확인했는지 알려 줍니다.
웬만한 작업은 이걸로 충분합니다.

`lit`을 앞에 붙이든 끝에 붙이든 똑같이 움직입니다. 끝에 붙이면 그 앞의 말이 요청이 되므로, 테스트 명령이 있는
프로젝트라면 훅이 먼저 그 말을 조건에 넣어 `Set goal for this lit-loop: /goal <조건>? (yes / no)`라고 묻습니다.
`lit 날짜 파싱 버그 고쳐줘`라고 썼을 때와 같습니다. 끝에 붙인 `lit-loop`이나 `litwork`도 앞에 쓴 것과 같은 모드로
갑니다. `lit continue`만 보내면 새로 묻지 않고 하던 일을 이어 갑니다.

**본격적으로.** 큰 작업은 한 단계씩 밟아 갑니다. 앞 단계의 결과를 다음 단계가 이어받고, 필요 없는 단계는 건너뛰어도 됩니다.

| 단계 | 입력 | 하는 일 |
| --- | --- | --- |
| 1. 넓게 보기 | `lit brainstorm <질문>` | 선택지를 많이 낸 뒤 점수를 매겨 고를 만한 몇 개로 추립니다 |
| 2. 구체화 | `lit deep interview <아이디어>` | 목표가 분명해질 때까지 Codex가 질문합니다 |
| 3. 계획 | `lit-crucible <접근법>` 또는 `lit plan <작업>` | crucible은 접근법의 약점부터 찌르고 살아남은 내용을 lit-plan에 넘깁니다. lit-plan은 단계를 적고 승인을 기다립니다. 저장된 계획에 `lit crucible`을 쓰면 시작 전에는 실패할 만한 이유를, 작업 도중에는 `CONTINUE`, `FIX`, `STOP` 중 하나를 알려 줍니다 |
| 4. 실행 | 계획에 `yes`, 또는 `lit <작업>` | 테스트와 확인을 거치며 작업합니다 |
| 5. 검토 | `lit review` | 다섯 갈래로 검토하고, 찾은 문제부터 알려 줍니다 |
| 6. 넘겨주기 | `handoff` | 내린 결정과 다음 할 일을 파일로 남깁니다 |

설치는 한 줄입니다. 설치한 뒤 Codex를 다시 열고, Codex가 물어보면 LitCodex 훅을 승인하세요
(자세한 내용은 [설치](#설치)에 있습니다).

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex install
```

## 설치

Node.js 22 이상과 Codex CLI가 필요합니다. 아무 폴더에서나 실행하세요.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex install
```

설치기는 어떤 모델이 작업을 이끌지, 어떤 모델이 거들지, 답변을 어떤 스타일로 받을지 묻습니다. Enter만 누르면 권장
모델과 지금 쓰는 출력 스타일이 그대로 골라집니다. 이어서 쓸 경로를 보여 주고 Enter를 한 번 더 기다린 뒤에야 플러그인과
훅, 에이전트 역할을 등록하며, `~/.codex/config.toml`에서는 자기가 관리하는 항목만 고칩니다. 그다음 LitFamily 블록, AI 표기 금지
부탁, 노을 푸터를 쓸지 묻고, 마지막에 확장 묶음을 한 번 권합니다. 이때 기본 답은 아니오입니다.

터미널에서는 질문마다 작은 카드가 나옵니다. 방향키로 옮기거나 번호를 치고 Enter로 답하며, Ctrl+C로 멈춥니다. 답한 카드는
한 줄로 접힙니다. `NO_COLOR`를 켜면 카드는 그대로이고 색만 빠집니다. 파이프, CI, `--yes`, `TERM=dumb`, 가로 40칸·세로 12줄보다
작은 창에서는 예전처럼 글자로만 묻고 출력합니다.

영수증에 `Status Ready for Codex`가 보이면 doctor 검사까지 이미 통과한 것입니다.

설치기와 `litcodex doctor`, `litcodex --help`는 신스웨이브 LIT 마크로 시작합니다. 터미널 폭에 맞춰 크기가 달라지는
작은 픽셀 그림입니다. 색을 끄면(`NO_COLOR`, `CI`, `--dry-run`) 블록 문자만으로 그립니다. 출력이 터미널이 아니거나
터미널이 UTF-8을 쓰지 않으면(`TERM=dumb`, UTF-8이 아닌 로캘) 그림 대신 `LIT · codex cli` 한 줄만 나오고, `--json`에서는
마크를 아예 찍지 않습니다. 훅 출력이나 모델이 읽는 글에는 마크가 들어가지 않습니다.

| 원하는 것 | 실행 | 바뀌는 것 |
| --- | --- | --- |
| 계획부터 보기 | `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex --dry-run install` | 모든 단계를 출력하고 아무것도 쓰지 않음 |
| 묻지 않고 기본값으로 | `install` 뒤에 `--yes` 추가 | 묻는 단계 없이 기본값으로 설치 |
| `PATH`에서 `litcodex` 부르기 | `npm install -g @litfamily/litcodex` 다음 `litcodex install` | 설치 명령 한 줄을 출력하고 아무것도 내려받지 않음 |

전역으로 설치하면 그 설치 명령 한 줄을 출력하고 아무것도 내려받지 않습니다. npm은 이 출력을 기본으로 숨기므로 줄이
보이지 않을 수 있고, `LITCODEX_POSTINSTALL_SKIP=1`로 끌 수 있습니다. 자세한 내용은
[설치 안내](./install-Ko-KR.md#전역-명령으로-쓰기)에 있습니다.

> 전역 설치가 없다면 `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex <command>` 형식을 사용하세요. 예: `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex doctor`.

[설치 안내](./install-Ko-KR.md)에는 기존 설정과 떼어 놓고 써 보는 법, Windows, 설치기가 보여 주는 화면
사진도 모두 있습니다. 범위 없는 예전 패키지(`litcodex-ai`)로 설치했다면 [기존 설치 이전 안내](./npm-migration.md)가
옮기는 법을 설명합니다.

설치기는 Codex가 매 세션 시작에 읽는 전역 `~/.codex/AGENTS.md`에 넣어 쓸 짧은 LitFamily 블록도 제공합니다. 이 블록은
나중에 켜고 끌 수 있고, 그 안의 AI 표기 금지 부탁도 마찬가지입니다.

<details>
<summary>전역 AGENTS.md 블록과 커밋 표기</summary>

블록에는 계획·핸드오프·실행 상태가 어디에 있는지, 검증 없이 푸시하거나 완료라 하지 않는다는 기본 규칙만 담습니다.

- **대화형 설치:** 한 번 묻고 예라고 하면 씁니다.
- **`install --yes`:** 묻지 않고 씁니다.
- **`--yes` 없는 조용한 설치:** 나중에 추가하는 법만 알려 줍니다.
- **`--no-agent-file`:** 그 한 번만 건너뜁니다.

이후에도 선택은 언제든 바꿀 수 있습니다.

```sh
litcodex config agentFile off   # 블록을 지우고 끈 채로 둡니다
litcodex config agentFile on    # 다시 씁니다
```

Codex가 붙이는 `Co-authored-by` trailer와 pull request 문구는 ChatGPT 설정의 계정 단위 설정으로 정해지고
(Codex는 계정의 Git 항목을 [개발자 설정](https://learn.chatgpt.com/docs/developer-settings)에서 설명합니다),
`config.toml`과는 상관이 없습니다. 그래서 LitCodex가 여기서 끌 수는 없고 모델에게 부탁할 수만 있습니다.
`litcodex config attribution off`는 커밋이나 pull request에 `Co-Authored-By` 줄 같은 AI 표기를 넣지 말라는 한 줄을
블록에 더하고, `litcodex config attribution keep`은 그 줄을 다시 뺍니다.

이 줄은 부탁일 뿐 보장하지는 않으며 `config.toml`은 건드리지 않습니다. 기본값은 `keep`입니다. 대화형 설치는 한 번
묻고(기본 아니오), `install --yes`는 아무것도 바꾸지 않고, `uninstall`은 `keep`으로 되돌립니다.

```sh
litcodex config attribution off    # 부탁 한 줄을 블록에 더합니다
litcodex config attribution keep   # 다시 뺍니다
```

`litcodex doctor`는 `agent file:` 행으로 블록 상태를, `attribution:` 행으로 이 선택을 보여 줍니다. 저장소 안에서는
`lit-init`이 프로젝트 `AGENTS.md`를 쓰고, `litcodex agent-file project --dir <path>`로 같은 계열의 프로젝트 블록을 더할 수 있습니다.

</details>

### 설치기가 쓰는 곳

쓸 경로를 확인하고 Enter를 누르면 설치기는 이 순서로 일합니다.

| 단계 | 쓰는 곳 |
| --- | --- |
| LitCodex 마켓플레이스 추가 | `$CODEX_HOME/marketplaces/litcodex/` |
| 플러그인 `litcodex@litcodex` 설치 | `$CODEX_HOME/plugins/cache/litcodex/` |
| 플러그인에 든 훅 등록 | Codex 이벤트 9개에 훅 명령 28개 |
| 에이전트 역할 열세 개 추가 | `~/.codex/agents/litcodex-*.toml`. 있던 파일은 그대로 둡니다 |
| 관리하는 키만 고치기 | `~/.codex/config.toml` |
| doctor 실행 | 쓰지 않음. 영수증이 `Status Ready for Codex`로 끝납니다 |

전역 `AGENTS.md` 블록은 따로 물어보고 씁니다. `$CODEX_HOME`은 옮기지 않았다면 `~/.codex`입니다.

> [!NOTE]
> Codex가 LitCodex 훅 검토를 띄우고 내가 승인하기 전까지는 `lit`을 써도 아무
> 일이 일어나지 않으니, 설치가 끝나면 Codex를 다시 켜고 그 검토에 답하세요.

설치기가 손대지 않는 곳도 있습니다. `~/.codex/skills/` 아래에 복사해 둔 확장, `config.toml`의 나머지 설정,
그리고 ChatGPT 계정 쪽에 있는 Git 표기 설정이 여기에 해당합니다.

### 코딩 에이전트에게 설치 맡기기

에이전트에 붙여 넣을 프롬프트는 [README](../README-Ko-KR.md#설치)에 있습니다. 에이전트는 필요한 도구가 있는지 확인하고,
계획을 보여 준 뒤 허락을 받아야 바꾸기 시작합니다. `litcodex install --agent`도 같은 단계를 출력합니다.

## lit으로 시작하기

프로젝트에서 Codex를 엽니다. 처음에는 Codex가 LitCodex 훅을 검토해 달라고 하니 승인해 주세요. 그다음 이렇게
입력합니다.

```text
lit 회원가입 폼에 입력 검증을 추가해줘
```

모델보다 훅이 먼저 답합니다. `UserPromptSubmit` 훅이 5행짜리 LIT 마크를 일반 텍스트로 보내고, 답변은
`🔥 **LIT IGNITED · <discipline>** 🔥` 한 줄로 시작합니다. 여기서부터 요청은 작업 루프(내부 이름은
`<lit-loop-mode>`)에서 목표와 확인 기준을 세우고 기준을 통과할 때마다 증거를 남기며, 마크 아래의 작은 LIT 카드가
일이 어디까지 왔는지 한눈에 보여 줍니다.

```text
✓ interview ── ✓ plan ── ● work 3/7 ── ○ review ── ○ done
✓ Render the map
▸ Show the map in the terminal
· Write the docs
```

<details>
<summary>카드 읽는 법</summary>

첫 줄이 지도입니다. 왼쪽부터 인터뷰, 계획, 작업(끝낸 계획 항목 수), 검토, 완료 순서입니다. 끝난 단계에는 ✓, 지금
단계에는 ●, 하다 만 단계에는 ◐, 남은 단계에는 ○가 붙습니다.

아직 끝내지 않은 계획 항목 밑에 `BLOCKED:`나 `IMPOSSIBLE:` 메모가 있으면, 색이 있는 카드와 데스크톱 앱, `litcodex hud`, Tern의 카드가
진행 수 옆에 막힌 항목이 몇 개인지 `3/22 · 18 blocked`처럼 알려 줍니다. 자리가 좁으면 이 말부터 빠집니다.

그 아래에는 계획 항목이나 lit-loop 목표를 최대 세 줄 보여 줍니다. 마지막으로 끝낸 것, 지금 하는 것, 다음 것입니다.
카드는 프로젝트에 실제로 저장된 기록을 읽어 그리기 때문에, 근거가 없는 단계는 짐작으로 채우지 않고 뺍니다. 조사에는
분해, 웨이브, 검증, 종합으로 이어지는 지도가 따로 있는데, 진행 중인 조사 기록이 있으면 그 지점부터, 없으면 분해
단계부터 보여 줍니다.

LIT 턴이 끝나면 Stop 훅이 `🔥 LIT · lit-loop · turn done · next: Write the docs`처럼 쉬운 말로 알려 줍니다.
지난 카드 뒤로 지도나 체크리스트가 바뀌었으면 그 아래에 둘을 붙이고, 다음 할 일도 거기에 적습니다. 질문을 남기고 끝난 턴은 `your turn · answer the question above`, 막힌
턴은 `blocked · needs your help above`라고 말합니다. 계획에 남은 줄이 모두 막혔으면 `your turn · every row left is blocked`라고 말합니다. `lit start work`가 중간 점검 지점에 닿은 뒤 같은 턴 안에서 계속
진행할 때는 `3/7 tasks done · continuing with: Write the docs`라고 말합니다. Codex 데스크톱 앱과 IDE는 훅 문구의 색 코드를 글자
그대로 보여 주므로, 카드는 기본으로 색 없이 나옵니다.

</details>

LitCodex는 `lit`이 따로 떨어진 단어일 때만 알아듣습니다. `split`, `literal`, `litmus`처럼 글자만 섞인 단어나
코드 스팬, 코드 블록 안의 `lit`은 그냥 지나갑니다. 슬래시 명령도 건드리지 않는데, 예외가 둘
있습니다. `/litresearch`는 조사를 시작하고, Tern의 `/` 메뉴가 쓰는 `/$litcodex:<skill>`은 그 스킬을 부릅니다.
`lit` 없는 프롬프트는 워크플로를 시작하지 않고, 스킬 단계를 불러오지 않고, 도우미를 부르지 않습니다. 짧은 기본 규칙과 위험한 명령을 막는 장치만 적용됩니다. [예외는 두 가지](#두-방식-모두에서)로, 지금 상황만 묻는 말과 설치해 둔 확장에 맞는 요청입니다.
어떤 프롬프트가 어느 경로로 가는지, 왜 그런지 보려면 `litcodex why "lit fix the flaky test"`를 실행하세요. 경로와
그 경로를 고른 규칙, 그다음 후보를 보여 주고 아무것도 쓰지 않습니다.

메시지 전체가 그 한 단어일 때만 동작하는 단어가 두 개 있습니다. 세션을 마치기 전에 `handoff`만 보내면 다음
세션이 이어받을 인수인계 문서를 씁니다. 출판용 그래프가 필요할 때 `lit-scientific-visualization`만 보내면
시각화 작업 모드(`<lit-scientific-visualization-mode>`)로 바뀌고, Python 패키지는 설치하지 않습니다.

### 작은 결과물 하나부터

직접 판단할 수 있는 첫 작업이 필요하다면 빈 폴더에서 이렇게 시작해 보세요.

```text
lit 현재 폴더에 HTML 파일 하나로 할 일 목록을 만들어줘. 외부 의존성은 설치하지 마.
할 일 추가와 완료 처리를 확인하고, 확인하지 못한 부분은 따로 남겨줘.
```

끝나면 세 가지를 보세요. 페이지 자체(열어서 할 일을 하나 추가해 보세요), 실제로 돌린 확인, 아직 남은 일입니다.
`lit now`는 일이 어디까지 왔고 내가 할 일이 무엇인지 알려 줍니다. 세션을 닫기 전에 `handoff`만 따로 보내 두고, 다음 세션에서는
그 문서와 프로젝트 목표부터 읽게 하면 됩니다.

## 할 수 있는 일

- **정말로 끝나는 작업.** 모든 기준에 통과 증거가 있어야 목표를 완료할 수 있고, Codex가 확인하지 못한 부분은 눈에
  띄는 곳에 적어 둡니다.
- **고치기 전에 계획부터.** `lit plan`은 번호 붙은 단계와 성공 기준을 `.litcodex/plans/`에 쓰고 그 밖에는 아무것도
  고치지 않으며, 승인한 계획은 `lit start work <계획 이름>`이 실행합니다. 먼저 되돌리기 지점을 저장하고, 일하는 동안
  아무것도 묻지 않습니다.
- **거절할 줄 아는 리뷰.** `lit review`는 계획이나 끝난 변경을 놓고 리뷰 다섯 개를 따로 돌리고, 하나라도 통과하지
  못하면 승인이 나지 않습니다.
- **출처가 붙는 조사.** `lit research`는 여러 갈래로 증거를 모아 출처를 단 종합을 쓰고, 사실과 가설, 아직 풀리지
  않은 질문은 따로 적습니다.
- **Word와 PowerPoint 파일.** `lit-docx`와 `lit-pptx` [확장](#확장)이 자료에 맞는 디자인 방향을 고르고, 편집할 수
  있는 파일을 Markdown 원본과 함께 만듭니다.
- **영어·한국어 글 다듬기.** `$litcodex:lit-humanizer`는 사실과 단서는 남기고 딱딱한 AI 문장을 다시 쓰며, 파일에
  쓰기 직전에는 훅이 누가 봐도 초안 티가 나는 표현 몇 가지를 막아 줍니다.

<details>
<summary>해 볼 프롬프트와 기능별 자세한 내용</summary>

| 기능 | 해 볼 프롬프트 | 자세히 |
| --- | --- | --- |
| 정말로 끝나는 작업 | `lit 자꾸 깨지는 로그인 테스트를 고치고, 고쳐졌다는 실행 결과도 보여줘` | `lit`은 요청을 확인 기준이 붙은 목표로 바꿈 |
| 계획부터 | `lit plan 설정 페이지를 새 폼 라이브러리로 옮기기` | 계획을 승인하면 `lit start work <계획 이름>`이 각 단계를 다섯 관문(계획 재확인, 자동 검증, 수동 QA, 적대적 QA, 정리)에 통과시키고, 다섯 리뷰가 모두 통과해야 마침 |
| 조사 | `lit research Node 22에서 PKCE를 지원하는 OAuth 라이브러리를 출처와 함께 정리해줘` | 증거를 여러 갈래로 동시에 모음 |
| Word와 PowerPoint | `lit notes.md로 월요일 회의용 열 장짜리 발표자료를 만들어줘` | `lit`으로 부탁하면 맞는 스킬이 자료를 읽고 디자인 방향을 고른 뒤, 고른 방향과 대안 두 가지를 밝힘 |

</details>

### 그 밖의 스킬

모든 스킬은 Codex skill picker에서 고르거나 `$litcodex:debugging`처럼 이름으로 부를 수 있습니다. 스킬마다 그림과
한 줄 설명은 [스킬 안내](./skills-Ko-KR.md)에 있습니다. 프롬프트를 이 이름으로 시작하거나 이름 뒤 또는 바로 앞에 `lit`을 함께 쓰면
LIT 그림과 카드가 그 스킬 이름으로 켜집니다. 따옴표, 괄호, 코드 안에 있는 이름은 아무것도 켜지 않습니다. 스킬은 Codex가 직접
불러옵니다. LitCodex는 `lit-plan`처럼 자체 `lit` 워크플로가 있는 스킬 옆에 `lit`을 썼을 때, 그리고 Start Work와 `wikify` 같은
몇몇 이름을 불렀을 때만 모델에게 짧은 워크플로 요약을 더합니다.

| 분야 | 스킬 |
| --- | --- |
| 코드 | `debugging`, `refactor`, `lit-code`, `lit-commit`, `lit-burnoff`, `lit-burnoff-file`, `structural-search`, `lsp-setup`, `lit-init` |
| 계획과 팀 작업 | `deep-interview`, `lit-brainstorm`, `lit-crucible`, `litgoal`, `litwork`, `lit-team` |
| 조사와 지식 | `autoresearch`, `autoconference`, `wikify`, `lit-fetch`, `coding-session-audit`, `lit-comprehend`, `lit-hijack`, `lit-adhd` |
| 화면, 그림, 영상 | `frontend-ui-ux`, `visual-qa`, `browser-drive`, `readme-studio`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `lit-typographic-motion` |
| LitCodex 관리 | `litcodex-doctor`, `litcodex-report-bug`, `litcodex-contribute-bug-fix` |
| 알아서 도는 검사 | `rules`, `lsp`, `comment-checker`: 프롬프트마다 프로젝트 규칙을 넣고, 수정 뒤에는 LSP와 주석을 확인 |

화면, 그림, 영상 스킬은 `browser-drive`를 빼면 `lit-docx`, `lit-pptx`, `lit-xlsx`처럼 이제 [확장](#확장)입니다.

## 확장

LitCodex에는 LitFamily 코어가 들어 있습니다. `lit` 루프, 계획, 리뷰, 조사, 핸드오프를 비롯한 작업 흐름
전체입니다. 이 코어는 그 자체로 완결되어 있고 혼자서도 동작합니다.

파일과 3D 장면을 만드는 스킬 17개(발표자료, 문서, 스프레드시트, 그림, 디자인, 영상과 커버, 3D 장면)는 LitFamily 확장입니다. 콘텐츠 스킬을 따로
모은 확장 선반 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)로 옮겼고, 쓰는 것만 LitCodex 옆에
설치하면 LitFamily를 온전히 쓸 수 있습니다.

복사해 넣기 전에도 이름은 여기서 짧은 스텁으로 그대로 동작합니다. `$litcodex:lit-pptx` 같은 스텁이 그 스킬이 무엇을
만드는지, 어디로 옮겨 갔는지 알려 줍니다. 없는 확장을 요청하면 Codex가 y/n 한 번만 묻고, 예라고 하면 설치까지 대신
하고 요청을 이어 갑니다. 아니오면 아무것도 설치하지 않고 그 세션에서는 다시 묻지 않습니다. 3D 스킬 일곱 개에는
스텁이 없으니 설치하기 전에는 여기서 이름이 나오지 않습니다. `litcodex install`과 `litcodex update` 끝에서는 터미널에서
확장 묶음 전체(이미 있는 것은 빼고)를 `[y/N]` 한 번으로 권합니다. Enter는 아니오이고, 아니오는 기억되며, `--yes`는
동의가 아닙니다. 3D 장면을 그리려면 Blender가 필요한데 이 묶음은 Blender를 설치하지 않습니다. 코딩 에이전트가
LitCodex를 설치할 때는 이 묶음도 질문 하나로 물으며 기본값은 아니오이고, 분명한 "예"가 있을 때만 더합니다.

확장 하나는 Codex 자체 스킬 폴더에 들어가는 폴더 하나이고, 그 일은 LitCodex가 대신 해 줄 수 있습니다. 터미널에서
`install`, `update`, `remove`는 할 일을 보여 준 뒤 `Install now? [y/N]`(Update now, Remove now)를 묻고, Enter는
아니오입니다. 터미널이 아니거나 `--yes`, `--json`, `--dry-run`, CI가 있으면 묻지 않고, `--yes`를 붙이기 전까지는
할 일만 보여 줍니다.

```bash
litcodex extensions list
litcodex extensions install lit-docx --yes
litcodex extensions install --family figures --yes
litcodex extensions check
litcodex extensions update --yes
```

<details>
<summary>확장 17개와 extensions 명령별로 하는 일</summary>

패밀리별 17개: `lit-pptx`(발표자료), `lit-docx`(문서), `lit-xlsx`(스프레드시트), `lit-diagram-drawer`, `lit-schematic`,
`lit-scientific-visualization`(그림), `frontend-ui-ux`, `visual-qa`(디자인), `lit-typographic-motion`,
`readme-studio`(영상과 커버), `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`,
`3d-plant`(3D 장면, `--family 3dscenes`).

| 명령 | 하는 일 |
| --- | --- |
| `list` | 17개 가운데 무엇이 설치되어 있는지, 어떤 폴더가 직접 만든 것인지(영수증이 없는 폴더), Codex가 함께 목록에 올릴 같은 이름의 스킬이 다른 곳에 있는지 보여 줌 |
| `install` | 아래 네 줄이 하는 일을 그대로 함. `~/.agents/skills`나 프로젝트의 스킬 폴더에 같은 이름의 스킬이 있으면 멈춤. LitCodex는 그 폴더를 건드리지 않기 때문 |
| `update` | 선반 클론을 다시 받아 바뀐 것만 다시 설치 |
| `remove <id>` | 설치한 복사본을 백업 자리로 옮기고, 직접 만든 폴더는 거절 |
| `check` | 아무것도 바꾸지 않고 문제마다 고치는 명령을 한 줄씩 보여 줌 |
| `prune-backups` | 백업과 그 크기를 보여 주고 `--yes`를 붙였을 때만 지움 |

막는 것이 없으면 `install`은 예전 복사본을 통째로 `~/.codex/extension-backups/<날짜-시각>/`로 옮기고, 새로 복사한 뒤
영수증을 남깁니다. `--from <받아 둔 경로>`를 주지 않으면 Codex 판만 담은 작은 선반 클론을
`~/.cache/litcodex/extensions-src`에 따로 두므로, 처음 설치할 때는 `git`과 네트워크가 필요합니다. `litcodex doctor`도
같은 검사를 한 줄로 요약합니다.

</details>

<details>
<summary>확장을 손으로 설치하기(네 줄)</summary>

손으로 하려면 선반을 한 번 받아 두고, 프로젝트 폴더에서 네 줄을 실행하세요. 자리표시자 대신 받아 둔 경로를 넣으면
됩니다. `lit-docx`라면 이렇습니다.

```bash
git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
cx="${CODEX_HOME:-$HOME/.codex}"; p="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"; for d in "$cx/skills" "$HOME/.agents/skills" "$p/.agents/skills" "$p/.codex/skills"; do [ -e "$d/lit-docx" ] && echo "found: $d/lit-docx"; done; echo "check done"
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then b="$cx/extension-backups/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b" && [ ! -e "$b/lit-docx" ] && mv "$cx/skills/lit-docx" "$b/lit-docx" && echo "moved aside: $b/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then echo "stopped: $cx/skills/lit-docx still exists"; else mkdir -p "$cx/skills" && cp -R "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$cx/skills/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; [ -f "$cx/skills/lit-docx/SKILL.md" ] && printf '{"id":"lit-docx","source":"%s","variant":"litcodex","installed_at":"%s"}\n' "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$cx/skills/lit-docx/.litfamily-extension.json"
```

| 줄 | 하는 일 |
| --- | --- |
| 1 | Codex가 스킬을 읽는 모든 곳, 곧 `~/.codex/skills`, `~/.agents/skills`, 프로젝트의 `.agents/skills`와 `.codex/skills`에서 `lit-docx` 폴더를 찾음 |
| 2 | `~/.codex/skills`의 예전 복사본을 통째로 `~/.codex/extension-backups/<날짜-시각>/lit-docx`로 옮김. Codex는 그곳을 읽지 않음 |
| 3 | 비어 있는 자리에만 복사하고, 폴더가 아직 있으면 멈춤. 그래서 새 복사본이 예전 것 안으로 들어가는 일이 없음 |
| 4 | 설치한 폴더 안에 작은 영수증 `.litfamily-extension.json`을 남김 |

첫 줄이 `~/.codex/skills` 말고 다른 곳에서 찾았다면 Codex가 둘 다 목록에 올리니 그 폴더는 직접 옮겨 두세요.
업데이트할 때는 받아 둔 저장소를 pull한 뒤 네 줄을 다시 실행하고, 확장을 빼려면 둘째 줄만 실행하세요. 폴더는 백업
자리로 옮겨 둡니다.

</details>

복사한 뒤에는 Codex 세션을 새로 여세요. `litcodex install`과 업그레이드는 `~/.codex/skills/`에 쓰지 않으므로 복사본은
그대로 남습니다.

<details>
<summary>업그레이드가 알려 주는 것, 지켜 주는 것, 남기는 것</summary>

LitCodex는 설치하거나 업그레이드할 때 이 내용을 한 번 알려 주고, 그다음 첫 Codex 세션에서 한 번 더 알려 줍니다.
스킬 폴더 안에 파일을 추가하거나 고쳤다면 업그레이드가 먼저 그 파일을 `~/.codex/litcodex-backups/<날짜>/`에
저장하고, 설치 출력에 그 폴더를 적습니다.

1.0.38까지는 오피스·영상 런타임을 `~/.cache/litcodex/office`와 `~/.cache/litcodex/motion-runtime`에 두었습니다.
이제 LitCodex는 이 둘을 쓰지 않으므로, 확장을 설치하지 않는다면 지워도 됩니다.

</details>

## 눈으로 보는 LitCodex

LitCodex는 문서를 대신 써 주지 않습니다. 대신 일 자체를 그립니다. 실행이 어디까지 왔는지, 무엇을 기다리는지,
내 허락 없이는 하지 않을 일이 무엇인지. 아래 그림은
모두 버려도 되는 프로젝트에서 체크아웃을 돌려 얻은 제품의 실제 출력이고, 터미널 창 모양으로 그렸습니다.

### 계획이 돌아가는 동안의 카드

`litcodex hud`는 두 번째 창에 LIT 카드를 띄워 둡니다. 단계 길에는 work 2/5가 알약 모양으로 보이고, 다음 작업
이름이 나오고, Bash 단계의 시간이 흐르고, 길 아래에 노을이 있습니다.

<p align="center"><img src="./assets/gallery/hud-midrun.webp" width="900" alt="터미널 창에 뜬 litcodex hud의 LIT 카드. 위쪽에 LIT · lit-loop, 오른쪽에 WORK, interview와 plan에 체크가 있고 알약 모양의 work 2/5에서 멈춘 단계 길, 다음 작업 Handle escaped quotes inside a quoted field와 실행 중인 Bash 단계가 있는 task 2/5 줄, lit-loop을 이름으로 거는 skills 줄, 줄무늬 노을, 아래 테두리에 ~/project와 1s ago가 있다." /></p>

턴이 질문으로 끝나면 같은 카드가 호박색으로 바뀌고 YOUR TURN이라고 알립니다. 계획이 끝나면 초록색으로 바뀌고
DONE이라고 알립니다.

<p align="center"><img src="./assets/gallery/hud-turn.webp" width="900" alt="호박색 LIT 카드. 오른쪽에 YOUR TURN, work 2/5에서 멈춘 단계 길, 다음 작업 Handle escaped quotes inside a quoted field가 있는 task 2/5 줄, last Bash와 턴 길이 0:01, lit-loop skills 줄, ~/project 위의 노을이 보인다." /></p>

<p align="center"><img src="./assets/gallery/hud-done.webp" width="900" alt="초록색 LIT 카드. 오른쪽에 DONE, review에 대시가 있고 interview, plan, work, done 단계에 체크되어 있으며 task 5/5, last Bash, lit-loop skills 줄, 노을 위로 떠 있는 별이 보인다." /></p>

### Codex 안에서

`litcodex sunset on`을 켜면 Codex가 자기 맨 아래 줄에 노을을 그립니다. 이미 골라 둔 상태 항목 옆에 LIT 알약과 해가 함께 나옵니다.

<p align="center"><img src="./assets/gallery/footer-wide.webp" width="900" alt="LitCodex가 그린 Codex 맨 아래 줄이 쉬는 모습. 왼쪽에 픽셀 노을, ready라고 붙은 LIT 알약, local-lab, ctx 100% left, project, Codex CLI 버전 0.178.0 상태 항목이 있다." /></p>

`lit loop <목표>`는 LIT 마크와 점화 줄로 시작하고, 이어서 계획의 실제 줄이 담긴
카드를 보여 줍니다. Stop마다 카드는 남은 것을 알려 줍니다. 아직 열린 줄이거나, 내가 답할 질문입니다.

<p align="center"><img src="./assets/gallery/activation.webp" width="665" alt="프롬프트 lit loop make the CSV parser keep commas inside quoted fields에 대한 UserPromptSubmit 응답. LIT 블록 마크, LIT IGNITED · lit-loop 줄, interview와 plan에 체크되고 work 2/5가 현재인 단계 길, 그 아래 계획의 줄이 담긴다." /></p>

<p align="center"><img src="./assets/gallery/stop-continue.webp" width="638" alt="작은 LIT 카드가 담긴 Stop 응답. lit-loop, 2/5 tasks done, continuing with: Handle escaped quotes inside a quoted field." /></p>

<p align="center"><img src="./assets/gallery/turn-stop.webp" width="638" alt="평문으로 쓴 Stop 응답. LIT · lit-loop · your turn · answer the question above, 작업 다섯 개 완료, work 5/5에서 멈춘 단계 길, 체크된 계획의 줄이 보인다." /></p>

### 긴 실행은 혼자 갑니다

`lit start work`는 혼자 계속 갑니다. 이 명령으로 계획을 시작하면 LitCodex는 먼저 프로젝트의 사본을 저장하고, 로컬 단계는
모두 실행하며, 절대 대신 하면 안 되는 몇 가지만 건너뜁니다. 푸시, 배포, 태그, 버전 올리기 같은 것입니다. 건너뛴 단계는
끝에 보고 하나로 돌아오고, 프로젝트를 원래대로 되돌리는 명령도 함께 옵니다. 모든 줄이 체크되고 계획의 확인이 통과하면
실행은 스스로 닫힙니다. 자세한 내용은 [계획을 끝까지 맡기기](#계획을-끝까지-맡기기)에 있습니다.

아래 그림 세 장은 묻는 실행, 곧 `litcodex config autonomy ask`가 주는 실행입니다. 그 단계를 건너뛰는 대신 세워 두고,
목록 전체가 끝에 받은편지함 하나로 돌아옵니다. 정리할 답도 함께 옵니다.

<p align="center"><img src="./assets/gallery/guard-ping.webp" width="638" alt="한 줄에 하나씩 나온 PreToolUse 응답 세 개. LIT parked (tier X) git tag v0.3.1, LIT parked (tier X) npm publish --access public, LIT parked (tier X) git push origin main --tags, 각 줄마다 실행이 물을 때 lit approve x 또는 lit deny를 치라는 안내가 붙는다." /></p>

<p align="center"><img src="./assets/gallery/inbox.webp" width="900" alt="Stop 훅이 낸 실행 끝 받은편지함. 실행이 답을 기다린다는 말, 최신 순으로 세워 둔 단계 git push origin main --tags, npm publish --access public, git tag v0.3.1의 전체 명령, 그리고 답 lit approve x, lit deny, lit clear, lit pause 또는 lit resume가 있다." /></p>

<p align="center"><img src="./assets/gallery/done.webp" width="900" alt="작업 턴 끝의 Stop 응답. LIT · lit-loop · turn done · all 5 tasks done, work 5/5에서 멈춘 단계 길, Run the full test suite를 포함한 체크된 계획의 줄이 보인다." /></p>

### 지금 상황 보기

`lit now`는 지금 상황을 알려 줍니다. 하던 일이 있는 세션이면 단계마다 어디까지 왔는지, 지금 무엇을 하고 있는지, 내가 할 일이
무엇인지 보여 줍니다. 할 일이 없으면 없다고 말합니다. 새 세션이면 최근 세션들을 모은 카드가 나옵니다. `lit` 없이
"현재 상황은?"이나 "내가 뭐하면 돼?"라고만 물어도 같은 답이 나옵니다. 읽기만 하므로 하던 일은 계속되고, 답을 기다리던 질문도
그대로 남습니다.

### 쉬었다 돌아왔을 때

새 세션을 열고 `lit now`라고 치세요. 카드가 여섯 줄 안팎으로 답합니다. 지금 할 일, 어디서 할지, 그리고 왜인지.
`lit adhd`라고 쳐도 `lit now`와 똑같습니다.

<p align="center"><img src="./assets/gallery/adhd-verdict-ko.webp" width="728" alt="터미널 창에 뜬 한국어 카드. 07:31 이후 1개 끝남, 1개가 너를 기다림. 지금 할 일: payments-api에서 질문에 답하기: Should the cap be 30s or 60s? 입력: 없음, payments-api에서 직접. 이유: 그 세션이 네 답을 기다림, 안 하면 그 세션이 계속 기다림. 읽음 2/2 세션." /></p>

`lit now 자세히`는 어느 세션에서든 더 긴 화면을 엽니다. 먼저 지금 할 일과 한눈에 보는 개수, 이정표, 최근에 한 일, 아직 할 일,
잊지 말 것이 나오고, 세션마다의 카드와 상자에 담은 다음 한 걸음이 이어집니다.

<p align="center"><img src="./assets/gallery/adhd-brief.webp" width="720" alt="lit now 자세히 보드를 터미널 창에 뜬 모습. 지금 할 일 줄, 한눈에 보는 개수, 이정표, 최근에 한 일과 아직 할 일, 잊지 말 것, 지금까지 한 일과 지금 하는 일과 다음 줄, 실행 중 하나와 답을 기다리는 하나인 세션 카드 두 개, 상자에 담은 추천 다음 단계가 보인다." /></p>

단계 길은 호스트 상태 줄 명령에 쓸 한 줄로도 나옵니다. `litcodex statusline`.

<p align="center"><img src="./assets/gallery/statusline.webp" width="900" alt="litcodex statusline의 한 줄. LIT 불꽃, lit-loop, 단계 길 interview, plan, work 2/5, review, done, 그리고 Bash 0:00." /></p>

### 확장 팩으로 만든 파일

아래 네 파일은 확장 팩 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)의 스킬로 만들었습니다.
발표자료, 랜딩 페이지, P&ID, 3D 렌더이고 수치는 모두 예시 자료입니다. 팩을 넣는 방법은 [확장](#확장)에 있습니다.

<p align="center"><img src="./assets/gallery/deck-newsroom.webp" width="290" alt="열한 장짜리 한국어 뉴스룸 스타일 덱의 한눈 보기. 핵심 수치 세 개가 있는 표지, 목차, 선과 막대 차트, 설문 쪽, 동별 표, 타임라인, 출처 쪽, 마무리 요약이 따뜻한 흰 바탕에 주황색 계열 하나로 이어진다." /> <img src="./assets/gallery/page-landing.webp" width="290" alt="이용 브리핑 서비스의 네오 브루탈리즘 랜딩 페이지. 1440픽셀 너비에서는 노란색에서 연보라로 번지는 히어로에 큰 1.28M 수치와 테두리 있는 통계 카드 두 개가 있고, 그 옆에 390픽셀 너비에서 한 열로 쌓인 같은 히어로가 있다." /> <img src="./assets/gallery/pid-reactor-feed.webp" width="290" alt="장치를 실제 모양대로 그린 A2 한 장짜리 반응기 원료 공급 계통 P&ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101이 있고 범례 열과 표제란이 있다." /></p>
<p align="center"><img src="./assets/gallery/lab-rig-render.webp" width="878" alt="가스 하이드레이트 실험 장치의 사실적 렌더. 작업대에 시린지 펌프, 가스 크로마토그래프, 유리 수조에 담긴 관찰 셀이 있고, 한쪽 끝에 빨간 가스 실린더가 서 있으며, 칠러가 검은 호스 두 개로 수조에 이어진다." /></p>
<p align="center"><sub>팩의 예시입니다. 위 셋째 그림의 P&amp;ID는 반응기 원료 공급 계통이고, 3D 렌더는 실험 장치의 P&amp;ID에서 <code>3d-plant</code>로 만든 것입니다.</sub></p>

## 핸드오프를 LitCodex에 맡기기

긴 세션은 컨텍스트 창을 채우고, 다음 컨텍스트는 이번에 배운 내용을 모른 채 시작합니다. `handoff`를 직접 보내도
되지만 제때 알아차려야 하니, 자동 핸드오프가 그 시점을 대신 알아차립니다. 기본으로 켜져 있고 컨텍스트 창의
40%에서 동작하며, `lit-handoff auto off`로 끌 수 있습니다. 다른 퍼센트로 바꾸려면 아래 문장을 프롬프트 전체로
보내면 됩니다.

```text
lit-handoff auto on 60
```

LitCodex가 바로 답하고, 이 프롬프트는 모델에게 가지 않습니다. `on 60`만 보내면 60%에서 핸드오프를 저장한 뒤
`/compact`를 실행하라고 안내합니다. 대신 `lit-handoff auto on 60 compact`를 보내면 이 명령이 프로젝트의
`.codex/config.toml`에도 퍼센트를 적어 두기 때문에, Codex에서 신뢰한 프로젝트라면 핸드오프가 저장된 직후 Codex가
스스로 대화를 압축합니다. (아래 그림은 `compact`가 생기기 전에 찍었고, 그림 속 답장은 지금의 `on 60 compact` 답장입니다.)

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-on-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-on-light.webp" width="764" alt="Codex 터미널 창입니다. &quot;lit-handoff auto on 60&quot; 프롬프트 아래에 &quot;Blocked by hook&quot;과 답장 &quot;Automatic handoff is ON at 60%. When a conversation reaches 60% of the context window, Codex is asked to save a handoff. After the handoff is saved you will be asked to run /compact yourself.&quot;가 보입니다." /></picture></p>

`lit-handoff auto status`는 지금 설정을 알려 주고, `lit-handoff auto off`는 기능을 끄면서 숫자는 다음을 위해
남겨 둡니다.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-status-off-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-status-off-light.webp" width="764" alt="프롬프트 두 개가 있는 Codex 터미널 창입니다. &quot;lit-handoff auto status&quot; 아래에 &quot;Automatic handoff is ON at 60% (set by command). After the handoff is saved you will be asked to run /compact yourself.&quot;가 나오고, 이어서 &quot;lit-handoff auto off&quot; 아래에 &quot;Automatic handoff is OFF. Your last percent (60%) is kept for next time.&quot;가 나옵니다." /></picture></p>

턴이 정한 퍼센트 이상에서 끝나면 모델이 핸드오프를 저장하고, 다른 일은 시작하지 않은 채 한 줄로 알려 줍니다.
Codex가 스스로 압축하지 않는 경우라면 그 한 줄이 `/compact`를 실행하라고 안내하고, 기본값에서는 Codex가 대신 압축하게 하는
명령 `lit-handoff auto on compact`도 함께 알려 줍니다. 압축이 끝나면 다음
컨텍스트는 방금 저장한 핸드오프에서 시작합니다.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-saved-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-saved-light.webp" width="764" alt="Codex 터미널 창입니다. 모델이 남긴 &quot;Handoff saved. Run /compact now.&quot; 줄 아래에 &quot;/compact&quot; 프롬프트가 보입니다." /></picture></p>

환경 변수, doctor 줄, 아직 신뢰하지 않은 프로젝트에서 일어나는 일은 [자동 핸드오프 안내](./auto-handoff-Ko-KR.md)에
있습니다.

## LIT 카드 보기

실시간 카드가 어디에 뜨는지는 Codex를 어디서 쓰는지에 따라 다릅니다.

| Codex를 쓰는 곳 | 카드를 보여 주는 것 |
| --- | --- |
| Codex 데스크톱 앱 | 스레드 안의 카드 |
| 터미널 `codex`, 두 번째 창이 있을 때 | 그 창의 `litcodex hud` |
| 터미널 `codex`, 창 하나 | `litcodex sunset on`을 한 번 실행한 뒤 그냥 `codex`, 더 부드러운 움직임은 `litcodex run` |

### Codex 앱에서

Codex 데스크톱 앱에서는 LitCodex가 스레드 안에 작은 LIT 카드를 보여 줄 수 있습니다. 카드에는 지금 돌아가는 LIT 스킬,
워크플로 지도와 현재 단계, 그리고 지금 실행 중인 도구와 경과 시간이 나옵니다. 에이전트가 일하는 동안 카드는 저절로
새로 고쳐지고, 아무 일도 없을 때는 천천히 확인합니다.

<p><img src="./assets/app-card/app-card-thread.webp" width="764" alt="Codex 데스크톱 앱의 스레드. &quot;lit add a --version flag that prints the package version, with a test&quot; 프롬프트 아래에 &quot;Worked for 48s&quot;와 LIT 카드가 있고, 그 아래에 에이전트의 요약이 이어진다. 카드에는 LIT · lit-loop와 오른쪽의 DONE ✓, 지도 work ✓, review, done ✓, &quot;✓ turn done in 49s&quot; 줄, 그리고 컨텍스트 사용량, 주간 사용량, git 브랜치, 프로젝트 이름이 담긴 아랫줄이 보인다." /></p>

<p><img src="./assets/app-card/app-card-done.webp" width="760" alt="턴이 끝난 뒤 LIT 카드를 가까이 본 모습. 머리에 LIT · lit-loop와 DONE ✓, 워크플로 지도 work ✓, review, done ✓, &quot;✓ turn done in 49s&quot; 줄, 아랫줄에 ctx 16%, 1w 7%, git master, lit-card-demo가 있다." /></p>

> [!NOTE]
> 카드는 앱의 MCP Apps 기능이 있어야 보입니다. OpenAI는 이 기능을 아직 개발 중으로 표시하고 있고, LitCodex가 대신
> 켜지는 않습니다. 터미널 `codex`는 카드를 그릴 수 없으므로 같은 요청이 지도를 글로 보여 주고, `litcodex doctor`에는
> `card:` 줄이 나옵니다.

별도의 앱용 에디션은 없습니다. 설치 프로그램이 등록하는 플러그인 하나가 데스크톱 앱에서 이 카드를 그립니다(위
사진이 그 앱입니다). 데스크톱 카드 밖의 앱 표면은 아직 검증되지 않았습니다. 앱에는 카드 옵션을 고치는 화면이
없으므로, 터미널에서 `litcodex config`로 바꾸면 다음 세션의 카드가 따라갑니다.

설치 프로그램 없는 플러그인만 설치하려면: 설치 프로그램은 번들 마켓플레이스를
`$CODEX_HOME/marketplaces/litcodex/`에 등록하고 거기서 `litcodex` 플러그인을 설치합니다. 플러그인만 설치하려면
그 마켓플레이스 폴더를 Codex에 등록하고 플러그인을 거기서 설치하세요. 설치 프로그램이 쓰는 상태줄, 푸터,
에이전트 파일과 훅은 이 경로에 포함되지 않습니다. 마켓플레이스를 게시하는 일은 설치 프로그램이 아니라 사용자의
몫입니다.

언어 서버와 MCP 도구: 코드 탐색과 진단은 Codex 자체 기능이고, `lsp`와 `lsp-setup` 스킬은 셸에서 `tsc` 같은
검사 명령을 실행합니다. 플러그인의 MCP 서버는 카드와 푸터 도구만 싣습니다. wikify 조회는 컴포넌트 CLI로,
공개 페이지는 `lit-fetch` 스킬 스크립트로 읽습니다.

<details>
<summary>LIT 프롬프트마다 새 카드가 열리는 이유</summary>

앱은 카드를 처음 그린 자리에 그대로 두기 때문에, 대화가 길어지면 카드가 화면 위로 밀려 올라갑니다. 그래서 LIT를
시작하는 프롬프트마다 가장 최근 턴 옆에 새 카드가 열리고, 앞선 카드는 그 턴이 어떻게 끝났는지만 담은 한 줄로 접힌
뒤 더는 새로 고치지 않습니다. LIT를 시작하지 않는 프롬프트에는 카드가 따로 열리지 않고, 가장 최근 카드가 계속
진행을 보여 줍니다.

</details>

### 두 번째 창에서

터미널 `codex`를 쓰는 동안에도 LIT 카드를 옆 창에 띄워 둘 수 있습니다. 터미널 창이나 탭을 하나 더 열고, 아무 폴더에서나
이렇게 실행하세요.

```bash
litcodex hud
```

LIT가 가장 최근에 움직인 Codex 세션을 찾아 그 카드를 실시간으로 보여 주고, 다른 LIT 세션에서 작업하면 HUD도 그
세션으로 옮겨 갑니다. 한 세션만 계속 보려면 `--session <id>`를, 화면 하나만 찍고 끝내려면 `--once`를 붙이세요.
끝낼 때는 Ctrl-C를 누르면 되고, 터미널 화면도 원래대로 돌아옵니다.

<p><img src="./assets/app-card/hud-lanes.webp" width="760" alt="어두운 터미널의 litcodex hud. 둥근 네온 테두리 위쪽에 LIT · lit-loop와 WORK가 있고, 안에는 interview, plan, work 2/5, review, done 단계 지도와 작업 게이지, 세 자식 에이전트, 바다 위로 지는 해가 있습니다. 아래 테두리에는 ctx 24%, 5h 22%, 1w 54%, git main과 프로젝트 폴더가 적혀 있습니다." /></p>

<p><img src="./assets/app-card/hud-done.webp" width="760" alt="완료가 기록된 뒤의 같은 카드. 초록 테두리와 DONE, task 5/5가 보이고 해는 멈춰 있습니다." /></p>

<details>
<summary>HUD가 보여 주는 것과 건드리지 않는 것</summary>

카드에는 지금 돌아가는 LIT 스킬, 워크플로 지도와 현재 단계, 다음에 할 작업, 그리고 지금 실행 중인 도구와 경과
시간이 나옵니다. 세션 id 앞부분, 프로젝트 폴더, 마지막으로 소식이 온 시각도 함께 적힙니다.

배경이 어두운 트루컬러 터미널에서는 HUD가 테두리를 두른 카드 한 장으로 그려집니다. 제목에는 지금 도는 스킬과 상태
(`WORK ●`, `YOUR TURN`, `REVIEW 3/5`, `DONE ✓`)가 있고, 안에는 단계 지도와 작업 게이지, 일하는 자식 에이전트, 쓰고 있는
LIT 스킬이 있습니다. 아래 테두리에는 컨텍스트 사용량, 5시간과 주간 한도, 브랜치, 폴더가 적힙니다. LIT에 기록이 있는 것만
그립니다. 카드가 비워 둔 칸에는 반쯤 잠긴 해와 별, 바다가 있어 LIT가 일하는 동안 움직입니다. 내 차례가 되면 테두리가
호박색으로, 완료가 기록되면 초록색으로 바뀝니다.

테두리는 창 너비가 40칸 이상, 해는 60칸 이상일 때 나옵니다. 더 좁은 창, 트루컬러가 아닌 터미널, 배경이 밝은 터미널(HUD가
터미널에 묻거나 `COLORFGBG`를 읽어 압니다), `NO_COLOR`, `--once`에서는 테두리 없는 줄로 나옵니다. 알약과 게이지의 끝은 둥근 모양을 직접 그리는
터미널이거나 Nerd Font가 설치되어 있으면 둥글게 나옵니다(`litcodex install`과 `litcodex update`가 글꼴을 넣습니다). 둘 다 아니면
게이지는 칸 수 그대로 두고 둥근 끝과 대괄호를 그리지 않습니다. 네모 글자가 보이면 [문제 해결](#문제-해결)을 보세요.

HUD는 LIT가 남겨 두는 작은 기록을 읽습니다. 테두리 카드의 컨텍스트와 한도 숫자를 위해서는 그 세션의 Codex 로그 끝부분도
보는데, 5초에 한 번까지만, 그리고 파일이 바뀌었을 때만 읽습니다. 파일은 하나도 쓰지 않고 Codex에 말을 걸지도 않으니 언제
닫아도 Codex 세션은 그대로 이어집니다. 읽을 수 없는 기록이 있으면 `cannot read …` 한 줄로 알려 줍니다. macOS에서 확인했고,
Linux와 Windows 터미널은 아직 확인하기 전입니다.

</details>

### 색 넣기

훅이 찍는 LIT 카드는 기본으로 색 없이 나옵니다. 터미널 `codex`(0.162 이상)는 카드를 색으로 그릴 수 있습니다. 끝난 단계는
초록, 지금 단계는 굵은 주황, 남은 단계는 흐리게 보입니다.

```bash
litcodex screen-status on
```

색은 터미널 `codex`만 그리니, 터미널 `codex`를 쓸 때만 켜세요. Codex 데스크톱 앱과 IDE 확장은 색 코드를 훅 줄에
글자 그대로 보여 주고, 훅은 어느 클라이언트가 보여 주는지 알 수 없습니다. 색을 끄면 카드는 같은 말을 색 없이 보여 줍니다.

<details>
<summary>끄기, 상태 확인, 우선 설정, 한 줄 상태</summary>

`litcodex screen-status off`로 끄고 `status`로 확인합니다. 훅은 창의 배경을 볼 수 없으니 흰 창은 직접 골라 주세요.
`litcodex screen-status light`를 고르면 글자가 창의 글자색 그대로 나오고, `dark`로 되돌립니다. 24비트 색이 없는 터미널에서는
`litcodex screen-status 256`을 쓰고, `truecolor`로 되돌립니다. 설정은 `$CODEX_HOME/litcodex/screen-status.json`에 남고,
`LITCODEX_SCREEN_STATUS=1` 또는 `0`이 그보다 먼저 적용되며, `NO_COLOR`가 있으면 카드는 색 없이 나옵니다.

`litcodex statusline`은 같은 상태를 `🔥 LIT · lit-loop  ● work ── ○ review ── ○ done  · Bash 0:12`처럼 한 줄로 출력합니다.
명령을 실행해 상태 줄을 채우는 터미널이나 도구에 쓰면 됩니다.

</details>

### Tern 터미널에서

[Tern](https://docs.stencil.so/tern)은 `codex`를 자기 채팅창으로 엽니다. 그 창에는 LIT 카드도 푸터도 저절로는 나오지 않습니다. 작은 플러그인
하나가 둘 다 채팅 안에 넣고, 사이드바에는 채팅 목록을 넣어 줍니다.

- 카드는 입력칸 위에 섭니다. 상태(`WORK`, `REVIEW`, `YOUR TURN`, `DONE`), 단계, 계획의 진행 수와 다음 할 일, 기다리는 일, 지금 도는 도구와
  시간, 도우미 셋까지, 스킬이 나오고, 맨 아랫줄에 컨텍스트, 브랜치, 모델이 나옵니다. Codex가 일하는 동안에는 터미널에서처럼
  움직입니다. 지금 단계의 뱃지가 숨 쉬고, 그 뱃지와 쓰는 스킬 위로 빛이 지나가고, 테두리를 따라 혜성이 돌고, 별이 깜빡이고 바다가 일렁입니다.
  쉴 때, 시스템이나 Tern이 움직임을 줄일 때, `litcodex config motion subtle`(또는 `off`)이나 `litcodex config look still`로 정해 두었을 때는 멈춥니다.
- 상태 줄은 입력칸 아래에 섭니다. 버전, 모델, 컨텍스트, [자동 핸드오프](#핸드오프를-litcodex에-맡기기) 퍼센트를 직접 정했다면 `handoff@40%`, 5시간과 주간 한도와 리셋까지 남은 시간(`↻ 2h5m`),
  브랜치가 나오고, 그 밑에 마지막에 한 말이 나옵니다.
- 아직 아무 말도 안 한 채팅에는 카드 위에 큰 LIT 그림이 나오고, 그 밑에 LitCodex의 이름과 버전이 나옵니다. `lit` 작업을 시작하면 6초 동안 그림이 다시 나와 `LIT IGNITED`와
  무엇을 시작했는지 알려 줍니다. 높이가 560 px보다 낮은 채팅에는 나오지 않습니다.
- 카드 맨 아랫줄은 지금 누구 차례인지 알려 줍니다. Codex가 일하는 동안에는 이 작업이 이 컴퓨터에서 보통 얼마나 걸리는지(`usually 4–8 min`),
  계획을 따라가는 중이면 얼마나 남았는지(`about 13–19 min left`) 나옵니다. 최근 20번 가운데 중간 절반의 시간이고, 다섯 번째부터 나옵니다. 쉴 때는
  `helpers still work`나 `nothing waits for you`가 나옵니다. 내 답을 기다릴 때는 카드가 무엇을 기다리는지 말하므로 이 줄은 나오지 않습니다.
- 사이드바의 목록에는 어느 탭에 있든 이 창의 Codex 채팅이 모두 나옵니다. 내 답을 기다리는 채팅(`?`)이 맨 위에 오고, 마지막 차례가 실패한
  것(`!`), 다른 곳을 보는 사이에 끝난 것(`✓`), 일하는 것, 쉬는 것이 차례로 이어집니다. 채팅마다 제목, 단계, 계획의 진행 수, 보통 걸리는 시간이 나오고,
  그 밑에 도우미가 여섯까지 맡은 일, 이름, 도구, 시간과 함께 나옵니다. 채팅을 누르면 그리로 가고, 맨 윗줄을 누르면 목록이 접히며 Tern이 이것을 기억합니다.
  Codex 채팅이 없으면 목록도 없습니다.
- 내 답을 기다리는 채팅에는 마지막 답 끝에 있는 질문이 80자까지 나오고, 질문을 찾지 못하면 일반적인 말이 나옵니다. `lit approve`를 기다리는 단계가
  있으면 질문보다 그것이 먼저 나옵니다. 그 줄 끝에는 얼마나 기다렸는지, 또는 끝나거나 실패한 지 얼마나 됐는지 나옵니다. 이 표시는 플러그인을 다시 불러와도
  남아 있고, 그 채팅을 보거나 채팅이 다시 일하면, 또는 하루가 지나면 사라집니다. 컨텍스트가 80% 이상 찬 채팅에는 경고 표시와 퍼센트가 붙습니다.
- Tern 명령 팔레트의 `Next Codex chat that needs me`는 나를 기다리거나, 실패했거나, 못 본 사이에 끝난 다음 채팅으로 차례차례 데려갑니다. 정해진
  단축키는 없고, Tern에서 직접 정할 수 있습니다.

Codex는 뒤에서 돌던 명령이 언제 끝났는지 훅에 알려 주지 않습니다. 그래서 카드도 목록도 "아무것도 돌지 않는다"고 말하지 않고, 돌려 둔 명령의 이름도
나오지 않습니다. 도우미가 맡은 일은 Codex가 이름을 붙였을 때만 나오고, 아니면 도우미의 이름만 나옵니다.

둘 다 Tern에 정해 둔 글꼴로 나오고, 입력칸과 함께 움직이므로 아무것도 가리지 않고, 나란히 연 채팅에도 저마다 자기 것이 있습니다. 상태 줄이 한 줄에 다 안 들어가면 다음 줄로 이어지고, 휴대폰에서는 단계도 그렇게 이어집니다. 높이가 460 px보다 낮은 채팅에서는 각각 한
줄만 남습니다. 모르는 숫자는 `--%`로 나오고, 컨텍스트와 한도는 첫 답이 끝난 뒤에 나옵니다. 창을 잘게 나누어 두 채팅이 창의 같은 가장자리에
닿으면(한 줄로 쌓은 넷 가운데 가운데 둘처럼) 서로 구별할 수 없어서 그 둘에는 카드를 그리지 않습니다.

휴대폰의 Tern을 이 컴퓨터에 연결하면 거기에도 둘 다 나옵니다. 휴대폰에 설치할 것은 없습니다. 휴대폰의 카드는 10초쯤 안에 따라오고 움직이지 않으며,
지금 도는 도구는 빠집니다. 상태 줄은 필요한 만큼 다음 줄로 이어지고, 키보드가 올라오면 각각 한 줄만 남으며, 최근 채팅 여덟 개쯤까지 카드가 나옵니다. 다른 컴퓨터의
Tern 창에는 나오지 않습니다.

```bash
litcodex tern install
```

무엇을 하는지 보여 준 뒤 물어보고, `--yes`를 붙이면 바로 합니다. Tern이 있는 컴퓨터에서는 `litcodex install`과 `litcodex update`가 한 번
묻고, 아니오라고 하면 기억합니다. 한 번 넣으면 그다음부터는 업데이트할 때 함께 새 판으로 바뀝니다.

macOS, Linux, Windows에서 모두 됩니다. LitCodex는 `PATH`와 Tern이 스스로 설치되는 자리에서 Tern을 찾습니다. Tern을 나중에
설치했다면 다음 설치나 업데이트 때 물어봅니다. Windows에서 휴대폰용
부분은 파일 링크를 쓰는데, Windows는 개발자 모드나 관리자에게만 이것을 허락합니다. 안 되면 카드는 컴퓨터에만 나옵니다.

Windows용 Tern의 WSL 탭에서는 WSL 안에도 Tern이 설치되어 있으면 `codex`가 Tern의 채팅으로 열립니다. 그 창은 Windows에 있는 플러그인만
읽습니다. 그래서 WSL에서 `litcodex tern install`을 실행하면 두 Tern에 모두 카드를 넣고, 이미 카드를 쓰고 있다면 업데이트할 때 Windows용
Tern에도 넣어 줍니다. 카드는 그 뒤에 여는 WSL 탭부터 보입니다. `status`, `remove`, `uninstall`도 두 곳을 함께 다룹니다. Windows용 Tern에서 직접
뺀 카드는 `tern install`을 다시 실행할 때까지 넣지 않고, 휴대폰용 부분은 이 방법으로 들어가지 않습니다. WSL 안에 Tern이 없다면 `codex`는
보통 터미널에서처럼 돌고 LitCodex의 카드와 푸터도 평소처럼 나오며, LitCodex는 Windows용 Tern을 건드리지 않습니다.

<details>
<summary>빼는 법과 읽는 파일</summary>

`litcodex tern remove`로 빼고, `litcodex tern status`로 들어 있는지 확인합니다. `litcodex uninstall`도 이 카드를 함께 뺍니다. Tern 플러그인은
사용자와 같은 권한으로 돌기 때문에, LitCodex는 Tern의 `tern plugin install`로만 넣고 Tern 설정은 바꾸지 않습니다. LitCodex가 넣지 않은
같은 이름의 플러그인, 링크로 걸어 둔 것, 직접 고친 사본은 바꾸지도 지우지도 않고 자리만 알려 줍니다.

이 컴퓨터에서 도는 채팅만 보여 줍니다. 다른 컴퓨터에 연결한 칸의 상태는 나오지 않습니다. 훅은 칸마다 `$CODEX_HOME/litcodex/tern/`에 작은 파일
하나를 둡니다. 나만 읽을 수 있고, 이름, 숫자, 시각, 그리고 마지막에 한 말의 앞 120자(키와 비밀번호는 뺍니다), Codex가 도우미의 일에 붙인 이름만 있습니다. 채팅의 다른 내용은 없습니다. 채팅이 끝나면
지워집니다. 보통 걸리는 시간은 `$CODEX_HOME/litcodex/lit-loop/tern-times.json`에서 옵니다. 역시 나만 읽을 수 있고, 작업 이름과 걸린 초만 있습니다. 10초보다 짧거나
6시간보다 긴 차례는 세지 않습니다. `CODEX_HOME`이 여러 개면 `litcodex tern install`을 실행할 때의 것을 따라갑니다.

사이드바에 질문을 보여 주려고 플러그인은 채팅마다 마지막 답을 Tern에서 읽지만, 그 내용은 저장하지 않습니다. 채팅이 언제 끝났고 실패했고 기다리기 시작했는지는
Tern 안의 플러그인 데이터에 칸 번호와 시각으로만, 길어야 하루 동안 남습니다.

휴대폰은 컴퓨터의 플러그인을 돌리지 않지만 스타일 파일은 받습니다. 그래서 작은 플러그인 `litcodex-phone`이 하나 더, 첫 번째와 함께 들어가고 함께 빠지며
위 폴더의 `phone.css`에 담긴 카드를 실어 나릅니다. 휴대폰이나 다른 컴퓨터가 이 Tern에 연결되어 있는 동안에는 카드가 Tern의 연결로 그 기기에 전해집니다.

</details>

### Codex 맨 아래에

```bash
litcodex sunset on
```

Codex 0.172부터는 터미널 `codex`의 맨 아래 상태줄을 플러그인이 그릴 수 있습니다. 이 명령을 한 번 실행하면 그 자리에 노을이
뜹니다. `codex`는 늘 쓰던 대로 켜면 되고, 입력창 아래 세 줄에 LIT 스킬, 워크플로 지도, 원래 쓰던 상태줄 항목이 해와 나란히
나옵니다. Codex가 일하는 동안 1초에 한 번쯤 움직이고, 쉴 때는 멈추고, 내 차례가 되면 호박색으로 바뀝니다. 창이 24줄이나
64칸보다 작으면 한 줄로 줄어듭니다. 설치할 때도 한 번 물어봅니다.

Codex의 실험 기능이라 켜기 전에는 꺼져 있습니다. `litcodex sunset off`를 실행하면 원래 상태줄이 돌아오고, 직접 고른 다른
상태줄은 건드리지 않습니다.

### 한 터미널에서 Codex 아래에

```bash
litcodex run
```

같은 터미널에서 Codex를 띄우면서 맨 아래 몇 줄을 LIT 카드 자리로 남겨 둡니다. 어두운 트루컬러 터미널이 60칸 이상이면
`litcodex hud`와 같은 테두리 카드가 나오고, LIT가 일하는 동안 해와 별, 바다가 움직입니다. 창이 34줄 이상이면 아홉 줄,
24줄부터는 일곱 줄입니다. 그 밖의 터미널에서는 장면 없이 네 줄로 나옵니다. 지금 돌아가는 LIT 스킬과 턴이 시작된
뒤 지난 시간, 워크플로 지도, 지금 실행 중인 일과 경과 시간, 지금 할 체크리스트 항목입니다. Codex에 넘길 인자는 `litcodex run -- resume --last`처럼 `--` 뒤에 쓰면 그대로 전달됩니다.

> [!NOTE]
> 여기서는 Ctrl-Z로 Codex를 일시 정지할 수 없습니다(macOS, Codex 0.163.0에서 확인). Ctrl-C로 끝내거나, 작업 제어가
> 필요하면 그냥 `codex`를 실행하세요.

<details>
<summary>패널이 제자리를 지키는 방법과 물러나는 경우</summary>

Codex는 패널 줄 수만큼 짧은 가상 터미널에서 돌기 때문에 그 위 공간에 화면 전체를 맞추고, 입력하거나 스크롤하거나 창 크기를
바꿔도 패널은 제자리에 있습니다.

패널은 `litcodex run`을 시작한 뒤 이 폴더에서 움직이기 시작한 가장 최근 LIT 세션을 따라갑니다. 그 전에는 `lit <할 일>`을
입력해 보라고 알려 줍니다. `litcodex hud`와 같은 작은 기록만 읽고 파일은 쓰지 않으며, Codex가 끝나면 패널 줄을
지우고 터미널을 원래대로 돌려놓고 종료 코드는 Codex의 것을 그대로 돌려줍니다.

가상 터미널은 선택 패키지 `node-pty`로 만듭니다. 미리 빌드된 바이너리가 있는 환경이면 npm이 LitCodex와 함께
설치합니다. 이 패키지가 없거나, 터미널이 아닌 곳에서 실행했거나, 터미널이 40칸×12줄보다 작으면 안내 한 줄을 남기고
Codex를 평소처럼 띄웁니다. macOS에서 확인했고, Linux와 Windows 터미널은 아직 확인하기 전입니다.

</details>

## 어떻게 동작하나요

실행은 전부 Codex가 맡고, LitCodex는 훅과 스킬, 작은 CLI를 보탭니다. 아래 그림은 `lit` 프롬프트 하나가 훅을 지나
`.litcodex/lit-loop/`의 증거 기록과 턴 끝의 LIT 카드에 이르는 경로입니다.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/diagrams/lit-route.ko.dark.png">
    <img src="./assets/readme/diagrams/lit-route.ko.light.png" width="900" alt="번호가 붙은 여덟 단계. 1: 내 프롬프트, lit add input validation to the signup form. 2: UserPromptSubmit 훅 네 개(Start Work 이어받기, lit-loop, rules, wikify-knowledge)가 컨텍스트를 더한다. 3: Codex 에이전트가 $litcodex:lit-loop 스킬과 에이전트 역할을 읽는다. 4: 도구 호출마다 PreToolUse와 PostToolUse 훅이 돈다. 5: litcodex loop의 record-evidence와 checkpoint가 확인마다 pass, fail, blocked를 기록한다. 6: 기록은 .litcodex/lit-loop/의 brief.md, goals.json, ledger.jsonl, evidence/에 쌓이고 다음 lit이 다시 읽는다. 7: lit review를 부르거나 계획이 끝나면 review-work가 goal, quality, security, qa, context 리뷰 다섯 개로 판정한다. 8: Stop 훅이 LIT 카드를 그린다.">
  </picture>
</p>

<details>
<summary>경로를 한 단계씩</summary>

프롬프트를 보내면 모델이 읽기 전에 Codex가 `UserPromptSubmit` 훅 네 개를 먼저 돌립니다. `lit-loop`은 `lit`이라는
단어를 알아보고 LIT 마크와 모드를 붙이고, Start Work 훅은 진행 중인 `lit start work`를 이어받습니다. `rules`는
해당하는 프로젝트 규칙을, `wikify-knowledge`는 내가 승인한 로컬 지식을 보탭니다.

그러면 에이전트가 그 모드의 스킬(예: `$litcodex:lit-loop`)과 LitCodex 에이전트 역할을 읽고 일을 시작합니다. 도구를
부를 때마다 도구 훅도 함께 돕니다. Git 안전 검사, 문장 검사, 주석 검사, LSP 진단이 여기에 들어갑니다.

에이전트가 확인을 하나 마칠 때마다 `litcodex loop record-evidence`로 기록이 남고, `litcodex loop checkpoint`는
확인이 모두 통과해야만 목표를 닫습니다. 이 기록이 `.litcodex/lit-loop/`에 쌓이기 때문에 다음 `lit`이 어디서
멈췄는지 압니다.

`lit review`를 부르면 `review-work`가 리뷰 다섯 개로 판정하고, `lit start work` 계획은 언제나 이 리뷰로 끝납니다.
턴이 끝나면 Stop 훅이 LIT 카드를 그립니다.

</details>

같은 흐름을 작은 공정 플랜트로 그리면 이렇습니다. 왼쪽에서 `lit` 프롬프트가 들어오고 승인된 작업은 오른쪽으로
나가며, 리뷰 하나라도 떨어지면 전환 밸브가 작업을 루프로 돌려보냅니다.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/schematic/lit-plant.ko.dark.png">
    <img src="./assets/readme/schematic/lit-plant.ko.light.png" width="900" alt="Codex CLI의 lit 흐름을 그린 공정 흐름도. lit 프롬프트가 훅 네 개가 든 UserPromptSubmit 용기로 들어간다. 그냥 lit은 lit plan 용기를 우회해 작업 루프로 가고, lit plan은 그 용기를 거친다. 작업 라인은 분석계 AIC-101(record-evidence)을 지나며, 샘플 라인이 pass, fail, blocked를 .litcodex/lit-loop 원장 탱크로 보낸다. 원장은 다음 lit과 HANDOFF.md로 이어진다. 라인은 트레이 다섯 단의 review-work 컬럼으로 들어가고, 분석계 AIC-102가 리뷰 판정을 읽어 전환 밸브를 움직인다. 승인된 작업은 완료로, 재작업은 루프로 돌아간다. 아래 스트림 표는 줄마다 실어 나르는 것과 남는 곳을 적는다.">
  </picture>
</p>

<details>
<summary>플랜트 읽는 법</summary>

왼쪽에서 `lit` 프롬프트가 들어와 훅을 지납니다. 그냥 `lit`은 위쪽 우회관을 타고 곧장 작업 루프로 가고, `lit plan`은
계획 용기를 먼저 거치며, `lit start work`가 승인된 계획을 루프로 보냅니다.

샘플 라인은 확인 결과를 하나씩 모두 원장 탱크로 실어 보냅니다. 위 그림의 `.litcodex/lit-loop/` 폴더가 바로 이
탱크이고, 여기서 다음 `lit`과 `handoff`가 쓰는 `HANDOFF.md`로 이어집니다. 리뷰 컬럼의 트레이 다섯 단은 리뷰
하나씩입니다.

</details>

루프 CLI는 Codex의 native goal 도구를 쓸 때 따를 지침도 출력합니다. 도구가 있으면 에이전트가 그 지침을 따르고,
LitCodex가 그 도구를 직접 부르지는 않습니다. 로그인, 모델 접근, 권한, 모든 실행은 내 컴퓨터의 Codex 안에서
일어나니, 작업은 결과물과 실제로 돌린 확인을 보고 판단하세요. 더 자세한 내용은
[실행·상태 참고서](./usage-Ko-KR.md)에 있습니다.

Stop 훅은 그 턴에 무엇을 고쳤는지도 봅니다. `lit` 루프, litwork, Start Work 세션이 마지막으로 통과한 확인 뒤에 코드를
바꿨다면 프로젝트의 확인 명령을 적은 경고 한 줄을 붙입니다. `litcodex config receipt-gate enforce`로 바꾸면 경고 대신
턴을 붙잡고(프롬프트마다 최대 두 번), `off`로 끌 수 있습니다. `litcodex config verify-nudge on`은 어떤 세션이든 코드를
고친 뒤 확인을 한 번도 돌리지 않았으면 그 수정마다 한 번 턴을 붙잡습니다. 페이지, 스타일시트, 컴포넌트를 바꾼 `lit`
턴은 수정 뒤에 브라우저 점검(예: Playwright, agent-browser)이 깨끗하게 돌았거나, 답장에 `Interface limitation: <이유>`
한 줄이 있어야 끝납니다. 두 번 붙잡은 뒤에는 경고와 함께 끝납니다. README만 고쳤거나 확인 명령이 없는 프로젝트는
붙잡지 않습니다.

## 계획을 끝까지 맡기기

`lit start work <plan-name>`으로 계획을 시작하거나 계획 질문에 `yes`나 `go`로 답한 뒤 자리를 떠도 됩니다. LitCodex는
계획을 두 가지 방식으로 돌릴 수 있고, 설정 하나가 둘 중 하나를 고릅니다. 내가 직접 시작한 실행은 일하는 동안 아무것도
묻지 않습니다. 다른 방식은 바깥으로 나가는 몇 단계를 세워 두었다가 끝에 한 번 묻습니다. 두 방식 모두 같은 계획을 읽고,
같은 줄을 체크하고, 같은 방식으로 닫힙니다.

### 묻지 않는 실행

첫 단계 전에 LitCodex는 프로젝트 안의 비공개 Git 저장소(`.litcodex/snapshots.git`)에 프로젝트 사본을 저장합니다. 내 Git
기록, 인덱스, 훅은 건드리지 않습니다. 사본에는 `.git`, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` 파일, 5MB를 넘는
파일, 자기 Git 저장소를 가진 폴더가 들어가지 않습니다. 프로젝트가 500MB 또는 파일 5만 개를 넘으면 나머지가 들어갈 때까지 가장 큰
폴더부터 뺍니다. 뺀 폴더는 시작할 때와 끝 보고에서 이름을 알려 줍니다. 실행은 그런 폴더를 통째로 지우는 일을 거절하고, 그 안의
다른 변경이나 삭제는 되돌릴 수 없습니다. 최근 다섯 번의 실행까지 남습니다.

그다음 실행은 혼자 갑니다. 로컬 단계는 모두 실행하고, 짧은 목록의 동작만 거절합니다.

- 푸시, 배포, 태그, 버전 올리기, reset
- 실행 헌장 밖의 커밋, 그리고 merge, rebase, cherry-pick처럼 Git 기록을 바꾸는 모든 동작
- 비밀 파일과 설정, 저장된 자격 증명이나 Git 설정 전체를 출력하는 명령 포함
- `.git`, 실행 자신의 상태 폴더, 프로젝트와 임시 폴더 밖에 쓰기
- 내려받은 것을 셸로 바로 넘기는 명령, 그리고 관리자 권한을 요구하는 모든 명령

거절된 호출은 아무것도 보관하지 않고 아무에게도 묻지 않습니다. 실행의 건너뛴 단계 목록에 기록되고, 실행은 다음 줄로
넘어갑니다. 실행이 끝나면 보고 하나가 알려 줍니다. 끝낸 줄, `BLOCKED:` 이유가 붙은 줄, 건너뛴 단계(직접 실행해 볼 수
있는 명령 형태), 프로젝트를 되돌리는 방법입니다. 더 할 수 있는 줄이 없으면 실행은 입력할 답 없이 스스로 끝납니다.

**되돌리기 지점.** 끝 보고에는 그대로 붙여 넣을 수 있는 되돌리기 명령이 전부 적혀 있습니다. 이 명령은 저장된 파일을
실행이 시작될 때의 모습으로 다시 쓰고(그 뒤에 고친 파일도 예전 내용으로 돌아갑니다), 새로 만든 파일은 그대로 둡니다.
`--exact`를 붙이면 그런 파일도 치웁니다. 지워지는 것은 없습니다. 덮어쓰거나 치우는 파일은 먼저 `.litcodex/restored-over/` 안의
폴더로 옮기고, 답에서 그 폴더를 알려 줍니다.
실행이 내 컴퓨터 밖으로 내보낸 것은 사본으로 되돌릴 수 없고, 위에 적은 파일은 사본에 들어 있지 않습니다. 프로젝트에 Git이
없거나 사본을 만들지 못하면 실행은 그렇게 한 번 알리고 묻는 실행으로 돌아갑니다.

**바꾸기.** 설정 하나가 정하고, 바꾼 값은 다음 실행부터 적용됩니다.

```bash
litcodex config autonomy status      # 지금 값을 보여 줍니다
litcodex config autonomy ask         # 묻는 실행, 아래에 설명합니다
litcodex config autonomy zero-touch  # 묻지 않는 실행
```

아무것도 정하지 않으면 내가 시작한 실행(직접 친 `lit start work`, 또는 계획 질문에 `yes`나 `go`)은 묻지 않고, 모델이 혼자
시작한 실행은 묻습니다. `lit pause`는 돌고 있는 계획을 멈추고 `lit resume`은 다시 시작합니다. 두 방식 모두 같습니다.

### 묻는 실행

에이전트가 혼자 해서는 안 되는 단계, 예를 들어
`git push`, 배포, 프로젝트 밖 삭제에 닿으면 LitCodex는 실행을 멈추고 묻지 않습니다. 그 명령을 정확한 글자와
폴더 그대로 보관(park)하고, 에이전트에게 다음 줄로 넘어가라고 알리고, 사용자에게는 짧은 `LIT parked` 한 줄만
보여 줍니다. 그 줄에는 보관한 단계와 입력할 말이 들어 있습니다(`litcodex config park-notice off`로 줄만 숨길 수 있고,
단계는 그대로 보관됩니다). 프로젝트 안의 평범한 작업은 지금처럼 Codex 자체 샌드박스 안에서 그대로 돌아갑니다. 읽기와 수정,
저장소 자체의 test·check·lint·build 명령, `package.json`에 선언된 npm 스크립트(`npm test -- --watch=false`,
`npm run <script>`, 프로젝트 안 폴더를 가리키는 `npm --prefix <folder> …`), 프로젝트 안에 있는 스크립트가 여기에
들어갑니다. npm 스크립트라도 이름이 릴리스 단계처럼 보이거나, 본문이나 `pre`/`post` 훅, 또는 그것이 부르는 스크립트(세
단계 깊이까지)가 publish, 버전 올리기, dist-tag 옮기기, commit, push, tag, reset을 하거나 따라갈 수 없으면 보관합니다.
`until grep -q done logs/run.log; do sleep 30; done` 같은 기다림 루프는 안의 모든 단계가 읽기나 sleep뿐이면 바로
실행됩니다. 스크립트는 그 파일이
프로젝트에 실제로 있고 인터프리터에 LitCodex가 아는 플래그만 붙었을 때 실행되며, 모르는 플래그가 있으면 보관합니다. 그 밖의 명령은 모두
같은 방식으로 보관됩니다. LitCodex가 모르는 명령도, 아는 명령이지만 파일을 쓰거나 다른 프로그램을 돌리는 형태
(`system`, `getline`, 리다이렉트가 든 `awk`, `w`나 `e`가 든 `sed`, `sort -o`, `rg --pre`, `go run`, `npm install`)도 마찬가지입니다. 비밀 파일, Codex 설정,
Codex 홈, `.git/hooks`, `.git/config`, 실행 자신의 상태 파일은 계속 거부되고 보관되지도 않습니다. 저장된 자격 증명이나 Git
설정 전체를 출력하는 명령도 거부합니다.

에이전트가 할 수 있는 일을 다 하면, 질문이 여러 번 오는 대신 메시지 하나가 옵니다. 사용자를 기다리는 줄,
할 수 없는 줄, 보관된 명령 최대 여덟 개가 들어 있고, 명령마다 `[B]`(평범한 로컬 파일 작업), `[X]`(그 밖의 모든 것),
`[held]`(효과를 읽을 수 없어 절대 다시 실행하지 않는 명령) 표시가 붙습니다. 대답은 한 번이면 됩니다.

- `lit approve`는 보여 준 `[B]` 단계를 실행하고, 정확히 `lit approve x`라고 치면 `[X]` 단계를 실행합니다.
- `lit deny`는 전부 버리고 이번 실행이 끝날 때까지 거부합니다. `lit clear`(`lit 비우기`)는 held 단계까지 전부
  버리지만 아무것도 거부하지 않으므로, 아직 필요한 단계는 다시 보관될 수 있습니다.
- `lit skip-row`(또는 `lit skip-row 3`)는 기다리는 줄을 건너뜀으로 체크합니다.
- `lit pause`는 자동 진행을 멈추고 `lit resume`은 다시 시작합니다.

대답하면 단계는 보관된 순서대로 실행됩니다. 한 단계가 실패하면 같은 턴에 보관된 뒤 단계들은 목록에 남아 기다리고,
나머지는 그대로 실행됩니다. 본 지 30분이 넘은 목록에 대답하면 아무것도 실행하지 않고 지금 목록을 다시 보여 주며(push와 tag만 있고 그사이 바뀐 것이 없으면 바로 실행합니다),
다음 대답이 그 목록을 실행합니다. 12시간 동안 다시 요청되지 않은 단계는 만료됩니다. 한 대답에서 시간을 넘긴 단계는
다음 대답에서 다시 실행하지 않습니다. 직접 실행할 단계로 목록에 남고, 그 뒤의 단계들은 실행됩니다.

한계도 두 가지 알아 두세요. LitCodex는 명령의 글자를 읽을 뿐 스크립트가 하는 일을 읽지는 않습니다. 그래서 프로젝트
안의 스크립트는 작성자가 쓴 대로 무엇이든 할 수 있고, push도 예외가 아닙니다. 또 승인한 단계와 아래의 Done-when
확인은 LitCodex 훅에서 Codex 샌드박스 밖으로 실행됩니다. 그래서 LitCodex는 보여 준 목록을 봉인해 둡니다.
사용자가 본 뒤 실행 상태 안에서 바뀐 목록은 실행되지 않고, 실행이 시작된 뒤 바뀐 check 줄도 실행되지 않습니다.

메시지는 짧습니다. 나를 기다리는 줄이 먼저 나오고, 보관된 단계가 최신 순으로(대답은 보관된 순서대로 실행합니다), 그다음 칠 수 있는 대답이 한
줄로 나옵니다. 끝난 실행은 한 문장으로 닫힙니다. 평범한 읽기(`cat`, `ls`, `git status`, `git log`, `ps aux` 같은
흔한 `ps` 목록 형태)는 실행 폴더 안이면 보관하지 않고 바로 실행합니다. LitCodex가 아는 형태가 아닌 `ps`는 보관합니다. 가드가 확인할 수 없는 단계와 하위 에이전트 레인이 만든 단계는 실행할 수 있는
단계의 자리를 차지하지 않습니다. held 단계는 목록에서 실행되지 않으므로 `lit deny`나 `lit clear`만 그 자리를 비웁니다. 목록이 가득 차도 보관이
필요한 호출만 멈추고, 읽기와 프로젝트 자체의 확인·스크립트, 기다림 루프는 그대로 실행됩니다. 실행 헌장이
커밋을 허락해도 레인은 커밋하지 않습니다.

### 두 방식 모두에서

임시 폴더에 쓰는 일은 실행되고, 계획이 따로 한 줄로 허락한 폴더(`Scope roots: ../shared (read, write)`)도 그 계획을
`lit start work`로 직접 시작했다면 쓸 수 있습니다. 그 줄을 고치면 다시 입력하기 전까지 아무것도 허락하지 않습니다. 같은
프로젝트의 다른 Codex 세션은 실행 중에 읽기만 할 수 있고, 실행한 세션이 두 시간 동안 아무것도 하지 않으면 그 세션에서
`lit start work`를 입력해 실행을 넘겨받을 수 있습니다. `lit cancel`은 프로젝트의 어느 창에서든 실행을 끝냅니다. Codex 데스크톱
앱과 터미널 `codex`는 끝 보고와 받은편지함을 대화에 보여 줍니다. `codex exec`는 훅 메시지를 보여 주지 않으므로 거기서는
모델의 답을 통해서만 전해집니다.

사용자가 할 일이 없으면 실행은 스스로 끝납니다. 계획에 `## Done when` 절을 두고 ``check: `npm test` `` 같은 줄을
넣으세요. 모든 줄이 체크되고 그 확인이 통과하면 LitCodex가 실행을 완료로 표시하고 한 줄로 알려 줍니다. 계획에
`Run charter: commit on feat/x in .` 줄을 넣으면 그 브랜치에 커밋할 수 있고, `goal: native` 줄을 넣으면 항상 끝나는
조건으로 Codex 자체 goal을 켭니다.

`lit`이 없으면 LitCodex는 실행을 시작하지 않고, 스킬 단계를 불러오지 않고, 도우미를 부르지 않습니다. 짧은 상시 규칙과 안전
훅은 그대로 적용됩니다. 데이터 그래프, 다이어그램이나 P&ID 그리기를 로컬 감지기 몇 개가 알아보고, 맞는 확장 스킬이
설치되어 있으면 에이전트에게 제안합니다. 받을지는 에이전트가 정합니다. 핵심 스킬은 `lit`으로 부르므로 이렇게 제안하지 않습니다.
`이제 뭐 하면 돼?`처럼 지금 상황만 묻는 말에는 `lit now`와 같은 답이 나옵니다. 그 밖의 프롬프트에는 아무것도 붙지 않습니다. 저절로 불러오는 것은 없고, 내 컴퓨터 밖으로 나가는 것도 없습니다.

## 명령어

### Codex 작성창에서

| 입력 | 모드 | 하는 일 |
| --- | --- | --- |
| `lit` 또는 `lit-loop` | **lit-loop** | 오래 이어지는 루프에서 작업하며 증거를 체크포인트로 남김 |
| `litwork` | **litwork** | 결과 중심 작업, 수동 QA 증거 포함 |
| `lit-plan` 또는 `lit plan` | **lit-plan** | 계획만 작성: 증거와 마지막 완료 주장이 담긴 범위 있는 계획 |
| `deep-interview` 또는 `lit deep interview` | **deep-interview** | 계획만 작성: 모호한 요구를 질문으로 좁힘 |
| `lit brainstorm`, `lit ideation` 또는 `lit idea` | **lit-brainstorm** | 서로 다른 선택지를 많이 낸 뒤 고를 수 있는 짧은 목록으로 좁힘, 만들지는 않음 |
| `lit schematic` 또는 `lit-schematic` | **lit-schematic** | 실제 장비를 SVG, PDF, PNG로 그림 |
| `lit hijack` 또는 `lit-hijack` | **lit-hijack** | 다른 사람이 공개한 기법을 내 스킬로 옮김 |
| `lit now`, `lit 지금`, `lit 현황` 또는 `lit 어디까지` | **lit-adhd** | 이 세션의 상황과 지금 내가 할 일. 새 세션에서는 최근 세션들을 모은 카드. `lit now 자세히`는 전체 세션 보드. `lit adhd`와 `lit rewind`는 `lit now`와 똑같고, "내가 뭐하면 돼?"처럼 질문만 보내도 같은 답이 나옴 |
| `litgoal` 또는 `lit goal` | **litgoal** | lit-loop와 Start Work가 향해 갈 완료 기준을 정하고 유지 |
| `lit ultra-brainstorm <topic>` | **ultra-brainstorm** | 값싼 아이디어 에이전트를 몇 개 띄울지 묻고(100개 권장) 펼친 뒤, 심사한 상위 10개를 보여 줌. 만들지는 않음 |
| `lit team <goal>` | **lit-team** | 이 세션이 지휘함: 일을 나누고 서브에이전트, herdr 창 또는 worktree로 돌린 뒤 검증한 보고 하나를 돌려줌 |
| `lit-comprehend` 또는 `comprehend` | **lit-comprehend** | 작업 트리 밖에 자체 완결형 설명 자료 생성 |
| `review-work` 또는 `lit review` | **review-work** | 계획이나 끝난 작업을 읽기 전용으로 검토 |
| `review-plan` 또는 `lit plan review` | **review-work** | 읽기 전용 계획 검토. 계획의 오케스트레이션도 확인 |
| `litresearch`, `/litresearch` 또는 `lit research` | **litresearch** | 사실·가설·출처·불확실성을 나눠 적는 연구 저널 |
| `lit start work <plan-name>` | **Start Work** | 승인된 계획을 실행하고 증거를 남김. 내가 시작한 실행은 기본으로 아무것도 묻지 않음 |
| 정확히 단독으로 입력한 `handoff` | **lit-handoff** | 비밀값을 빼고 인수인계 문서를 만들거나 갱신 |
| 정확히 단독으로 입력한 `lit-scientific-visualization` | **lit-scientific-visualization** | 훅을 통해 출판용 시각화 어댑터를 불러옴 |

모드가 따로 없는 단어도 몇 개 더 있습니다. `lit workflow <task>`나 `lit ultracode <task>`는 호스트의 멀티 에이전트 워크플로를
제안하고, 내가 yes라고 답한 뒤에만 시작합니다. `lit prune`은 Codex가 세션마다 읽는 `AGENTS.md` 글에서 줄일 만한 줄을
보고하며 파일은 바꾸지 않습니다. `lit invite @<github-id>`는 누가 초대했는지 이 컴퓨터에만 기록합니다. `lit check-back`은
실행 중인 계획이 지난 보고 뒤에 한 일을 저장된 상태에서 보고합니다. `lit approve`, `lit deny`, `lit clear`, `lit skip-row`,
`lit pause`, `lit resume`, `lit cancel`은 Start Work 실행을 다룹니다.

<details>
<summary>모드 자세히</summary>

- **`lit-schematic`:** P&ID, PFD, 실험 장치 그림, 아이소메트릭 컷어웨이를 그립니다. 이런 요청을 담은 단독 `lit`도
  이 스킬로 이어집니다.
- **`lit-hijack`:** 게시물, 아티클, 저장소, PDF를 받아 출처와 라이선스를 먼저 적고, 원문 표현 없는 명세를 쓰고, 따로
  구현한 뒤 전후 비교로 증명합니다. `lit` 뒤에 하이재킹, 하이잭도 쓸 수 있습니다.
- **`lit now`:** `lit-adhd` 스킬입니다. `lit adhd`, `lit rewind`, `lit 어디까지`도 똑같은 요청입니다. 하던 일이 있는 세션인지 새
  세션인지는 Codex가 남기는 세션 기록을 보고 프롬프트 훅이 가려내어, 짧은 답 형식이나 카드 명령을 Codex에 건넵니다. 카드에는
  지난번에 본 뒤 바뀐 것(증거가 있는 완료만 셉니다), 할 일 하나와 정확한 입력, 이유와 안 하면 생기는 일, 나를 기다리는 다른 일
  최대 두 개, 어디까지 읽었는지가 나옵니다. push나 배포는 언제나 `네 확인 필요:` 질문으로만 나옵니다. `lit now 자세히`는 어느
  세션에서든 전체 KPI 보드를, `--here`, `--since 7d`, `--max 5`는 카드를 보여 줍니다. 뒤에는 이런 말이나 언어, 형식, 상황을 묻는
  질문만 붙일 수 있습니다(`lit now 영어로`). `lit now <할 일>`은 보통의 lit 작업입니다. 답은 평소 답하던 언어로, 언어를 말하면 그
  언어로 나옵니다. 따옴표나 코드 블록 안의 질문에는 반응하지 않습니다. 훅이 꺼져 있으면 `$litcodex:lit-adhd`로 같은 답을 부릅니다.
  `lit continue`는 멈춘 루프를 그 단계 그대로 되살립니다.
- **`litgoal`:** 목표와 기준을 lit-loop와 Start Work가 향해 가는 루프 상태에 연결합니다.
- **`lit-plan`:** 계획마다 마지막에 `## Done when` 확인 명령이 붙고, 줄마다 누가 하는지 적습니다. 다른 에이전트에게
  줄을 넘기는 계획에는 의존 행렬과 `## Orchestration` 절이 있어야 하며, 없으면 `plan check`가 실패합니다. 계획을
  승인할 때 LitCodex가 그 확인을 Codex `/goal` 한 줄로 바꾸고 `Approve plan and start work? (yes / yes goal / edit / no)`
  라고 묻습니다. 그 아래에 ``Goal for `yes goal`: /goal <조건>`` 줄이 붙습니다. 정확히 `yes`라고 답하면 목표 없이
  작업만 시작하고, 정확히 `yes goal`이라고 답하면 작업을 시작하면서 목표도 함께 겁니다. `go`만 보내도 `yes`와
  같게 답한 것입니다. 이 답들은 같은 세션에서 2시간 동안 통합니다. 답하기 전에는 프로젝트의 어떤 명령도 실행하지
  않습니다. 열린 줄이 하나도 없는 계획에는 목표를 내놓지 않고, 그때는 작업을 시작할지만 묻습니다.
- **`review-work`:** Start Work 전에는 계획 검토, 뒤에는 작업 검토를 합니다. 있는 것을 보고 모드를 고르며,
  `lit review plan` 또는 `lit review work`로 직접 지정할 수 있습니다. `review-plan`(또는 `lit plan review`,
  `lit 계획 리뷰`)은 계획 검토로 가는 별도 경로이며, 계획의 오케스트레이션도 확인합니다.

</details>

<details>
<summary>다음 lit이 모드를 이어 갈 때, 바꿀 때, 새로 시작할 때</summary>

세션의 첫 `lit …`은 전체 활성화를 보냅니다. 같은 모드를 다시 입력하면 그 모드가 이미 켜져 있다는 짧은 안내만 가고,
스킬 파일을 다시 읽거나 새 계획·목표를 만들거나 단계를 초기화하지 않습니다. `lit` 다음에 `lit plan`을 입력하면
모드가 바뀌므로 계획 활성화를 한 번 전체로 보냅니다.

단독 `lit`이나 `lit continue`는 모드를 바꾸지 않고 켜져 있는 모드를 이어 갑니다. 진행 중인 Start Work 계획, 발행된
계획, 열린 목표가 있으면 그 작업을 이어 간다고 알리고 새 계획을 만들지 않습니다. 작업도 진행 중인 일도 없이 단독으로
입력한 `lit`은 무엇을 시작할지 되묻습니다.

`lit new …`, `lit restart …`, 새 세션, 압축 직후의 첫 `lit`은 처음부터 전체로 보냅니다. Start Work는 프롬프트에
권한 부여가 들어 있으므로 항상 전체 활성화를 보냅니다.

</details>

### CLI 명령어

| 명령 | 하는 일 |
| --- | --- |
| `litcodex install` | LitCodex 플러그인과 훅 등록 |
| `litcodex doctor` | 설치, 루프 상태, 호스트 기능, 실제 적용된 설정 진단 |
| `litcodex tern install`, `remove` 또는 `status` | Tern의 Codex 채팅 안에 LIT 카드와 상태 줄을 넣거나 빼기. 먼저 물어봄 |
| `litcodex uninstall` | 플러그인과 LitCodex가 관리하는 설정 제거 |
| `litcodex update` | npm 레지스트리를 지금 확인해 가장 새 LitCodex를 설치. 검사를 통과하지 못한 사본은 되돌림 |
| `litcodex path` | 설치된 플러그인 폴더를 출력. 설치 전에는 설치 명령을 출력하고 종료 코드 1 |
| `litcodex extensions list`, `check`, `install`, `update`, `remove`, `prune-backups`, `prune-versions` | `~/.codex/skills/`에 있는 LitFamily 확장 17개 관리. 터미널에서는 물어본 뒤에 쓰고, 그 밖에서는 `--yes`가 있어야 씀. Codex는 확장마다 사본을 하나만 두므로 `prune-versions`가 지울 것은 없음 |
| `litcodex config` | 모든 설정을 값과 선택지와 함께 나열. 아무것도 쓰지 않음 |
| `litcodex config <key> <value>` | 설정 하나 변경. 키는 [설정](#설정)에 있음. 잘못된 키나 값은 종료 코드 64로 끝나고 아무것도 쓰지 않음 |
| `litcodex config autonomy zero-touch`, `ask` 또는 `status` | 다음 Start Work 실행을 묻지 않는 실행으로 할지 묻는 실행으로 할지 고름 |
| `litcodex config migrate` | 관리되는 Codex 설정을 미리 보거나 적용 |
| `litcodex why "<prompt>"` | 프롬프트가 어느 경로로 가는지, 그 경로를 고른 규칙과 함께 보여 줌. 아무것도 쓰지 않음 |
| `litcodex prune` | Codex가 세션마다 읽는 `AGENTS.md` 글을 토큰 추정치와 함께, 저장소 내용을 되풀이할 뿐인 줄과 함께 보고. 파일은 바꾸지 않음. 프롬프트 전체가 `lit prune`이면 같은 보고를 보여 줌 |
| `litcodex invite [@<github-id>]` | 누가 초대했는지 이 컴퓨터에만 기록. `invite`만 쓰면 공유할 문구를 출력. 프롬프트 전체가 `lit invite @<id>`여도 같음 |
| `litcodex sessions` | 이 프로젝트의 살아 있는 LIT 세션을 최신 순으로, 세션이 쥔 실행과 열린 목표와 함께 나열 |
| `litcodex evidence` | 목표의 기준, 도우미 레인, 관문을 출력. 아무것도 쓰지 않음 |
| `litcodex workflow-check` | Codex에 훅, 플러그인, 목표, 도우미 에이전트가 켜져 있는지 보고 |
| `litcodex workflow-stage <family> <stage>` | 카드의 워크플로 지도를 옮김(`main`, `research`, `loop`) |
| `litcodex install --permission-mode safe`, `balanced` 또는 `yolo` | 그 모드로 세션을 시작하는 Codex 플래그를 출력. LitCodex는 권한 설정을 쓰지 않음 |
| `litcodex hud` | 가장 최근 세션의 LIT 카드를 두 번째 터미널 창에 실시간으로 표시 |
| `litcodex screen-status on`, `off` 또는 `status` | 터미널 `codex`에서 LIT 카드에 색 넣기. `light`, `dark`, `truecolor`, `256`으로 창에 맞춤 |
| `litcodex sunset on`, `off` 또는 `status` | 터미널 `codex` 맨 아래에 LIT 노을 표시 |
| `litcodex statusline` | 상태 줄 명령에 쓸 수 있게 LIT 상태를 한 줄로 출력 |
| `litcodex run` | 같은 터미널 아래쪽에 LIT 패널을 띄운 채 Codex 실행 |
| `litcodex loop create` | 브리프에서 목표와 성공 기준 도출 |
| `litcodex loop status --json` | 루프 상태를 JSON으로 확인 |
| `litcodex loop run` | 다음에 실행할 수 있는 목표 선택 |
| `litcodex loop record-evidence` | 기준 하나의 통과·실패·차단 결과 기록 |
| `litcodex loop checkpoint` | 모든 기준을 통과했을 때만 목표 완료 처리 |
| `litcodex loop doctor` | 루프 상태 진단 또는 복구 |
| `litcodex loop steer --decision continue`, `narrow`, `widen`, `pivot` 또는 `stop`과 `--reason "<why>"` | 방향 결정을 기록. 자유 서술만으로는 거절하며, `loop status`가 마지막 결정을 보여 줌 |
| `litcodex loop unknown add`, `resolve`, `list` | 목표의 열린 질문을 기록하고, 열린 critical 질문은 완료를 막음 |
| `litcodex loop native-worker` | 목표 하나를 맡을 별도 Codex 세션 명령을 보여 주고, `--execute`면 시작 |
| `litcodex config receipt-gate off`, `shadow`, `enforce` | `lit` 코드가 마지막으로 통과한 확인 뒤에 바뀌면 경고(기본값 shadow)하거나 턴을 붙잡음 |
| `litcodex config verify-nudge on`, `off` | 코드 수정 뒤 확인이 없으면 턴을 한 번 붙잡음(기본값 off) |

### 설정

모든 설정은 명령 하나 뒤에 있습니다. `litcodex config`만 치면 설정을 값과 선택지와 함께 나열하고 아무것도 쓰지 않습니다.
`litcodex config <key> <value>`는 설정 하나를 바꿉니다. 훅은 다음에 돌 때 새 값을 읽고, `agentFile`과 `attribution`은
바로 적용됩니다. 카드 설정(`look`, `motion`, `accent`, `appearance`, `band`, `club`)은 Codex 앱 카드를 바꾸는 방법입니다.
앱에는 이 설정을 고치는 화면이 따로 없습니다.

| 키 | 선택지(첫 값이 기본값. 따로 적은 경우 제외) | 바뀌는 것 |
| --- | --- | --- |
| `autonomy` | 정하지 않음, `zero-touch`, `ask` | Start Work 실행이 바깥으로 나가는 단계를 다루는 방식. [계획을 끝까지 맡기기](#계획을-끝까지-맡기기) 참고 |
| `park-notice` | `on`, `off` | 묻는 실행이 단계를 보관할 때 대화에 나오는 `LIT parked` 줄 |
| `receipt-gate` | `shadow`, `off`, `enforce` | 마지막으로 통과한 확인 뒤 코드가 바뀌면 경고만 할지 턴을 붙잡을지 |
| `verify-nudge` | `off`, `on` | 코드 수정 뒤 확인이 없으면 턴을 한 번 붙잡을지 |
| `agentFile`, `attribution` | `on`, `off`. `keep`, `off` | 전역 `~/.codex/AGENTS.md`의 LitFamily 블록, 그리고 커밋에 AI 표기를 넣지 말라는 요청 |
| `mark` | `on`, `meta`, `off` | 확장 엔진이 만드는 파일의 표시 방식. 눈에 보이는 표시와 메타데이터, 메타데이터만, 또는 없음 |
| `club` | `on`, `off` | `litcodex invite`가 초대한 사람을 기록한 뒤 카드에 나오는 클럽 모양 |
| `look`, `motion` | `on`, `still`, `off`. `full`, `subtle`, `off` | 앱 카드의 테마와 움직이는 배경, 카드가 움직이는 정도 |
| `accent`, `appearance` | `sunset`, `amber`, `lime`, `violet`, `rose`. `auto`, `dark`, `light` | 카드 강조 색과 밝은·어두운 글자색 |
| `band` | `always`, `auto`, `off` | 카드를 항상 보일지, 작업 중에만 보일지, 보이지 않을지 |
| `notify` | `off`, `finish`, `finish+sound` | LIT 작업이 끝나거나 3분 이상 걸린 턴이 끝날 때 대화에 한 줄 |
| `spinner` | `on`, `off` | LIT 푸터의 `working`, Tern 카드의 `thinking` 대신 `blazing` 같은 불에 관한 말이 나옴. Codex가 직접 그리는 `Working` 줄은 그대로임. Codex에는 그 말을 바꾸는 설정이 없음 |
| `screen-status`, `sunset` | 같은 이름의 명령과 같음 | 터미널 `codex`의 색 카드와 푸터 노을 |
| `auto-handoff` | `litcodex config auto-handoff <percent\|off\|status>`로 모든 프로젝트의 기본값을 정함. Codex에서 `lit-handoff auto on <percent>`, `on <percent> compact`, `off`를 입력하면 그 프로젝트만 정함 | 컨텍스트가 정해 둔 퍼센트에 이르면 Codex에 핸드오프 저장을 요청할지. [자동 핸드오프 안내](./auto-handoff-Ko-KR.md) 참고 |

## 알아서 쓰는 스킬과 helper

프롬프트를 `lit`으로 시작하면 LitCodex가 맞는 스킬을 고르고, 각 스킬의 핵심 단계를 Codex가 따라갈 계획에 넣어 줍니다.
Codex는 `Skills: debugging use`처럼 한 줄로 밝히고 그 단계를 따릅니다. 자세한 내용은 스킬 파일에 그대로 있습니다. 스킬을
직접 고르려면 `lit +debug <task>`처럼 이름을 붙이세요.

작업이 크거나 위험하면 Codex가 helper도 부릅니다. LitCodex는 프롬프트의 말에서 얼마나 큰지, 얼마나 위험한지 읽고 작업을
짧은 사다리의 한 칸에 놓습니다.

- 저장소 전체를 살피는 일은 읽기만 하는 탐색 helper가 먼저 봅니다.
- 이름을 댄 여러 패키지에 걸친 일은 패키지마다 helper를 하나씩 두고, 파일을 쓰는 helper는 각자 `git worktree`에서 일합니다.
- 마이그레이션, 로그인·보안 코드, 릴리스 같은 위험한 변경은 끝내기 전에 새 검토 helper가 봅니다. 검토 helper는 약 5분
  안에서, 가장 있을 법한 실패부터 봅니다.
- 비슷한 항목이 수십 개면 먼저 helper 수와 비용을 알려 주고 한 번 묻습니다.

작은 수정은 한 번에 끝냅니다. `lit` 없는 프롬프트에는 스킬 단계도 helper도 붙지 않습니다.

## 작업 기록이 남는 곳

프로젝트의 루프 상태는 `.litcodex/lit-loop/` 아래의 `brief.md`, `goals.json`, `ledger.jsonl`과 증거를 모으는
`evidence/` 폴더에 있습니다. 파일은 한 번에 통째로 써서 중간에 끊긴 상태로 남지 않고, 목표 파일이 손상되면 버리지
않고 `.bak`으로 남겨 되살릴 수 있게 합니다. 이 기록은 이 컴퓨터에만 있고 Git과 패키지에는 들어가지 않습니다
([상태·복구 참고서](./usage-Ko-KR.md#루프-상태)).

## 설치 확인

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex doctor
```

`litcodex doctor`는 등록·훅·설정·호스트 기능을 확인하고, 문제가 없으면 All checks passed로 끝납니다.
`litcodex loop doctor`는 현재 프로젝트의 루프 상태를 확인합니다. 둘 다 설치 상태를 보는 검사이니, 로그인한
모델 작업과 자식 에이전트가 실제로 도는지는 작은 작업을 하나 맡겨 보면 알 수 있습니다.

doctor는 `OFFICIAL_BUILD` 줄도 출력하고, 내 사본이 다른 패키지나 저장소 이름을 달고 있으면 경고합니다.
`litcodex path`는 설치된 플러그인 폴더를, `litcodex workflow-check`는 Codex에 훅, 플러그인, 목표, 도우미 에이전트가
켜져 있는지를, `litcodex sessions`는 프로젝트의 살아 있는 LIT 세션을 보여 줍니다.

<details>
<summary>doctor가 제안하는 상태 줄과 창 제목</summary>

상태 줄과 터미널 제목은 Codex가 직접 그리고, 플러그인은 여기에 항목을 더할 수 없습니다. 검사를 모두 통과했는데
설정에 둘 중 하나라도 없으면 doctor가 붙여 넣을 `[tui]` 블록을 알려 줍니다. 이 블록을 넣으면 입력창 아래에는 모델과
추론 강도, 사용한 컨텍스트, 5시간·주간 한도, 작업 진행률, Git 브랜치가 뜨고, 창 제목에는 작업 중 스피너와 프로젝트
이름이 뜹니다.

Codex 안에서 `/statusline`과 `/title`로 직접 고를 수도 있습니다. doctor는 제안만 보여 주고 설정은 고치지 않습니다.

</details>

## 업데이트와 제거

`npm exec` 형식으로 설치했다면 새 버전 번호를 넣어 설치 명령을 다시 실행하세요. 전역 설치는 대화형 명령 뒤에
스스로 업데이트할 수 있고 대화형으로 실행한 `litcodex doctor`가 새 버전을 알려 줄 수도 있는데, 둘 다 끄려면
`LITCODEX_NO_UPDATE_CHECK=1`을 설정하세요. 자세한 내용은 [개인정보 안내](./privacy.md#registry-traffic-and-updates)에 있습니다.

Codex 안에서는 세션을 시작할 때도 하루에 한 번 정도 확인하는데, Codex 훅 검토에서 LitCodex 훅을 승인한 뒤에만 돌고
`codex exec`는 그 검토 화면을 띄우지 않습니다. 새 버전은 다음 Codex 세션부터 적용되고, 지금 어떤 상태인지와 무엇을
하면 되는지는 `litcodex doctor`가 알려 줍니다.

`litcodex update`는 이 일을 한 번에 합니다. 레지스트리를 지금 확인하고, 가장 새 버전을 설치하고, 새 사본이 검사를
통과하지 못하면 예전 사본을 되돌려 놓습니다. 새 버전은 `npm exec`로 실행해도 전역 npm 패키지로 설치하고(`npm install --global`),
거기서 Codex에 넣습니다.

LitCodex를 지우려면 아무 폴더에서나 아래 명령을 실행하세요. 플러그인과 LitCodex가 관리하는 설정을 지우고, 관련 없는
설정은 그대로 둡니다.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex uninstall
```

## 문제 해결

- **터미널 창이 바로 닫힙니다.** 계속 열려 있는 터미널을 열고 도움말, 설치, doctor를 하나씩 실행해 각 종료 코드를
  적어 두세요. 그다음 [단계별 확인](./npm-migration.md#isolated-local-trial)을 따르되, Codex는 직접 실행하세요.
- **`lit`을 넣어도 반응이 없습니다.** `litcodex doctor`를 실행하고 Codex에서 훅을 승인했는지 확인하세요.
- **`litcodex` 명령을 찾지 못합니다.** 위의 `npm exec` 형식을 쓰거나, npm 전역 bin 경로가 `PATH`에 있는지 확인하세요.
- **Codex 목표가 멈췄거나(paused) 막혔습니다(blocked).** `/goal resume`으로 재개하고 활성 상태인지 확인한 뒤
  `litcodex loop run --retry-failed`로 다시 시도하세요. 미완료 목표는 지우지 말고 남겨 두세요. 자세한 내용은
  [복구 참고서](./usage-Ko-KR.md#문제-해결)에 있습니다.
- **`lit cancel`이 다른 LitCodex 프로세스가 상태 잠금을 쥐고 있다고 합니다.** 단계 도중에 죽은 프로세스는 잠금
  파일을 남길 수 있는데, LitCodex가 이런 잠금을 알아서 치웁니다. 주인 기록이 없는 채로 30초가 지난 잠금, 프로세스가
  이미 끝난 잠금, 그리고 10분 넘게 잡혀 있는 잠금입니다. 마지막 경우는 그 프로세스 번호를 지금 다른 프로그램이 쓰고
  있어도 치웁니다. 실행 단계가 직접 잠금에 막히면 오류에 잠금 파일과 주인(프로세스 번호와 경과 시간, 또는
  `no owner record`)이 나옵니다. 그래도 같은 말이 계속 나오면 그 프로젝트의 Codex 세션을 모두 닫고, 프로젝트
  `.litcodex/` 폴더 아래의 `state.json.lock` 파일을 지운 뒤 `lit cancel`을 다시 입력하세요. 업데이트 확인, 규칙,
  지식 저장소에 쓰는 작은 잠금도 같은 방식으로 풀립니다.
- **알약 끝이 네모로 보입니다.** 글꼴이 설치된 뒤에 연 터미널에서만 둥글게 나오니, 터미널을 다시 시작하세요. 그래도 네모면
  온전한 Nerd Font를 터미널 글꼴로 고르거나 Symbols Nerd Font Mono를 대체 글꼴로 더하세요. 둥근 끝을 끄려면 그리는
  프로세스의 환경에 `LITCODEX_HUD_GLYPHS=square`를 두세요(푸터는 Codex 환경에 두어야 듣습니다). 예전 설치가 저장한 값은
  읽지 않습니다.

## 기여하는 분께

[LitCodex 계약서](./spec/litcodex-contract.md), [레퍼런스 분석](./reference-analysis.md), [릴리스 출처](./release/provenance.md),
[배포 체크리스트](./release/publish-checklist.md), [CHANGELOG.md](../CHANGELOG.md)부터 보세요. 테스트, 픽스처, 테스트 헬퍼,
Vitest 설정은 이 저장소에만 있습니다. npm 패키지와 설치된 마켓플레이스 플러그인에는 들어가지 않습니다.
