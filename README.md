# 구슬 조편성 게임

기존 낙하형 룰렛과 원형 경기장의 Arena Roulette 중 선택할 수 있는 조편성 웹 게임입니다. 두 모드 모두 구슬이 실제로 진입한 입구로 조를 배정합니다.

## 실행

https://boss489.github.io/marble-team-maker-20261207/

로컬에서는 이 폴더에서 `python3 -m http.server 8765`를 실행하고 http://localhost:8765 를 엽니다.

## 검증

`node --test *.test.mjs`

상세 실행 결과는 `검증결과.txt`를 참고하세요.

등수 모드의 `Wheel of fortune · 긴 코스 (3배)`에는 물레방아 4개, 갈림 경사로 2개와 회전 막대·범퍼가 있습니다. 빈 구간에 회전 막대 10개를 추가했고 맨 아래 막대는 원래 위치에 있습니다. 벽에 구슬을 가두던 복사 장애물을 제거하고 결승선 오른쪽 통로를 넓혔으며, 전체 등수는 마지막 구슬의 실제 도착까지 기다립니다.

`long-rank-physics.test.mjs`는 게임에 포함된 Box2D WASM과 엔진 코드로 2·6·30·100명 각 10회 경주, 슬로모션, 밀치기 효과를 끈 경주, 장애물 위 정지 상태를 검사합니다. 전원 완주, 코스 이탈, 정체 시간, 구간별 추월과 마지막 도착 판정을 검증합니다.

## 구성 및 배포

정적 파일을 GitHub Pages의 `main` 브랜치 루트에서 제공합니다. `team-mode.js`에 기존 모드의 조별 정원, 도착 판정, 경사로, 카메라 로직이 있습니다. `arena-physics.js`는 신규 모드의 독립적인 물리 시뮬레이션이며 `arena-ui.js`가 화면과 기존 결과 UI를 연결합니다.

기존 엔진은 빌드된 JavaScript를 수정한 상태입니다. 원본 엔진을 다시 빌드할 경우 해당 수정 사항을 별도로 반영해야 합니다. 오래된 소스맵과 IDE 설정은 저장소에서 제외합니다.

원본 경주 엔진: [lazygyu/roulette](https://github.com/lazygyu/roulette), MIT License (`LICENSE` 참고).
