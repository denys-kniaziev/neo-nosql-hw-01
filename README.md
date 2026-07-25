# Music Streaming Analytics Platform — MongoDB

Практична робота з документоорієнтованою моделлю MongoDB на датасеті **Spotify Tracks Dataset**. Проєкт завантажує CSV у `tracks_raw`, трансформує його у вкладену колекцію `tracks`, а потім виконує пошукові й аналітичні запити та вимірює ефект індексів.

## Структура

```text
.
├── .env                         # локально, не комітити
├── .gitignore
├── requirements.txt
├── dataset.csv                  # локально, не комітити
├── scripts/
│   ├── 00_download_data.py       # опційне завантаження з KaggleHub
│   ├── 01_load_data.py
│   └── 02_transform.js
└── queries/
    ├── part2_queries.js
    ├── part3_aggregations.js
    └── part4_indexes.js
```

## Запуск з нуля

1. Завантажте [Spotify Tracks Dataset на Kaggle](https://www.kaggle.com/datasets/maharshipandya/-spotify-tracks-dataset) і покладіть CSV у корінь репозиторію під назвою `dataset.csv`. Або після встановлення залежностей виконайте `python scripts/00_download_data.py`: він використовує `kagglehub.dataset_download("maharshipandya/-spotify-tracks-dataset")` і сам створює `dataset.csv`.
2. Встановіть [MongoDB Shell (`mongosh`)](https://www.mongodb.com/docs/mongodb-shell/install/) і переконайтеся, що команда `mongosh --version` доступна в терміналі.
3. Створіть та активуйте віртуальне оточення, потім встановіть залежності:

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

4. Створіть `.env` у корені. Достатньо одного рядка (файл уже ігнорується Git):

   ```dotenv
   MONGO_URI=mongodb+srv://<username>:<password>@<cluster-url>/?retryWrites=true&w=majority
   ```

   Скрипт завантаження також приймає `MONGODB_URI` або `CONNECTION_STRING`, тому для локальної роботи можна скопіювати наданий `atlas-credentials.env` у `.env`. Ніколи не додавайте жоден із цих файлів до коміту.

5. Завантажте URI з `.env` у поточну PowerShell-сесію та виконайте етапи строго у цьому порядку:

   ```powershell
   $env:MONGO_URI = ((Get-Content .env | Where-Object { $_ -match '^(MONGO_URI|MONGODB_URI|CONNECTION_STRING)=' } | Select-Object -First 1) -replace '^[^=]+=', '')
   python scripts/01_load_data.py
   mongosh "$env:MONGO_URI" --file scripts/02_transform.js
   mongosh "$env:MONGO_URI" --file queries/part2_queries.js
   mongosh "$env:MONGO_URI" --file queries/part3_aggregations.js
   mongosh "$env:MONGO_URI" --file queries/part4_indexes.js
   ```

`01_load_data.py` видаляє та відтворює `spotify.tracks_raw`; `02_transform.js` видаляє та відтворює `spotify.tracks`. Отже, повторний запуск відтворюваний. Скрипт індексів видаляє лише власні індекси з фіксованими назвами, аби чесно показати план «до».

За замовчуванням loader вставляє по 1 000 документів. Для повільного з’єднання з Atlas можна разово зменшити кількість round-trip: `$env:BATCH_SIZE = "10000"; python scripts/01_load_data.py`.

## Підсумкова схема `spotify.tracks`

```json
{
  "_id": "ObjectId(...) ",
  "track_id": "5SuOikwiRyPMVoIQDJUgSV",
  "track_name": "example track",
  "album_name": "example album",
  "explicit": false,
  "popularity": 73,
  "duration_ms": 200040,
  "track_genre": "pop",
  "artists": ["Artist One", "Artist Two"],
  "audio_features": {
    "danceability": 0.65,
    "energy": 0.52,
    "loudness": -8.4,
    "speechiness": 0.04,
    "acousticness": 0.12,
    "instrumentalness": 0.0,
    "liveness": 0.1,
    "valence": 0.4,
    "tempo": 120.0,
    "key": 5,
    "mode": 1,
    "time_signature": 4
  },
  "duration_sec": 200.0,
  "popularity_tier": "high"
}
```

У `02_transform.js` конвеєр виконує `$project`, перетворення `artists`, створення `audio_features`, обчислення `duration_sec`/`popularity_tier`, `$unset` і завершується `$out: "tracks"`. Основний формат завдання — виконавці, розділені `;`. Додана сумісність з оригінальним CSV Kaggle, де виконавці часто записані як рядок на кшталт `['Artist One', 'Artist Two']`.

## Частина 1 — рішення та пояснення

### Чому `audio_features` вкладений?

Поля `danceability`, `energy`, `tempo` та інші описують одну підсутність — аудіопрофіль того самого треку. Вкладення робить документ семантично зрозумілішим, зменшує ризик конфлікту загальних назв полів і дозволяє цілісно читати або проєктувати профіль: наприклад, `"audio_features.energy"`. Воно вигідне, коли ці значення завжди належать одному треку, мають спільний життєвий цикл і зазвичай читаються разом.

Недолік — довші шляхи полів у запитах та індексах, а також складніше редагувати або індексувати кожну характеристику окремо. Для дуже великих, незалежно зростаючих вкладених масивів документ може впертися у ліміт MongoDB 16 MiB; тоді їх краще винести в окрему колекцію. Тут `audio_features` — маленький фіксований об’єкт, тож вкладення доречне.

### Чому `artists` — масив?

У треку може бути кілька виконавців — це природне відношення «один трек → багато імен». Масив дає точне порівняння за елементом: `{ artists: "Artist One" }`, пошук будь-якого з імен через `$in`, перевірку кількох через `$all` та коректне розгортання кожного виконавця в окремий рядок за допомогою `$unwind`. Як рядок, список вимагав би неточного regex-пошуку та розбору роздільників під час кожної агрегації.

### `$out` проти `$merge`

`$out` записує весь результат агрегації як нову колекцію або повністю замінює цільову. Це правильний вибір для повного, відтворюваного матеріалізованого зрізу: саме так скрипт заново будує `tracks` із `tracks_raw`.

`$merge` записує документи в існуючу колекцію та дозволяє налаштувати дію для збігів і незбігів (`whenMatched`, `whenNotMatched`, ключ `on`). Його використовують для інкрементальних оновлень або upsert-пайплайнів, коли не можна втратити вже наявні документи. На відміну від `$out`, він не означає «замінити весь результатом».

## Частина 2 — запити

`queries/part2_queries.js` містить усі чотири запити:

- пошук party-треків за вкладеними `danceability`/`energy` і діапазоном `duration_ms`;
- `$unwind` + `$group` для top-20 виконавців, у яких **мінімальна** популярність не нижча 60 і є щонайменше три треки;
- двоетапний розрахунок середнього tempo та `$stdDevPop` за жанром, після якого `$filter` збирає outlier-треки;
- пошук неявних тихих інструментальних треків для роботи.

Вивід пошукових завдань 1 і 4 обмежений 20 документами лише для читабельності термінала; самі умови запиту не змінені.

### Для чого `$unwind`?

`$unwind` перетворює масив на потік документів: для `artists: ["A", "B"]` утворюються два документи, один із `A`, другий із `B`. У завданнях 2.2 і 3.1 це дозволяє групувати статистику за кожним виконавцем, а не за всім масивом як одним значенням.

### `$stdDevPop` і `$stdDevSamp`

`$stdDevPop` ділить суму квадратів відхилень на `N`: він описує розкид усієї сукупності документів жанру, яка є в колекції. `$stdDevSamp` ділить на `N - 1` (поправка Бесселя) і застосовується, коли документи — лише вибірка з більшої генеральної сукупності. За малого `N` `$stdDevSamp` трохи більший; для `N = 1` він повертає `null`, тоді як population-версія повертає `0`. Тут за умовою потрібен саме `$stdDevPop`.

## Частина 3 — аналітика

`queries/part3_aggregations.js` реалізує:

1. `$unwind artists` → `$group` → `$match track_count >= 5` → top-10 за середньою популярністю;
2. `$switch` з порогом 0.5 для `valence` та `energy`, після чого групує `happy`, `angry`, `calm`, `sad`;
3. агрегацію жанрів, відсів вибірок менше 100, сортування за `avg_danceability` та `$limit: 1` для одного найбільш танцювального жанру.

### Як впливає поріг 5 треків для виконавця?

За порогу `1` у рейтинг потрапляють виконавці з одним або кількома треками. Їхня середня популярність має дуже високу дисперсію: один вдалий сингл може посісти верхнє місце, тому рейтинг менш репрезентативний. Поріг `> 50` навпаки залишає лише дуже продуктивних виконавців; склад top-10 і середні зміняться, а за малого набору даних результат може стати коротшим за 10. Поріг 5 — компроміс між охопленням і стабільністю середнього.

### Чи змінить результат зниження порогу жанру зі 100 до 50?

Лише якщо існують жанри, для яких `50 <= track_count < 100`. Тоді вони будуть додані до таблиці, можуть потрапити вище за середньою danceability та змінити відносні позиції. У повному Spotify Tracks Dataset жанри зазвичай мають близькі великі вибірки, тому практичний результат часто не змінюється; це слід підтвердити полем `track_count` у конкретному виводі, а не припускати для іншої версії CSV.

## Частина 4 — індекси та `explain()`

Скрипт `queries/part4_indexes.js` завжди друкує компактний доказ для кожного виміру: `winningPlan`, `executionTimeMillis`, `totalKeysExamined`, `totalDocsExamined`, `nReturned`. Він використовує режим `executionStats`, тому значення отримані реальним виконанням, а не лише плануванням.

### Завдання 4.1: genre + danceability + popularity

Запит:

```javascript
db.tracks.find({
  track_genre: "pop",
  "audio_features.danceability": { $gte: 0.7 }
}).sort({ popularity: -1 })
```

Створений індекс:

```javascript
{ track_genre: 1, "audio_features.danceability": 1, popularity: -1 }
```

Фактичний запуск на завантажених 113 999 треках дав такий вивід `executionStats`:

```text
Task 1: before index
winningPlan: SORT -> COLLSCAN
executionTimeMillis: 91
totalKeysExamined: 0
totalDocsExamined: 113999
nReturned: 354

Task 1: after index
winningPlan: FETCH -> SORT -> IXSCAN
indexName: genre_danceability_popularity
executionTimeMillis: 2
totalKeysExamined: 354
totalDocsExamined: 354
nReturned: 354
```

Отже, до індексу план сканував всю колекцію й сортував результат. Після — у дереві `winningPlan` є `IXSCAN` з `indexName: "genre_danceability_popularity"`; число переглянутих документів зменшилось із 113 999 до 354, а час — з 91 до 2 ms.

Важлива тонкість: `danceability` є діапазоном перед `popularity` у порядку ключів. Тому сервер може все ще показати стадію `SORT`: він не може гарантувати глобальний порядок `popularity` для багатьох значень danceability. Це не означає, що індекс не працює — це підтверджує саме `IXSCAN` і його `indexName`. Такий порядок ключів обрано, щоб різко звузити `track_genre` + діапазон danceability; якщо профілювання покаже, що сортування є головним вузьким місцем, альтернативний індекс `{ track_genre: 1, popularity: -1, "audio_features.danceability": 1 }` прибере blocking sort, але скануватиме більше ключів для danceability.

### Завдання 4.2: фонове прослуховування

Створений складений індекс:

```javascript
{
  explicit: 1,
  "audio_features.instrumentalness": 1,
  "audio_features.speechiness": 1
}
```

`explicit: false` стоїть першим як точна умова. Далі йдуть два поля діапазонів, якими користується work-music запит. Фактичний термінальний вивід:

```text
Task 2: before work-music index
winningPlan: COLLSCAN
executionTimeMillis: 138
totalKeysExamined: 0
totalDocsExamined: 113999
nReturned: 16141

Task 2: after work-music index
winningPlan: FETCH -> IXSCAN
indexName: work_music_filters
executionTimeMillis: 39
totalKeysExamined: 16602
totalDocsExamined: 16141
nReturned: 16141
```

Отже, після створення є `IXSCAN` із `indexName: "work_music_filters"` і колекційний scan зник. `FETCH` лишився, бо запит повертає повний документ, а діапазонні умови не роблять його покривним; це нормальний план.

### Докази для звіту / скріншоти

Два блоки вище — зафіксований вивід термінала з реального запуску. Нижче наведені його скріншоти; на них видно `winningPlan`, `indexName`, `totalKeysExamined`, `totalDocsExamined` і `nReturned`.

#### Завдання 4.1 — genre + danceability + popularity

До створення індексу:

![Task 1 — explain до індексу](img/task1_before.png)

Після створення індексу `genre_danceability_popularity`:

![Task 1 — explain після індексу](img/task1_after.png)

#### Завдання 4.2 — work-music filters

До створення індексу:

![Task 2 — explain до індексу](img/task2_before.png)

Після створення індексу `work_music_filters`:

![Task 2 — explain після індексу](img/task2_after.png)

### Завдання 4.3: чи є запит покривним?

Ні, наведений запит **не є covered query**:

```javascript
db.tracks.find({ track_genre: "pop", popularity: { $gte: 70 } })
```

Без проєкції MongoDB має повернути весь документ (`track_name`, `artists`, `audio_features` тощо). Їх немає в індексі `{ track_genre, "audio_features.danceability", popularity }`, отже потрібен `FETCH` документа з колекції. Також `_id` повертається за замовчуванням, а в цьому compound index його немає.

Покривним можна зробити лише змінений запит із проєкцією виключно індексованих полів та без `_id`, наприклад:

```javascript
db.tracks.find(
  { track_genre: "pop", popularity: { $gte: 70 } },
  { _id: 0, track_genre: 1, popularity: 1 }
)
```

Ці поля присутні в індексі, тому сервер потенційно може повернути результат із `IXSCAN` без `FETCH` (хоча `popularity` після `danceability` не є оптимальним порядком для відсікання діапазону). Для цього конкретного патерну практичнішим окремим індексом був би `{ track_genre: 1, popularity: 1 }`.
