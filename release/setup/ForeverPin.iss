; Instalador do ForeverPin (Inno Setup 6.6 ou mais novo) - by revmpt
; montado por release/build-setup.js

#ifndef AppVer
  #define AppVer "0.0.0"
#endif
#define AppId "{{91C07D85-0CB7-4C00-AC9D-52CAD74E8F5E}"

[Setup]
AppId={#AppId}
AppName=ForeverPin
AppVersion={#AppVer}
AppVerName=ForeverPin {#AppVer}
AppPublisher=revmpt
AppPublisherURL=https://github.com/DaviGerhardt/ForeverPin
AppSupportURL=https://github.com/DaviGerhardt/ForeverPin
AppUpdatesURL=https://github.com/DaviGerhardt/ForeverPin/releases
AppCopyright=by revmpt
VersionInfoVersion={#AppVer}
VersionInfoProductName=ForeverPin
VersionInfoDescription=Instalador do ForeverPin
VersionInfoCompany=revmpt
; o Premiere so procura plugins nesta pasta, por isso ela nao muda
DefaultDirName={userappdata}\Adobe\CEP\extensions\ForeverPin
UsePreviousAppDir=no
DisableDirPage=yes
DirExistsWarning=no
UninstallFilesDir={localappdata}\Programs\ForeverPin
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
DisableWelcomePage=no
DisableReadyPage=no
ShowLanguageDialog=no
CloseApplications=no
OutputDir={#OutDir}
OutputBaseFilename=ForeverPin-Setup-v{#AppVer}
SetupIconFile=icon.ico
UninstallDisplayIcon={localappdata}\Programs\ForeverPin\icon.ico
UninstallDisplayName=ForeverPin
WizardStyle=modern dark
WizardSizePercent=100
WizardImageFile=wizard-164.bmp,wizard-205.bmp,wizard-246.bmp,wizard-287.bmp,wizard-328.bmp,wizard-410.bmp
WizardSmallImageFile=small-55.bmp,small-69.bmp,small-82.bmp,small-96.bmp,small-110.bmp,small-138.bmp
WizardImageStretch=yes
Compression=lzma2/max
LZMADictionarySize=16384
LZMANumBlockThreads=1
SolidCompression=yes

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Messages]
pt.SetupWindowTitle=Instalar o ForeverPin
pt.WelcomeLabel1=Bem-vindo ao ForeverPin
pt.WelcomeLabel2=Seu feed do Pinterest, dentro do Premiere Pro.%n%nVamos colocar o ForeverPin {#AppVer} no seu Premiere.
pt.WizardReady=Pronto para instalar
pt.ReadyLabel1=Falta só um clique.
pt.ReadyLabel2a=Confira e clique em Instalar.
pt.ReadyLabel2b=Confira e clique em Instalar.
pt.ButtonNext=&Avançar >
pt.FinishedHeadingLabel=Tudo pronto!
pt.FinishedLabel=O ForeverPin {#AppVer} foi instalado.%n%nNo Premiere, abra Janela › Extensões › ForeverPin.%n%nSe ele não aparecer na lista, feche e abra o Premiere.
pt.FinishedLabelNoIcons=O ForeverPin {#AppVer} foi instalado.%n%nNo Premiere, abra Janela › Extensões › ForeverPin.%n%nSe ele não aparecer na lista, feche e abra o Premiere.
pt.ConfirmUninstall=Remover o ForeverPin deste computador?%n%nAs mídias que você usou, em Documentos, NÃO são tocadas.
pt.UninstalledAll=O ForeverPin foi removido. As mídias que você usou continuam em Documentos.

[InstallDelete]
; so o codigo do painel; os dados da pessoa ficam em outras pastas
Type: filesandordirs; Name: "{app}\js"
Type: filesandordirs; Name: "{app}\css"
Type: filesandordirs; Name: "{app}\jsx"

[Files]
; quadros do logo animado (so para a tela do instalador; ficam no topo para abrir rapido)
Source: "anim\*.bmp"; Flags: dontcopy
Source: "icon.ico"; DestDir: "{localappdata}\Programs\ForeverPin"; Flags: ignoreversion
; o manifest vai por ultimo: e por ele que o painel sabe que a versao nova chegou inteira
Source: "{#SrcDir}\*"; DestDir: "{app}"; Excludes: "\CSXS\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#SrcDir}\.debug"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SrcDir}\CSXS\*"; DestDir: "{app}\CSXS"; Flags: ignoreversion

[Registry]
; libera extensoes nao assinadas no Premiere (sem Creative Cloud, sem loja)
Root: HKCU; Subkey: "Software\Adobe\CSXS.9"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.10"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.11"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.12"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.13"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.14"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.15"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.16"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"

[UninstallDelete]
; a pasta do plugin (a atualizacao pelo painel pode ter posto arquivos novos) e o cache, que so tem copias baixadas e nao usadas.
; Documentos\ForeverPin nunca e tocada.
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{localappdata}\ForeverPin\cache"
Type: dirifempty; Name: "{localappdata}\ForeverPin"
Type: dirifempty; Name: "{localappdata}\Programs\ForeverPin"

[Code]
const
  QUADROS = 60;
  PERGUNTA = 'Sair também da conta do Pinterest neste PC e apagar o histórico e os ajustes do ForeverPin?' + #13#10 + #13#10 + 'Escolha Não se pretende instalar de novo.';
  CHEIO = 45; // quadro igual a imagem parada: a animação começa por ele, sem salto
type
  TAnim = record
    Pagina: TWinControl;
    X, Y, W, H, BW, BH: Integer;
    Q: array of LongWord;
  end;
var
  ModoPage: TInputOptionWizardPage;
  DesinstStr, VersaoAnt: String;
  Desinstalou: Boolean;
  // animação: o alfinete cai e espeta a foto
  Boas, Fim, Topo: TAnim;
  Quadro, Passo: Integer;
  Relogio: LongWord;

function SetTimer(hWnd, nIDEvent, uElapse, lpTimerFunc: LongWord): LongWord; external 'SetTimer@user32.dll stdcall';
function KillTimer(hWnd, uIDEvent: LongWord): BOOL; external 'KillTimer@user32.dll stdcall';
function IsWindowVisible(J: HWND): BOOL; external 'IsWindowVisible@user32.dll stdcall';
function GetDC(J: HWND): LongWord; external 'GetDC@user32.dll stdcall';
function ReleaseDC(J: HWND; DC: LongWord): Integer; external 'ReleaseDC@user32.dll stdcall';
function LoadImage(Inst: LongWord; Nome: String; Tipo: LongWord; CX, CY: Integer; Modo: LongWord): LongWord; external 'LoadImageW@user32.dll stdcall';
function CreateCompatibleDC(DC: LongWord): LongWord; external 'CreateCompatibleDC@gdi32.dll stdcall';
function DeleteDC(DC: LongWord): BOOL; external 'DeleteDC@gdi32.dll stdcall';
function SelectObject(DC, Obj: LongWord): LongWord; external 'SelectObject@gdi32.dll stdcall';
function SetStretchBltMode(DC: LongWord; Modo: Integer): Integer; external 'SetStretchBltMode@gdi32.dll stdcall';
function StretchBlt(D: LongWord; X, Y, W, H: Integer; O: LongWord; OX, OY, OW, OH: Integer; Rop: LongWord): BOOL; external 'StretchBlt@gdi32.dll stdcall';

function Dois(N: Integer): String;
begin
  Result := IntToStr(N);
  if N < 10 then Result := '0' + Result;
end;

// carrega os quadros de um tamanho; qualquer falha = sem animação (o instalador segue igual)
procedure Carregar(Pre: String; BW, BH: Integer; var A: TAnim);
var I: Integer; F: String;
begin
  try
    A.BW := BW; A.BH := BH;
    SetArrayLength(A.Q, QUADROS);
    for I := 0 to QUADROS - 1 do
    begin
      F := Pre + '-' + Dois(I) + '.bmp';
      ExtractTemporaryFile(F);
      A.Q[I] := LoadImage(0, ExpandConstant('{tmp}\') + F, 0, 0, 0, $2010);
      if A.Q[I] = 0 then RaiseException(F);
    end;
  except
    SetArrayLength(A.Q, 0);
  end;
end;

// Pinta o quadro de uma vez por cima da imagem parada. Trocar o Bitmap de um TBitmapImage apaga a area
// e mostra o que esta embaixo antes de desenhar: era isso que piscava.
procedure Pintar(var A: TAnim);
var DC, M, Velho: LongWord;
begin
  if GetArrayLength(A.Q) = 0 then Exit;
  if not IsWindowVisible(A.Pagina.Handle) then Exit;
  DC := GetDC(A.Pagina.Handle);
  if DC = 0 then Exit;
  M := CreateCompatibleDC(DC);
  Velho := SelectObject(M, A.Q[Quadro]);
  SetStretchBltMode(DC, 4);
  StretchBlt(DC, A.X, A.Y, A.W, A.H, M, 0, 0, A.BW, A.BH, $CC0020);
  SelectObject(M, Velho);
  DeleteDC(M);
  ReleaseDC(A.Pagina.Handle, DC);
end;

procedure Girar(H, Msg, Id, Tempo: LongWord);
begin
  try
    Quadro := (Quadro + Passo) mod QUADROS;
    Pintar(Boas);
    Pintar(Fim);
    if WizardForm.WizardSmallBitmapImage.Visible then Pintar(Topo);
  except
    KillTimer(0, Relogio);
    Relogio := 0;
  end;
end;

// GX, GY, GS: onde fica a cena na imagem lateral de GW x GH (release/arte.js)
procedure Lugar(var A: TAnim; B: TBitmapImage; GX, GY, GS, GW, GH: Integer);
begin
  A.Pagina := B.Parent;
  A.X := B.Left + (GX * B.Width + GW div 2) div GW;
  A.Y := B.Top + (GY * B.Height + GH div 2) div GH;
  A.W := (GS * B.Width + GW div 2) div GW;
  A.H := (GS * B.Height + GH div 2) div GH;
end;

procedure IniciarAnimacao();
var W, S, GW, GH, GX, GY, GS: Integer;
begin
  try
    W := WizardForm.WizardBitmapImage.Width;
    if W <= 170 then begin GW := 164; GH := 314; GX := 23; GY := 59; GS := 118; end
    else if W <= 250 then begin GW := 246; GH := 471; GX := 34; GY := 89; GS := 177; end
    else begin GW := 328; GH := 628; GX := 46; GY := 118; GS := 236; end;
    Carregar('w' + IntToStr(GW), GS, GS, Boas);
    Lugar(Boas, WizardForm.WizardBitmapImage, GX, GY, GS, GW, GH);
    Fim.Q := Boas.Q; Fim.BW := GS; Fim.BH := GS;
    Lugar(Fim, WizardForm.WizardBitmapImage2, GX, GY, GS, GW, GH);
    W := WizardForm.WizardSmallBitmapImage.Width;
    if W <= 60 then S := 55 else if W <= 90 then S := 82 else S := 110;
    Carregar('s' + IntToStr(S), S, S, Topo);
    Lugar(Topo, WizardForm.WizardSmallBitmapImage, 0, 0, 1, 1, 1);
    // uma volta a cada 2,4 segundos; instalando, 2 vezes mais rápido
    Passo := 1;
    Quadro := CHEIO;
    Relogio := SetTimer(0, 0, 40, CreateCallback(@Girar));
  except
    Relogio := 0;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  Quadro := CHEIO;
  if CurPageID = wpInstalling then Passo := 2 else Passo := 1;
end;

procedure DeinitializeSetup();
begin
  if Relogio <> 0 then KillTimer(0, Relogio);
  Relogio := 0;
end;

// já tem um ForeverPin? Vale também para quem instalou pelo .bat antigo (sem registro no Windows)
function JaInstalado(): Boolean;
var M: AnsiString; S: String; P: Integer;
begin
  DesinstStr := '';
  if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{91C07D85-0CB7-4C00-AC9D-52CAD74E8F5E}_is1', 'UninstallString', DesinstStr) then DesinstStr := '';
  VersaoAnt := '';
  Result := LoadStringFromFile(ExpandConstant('{userappdata}\Adobe\CEP\extensions\ForeverPin\CSXS\manifest.xml'), M);
  if not Result then Exit;
  S := String(M);
  P := Pos('ExtensionBundleVersion="', S);
  if P = 0 then Exit;
  S := Copy(S, P + 24, 20);
  VersaoAnt := Copy(S, 1, Pos('"', S) - 1);
end;

// instalado de novo: escolher entre atualizar e desinstalar
procedure InitializeWizard();
var Sub, Acao: String; A, B: Int64;
begin
  if WizardSilent() then Exit;
  IniciarAnimacao();
  if not JaInstalado() then Exit;
  Acao := 'Atualizar o ForeverPin para a versão {#AppVer}';
  if VersaoAnt <> '' then
  begin
    Sub := 'Instalado: versão ' + VersaoAnt + '   ·   Este instalador: versão {#AppVer}';
    if StrToVersion(VersaoAnt, A) and StrToVersion('{#AppVer}', B) then
    begin
      if ComparePackedVersion(A, B) = 0 then Acao := 'Reinstalar o ForeverPin {#AppVer}';
      if ComparePackedVersion(A, B) > 0 then Acao := 'Voltar para a versão {#AppVer} (a sua é mais nova)';
    end;
  end else Sub := 'Este instalador: versão {#AppVer}';
  ModoPage := CreateInputOptionPage(wpWelcome, 'O ForeverPin já está neste computador', Sub,
    'O que você quer fazer? Seu login, histórico e ajustes ficam como estão.', True, False);
  ModoPage.Add(Acao);
  if DesinstStr <> '' then ModoPage.Add('Desinstalar o ForeverPin');
  ModoPage.SelectedValueIndex := 0;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var R: Integer; Arg: String;
begin
  Result := True;
  if (ModoPage = nil) or (CurPageID <> ModoPage.ID) or (ModoPage.SelectedValueIndex <> 1) then Exit;
  Result := False;
  if MsgBox('Desinstalar o ForeverPin?' + #13#10 + #13#10 + 'As mídias que você usou, em Documentos, NÃO são tocadas.', mbConfirmation, MB_YESNO) <> IDYES then Exit;
  Arg := '/SILENT /NORESTART';
  if MsgBox(PERGUNTA, mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then Arg := Arg + ' /LIMPAR=1';
  if Exec(RemoveQuotes(DesinstStr), Arg, '', SW_SHOW, ewWaitUntilTerminated, R) then
    MsgBox('O ForeverPin foi removido.' + #13#10 + 'As mídias que você usou continuam em Documentos.', mbInformation, MB_OK)
  else
    MsgBox('Não consegui abrir o desinstalador. Use Configurações do Windows › Aplicativos › ForeverPin.', mbError, MB_OK);
  Desinstalou := True;
  WizardForm.Close;
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  if Desinstalou then Confirm := False;
end;

// login, historico e ajustes so saem se a pessoa disser que sim (o padrao e Nao)
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Limpar: Boolean;
begin
  if CurUninstallStep <> usPostUninstall then Exit;
  Limpar := ExpandConstant('{param:LIMPAR|0}') = '1';
  if not Limpar and not UninstallSilent() and DirExists(ExpandConstant('{userappdata}\ForeverPin')) then
    Limpar := MsgBox(PERGUNTA, mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
  if Limpar then DelTree(ExpandConstant('{userappdata}\ForeverPin'), True, True, True);
end;

// resumo antes de instalar
function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := 'ForeverPin {#AppVer}' + NewLine + NewLine +
    'Onde aparece no Premiere:' + NewLine + Space + 'Janela › Extensões › ForeverPin' + NewLine + NewLine +
    'Pasta do plugin:' + NewLine + Space + '%APPDATA%\Adobe\CEP\extensions\ForeverPin' + NewLine + NewLine +
    'Pode instalar com o Premiere aberto.' + NewLine + 'Seus projetos e suas mídias não são tocados.';
end;
