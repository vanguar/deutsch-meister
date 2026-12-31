# Deutsch Meister — команды деплоя (см. ДЕПЛОЙ-инструкция.md)
# Windows: запускать из Git Bash. Без make — прямые команды указаны в целях.

.PHONY: vocab words grammar kino bump validate check-tips check-audio check-audience deploy-web deploy-api check-api i18n-check i18n-build test-i18n news dialogs test-dialogs fahrschule fahrschule-signs test-fahrschule laender

# Поднять ?v=N во всех HTML + CACHE в service-worker.js (обязательно перед
# пушем любых правок JS/CSS)
bump:
	python bump_version.py

# Словарь курса (вкладка «Словарь»): data/vocab + i18n/uk|ar/vocab из
# слов уроков и выбранных лемм из новостей. После правки — make vocab.
vocab:
	node tools/vocab/build.js

# Слово дня (tools/compounds/words.txt) и идиомы (tools/idioms: тексты и
# рисунки): data/ и i18n/uk|ar. Новый текст озвучивает tools/audio/make.js 5
words:
	node tools/compounds/build.js
	node tools/idioms/build.js

# Грамматика (tools/grammar/topics, план и формат — tools/grammar/PLAN.md).
# Новые фразы озвучивает tools/audio/make.js 5
grammar:
	node tools/grammar/build.js
	node tools/test_grammar.js

# Кино (tools/kino/scenes.txt). Ролики: python tools/kino/media.py
kino:
	node tools/kino/build.js

# Проверить целостность уроков (данные <-> оболочки, версии, подсказки)
validate:
	python scripts/validate_lessons.py
	python scripts/validate_dialogs.py
	python scripts/validate_fahrschule.py
	python scripts/validate_laender.py
	python scripts/validate_books.py --laender
	node tools/vocab/build.js --check

# Регресс подсказок: у каждого слова фраз всех уроков подсказка обязана
# содержать русский перевод (кириллицу). Падает, если нет.
check-tips:
	node tools/check_tips.js

# Озвучка должна содержать всю фразу карточки; числа и даты читаются словами.
check-audio:
	node tools/test_phrase_audio.js
	node tools/check_phrase_audio.js

# Регресс аудитории: русский интерфейс ≠ Россия. Падает на «РФ», «у нас в
# России», рублях, флаге 🇷🇺 и т.п. в пользовательском контенте.
check-audience:
	python scripts/test_audience_wording.py

# Новости: собрать data/news из tools/news/*.py и проверить (покрытие словаря,
# фото, даты). Потом — i18n-check / i18n-build и bump.
news:
	python tools/news/build.py
	python scripts/validate_books.py --news

# Диалоги: собрать data/dialogs и память переводов из tools/dialogs/src/*.json,
# затем рантайм-копии i18n/uk|ar/dialogs и проверка. Потом — bump.
dialogs:
	python tools/dialogs/build.py
	node tools/i18n.js build
	node tools/i18n.js build ar
	python scripts/validate_dialogs.py

# Юнит-тесты озвучки диалогов (TTS + ReaderSpeak, vm с моками)
test-dialogs:
	node tools/test_dialogs_tts.js

# Автошкола: собрать data/fahrschule и готовые копии i18n/uk|ar/fahrschule
# из tools/fahrschule/src/*.json (переводы — прямо в исходнике), проверить.
# Потом — bump. Новые строки интерфейса — i18n-check / todo ui / merge.
fahrschule:
	python tools/fahrschule/build.py
	python scripts/validate_fahrschule.py

# Докачать дорожные знаки StVO с Wikimedia Commons (новый знак — в SIGNS)
fahrschule-signs:
	python tools/fahrschule/fetch_signs.py

# Тесты сборщика: решатель перекрёстка и проверки исходника
test-fahrschule:
	python tools/fahrschule/test_build.py

# Фронтенд: GitHub Pages деплоит сам при пуше в main
deploy-web:
	git push origin main

# Бэкенд (api/): Vercel НЕ подключён к Git — деплой только этой командой
deploy-api:
	vercel --prod

# Смоук-проверка бэкенда после деплоя
check-api:
	bash scripts/check_api.sh

# ── Языки интерфейса (i18n) ──
# Покрытие переводов: каждая русская строка уроков/книг/интерфейса имеет украинский перевод
i18n-check:
	node tools/i18n.js check

# Собрать рантайм-файлы i18n/uk/* из i18n/uk/src/*.json (после правки переводов или контента)
i18n-build:
	node tools/i18n.js build

# Юнит-тесты: рантайм i18n и бот (выбор языка, /api/lang)
test-i18n:
	node tools/test_i18n.js
	python scripts/test_bot_lang.py
	python scripts/test_progress_merge.py

# Земли Германии: собрать data/laender из tools/laender/land_*.py, проверить.
# Переводы uk/ar — через tools/i18n.js (группы laender-index, laender/<текст>)
laender:
	python tools/laender/build.py
	python scripts/validate_books.py --laender
	python scripts/validate_laender.py
