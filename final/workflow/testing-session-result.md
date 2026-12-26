# Независимая тестовая сессия

Новая сессия acceptance_tests, fork_turns=none, без истории автора.
Получила testing-session-prompt.md и requirements.json; разрешены только
публичные docs/api.md/design.md, инфраструктура и новые тестовые файлы.
Сессия сообщила, что исходники, старые тесты и diff не читала.
Общая FS технически доступна: независимость ожиданий обеспечена отдельным
контекстом/инструкцией, техническая изоляция доступа **не доказана**.

Шесть E2E: organizer/participant all→own→all (F1–3); no-own/empty (F4);
UI add/edit/delete + leave/reset (F5–6); foreign/outsider denial (F6);
keyboard/focus/target44px/viewport360. Реальные API/БД, без API mocks.
Подготовка prettier/snapshot/cmp exit0; запуск тестов передан основному
агенту через execute-only runner. Подготовка кода не выполнялась.

Ограничения: localhost:8000, article/heading — публичный UI-контракт промпта;
фокус проверяется outline/box-shadow, это не визуальный замер контраста;
отсутствие запросов проверяется в ограниченном окне; синтетические записи
остаются в отдельной тестовой БД. Браузерные контексты закрываются.
