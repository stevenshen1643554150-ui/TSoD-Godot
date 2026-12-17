[Setup]
#ifdef OnlineClient
AppId={{5799D9E7-A974-48D1-B44B-8930FB4C0AFD}
AppName=次元召唤原生联机版
DefaultDirName={localappdata}\Programs\TSODNativeOnline
DefaultGroupName=次元召唤原生联机版
OutputBaseFilename=TSOD-Native-Online-Setup-x64
AppVersion={#ReleaseVersion}
#else
AppId={{28D21E8B-A090-4D09-896E-BA2B741D31C6}
AppName=次元召唤
DefaultDirName={localappdata}\Programs\TSODNative
DefaultGroupName=次元召唤
OutputBaseFilename=TSOD-Native-Setup-x64
AppVersion=0.1.0
#endif
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
SourceDir={#StageDir}
OutputDir={#BuildOutput}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
SetupIconFile={#StageDir}\DimensionSummon.ico
UninstallDisplayIcon={app}\DimensionSummon.ico

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"

[Files]
Source: "*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
#ifdef OnlineClient
Name: "{autoprograms}\次元召唤原生联机版"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launch-online.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\DimensionSummon.ico"
Name: "{autodesktop}\次元召唤原生联机版"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launch-online.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\DimensionSummon.ico"; Tasks: desktopicon
#else
Name: "{autoprograms}\次元召唤"; Filename: "{app}\次元召唤.exe"; IconFilename: "{app}\DimensionSummon.ico"
Name: "{autodesktop}\次元召唤"; Filename: "{app}\次元召唤.exe"; IconFilename: "{app}\DimensionSummon.ico"; Tasks: desktopicon
#endif

[Run]
#ifdef OnlineClient
Filename: "{sys}\wscript.exe"; Parameters: """{app}\launch-online.vbs"""; WorkingDir: "{app}"; Description: "启动次元召唤"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: files; Name: "{app}\current-version.txt"
Type: filesandordirs; Name: "{app}\versions"
Type: filesandordirs; Name: "{app}\activated"

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
var
  Marker: String;
  Existing: AnsiString;
begin
  if CurStep <> ssPostInstall then
    Exit;
  Marker := ExpandConstant('{app}\current-version.txt');
  if not LoadStringFromFile(Marker, Existing) then
    Existing := '';
  if CompareStr(Trim(String(Existing)), '{#ReleaseVersion}') >= 0 then
    Exit;
  if not SaveStringToFile(Marker, '{#ReleaseVersion}', False) then
    RaiseException('无法保存原生客户端版本。');
end;
#else
Filename: "{app}\次元召唤.exe"; Description: "启动次元召唤"; Flags: nowait postinstall skipifsilent
#endif
