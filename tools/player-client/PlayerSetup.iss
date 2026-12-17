#define ClientAppId "{{FF2B6FF1-E27D-4F63-9F73-0A3FAD4367FF}"

[Setup]
AppId={#ClientAppId}
AppName=次元召唤联机客户端
AppVersion={#ClientVersion}
DefaultDirName={code:ClientInstallDirectory}
UsePreviousAppDir=no
DefaultGroupName=次元召唤
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
SourceDir={#StageDir}
OutputDir={#BuildOutput}
OutputBaseFilename=TSOD-Player-Setup-x64
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
SetupIconFile={#StageDir}\DimensionSummon.ico
UninstallDisplayIcon={app}\TSOD.exe

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; Flags: unchecked

[InstallDelete]
Type: files; Name: "{app}\DimensionSummon.exe"
Type: files; Name: "{app}\sealed-assets\*.tsodasset"
Type: files; Name: "{app}\assets\*-????????.png"
Type: files; Name: "{app}\assets\*-????????.jpg"
Type: files; Name: "{app}\assets\*-????????.jpeg"
Type: files; Name: "{app}\assets\*-????????.webp"
Type: files; Name: "{app}\assets\*-????????.avif"
Type: files; Name: "{app}\assets\*-????????.gif"
Type: files; Name: "{app}\assets\*-????????.svg"
Type: files; Name: "{app}\assets\*-????????.ico"
Type: files; Name: "{app}\assets\*-????????.mp3"
Type: files; Name: "{app}\assets\*-????????.wav"
Type: files; Name: "{app}\assets\*-????????.ogg"
Type: files; Name: "{app}\assets\*-????????.m4a"
Type: files; Name: "{app}\assets\*-????????.flac"
Type: files; Name: "{app}\assets\*-????????.woff"
Type: files; Name: "{app}\assets\*-????????.woff2"
Type: files; Name: "{app}\assets\*-????????.ttf"
Type: files; Name: "{app}\assets\*-????????.otf"

[Files]
Source: "TSOD.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "Microsoft.Web.WebView2.Core.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "Microsoft.Web.WebView2.WinForms.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "WebView2-LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "WebView2-NOTICE.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "server.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "sealed-assets\*.tsodasset"; DestDir: "{app}\sealed-assets"; Flags: ignoreversion nocompression
Source: "webview2-bootstrapper.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView2

[Icons]
Name: "{group}\次元召唤"; Filename: "{app}\TSOD.exe"
Name: "{userdesktop}\次元召唤"; Filename: "{app}\TSOD.exe"; Tasks: desktopicon

[Run]
Filename: "{tmp}\webview2-bootstrapper.exe"; Parameters: "/silent /install"; StatusMsg: "正在安装 WebView2…"; Flags: runhidden waituntilterminated; Check: NeedsWebView2
Filename: "{app}\TSOD.exe"; Description: "打开次元召唤"; Flags: nowait postinstall skipifsilent

[Code]
function InstalledClientDirectory: String;
var
  Key: String;
begin
  Key := 'SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\' + ExpandConstant('{#ClientAppId}') + '_is1';
  if not RegQueryStringValue(HKCU, Key, 'Inno Setup: App Path', Result) then
    Result := '';
end;

function ClientInstallDirectory(Param: String): String;
begin
  Result := InstalledClientDirectory;
  if (Result = '') or (CompareText(AddBackslash(Result),
    AddBackslash(ExpandConstant('{localappdata}\Programs\DimensionSummon'))) = 0) then
    Result := ExpandConstant('{localappdata}\Programs\TSOD');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  PreviousDir: String;
begin
  Result := '';
  PreviousDir := InstalledClientDirectory;
  if (PreviousDir <> '') and DirExists(PreviousDir) and
    (CompareText(AddBackslash(PreviousDir), AddBackslash(WizardDirValue)) <> 0) then
    Result := '要更换安装目录，请先在 Windows 中卸载旧版次元召唤联机客户端，再运行本安装包。';
end;

function HasRuntime(Root: Integer): Boolean;
var
  Version: String;
begin
  Result := RegQueryStringValue(Root, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
    and (Version <> '') and (Version <> '0.0.0.0');
end;

function NeedsWebView2: Boolean;
begin
  Result := not (HasRuntime(HKLM32) or HasRuntime(HKCU) or HasRuntime(HKLM64));
end;
