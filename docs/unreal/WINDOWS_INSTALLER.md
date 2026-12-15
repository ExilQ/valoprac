# VALOPRAC 데스크톱(언리얼 엔진) 설치판 만들기

웹 사이트(valoprac.trade)와는 별개인 Windows 설치용 버전입니다. 언리얼 엔진은
라이선스와 빌드 도구 때문에 Windows PC에서만 빌드할 수 있어서, 아래 순서대로
본인 PC에서 한 번 빌드하면 `VALOPRAC-<버전>-Setup.exe`와 휴대용 zip이 나옵니다.

> 아직 실제 엔진으로 컴파일해 본 적이 없는 코드입니다. 첫 빌드에서 오류가 나면
> 출력된 오류 메시지를 그대로 알려 주세요.

## 1. 한 번만 설치할 것

| 항목 | 어디서 | 비고 |
|---|---|---|
| Unreal Engine 5.7 | Epic Games Launcher → Unreal Engine → 라이브러리 → 엔진 버전 추가 → 5.7 | Epic 계정 필요(무료), 약 60 GB |
| Visual Studio 2022 Community | visualstudio.microsoft.com | 설치 시 **"C++를 사용한 게임 개발"** 워크로드 선택 |
| Inno Setup 6 (선택) | jrsoftware.org | 있으면 Setup.exe까지, 없으면 zip만 만듭니다 |
| Git | git-scm.com | 저장소 받기용 |
| Node.js 24와 pnpm | nodejs.org, 설치 후 `corepack enable` | 빌드 때마다 총 모델을 웹판에서 뽑아 옵니다 |

권장 사양: 8코어 이상 CPU, 32 GB RAM, SSD 여유 공간 100 GB. 첫 빌드는 1~2시간 걸릴 수 있습니다.

## 2. 빌드

```powershell
git clone https://github.com/ExilQ/valoprac.git
cd valoprac
git checkout production
pnpm install
scripts\build-unreal-windows.bat
```

스크립트가 하는 일:

1. 엔진(레지스트리, `C:\Program Files\Epic Games\UE_5.7`)과 Visual Studio C++ 도구를 찾습니다.
   엔진을 다른 곳에 깔았다면 먼저 `set VALOPRAC_UE_ROOT=D:\Epic Games\UE_5.7`.
2. 에디터 모듈을 빌드하고 `prepare_assets.py`로 재질, Range 레벨, 효과음,
   캐릭터 모델(`SK_FieldAgent`)을 가져옵니다.
3. `VALOPRAC` 데스크톱 타깃을 Shipping으로 컴파일·쿠킹·패키징합니다.
4. `unreal\builds\` 아래에 게임 폴더(`Win64`), zip, Setup.exe, `SHA256SUMS.txt`를 만듭니다.

총 모델은 빌드할 때마다 웹판에서 다시 뽑습니다. 무기 수치·맵·캐릭터 데이터까지 다시 뽑고 싶을 때는
`scripts\build-unreal-windows.bat -Reexport`로 실행합니다.

## 3. 확인

`unreal\builds\Win64\VALOPRAC.exe`를 먼저 실행해 보세요.

| 키 | 동작 |
|---|---|
| WASD, Space, Ctrl, Shift | 이동, 점프, 앉기, 걷기 |
| 마우스 왼쪽 / 오른쪽 | 사격 / 조준(칼: 베기 / 찌르기) |
| 1 / 2 / 3 | 주무기 / 셰리프 / 칼 |
| R | 재장전 |
| Esc | 메뉴: ↑↓ 맵, ←→ 주무기, - = 감도, [ ] 시야각, G 그래픽, R 기록 초기화, Enter 계속, Q 저장 후 종료 |

설정은 게임 폴더의 `VALOPRAC\Saved\valoprac-profile.json`(환경에 따라 `%LOCALAPPDATA%\VALOPRAC\Saved`)에 저장됩니다.
설치 프로그램은 관리자 권한 없이 `%LOCALAPPDATA%\Programs\VALOPRAC`에 설치해서 이 파일을 쓸 수 있게 합니다.
캐릭터 모델 가져오기에 실패하면 게임은 멈추지 않고 단순한 판정 박스 모양으로 표적을 그립니다.

## 4. 배포

Setup.exe는 코드 서명이 없어서 처음에는 Windows SmartScreen 경고가 뜹니다
("추가 정보 → 실행"). GitHub 릴리즈에 올릴 때는 Setup.exe, zip, `SHA256SUMS.txt`를 함께 올립니다.
배포 전 언리얼 엔진 EULA의 고지 문구는 `THIRD_PARTY_NOTICES.md`에 정리해 두었습니다.
