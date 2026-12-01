@echo off
chcp 866 >nul
cd /d "%~dp0"

REM Проверяем, существует ли основной скрипт для работы (например, 02_up.bat)
if not exist "02_up.bat" (
    echo ==========================================
    echo  ОБНАРУЖЕНО ОТСУТСТВИЕ СКРИПТОВ.
    echo  Запуск генератора create_bats.py...
    echo ==========================================
    echo.
    if exist "create_bats.py" (
        python create_bats.py
        if errorlevel 1 (
            echo.
            echo [FAIL] Ошибка при запуске Python. Проверьте, установлен ли Python и добавлен ли он в PATH.
            pause
            exit /b 1
        )
    ) else (
        echo [FAIL] Файл create_bats.py не найден в папке docker!
        pause
        exit /b 1
    )
    echo.
    echo [OK] Скрипты сгенерированы!
    echo.
)

echo ==========================================
echo  COOL-ERP: СПРАВКА ПО СКРИПТАМ
echo ==========================================
echo.
echo  01_check.bat          - Проверка всех сервисов
echo  02_up.bat             - Запуск и пересборка
echo  02_up_fast.bat        - Быстрый запуск (без пересборки)
echo  03_logs.bat           - Просмотр логов (реальное время)
echo  04_restart.bat        - Быстрый перезапуск
echo  05a_build_backend.bat - Пересобрать только бэкенд
echo  05_build_frontend.bat - Пересобрать только фронтенд
echo  06_logs_errors.bat    - Поиск ошибок в логах
echo  07_backup_docker.bat  - Бэкап БД из Docker
echo  08_backup_local.bat   - Бэкап локальной БД
echo  09_restore.bat        - Восстановление из бэкапа
echo  10_psql.bat           - Войти в PostgreSQL
echo  11_backend_shell.bat  - Войти в контейнер backend
echo  99_clean.bat          - Полная очистка (удаляет БД!)
echo.
pause
