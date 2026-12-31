# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

현재 코드 버전: [V2.0.47](docs/releases/v2.0.47.md)

> 자체 개발된 크로스 플랫폼 데스크톱 AI 워크벤치: 자신만의 모델과 API 키를 사용해 로컬 우선 클라이언트 하나에서 대화, 파일 이해, 지식 참조, 스크린샷 질문, 워크스페이스 작업을 모두 처리합니다.

[클라이언트 다운로드](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## 선택하는 이유

- **3개 플랫폼에서 동일한 경험, 완전 자체 개발**: Windows / macOS / Linux에서 통일된 사용 경험을 제공하며, Windows는 트레이와 플로팅 빠른 대화를 지원합니다. macOS 빌드는 Developer ID 서명과 Apple 공증을 거쳤으며, 상위 클라이언트를 덧씌운 스킨이 아닙니다.
- **모델과 데이터는 내가 통제**: API 키를 직접 준비하며 G-LLM 게이트웨이, OpenAI 호환 공급자, Anthropic / Gemini 네이티브 프로토콜을 지원합니다. 대화, 어시스턴트, 지식 베이스, 메모리는 우선 로컬에 저장되고 채팅, API 키, 파일, 스크린샷, 지식 베이스 내용을 수집하지 않습니다.
- **어시스턴트 우선, 채팅 그 이상**: 상황별로 어시스턴트를 만들거나 선택할 수 있고, 총괄 어시스턴트 "Weiwo"는 복잡한 작업을 여러 전문 어시스턴트에 병렬로 나눠 처리합니다.
- **직접 손을 쓰는 워크스페이스 에이전트**: 승인된 디렉터리 안에서 파일을 읽고 수정하고, 스크립트를 실행하고, 통제된 브라우저를 조작합니다. Windows는 OS 수준 쓰기 격리 샌드박스를 제공하고, 작업은 건별 승인되며 저장된 권한 규칙은 조회·철회할 수 있습니다.

## 누구에게 적합한가 / 부적합한가

- **적합**: 자체 모델을 사용하고 싶고, 로컬 데이터와 프라이버시를 중시하며, 3개 플랫폼에서 통일된 데스크톱 경험이 필요한 개인과 팀. 화이트라벨, OEM, 사내 구축 배포가 필요한 기업에게도 적합합니다([상용 라이선스](./COMMERCIAL_LICENSE.md) 참조).
- **부적합**: 설정 없이 특정 벤더의 호스팅 채팅 서비스를 바로 쓰고 싶은 사용자. 이 프로젝트는 모델 공급자와 API 키를 직접 준비해야 합니다.

## 라이선스 및 버전

V1.1.0부터 [BUSL-1.1](./LICENSE)를 채택: 개인 사용과 기업 내부 업무 사용은 무료입니다. 화이트라벨, OEM, 재판매, 경쟁사 배포, 제3자에 대한 호스팅·관리 서비스 제공에는 [상용 라이선스](./COMMERCIAL_LICENSE.md)가 필요합니다. 버전별 전환일은 동봉된 `LICENSE`를 따릅니다. Microsoft Store 현재 공개 버전은 V2.0.46이며(V2.0.47은 인증 심사 중), [Store 페이지](https://apps.microsoft.com/detail/9MVD547V4ZN9)를 기준으로 합니다.

## 주요 기능

- 역할별 어시스턴트와 모델, Skill, 도구 및 협업 어시스턴트 구성.
- 사용자가 허용한 폴더에서 파일 읽기, 수정, 생성 및 실행 과정 표시.
- 자율 목표 모드에서 단계 계획, 도구 호출, 지속 실행 및 결과 검증.
- 클라우드, 로컬 및 LAN의 OpenAI-compatible API 지원.
- 웹 검색, 이미지 생성 모델, 지식 베이스, 빠른 대화 및 로컬 사용 통계.
- 대화, 설정 및 작업 데이터는 기본적으로 로컬에 저장됩니다.

## 설치

[다운로드 페이지](https://llm.gprophet.com/download) 또는 [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)에서 운영 체제에 맞는 빌드를 받으세요.

## 문서 및 라이선스

자세하고 지속적으로 업데이트되는 문서는 [중국어 README](./README.md) 또는 [English README](./README.en-US.md)를 참조하세요. V1.1.0부터 BUSL-1.1이 적용되며 변환 날짜는 각 릴리스의 `LICENSE`에 정의됩니다. V1.0.10 이전 버전에는 해당 태그의 AGPL-3.0-only가 적용됩니다.
