; VALOPRAC desktop installer (Inno Setup 6).
; Built by scripts/build-unreal-windows.ps1, which passes AppVersion, SourceDir and OutputDir.
; Installs per user (no admin prompt) so the game can write its profile and saves next to itself.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\builds\Win64"
#endif
#ifndef OutputDir
  #define OutputDir "..\builds"
#endif

[Setup]
AppId={{6F3C2B9E-5A41-4D8B-9E7C-2A1F0B7D4C61}
AppName=VALOPRAC
AppVersion={#AppVersion}
AppPublisher=VALOPRAC
AppPublisherURL=https://valoprac.trade
DefaultDirName={localappdata}\Programs\VALOPRAC
DefaultGroupName=VALOPRAC
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=VALOPRAC-{#AppVersion}-Setup
Compression=lzma2/ultra64
SolidCompression=yes
DiskSpanning=no
WizardStyle=modern
UninstallDisplayIcon={app}\VALOPRAC.exe

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\VALOPRAC"; Filename: "{app}\VALOPRAC.exe"
Name: "{group}\{cm:UninstallProgram,VALOPRAC}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\VALOPRAC"; Filename: "{app}\VALOPRAC.exe"; Tasks: desktopicon

[Run]
; UE's prerequisite installer (Visual C++ runtime) is staged by -prereqs.
Filename: "{app}\Engine\Extras\Redist\en-us\UEPrereqSetup_x64.exe"; Parameters: "/quiet /norestart"; StatusMsg: "Visual C++ runtime..."; Flags: skipifdoesntexist waituntilterminated
Filename: "{app}\VALOPRAC.exe"; Description: "{cm:LaunchProgram,VALOPRAC}"; Flags: nowait postinstall skipifsilent
