# 판교 SK VIEW Terrace 실거래가 대시보드

경기 성남시 분당구 판교대장로7길 37(대장동 590) 판교SKVIEWTerrace의 매매·전월세 실거래가 추이와 매물 현황을 보여주는 정적 페이지입니다.

- 라이브: https://hhhback.github.io/dev-tools/pangyo-skview-terrace/
- 데이터 기준: 국토교통부 실거래가 공개시스템 신고분
- 마지막 갱신: 2026-12-16

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 골격(헤더·KPI·차트·분석·표) |
| `styles.css` | 레이아웃·반응형(데스크톱 / 390px 모바일) |
| `app.js` | `data.json`을 읽어 지표·차트·표를 계산해 그림 |
| `data.json` | **원자료. 매주 이 파일만 고치면 나머지는 자동 반영** |

## 매주 갱신 절차

1. 아래 4개 공개 집계 사이트에서 같은 단지의 신규 거래를 확인합니다(국토부 신고분을 각자 집계).
   - https://lineestate.co.kr/complexes/A10023042
   - https://dapt.kr/연립다세대/경기도/성남분당구/대장동/판교SKVIEWTerrace/vBn0042
   - https://ilsangkit.co.kr/real-estate/villa-sale/gyeonggi/seongnam-bundang/판교SKVIEWTerrace
   - https://m.richgo.ai/realty/danji/a1GTjiP
2. `data.json`의 해당 배열에 행을 추가합니다.
   - `sales[]` — 매매. `{ "date": "YYYY-MM-DD", "area": 84|76, "m2": 전용면적, "floor": 층, "price": 만원 단위, "type": "중개"|"직거래" }`
   - `rents[]` — 전월세. `{ "date", "area", "m2", "floor", "deposit": 만원, "monthly": 만원(전세면 0), "kind": "전세"|"월세", "renewed": true|false }`
3. `meta.updated`를 갱신일로 바꿉니다.
4. `market{}`(매물 건수·호가·소화 기간)과 `peers[]`(인근 단지 최근 실거래)를 새 값으로 바꿉니다.
5. 푸시합니다. `main`과 `gh-pages` 두 브랜치의 같은 경로를 함께 갱신해야 사이트에 반영됩니다.

```bash
git add pangyo-skview-terrace/data.json
git commit -m "data: 판교SK뷰테라스 실거래 갱신 YYYY-MM-DD"
git push origin main
# gh-pages 브랜치의 같은 파일도 같은 내용으로 갱신 후 push
```

## 계산 규칙

- 중위값·평균·전세가율·갭은 모두 `app.js`가 `data.json`으로 직접 계산합니다. 페이지에 숫자를 하드코딩하지 않았습니다.
- 전세 통계는 갱신 계약(`"renewed": true`)을 제외한 신규 계약만 씁니다.
- 거래 3건 미만 분기는 표본이 작아 중위선을 그리지 않는 것을 원칙으로 합니다(현재는 1건 분기도 점선으로 이어 표시).
- 계약일 기준이며 신고는 계약 후 30일 이내이므로, 최근 1개월은 비어 보일 수 있습니다.

## 데이터 한계

- 국토부 실거래 신고 시차(최대 30일), 계약 해제 미반영, 직거래 포함 여부는 사이트마다 다릅니다.
- 매물·호가는 중개사무소 등록가로 실거래와 다르고, 하루 단위로 바뀝니다.
- 리치고 시세와 집나라·디아파트의 예상 시세는 추정값이며 실거래가 아닙니다. 이 대시보드의 KPI는 실거래와 중위값만 사용합니다.
