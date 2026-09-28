; Ensures a running Guild Tools instance can't lock files the installer needs to
; overwrite -- previously an officer had to manually close the app before every
; update; now the installer does it itself, both on install (fresh setup or update)
; and uninstall.
;
; APP_EXECUTABLE_FILENAME (set by electron-builder from productName) rather than a
; hard-coded "Guild Tools.exe", so the Test installer closes only "Guild Tools (Test).exe"
; and leaves a running real app alone (and vice versa).
!macro customInit
  nsExec::Exec 'taskkill /F /IM "${APP_EXECUTABLE_FILENAME}"'
!macroend

!macro customUnInstall
  nsExec::Exec 'taskkill /F /IM "${APP_EXECUTABLE_FILENAME}"'
!macroend
