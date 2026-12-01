import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Language = 'en' | 'ru' | 'uk';

export const languages: { value: Language; label: string; name: string }[] = [
  { value: 'en', label: 'EN', name: 'English' },
  { value: 'ru', label: 'RU', name: 'Русский' },
  { value: 'uk', label: 'UK', name: 'Українська' },
];

const en = {
  'header.openMenu': 'Open menu',
  'header.hideMenu': 'Hide menu',
  'header.showMenu': 'Show menu',
  'header.search': 'Search documentation',
  'header.fontSize': 'Font size',
  'header.fontSmaller': 'Decrease font size',
  'header.fontLarger': 'Increase font size',
  'header.fontReset': 'Reset font size',
  'header.theme': 'Color theme',
  'header.themeLight': 'Light theme',
  'header.themeDark': 'Dark theme',
  'header.themeSystem': 'System theme',
  'header.language': 'Interface language',
  'header.about': 'About',

  'sidebar.label': 'Catalog',
  'sidebar.tree': 'Domains, systems and entities',
  'sidebar.overview': 'Catalog overview',
  'sidebar.filter': 'Filter catalog',
  'sidebar.clearFilter': 'Clear filter',
  'sidebar.empty': 'Nothing found',
  'sidebar.expand': 'Expand',
  'sidebar.collapse': 'Collapse',

  'section.documentation': 'Documentation',
  'section.teams': 'Teams',
  'section.systems': 'Systems',

  'kind.domain': 'Domains',
  'kind.system': 'Systems',
  'kind.component': 'Components',
  'kind.api': 'APIs',
  'kind.resource': 'Resources',
  'kind.group': 'Groups',
  'kind.user': 'Users',

  'type.component.service': 'Services',
  'type.component.website': 'Web applications',
  'type.component.mobile-app': 'Mobile applications',
  'type.component.library': 'Libraries',
  'type.component.tool': 'Tools',
  'type.component.documentation': 'Documentation',
  'type.resource.database': 'Databases',
  'type.resource.database-set': 'Database sets',
  'type.resource.database-table': 'Tables',
  'type.resource.broker': 'Message brokers',
  'type.resource.message-broker': 'Topics and queues',
  'type.resource.cache': 'Caches',
  'type.resource.object-storage': 'Object storages',
  'type.resource.object-storage-bucket': 'Buckets',
  'type.other': 'Other',

  'tab.docs': 'Documentation',
  'tab.contents': 'Contents',
  'tab.definition': 'Contract',
  'tab.relations': 'Relations',
  'fact.type': 'Type',
  'fact.owner': 'Owner',
  'fact.system': 'System',
  'fact.domain': 'Domain',
  'fact.links': 'Links',
  'toc.title': 'On this page',
  'history.updated': 'Updated {date}',
  'history.uncommitted': 'Uncommitted changes',
  'history.open': 'History',
  'history.openFull': 'Change history',
  'history.updatedAgo': 'Updated {time}',
  'history.title': 'Document history',
  'history.tracked': 'Changes of the page and of the files it includes are counted: {count}',
  'history.current': 'Current version',
  'history.view': 'Open',
  'history.changes': 'What changed',
  'history.compareCurrent': 'Compare with current',
  'history.compareSelected': 'Compare selected',
  'history.selectHint': 'Select two versions to compare them',
  'history.empty': 'The document has no committed versions yet',
  'history.unavailable': 'History is unavailable: the documentation is not in a git repository',
  'history.loading': 'Loading history...',
  'history.error': 'Could not load history: {error}',
  'history.viewing': 'You are viewing the version of {date} by {author}',
  'history.backToCurrent': 'Back to current version',
  'history.close': 'Close',
  'diff.title': 'Changes',
  'diff.current': 'current',
  'diff.unified': 'Unified',
  'diff.split': 'Side by side',
  'diff.none': 'No differences',
  'diff.sameAsCurrent': 'This version matches the current document',
  'diff.commitTitle': 'Changes in the commit',
  'diff.noCommitChanges': 'The commit did not change this document',
  'diff.loading': 'Comparing versions...',
  'diff.error': 'Could not compare versions: {error}',
  'diff.stats': '+{added} / -{removed}',
  'crumbs.label': 'Location in the catalog',
  'crumbs.catalog': 'Catalog',

  'app.loadingCatalog': 'Loading catalog...',
  'app.catalogError': 'Could not load the catalog: {error}',
  'app.notFoundTitle': 'Page not found',
  'app.notFoundText': 'There is no catalog entity at {path}.',
  'app.openCatalog': 'Open catalog',
  'app.search': 'Search',
  'app.loadingGraph': 'Loading graph...',

  'docs.loadingList': 'Loading documents...',
  'docs.listError': 'Could not load the document list of this entity',
  'docs.notFound': 'Document not found. It may have been renamed or removed',
  'docs.pageError': 'Could not open the document: {error}',
  'docs.trail': 'Documentation section',
  'docs.loading': 'Loading {name}',
  'pager.label': 'Adjacent documents',
  'pager.previous': 'Previous',
  'pager.next': 'Next',

  'docnav.label': 'Entity documents',
  'docnav.title': 'Documents',
  'docnav.show': 'Show document list',
  'docnav.hide': 'Hide document list',

  'cards.hasDocs': 'Has documentation',
  'cards.children': '{count} inside',
  'contents.emptyTitle': 'Nothing inside',
  'contents.emptyText': 'No catalog entities belong to {name}.',
  'home.title': 'Catalog',
  'home.intro': 'Domains group systems, systems group their services, APIs and resources. Open a system to see its documentation and contents, or find anything with search',
  'home.noSystems': 'This domain has no systems',
  'home.documentationHint': 'Shared documentation that does not belong to a single system',
  'home.teamsHint': 'Teams and their members',

  'search.label': 'Search documentation',
  'search.placeholder': 'Service, table, topic, term or phrase',
  'search.query': 'Search query',
  'search.searching': 'Searching',
  'search.scope': 'Search scope',
  'search.scopeHint': 'Current system and shared documentation',
  'search.everywhere': 'Whole catalog',
  'search.hint': 'Search covers entity names, titles, sections and document text. Every word of the query must occur in a result.',
  'search.keysSelect': 'select',
  'search.keysOpen': 'open',
  'search.keysClose': 'close',
  'search.error': 'Search failed: {error}',
  'search.none': 'No matches',
  'search.tryEverywhere': '. Try searching the whole catalog',
  'search.entities': 'Catalog entities',
  'search.documents': 'Documents',
  'search.count': 'Results: {count}',

  'about.subtitle': 'Catalog of projects and architecture documentation',
  'about.version': 'Version {version}',
  'about.whatTitle': 'What it is',
  'about.what': 'Cat Doc brings domains, systems and their services, APIs and resources into one interface and shows the documentation of every entity. The catalog is built from catdoc.yaml files, relations come from spec, and the documentation tree comes from mkdocs.yml.',
  'about.whyTitle': 'Why',
  'about.why1': 'Documentation lives next to the projects as Markdown and D2 diagrams, without a database',
  'about.why2': 'Diagrams are rendered by Kroki, OpenAPI contracts open in interactive Swagger UI',
  'about.why3': 'Relations between services, APIs and resources are shown on a graph, and search finds entities and document sections',
  'about.author': 'Author',
  'about.authorName': 'Kirill Danilevsky',
  'about.repository': 'Source repository',
  'about.license': 'Open source under the MIT License',
  'about.changelog': 'Changelog',
  'about.close': 'Close',

  'viewer.label': 'Image viewer',
  'viewer.zoomOut': 'Zoom out (-)',
  'viewer.zoomIn': 'Zoom in (+)',
  'viewer.actual': 'Actual size',
  'viewer.fit': 'Fit to window (0)',
  'viewer.close': 'Close (Esc)',
  'viewer.diagram': 'Diagram',
  'viewer.zoomHint': 'Click to zoom',

  'diagram.rendering': 'Rendering diagram...',
  'diagram.failed': '{type} diagram was not rendered',
  'diagram.retry': 'Retry',
  'diagram.source': 'Diagram source',
  'diagram.open': 'Open in viewer',
  'heading.anchor': 'Link to this section',
  'code.copy': 'Copy',
  'code.copied': 'Copied',
  'code.copyFailed': 'Failed',
  'code.default': 'Code',

  'definition.view': 'Contract view',
  'definition.interactive': 'Interactive',
  'definition.source': 'Source file',
  'definition.loadingUi': 'Loading Swagger UI...',
  'definition.loading': 'Loading contract...',
  'definition.error': 'Could not load the contract: {error}',

  'graph.label': 'Relations: {name}',
  'graph.types': 'Relation types',
  'graph.group.dependencies': 'Dependencies',
  'graph.group.api': 'API',
  'graph.group.structure': 'Structure',
  'graph.group.ownership': 'Ownership',
  'graph.rel.partOf': 'part of',
  'graph.rel.dependsOn': 'depends on',
  'graph.rel.providesApi': 'provides API',
  'graph.rel.consumesApi': 'consumes API',
  'graph.rel.ownedBy': 'owned by',
  'graph.rel.memberOf': 'member of',
  'graph.rel.childOf': 'child of',
  'graph.depth': 'Relation depth',
  'graph.direct': 'Direct relations',
  'graph.depthN': 'Depth {n}',
  'graph.empty': 'The entity has no registered relations of the selected types',
  'graph.hint': 'Click a node to open the entity. Scroll to zoom, drag to move the graph.',
  'graph.open': 'Click to open',
};

export type TranslationKey = keyof typeof en;
type Dictionary = Record<TranslationKey, string>;

const ru: Dictionary = {
  'header.openMenu': 'Открыть меню',
  'header.hideMenu': 'Скрыть меню',
  'header.showMenu': 'Показать меню',
  'header.search': 'Поиск по документации',
  'header.fontSize': 'Размер шрифта',
  'header.fontSmaller': 'Уменьшить шрифт',
  'header.fontLarger': 'Увеличить шрифт',
  'header.fontReset': 'Сбросить размер шрифта',
  'header.theme': 'Тема оформления',
  'header.themeLight': 'Светлая тема',
  'header.themeDark': 'Темная тема',
  'header.themeSystem': 'Как в системе',
  'header.language': 'Язык интерфейса',
  'header.about': 'О проекте',

  'sidebar.label': 'Каталог',
  'sidebar.tree': 'Домены, системы и сущности',
  'sidebar.overview': 'Обзор каталога',
  'sidebar.filter': 'Фильтр по каталогу',
  'sidebar.clearFilter': 'Очистить фильтр',
  'sidebar.empty': 'Ничего не найдено',
  'sidebar.expand': 'Развернуть',
  'sidebar.collapse': 'Свернуть',

  'section.documentation': 'Документация',
  'section.teams': 'Команды',
  'section.systems': 'Системы',

  'kind.domain': 'Домены',
  'kind.system': 'Системы',
  'kind.component': 'Компоненты',
  'kind.api': 'API',
  'kind.resource': 'Ресурсы',
  'kind.group': 'Группы',
  'kind.user': 'Пользователи',

  'type.component.service': 'Сервисы',
  'type.component.website': 'Веб-приложения',
  'type.component.mobile-app': 'Мобильные приложения',
  'type.component.library': 'Библиотеки',
  'type.component.tool': 'Инструменты',
  'type.component.documentation': 'Документация',
  'type.resource.database': 'Базы данных',
  'type.resource.database-set': 'Наборы данных',
  'type.resource.database-table': 'Таблицы',
  'type.resource.broker': 'Брокеры сообщений',
  'type.resource.message-broker': 'Топики и очереди',
  'type.resource.cache': 'Кэши',
  'type.resource.object-storage': 'Объектные хранилища',
  'type.resource.object-storage-bucket': 'Бакеты',
  'type.other': 'Прочие',

  'tab.docs': 'Документация',
  'tab.contents': 'Состав',
  'tab.definition': 'Контракт',
  'tab.relations': 'Связи',
  'fact.type': 'Тип',
  'fact.owner': 'Владелец',
  'fact.system': 'Система',
  'fact.domain': 'Домен',
  'fact.links': 'Ссылки',
  'toc.title': 'На этой странице',
  'history.updated': 'Обновлено {date}',
  'history.uncommitted': 'Есть незакоммиченные изменения',
  'history.open': 'История',
  'history.openFull': 'История изменений',
  'history.updatedAgo': 'Обновлено {time}',
  'history.title': 'История документа',
  'history.tracked': 'Учитываются изменения документа и подключенных файлов: {count}',
  'history.current': 'Текущая версия',
  'history.view': 'Открыть',
  'history.changes': 'Что изменилось',
  'history.compareCurrent': 'Сравнить с текущей',
  'history.compareSelected': 'Сравнить выбранные',
  'history.selectHint': 'Отметьте две версии, чтобы сравнить их',
  'history.empty': 'У документа пока нет закоммиченных версий',
  'history.unavailable': 'История недоступна: документация не находится в git-репозитории',
  'history.loading': 'Загрузка истории...',
  'history.error': 'Не удалось загрузить историю: {error}',
  'history.viewing': 'Вы смотрите версию от {date}, автор {author}',
  'history.backToCurrent': 'К текущей версии',
  'history.close': 'Закрыть',
  'diff.title': 'Изменения',
  'diff.current': 'текущая',
  'diff.unified': 'Построчно',
  'diff.split': 'В две колонки',
  'diff.none': 'Различий нет',
  'diff.sameAsCurrent': 'Эта версия совпадает с текущим документом',
  'diff.commitTitle': 'Изменения коммита',
  'diff.noCommitChanges': 'Коммит не менял этот документ',
  'diff.loading': 'Сравнение версий...',
  'diff.error': 'Не удалось сравнить версии: {error}',
  'diff.stats': '+{added} / -{removed}',
  'crumbs.label': 'Расположение в каталоге',
  'crumbs.catalog': 'Каталог',

  'app.loadingCatalog': 'Загрузка каталога...',
  'app.catalogError': 'Не удалось загрузить каталог: {error}',
  'app.notFoundTitle': 'Страница не найдена',
  'app.notFoundText': 'В каталоге нет сущности по адресу {path}.',
  'app.openCatalog': 'Открыть каталог',
  'app.search': 'Поиск',
  'app.loadingGraph': 'Загрузка графа...',

  'docs.loadingList': 'Загрузка документов...',
  'docs.listError': 'Не удалось загрузить список документов этой сущности',
  'docs.notFound': 'Документ не найден. Возможно, он был переименован или удален',
  'docs.pageError': 'Не удалось открыть документ: {error}',
  'docs.trail': 'Раздел документации',
  'docs.loading': 'Загрузка: {name}',
  'pager.label': 'Соседние документы',
  'pager.previous': 'Предыдущий',
  'pager.next': 'Следующий',

  'docnav.label': 'Документы сущности',
  'docnav.title': 'Документы',
  'docnav.show': 'Показать список документов',
  'docnav.hide': 'Скрыть список документов',

  'cards.hasDocs': 'Есть документация',
  'cards.children': 'В составе: {count}',
  'contents.emptyTitle': 'Состав пуст',
  'contents.emptyText': 'В каталоге нет сущностей, которые входят в {name}.',
  'home.title': 'Каталог',
  'home.intro': 'Домены объединяют системы, системы объединяют свои сервисы, API и ресурсы. Откройте систему, чтобы увидеть ее документацию и состав, или найдите нужное через поиск',
  'home.noSystems': 'В домене нет систем',
  'home.documentationHint': 'Общая документация, которая не относится к одной системе',
  'home.teamsHint': 'Команды и их участники',

  'search.label': 'Поиск по документации',
  'search.placeholder': 'Сервис, таблица, топик, термин или фраза',
  'search.query': 'Поисковый запрос',
  'search.searching': 'Поиск',
  'search.scope': 'Область поиска',
  'search.scopeHint': 'Текущая система и общая документация',
  'search.everywhere': 'Весь каталог',
  'search.hint': 'Поиск ищет по названиям сущностей, заголовкам, разделам и тексту документов. Все слова запроса должны встречаться в результате.',
  'search.keysSelect': 'выбор',
  'search.keysOpen': 'открыть',
  'search.keysClose': 'закрыть',
  'search.error': 'Не удалось выполнить поиск: {error}',
  'search.none': 'Совпадений не найдено',
  'search.tryEverywhere': '. Попробуйте искать по всему каталогу',
  'search.entities': 'Сущности каталога',
  'search.documents': 'Документы',
  'search.count': 'Найдено: {count}',

  'about.subtitle': 'Каталог проектов и архитектурной документации',
  'about.version': 'Версия {version}',
  'about.whatTitle': 'Что это',
  'about.what': 'Cat Doc собирает в одном интерфейсе домены, системы и их сервисы, API и ресурсы и показывает документацию каждой сущности. Каталог строится из файлов catdoc.yaml, связи берутся из spec, а дерево документации из mkdocs.yml.',
  'about.whyTitle': 'Зачем',
  'about.why1': 'Документация хранится рядом с проектами в виде Markdown и D2-диаграмм, без базы данных',
  'about.why2': 'Диаграммы отрисовываются через Kroki, контракты OpenAPI открываются в интерактивном Swagger UI',
  'about.why3': 'Связи между сервисами, API и ресурсами видны на графе, а поиск находит сущности и разделы документов',
  'about.author': 'Автор',
  'about.authorName': 'Кирилл Данилевский (Kirill Danilevsky)',
  'about.repository': 'Исходный код на GitHub',
  'about.license': 'Открытый исходный код по лицензии MIT',
  'about.changelog': 'История изменений',
  'about.close': 'Закрыть',

  'viewer.label': 'Просмотр изображения',
  'viewer.zoomOut': 'Уменьшить (-)',
  'viewer.zoomIn': 'Увеличить (+)',
  'viewer.actual': 'Исходный размер',
  'viewer.fit': 'Вписать в окно (0)',
  'viewer.close': 'Закрыть (Esc)',
  'viewer.diagram': 'Диаграмма',
  'viewer.zoomHint': 'Нажмите, чтобы увеличить',

  'diagram.rendering': 'Отрисовка диаграммы...',
  'diagram.failed': 'Диаграмма {type} не отрисована',
  'diagram.retry': 'Повторить',
  'diagram.source': 'Исходный код диаграммы',
  'diagram.open': 'Открыть в просмотрщике',
  'heading.anchor': 'Ссылка на раздел',
  'code.copy': 'Копировать',
  'code.copied': 'Скопировано',
  'code.copyFailed': 'Ошибка',
  'code.default': 'Код',

  'definition.view': 'Вид контракта',
  'definition.interactive': 'Интерактивный',
  'definition.source': 'Исходный файл',
  'definition.loadingUi': 'Загрузка Swagger UI...',
  'definition.loading': 'Загрузка контракта...',
  'definition.error': 'Не удалось загрузить контракт: {error}',

  'graph.label': 'Связи: {name}',
  'graph.types': 'Типы связей',
  'graph.group.dependencies': 'Зависимости',
  'graph.group.api': 'API',
  'graph.group.structure': 'Структура',
  'graph.group.ownership': 'Владение',
  'graph.rel.partOf': 'часть',
  'graph.rel.dependsOn': 'зависит от',
  'graph.rel.providesApi': 'предоставляет API',
  'graph.rel.consumesApi': 'использует API',
  'graph.rel.ownedBy': 'владелец',
  'graph.rel.memberOf': 'участник',
  'graph.rel.childOf': 'дочерняя',
  'graph.depth': 'Глубина связей',
  'graph.direct': 'Прямые связи',
  'graph.depthN': 'Глубина {n}',
  'graph.empty': 'Для выбранных типов связей у сущности нет зарегистрированных связей',
  'graph.hint': 'Нажмите на узел, чтобы открыть сущность. Колесо мыши меняет масштаб, перетаскивание двигает граф.',
  'graph.open': 'Нажмите, чтобы открыть',
};

const uk: Dictionary = {
  'header.openMenu': 'Відкрити меню',
  'header.hideMenu': 'Сховати меню',
  'header.showMenu': 'Показати меню',
  'header.search': 'Пошук у документації',
  'header.fontSize': 'Розмір шрифту',
  'header.fontSmaller': 'Зменшити шрифт',
  'header.fontLarger': 'Збільшити шрифт',
  'header.fontReset': 'Скинути розмір шрифту',
  'header.theme': 'Тема оформлення',
  'header.themeLight': 'Світла тема',
  'header.themeDark': 'Темна тема',
  'header.themeSystem': 'Як у системі',
  'header.language': 'Мова інтерфейсу',
  'header.about': 'Про проєкт',

  'sidebar.label': 'Каталог',
  'sidebar.tree': 'Домени, системи та сутності',
  'sidebar.overview': 'Огляд каталогу',
  'sidebar.filter': 'Фільтр каталогу',
  'sidebar.clearFilter': 'Очистити фільтр',
  'sidebar.empty': 'Нічого не знайдено',
  'sidebar.expand': 'Розгорнути',
  'sidebar.collapse': 'Згорнути',

  'section.documentation': 'Документація',
  'section.teams': 'Команди',
  'section.systems': 'Системи',

  'kind.domain': 'Домени',
  'kind.system': 'Системи',
  'kind.component': 'Компоненти',
  'kind.api': 'API',
  'kind.resource': 'Ресурси',
  'kind.group': 'Групи',
  'kind.user': 'Користувачі',

  'type.component.service': 'Сервіси',
  'type.component.website': 'Вебзастосунки',
  'type.component.mobile-app': 'Мобільні застосунки',
  'type.component.library': 'Бібліотеки',
  'type.component.tool': 'Інструменти',
  'type.component.documentation': 'Документація',
  'type.resource.database': 'Бази даних',
  'type.resource.database-set': 'Набори даних',
  'type.resource.database-table': 'Таблиці',
  'type.resource.broker': 'Брокери повідомлень',
  'type.resource.message-broker': 'Топіки та черги',
  'type.resource.cache': 'Кеші',
  'type.resource.object-storage': 'Об’єктні сховища',
  'type.resource.object-storage-bucket': 'Бакети',
  'type.other': 'Інші',

  'tab.docs': 'Документація',
  'tab.contents': 'Склад',
  'tab.definition': 'Контракт',
  'tab.relations': 'Зв’язки',
  'fact.type': 'Тип',
  'fact.owner': 'Власник',
  'fact.system': 'Система',
  'fact.domain': 'Домен',
  'fact.links': 'Посилання',
  'toc.title': 'На цій сторінці',
  'history.updated': 'Оновлено {date}',
  'history.uncommitted': 'Є незакомічені зміни',
  'history.open': 'Історія',
  'history.openFull': 'Історія змін',
  'history.updatedAgo': 'Оновлено {time}',
  'history.title': 'Історія документа',
  'history.tracked': 'Враховуються зміни документа та підключених файлів: {count}',
  'history.current': 'Поточна версія',
  'history.view': 'Відкрити',
  'history.changes': 'Що змінилося',
  'history.compareCurrent': 'Порівняти з поточною',
  'history.compareSelected': 'Порівняти вибрані',
  'history.selectHint': 'Позначте дві версії, щоб порівняти їх',
  'history.empty': 'У документа ще немає закомічених версій',
  'history.unavailable': 'Історія недоступна: документація не знаходиться в git-репозиторії',
  'history.loading': 'Завантаження історії...',
  'history.error': 'Не вдалося завантажити історію: {error}',
  'history.viewing': 'Ви переглядаєте версію від {date}, автор {author}',
  'history.backToCurrent': 'До поточної версії',
  'history.close': 'Закрити',
  'diff.title': 'Зміни',
  'diff.current': 'поточна',
  'diff.unified': 'Порядково',
  'diff.split': 'У дві колонки',
  'diff.none': 'Відмінностей немає',
  'diff.sameAsCurrent': 'Ця версія збігається з поточним документом',
  'diff.commitTitle': 'Зміни коміту',
  'diff.noCommitChanges': 'Коміт не змінював цей документ',
  'diff.loading': 'Порівняння версій...',
  'diff.error': 'Не вдалося порівняти версії: {error}',
  'diff.stats': '+{added} / -{removed}',
  'crumbs.label': 'Розташування в каталозі',
  'crumbs.catalog': 'Каталог',

  'app.loadingCatalog': 'Завантаження каталогу...',
  'app.catalogError': 'Не вдалося завантажити каталог: {error}',
  'app.notFoundTitle': 'Сторінку не знайдено',
  'app.notFoundText': 'У каталозі немає сутності за адресою {path}.',
  'app.openCatalog': 'Відкрити каталог',
  'app.search': 'Пошук',
  'app.loadingGraph': 'Завантаження графа...',

  'docs.loadingList': 'Завантаження документів...',
  'docs.listError': 'Не вдалося завантажити список документів цієї сутності',
  'docs.notFound': 'Документ не знайдено. Можливо, його перейменовано або видалено',
  'docs.pageError': 'Не вдалося відкрити документ: {error}',
  'docs.trail': 'Розділ документації',
  'docs.loading': 'Завантаження: {name}',
  'pager.label': 'Сусідні документи',
  'pager.previous': 'Попередній',
  'pager.next': 'Наступний',

  'docnav.label': 'Документи сутності',
  'docnav.title': 'Документи',
  'docnav.show': 'Показати список документів',
  'docnav.hide': 'Сховати список документів',

  'cards.hasDocs': 'Є документація',
  'cards.children': 'У складі: {count}',
  'contents.emptyTitle': 'Склад порожній',
  'contents.emptyText': 'У каталозі немає сутностей, що входять до {name}.',
  'home.title': 'Каталог',
  'home.intro': 'Домени об’єднують системи, системи об’єднують свої сервіси, API та ресурси. Відкрийте систему, щоб побачити її документацію та склад, або знайдіть потрібне через пошук',
  'home.noSystems': 'У домені немає систем',
  'home.documentationHint': 'Спільна документація, що не належить до однієї системи',
  'home.teamsHint': 'Команди та їхні учасники',

  'search.label': 'Пошук у документації',
  'search.placeholder': 'Сервіс, таблиця, топік, термін або фраза',
  'search.query': 'Пошуковий запит',
  'search.searching': 'Пошук',
  'search.scope': 'Область пошуку',
  'search.scopeHint': 'Поточна система та спільна документація',
  'search.everywhere': 'Увесь каталог',
  'search.hint': 'Пошук шукає за назвами сутностей, заголовками, розділами та текстом документів. Усі слова запиту мають бути в результаті.',
  'search.keysSelect': 'вибір',
  'search.keysOpen': 'відкрити',
  'search.keysClose': 'закрити',
  'search.error': 'Не вдалося виконати пошук: {error}',
  'search.none': 'Збігів не знайдено',
  'search.tryEverywhere': '. Спробуйте шукати по всьому каталогу',
  'search.entities': 'Сутності каталогу',
  'search.documents': 'Документи',
  'search.count': 'Знайдено: {count}',

  'about.subtitle': 'Каталог проєктів та архітектурної документації',
  'about.version': 'Версія {version}',
  'about.whatTitle': 'Що це',
  'about.what': 'Cat Doc збирає в одному інтерфейсі домени, системи та їхні сервіси, API й ресурси і показує документацію кожної сутності. Каталог будується з файлів catdoc.yaml, зв’язки беруться зі spec, а дерево документації з mkdocs.yml.',
  'about.whyTitle': 'Навіщо',
  'about.why1': 'Документація зберігається поруч із проєктами у вигляді Markdown і D2-діаграм, без бази даних',
  'about.why2': 'Діаграми відображаються через Kroki, контракти OpenAPI відкриваються в інтерактивному Swagger UI',
  'about.why3': 'Зв’язки між сервісами, API та ресурсами видно на графі, а пошук знаходить сутності та розділи документів',
  'about.author': 'Автор',
  'about.authorName': 'Kirill Danilevsky (Кирилл Данилевский)',
  'about.repository': 'Вихідний код на GitHub',
  'about.license': 'Відкритий вихідний код за ліцензією MIT',
  'about.changelog': 'Історія змін',
  'about.close': 'Закрити',

  'viewer.label': 'Перегляд зображення',
  'viewer.zoomOut': 'Зменшити (-)',
  'viewer.zoomIn': 'Збільшити (+)',
  'viewer.actual': 'Початковий розмір',
  'viewer.fit': 'Вписати у вікно (0)',
  'viewer.close': 'Закрити (Esc)',
  'viewer.diagram': 'Діаграма',
  'viewer.zoomHint': 'Натисніть, щоб збільшити',

  'diagram.rendering': 'Відображення діаграми...',
  'diagram.failed': 'Діаграму {type} не відображено',
  'diagram.retry': 'Повторити',
  'diagram.source': 'Вихідний код діаграми',
  'diagram.open': 'Відкрити в переглядачі',
  'heading.anchor': 'Посилання на розділ',
  'code.copy': 'Копіювати',
  'code.copied': 'Скопійовано',
  'code.copyFailed': 'Помилка',
  'code.default': 'Код',

  'definition.view': 'Вигляд контракту',
  'definition.interactive': 'Інтерактивний',
  'definition.source': 'Вихідний файл',
  'definition.loadingUi': 'Завантаження Swagger UI...',
  'definition.loading': 'Завантаження контракту...',
  'definition.error': 'Не вдалося завантажити контракт: {error}',

  'graph.label': 'Зв’язки: {name}',
  'graph.types': 'Типи зв’язків',
  'graph.group.dependencies': 'Залежності',
  'graph.group.api': 'API',
  'graph.group.structure': 'Структура',
  'graph.group.ownership': 'Власність',
  'graph.rel.partOf': 'частина',
  'graph.rel.dependsOn': 'залежить від',
  'graph.rel.providesApi': 'надає API',
  'graph.rel.consumesApi': 'використовує API',
  'graph.rel.ownedBy': 'власник',
  'graph.rel.memberOf': 'учасник',
  'graph.rel.childOf': 'дочірня',
  'graph.depth': 'Глибина зв’язків',
  'graph.direct': 'Прямі зв’язки',
  'graph.depthN': 'Глибина {n}',
  'graph.empty': 'Для вибраних типів зв’язків у сутності немає зареєстрованих зв’язків',
  'graph.hint': 'Натисніть на вузол, щоб відкрити сутність. Колесо миші змінює масштаб, перетягування рухає граф.',
  'graph.open': 'Натисніть, щоб відкрити',
};

const dictionaries: Record<Language, Dictionary> = { en, ru, uk };
const storageKey = 'catdoc.language';

export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

const dateLocales: Record<Language, string> = { en: 'en-GB', ru: 'ru-RU', uk: 'uk-UA' };

/**
 * Formats an ISO date relative to now, for example "3 hours ago".
 * @param value ISO date.
 * @param language Interface language.
 * @returns Localized relative time.
 */
export const formatRelative = (value: string, language: Language): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const formatter = new Intl.RelativeTimeFormat(dateLocales[language], { numeric: 'auto' });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return formatter.format(0, 'minute');
};

/**
 * Formats an ISO date for the interface language.
 * @param value ISO date.
 * @param language Interface language.
 * @returns Localized date and time.
 */
export const formatDate = (value: string, language: Language): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(dateLocales[language], { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

/**
 * Checks whether a dictionary has a translation key. Used for keys built from catalog data such as
 * entity types.
 * @param key Candidate key.
 * @returns Whether the key exists.
 */
export const hasTranslation = (key: string): key is TranslationKey => key in en;

/**
 * Reads the saved interface language. English is the default.
 * @returns Saved or default language.
 */
const loadLanguage = (): Language => {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === 'en' || stored === 'ru' || stored === 'uk') return stored;
  } catch {
    // Storage can be unavailable; the default language is used then.
  }
  return 'en';
};

type I18nValue = { language: Language; setLanguage: (language: Language) => void; t: Translate };

const I18nContext = createContext<I18nValue>({ language: 'en', setLanguage: () => undefined, t: (key) => en[key] });

/**
 * Provides the interface language, its setter and the translate function. The language is stored
 * in localStorage and applied to the lang attribute of the document.
 * @param props Child elements.
 * @returns Context provider.
 */
export const I18nProvider = ({ children }: { children: ReactNode }) => {
  const [language, setLanguage] = useState<Language>(loadLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem(storageKey, language);
    } catch {
      // The language then lives for the session only.
    }
  }, [language]);

  const t = useCallback<Translate>((key, params) => {
    const template = dictionaries[language][key] ?? en[key] ?? key;
    return params ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match)) : template;
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

/**
 * Returns the interface language and the translate function.
 * @returns I18n context value.
 */
export const useI18n = (): I18nValue => useContext(I18nContext);
