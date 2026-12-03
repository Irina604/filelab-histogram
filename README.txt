КУРСОВАЯ РАБОТА: ПОИСК ПОХОЖИХ ИЗОБРАЖЕНИЙ ПО ЦВЕТОВОЙ ГИСТОГРАММЕ

Тема: 08
Студент: [Ваши ФИО и группа]
Версия: 1.0.0
Дата: 2026-12-03

================================================================================

УСТРОЙСТВО СИСТЕМЫ

1.1. Архитектура
Система состоит из трёх уровней:

Веб-клиент (HTML/JS) — страница, которую видит пользователь в браузере. Она отправляет файлы и отображает результаты.

Сервер API (Node.js + Express) — служба filelab-api, принимает файлы, сохраняет их на диск и ставит задание в очередь (база данных SQLite).

Обработчик (Worker) — служба filelab-worker, забирает задания из очереди и запускает дочерний процесс runner.mjs для выполнения алгоритма.

Поток данных:
Браузер -> Nginx (порт 80) -> Node.js API (порт 3000) -> SQLite (очередь) -> Worker -> Runner -> файл ranking.json

1.2. Каталоги и владельцы

/opt/filelab/ — Код программы (server.mjs, worker.mjs, lib/). Владелец: root.

/var/www/filelab/ — HTML-страница (index.html). Владелец: root.

/var/lib/filelab/ — База данных и загруженные файлы. Владелец: filelab.

/etc/filelab.env — Переменные окружения. Владелец: root.

/etc/systemd/system/filelab-api.service — Служба API. Владелец: root.

/etc/systemd/system/filelab-worker.service — Служба Worker. Владелец: root.

/etc/nginx/sites-available/filelab — Конфигурация Nginx. Владелец: root.

1.3. Службы

filelab-api — сервер API (порт 3000).

filelab-worker — обработчик очереди (читает БД, запускает runner.mjs).

nginx — раздает статический файл index.html и перенаправляет /api/ на порт 3000.

1.4. Ограничения метода
Метод сравнивает только распределение цветов, но не их пространственное расположение. Поэтому два разных изображения с одинаковой гистограммой (например, «красный слева, синий справа» и «синий слева, красный справа») дают расстояние 0. Это ограничение цветовой гистограммы.

================================================================================

РАЗВЁРТЫВАНИЕ С ЧИСТОЙ ОС

2.1. Подготовка Linux (внутри виртуальной машины)
Установлена Ubuntu Server 24.04 LTS.
Создан пользователь irina.
Настроены проброс портов в VirtualBox: SSH (2222->22), WEB (8080->80).

2.2. Установка зависимостей (Внутри Linux, SSH)
sudo apt update
sudo apt install -y openssh-server nginx curl ca-certificates git xz-utils sqlite3 python3 jq

2.3. Установка Node.js 24 LTS
Node.js версии v24.22.3 был скачан с официального сайта (nodejs.org/dist), проверен по контрольной сумме SHA256 и распакован в каталог /opt/node24. Созданы символические ссылки в /usr/local/bin/node и /usr/local/bin/npm. Проверка версии: node --version выдает v24.22.3.

2.4. Копирование исходников (На компьютере, Windows PowerShell)
scp -P 2222 -r "C:\путь\к\demo" irina@127.0.0.1:~/
scp -P 2222 -r "C:\путь\к\fixtures" irina@127.0.0.1:~/
scp -P 2222 -r "C:\путь\к\cases" irina@127.0.0.1:~/

2.5. Установка программы и настройка служб (Внутри Linux, SSH)
cd ~/demo
sudo bash install.sh
sudo systemctl daemon-reload
sudo systemctl enable --now filelab-api filelab-worker nginx

2.6. Настройка Nginx (Внутри Linux, SSH)
Файл /etc/nginx/sites-available/filelab содержит конфигурацию, которая перенаправляет запросы /api/ на порт 3000. Применение:
sudo nginx -t
sudo systemctl reload nginx

2.7. Доступ для проверки
Веб-адрес: http://100.127.174.47 (через Tailscale).
SSH: root@100.127.174.47 (порт 22, пароль).
Пароль передан преподавателю лично.

================================================================================

ЭКСПЛУАТАЦИЯ И ДИАГНОСТИКА

3.1. Запуск и остановка служб (Внутри Linux, SSH)
sudo systemctl start filelab-api filelab-worker nginx
sudo systemctl stop filelab-api filelab-worker nginx
sudo systemctl restart filelab-api filelab-worker

3.2. Проверка статуса
sudo systemctl status filelab-api filelab-worker nginx --no-pager
Ожидается active (running) у всех трёх служб.

3.3. Просмотр журналов
sudo journalctl -u filelab-api -n 30 --no-pager
sudo journalctl -u filelab-worker -n 30 --no-pager
sudo journalctl -u filelab-worker -f (в реальном времени)

3.4. Проверка API (Внутри Linux, SSH)
curl http://127.0.0.1/api/health
Ожидается: {"status":"ok","version":"1.0.0","topic":"08"}.

3.5. Проверка базы данных
sudo -u filelab sqlite3 /var/lib/filelab/db/filelab.sqlite
Внутри: .tables
SELECT id, state, created_at FROM jobs ORDER BY created_at DESC LIMIT 5;
.exit

3.6. Типичные ошибки и их решение

Симптом 502 Bad Gateway: Проверить, работает ли filelab-api (systemctl status).

Задание висит в queued: Проверить, работает ли filelab-worker.

Cannot find module: Проверить пути в файлах /opt/filelab/*.mjs.

После перезагрузки ничего не работает: Проверить systemctl is-enabled filelab-api filelab-worker nginx.

3.7. Ограничения реализации

Метод не различает пространственное расположение цветов.

Альфа-канал PNG отбрасывается.

Максимальный размер файла — 10 МБ, суммарно — 50 МБ.

Тайм-аут обработки — 120 секунд.

Одновременно выполняется 1 задание (настраивается через WORKER_CONCURRENCY).

================================================================================

ВЫПОЛНЕННЫЕ ИСПЫТАНИЯ

4.1. Контрольные данные (Тема 08)

Основной случай: отправлены query.png (запрос), red.png, blue.png. Результат: red.png -> distance 0, blue.png -> distance 4 (совпадает с cases/08/expected.json).

Изменённый допустимый вход: два изображения с одинаковой гистограммой (разное пространственное расположение). Результат: distance 0 (подтверждает ограничение метода).

Ошибочный случай: отправлен текстовый файл вместо PNG. Результат: 400 Bad Request с сообщением «Файл не является PNG».

4.2. Испытания по методичке (раздел 12.1)

Обычное задание: Выполнено, результат совпадает с эталоном.

Неправильный параметр (invalid_json): 400 Bad Request, задание не создано.

Неправильный файл (не PNG): 400 Bad Request, API не упал.

Закрытие страницы: Задание выполнено, результат доступен по ID.

Три задания при лимите 1: Выполняются строго последовательно.

Те же задания при лимите 2: Два задания стартуют одновременно, третье ждет.

Остановка обработчика: Задание в статусе queued, после запуска — succeeded.

Аварийное завершение: Задание получает failed/interrupted.

Перезапуск API: Задание не прерывается, результат сохраняется.

Перезагрузка Linux: Службы запускаются автоматически, результаты сохранены.

4.3. Связь с expected.json
Файл cases/08/expected.json содержит массив ranking с полями name и distance. Мой результат сохраняется в ranking.json в том же формате. Совпадение значений подтверждено: red.png -> 0, blue.png -> 4.

================================================================================

ПРИЛОЖЕНИЕ: СТРУКТУРА ИСХОДНИКОВ

filelab-hist/
server.mjs — Сервер API
worker.mjs — Обработчик очереди
lib/
db.mjs — База данных SQLite
histogram.mjs — Алгоритм гистограммы
runner.mjs — Дочерний процесс
public/index.html — Веб-клиент
install.sh — Скрипт установки
package.json
package-lock.json

================================================================================