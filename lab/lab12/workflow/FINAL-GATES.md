# Канонический финальный протокол

После согласия пользователя «давай так» результаты финального прогона
хранятся отдельно от проверяемого коммита lab12:

- [Итог, точный source_sha, команды/exit, PASS и SKIP](https://github.com/irit-urfu/aidev-batonovvva/blob/codex/lab12-gate-evidence/final/summary.json)
- [Полное дерево протокола](https://github.com/irit-urfu/aidev-batonovvva/tree/codex/lab12-gate-evidence/final)

Сначала в lab12 коммитятся это решение и ссылка. Затем внешний worktree
ветки codex/lab12-gate-evidence получает копию workflow. Официальный
checks/run.py из неизменного method@b1e8e85 регистрирует недостающие SHA
через next after-a на неизменяемых копиях соответствующих коммитов.
Регистрация поздняя: не выдаётся за исходный переход до реализации.
Next after-e регистрирует замороженный окончательный source_sha, после него
next package и merge-gate проверяют тот же чистый source worktree.

У всех трёх ворот: --skip-check invisible --approved-by «пользователь проекта»
--approved-at 2026-12-26 --skip-reason из exceptions-approval.json. Результат
засчитывается только при exit0 и passed=true; invisible отдельно SKIP.
Все остальные проверки должны быть PASS, в том числе sensitive/Gitleaks и
worktree. Инструкции/команды и результаты содержатся в final/commands и
final/stages; исходный SHA и хеши проверяются в final/summary.json.

Результаты checks.json/runs внутри этой ветки lab12 — исторические снимки
до исключения. Они не удаляются и не переименовываются в успешные.
Каноническая финальная версия реестра — final/workflow/orchestration.json
в ветке доказательств. Исторический недостаток изоляции принят человеком,
не объявлен устранённым. Ни один шаг не выполняет merge или deploy.
