<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. 위쪽에는 LitCodex의 hud 카드가 단계 지도, 작업 줄, 레인과 함께 있고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 CODEX가 켜지고, 아래에서는 litcodex hud 셸 프롬프트가 기다립니다." /></picture></p>

# LitCodex

**Keep the work lit.**

LitCodex는 Codex CLI에 붙이는 추가 기능입니다. Codex가 "다 됐어요"라고 말하기 전에 자기 작업을 직접 확인하게 하고,
다음 세션이 이어서 시작할 수 있도록 기록을 남기게 합니다.

<p>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/v/@litfamily/litcodex?color=FF6337&label=npm" alt="npm 버전" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/dm/@litfamily/litcodex?color=FF6337" alt="월간 npm 다운로드" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/npm/l/@litfamily/litcodex?color=A3E635" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litcodex/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litcodex?color=A3E635" alt="GitHub 스타" /></a>
</p>

Codex에게 기능을 하나 맡기면 코드를 쓰고 끝났다고 말합니다. 그런데 다음 날 보니 테스트는 한 번도 돌지 않았습니다.
새 세션을 열면 프로젝트를 처음부터 다시 설명해야 합니다.

LitCodex가 있으면 같은 요청에 `lit`만 붙이면 됩니다. Codex는 먼저 이 작업에서 "끝났다"가 무슨 뜻인지 적어 두고,
실패하는 테스트를 추가해 통과시킨 다음, 무엇을 확인했고 무엇은 확인하지 못했는지 알려 줍니다. 작업을 멈출 때
`handoff`라고 보내면 Codex가 기록을 남기고, 다음 세션은 그 기록을 읽고 이어서 일합니다.

[설치](#설치) · [빠른 시작](#빠른-시작) · [화면 보기](#이런-화면을-봅니다) · [스킬](./docs/skills-Ko-KR.md) · [참고 문서](./docs/reference-Ko-KR.md) · [English](./README.md)

<p><img src="./docs/assets/demo-ko.webp" width="960" alt="Codex CLI에서 LitCodex로 요청 하나를 처리하는 무음 반복 영상이며, 일곱 단계마다 자막이 붙습니다. 프롬프트 &quot;lit --shout 플래그가 대문자로 출력되게 고치고, 테스트도 같이 만들어 줘&quot;를 보내면 훅이 LIT 마크와 LIT IGNITED · lit-loop를 찍고, 입력창 아래의 LIT 푸터가 work, review, done 지도를 시작합니다. litcodex loop create가 확인할 기준 하나를 정하면 푸터가 work 0/1로 셉니다. 새 npm test가 먼저 실패하고 고친 뒤에 통과하며, node greet.js --shout Ada가 HELLO, ADA!를 출력합니다. 증거와 체크포인트를 남기면 작은 노을 옆의 푸터가 초록색 lit-loop done ✓로 바뀝니다." /></p> <!-- demo-gif -->

위 영상은 작은 수정 하나가 처음부터 끝까지 처리되는 모습입니다. `lit`과 요청을 입력하면 LitCodex가 작업 방식을 알려 주고, 입력창 아래의
상태 표시(푸터)가 작업을 따라갑니다. 첫 테스트는 실패하고, 고친 뒤에는 통과하며, 푸터는 `done ✓`로 끝납니다. 푸터를 켤지는 설치기가
묻고, Enter를 누르면 켜집니다. `--yes`로 설치하면 `--sunset-footer`를 붙여야 켜집니다.

*푸터와 훅이 찍는 글은 LitCodex가 직접 만든 출력이고, 그 주변의 Codex 채팅 화면은 다시 그린 것입니다.*

## 설치

Node.js 22 이상과 Codex CLI가 필요합니다. 아무 폴더에서나 한 번만 실행하세요.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex install
```

설치기는 작업을 이끌 모델, 거들 모델, 답변 스타일, 핸드오프를 남길 컨텍스트 퍼센트를 묻고, 무엇을 쓸지 보여 준 뒤 Enter를
기다립니다. 그다음 짧은 질문이 세 개
더 나옵니다. 전역 `AGENTS.md`에 넣을 LitFamily 블록, 커밋에 'AI가 작성함' 같은 문구를 넣지 않게 부탁하는 설정, 노을 푸터입니다. 마지막에는 확장 묶음을
한 번 권합니다. Enter를 누르면 표시된 답으로 넘어갑니다([설치 화면 모두 보기](./docs/install-Ko-KR.md)).
고를 수 있는 모델은 설치된 Codex에서 가져오므로, 새 모델을 쓰려면 Codex만 업데이트하면 됩니다.

**끝나면 Codex를 다시 켜고, 물어보면 LitCodex 훅을 승인하세요.** 승인하기 전에는 `lit`을 써도 아무 일이 일어나지 않습니다.

먼저 보고 싶다면 이렇게 실행하세요. 모든 단계를 보여 주고 아무것도 쓰지 않습니다.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex --dry-run install
```

짧게 `litcodex`로 부르고 싶다면 `npm install -g @litfamily/litcodex`를 실행한 다음 `litcodex install`을 실행하세요.
`~/.codex/config.toml`의 어떤 키를 고치는지까지 [설치기가 쓰는 곳](./docs/reference-Ko-KR.md#설치기가-쓰는-곳)에 모두 적어 두었습니다.

코딩 에이전트에게 맡기고 싶다면 아래 프롬프트를 붙여 넣으세요. 무엇이 바뀌는지 보여 주고 허락을 기다립니다.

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

## 빠른 시작

프로젝트에서 Codex를 열고 평소처럼 부탁하세요. 앞이나 끝에 `lit`만 붙이면 됩니다.

```text
lit src/dates.js의 날짜 파싱 버그를 테스트와 함께 고쳐줘
```

답은 `🔥 LIT IGNITED · lit-loop 🔥`로 시작합니다. 프로젝트에 테스트 명령이 있으면 LitCodex가 목표를 걸지 먼저 묻고, `yes`나
`no`로 답하면 됩니다. 그다음 Codex가 실패하는 테스트를 쓰고, 버그를 고치고, 테스트를 다시 돌린 뒤 무엇을 확인했고 무엇은
확인하지 못했는지 알려 줍니다.

돌아가는 실행을 멈추려면 `lit cancel`이라고 입력하세요. 하루를 마칠 때는 `handoff`만 따로 보내면 됩니다. 다음에
돌아왔을 때나 흐름을 놓쳤을 때 `lit now`라고 하면 지금 어디까지 왔고 내가 할 일이 무엇인지 알려 줍니다. 잊어버려도 컨텍스트가
40% 차면 Codex가 핸드오프를 남기도록 LitCodex가 부탁합니다. 이 퍼센트는 바꾸거나 `off`로 끌 수 있습니다.

`lit`을 붙이지 않은 요청은 평소의 Codex 그대로 처리되고, LitCodex의 짧은 기본 규칙과 위험한 명령을 막는 장치만 켜져 있습니다.
예외는 두 가지입니다. `이제 뭐 하면 돼?`처럼 지금 상황만 묻는 말에는 `lit now`와 같은 답이 나오고, 설치해 둔 확장에 맞는 요청이면
Codex에 그 스킬을 귀띔합니다.

## 이렇게 입력합니다

대부분은 `lit <할 일>`이면 충분합니다. 큰 일은 한 단계씩 나아가세요. 각 단계가 남긴 파일을 다음 단계가 읽습니다.

| 하고 싶은 일 | 입력 | 얻는 것 |
| --- | --- | --- |
| 일을 끝내고 확인까지 | `lit <할 일>` | 실패하는 테스트, 수정, 확인, 짧은 보고 |
| 만들기 전에 계획부터 | `lit plan <할 일>` | 글로 쓴 계획. `yes`라고 답하기 전에는 아무것도 고치지 않습니다 |
| 계획을 미리 따져 보기 | `lit crucible` | 시작 전에는 계획이 깨질 만한 곳, 진행 중에는 `CONTINUE`, `FIX`, `STOP` 중 하나 |
| 계획을 혼자 돌게 두기 | 그 계획에 `yes` | 계획 전체를 처리한 뒤 보고서 하나 |
| 막연한 생각 정리하기 | `lit deep interview <아이디어>` | 목표가 분명해질 때까지 이어지는 질문 |
| 한 일을 검토받기 | `lit review` | 다섯 갈래의 검토, 문제부터 |
| 궁금한 것 조사하기 | `lit research <질문>` | 출처가 달린 답 |
| 오늘은 여기까지 | `handoff` | 결정한 것과 다음 할 일을 적은 파일 |
| 지금 상황 보기 | `lit now` | 끝난 일, 돌아가는 일, 지금 내가 할 일. 새 세션에서는 최근 세션들을 모은 카드 |

`lit now 자세히`는 어느 세션에서든 최근 세션 전체를 더 길게 보여 줍니다. `lit adhd`라고 쳐도 `lit now`와 똑같습니다.

[그림으로 보는 모든 스킬](./docs/skills-Ko-KR.md) · [모든 명령과 설정](./docs/reference-Ko-KR.md#명령어)

## 이런 화면을 봅니다

여기 그림은 모두 지어낸 프로젝트에서 얻은 LitCodex의 실제 출력입니다.

**시작할 때는** 모델보다 훅이 먼저 답합니다. 어느 경로로 가는지, 계획이 어디까지 왔는지 보여 줍니다.

<p align="center"><img src="./docs/assets/gallery/activation.webp" width="665" alt="프롬프트 lit loop make the CSV parser keep commas inside quoted fields에 대한 UserPromptSubmit 응답. LIT 블록 마크, LIT IGNITED · lit-loop 줄, interview와 plan에 체크되고 work 2/5가 현재인 단계 길, 그 아래 계획의 줄이 담긴다." /></p>

**일하는 동안에는** 두 번째 창에 띄운 `litcodex hud`가 지금 단계와 작업, 옆에서 도는 도우미, 컨텍스트가 얼마나 찼는지를
보여 줍니다. `litcodex sunset on`을 켜면 더 작은 카드가 Codex 맨 아래 줄에도 나옵니다.

<p align="center"><img src="./docs/assets/app-card/hud-lanes.webp" width="820" alt="어두운 터미널의 litcodex hud. 둥근 네온 테두리 위쪽에 LIT · lit-loop와 WORK가 있고, 안에는 interview, plan, work 2/5, review, done 단계 지도와 작업 게이지, 세 자식 에이전트, 바다 위로 지는 해가 있습니다. 아래 테두리에는 ctx 24%, 5h 22%, 1w 54%, git main과 프로젝트 폴더가 적혀 있습니다." /></p>

**긴 작업이 끝나면** 보고서 하나가 나옵니다. 끝낸 것, 막힌 것과 그 이유, 건너뛴 것, 파일을 되돌리는 명령이 들어 있습니다.
여기서는 긴 줄을 나누고 경로를 줄였습니다.

<p align="center"><img src="./docs/assets/gallery/end-report.webp" width="820" alt="묻지 않는 실행의 끝 보고서입니다. csv-export가 스스로 끝났고 답을 기다리는 것이 없습니다. 다섯 줄 중 네 줄을 끝냈고, 4번 Upload the sample file은 저장소 비밀번호가 필요해 막혔고, git push origin main은 건너뛰었으며, --exact 선택지와 함께 되돌리는 명령이 있습니다. 줄은 바꿈했고 경로는 줄였습니다." /></p>

**[Tern](https://docs.stencil.so/tern) 터미널을 쓴다면** Codex가 Tern의 채팅창으로 열려서 LIT 카드와 푸터가 보이지 않습니다.
macOS, Linux, Windows 어디서든 설치기가 Tern을 찾으면 둘 다 채팅 안에 넣을지 한 번 물어봅니다. 넣으면 입력칸 위에는 지금 단계와
계획, 내 답을 기다리는 일이 카드로 나오고, 아래에는 상태 줄이 나옵니다. 사이드바에는 Codex 채팅과
도우미가 모두 모이고, 내 답을 기다리는 채팅이 맨 위에 오며, 누르면 그 채팅으로 갑니다. Windows용 Tern에서 WSL을 쓰고 WSL 안에도 Tern이
있다면 WSL에서 설치하세요. 카드가 두 Tern에 모두 들어갑니다. 직접 넣을 때는 `litcodex tern install`, 뺄 때는 `litcodex tern remove`를
실행하세요([자세히](./docs/reference-Ko-KR.md#tern-터미널에서)).

[더 많은 화면](./docs/reference-Ko-KR.md#눈으로-보는-litcodex) · [Codex 앱, 두 번째 창, 색을 넣은 카드](./docs/reference-Ko-KR.md#lit-카드-보기)

## 자리를 비워도 이어집니다

`lit plan <할 일>`로 계획을 쓰고 `yes`라고 답하세요. LitCodex가 프로젝트 파일의 사본을 먼저 저장하고, Codex는 아무것도 묻지
않고 계획을 끝까지 처리합니다. push, 배포, 태그, 버전 올리기, 비밀 정보 읽기, 프로젝트 밖에 쓰기는 하지 않습니다. 커밋도
계획에 `Run charter: commit on <branch> in <repo>` 줄이 있을 때만 합니다. 하지 않는 단계는 건너뛰고, 직접 실행할 수 있게 보고서에
적어 둡니다.

결과가 마음에 들지 않으면 보고서 마지막 줄을 실행해 저장해 둔 파일로 되돌리세요. 이 보호 장치는 명령을 글로 읽고 판단하므로,
프로젝트 안의 스크립트가 하는 일까지 막지는 못합니다. `codex exec`는 훅 메시지를 보여 주지 않으니, 보고서를 직접 보고 싶다면
Codex 앱이나 터미널 `codex`에서 실행하세요.

[실행이 움직이는 방식과, 물어보며 하는 실행](./docs/reference-Ko-KR.md#계획을-끝까지-맡기기) · [컨텍스트가 차면 저절로 남기는 핸드오프](./docs/auto-handoff-Ko-KR.md)

## 확장

발표자료, 워드 보고서, 엑셀, 그림, 웹 화면, 짧은 영상, 3D 장면은 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에 있는
스킬 17개가 만듭니다. 미리 준비할 것은 없습니다. 발표자료를 부탁하면 Codex가 스킬을 설치할지 한 번 묻고, `y`라고 답하면
설치한 뒤 바로 만듭니다. 3D 스킬 일곱 개는 대화 중에 설치를 권하지 않으니 `litcodex install` 끝의 제안이나
`litcodex extensions install --family 3dscenes`로 설치하세요. 장면을 그리려면 Blender가 필요한데 이 묶음은 Blender를 설치하지 않습니다.

<p align="center"><img src="./docs/assets/gallery/deck-newsroom.webp" width="290" alt="열한 장짜리 한국어 뉴스룸 스타일 덱의 한눈 보기. 핵심 수치 세 개가 있는 표지, 목차, 선과 막대 차트, 설문 쪽, 동별 표, 타임라인, 출처 쪽, 마무리 요약이 따뜻한 흰 바탕에 주황색 계열 하나로 이어진다." /> <img src="./docs/assets/gallery/page-landing.webp" width="290" alt="이용 브리핑 서비스의 네오 브루탈리즘 랜딩 페이지. 1440픽셀 너비에서는 노란색에서 연보라로 번지는 히어로에 큰 1.28M 수치와 테두리 있는 통계 카드 두 개가 있고, 그 옆에 390픽셀 너비에서 한 열로 쌓인 같은 히어로가 있다." /> <img src="./docs/assets/gallery/pid-reactor-feed.webp" width="290" alt="장치를 실제 모양대로 그린 A2 한 장짜리 반응기 원료 공급 계통 P&ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101이 있고 범례 열과 표제란이 있다." /></p>
<p align="center"><img src="./docs/assets/gallery/lab-rig-render.webp" width="878" alt="가스 하이드레이트 실험 장치의 사실적 렌더. 작업대에 시린지 펌프, 가스 크로마토그래프, 유리 수조에 담긴 관찰 셀이 있고, 한쪽 끝에 빨간 가스 실린더가 서 있으며, 칠러가 검은 호스 두 개로 수조에 이어진다." /></p>
<p align="center"><sub>팩의 예시입니다. 위 셋째 그림의 P&amp;ID는 반응기 원료 공급 계통이고, 3D 렌더는 실험 장치의 P&amp;ID에서 <code>3d-plant</code>로 만든 것입니다.</sub></p>

| 묶음 | 만드는 것 | 스킬 |
| --- | --- | --- |
| 발표자료 | 파워포인트 발표자료 | `lit-pptx` |
| 문서 | 워드 보고서, 제안서, 원고 | `lit-docx` |
| 스프레드시트 | 수식이 살아 있는 엑셀 파일 | `lit-xlsx` |
| 그림 | 다이어그램, P&ID와 단면도, 데이터 그래프 | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| 디자인 | 웹 화면, 다 만든 화면의 시각 검사 | `frontend-ui-ux`, `visual-qa` |
| 영상과 커버 | 짧은 영상과 README 커버 | `lit-typographic-motion`, `readme-studio` |
| 3D 장면 | Blender 사실적 렌더, 3D 모델과 텍스처, three.js 웹 화면, 장면 검사, P&ID에서 만드는 3D 플랜트 | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

[직접 설치하기, 업데이트, 제거](./docs/reference-Ko-KR.md#확장)

## 점검, 업데이트, 제거

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex doctor      # 모두 제자리에 있는지 확인
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex update      # 최신 버전을 지금 받기
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex uninstall   # LitCodex가 넣은 것 빼기
```

문제가 없으면 `litcodex doctor`가 `All checks passed.`로 끝납니다. 더 새 버전이 있으면 `update`는 `npm exec`로 실행해도
그 버전을 전역 npm 패키지로 설치하고, 거기서 Codex에 넣습니다. 새 버전은 다음 Codex 세션부터 적용됩니다. 이상한 점이 있으면 [문제 해결](./docs/reference-Ko-KR.md#문제-해결)부터 보세요.

## 더 알아보기

| 문서 | 내용 |
| --- | --- |
| [참고 문서](./docs/reference-Ko-KR.md) | 모든 명령과 설정, LIT 카드, 긴 작업, 확장, 작동 방식, 문제 해결 |
| [설치 안내](./docs/install-Ko-KR.md) | 설치 방식별 차이, Windows, 설치기 화면 |
| [스킬 안내](./docs/skills-Ko-KR.md) | 번들 스킬 전체를 그림과 함께 소개 |
| [자동 핸드오프](./docs/auto-handoff-Ko-KR.md) | 컨텍스트가 정해 둔 퍼센트에 이르면 핸드오프를 대신 써 줌 |
| [사용 참고서](./docs/usage-Ko-KR.md) | 모델 설정, 플랫폼 제약, 복구 방법 |
| [개인정보](./docs/privacy.md), [예전 설치에서 옮기기](./docs/npm-migration.md) | 무엇이 밖으로 나가는지, 예전 패키지 이름 (영어) |
| [영상과 브랜드](./docs/media-Ko-KR.md), [릴리스 기록](./CHANGELOG.md) | 영상과 로고, 버전별 변경 |

## LitFamily

LitCodex는 LitFamily 제품 여덟 개 중 하나입니다. 제품마다 자기 코딩 에이전트에 맞춰 만들었고 따로 움직이니, 쓰는 것 하나만
설치하면 됩니다. [LitFamily 페이지](https://github.com/wjgoarxiv/litfamily)에서 나란히 볼 수 있습니다.

<p align="center"><img src="./docs/assets/readme/ascii-readme.svg" width="320" alt="LitCodex ASCII 로고" /></p>

같은 프로젝트를 두 번 설명하는 수고를 LitCodex가 덜어 줬다면, 스타 하나가 다른 Codex 사용자가 이 저장소를 찾는 데
도움이 됩니다.

함께 만들고 싶다면 [기여 안내](./CONTRIBUTING.md)부터 보세요. 질문은 [지원](./SUPPORT.md)으로, 보안 제보는
[보안](./SECURITY.md) 안내를 따라 주시고, 모두에게 [행동 강령](./CODE_OF_CONDUCT.md)이 적용됩니다. LitCodex는
[MIT 라이선스](./LICENSE)로 배포합니다. LitCodex와 LitFamily 이름과 그림은 [상표 정책](./TRADEMARK.md)을 따릅니다.
