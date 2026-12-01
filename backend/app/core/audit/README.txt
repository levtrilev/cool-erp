
backend/app/core/audit/
├── models.py      # Модели БД (AccessAuditLog, DataAuditLog)
├── schemas.py     # Pydantic-схемы (AuditAccessRead, AuditDataRead)
├── constants.py   # Словари перевода: PRETTY_NAMES, IGNORED_FIELDS
├── resolvers.py   # Только SQL-запросы для получения имён (get_users_string и т.д.)
├── formatters.py  # Только форматирование строк (format_tags_diff, format_permissions_diff)
├── service.py     # Точки входа: log_data_create, log_data_update, log_data_delete_snapshot
├── utils.py       # Вспомогательные функции (get_entity_name)
├── router.py      # API: список, экспорт CSV, фильтры
└── README.md      # Документация 


Покрытие сущностей (все модули)

Модуль	                Создание	Обновление	Удаление
	
Организации	            router.py	router.py	service.py
Домены	                router.py	router.py	service.py
Типы документов	        router.py	router.py	service.py
Товары	                router.py	router.py	service.py
Склады	                router.py	router.py	service.py
Роли	                router.py	router.py	service.py	
Разделы	                router.py	router.py	service.py
Типы номенклатуры	router.py	service.py      service.py
Пользователи	        service.py      service.py      service.py
Заметки	                service.py	service.py      service.py
Компании	        service.py	service.py	service.py
Регионы	                service.py	service.py	service.py	
Заказы	                service.py	service.py      service.py

