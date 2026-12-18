; Deekx NSIS kancaları: kurulum / kaldırma öncesi UI + motor süreçlerini kapat.
; Tauri varsayılanı yalnızca deekx.exe bakar; deekx-engine.exe DLL kilidi bırakır.

!define DEEKX_HOOK_DIR "${__FILEDIR__}"

!macro DEEKX_CLOSE_RUNNING PREFIX
  Push $R7
  Push $R8
  Push $R9
  DetailPrint "Deekx ve motor süreçleri kapatılıyor..."
  InitPluginsDir
  File "/oname=$PLUGINSDIR\deekx-close-running.ps1" "${DEEKX_HOOK_DIR}\close-running.ps1"
  StrCpy $R8 0

  deekx_close_loop_${PREFIX}:
    IntOp $R8 $R8 + 1
    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PLUGINSDIR\deekx-close-running.ps1" -InstallDir "$INSTDIR"'
    Pop $R7
    ${If} $R7 = 0
      Goto deekx_close_ok_${PREFIX}
    ${EndIf}
    ${If} $R8 < 3
      Sleep 600
      Goto deekx_close_loop_${PREFIX}
    ${EndIf}

    IfSilent deekx_close_silent_${PREFIX} 0
    ${If} $PassiveMode = 1
      Goto deekx_close_silent_${PREFIX}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Deekx dosyaları kilitli; kurulum yazamıyor.$\r$\n$\r$\nEski kurulum veya çalışan motor (deekx.exe / deekx-engine.exe) dosyaları açık tutuyor.$\r$\n$\r$\nLütfen:$\r$\n1) Deekx penceresini kapatın$\r$\n2) Görev Yöneticisi'nde deekx ve deekx-engine süreçlerini sonlandırın$\r$\n3) Yeniden Dene'ye basın$\r$\n$\r$\nYoksay'a basmayın — motor eksik kalır ve uzak bağlantı çalışmaz." IDRETRY deekx_close_retry_${PREFIX}
    Abort "Deekx kapatılmadan kurulum tamamlanamaz. Görev Yöneticisi'nde deekx ve deekx-engine süreçlerini sonlandırıp kurulumu yeniden başlatın."

  deekx_close_retry_${PREFIX}:
    StrCpy $R8 0
    Goto deekx_close_loop_${PREFIX}

  deekx_close_silent_${PREFIX}:
    Abort "Deekx dosyaları kilitli. deekx.exe ve deekx-engine.exe süreçlerini kapatıp kurulumu yeniden deneyin."

  deekx_close_ok_${PREFIX}:
    Sleep 300
    Pop $R9
    Pop $R8
    Pop $R7
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro DEEKX_CLOSE_RUNNING "preinst"
!macroend

!macro NSIS_HOOK_POSTINSTALL
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro DEEKX_CLOSE_RUNNING "preun"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
!macroend
