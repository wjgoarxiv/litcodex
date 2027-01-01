# LitCodex 사용 참고서

[빠른 시작](../README-Ko-KR.md) · [English](./usage.md)

LitCodex의 작업은 계획에서 검증된 인수인계까지 이 경로를 따릅니다. 각 항목은 이진 확인 방법이 있어야 승인되고, 실제 표면의 산출물과 정리 증거가 남기 전에는 슬라이스를 완료로 보지 않습니다. 테스트 통과만으로는 충분하지 않습니다.

```mermaid
flowchart TD
    R["a request<br/>make it better"] --> DI["<b>deep-interview</b><br/>turn it into a decision-complete brief"]
    DI --> P["<b>lit-plan</b><br/>objective · non-goals<br/>action / output / <b>binary verification</b>"]
    P --> GATE{"user approves?"}
    GATE -->|no| P
    GATE -->|yes| SW["<b>start&#45;work</b><br/>execute one slice"]

    subgraph LOOP["each slice: RED to GREEN to SURFACE to CLEAN"]
        SW --> RED["failing test first"]
        RED --> GREEN["smallest change that passes"]
        GREEN --> SURF["exercise the <b>real surface</b><br/>not just the test"]
        SURF --> CLEAN["tear down · cleanup receipt"]
    end

    CLEAN --> EV{"evidence complete?"}
    EV -->|"tests only"| SW
    EV -->|"artifact + receipt"| RW["<b>review-work</b><br/>scope · evidence · payload<br/>security · real surface"]
    RW -->|findings| SW
    RW -->|clean| HO["<b>lit-handoff</b><br/>resumable packet"]

    style GATE fill:#fff3cd,stroke:#856404
    style EV fill:#fff3cd,stroke:#856404
    style SURF fill:#d4edda,stroke:#155724
    style RW fill:#d1ecf1,stroke:#0c5460
```

## LitCodex란

LitCodex는 `UserPromptSubmit` 훅을 설치합니다. Codex 작성창에 단독 경계 토큰 `lit`을 입력하면
`<lit-loop-mode>`가 주입되고 **lit-loop**가 시작됩니다. 목표, 성공 기준, 증거는 프로젝트의
`.litcodex/lit-loop`에 기록되며, 모든 기준에 증거가 있어야 완료됩니다.

Codex의 훅과 마켓플레이스가 컴파일된 LitCodex 구성요소와 모델 정책을 거쳐 내구성 원장으로 이어지는 실제 연결입니다. 설치된 카탈로그에는 48개 스킬이 함께 제공됩니다.

```mermaid
flowchart LR
    subgraph CX["Codex CLI"]
        HK["hooks"]; MP["marketplace"]
    end
    subgraph LX["LitCodex plugin"]
        COMP["compiled components<br/>lit-loop · rules · lsp<br/>start&#45;work&#45;continuation"]
        MODEL["model policy<br/>lead vs subagent split"]
        LEDGER[("durable ledger")]
    end
    HK --> COMP --> LEDGER
    MP --> LX
    COMP --> MODEL
    LX --> S["48 skills"]
```

계획, 검토, 연구, 현황, 이해, 인수인계, 로컬 지식 기능도 함께 제공합니다. Codex skill picker에서
`autoconference`, `autoresearch`, `browser-drive`, `coding-session-audit`, `comment-checker`, `debugging`,
`frontend-ui-ux`, `lit-commit`, `lit-crucible`, `lit-init`, `lit-korean`, `lit-fetch`, `litcodex-doctor`, `litcodex-report-bug`, `lsp`,
`lsp-setup`, `lit-code`, `refactor`, `lit-burnoff`, `lit-schematic`, `lit-hijack`, `lit-adhd`, `structural-search`, `lit-team`, `ultra-brainstorm`,
`visual-qa`, `wikify`를 선택할 수 있습니다. 저장소 초기 조사를 위한 `lit-init`도 번들 카탈로그에 포함됩니다.

릴리스 이력은 [CHANGELOG.md](../CHANGELOG.md)에서 관리합니다. 설치기는 npm 패키지에 포함된
마켓플레이스 페이로드를 `~/.codex/marketplaces/litcodex`에 배치합니다. 테스트, 픽스처, 테스트 헬퍼 및 Vitest 설정은 추적되는 저장소 검증 자산으로 유지되며 npm 및 설치된 마켓플레이스 페이로드에서는 제외됩니다.

저장소에 파일이 있다는 사실만으로는 충분하지 않습니다. 패키징된 페이로드 안에서 절차와 코퍼스, 참조 경로가 모두 확인되어야 새 머신에서도 스킬이 실행됩니다.

보고서·기획서·워드 출력에는 `lit-docx`, 발표자료·슬라이드 출력에는 `lit-pptx`를 사용합니다("덱 10장, 네오 브루탈리즘 스타일로"처럼 장수만 밝힌 요청도 슬라이드 요청입니다). 범위가 정해진 `lit` 요청은 해당 스킬을 읽고, 두 형식을 함께 요청하면 둘 다 읽습니다. 명시적 스킬 선택도 가능합니다. 두 스킬은 이제 wjgoarxiv-skills에 있고 고정 버전 도구도 스스로 가져옵니다. `~/.codex/skills/`에 복사하기 전까지는 LitCodex 스텁이 복사 명령으로 답합니다.

```mermaid
flowchart LR
    SK["a skill"] --> Q{"does it declare<br/>a capability?"}
    Q -->|"self-contained<br/>procedure"| AL["explicit allowlist entry<br/>with a written reason"]
    Q -->|"needs a corpus"| C["corpus must resolve<br/>inside the <b>packed payload</b>"]
    AL --> G1
    C --> G1["<b>payload-substance</b>"]
    G1 --> G2["<b>cross-product parity</b><br/>one product cannot ship a stub<br/>where the family ships substance"]
    G2 --> G3["<b>referenced-path resolution</b><br/>every path in a SKILL.md<br/>must exist in the tarball"]
    G3 --> OK["installs and works<br/>on a machine that has<br/>nothing else"]
    style C fill:#d4edda,stroke:#155724
    style OK fill:#d4edda,stroke:#155724
```

### 스킬 이름 전환

스킬 선택기에는 새 `lit-*` ID만 표시됩니다. `lit-burnoff-file`은 한 파일의 코드 정리에 사용합니다.
명시적으로 문장 앞에 입력한 스킬 이름은 설치된 본문을 불러옵니다. 이전 이름과 scoped mention은
한 릴리스 동안 새 이름으로 연결되며 안내 한 줄을 표시하고, 다음 minor에서 제거됩니다.
[변경 목록](../CHANGELOG.md#unreleased)에 전체 이름 대응표가 있습니다. 이 스킬에는 slash 명령 파일이
없으므로 UserPromptSubmit에서 호환 경로를 처리합니다. 코드 구간과 일반 설명 문장은 실행하지 않습니다.
설치와 업데이트는 manifest와 SHA-256 파일 트리를 비교해 관리되는 marketplace를 원자적으로 교체합니다.
버전이 같아도 이전 스킬 디렉터리는 제거되며, 관리 트리 밖의 사용자 스킬은 보존됩니다.


## 설치

> 지금 쓰는 설정과 떼어 놓고 써 보려면 [격리된 체험 절차](./npm-migration.md#isolated-local-trial)를 따르세요.
> `CODEX_HOME`만 바꿔도 기존 홈의 `.codex/config.toml`이 검색될 수 있습니다.

권장 설치는 다음 한 줄입니다.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.33 -- litcodex install
```

이 명령은 플러그인과 마켓플레이스를 등록하고 `UserPromptSubmit` 훅을 연결하며 `~/.codex/config.toml`을
비파괴적으로 갱신합니다. 변경 계획만 보려면 다음을 먼저 실행하세요.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.33 -- litcodex --dry-run install
```

전역 명령이 필요하면 전역 설치 후 플러그인을 등록합니다.

```sh
npm install -g @litfamily/litcodex
litcodex install
```

전역 설치의 postinstall 단계는 저 둘째 줄만 출력하고 스스로 아무것도 설정하지 않지만, npm은 기본값으로
postinstall 출력을 숨기므로 그 줄이 보이지 않을 수 있습니다. `--foreground-scripts`를 붙이면 보입니다.
`LITCODEX_POSTINSTALL_SKIP=1`(또는 `LITCODEX_AUTO_INSTALL=0`)이면 아무것도 출력하지 않습니다.

무인 설치는 `litcodex install --yes` 또는 `npm exec --yes --package @litfamily/litcodex@1.1.33 -- litcodex install --yes`로 실행합니다.
`--yes`, 빈 값도 포함한 `CI`, 비TTY 입출력, `--no-tui`, `--json`, `--dry-run`에서는 모델·스타일 선택과
확인 질문을 건너뜁니다. 명시한 `--style <id>`는 실제 설치에 적용됩니다. 빈 값도 포함한 `NO_COLOR`는
대화형 선택을 유지하면서 ANSI 이스케이프 없는 질문을 표시합니다. `TERM=dumb`과 UTF-8이 아닌 로케일에서도
일반 텍스트 출력을 사용하며 블록 로고 대신 `LIT` 텍스트 워드마크를 표시합니다.

새로 설치하면 기본 리드 경로는 `gpt-6.3-astra`와 `xhigh`이고 기본 helper 경로는 `gpt-6-luna`와 `max`입니다. 명시적으로 관리되는 `--reconfigure`는 선택한
경로를 적용하며 명시적인 모델 선택을 덮어쓰지 않습니다. 이는 제품이 선택하는 경로이지 호스트 메타데이터·사용
권한·모델 실행을 주장하는 것이 아닙니다.

고를 수 있는 모델과 effort는 설치된 Codex에서 가져옵니다. 설치기가 `codex debug models --bundled`와 `codex debug models`로
물어보며, 인터넷이나 로그인이 없어도 됩니다. Codex 목록에 있는 것이면 메뉴에서도, `--model`, `--effort`, `--subagent-model`,
`--subagent-effort`로도 고를 수 있습니다. 그래서 새 모델을 쓰려면 Codex만 업데이트하면 되고, LitCodex 새 버전을 기다릴 필요가
없습니다. 새 모델은 메뉴에 "new in your Codex"라는 표시와 함께 나옵니다. `--effort` 없이 고르면 Codex가 그 모델에 `xhigh`를
지원할 때는 `xhigh`로, 아니면 Codex의 기본값으로 정해집니다. Codex가 자기 메뉴에서 숨긴 모델은 고를 수 없습니다.
새 모델이 나와도 LitCodex의 기본 경로가 저절로 바뀌지는 않습니다.

LitCodex에는 자체 목록인 `model-catalog.json`도 계속 들어 있습니다. 여기에는 Codex가 알려 주지 않는 것, 곧 기본 경로와 권장
경로, 짧은 이름 `astra`, `sol`, `terra`, `luna`, 오래된 모델의 안전 제한이 있습니다. Codex가 답하지 못할 때는 이 목록을
대신 씁니다. 두 목록 어디에도 없는 모델 이름은 거부합니다.

effort 범위는 모델마다 다르고, 오래된 모델 몇 개의 제한은 Codex 목록과 상관없이 그대로입니다. `gpt-5.5`는 `high`와 `xhigh`,
`gpt-5.6`은 `high`부터 `max`까지, `gpt-5.6-terra`는 `low`부터 `ultra`까지, `gpt-5.6-luna`는 `low`부터 `max`까지 받습니다.
앞의 두 모델은 메뉴에 나오지 않으므로 `--model`로 지정하세요.
권장 coding-lead 대안은 `gpt-6.2-sol`과 `xhigh`이며 `gpt-6.2-astra`, `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`, GPT-5.6 Sol도 이전 세대 선택지로 계속 사용할 수 있습니다. 이미 이 가운데 하나를 쓰는 설정은 그대로 둡니다.
카탈로그에는 GPT-5.6 Sol, Terra, Luna의 지원 종료일이 등록되어 있지 않습니다.
`--model luna`는 `model = "gpt-5.6-luna"`를 작성하며 LitCodex는 `model_reasoning_effort = "max"`를 작성합니다.
이는 공식 Codex CLI/config 안내를 따르는 백엔드 호환성 완화 조치입니다. `gpt-5.6-sol`과 `gpt-5.6-terra`를
유효하지 않거나 지원 중단되었거나 지원되지 않는다고 표현하지 않습니다. 카탈로그에서 지원 종료 예정일이 등록된 모델은
`gpt-5.5`뿐이며, 날짜는 2026-10-14이고 업그레이드 권장 모델은 `gpt-5.6-sol`입니다. 세션마다 `-m gpt-5.5`를
반복해서 지정할 필요가 없습니다.

일반 설치와 업데이트는 이미 설정된 모델을 바꾸지 않습니다. 기존 안전 정책을 통과하는 공급자 지정 루트 모델을 그대로 보존합니다. 모델이 지원하지 않는 effort를 쓰는 라우트(예: `gpt-5.6-luna`와 `ultra`)는 바꾸지 않고 실패 종료합니다.
기존 명시적 Sol 표현은 일반 설치에서 보존됩니다. 한 번 검토한 `litcodex install --reconfigure`만 기존 루트를 선택한 별칭으로 바꾸고,
관련 없는 설정을 유지합니다. 새 설치와 명시적 관리 재구성에서는 `model_context_window`과 `model_auto_compact_token_limit`을
설정하지 않고 Codex 호스트 기본값을 따릅니다. 기존의 기본값처럼 보이는 사용자 루트와 유효한 역할 TOML도 일반 재설치에서 초기화하지 않습니다.

번들된 litwork 라우팅은 역할별로 고정합니다. `litcodex-plan`, `litcodex-momus`, `litcodex-litwork-reviewer`는
`gpt-6.3-astra`와 `xhigh`를 사용합니다. `litcodex-explorer`, `litcodex-librarian`, `litcodex-metis`는
`gpt-6-luna`와 `max`를 사용합니다. 설치기는 파일을 쓰기 전에 TOML 라우트를 검증합니다. 개발자 지시문은
여섯 named-role 모두에서 그대로 복사되며 지시문 안의 라우트처럼 보이는 텍스트는 데이터로만 처리합니다. 알 수 없거나
안전하지 않은 라우트(예: `gpt-5.6-luna`나 `gpt-6-luna`와 `ultra`)는 거부합니다.

대화형 설치기는 리드와 helper마다 모델을 먼저 묻고, 이어서 그 모델의 effort를 묻습니다. 권장 effort가 맨 위에 나오고,
effort가 하나뿐인 모델은 두 번째 질문을 건너뜁니다. 메뉴와 플래그는 모두 설치된 Codex의 모델과 effort, 그리고 `model-catalog.json`의 짧은 이름을 받습니다. helper 경로를
직접 정하려면 `--subagent-model`과 `--subagent-effort`를 쓰세요. 새 기본 helper는 리드가 Astra여도 GPT-6 Luna/max입니다.
네이티브 `[agents.default].config_file`은 자동 검색되는
`<CODEX_HOME>/agents/` 밖의 `<CODEX_HOME>/litcodex-default.toml` 모델 전용 generic 역할을 가리키며, 여섯 named-role은
`agents/` 아래에 남습니다. `--subagent-model gpt-6.3-astra --subagent-effort low`를 명시하면 그 generic 역할에 Astra/low를
선택할 수 있습니다. 직접 `litcodex config migrate --model` 파서도 같은 모델과 effort를 받습니다. 지원되지 않는 `default_subagent_model` 전역 키는 작성하지 않습니다. 영수증이나 doctor의
라우트 요약은 네이티브 JSONL child 영수증 없이는 child 실행을 주장하지 않습니다.

### Windows / PowerShell

Windows의 npm은 `codex`를 `.cmd`, `.exe`로, 일부 PowerShell 환경에서는 `codex.ps1` 하나뿐인 shim으로 설치합니다. 0.3.66부터
설치 프로그램은 `codex.cmd`/`codex.bat`을 `ComSpec`(`cmd.exe /d /s /c`)으로 실행해 표준 출력에서 Codex 버전을 읽고, 이번
릴리스는 `codex.ps1`만 있는 PATH도 `powershell -NoProfile -ExecutionPolicy Bypass -File`로 실행합니다. 설치가
`LITCODEX_INSTALL_CODEX_VERSION_UNSUPPORTED · codex-version-unrecognized`로 실패한다면 npx 캐시에 남은 0.3.66 이전 사본을
돌리고 있을 가능성이 큽니다. 고정 버전 복구 명령을 실행하세요.

```powershell
npm exec --yes --package @litfamily/litcodex@1.1.33 -- litcodex install
```

> `npx`는 패키지를 캐시하므로 버전 없는 `npm exec --package @litfamily/litcodex -- litcodex`는 옛 캐시 버전을 계속 실행할 수
> 있습니다. 버전을 고정(`@1.1.33` 또는 `@latest`)하면 npx가 오래된 캐시 항목을 건너뜁니다.

Lit-loop의 디스크립터 기반 파일 시스템 보장은 POSIX에서만 됩니다. Node는 이 검사에 필요한 Windows의 디렉터리 디스크립터와
`openat`/`dir_fd` 계약을 제공하지 않고, Python의 `dir_fd` API도 Unix 전용입니다. Windows에서는 디스크립터가 필요한 Python
경로가 `BLOCKED_UNSUPPORTED_PYTHON_POSIX_RUNTIME`으로 닫힌 채 실패합니다. 이는 예상된 부분 지원이며 동등성 주장이 아닙니다.

### 모델 카탈로그 갱신

새 Codex 모델을 쓰려면 Codex를 업데이트한 뒤 `litcodex install --reconfigure`를 실행하세요. 설치기가 모델 목록을 Codex에서
읽으므로 LitCodex를 먼저 고칠 일은 없습니다. 일반 설치와 업데이트는 이미 설정된 모델을 그대로 둡니다.

아래는 LitCodex를 직접 고치는 사람을 위한 내용입니다. `packages/litcodex-ai/model-catalog.json`은 LitCodex가 정하는 내용이
바뀔 때만 고칩니다. 기본 경로와 권장 경로, 역할 경로, 짧은 이름, 오래된 모델의 안전 제한, legacy profile 매핑, Codex가
답하지 못할 때 쓰는 목록이 여기에 해당합니다. `packages/litcodex-ai/src/config-migration/catalog.ts`가 이 JSON을 검증하고 읽습니다.

네이티브 Codex 역할 설정은 `plugins/litcodex/components/lit-loop/agents/`의 TOML로 배포되므로,
각 파일의 라우트 헤더는 JSON `roles`의 정적 미러입니다. 역할 기본값을 바꾸면 대응하는 TOML 헤더도 같은 catalog 경로로 맞춥니다.
JSON을 직접 수정한 뒤 `npm run build`와
`npm run test:vitest -- plugins/litcodex/components/lit-loop/test/gpt56-authored-roles.test.ts`를 실행해
모든 배포 TOML의 역할 목록과 model/effort 값을 검증합니다. 별도 카탈로그 생성 단계는 없습니다. 설치기의 모델 선택은
`packages/litcodex-ai/src/install/install-model-choice.test.ts`가 확인하고, 이 문서 내용은
`node --test tools/readme.test.mjs`가 확인합니다. 번들 skill prose도 바꾸면
`npm run generate:skill-payload-hashes`로 hash를 다시 만들고
`npm run check:skill-payload-hashes`로 확인합니다.

## lit 활성화

Codex 작성창에 다음처럼 입력합니다.

```text
lit 회원가입 폼에 입력 검증을 추가해줘
```

훅은 경계 토큰과 문맥에 맞는 모드를 라우팅합니다. `split`, `literal`, `litmus`처럼 글자만 포함한
단어와 코드 스팬·코드 펜스 안의 입력은 발동하지 않습니다. 슬래시로 시작하는 일반적인 명령 형태도 무시하지만, 예외가 둘 있습니다. 정확한 `/litresearch`는 연구 모드로 라우팅하고, Tern의 `/` 메뉴가 쓰는 `/$litcodex:<skill>`은 그 스킬을 부릅니다.
정확히 단독으로 입력한 `handoff`와 정확히 단독으로 입력한 `lit-scientific-visualization`은 별도 라우트입니다.

### 작은 결과물 하나부터

빈 프로젝트에서 직접 확인할 수 있는 작업을 맡겨보세요.

```text
lit 현재 폴더에 HTML 파일 하나로 할 일 목록을 만들어줘. 외부 의존성은 설치하지 마.
할 일 추가와 완료 처리를 확인하고, 확인하지 못한 부분은 따로 남겨줘.
```

결과물, 실제로 확인한 내용, 남은 일을 살펴보세요. 상태 마크가 떴다는 사실만으로 화면이 정상
동작한다고 볼 수는 없습니다. `lit now`로 지금 상황과 내가 할 일을 확인하고, 세션을 마치기 전에는
다른 문구 없이 `handoff`만 보내세요. 다음 세션에서는 그 인수인계 문서와 프로젝트 목표를
먼저 읽고 이어가도록 요청합니다.

| 단계 | 작업에 남기는 것 |
| --- | --- |
| 계획하기 | 통과 여부를 확인할 수 있는 목표와 기준 |
| 만들기 | 직접 살펴볼 수 있는 작은 결과물 |
| 확인하기 | 완료한 기준의 증거와 아직 해결하지 못한 문제 |
| 다음 작업에 건네기 | 결정한 내용, 남은 일, 다시 시작할 위치 |

Codex의 native goal과 로컬 루프 기록은 별도로 관리됩니다. native goal 도구가 없으면 에이전트는 로컬 기록만
이어 가면서 Codex 목표와 맞추지 못했다고 적어 둡니다. paused 또는 blocked인 native goal은
아래 복구 절차를 따라야 합니다. 인수인계 문서를 작성했다고 자동으로 재개되지는 않습니다.

## lit 명령어 패밀리

| 입력 | 모드 | 동작 |
| --- | --- | --- |
| `lit` 또는 `lit-loop` | **lit-loop** | 증거 체크포인트가 있는 실행 루프 |
| `litwork` | **litwork** | 수동 QA 증거를 포함한 결과 중심 작업 |
| `lit-plan` 또는 `lit plan` | **lit-plan** | 범위가 제한된 계획과 검증 체크리스트 작성. 계획이 저장되면 같은 세션에서 2시간 안에 `go`를 입력해 바로 시작. 프로젝트 밖 경로는 `Scope roots: <경로> (<동작>)` 줄로 적고, 빠진 줄은 Stop 훅이 한 번 알려 줌 |
| `deep-interview` 또는 `lit deep interview` | **deep-interview** | 모호한 요구를 질문으로 좁히는 계획 전용 탐색 |
| `lit crucible`, `lit crucible .litcodex/plans/<이름>.md`, `lit-crucible <요구>` | **lit-crucible** | 작업 전과 도중에 약점을 찌름. 있는 것을 보고 모드를 고름: 내 요구를 직접 쓰거나 계획이 없으면 계획용 정리, 체크된 행이 없는 계획이면 프리모템(실패할 만한 원인과 걸리는 행, 실행이 사람을 기다릴 자리, 멈출 신호), 진행 중인 실행이나 체크된 행이 있는 계획이면 새로 띄운 읽기 전용 도우미의 `CONTINUE`, `FIX`, `STOP` 중 하나(도우미가 없는 환경에서는 세션이 직접 판단). 프롬프트의 계획 경로가 먼저고, 다음은 이 세션의 실행, `yes`를 기다리는 계획, 열린 계획이 하나뿐일 때의 그 계획이며 여럿이면 어느 것인지 묻습니다. 계획을 새로 쓰지 않고 실행을 끝내지도 않습니다. Start Work Stop 훅이 같은 행에 대해 한 번, 두 번째 "행 변화 없음" 알림과 함께 이 점검을 권합니다 |
| `lit brainstorm`, `lit ideation` 또는 `lit idea` | **lit-brainstorm** | 서로 다른 선택지를 많이 낸 뒤 고를 수 있는 짧은 목록으로 좁힘, 만들지는 않음 |
| `lit schematic` 또는 `lit-schematic` | **lit-schematic** | 실제 장비를 SVG, PDF, PNG로 그림: P&ID, PFD, 실험 장치 그림, 아이소메트릭 컷어웨이. 이런 요청을 담은 단독 `lit`도 이 스킬로 이어짐 |
| `lit hijack` 또는 `lit-hijack` | **lit-hijack** | 다른 사람이 공개한 기법(게시물, 아티클, 저장소, PDF)을 내 스킬로 옮김: 출처와 라이선스를 먼저 적고, 원문 표현 없는 명세를 쓰고, 따로 구현한 뒤 전후 비교로 증명함 |
| `lit now`, `lit 지금`, `lit 현황` 또는 `lit 어디까지` | **lit-adhd** | 이 세션의 상황과 지금 내가 할 일. 새 세션에서는 최근 세션들을 모은 카드. "내가 뭐하면 돼?"처럼 질문만 보내도 같은 답이 나오고, `lit adhd`와 `lit rewind`는 `lit now`와 똑같음 |
| 새 세션에서 `lit now`, 또는 `lit now 자세히` | **lit-adhd** | 새 세션에서는 최근 Codex 세션을 읽고 여섯 줄 안팎의 판정 카드를 보여 줌: 지난번 본 뒤 바뀐 것(증거 있는 완료만), 지문이 붙은 할 일 하나와 정확한 입력, 이유와 안 하면 생기는 일, 기다리는 일 최대 두 개(push·배포는 `네 확인 필요:` 질문으로만), 읽은 범위. 전부 읽었을 때만 `지금 할 일 없음`. `lit now 자세히`는 어느 세션에서든 KPI 보드로 정리. 지금 할 일(행동 하나, 이유 하나, 입력할 말), 한눈에 보기(끝남·진행 중·나를 기다림·남음과 전체 진행 막대), 마일스톤(계획마다 막대 한 줄), 최근 끝낸 일, 남은 일, `할 일 → 이렇게` 모양의 알림 최대 5개를 차례로 보여 줌. 보드 아래에 세션별 요청, 진행 중·쉬는 중·끝냄·대기 상태, 게이지, 멈춘 작업 목록이 붙음. 끝난 세션은 검토하도록 권하고, 할 일이 따로 없으면 이 worktree HANDOFF의 `## Next`에서 다음 걸음을 가져옴. `lit continue`는 멈춘 루프를 그 단계 그대로 이어감 |
| `litgoal` 또는 `lit goal` | **litgoal** | 완료 기준을 정하고 유지: 목표와 기준을 lit-loop와 Start Work가 향해 가는 루프 상태에 연결 |
| `lit ultra-brainstorm <주제>` | **ultra-brainstorm** | 값싼 아이디어 에이전트를 몇 개 띄울지 비용 한 줄과 함께 묻고(100개 권장), 관점 하나씩 주어 펼친 뒤 모으고 심사해 상위 10개를 `.litcodex/brainstorm/`에 저장 |
| `lit team <목표>` | **lit-team** | 이 세션이 서브에이전트, fan-out, herdr 창 또는 worktree를 지휘하고, 멈춘 멤버를 깨우고, 합치고, 다시 검증해 보고 하나를 보냄. 멤버는 커밋하지 않음 |
| `lit-comprehend` 또는 `comprehend` | **lit-comprehend** | 작업 트리 밖에 자체 완결형 설명 자료 생성 |
| `review-work` 또는 `lit review` | **review-work** | Start Work 전에는 계획 검토, 뒤에는 작업 검토(읽기 전용). 있는 것을 보고 모드를 고르며 `lit review plan` 또는 `lit review work`로 지정 |
| `review-plan`, `lit plan review` 또는 `lit 계획 리뷰` | **review-work** | 계획 검토로 가는 별도 경로(읽기 전용). 계획의 의존 행렬과 `## Orchestration` 절도 확인 |
| `litresearch`, `/litresearch` 또는 `lit research` | **litresearch** | 사실·가설·출처·불확실성을 나누는 연구 저널 |
| `lit start work <plan-name>` | **Start Work** | 승인된 계획을 증거와 함께 실행. 내가 직접 시작한 실행은 되돌리기 지점을 저장하고, 모든 로컬 단계를 묻지 않고 실행하며, 금지된 행동만 건너뜁니다. 건너뛴 단계는 되돌리기 명령과 함께 끝 보고에 나옵니다. `litcodex config autonomy ask`를 쓰면 그런 단계를 보관했다가 끝에 한 번 묻습니다(`lit approve`, 정확히 `lit approve x`, `lit deny`, `lit clear`, `lit skip-row`. 아래 Start Work 실행 절 참고). `lit pause`/`lit resume`은 어느 방식에서든 실행을 멈추고 다시 시작하며, `## Done when`의 `check:`가 통과하면 스스로 끝납니다. 프로젝트의 어느 창이나 폴더에서든 `lit cancel`(`lit 취소`)로 실행을 끝낼 수 있습니다. `go`는 lit-plan의 질문에 `yes`와 같게 답하며 2시간 동안 통합니다. |
| 정확히 단독으로 입력한 `handoff` | **lit-handoff** | 비밀값을 보호하는 재개 패킷 생성 또는 갱신 |
| 정확히 단독으로 입력한 `lit-scientific-visualization` | **lit-scientific-visualization** | 훅을 통해 출판용 시각화 어댑터 로드 |

세션의 첫 `lit …`은 전체 활성화를 보냅니다. 같은 모드를 다시 입력하면 그 모드가 이미 켜져 있다는 짧은 안내만 가고,
스킬 파일을 다시 읽거나 새 계획·목표를 만들거나 단계를 초기화하지 않습니다. `lit` 다음에 `lit plan`을 입력하면
모드가 바뀌므로 계획 활성화를 한 번 전체로 보냅니다. 단독 `lit`이나 `lit continue`는 모드를 바꾸지 않고 켜져 있는 모드를 이어 갑니다. 진행 중인 Start Work 계획, 발행된 계획, 열린 목표가 있을 때
단독 `lit` 또는 `lit continue`를 입력하면 그 작업을 이어 간다고 알리고 새 계획을 만들지 않습니다. `lit new …`,
`lit restart …`, 새 세션, 압축 직후의 첫 `lit`은 처음부터 전체로 보냅니다. 작업도 진행 중인 일도 없이 단독으로
입력한 `lit`은 무엇을 시작할지 되묻습니다. Start Work는 프롬프트에 권한 부여가 들어 있으므로 항상 전체 활성화를 보냅니다.
세션별 기록은 `.litcodex/lit-reentry/`에 남고, 파일이 없거나 읽을 수 없으면 전체 활성화를 보냅니다. 스킬은 Codex skill picker 또는
`$litcodex:lit-fetch`, `$litcodex:lit-korean` 같은 정확한 ID로 선택할 수 있습니다.

## Start Work 실행

Start Work 실행은 `.litcodex/plans/`의 승인된 계획을 읽고, 줄을 하나씩 체크하고, `## Done when` 확인이 통과하면 닫힙니다.
설정 하나 `autonomy`가 혼자 해서는 안 되는 단계를 어떻게 다룰지 정합니다.

| | `zero-touch`: 묻지 않는 실행 | `ask`: 묻는 실행 |
| --- | --- | --- |
| 정해지는 때 | 아무것도 정하지 않았고 내가 직접 시작한 실행(직접 친 `lit start work`, 또는 계획 질문에 `yes`나 `go`) | 아무것도 정하지 않았고 모델이 혼자 시작한 실행, 또는 `litcodex config autonomy ask` |
| 첫 단계 전 | 되돌리기 지점을 저장 | 아무것도 저장하지 않음 |
| 금지된 단계 | 거절하고 건너뛴 단계로 기록하며 보관하지 않음 | 정확한 글자와 폴더 그대로 보관 |
| 평범한 로컬 단계 | 실행 | 가드가 읽을 수 있으면 실행, 아니면 보관 |
| 끝 | 보고 하나: 끝낸 줄, `BLOCKED:` 이유, 명령 형태의 건너뛴 단계, 되돌리기 명령 | 받은편지함 하나. `lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit skip-row [N]`, `lit pause`, `lit resume`으로 답함 |

`litcodex config autonomy zero-touch`, `ask`, `status`는 `<CODEX_HOME>/litcodex/autonomy.json`(`{"autonomy":"zero-touch"}`
또는 `{"autonomy":"ask"}`)을 쓰고 읽습니다. 저장된 값이 우선하고, 바꾼 값은 다음 실행부터 적용됩니다.

**되돌리기 지점.** zero-touch 실행을 시작할 때 LitCodex는 프로젝트를 비공개 bare Git 저장소 `.litcodex/snapshots.git`에
`refs/runs/<work-id>`로 기록합니다. 비공개 인덱스를 거치므로 프로젝트 자신의 Git은 건드리지 않습니다. `.git`, 상태 폴더
(`.litcodex/plans`만 남김), `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*`, 5MB를 넘는 파일은 빠집니다. 자기 Git
저장소를 가진 폴더는 저장하지 않고, 되돌리기도 그 폴더를 건드리지 않습니다. 프로젝트가 500MB 또는 파일 5만 개를 넘으면
나머지가 들어갈 때까지 가장 큰 폴더부터 빼고, 사본은 `refs/partial/<work-id>`로 기록합니다. 뺀 폴더는 시작할 때와 끝 보고에서
이름을 알려 줍니다. 실행은 그런 폴더를 통째로 지우는 일을 거절하고, 그 안의 다른 변경이나 삭제는 되돌릴 수 없습니다. 최근 다섯
번의 실행까지 남습니다. Git이 없거나, 프로젝트 폴더 바로 아래에 파일이 너무 많거나, 사본을 만드는 데 60초가 넘게 걸리면
실행은 그렇게 한 번 알리고 `ask`로 이어 갑니다.

끝 보고는 그대로 붙여 넣을 수 있는 정확한 명령을 출력합니다. Start Work 컴포넌트 자신의 CLI에 있는
`restore <work-id> [--exact] --cwd <project>` 명령이고, 그 CLI는 `litcodex path`가 보여 주는 플러그인 폴더 안에 있습니다.
이 명령은 달라진 파일을 저장된 내용으로 다시 씁니다. 그 뒤에 고친 파일도 예전 내용으로 돌아갑니다. `--exact`를 붙이면 시작한 뒤에
생긴 파일도 치웁니다. 지워지는 것은 없습니다. 덮어쓰거나 치우는 파일은 먼저 `.litcodex/restored-over/` 안의 폴더로 옮기고, 답에서
그 폴더와 파일 이름을 알려 줍니다. 실행보다 오래됐지만 저장되지 않았던 파일은 그대로 두고 이름을 알려 줍니다.

**zero-touch 실행이 거절하는 것.** 푸시, 배포, 태그, 버전 올리기, reset. 실행 헌장 밖의 커밋, 커밋을 만드는 모든
명령(merge, cherry-pick, revert, rebase, `am`, pull, 커밋 전의 브랜치 전환)과 기록을 다시 쓰는 명령. 비밀 파일과 설정,
저장된 자격 증명이나 Git 설정 전체를 출력하는 명령 포함. `.git`, 상태 폴더, 프로젝트와 임시 폴더 밖에 쓰기. 내려받은 것을
셸로 바로 넘기는 명령. 관리자 권한을 요구하는 모든 명령. 실행이 쓴 JavaScript나 Python 스크립트는 직접 입력해도 실행될
명령만 띄울 수 있고, LitCodex가 읽을 수 없는 것을 띄우면 거절합니다. 명령은 실제로 하는 일로 판단하므로, 파일에 쓰기만 하는 글에는
이런 말이 들어 있어도 됩니다. 그 밖의 로컬 단계는 실행합니다. 비밀 파일, Codex 설정, Codex 홈은
두 방식 모두에서 거부하며 보관하지 않습니다.

**두 방식 모두에서.**

- 계획의 `Run charter: commit on <branch> in <repo>` 줄은 내가 직접 시작한 뒤 그 브랜치에 커밋하도록 허락하고,
  `Scope roots: <path> (<actions>)` 줄은 직접 시작한 입력이 그 줄을 쓴 그대로 덮을 때만 그 폴더를 허락합니다. `goal: native`는
  항상 끝나는 Codex 자체 goal을 켭니다.
- 같은 프로젝트의 다른 Codex 세션은 실행 중에 읽기만 할 수 있습니다. 실행한 세션이 2시간 동안 아무것도 하지 않으면,
  다른 세션에서 직접 친 `lit start work`가 실행을 넘겨받습니다.
- 30분 동안 아무것도 보내지 않은 helper 레인은 받은편지함에 그 레인을 닫는 명령
  (`lane-finalize`, 실행을 쥔 세션만 쓸 수 있음)과 함께 나옵니다.
- 병렬 작성자가 원장을 갈라놓았을 때(`LEDGER_CONFLICT`)는 같은 CLI의 `repair-ledger --cwd <path>` 명령이 상태 파일이 가진 이벤트를 남기고,
  진 줄은 `.litcodex/lit-loop/ledger.quarantine.jsonl`로 옮기며, 결정할 수 없는 충돌은 거절합니다.
- LitCodex가 실행할 수 없는 `## Done when` 줄은 모델에게 한 번 넘기고 실행하지 않았다고 보고한 뒤에도 실행을 닫습니다.
- `## Done when` 확인이 시간 안에 끝나지 않으면 한 번 알립니다. 계획이 그대로인 채 또 시간을 넘기면 실행을 닫고, 마지막 줄에서
  그 확인을 직접 실행하라고 알려 줍니다.

## 명령어

| 명령 | 동작 |
| --- | --- |
| `litcodex install` | LitCodex 플러그인과 훅 등록 |
| `litcodex doctor` | 설치, 호스트 설정, 루프 상태 진단 |
| `litcodex uninstall` | 플러그인과 관리 설정 제거 |
| `litcodex update` | npm 레지스트리를 지금 확인해 최신 LitCodex를 전역 npm 패키지와 Codex에 설치. 새 사본이 점검에 실패하면 되돌림 |
| `litcodex extensions list`, `check`, `install`, `update`, `remove`, `prune-backups`, `prune-versions` | `~/.codex/skills/`의 LitFamily 확장 17개 관리. `--yes`를 붙이기 전에는 할 일만 보여 줌. `prune-versions`는 아무것도 지우지 않음(Codex는 확장마다 사본 하나만 둠) |
| `litcodex config` | 모든 설정과 현재 값, 고를 수 있는 값을 보여 줌. 아무것도 쓰지 않음 |
| `litcodex config <key> <value>` | 설정 하나 변경: `autonomy`, `park-notice`, `receipt-gate`, `verify-nudge`, `agentFile`, `attribution`, `mark`, `club`, `look`, `motion`, `accent`, `appearance`, `band`, `notify`, `spinner`, `glyphs`, `screen-status`, `sunset`. 잘못된 키나 값은 64로 끝나고 아무것도 쓰지 않음 |
| `litcodex config mark on\|meta\|off` | 확장 엔진이 만든 파일 표시: 보이는 표시와 메타데이터, 메타데이터만, 또는 없음 |
| `litcodex config club on\|off` | 초대한 사람이 기록되면 카드에 클럽 모양 표시 |
| `litcodex config autonomy zero-touch\|ask\|status` | 묻지 않는 Start Work 실행과 묻는 실행 중 고름. 아래 Start Work 실행 절 참고 |
| `litcodex config migrate` | 관리되는 Codex 설정을 미리 보거나 적용 |
| `litcodex why "<prompt>"` | 프롬프트가 어느 경로로 가는지, 그 경로를 고른 규칙과 함께 보여 줌. 아무것도 쓰지 않음 |
| `litcodex prune [--json]` | Codex가 세션마다 읽는 AGENTS.md 글의 토큰 추정과 저장소를 되풀이하는 줄 보고. 파일은 바꾸지 않음. 프롬프트 전체가 `lit prune`이면 같은 보고를 스레드에 보여 줌 |
| `litcodex invite [@<github-id>]` | 초대한 사람을 이 컴퓨터에만 기록(처음 기록이 유지됨). 인자 없이 쓰면 공유할 줄을 보여 줌. 프롬프트 전체가 `lit invite @<id>`여도 같음 |
| `litcodex sessions [--json]` | 이 프로젝트의 살아 있는 LIT 세션을 최근 순으로, 맡은 실행과 열린 목표와 함께 보여 줌 |
| `litcodex evidence [--session <id>]` | 목표의 기준, 도우미 레인, 게이트를 보여 줌. 아무것도 쓰지 않음 |
| `litcodex workflow-check [--json]` | Codex의 훅, 플러그인, 목표, 도우미 에이전트 기능이 켜져 있는지 보고. 아무것도 바꾸지 않음 |
| `litcodex workflow-stage <family> <stage>` | 카드의 워크플로 지도 이동(`main`, `research`, `loop`) |
| `litcodex install --permission-mode safe\|balanced\|yolo` | 그 모드로 Codex를 시작하는 플래그를 보여 줌. LitCodex는 권한 설정을 쓰지 않음 |
| `litcodex hook user-prompt-submit` | 호스트가 호출하는 훅 진입점 |
| `node <plugin folder>/components/wikify-knowledge/dist/cli.js query <words>` | 단어와 맞는 받아들인 wikify 기록을 출력. 읽기 전용. 나머지 두 동사는 `event capture`와 `review save` |
| `litcodex loop create` | 브리프에서 목표와 성공 기준 도출 |
| `litcodex loop status --json` | 루프 상태를 JSON으로 확인 |
| `litcodex loop run` | 다음 실행 가능한 목표 선택 |
| `litcodex loop record-evidence` | 기준별 통과·실패·차단 결과 기록 |
| `litcodex loop checkpoint` | 모든 기준 통과 시 목표 완료 처리 |
| `litcodex loop steer --decision <d> --reason "<why>"` | 방향 결정 기록(`continue`, `narrow`, `widen`, `pivot`, `stop`). `loop status`가 마지막 결정을 보여 줌 |
| `litcodex loop doctor` | 루프 상태 진단 또는 복구 |
| `litcodex path` | 설치된 플러그인 폴더를 보여 줌. 설치 전에는 설치 줄을 보여 주고 1로 끝남 |

전역 설치가 없다면 이후 명령도 `npm exec --yes --package @litfamily/litcodex@1.1.33 -- litcodex <command>` 형식으로 실행하세요. 예를 들어
`npm exec --yes --package @litfamily/litcodex@1.1.33 -- litcodex doctor`를 사용합니다.

## 두 번째 창에서 LIT 보기

`litcodex hud`는 LIT가 가장 최근에 움직인 Codex 세션의 카드를 두 번째 터미널 창에 실시간으로 보여 줍니다. 기록을 읽기만
하고 파일은 쓰지 않습니다.

배경이 어두운 트루컬러 터미널에서 창 너비가 40칸 이상이면 테두리를 두른 카드 한 장으로 그려집니다.

- 제목에는 지금 도는 스킬(멈춰 둔 스킬이 있으면 함께)과 상태 단어가 있습니다.
- 첫 두 줄에는 단계 지도와 일하는 자식 에이전트 수, 작업 게이지와 다음 작업, 실행 중인 도구가 있습니다. 그 아래에 자식
  에이전트와 다른 세션이 열을 맞춰 나오고, 쓰고 있는 LIT 스킬이 이어집니다.
- 아래 테두리에는 컨텍스트 사용량, 5시간과 주간 한도, 브랜치, 폴더, 마지막 소식 시각, 짧은 세션 id가 적힙니다. 아는 것만
  그리고, 창이 좁으면 오른쪽 것부터 빠집니다.
- 창 너비가 60칸 이상이면 카드가 비워 둔 칸에 해와 별, 바다가 나옵니다. 창에 줄이 남으면 카드가 세 줄까지 늘어나 자리를
  만들고, 창이 낮으면 제목과 최신 줄을 남깁니다.

LIT가 일하는 동안, 그리고 완료가 기록된 뒤 2초 동안만 움직입니다. 움직이려고 기록을 다시 읽지는 않으며 터미널 출력이 초당
18KB쯤 늘어납니다. 더 좁은 창, `COLORFGBG`로 밝은 배경을 알리는 터미널, 트루컬러가 아닌 터미널, `NO_COLOR`, `--once`에서는
테두리 없는 줄로 나옵니다.

알약과 게이지 끝은 고를 것 없이 하나의 기준을 따릅니다. Windows Terminal, VS Code, kitty, WezTerm, Ghostty이거나 설치된
글꼴 이름이 Nerd Font이면 둥글게 그립니다(macOS와 Linux에서는 `litcodex install`과 `litcodex update`가 글꼴을 넣습니다).
SSH에서는 터미널만 봅니다. 둘 다 아니면 게이지는 칸 수 그대로 두고 둥근 끝도 대괄호도 그리지 않습니다. 테두리 카드, 더 좁은 창의
트루컬러 줄, `litcodex run`, 노을 푸터, 색을 켠 채팅 카드, 설치 카드가 모두 이 기준 하나를 따르므로 둥근 끝과 각진 끝이 섞이지
않습니다. 네모 글자가 보이는 터미널을 위한 탈출구는 `LITCODEX_HUD_GLYPHS=square` 하나이고, HUD와 `litcodex run`, 설치 카드,
훅에서 듣습니다. 푸터는 Codex 환경에 이 변수가 있을 때만 따릅니다. 예전 설치가 저장한 값은 auto로 읽습니다. `litcodex doctor`
마지막의 `ROUND_ENDS:` 줄이 지금 상태와 바꿀 방법 하나를 알려 줍니다.

테두리 카드의 사용량 숫자를 위해 그 세션의 Codex 로그 끝부분을 5초에 한 번까지만, 파일이 바뀌었을 때만 읽습니다.

## 자동 핸드오프

자동 핸드오프는 기본으로 켜져 있고 컨텍스트 창의 40%에서 동작합니다. 쉬운 설명은 [자동 핸드오프 안내](./auto-handoff-Ko-KR.md)에 있고,
이 절은 훅 구성을 보려는 분을 위해 구성 요소만 정리합니다.

| 구성 요소 | 위치 | 하는 일 |
| --- | --- | --- |
| 스위치 | 프롬프트 `lit-handoff auto off`, `on <percent> [compact]`, `status`, 또는 `LITCODEX_AUTO_HANDOFF=0`/`=1`과 `LITCODEX_AUTO_HANDOFF_PERCENT` | 끄지 않으면 40%로 켜져 있고, 다른 퍼센트(1~99)를 정할 수 있습니다. 명령은 프롬프트를 막아 모델이 보지 못하게 합니다. |
| 확인하고 요청 | Stop 훅, `litcodex hook stop` | 세션 기록에서 마지막 토큰 수를 읽고, 퍼센트 이상이면 한 번 넘을 때마다 한 번, 핸드오프를 저장하라는 지시로 종료를 막습니다. `stop_hook_active`일 때는 이 세션의 Start Work 실행이나 lit-loop 목표가 열려 있을 때만 동작하며, 그때 지시는 같은 턴에서 지금 행을 계속하라고 말합니다. |
| 압축 | 프로젝트 `.codex/config.toml`의 `model_post_turn_compact_threshold_percent`, 또는 사용자의 `/compact` | 키가 설정돼 있고 Codex 설정에서 프로젝트를 신뢰했다면 핸드오프 턴 뒤에 Codex가 압축합니다(Codex CLI 0.158 이상). 아니면 모델이 `/compact` 실행을 안내합니다. |
| 압축 기록 | PostCompact 훅, `litcodex hook post-compact` | 핸드오프를 요청한 세션이 압축됐다고 표시합니다. |
| 다시 불러오기 | SessionStart 훅(source `compact`), `litcodex hook session-start`, 그다음 UserPromptSubmit | 이 세션이 방금 저장한 핸드오프의 앞부분을 한 번 넣습니다. 오래된 핸드오프나 이 세션의 표식 줄이 없는 핸드오프는 거부합니다. Start Work 실행이나 lit-loop 목표가 열려 있으면 핸드오프를 읽고 지금 행을 계속하라는 줄을 하나 더합니다. Codex 훅은 프롬프트를 보낼 수 없어서, 턴 사이에 압축한 뒤에는 그 줄이 사용자의 다음 프롬프트를 기다립니다. |
| 상태 보기 | `litcodex doctor`의 `automatic handoff` 줄, `lit-handoff auto status` | 켜짐/꺼짐, 퍼센트, 출처를 보여 주고, 퍼센트가 Codex 자체 압축 지점에 닿으면 경고합니다. |

핸드오프 파일은 [lit-handoff](../plugins/litcodex/skills/lit-handoff/SKILL.md)의 저장 위치 규칙을 따르고,
다시 불러올 때 알아보는 표식인 `Auto-handoff session: <session id>` 줄을 담습니다. 관련 파일은
[개인정보 안내](./privacy.md#automatic-handoff)에 있습니다.

## 카드의 스레드

자식 에이전트가 메인 스레드 아래에서 돌고 있거나, 프로젝트의 다른 세션이 최근 15분 안에 움직이거나 보고했다면, 카드와 텍스트
HUD가 워크플로 줄 아래에 그 스레드를 나열합니다. 체인의 부모가 먼저 나오고, 그다음 `N lanes in parallel` 줄과 자식
에이전트마다 한 줄이 나오며, 다른 세션이 마지막에 옵니다. 돌고 있는 것이 먼저이고, 쉬는 것이 그다음, 나머지가 그 뒤이며
각 묶음 안에서는 최신 순입니다. 턴이 닫힌 세션은 `idle`로 읽히고, 다른 세션이 끝낸 Start Work 실행은 1분 동안 `done`으로
보이다가 사라집니다. 터미널이나 창 이름은 보여 주지 않습니다. 훅은 모든 세션이 함께 쓰는 Codex 프로세스 아래에서 돌 수
있어서 거기서 읽은 창은 다른 세션의 것일 수 있기 때문입니다. 세션마다의 상태는 PostToolUse와 Stop 훅이 쓰는
`.litcodex/liveness/` 아래의 작은 기록에서 옵니다. 최대 네 줄을 보여 주고 나머지는 `+N more`로 셉니다. 두 숫자를 모두 알
때만 `▉▉░░░ 2/5` 같은 게이지가 나오고, 그렇지 않으면 알려진 것을 말로(`step 4`, `3 steps`, `starting`) 적으며 데스크톱 카드는
움직이는 맥박을 더합니다. 자식은 플러그인의 `SubagentStart`와 `SubagentStop` 훅(아무것도 출력하지 않고 실패해도 막지 않음)과
자식 자신의 도구 호출에서 옵니다. 자식마다 id, 표시 이름, 에이전트 종류, 횟수만 담은 작은 파일이
`.litcodex/lane-state/<session>/`에 남고, 프롬프트, 명령, 메시지는 저장하지 않으며 하루가 지난 파일은 지웁니다.

## 카드 색

`litcodex screen-status on|off|status`는 UserPromptSubmit와 Stop 훅이 출력하는 LIT 카드의 색을 정하는 사용자 단위
스위치입니다. 기본값은 꺼짐이고 `$CODEX_HOME/litcodex/screen-status.json`에 저장되며(원자적 쓰기, 심볼릭 링크를 거치지
않음), `LITCODEX_SCREEN_STATUS=1|0`이 이를 덮어씁니다. 켜면 카드에 노을색 LIT 알약, 현재 단계를 감싼 알약, 낮은 해가 있는
수평선 줄이 붙고, 턴이 나를 기다리면 호박색으로 바뀝니다. `NO_COLOR`는 카드를 그대로 두고, 색이 없어도 말은 같습니다.
훅 입력에는 클라이언트 이름이 없고 Codex 데스크톱 앱과 IDE는 색 코드를 글자 그대로 보여 주므로, 색은 터미널 `codex`
사용자용입니다.

훅은 창도 볼 수 없고 Codex 서버를 시작한 터미널의 환경에서 돕니다. 그래서 색은 저장된 선택 두 가지를 따릅니다.
`litcodex screen-status light`는 흰 창용으로, 글자는 창 자신의 색을 쓰고 알약, 표시, 수평선에만 색을 입힙니다. 기본값
`dark`로 돌아갈 수 있습니다. `litcodex screen-status 256`은 24비트 색이 없는 터미널용이고 `truecolor`로 돌아갑니다.
`litcodex sunset status`는 두 선택을 모두 알려 줍니다.

`litcodex statusline`은 상태 줄 명령용으로 한 줄을 출력합니다. 표준 입력의 선택적 JSON(최대 64 KiB, 최대 200 ms)을 Claude
호환 모양(`session_id`, `cwd` 또는 `workspace.current_dir`)으로 읽습니다. LIT가 아는 세션이면 그 세션을, 아니면 그 폴더의
가장 새 LIT 세션을, 그것도 없으면 가장 새 LIT 세션을 `litcodex hud`와 같은 기록으로 보여 줍니다. 줄에는 경로, 단계 지도,
실행 중인 도구와 시계가 `COLUMNS` 칸에 맞춰 들어갑니다. `NO_COLOR`가 없으면 경로에 색이 붙습니다. 보여 줄 것이 없거나
오류가 나면 빈 줄을 출력하고 종료 코드는 언제나 0입니다. Codex 자체는 상태 줄 명령을 실행하지 않으며, 푸터는 다음 절에
있습니다.

## Codex 푸터

`litcodex sunset on|off|status`는 터미널 `codex` 푸터에 LIT 노을을 띄울지 정합니다. Codex 0.172 이상은 MCP 도구 하나가
상태 줄을 그리게 하며, 실험 기능 `tui_extensions_statusline` 뒤에 있습니다. `on`은 이 Codex가 그 기능을 나열하는지 확인한
뒤 `$CODEX_HOME/config.toml`의 `[features]`에서 켜고 `[tui]`의 `status_line_provider`를 플러그인의 `lit_statusline` 도구로
정합니다. 쓴 뒤 Codex가 설정을 한 번 불러 보고, 불러오지 못하면 파일을 되돌립니다. `off`는 선택을 지우고 기능을 이전 값으로
되돌리며, 제거도 같은 일을 합니다. 내 `status_line` 항목은 유지되어 노을 옆에 나옵니다. 다른 제공자, 명시적 `"default"`,
점이나 인라인 `tui`/`features` 키가 있는 설정은 건드리지 않고 `/statusline`을 안내합니다.

LIT 카드 서버는 Codex가 주는 스레드 스냅샷과 `litcodex hud`와 같은 기록으로 줄을 초당 한 번 그리며 아무것도 쓰지 않습니다.
터미널에 크기를 물어 64열 24행부터는 세 줄, 그보다 작으면 한 줄입니다. Codex의 공용 백그라운드 서버에는 터미널이 없어서
거기서는 해가 먼저 서고 글이 뒤따르므로, 휴대폰처럼 좁은 창은 해를 지키고 줄 끝만 잃습니다(Windows는 아직 시험하지
않았습니다). Git이나 네트워크가 필요한 항목(`branch-changes`, `pull-request-number`)과 `task-progress`는 보이지 않습니다.
`litcodex run` 아래에서는 패널이 노을이므로 푸터가 기본 푸터로 돌아갑니다.

설치 프로그램이 터미널에서 이 기능을 한 번 묻고, LIT 활성화 아래의 한 줄이 한 번 알려 줍니다. 답은
`$CODEX_HOME/litcodex/sunset.json`에 저장됩니다.

## LIT 패널과 함께 Codex 실행

`litcodex run [-- <codex args>]`는 PATH에서 찾은 `codex`를 같은 폴더와 환경에서, 실제 터미널보다 패널의 줄 수만큼 짧은
의사 터미널에서 시작합니다. `--` 뒤의 모든 것은 그대로 Codex에 전달되고, 그 앞에서는 `--help`와 `--dry-run`만 받습니다. 키는
바이트 그대로 Codex에 갑니다. Codex의 출력은 필터를 거치는데, 이 필터는 모든 스크롤 영역(`ESC[r`, `ESC[;r`, `ESC[t;br`)이
Codex의 마지막 줄에서 끝나도록 고쳐 쓰고, 읽기 끝에 걸린 미완성 이스케이프 시퀀스(CSI, BEL이나 ST까지의 OSC 또는 DCS 문자열,
홀로 있는 ESC)나 UTF-8 문자는 나머지가 올 때까지 붙잡아 둡니다. 붙잡힌 꼬리는 아직 끝나지 않았어도 50 ms 뒤에 씁니다.

24비트 또는 256색을 알리는 어두운 터미널에서 60열 24행 이상이면 패널은 `litcodex hud`의 틀 있는 카드이며 일곱 줄, 터미널이
34줄부터는 아홉 줄입니다. LIT가 일하는 동안과 완료가 기록된 뒤 2초 동안 초당 열 번쯤 움직이고, 움직이는 데 기록을 읽지
않으며 바뀐 줄만 씁니다. 그 밖의 경우(더 작은 창, 밝은 배경, 256색도 truecolor도 알리지 않는 터미널, `NO_COLOR`)에는 네
줄입니다. 턴의 시계가 붙은 경로, 단계 지도, 실행 중인 단계, 체크리스트 한 줄입니다. Codex는 터미널에 배경색을 스스로
묻는데, 패널은 그 답이 지나갈 때 읽을 뿐 스스로 묻지 않으며 `COLORFGBG`를 대신 씁니다. 패널은 온전한 시퀀스 사이에서 끝난
읽기 뒤에 커서 저장과 복원 안에서 그려지고, Codex가 자기 저장 커서를 쥐고 있는 동안(`ESC7`이나 `ESC[s`를 아직 복원하지
않음)에는 그리지 않으며, 글이 바뀌면 자기 타이머로 그립니다(초당 한 번, 카드가 움직일 때는 0.1초). 붙잡힌 꼬리를 억지로
내보낸 뒤나 Codex가 터미널을 초기화한(`ESC c`, `ESC[!p`) 뒤에는 다음 그리기 전에 스크롤 영역을 다시 정합니다. 스레드 포인터가
실행 폴더를 가리키고 LIT 활동이 실행 시작보다 새로운 가장 새 세션을 보여 주고, 그 전에는 `lit <task>`를 입력하라고 안내합니다.
`litcodex hud`가 읽는 기록만 읽고 Codex rollout은 읽지 않으므로 컨텍스트나 한도 숫자는 보이지 않으며 파일을 쓰지 않습니다.
크기 변경은 붙잡힌 것이 없을 때까지 기다린 뒤, 억지로 내보낸 미완성 시퀀스는 CAN으로 끝내고, 새 스크롤 영역을 정하고, 화면을
지우고, 패널을 다시 그리고, Codex 크기를 바꿉니다. 40×12보다 작으면 패널을 버리고 Codex가 화면 전체를 씁니다.

나가는 모든 길은 터미널을 되돌립니다. 원시 모드가 끝나고, 스크롤 영역이 초기화되고, 패널 줄이 지워지고, 커서가 Codex
아래로 갑니다. Codex가 스스로 끝나면 그것이 전부이고 종료 코드는 Codex의 것입니다(신호 n으로 끝났다면 128 + n).
`litcodex run`에 온 SIGINT, SIGTERM, SIGHUP은 Codex에 전달되고, 잡히지 않은 오류는 Codex를 멈춥니다. 마지막 출력은 그래도
터미널에 닿고, 래퍼는 Codex가 끝나기를 최대 1.5초 기다립니다. 그때 Codex가 자기 터미널 모드를 되돌리지 못했을 수 있으므로,
복원은 먼저 대체 화면을 나가고 브래킷 붙여넣기, 포커스 보고, 대체 스크롤, 마우스 보고, 쌓아 둔 키보드 플래그를 끕니다. 종료
코드는 신호면 128 + n, 오류면 1입니다.

Ctrl-Z는 `litcodex run` 안에서 Codex를 멈추지 않습니다(macOS, Codex 0.163.0에서 시험). 키는 다른 키처럼 Codex에 가고 Codex는
계속 돕니다. 자기 정지 신호가 작업 제어 셸이 없는 의사 터미널 안의 프로세스 그룹으로 가기 때문입니다. Ctrl-C로 끝내거나,
작업 제어가 필요하면 그냥 `codex`를 쓰세요.

`node-pty` 1.1.0은 이 명령만 불러오는 선택 의존성입니다. 불러오지 못하거나, 표준 입력이나 출력이 터미널이 아니거나,
터미널이 40×12보다 작거나, 의사 터미널이 시작되지 않으면 메모 한 줄이 stderr로 가고(터미널에서는 `NO_COLOR`가 없을 때 흐리게)
Codex는 터미널 자신의 stdio로 돕니다. PATH에 `codex`가 없으면 명령은 127로 끝납니다. macOS에서 node-pty 1.1.0의 npm 빌드는
`spawn-helper`를 실행 비트 없이 싣습니다. LitCodex의 postinstall 단계와 `litcodex run`이 비트를 설정하지만 패키지 자신의
`node_modules` 아래 사본에만 하며, 다른 곳에서 찾은 node-pty는 그대로 둡니다. 그래도 헬퍼가 실행되지 않으면 메모가 그 파일을
알려 주고 `chmod +x`를 하라고 안내합니다.

## 루프 상태

LitCodex는 현재 프로젝트 루트의 `.litcodex/lit-loop/`에 상태를 저장합니다.

```text
.litcodex/lit-loop/
├── brief.md       # 원본 작업 브리프
├── goals.json     # 목표·성공 기준·상태
├── ledger.jsonl   # append-only 감사 로그
└── evidence/      # 기준별 실제 표면 증거
```

쓰기 작업은 원자적으로 수행합니다. 손상된 `goals.json`은 `.bak`으로 보존하고 덮어쓰지 않습니다.
프로젝트의 `.litcodex/` 상태는 git에서 무시되며 npm 및 marketplace payload에서 제외됩니다.

## 동작 확인

```sh
litcodex doctor
litcodex loop doctor
```

`doctor`는 플러그인 등록, 훅 연결, 설정, 루프 상태를 보고합니다. 인증 없는 설치 검증은 격리된 환경에서
패키지를 pack하고 `litcodex install --no-tui --codex-autonomous --json` 및 `litcodex doctor --json`을
실행하며, 모델 실행은 `NOT_REQUESTED`로 남깁니다.

## 안전

- 모든 성공 기준에 증거가 있어야 목표를 완료합니다.
- 진단은 읽기 전용입니다. 조건에 맞는 대화형 관리 명령은 별도 업데이트 실행기를 통해 새 전역 패키지를 설치할 수 있습니다. [개인정보·업데이트 설정](privacy.md)을 확인하세요.
- `~/.codex/config.toml`의 관련 없는 키는 보존합니다. 재구성 전에는 `--dry-run`으로 확인하세요.
- 플러그인 제거는 LitCodex가 관리하는 항목만 대상으로 합니다.

### 호스트 한계

Codex 자체의 성질이라 Start Work 자동 실행이 우회만 할 수 있는 점들입니다.

- `BLOCKED: codex exec는 훅의 systemMessage를 보여 주지 않습니다.` exec 모드에서는 보류된 단계 목록과 보류 알림이
  모델의 답을 거쳐서만 전달됩니다. `lit approve`나 `lit approve x`를 입력하기 전에 그 답을 읽어 보세요.
- `BLOCKED: Codex는 훅을 샌드박스 밖에서 실행합니다.` Stop 훅, `lit approve`가 다시 실행하는 단계, `## Done when`
  확인 명령은 모두 사용자 계정 권한으로 돕니다. LitCodex는 보여 준 목록의 다이제스트, 동의, Done-when 줄을
  `CODEX_HOME` 아래에 봉인하고, 사용자가 본 뒤 바뀐 목록이나 확인 줄은 실행 전에 거부합니다.
- `BLOCKED: 가드는 명령 글자만 읽고, 프로그램이 실제로 하는 일은 보지 못합니다.` 프로젝트 안의 스크립트는 작성자가
  쓴 대로 무엇이든 할 수 있으니, 그런 스크립트를 부르는 실행을 승인하기 전에 내용을 확인하세요.

## 더 깊은 문서

- [LitCodex 계약](./spec/litcodex-contract.md) — 훅, 상태, 증거 경계
- [참조 분석](./reference-analysis.md) — 설계와 호환성 메모
- [릴리스 provenance](./release/provenance.md) 및 [publish checklist](./release/publish-checklist.md)
- [CHANGELOG.md](../CHANGELOG.md) — 릴리스 이력

설치기 수정 후에는 기본 검증에 이어 `npm run qa:installer-tty`를 실행할 수 있습니다. POSIX/Python 3에서
실제 패키지를 pack·설치하고 저장소에 고정된 Codex CLI와 격리 프로필로 터미널 정책 18개를 검증합니다. 질문 카드도 포함합니다.
질문 응답과 실행 시간에는 상한이 있으며, pack 과정에서 빌드하므로 다른 검증과 동시에 실행하지 마세요.
기록은 `.litcodex/installer-tty-policy/`에 남고 설치 경로·프로필·npm 캐시는 실행 후 제거됩니다.

## 문제 해결

**출력 전에 pane이 닫혔다면 원인은 아직 확인되지 않은 상태입니다.** 설치 성공이나 플러그인 충돌로
단정하지 마세요. 이미 열린 터미널에서 [격리된 체험 절차](./npm-migration.md#isolated-local-trial)에 따라
도움말 → 설치 → doctor를 한 단계씩 실행하고 바로 다음 줄에서 종료 코드를 기록하세요. 오류가 난
단계에서 멈추고 명령·출력·종료 코드를 공유하되 인증값과 개인 설정 내용은 제외합니다. 호스트 실행은
설치 명령에 연결하지 않습니다.

- **`lit`에 반응하지 않아요.** `litcodex doctor`로 훅 연결을 확인하고 Codex 시작 검토에서 훅을 승인하세요.
- **`litcodex: command not found`.** `npm ls -g @litfamily/litcodex`와 npm 전역 bin 디렉터리의 `PATH`를 확인하세요.
- **루프 상태가 이상해요.** `litcodex loop doctor`를 실행하세요. 손상된 목표는 `.bak`으로 보존됩니다.
- **native goal이 blocked 또는 paused예요.** `/goal resume`을 실행하고 활성 상태를 확인한 뒤 `litcodex loop run --retry-failed`로 다시 실행하세요.
- **설치 계획만 보고 싶어요.** `litcodex --dry-run install`을 실행하세요.

## 제거

```sh
litcodex uninstall
```

등록된 플러그인과 LitCodex 관리 설정을 제거하며, 관련 없는 Codex 설정은 남겨 둡니다.

## 라이선스

MIT
