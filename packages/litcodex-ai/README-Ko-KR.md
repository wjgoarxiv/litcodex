<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/cover-motion-still.webp" /><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/cover-motion.webp" width="100%" alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. 위쪽에는 LitCodex의 hud 카드가 단계 지도, 작업 줄, 레인과 함께 있고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 CODEX가 켜지고, 아래에서는 litcodex hud 셸 프롬프트가 기다립니다." /></picture></p>

<p align="center">
<a href="#설치"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/badge-version.svg" alt="1.1.32" /></a>
<a href="https://github.com/wjgoarxiv/litcodex/blob/main/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/badge-license.svg" alt="MIT license" /></a>
</p>

<p align="center">
<a href="https://github.com/wjgoarxiv/litcodex/blob/main/docs/usage-Ko-KR.md"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/lucide-book-open.svg" width="16" alt="" /> 문서</a> &nbsp; <a href="#설치">설치</a> &nbsp; <a href="https://github.com/wjgoarxiv/litcodex/blob/main/docs/media-Ko-KR.md#움직이는-모습-보기"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/lucide-play.svg" width="16" alt="" /> 영상</a> &nbsp; <a href="https://github.com/wjgoarxiv/litcodex/blob/main/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.32/readme-assets/lucide-shield-check.svg" width="16" alt="" /> MIT</a>
</p>

# LitCodex

**Keep the work lit.**

LitCodex는 Codex CLI에 붙이는 추가 기능입니다. 요청 앞에 `lit`을 붙이면 Codex가 자기가 한 일을 직접 테스트하고, 무엇을
확인했고 무엇은 확인하지 못했는지 알려 줍니다. 어디까지 왔는지는 두 번째 터미널 창의 카드에서 실시간으로 볼 수 있습니다.

**[GitHub에서 전체 안내 보기](https://github.com/wjgoarxiv/litcodex/blob/main/README-Ko-KR.md)** · [English](https://github.com/wjgoarxiv/litcodex#readme)

## 설치

```sh
npx @litfamily/litcodex@latest install
```

아무 터미널에서나 한 번만 실행하세요. Codex CLI와 Node.js 22 이상이 있어야 합니다.

- **먼저 살펴보기:** `npx @litfamily/litcodex@latest --dry-run install`은 할 일을 모두 보여 주기만 하고, 아무것도 쓰지 않습니다.
- **다시 빼기:** `npx @litfamily/litcodex@latest uninstall`은 LitCodex가 Codex에 넣은 것을 지웁니다.

**그다음 할 일:**

1. 설치기의 질문에 답합니다. 일을 이끌 모델, 거들 모델, 답변 말투, 인계 메모를 남길 시점을 묻습니다. 쓰려는 내용을 먼저 보여 주고,
   `~/.codex/config.toml`에서는 자기가 관리하는 항목만 고칩니다. 그 뒤에 짧은 질문이 몇 개 더 나옵니다. 그중 세 가지는
   Enter가 **아니요**입니다. 커밋에 AI 표기를 넣지 말라고 Codex에 부탁하는 줄, 추가 스킬 묶음, 그리고 컴퓨터에 Tern 터미널이 있을 때만 묻는
   Tern용 카드입니다. 전역 `AGENTS.md`에 넣는 짧은 LitFamily 구역과 Codex 푸터의 작은 카드는 Enter가 예입니다.
2. Codex를 다시 시작하고, Codex가 물으면 LitCodex 훅을 승인합니다. 승인하기 전에는 `lit`을 써도 아무 일도 일어나지 않습니다.
3. 프로젝트를 열고 다음 요청 앞에 `lit`을 붙여 보세요.

터미널에서는 질문마다 카드가 나오고, 방향키나 번호와 Enter로 답합니다. 파이프와 CI, `TERM=dumb`에서는 글자로만 묻습니다. 묻지 않고
설치하려면 `install` 뒤에 `--yes`를 붙이세요. 이때 푸터는 `--sunset-footer`도 붙여야 켜집니다.

[Tern](https://docs.stencil.so/tern)은 `codex`를 자체 채팅창으로 여는 터미널입니다. 예라고 답하면 그 채팅 안에 LIT 카드가 나오고,
사이드바에 채팅과 도우미가 모입니다. 내 답을 기다리는 채팅이 맨 위에 옵니다. 나중에 넣으려면 `litcodex tern install`을 실행하세요.
Windows용 Tern에서 WSL을 쓰고 WSL 안에도 Tern이 있다면 WSL에서 설치하세요. 카드가 두 Tern에 모두 들어갑니다.

설치기와 `litcodex doctor`, `litcodex --help`는 터미널 폭에 맞춘 신스웨이브 LIT 마크로 시작합니다. 색이 꺼져 있으면
블록 문자만으로 그리고, 파이프나 CI 로그, UTF-8을 쓰지 않는 터미널에는 `LIT · codex cli` 한 줄만 나옵니다.

```sh
npm install -g @litfamily/litcodex
litcodex install
```

전역으로 설치하면 설치 명령 한 줄을 출력하고 아무것도 내려받지 않습니다. npm은 이 출력을 기본으로 숨기므로 줄이 보이지 않을
수 있고, `LITCODEX_POSTINSTALL_SKIP=1`로 끌 수 있습니다. 자세한 내용은 [설치 안내](https://github.com/wjgoarxiv/litcodex/blob/main/docs/install-Ko-KR.md#전역-명령으로-쓰기)에 있습니다.

> 전역 설치가 없다면 이 페이지의 `litcodex` 자리에 `npx @litfamily/litcodex@latest`를 쓰세요.

## 두 가지 사용법

**간단하게.** 평소처럼 요청을 쓰고, 앞이나 끝에 `lit`을 붙입니다.

```text
src/dates.js의 날짜 파싱 버그 고쳐줘 lit
```

Codex가 목표를 정하고, 실패하는 테스트를 쓰고, 버그를 고치고, 결과를 확인한 뒤 무엇을 확인했는지 알려 줍니다.
웬만한 작업은 이걸로 충분합니다. 일하는 모습을 보려면 터미널 창을 하나 더 열고 이렇게 실행하세요.

```sh
npx @litfamily/litcodex@latest hud
```

그 카드에는 지금 단계, 다음 할 일, 도우미가 나오고, Codex가 내 답을 기다리면 `YOUR TURN`이 뜹니다.

`lit`은 앞에 붙이든 끝에 붙이든 똑같이 움직입니다. 끝에 붙이면 그 앞의 말이 목표가 되고, 테스트 명령이 있는
프로젝트라면 훅이 먼저 `Set goal for this lit-loop: /goal <조건>? (yes / no)`라고 묻습니다. 끝에 붙인 `lit-loop`이나
`litwork`도 앞에 쓴 것과 같은 모드로 갑니다.

**본격적으로.** 큰 작업은 한 단계씩 밟아 갑니다. 앞 단계의 결과를 다음 단계가 이어받고, 필요 없는 단계는 건너뛰어도 됩니다.

| 입력 | 하는 일 |
| --- | --- |
| `lit brainstorm <질문>` | 선택지를 많이 낸 뒤 점수를 매겨 고를 만한 몇 개로 추립니다 |
| `lit deep interview <아이디어>` | 목표가 분명해질 때까지 Codex가 질문합니다 |
| `lit-crucible <접근법>` 또는 `lit plan <작업>` | crucible은 접근법의 약점부터 찌르고 살아남은 내용을 lit-plan에 넘깁니다. lit-plan은 단계를 적고 승인을 기다립니다. 저장된 계획에 `lit crucible`을 쓰면 시작 전에는 실패할 만한 이유를, 작업 도중에는 `CONTINUE`, `FIX`, `STOP` 중 하나를 알려 줍니다 |
| 계획에 `yes`, 또는 `lit <작업>` | 테스트와 확인을 거치며 작업합니다 |
| `lit review` | 다섯 갈래로 검토하고, 찾은 문제부터 알려 줍니다 |
| `handoff` | 내린 결정과 다음 할 일을 파일로 남깁니다 |

## 첫 작업

프로젝트에서 Codex를 열고, 시작 검토에서 LitCodex 훅을 승인한 뒤 다음을 입력하세요.

```text
lit 회원가입 폼에 입력 검증을 추가해줘
```

답변이 `🔥 **LIT IGNITED · <discipline>** 🔥` 한 줄로 시작하고, 그때부터 요청은 확인 기준이 붙은 목표가 됩니다.
모든 기준에 통과 증거가 있어야 완료되고, 기록은 프로젝트의 `.litcodex/lit-loop/` 아래에 남습니다. `lit now`라고 치면
지금 상황과 내가 할 일을 알려 주고, 새 세션에서는 최근 세션들을 모은 카드를 보여 줍니다. `lit now 자세히`는
최근 세션 전체를 보드 하나로 보여 주고, `lit adhd`라고 쳐도 `lit now`와 똑같습니다. 세션을 마치기 전에 `handoff`만 따로 보내면 Codex가 인계 메모를 쓰고 어디에 두었는지 알려 줍니다. 다음에는 그 파일을 읽어 달라고 하세요. 출판용
그래프가 필요할 때는 `lit-scientific-visualization`만 보내세요. 그래프 스킬은 확장이라, 없으면 Codex가 설치할지 한 번 묻습니다.
이 경로가 Python 패키지를 설치하지는 않습니다.

## 계획을 끝까지 맡기기

승인된 계획을 `lit start work <plan-name>`으로 시작하고 자리를 떠도 됩니다. 내가 직접 시작한 실행은 먼저 프로젝트의 사본을
저장하고(Git이 필요합니다), 일하는 동안 아무것도 묻지 않으며, 푸시나 배포처럼 절대 대신 하면 안 되는 단계만 건너뜁니다. 커밋도 계획에 `Run charter: commit on <branch> in <repo>` 줄이 없으면 건너뜁니다. 끝에 보고 하나가
건너뛴 단계와 프로젝트를 되돌리는 명령을 알려 줍니다. 그런 단계를 보관했다가 끝에 한 번 묻게 하려면
`litcodex config autonomy ask`를 실행하세요. `litcodex config autonomy status`는 지금 값을 보여 줍니다. 일하는 동안 LIT 카드는
끝낸 단계 수와 그 옆에 막힌 단계 수를 `3/22 · 18 blocked`처럼 보여 줍니다. `lit` 없는 프롬프트는 이 중 어느 것도 시작하지 않습니다. 자세한 내용은
[참고 문서](https://github.com/wjgoarxiv/litcodex/blob/main/docs/reference-Ko-KR.md#계획을-끝까지-맡기기)에 있습니다.

## 설정과 명령

`litcodex config`는 모든 설정을 값과 선택지와 함께 나열하고 아무것도 쓰지 않습니다. `litcodex config <key> <value>`는 설정
하나를 바꿉니다. `litcodex update`는 더 새 버전이 있으면 `npm exec`로 실행해도 전역 npm 패키지로 설치하고, 거기서 Codex에 넣습니다. 그 밖에 쓸 만한 명령은 `litcodex why "<prompt>"`, `litcodex prune`, `litcodex invite`,
`litcodex sessions`, `litcodex evidence`, `litcodex workflow-check`, `litcodex path`입니다. 각 명령은
[명령 표](https://github.com/wjgoarxiv/litcodex/blob/main/docs/reference-Ko-KR.md#명령어)에 설명되어 있습니다.

## 스킬

모든 스킬은 Codex skill picker에서 고르거나 `$litcodex:lit-humanizer`, `$litcodex:lit-fetch`,
`$litcodex:lit-handoff`, `$litcodex:lit-scientific-visualization`처럼 이름으로 부를 수 있습니다. 스킬마다 그림은
[스킬 안내](https://github.com/wjgoarxiv/litcodex/blob/main/docs/skills-Ko-KR.md)에 있습니다.

- 루프와 계획: `lit-loop`(`lit`), `litwork`, `lit-plan`, Start Work(`lit start work <승인된 계획>`), `litgoal`,
  `deep-interview`, `lit-brainstorm`, `lit-crucible`, `lit-team`, `ultra-brainstorm`, `lit-handoff`.
- 검토와 조사: `review-work`, `litresearch`, `autoresearch`, `autoconference`, `lit-fetch`, `wikify`,
  `coding-session-audit`, `lit-comprehend`, `lit-hijack`, `lit-adhd`.
- 문서, 그림, 화면: `lit-docx`, `lit-pptx`, `lit-xlsx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`,
  `lit-typographic-motion`, `lit-humanizer`, `readme-studio`, `frontend-ui-ux`, `visual-qa`, `browser-drive`.
  `lit-humanizer`와 `browser-drive`를 뺀 나머지는 이제 wjgoarxiv-skills에 있습니다. 하나를 부탁하면
  Codex가 y/n으로 묻고 설치해 줍니다.
- 코드: `debugging`, `refactor`, `lit-code`, `lit-commit`, `lit-burnoff`, `lit-burnoff-file`,
  `structural-search`, `lsp-setup`, `lit-init`.
- 관리: `litcodex-doctor`, `litcodex-report-bug`, `litcodex-contribute-bug-fix`. `rules`, `lsp`,
  `comment-checker`는 알아서 돌아갑니다.

## 확장

LitCodex에는 LitFamily 코어가 들어 있고, 이 코어는 혼자서도 완결되어 동작합니다. 파일과 3D 장면을 만드는 스킬 17
개(발표자료, 문서, 스프레드시트, 그림, 디자인, 영상과 커버, 3D 장면)는 LitFamily 확장이며 확장 선반인
[wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에 있습니다. 쓰는 것만 LitCodex 옆에 설치하면
LitFamily를 온전히 쓸 수 있습니다. 없는 확장을 요청하면 Codex가 y/n 한 번만 묻고 예라고 하면 설치해 줍니다. 3D 스킬 일곱 개는 Codex가 먼저 권하지 않으니
아래 제안이나 `litcodex extensions install --family 3dscenes`로 설치하세요. 장면을 그리려면 Blender가 필요한데 이 묶음은 Blender를 설치하지 않습니다.
`litcodex install`과 `litcodex update` 끝에서는 터미널에서 묶음 전체를 `[y/N]` 한 번으로 권하고(Enter는 아니오,
아니오는 기억, `--yes`는 동의 아님), 터미널에서 `install`, `update`, `remove`는 할 일을 보여 준 뒤
`Install now? [y/N]`를 묻습니다. 터미널이 아니거나 `--yes`, `--json`, `--dry-run`, CI가 있으면 묻지 않고, `--yes`를
붙이기 전까지는 할 일만 보여 줍니다.

```bash
litcodex extensions list
litcodex extensions install lit-docx --yes
litcodex extensions install --family figures --yes
litcodex extensions check
litcodex extensions update --yes
```

`install`은 `~/.agents/skills`나 프로젝트 스킬 폴더에 같은 이름의 스킬이 있으면 멈추고, 아니면 예전 복사본을
통째로 `~/.codex/extension-backups/`로 옮긴 뒤 복사하고 영수증을 남깁니다. `--from <받아 둔 경로>`가 없으면
`~/.cache/litcodex/extensions-src`에 선반의 작은 클론을 둡니다. `remove`는 직접 만든 폴더를 거절하고, `check`는
문제마다 고치는 명령을 한 줄씩 보여 주며, `prune-backups --yes`는 오래된 백업을 지웁니다.

손으로 하려면 선반을 한 번 받아 두고 프로젝트 폴더에서 네 줄을 실행하세요. 자리표시자 대신 받아 둔 경로를
넣습니다. `lit-docx`라면 이렇습니다.

```bash
git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
cx="${CODEX_HOME:-$HOME/.codex}"; p="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"; for d in "$cx/skills" "$HOME/.agents/skills" "$p/.agents/skills" "$p/.codex/skills"; do [ -e "$d/lit-docx" ] && echo "found: $d/lit-docx"; done; echo "check done"
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then b="$cx/extension-backups/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b" && [ ! -e "$b/lit-docx" ] && mv "$cx/skills/lit-docx" "$b/lit-docx" && echo "moved aside: $b/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then echo "stopped: $cx/skills/lit-docx still exists"; else mkdir -p "$cx/skills" && cp -R "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$cx/skills/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; [ -f "$cx/skills/lit-docx/SKILL.md" ] && printf '{"id":"lit-docx","source":"%s","variant":"litcodex","installed_at":"%s"}\n' "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$cx/skills/lit-docx/.litfamily-extension.json"
```

네 줄은 Codex가 읽는 모든 폴더에서 같은 이름의 스킬을 찾고, 예전 복사본을 통째로
`~/.codex/extension-backups/<날짜-시각>/lit-docx`로 옮기고(Codex는 이곳을 읽지 않습니다), 빈 자리에 복사한 뒤
폴더 안에 영수증을 남깁니다. 다시 실행하면 업데이트되고, 둘째 줄만 실행하면 확장이 백업 폴더로 빠집니다. 업그레이드는 LitCodex 스킬 폴더에 추가하거나
고친 파일을 먼저 `~/.codex/litcodex-backups/<날짜>/`에 저장합니다. 1.0.38까지 쓰던 런타임은
`~/.cache/litcodex/office`와 `~/.cache/litcodex/motion-runtime`에 남아 있으니, 확장을 설치하지 않는다면 지워도
됩니다.

## 설치하면 달라지는 것

- Codex에 플러그인·훅·에이전트가 등록되고 `~/.codex/config.toml`의 관리 항목이 갱신됩니다. 관련 없는 Codex
  설정은 그대로 둡니다.
- 프로젝트마다 `.litcodex/lit-loop/` 아래에 로컬 기록이 생기며, Git과 패키지에서는 제외됩니다.
- [자동 인계 메모](https://github.com/wjgoarxiv/litcodex/blob/main/docs/auto-handoff-Ko-KR.md)는 기본으로 켜져 있고
  컨텍스트 창의 40%에서 동작합니다. 모든 프로젝트의 값은 `litcodex config auto-handoff <percent|off>`로 바꾸고,
  한 프로젝트에서만 끄려면 Codex에 `lit-handoff auto off`라고 입력하세요.
- 테스트, 픽스처, 테스트 헬퍼, Vitest 설정은 저장소에만 있습니다. npm 패키지와 설치된 마켓플레이스 플러그인에는
  들어가지 않습니다.

업데이트 확인은 이렇게 동작합니다. doctor 진단은 Codex 설정, 설치 상태, 플러그인 상태를 살펴보기만 하고 바꾸지 않습니다.
조건에 맞는 대화형 doctor 실행 뒤에는 캐시해 둔 새 버전 안내가 뜰 수 있습니다. 이 안내는 백그라운드 작업이 정해진
레지스트리만 조회해 `~/.litcodex/update-check.json`에 적어 둔 내용이며, 이 작업은 아무것도 설치하지 않습니다. 이와
별개로 조건에 맞는 대화형 관리 명령 뒤에는 업데이트 실행기가 새 전역 패키지를 설치할 수 있습니다. 둘 다 끄려면
`LITCODEX_NO_UPDATE_CHECK=1`을 설정하세요. 실패했거나 `--json`·`--dry-run`으로 돌렸거나, 비TTY·CI 환경이거나
이 설정으로 끈 doctor 실행은 아무것도 바꾸지 않습니다.

## 알아 둘 한계

- Codex는 여전히 틀릴 수 있습니다. LitCodex는 테스트하고 보고하게 만들 뿐입니다. 결과를 쓰기 전에 보고를 읽어 보세요.
- 푸시를 막는 보호 장치는 샌드박스가 아닙니다. 명령을 글로 읽고 판단하므로, 프로젝트 안의 스크립트가 하는 일까지 막지는 못합니다.
- 사본에는 5 MB가 넘는 파일, `node_modules`, `.env` 파일, 키 파일이 들어가지 않습니다.
- `codex exec`는 훅 메시지를 보여 주지 않습니다. 마지막 보고서를 보려면 터미널 `codex`나 Codex 앱을 쓰세요.
- 두 번째 창의 카드는 macOS에서 확인했습니다. Linux와 Windows의 터미널은 아직 확인하지 못했습니다.

## 확인, 문제 해결, 제거

```sh
npx @litfamily/litcodex@latest doctor
```

`litcodex doctor`는 등록·훅·설정·호스트 기능을, `litcodex loop doctor`는 현재 프로젝트의 루프 상태를 확인합니다.
`lit`을 입력해도 반응이 없다면 doctor를 실행하고 Codex에서 훅을 승인했는지 확인하세요. 죽은 프로세스가 남긴
상태 잠금은 알아서 풀립니다. 다른 해결 방법은
[문제 해결](https://github.com/wjgoarxiv/litcodex/blob/main/docs/reference-Ko-KR.md#문제-해결)에 있습니다.

```sh
npx @litfamily/litcodex@latest uninstall
```

플러그인과 LitCodex가 관리하는 설정을 지우고, 관련 없는 설정은 그대로 둡니다.

## 링크

[사용 참고서](https://github.com/wjgoarxiv/litcodex/blob/main/docs/usage-Ko-KR.md) ·
[기존 설치 이전](https://github.com/wjgoarxiv/litcodex/blob/main/docs/npm-migration.md) ·
[CHANGELOG.md](https://github.com/wjgoarxiv/litcodex/blob/main/CHANGELOG.md) ·
[개인정보](https://github.com/wjgoarxiv/litcodex/blob/main/docs/privacy.md) ·
[이슈](https://github.com/wjgoarxiv/litcodex/issues) · MIT 라이선스 ·
[상표 정책](https://github.com/wjgoarxiv/litcodex/blob/main/TRADEMARK.md)

LitCodex는 독립된 프로젝트이며, OpenAI가 만들었거나 OpenAI와 제휴한 제품이 아닙니다.
