@ECHO OFF
@REM GradeWise Maven Wrapper for Windows (no pre-installed Maven required)
SETLOCAL ENABLEDELAYEDEXPANSION

WHERE mvn >nul 2>nul
IF %ERRORLEVEL% EQU 0 (
  mvn %*
  EXIT /B %ERRORLEVEL%
)

SET "MVN_HOME=%USERPROFILE%\.m2\wrapper\dists\apache-maven-3.9.9"
SET "MVN_ZIP=%USERPROFILE%\.m2\wrapper\dists\apache-maven-3.9.9-bin.zip"

IF NOT EXIST "%MVN_HOME%\bin\mvn.cmd" (
  ECHO Downloading Apache Maven 3.9.9 for Windows...
  IF NOT EXIST "%USERPROFILE%\.m2\wrapper\dists" MKDIR "%USERPROFILE%\.m2\wrapper\dists"
  powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.9/apache-maven-3.9.9-bin.zip' -OutFile '%MVN_ZIP%'"
  IF ERRORLEVEL 1 (
    ECHO Failed to download Maven. Check your internet connection.
    EXIT /B 1
  )
  powershell -NoProfile -Command "Expand-Archive -Path '%MVN_ZIP%' -DestinationPath '%USERPROFILE%\.m2\wrapper\dists' -Force"
)

CALL "%MVN_HOME%\bin\mvn.cmd" %*
EXIT /B %ERRORLEVEL%
