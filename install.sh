#!/usr/bin/env bash
set -euo pipefail
SOURCE_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

if [[ ${EUID} -ne 0 ]]; then
  echo 'Запустите скрипт через sudo: sudo bash install.sh' >&2
  exit 1
fi

# 1. Создаем пользователя filelab
if ! id filelab >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/filelab --shell /usr/sbin/nologin filelab
fi

# 2. Создаем каталоги
install -d -m 755 -o root -g root /opt/filelab
install -d -m 755 -o root -g root /var/www/filelab
install -d -m 750 -o filelab -g filelab /var/lib/filelab
install -d -m 750 -o filelab -g filelab /var/lib/filelab/db


# 3. Копируем код
cp -r "$SOURCE_DIR/server.mjs" "$SOURCE_DIR/worker.mjs" "$SOURCE_DIR/package.json" "$SOURCE_DIR/package-lock.json" /opt/filelab/
cp -r "$SOURCE_DIR/lib" /opt/filelab/
cp -r "$SOURCE_DIR/public"/* /var/www/filelab/
# 4. Устанавливаем зависимости на чистой машине
cd /opt/filelab
npm ci --omit=dev

# 5. Права (владелец root)
chown -R root:root /opt/filelab /var/www/filelab
chmod -R u+rwX,go+rX,go-w /opt/filelab /var/www/filelab
chown -R filelab:filelab /var/lib/filelab


# 6. Файл с настройками
cat > /etc/filelab.env << 'EOF'
PORT=3000
DATA_DIR=/var/lib/filelab
DB_PATH=/var/lib/filelab/db/filelab.sqlite
EOF

# 7. Версия
echo "1.0.0" > /opt/filelab/VERSION

# 8. Настройка служб и Nginx
cp "$SOURCE_DIR/deploy/filelab-api.service" /etc/systemd/system/filelab-api.service
cp "$SOURCE_DIR/deploy/filelab-worker.service" /etc/systemd/system/filelab-worker.service
cp "$SOURCE_DIR/deploy/filelab" /etc/nginx/sites-available/filelab
ln -sfn /etc/nginx/sites-available/filelab /etc/nginx/sites-enabled/filelab
rm -f /etc/nginx/sites-enabled/default

# 9. Запуск служб
systemctl daemon-reload
systemctl enable --now filelab-api filelab-worker nginx
systemctl reload nginx

echo "Файлы установлены."
