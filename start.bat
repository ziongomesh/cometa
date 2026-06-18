@echo off
title Telegram Store Bot
cd /d "%~dp0"
 
if not exist "node_modules" (
    echo Instalando dependencias, aguarde...
    call npm install
    if errorlevel 1 (
        echo.
        echo Falha ao instalar dependencias. Verifique se o Node.js esta instalado.
        pause
        exit /b 1
    )
)
 
if not exist ".env" (
    echo.
    echo ATENCAO: arquivo .env nao encontrado. Copie .env.example para .env e configure antes de continuar.
    pause
    exit /b 1
)
 
echo Iniciando o bot...
node src\index.js
 
echo.
echo O bot foi finalizado ou ocorreu um erro acima.
pause