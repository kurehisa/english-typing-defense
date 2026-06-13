@echo off
echo ゲームサーバーを起動しています...
echo ブラウザで http://localhost:8080 を開いてください
echo 終了するには Ctrl+C を押してください
cd /d "%~dp0"
python -m http.server 8080
pause
