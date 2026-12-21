# Mirokogram

Mirokogram — неофициальный веб-клиент Telegram с плагинами. Работает в браузере и на iPhone как приложение с экрана «Домой».

- **Плагины на JavaScript:** команды через точку, изменение исходящих, реакция на входящие.
- **Плагины в формате exteraGram (`.plugin`):** запускаются в Python прямо в браузере через переходник, который повторяет SDK exteraGram.
- **Изоляция:** плагины работают в песочнице и не видят сессию и ключи аккаунта.

Как писать плагины: [public/plugins/README.md](public/plugins/README.md).

## Как развернуть свою копию

1. Сделайте форк этого репозитория.
2. Получите `api_id` и `api_hash` на [my.telegram.org](https://my.telegram.org) → API development tools.
3. В форке откройте **Settings → Secrets and variables → Actions** и добавьте секреты `TELEGRAM_API_ID` и `TELEGRAM_API_HASH`.
4. В **Settings → Pages** выберите источник **GitHub Actions**.
5. Во вкладке **Actions** включите workflows и запустите **Deploy to GitHub Pages**.

Сайт появится по адресу `https://<ваш-ник>.github.io/<имя-репозитория>/`. Название приложения можно поменять переменной `APP_TITLE` в **Settings → Secrets and variables → Actions → Variables**.

## Основа и лицензии

- Клиент основан на [Telegram Web A](https://github.com/Ajaxy/telegram-tt) (GPL-3.0). Исходное описание проекта лежит в [README.telegram-web-a.md](README.telegram-web-a.md).
- Поддержка плагинов в формате exteraGram основана на SDK [exteraGram](https://github.com/exteraSquad/exteraGram) (GPL-3.0 с дополнительными условиями).
- Mirokogram не связан с Telegram и exteraGram и не является их официальным продуктом.

Код распространяется под лицензией GPL-3.0-or-later, см. [LICENSE](LICENSE).
