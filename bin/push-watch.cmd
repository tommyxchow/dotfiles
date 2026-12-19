@echo off
rem push-watch for PowerShell and cmd, which can't run a script with no extension.
rem Uses the bash beside git, since a bare `bash` on Windows can be WSL's.
setlocal
for %%G in (git.exe) do set "gitdir=%%~dp$PATH:G"
if not defined gitdir echo push-watch: git not found 1>&2 & exit /b 69
for %%B in ("%gitdir%..\bin\bash.exe" "%gitdir%..\..\bin\bash.exe") do if exist %%B set "bash=%%~fB"
if not defined bash echo push-watch: Git Bash not found beside %gitdir%git.exe 1>&2 & exit /b 69
"%bash%" "%~dp0push-watch" %*
