@echo off
cd /d "%~dp0"
python -m pip install -r requirements.txt || goto :fail
python -m PyInstaller --noconfirm --clean --onefile --noconsole --name Aiko --add-data "static;static" --collect-all google.genai --collect-all PIL --collect-all webview --collect-all clr_loader --hidden-import pystray._win32 --hidden-import clr app.py || goto :fail
echo Done: dist\Aiko.exe
pause
exit /b 0
:fail
echo Build failed. See the error above.
pause
