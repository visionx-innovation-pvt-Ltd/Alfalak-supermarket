@echo off
ECHO ========================================
ECHO Alfalak Esy Buy - Server Startup
ECHO ========================================
ECHO.

REM Check if Node.js is installed
node --version >nul 2>&1
if errorlevel 1 (
    ECHO ERROR: Node.js is not installed!
    ECHO Please install Node.js from https://nodejs.org/
    ECHO.
    PAUSE
    EXIT /B 1
)

REM Check if npm is installed
npm --version >nul 2>&1
if errorlevel 1 (
    ECHO ERROR: npm is not installed!
    ECHO Please install Node.js which includes npm.
    ECHO.
    PAUSE
    EXIT /B 1
)

ECHO Node.js and npm are installed. Proceeding...
ECHO.

REM Install dependencies if node_modules doesn't exist
IF NOT EXIST "node_modules" (
    ECHO Installing dependencies...
    call npm install
    if errorlevel 1 (
        ECHO Failed to install dependencies!
        PAUSE
        EXIT /B 1
    )
    ECHO Dependencies installed successfully!
    ECHO.
)

REM Start the server
ECHO Starting Alfalak Esy Buy server...
ECHO.
ECHO The server will start on http://localhost:3000
ECHO.
ECHO Press Ctrl+C to stop the server.
ECHO.

call npm start

PAUSE
