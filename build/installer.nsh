; Calmic: install the "Calmic Microphone" driver together with the app.
; Included by electron-builder (nsis.include). The installer runs elevated (perMachine).
;
; The installer is a 32-bit process; "sysnative" reaches the 64-bit PowerShell, which the
; driver setup needs.

!define CALMIC_PS '"$WINDIR\sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File'
!define CALMIC_DRIVER_SCRIPT "$INSTDIR\resources\driver\install-driver.ps1"

!macro customInstall
  ${If} ${FileExists} "$INSTDIR\resources\driver\package\CalmicAudio.inf"
    DetailPrint "Installing Calmic Microphone..."
    nsExec::ExecToLog '${CALMIC_PS} "${CALMIC_DRIVER_SCRIPT}" -Action install'
    Pop $0
    ${If} $0 == "5"
      SetRebootFlag true
    ${ElseIf} $0 == "6"
      ; Windows won't accept the driver until Microsoft signs it. Nothing was changed; the app
      ; shows the VB-Cable steps instead.
      DetailPrint "Calmic Microphone is not available on this PC yet. Calmic will use VB-Cable."
    ${ElseIf} $0 != "0"
      MessageBox MB_ICONEXCLAMATION|MB_OK "Calmic is installed, but Calmic Microphone could not be set up (code $0).$\r$\n$\r$\nOpen Calmic, go to Settings and choose Install Calmic Microphone to try again." /SD IDOK
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ; Updates run the old uninstaller first: keep the microphone in place then.
  ${IfNot} ${isUpdated}
    ${If} ${FileExists} "${CALMIC_DRIVER_SCRIPT}"
      DetailPrint "Removing Calmic Microphone..."
      nsExec::ExecToLog '${CALMIC_PS} "${CALMIC_DRIVER_SCRIPT}" -Action uninstall'
      Pop $0
    ${EndIf}
  ${EndIf}
!macroend
