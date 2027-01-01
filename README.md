# 빵굽는 노트

제빵기능사를 준비하는 사람을 위한 한국어 학습 웹앱입니다. 2026년 1월 1일~2027년 12월 31일 Q-Net 출제기준에 맞춰 필기 개념을 정리하고, 2027년 공개 실기 과제를 안내합니다.

- **학습 홈**에서 8개 단원의 문제 풀이 진도와 복습할 문항 수를 한눈에 보고, 해당 단원의 오답 노트로 바로 이동할 수 있습니다.
- **개념 학습**은 8개 단원의 핵심 요약 32개와 심화 교재 48절로 구성됩니다. 재료별 역할, 발효와 굽기의 원리, 공정 이상 진단, 영양과 위생, 생산 실무를 단계별로 읽을 수 있습니다. 제빵률과 반죽 온도, 배합 환산, 손실률은 계산 예시를 따라 익히고, 단원 확인 질문 24개로 이해도를 점검할 수 있습니다. 차례에서 바로 이동하거나 본문의 용어를 검색할 수 있으며, 단원마다 참고 자료와 학습 완료 기록을 제공합니다.
- **문제 풀기**는 직접 작성한 4지선다 연습문제 138개를 제공합니다. 10문항 퀴즈, 단원별 연습, 응용 문제 42개, 전체 문제은행을 선택할 수 있습니다. 학습 홈의 남은 문제 버튼이나 풀이 상태 필터에서 아직 답을 기록하지 않은 문항만 골라 연습할 수 있습니다. 해설의 관련 개념을 열어 보고 닫으면 풀던 문항으로 돌아옵니다.
- **CBT 모의고사**는 여러 단원에서 뽑은 60문항으로 진행됩니다. 타이머는 60분이며, 36문항 이상 맞히면 100점 만점에 60점 기준을 충족합니다. 제출 전에는 답을 지울 수 있고, 답안 목록에서 표시한 문항이나 미응답 문항으로 바로 이동할 수 있습니다. 제한 시간이 끝나면 현재 답안이 제출됩니다. 결과나 응시 기록에서 전체 또는 단원별 오답·미응답 문항과 표시한 문항을 골라 다시 풀 수 있습니다. 모의고사 화면에서는 응시 날짜, 최근·최고 점수와 최근 6회까지의 점수 변화도 볼 수 있습니다.
- **오답 노트**에서 틀린 문항과 모의고사 미응답 문항을 따로 보고, 단원이나 검색어를 함께 적용할 수 있습니다. 내가 고른 답과 정답을 비교하고, 펼친 문항 하나나 검색 결과 전체를 복습할 수 있습니다. 10문항 빠른 복습도 지원합니다. 연습이나 복습을 마친 직후에는 결과 화면에서 이번에 틀린 문항만 다시 풀 수 있습니다. 다시 맞힌 문제는 목록에서 자동으로 빠집니다.
- **실기 가이드**는 2027년 Q-Net 공개 과제 19개의 시험시간, 반죽 온도, 성형·제출 기준, 연습 포인트를 보여줍니다. 품목명이나 과제 번호로 찾고, 연습 완료 여부를 기록해 남은 과제만 볼 수 있습니다. Q-Net 공식 ZIP에서 `merged.pdf`를 꺼내 선택하면 각 과제의 첫 페이지로 이동할 수 있습니다. 개별 PDF 파일명과 통합본 페이지도 과제 카드에 표시됩니다.

## 실행

Python 3가 설치된 환경에서 이 폴더를 열고 다음 명령을 실행합니다.

```sh
python3 -m http.server 3000
```

브라우저에서 <http://localhost:3000>으로 접속합니다. 별도 빌드와 서버 데이터베이스가 필요 없는 정적 웹앱입니다. 진도와 진행 중인 퀴즈는 접속한 브라우저의 로컬 저장소에 저장합니다.

모바일 키보드로 메뉴를 열면 현재 학습 항목으로 이동합니다. Esc로 메뉴를 닫으면 메뉴 버튼으로 돌아옵니다.
연습문제에서 정답을 확인하면 해설로 키보드 초점이 이동하고, Tab으로 관련 개념과 다음 문항으로 갈 수 있습니다.

## 학습 자료

- [Q-Net 제빵기능사 종목 정보](https://www.q-net.or.kr/crf005.do?id=crf00501&gSite=Q&gId=&jmCd=7893&jmNm=%EC%A0%9C%EB%B9%B5%EA%B8%B0%EB%8A%A5%EC%82%AC&jobSearch=N)
- [Q-Net 제빵기능사 출제기준 2026~2027년](https://www.q-net.or.kr/cst006.do?id=cst00601&gSite=Q&gId=&page=1&schText=%EC%A0%9C%EB%B9%B5%EA%B8%B0%EB%8A%A5%EC%82%AC%282026.1.1~2027.12.31%29&schType=T&brdId=Q006&code=1202)
- [Q-Net 2027년도 실기 공개문제 및 변경사항](https://www.q-net.or.kr/cst006.do?id=cst00602&gSite=Q&gId=&artlSeq=5285537&brdId=Q006&code=1204)
- [FDA HACCP 원칙과 적용 지침](https://www.fda.gov/food/hazard-analysis-critical-control-point-haccp/haccp-principles-application-guidelines)
- [FDA 식품 알레르기와 교차접촉 안내](https://www.fda.gov/food/food-labeling-nutrition/food-allergies)
- [CDC 식중독 예방 지침](https://www.cdc.gov/food-safety/prevention/index.html)
- [ASBE 제빵 발효](https://asbe.org/article/fermentation/) 및 [ASBE 굽기 공정](https://asbe.org/article/baking/)
- [King Arthur Baking의 굽기 초반 증기 설명](https://www.kingarthurbaking.com/blog/2017/02/28/steam-in-bread-baking) 및 [칼집 내는 방법](https://www.kingarthurbaking.com/blog/2017/08/04/scoring-bread-dough)

수록된 필기 문제는 출제 범위를 연습하기 위한 창작 문항입니다. 실기 배합표와 제출 수량, 수험자 유의사항은 위 공식 공개문제의 첨부파일을 확인해 주세요.

## 구성

- `content.mjs` · 단원, 실기 과제, 공식 자료 링크
- `textbook.mjs` · 단원별 심화 교재, 확인 질문과 참고 자료
- `questions.mjs` · 문항, 선택지, 정답 해설
- `app.mjs` · 탐색, 퀴즈, CBT, 오답 노트, 브라우저 저장
- `styles.css` · 데스크톱·모바일 스타일

아이콘에는 Google의 Material Symbols Outlined를 사용했습니다. [Apache 2.0 라이선스](assets/material-symbols-LICENSE.txt)
