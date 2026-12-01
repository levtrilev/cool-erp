import os

# Папка, где лежит скрипт
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
# Создаем батники в той же папке, где лежит скрипт
BAT_DIR = SCRIPT_DIR
os.makedirs(BAT_DIR, exist_ok=True)

files = {
    "00_help.bat": """@echo off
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
""",
    "01_check.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ПРОВЕРКА СЕРВИСОВ COOL-ERP
echo  (когда использовать: после запуска, чтобы
echo   убедиться, что всё работает)
echo ==========================================
echo.
echo [1/4] Статус контейнеров:
docker compose ps
echo.
echo [2/4] Проверка фронтенда (http://localhost):
curl -s -o nul -w "HTTP %%{http_code}\\n" http://localhost
if %errorlevel% neq 0 echo [FAIL] Фронтенд не отвечает!
echo.
echo [3/4] Проверка бэкенда (через Nginx):
curl -s -o nul -w "HTTP %%{http_code}\\n" http://localhost/api/v1/auth/user
if %errorlevel% neq 0 echo [FAIL] Бэкенд не отвечает!
echo.
echo [4/4] Проверка БД (количество таблиц и пользователей):
docker compose exec -T db psql -U postgres -d next_erp -c "SELECT count(*) AS tables FROM information_schema.tables WHERE table_schema='public';"
docker compose exec -T db psql -U postgres -d next_erp -c "SELECT count(*) AS users FROM users;"
echo.
echo ==========================================
echo  ПРОВЕРКА ЗАВЕРШЕНА
echo ==========================================
pause
""",
    "02_up.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ЗАПУСК И ПЕРЕСБОРКА
echo  (когда использовать: после изменения кода,
echo   Dockerfile или docker-compose.yaml)
echo ==========================================
docker compose down
docker compose up -d --build
docker compose ps
pause
""",
    "02_up_fast.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  БЫСТРЫЙ ЗАПУСК (без пересборки)
echo  (когда использовать: код не менялся,
echo   просто нужно поднять контейнеры)
echo ==========================================
docker compose up -d
docker compose ps
pause
""",
    "03_logs.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ПРОСМОТР ЛОГОВ (реальное время)
echo  (когда использовать: при отладке, чтобы
echo   видеть, что происходит внутри контейнеров)
echo  Выход: Ctrl+C
echo ==========================================
docker compose logs -f
pause
""",
    "04_restart.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  БЫСТРЫЙ ПЕРЕЗАПУСК (без пересборки)
echo  (когда использовать: изменил .env или
echo   конфиг, но код не трогал)
echo ==========================================
docker compose restart
docker compose ps
pause
""",
    "05a_build_backend.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ПЕРЕСБОРКА ТОЛЬКО БЭКЕНДА
echo  (когда использовать: изменил Python-код,
echo   но фронтенд не трогал - экономит время)
echo ==========================================
docker compose build backend
docker compose up -d backend
docker compose ps
pause
""",
    "05_build_frontend.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ПЕРЕСБОРКА ТОЛЬКО ФРОНТЕНДА
echo  (когда использовать: изменил код на React,
echo   но бэкенд не трогал - экономит время)
echo ==========================================
docker compose build frontend
docker compose up -d frontend
pause
""",
    "06_logs_errors.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ПОИСК ОШИБОК В ЛОГАХ БЭКЕНДА
echo  (когда использовать: что-то упало, ищем
echo   ERROR / Traceback / 500 за последние 100 строк)
echo ==========================================
docker compose logs backend --tail 100 | findstr /I "error traceback 500"
if %errorlevel% equ 1 (
    echo [OK] Ошибок не найдено
) else if %errorlevel% neq 0 (
    echo [WARN] Ошибка выполнения findstr
)
pause
""",
    "07_backup_docker.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  БЭКАП БД ИЗ DOCKER
echo  (когда использовать: перед опасными
echo   изменениями, чтобы можно было откатиться)
echo  Результат: docker\\backups\\next_erp_<дата>.sql
echo ==========================================
set BACKUP_DIR=docker\\backups
if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"
for /f "tokens=2 delims==" %%I in ('wmic os get localdatetime /value') do set datetime=%%I
set TIMESTAMP=%datetime:~0,4%-%datetime:~4,2%-%datetime:~6,2%_%datetime:~8,2%-%datetime:~10,2%-%datetime:~12,2%
set FILENAME=%BACKUP_DIR%\\next_erp_%TIMESTAMP%.sql
echo Создание бэкапа: %FILENAME%
docker compose exec -T db pg_dump -U postgres -d next_erp --no-owner --no-acl -f /tmp/backup.sql
docker compose cp db:/tmp/backup.sql "%FILENAME%"
docker compose exec db rm /tmp/backup.sql
echo [OK] Бэкап сохранён: %FILENAME%
pause
""",
    "08_backup_local.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  БЭКАП ЛОКАЛЬНОЙ БД (из localhost:5432)
echo  (когда использовать: хочешь обновить
echo   базовый слепок init.sql из локальной базы)
echo  Результат: docker\\backups\\init.sql
echo ==========================================
set PG_BIN="C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe"
set BACKUP_FILE=docker\\backups\\init.sql
if not exist "docker\\backups" mkdir "docker\\backups"

if exist "%BACKUP_FILE%" (
    choice /C YN /M "Файл %BACKUP_FILE% существует. Перезаписать"
    if errorlevel 2 (
        echo Отменено.
        pause
        exit /b 0
    )
)

echo === Дамп локальной БД ===
%PG_BIN% -U postgres -h localhost -d next_erp --no-owner --no-acl -f "%BACKUP_FILE%"

if %errorlevel% neq 0 (
    echo [FAIL] Ошибка дампа. Проверьте пароль и localhost:5432
) else (
    echo [OK] Готово: %BACKUP_FILE%
)
pause
""",
    "09_restore.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ВОССТАНОВЛЕНИЕ БД ИЗ БЭКАПА
echo  (когда использовать: нужно откатиться
echo   к сохранённому состоянию)
echo  ВНИМАНИЕ: текущие данные будут перезаписаны!
echo ==========================================
set BACKUP_DIR=docker\\backups
if not exist "%BACKUP_DIR%" (
    echo [FAIL] Папка %BACKUP_DIR% не найдена.
    pause
    exit /b 1
)

echo Доступные бэкапы:
echo.
set count=0
for %%f in ("%BACKUP_DIR%\\*.sql") do (
    set /a count+=1
    call set "file_%%count%%=%%f"
    call echo %%count%%. %%~nxf
)

if %count%==0 (
    echo [FAIL] В папке нет .sql файлов.
    pause
    exit /b 1
)

set /p choice="Введите номер файла (1-%count%): "
call set "BACKUP_FILE=%%file_%choice%%%"

if "%BACKUP_FILE%"=="" (
    echo [FAIL] Неверный номер.
    pause
    exit /b 1
)

echo.
echo ВНИМАНИЕ: Восстановление из %BACKUP_FILE%
echo Все текущие данные будут перезаписаны!
echo.
set /p mode="Восстановить на ЧИСТУЮ БД (удалит текущие данные)? (y/n): "
if /i "%mode%"=="y" (
    echo Очистка БД...
    docker compose exec -T db psql -U postgres -d next_erp -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
)
pause

echo [1/3] Копирование файла в контейнер...
docker compose cp "%BACKUP_FILE%" db:/tmp/restore.sql
if %errorlevel% neq 0 (
    echo [FAIL] Ошибка копирования
    pause
    exit /b 1
)

echo [2/3] Применение SQL...
docker compose exec -T db psql -U postgres -d next_erp -f /tmp/restore.sql

echo [3/3] Очистка...
docker compose exec db rm -f /tmp/restore.sql

echo.
echo [OK] Восстановление завершено
pause
""",
    "10_psql.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ВХОД В POSTGRESQL (интерактивный psql)
echo  (когда использовать: нужно посмотреть
echo   таблицы, выполнить SQL-запрос)
echo  Выход: \\q
echo ==========================================
docker compose exec db psql -U postgres -d next_erp
pause
""",
    "11_backend_shell.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ВХОД В КОНТЕЙНЕР BACKEND (bash)
echo  (когда использовать: нужно проверить файлы,
echo   запустить миграции, посмотреть окружение)
echo  Выход: exit
echo ==========================================
docker compose exec backend bash
pause
""",
    "99_clean.bat": """@echo off
cd /d "%~dp0.."
echo ==========================================
echo  ПОЛНАЯ ОЧИСТКА
echo  ВНИМАНИЕ: удаляет контейнеры И ТОМА,
echo  включая БАЗУ ДАННЫХ. Все данные пропадут!
echo  (когда использовать: нужно начать с нуля,
echo   например, после изменения init.sql)
echo ==========================================
choice /C YN /M "Вы уверены? Все данные БД будут удалены"
if errorlevel 2 (
    echo Отменено.
    pause
    exit /b 0
)
docker compose down -v
echo [OK] Очистка завершена
pause
""",
}

# Заменяем символы, которых нет в cp866
sanitize_map = {
    "\u2014": "-",   # длинное тире
    "\u2013": "-",   # среднее тире
    "\u00ab": '"',   # «
    "\u00bb": '"',   # »
    "\u2026": "...", # …
    "\u2705": "[OK]",
    "\u274c": "[FAIL]",
    "\u26a0": "[WARN]",
    "\u00a0": " ",   # неразрывный пробел
}

for name, content in files.items():
    for bad, good in sanitize_map.items():
        content = content.replace(bad, good)
    path = os.path.join(BAT_DIR, name)
    with open(path, "w", encoding="cp866", newline="\r\n") as f:
        f.write(content)
    print(f"[OK] {name}")

print("\nГотово! Все файлы сохранены в OEM (866).")