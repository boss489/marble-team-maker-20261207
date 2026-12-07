# 구슬 조편성 게임

실제 물리 시뮬레이션에서 구슬이 들어간 도착 구멍으로 조를 배정하는 웹 게임입니다.

## 실행

https://boss489.github.io/marble-team-maker-20261207/

로컬에서는 이 폴더에서 `python3 -m http.server 8765`를 실행하고 http://localhost:8765 를 엽니다.

## 검증

`node --test team-mode.test.mjs`

상세 실행 결과는 `검증결과.txt`를 참고하세요.

## 구성 및 배포

정적 파일을 GitHub Pages의 `main` 브랜치 루트에서 제공합니다. `team-mode.js`에 조별 정원, 도착 판정, 경사로, 카메라 로직이 있습니다.

기존 엔진은 빌드된 JavaScript를 수정한 상태입니다. 원본 엔진을 다시 빌드할 경우 해당 수정 사항을 별도로 반영해야 합니다. 오래된 소스맵과 IDE 설정은 저장소에서 제외합니다.

원본 경주 엔진: [lazygyu/roulette](https://github.com/lazygyu/roulette), MIT License (`LICENSE` 참고).
