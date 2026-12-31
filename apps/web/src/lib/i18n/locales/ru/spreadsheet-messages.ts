export default {
  thisCsvIsEmpty: 'Этот файл CSV пуст.',
  theImportedTableMustFitWithin:
    'Импортируемая таблица должна помещаться в следующие размеры: строк — {{rows}}, столбцов — {{columns}}.',
  aCellCanContainUpTo: 'В ячейке может быть не больше 10 000 символов.',
  thisValueDoesntMatchTheData:
    'Значение не подходит под правила проверки данных для этой ячейки.',
  thisSheetNoLongerExists: 'Этого листа больше нет.',
  chartSheetsAndMacroSheetsCannot:
    'Листы диаграмм и макросов нельзя менять напрямую.',
  aSheetNamedAlreadyExists: 'Лист «{{name}}» уже есть.',
  sheetPositionIsOutOfBounds: 'Недопустимое место листа.',
  aWorkbookMustKeepAtLeast: 'В книге должен остаться хотя бы один лист.',
  imagesCanOnlyBeInsertedInto:
    'Изображения можно вставлять только на обычные листы.',
  undoIsUnavailableBecauseThisSheet:
    'Отменить не получится: это изменение листа нельзя надёжно проверить.',
  redoIsUnavailableBecauseThisSheet:
    'Повторить не получится: это изменение листа нельзя надёжно проверить.',
  undoIsBlockedBecauseTheWorkbook:
    'Отменить не получится: после перемещения строк или столбцов книга изменилась. Новые изменения сохранены.',
  redoIsBlockedBecauseTheWorkbook:
    'Повторить не получится: после перемещения строк или столбцов книга изменилась. Новые изменения сохранены.',
  undoIsBlockedBecauseANewer:
    'Отменить не получится: это стёрло бы более новую правку другого участника. Его изменения сохранены.',
  redoIsBlockedBecauseANewer:
    'Повторить не получится: это стёрло бы более новую правку другого участника. Его изменения сохранены.',
  undoWouldRenameOrRemoveWhich:
    'Отмена переименует или удалит лист «{{name}}», на который ссылается формула. Сначала измените эти ссылки.',
  redoWouldRenameOrRemoveWhich:
    'Повтор переименует или удалит лист «{{name}}», на который ссылается формула. Сначала измените эти ссылки.',
  thisIsNotAValidUnencrypted: 'Это не книга .xlsx, или она защищена паролем.',
  chooseAnExcelWorkbookUpTo: 'Выберите книгу Excel размером до {{size}} МБ.',
  theExpandedWorkbookExceedsTheMb:
    'В распакованном виде книга больше предела для импорта: {{size}} МБ.',
  workbooksWrittenByRoxMustNot:
    'В книгах, которые создаёт Rox, не должно быть макросов.',
  externalWorkbookLinksAreNotSupported:
    'Ссылки на другие книги не поддерживаются. Формулы с ними сохранят последние вычисленные значения.',
  vbaMacrosAreNotImportedCells:
    'Макросы VBA не импортируются и в Rox не выполняются. Ячейки, формулы и оформление импортируются.',
  excel40MacroSheetsAre: 'Листы макросов Excel 4.0 не импортируются.',
  formAndActivexControlsAreNot:
    'Элементы управления форм и ActiveX не импортируются.',
  someExcel2016ChartsSuchAs:
    'Некоторые диаграммы Excel 2016, например карты, импортируются как изображение, которое Excel сохранил для старых версий.',
  someChartsKeepOnlyTheirData:
    'У некоторых диаграмм сохраняются только данные и тип, оформление не выгружается.',
  unsupportedExcelLayoutOrNameDefinitions:
    'Разметка или имена Excel в этой книге не поддерживаются.',
  theExportedWorkbookExceedsTheMb:
    'Готовый файл больше {{size}} МБ. Уменьшите книгу и попробуйте снова.',
  imagesInFormatsRoxCannotRead:
    'Изображения в форматах, которые Rox не читает, например TIFF, не импортируются.',
  imagesLargerThan2MbOr:
    'Изображения больше 2 МБ, а также сверх 16 МБ на книгу не импортируются.',
  inkAndSmartartWithoutASaved:
    'Рукописные пометки и SmartArt без сохранённого рисунка не импортируются.',
  someImagesAndChartsCouldNot:
    'Некоторые изображения и диаграммы не удалось разместить, они не импортированы.',
  unsupportedXmlDocumentTypeIn:
    'Неподдерживаемый тип документа XML в файле {{name}}.',
  invalidXmlIn: 'Ошибка XML в файле {{name}}.',
  somePivotTablesOverOtherWorkbooks:
    'Некоторые сводные таблицы по другим книгам или подключениям скачиваются без данных, которые сохранил Excel. Он заполнит их при обновлении.',
  pivotTablesOverPowerQueryThe:
    'Сводные таблицы по Power Query, модели данных, кубам OLAP или нескольким диапазонам, а также очень большие сохраняют только последние значения.',
  pivotTablesShowTheirLastValues:
    'В Rox сводные таблицы показывают последние значения. Excel пересчитает их, когда вы откроете скачанный файл.',
  pivotTablesOverOtherWorkbooksOr:
    'Сводные таблицы по другим книгам или подключениям показывают в Rox последние значения. В скачанном файле останутся данные, которые сохранил Excel, и их можно обновить там.',
  passwordsSavedWithDataConnectionsAre:
    'Пароли подключений к данным не сохраняются. Excel запросит их при обновлении сводной таблицы.',
  someImagesAndChartsAreNot:
    'Некоторые изображения и диаграммы не импортируются.',
  threadedCommentsAreImportedAsNotes:
    'Обсуждения импортируются как примечания, ответы попадают в их текст.',
  notesAreLimitedToPerSheet:
    'Предел примечаний на лист: {{count}}. Предел символов в каждом: {{length}}.',
  excelTablesWithoutAHeaderRow:
    'Таблицы Excel без строки заголовков или сверх пределов Rox импортируются как обычные ячейки, а формулы ссылаются на их диапазоны.',
  referencesSpanningSeveralSheetsAreExpanded:
    'Ссылки сразу на несколько листов разворачиваются в перечень листов.',
  theSheetIsMissing: 'Лист «{{name}}» не найден.',
  hasDataBeyondRowTheMost:
    'На листе «{{name}}» есть данные ниже строки {{row}}, последней доступной в Rox. Листы не импортированы.',
  cellExceeds10000CharactersNo:
    'В ячейке {{address}} больше 10 000 символов. Листы не импортированы.',
  textLongerThan10000Characters:
    'Текст длиннее 10 000 символов сокращён, чтобы поместиться в ячейки Rox.',
  richTextIsImportedAsPlain:
    'Форматированный текст импортируется как обычный, с оформлением ячейки.',
  someNewerExcelErrorsAreImported:
    'Некоторые новые ошибки Excel импортируются как текст.',
  whatIfDataTablesAreImported:
    'Таблицы данных «что если» импортируются с последними вычисленными значениями.',
  someArrayFormulasWithInvalidRanges:
    'Некоторые формулы массива с неверным диапазоном импортированы как формулы одной ячейки.',
  dynamicArrayFormulasAreRecalculatedBy:
    'Формулы динамических массивов Rox вычисляет заново. Сохранённые в файле значения отбрасываются, оформление ячеек остаётся.',
  formulasThatReferenceOtherWorkbooksAre:
    'Формулы со ссылками на другие книги импортируются с последними вычисленными значениями.',
  someTableReferencesCouldNotBe:
    'Некоторые ссылки на таблицы не удалось преобразовать. Эти формулы показывают последние вычисленные значения.',
  textNumberFormatsOnNumericBoolean:
    'Текстовый формат у ячеек с числами, логическими значениями, датами и формулами сброшен, чтобы сохранить тип значений.',
  invalidColumnIn: 'Неверный столбец в файле {{path}}.',
  invalidRowIn: 'Неверная строка в файле {{path}}.',
  cellsOutsideExcelSGridLimits: 'Ячейки за пределами сетки Excel пропущены.',
  tooManyCellsInNoSheets:
    'Слишком много ячеек на листе «{{name}}». Листы не импортированы.',
  linkedDataTypesAndPicturesIn:
    'Связанные типы данных и картинки в ячейках импортируются как показанные значения.',
  invalidMergedRangesWereIgnored: 'Неверные объединённые диапазоны пропущены.',
  hyperlinksAreImportedAsDisplayText:
    'От ссылок импортируется только видимый текст, адреса не сохраняются.',
  excelSheetProtectionIsNotImported:
    'Защита листов Excel не импортируется. Кто может менять таблицу, определяют настройки доступа Rox.',
  someSharedFormulasWereMissingTheir:
    'У некоторых общих формул не нашлась исходная формула.',
  formattingBelowRowIsNotImported:
    'Оформление ниже строки {{row}} не импортируется.',
  hiddenSheetsAreShownInRox:
    'Скрытые листы видны в Rox. В скачанном файле Excel они останутся скрытыми.',
  mergedRangesAreShownAsIndividual:
    'Объединённые ячейки показаны в Rox по отдельности. В файле Excel они снова объединятся, если закрытые ими ячейки останутся пустыми.',
  frozenPanesAreRetainedForExcel:
    'Закреплённые области сохранятся в файле Excel. В Rox прокрутка своя.',
  excelFiltersAreRetainedForExport:
    'Фильтры Excel сохранятся в файле. Rox показывает все строки.',
  pivotTableLookupsGetpivotdataOfPivot:
    'Обращения GETPIVOTDATA к сводным таблицам, которые Rox не смог сохранить, импортируются с последними вычисленными значениями.',
  chartSheetsAndOtherNonGrid:
    'Листы диаграмм и другие листы без сетки не импортируются.',
  thisWorkbookHasNoWorksheetsTo: 'В этой книге нет листов для импорта.',
  importUpToSheetsAtA:
    'Предел листов за один импорт: {{count}}. Листы не импортированы.',
  thisWorkbookHasFilledCellsRox:
    'Заполненных ячеек в книге: {{total}}. Предел для импорта: {{limit}}. Листы не импортированы.',
  namesThatReferToOtherWorkbooks:
    'Имена со ссылками на другие книги не импортируются.',
  importUpTo10000Excel: 'Можно импортировать не больше 10 000 имён Excel.',
  roxCannotCalculateTheseExcelFunctions:
    'Rox пока не вычисляет эти функции Excel, формулы с ними покажут ошибку: {{names}}.',
  someConditionalFormattingAndDataValidation:
    'Некоторые правила условного форматирования и проверки данных не удалось импортировать.',
  onlyTheFirstConditionalFormattingAnd:
    'С листа импортируется ограниченное число правил условного форматирования и проверки данных. Предел: {{count}}.',
  aCellHasAnUnsupportedExcel:
    'У ячейки неподдерживаемый числовой формат Excel.',
  unsupportedXmlDocumentTypeInXl:
    'Неподдерживаемый тип документа XML в файле xl/styles.xml.',
  someCustomThemeColorsCouldNot:
    'Некоторые цвета темы не удалось импортировать.',
  someUnsupportedExcelNumberFormatsWere:
    'Некоторые неподдерживаемые числовые форматы Excel заменены на общий.',
  fontSizesAreRoundedAndLimited:
    'Размеры шрифта округлены и ограничены: от 8 до 36 пт.',
  specialFontEffectsAreSimplifiedTo:
    'Особые эффекты шрифта упрощены до поддерживаемого оформления.',
  gradientFillsAreShownWithTheir: 'Градиентная заливка показана первым цветом.',
  patternedFillsAreShownAsA: 'Узорная заливка показана одним смешанным цветом.',
  textRotationShrinkToFitAnd:
    'Поворот текста, автоподбор ширины и письмо справа налево не импортируются.',
  diagonalBordersAreNotImported: 'Диагональные границы не импортируются.',
  excelTableFiltersOtherThanLists:
    'Фильтры таблиц Excel, кроме списков значений и условий, импортируются как скрытые строки.',
  calculationCancelled: 'Расчёт отменён.',
  calculationExceededSecondsSimplifyOrUndo:
    'Расчёт занял слишком много времени (предел {{seconds}} с). Упростите или отмените последнюю формулу и повторите.',
  theCalculationEngineStoppedEditA:
    'Расчёт остановился. Измените формулу или повторите.',
  theCalculationResultCouldNotBe: 'Не удалось прочитать результат расчёта.',
  theCalculationEngineTookTooLong:
    'Модуль расчёта слишком долго загружается. Проверьте соединение и повторите.',
  unableToStartCalculation: 'Не удалось начать расчёт.',
  waitForTheSheetToFinish:
    'Дождитесь конца расчёта листа и снова запустите подбор параметра.',
  unableToCalculate: 'Не удалось выполнить расчёт.',
  goalSeekFailed: 'Не удалось подобрать параметр.',
  unableToChangeSheetStructure: 'Не удалось изменить строение листа.',
  unableToMoveCells: 'Не удалось переместить ячейки.',
  unableToCopyCells: 'Не удалось скопировать ячейки.',
  selectTheCellsToChartOr:
    'Выделите ячейки для диаграммы или ячейку в таблице с данными.',
  theSelectedCellsHaveNoValues:
    'В выделенных ячейках нет значений для диаграммы.',
  chooseAnImageUpTo2: 'Выберите изображение размером до 2 МБ.',
  chooseAPngJpegGifWebp: 'Выберите изображение PNG, JPEG, GIF, WebP или BMP.',
  unableToUploadImageForThis: 'Не удалось загрузить изображение в эту книгу.',
  unableToUploadImage: 'Не удалось загрузить изображение.',
  unableToInsertImage: 'Не удалось вставить изображение.',
  enterTheCellsToChartLike: 'Введите ячейки для диаграммы, например A1:C7.',
  thoseCellsHaveNoValuesBeside:
    'В этих ячейках нет значений рядом с названиями и подписями.',
  aStockChartNeedsThreeOr:
    'Биржевой диаграмме нужны три или четыре ряда: максимум, минимум и закрытие или открытие, максимум, минимум и закрытие.',
  aComboChartNeedsAtLeast:
    'Комбинированной диаграмме нужны хотя бы два ряда: столбцы и линия по вспомогательной оси.',
  enterACellSuchAsB12: 'Введите ячейку, например B12 или Лист1!B12.',
  thereIsNoSheetNamed: 'Листа «{{name}}» нет.',
  thereIsNoSheetNamed2: 'Листа «{{name}}» нет.',
  enterTheValueTheFormulaShould:
    'Введите значение, которого должна достичь формула.',
  setCellAndTheChangingCell:
    'Ячейка с формулой и изменяемая ячейка должны различаться.',
  theSheetChangedWhileGoalSeek:
    'Во время подбора параметра лист изменился. Попробуйте снова.',
  copyingCells: 'Копируем ячейки…',
  copyCancelledBecauseThisSpreadsheetIs:
    'Копирование отменено: эту таблицу можно только просматривать.',
  theseCellsChangedWhileCopyingTry:
    'Во время копирования эти ячейки изменились. Попробуйте снова.',
  filledCell: {
    one: 'Заполнена {{count}} ячейка',
    few: 'Заполнено {{count}} ячейки',
    many: 'Заполнено {{count}} ячеек',
    other: 'Заполнено {{count}} ячейки',
  },
  addRowsOrChooseASmaller:
    'Добавьте строки или выберите диапазон поменьше, а потом вставьте.',
  pastedCell: {
    one: 'Вставлена {{count}} ячейка',
    few: 'Вставлено {{count}} ячейки',
    many: 'Вставлено {{count}} ячеек',
    other: 'Вставлено {{count}} ячейки',
  },
  pasteASmallerTableUpTo: 'Вставьте таблицу поменьше: до 1 МБ.',
  thisSheetHasRowsAndColumns:
    'Размер листа: строк — {{rows}}, столбцов — {{columns}}. Вставьте диапазон поменьше или начните ближе к ячейке A1.',
  unableToPasteThisTable: 'Не удалось вставить эту таблицу.',
  replacementWouldExceedThe10000:
    'После замены в ячейке будет больше 10 000 символов.',
  replacedTextInCell: {
    one: 'Текст заменён в {{count}} ячейке',
    few: 'Текст заменён в {{count}} ячейках',
    many: 'Текст заменён в {{count}} ячейках',
    other: 'Текст заменён в {{count}} ячейки',
  },
  trimmedWhitespaceInCell: {
    one: 'Лишние пробелы убраны в {{count}} ячейке',
    few: 'Лишние пробелы убраны в {{count}} ячейках',
    many: 'Лишние пробелы убраны в {{count}} ячейках',
    other: 'Лишние пробелы убраны в {{count}} ячейки',
  },
  selectARangeWithTwoOr:
    'Для сортировки выделите две строки или больше. Сортировка идёт по активному столбцу.',
  sortingSelectedRange: 'Сортируем выделенный диапазон…',
  theSheetOrSelectionChangedWhile:
    'Во время сортировки лист или выделение изменились. Выделите диапазон и попробуйте снова.',
  sortedSelectedRangeByColumn:
    'Выделенный диапазон отсортирован по столбцу {{column}}',
  unableToSortTheSelection: 'Не удалось отсортировать выделенные ячейки.',
  chooseARangeWithAnEmpty: 'Выберите диапазон, под которым есть пустая ячейка.',
  theCellBelowTheSelectionIs:
    'Ячейка под выделением занята. Выберите пустую ячейку и вставьте функцию туда.',
  cutSelection: 'Выделенное вырезано',
  copiedSelection: 'Выделенное скопировано',
  clipboardAccessIsUnavailableUseCtrl:
    'Нет доступа к буферу обмена. Нажмите ⌘/Ctrl+C или ⌘/Ctrl+X в сетке.',
  clipboardAccessIsUnavailableUseCtrlV:
    'Нет доступа к буферу обмена. Нажмите ⌘/Ctrl+V в сетке.',
  importedCell: {
    one: 'Импортирована {{count}} ячейка',
    few: 'Импортировано {{count}} ячейки',
    many: 'Импортировано {{count}} ячеек',
    other: 'Импортировано {{count}} ячейки',
  },
  unableToImportCsv: 'Не удалось импортировать CSV.',
  replacingAnEntireExcelWorkbookIs:
    'Заменить книгу Excel целиком нельзя. Вместо этого добавьте листы.',
  theSpreadsheetClosedOrBecameView:
    'Таблица закрыта или теперь доступна только для просмотра.',
  thisSpreadsheetIsViewOnly: 'Эту таблицу можно только просматривать.',
  reconnectToInsertDeleteOrMove:
    'Чтобы вставлять, удалять и перемещать ячейки, восстановите соединение.',
  theWorkbookChangedWhileMovingCells:
    'Во время перемещения книга изменилась. Ничего не перемещено, попробуйте снова.',
  unableToChangeTheTable: 'Не удалось изменить таблицу.',
  unableToSaveTheTable: 'Не удалось сохранить таблицу.',
  waitForTheSheetToFinishCalculating:
    'Дождитесь конца расчёта листа, а потом сортируйте.',
  theSheetChangedWhileSortingSort:
    'Во время сортировки лист изменился. Отсортируйте таблицу снова.',
  unableToUpdateThisSheet: 'Не удалось изменить этот лист.',
  chooseAnXlsxOrXlsmExcel:
    'Выберите книгу Excel в формате .xlsx или .xlsm. Другие форматы здесь не поддерживаются.',
  readingWorkbook: 'Читаем книгу…',
  unableToReadThisWorkbook: 'Не удалось прочитать эту книгу.',
  thisWorkbookChangedSinceThePreview:
    'После открытия просмотра книга изменилась. Закройте просмотр и начните импорт снова.',
  importedSheetFrom: {
    one: 'Импортирован {{count}} лист из файла {{name}}',
    few: 'Импортировано {{count}} листа из файла {{name}}',
    many: 'Импортировано {{count}} листов из файла {{name}}',
    other: 'Импортировано {{count}} листа из файла {{name}}',
  },
  unableToImportThisWorkbook: 'Не удалось импортировать эту книгу.',
  preparingDownload: 'Готовим файл…',
  excelWorkbookDownloaded: 'Книга Excel скачана',
  unableToExportThisWorkbook: 'Не удалось выгрузить эту книгу.',
  invalidSheetLayout: 'Неверная разметка листа.',
  thisImageCannotBeStored: 'Это изображение нельзя сохранить.',
  theChangedLayoutWouldExceedThe:
    'После изменения лист станет больше допустимого размера.',
  excelOperationCancelled: 'Действие с книгой Excel отменено.',
  excelProcessingTookTooLongTry:
    'Книга обрабатывается слишком долго. Попробуйте книгу поменьше.',
  excelProcessingFailedTryASmaller:
    'Не удалось обработать книгу. Попробуйте книгу .xlsx поменьше и без пароля.',
  excelProcessingReturnedAnInvalidResponse:
    'Обработка книги вернула неверный ответ.',
  unableToSendTheWorkbookTo: 'Не удалось передать книгу на обработку.',
  unexpectedExcelImportResponse: 'Неожиданный ответ при импорте книги.',
  unexpectedExcelExportResponse: 'Неожиданный ответ при выгрузке книги.',
  thisSpreadsheetIsReadOnly: 'Эту таблицу можно только просматривать.',
  couldNotConnectToSpreadsheet: 'Не удалось подключиться к таблице.',
  spreadsheetSaveWasNotAcknowledged: 'Сохранение таблицы не подтверждено.',
  localStorageIsUnavailableReopenThis:
    'Хранилище на устройстве недоступно. Откройте таблицу заново.',
  thisSpreadsheetUsesANewerFormat:
    'Эта таблица создана в более новом формате. Обновите Rox, чтобы открыть её.',
  unableToMergeTheLatestSpreadsheet:
    'Не удалось объединить последние изменения таблицы.',
  thisSpreadsheetCouldNotBeOpened:
    'Не удалось открыть таблицу. Её данные сохранены.',
  connectionInterruptedReconnecting: 'Соединение прервано. Подключаемся снова…',
  unableToConnectToThisSpreadsheet:
    'Не удалось подключиться к таблице. Пробуем снова…',
  unableToOpenThisSpreadsheet: 'Не удалось открыть таблицу.',
  unableToRestoreTheSpreadsheetConnection:
    'Не удалось восстановить соединение с таблицей.',
  onlyCsvFilesCanBePreviewed: 'Здесь можно просматривать только файлы CSV.',
  thisFileIsEmpty: 'Этот файл пуст.',
  importACsvUpToMb: 'Импортируйте файл CSV размером до {{size}} МБ.',
  importCancelled: 'Импорт отменён.',
  thePreviewClosed: 'Просмотр закрыт.',
  unableToOpenThisWorkbook: 'Не удалось открыть эту книгу.',
  unableToSaveTheDropdown: 'Не удалось сохранить список.',
  thatSheetIsNoLongerIn: 'Этого листа больше нет в книге.',
  fixTheCalculationErrorBeforeUsing:
    'Сначала исправьте ошибку расчёта, а потом запускайте подбор параметра.',
  keepAtLeastOneRowVisible: 'Оставьте видимой хотя бы одну строку.',
  keepAtLeastOneColumnVisible: 'Оставьте видимым хотя бы один столбец.',
  unableToChangeRowsOrColumns: 'Не удалось изменить строки или столбцы.',
  legacyXlsWorkbooksAreConvertedWhen:
    'Старые книги .xls преобразуются при загрузке. Загрузите файл, а потом выберите «Изменить в Rox».',
  chooseACsvXlsxOrXlsm: 'Выберите файл .csv, .xlsx или .xlsm.',
  theSheetOrSelectionChangedChoose:
    'Лист или выделение изменились. Выберите место для импорта и попробуйте снова.',
  unableToReadThisCsvFile: 'Не удалось прочитать этот файл CSV.',
  calculateTheSheetBeforeUsingGoal:
    'Дождитесь расчёта листа, а потом запускайте подбор параметра.',
  calculationFailed: 'Не удалось выполнить расчёт.',
  unableToProcessThisExcelWorkbook: 'Не удалось обработать эту книгу Excel.',
  thisFormulaDividesByZeroOr: 'Формула делит на ноль или на пустую ячейку.',
  thisFormulaContainsACircularReference: 'В формуле есть циклическая ссылка.',
  thisFormulaCouldNotBeParsed:
    'Не удалось разобрать формулу. Проверьте, правильно ли она записана.',
  thisFormulaContainsAnUnknownFunction:
    'В формуле есть неизвестная функция или имя.',
  thisFormulaRefersToACell:
    'Формула ссылается на ячейку или лист, которых нет.',
  aValueHasTheWrongType: 'Одно из значений не подходит формуле по типу.',
  thisFormulaProducedAnInvalidNumber:
    'В формуле получилось недопустимое число.',
  aValueNeededByThisFormula: 'Нет значения, которое нужно формуле.',
  thisArrayFormulaNeedsEmptyCells:
    'Формуле массива нужны пустые ячейки для результатов.',
  duplicateExcelName: 'Имя Excel повторяется: {{name}}',
  theExcelNameUsesADefinition:
    'Определение имени Excel {{name}} не поддерживается при расчёте.',
  theExcelNameRefersToItself: 'Имя Excel {{name}} ссылается само на себя.',
  thisFormulaUsesExcelNamesWhose:
    'В формуле есть имена Excel со слишком длинными определениями.',
  formulaError: 'Ошибка формулы: {{error}}',
  thisExcelNumberFormatCannotBe:
    'Rox не может показать этот числовой формат Excel. Значение и исходный формат сохранятся при выгрузке.',
  chooseCellsInThisWorkbook: 'Выберите ячейки в этой книге.',
  enterACellSuchAsB122: 'Введите ячейку, например B12.',
  enterANumberForTheGoal: 'Введите число, которого нужно достичь.',
  needsAFormulaGoalSeekChanges:
    'В ячейке {{cell}} должна быть формула. Подбор меняет другую ячейку, пока формула не даст нужное значение.',
  containsAFormulaChooseACell:
    'В ячейке {{cell}} формула. Выберите ячейку с числом.',
  isPlainTextChooseACell:
    'В ячейке {{cell}} обычный текст. Выберите ячейку с числом.',
  thatCellIsOutsideTheSheet: 'Эта ячейка за пределами листа.',
  needsToHoldANumber: 'В ячейке {{cell}} должно быть число.',
  goalSeekCouldNotChangeChoose:
    'Не удалось изменить ячейку {{cell}}. Выберите ячейку с числом.',
  changingDoesNotChange:
    'Изменение ячейки {{changed}} не влияет на ячейку {{result}}.',
  theFormulaInDoesNotProduce:
    'Формула в ячейке {{cell}} не даёт числа, которое можно подобрать.',
  aDropdownNeedsAtLeastOne: 'В списке нужен хотя бы один непустой вариант.',
  aDropdownCanListAtMost: 'Предел вариантов в списке: {{count}}.',
  typedDropdownChoicesCannotContainCommas:
    'Во введённых вариантах не должно быть запятых. Впишите варианты в ячейки и укажите диапазон.',
  typedDropdownChoicesAreLimitedTo:
    'Предел символов на все введённые варианты: {{count}}. Впишите варианты в ячейки и укажите диапазон.',
  invalidDropdownSourceUseARange:
    "Неверный источник вариантов «{{range}}». Укажите диапазон, например A2:A10 или 'Лист 2'!A2:A10.",
  aDropdownCanColorAtMost: 'Предел вариантов с цветом: {{count}}.',
  invalidColorForUseRrggbb:
    'Неверный цвет «{{color}}» у варианта «{{name}}». Используйте вид #RRGGBB.',
  isNotOneOfTheDropdowns: 'Варианта «{{name}}» нет в списке.',
  isGivenMoreThanOneColor: 'Варианту «{{name}}» задано несколько цветов.',
  invalidRange: 'Неверный диапазон «{{range}}».',
  aSheetCanHaveAtMost: 'Предел правил проверки данных на листе: {{count}}.',
  theseCellsSplitExistingDataValidation:
    'Эти ячейки делят прежние правила проверки на слишком много частей. Выберите диапазон попроще.',
  theSpreadsheetExceedsTheSupportedEntry: 'В таблице слишком много записей.',
  thePastedTableHasAnUnclosed:
    'Во вставленной таблице у одной из ячеек нет закрывающей кавычки.',
  isNotAValidTableName:
    'Имя таблицы «{{name}}» не подходит. Начните с буквы или подчёркивания и используйте только буквы, цифры, точки и подчёркивания. Имя не может быть TRUE или FALSE и не должно походить на ссылку на ячейку, например A1.',
  theWorkbookAlreadyUsesTheName:
    'Имя «{{name}}» в книге уже занято. Выберите другое имя таблицы.',
  addARowBelowTheHeaders:
    'Добавьте строку под заголовками, а потом преобразуйте.',
  selectTheHeadersAndTheData:
    'Чтобы преобразовать в таблицу, выделите заголовки и данные под ними.',
  aSheetCanHaveAtMostTables: 'Предел таблиц на листе: {{count}}.',
  invalidRangeSelectCellsSuchAs:
    'Неверный диапазон «{{range}}». Выделите ячейки, например A1:D20.',
  tablesCannotOverlapSelectCellsOutside:
    'Таблицы не должны пересекаться. Выделите ячейки вне существующей таблицы.',
  unmergeTheCellsBeforeConvertingThem:
    'Сначала разъедините ячейки, а потом преобразуйте их в таблицу.',
  aTableNeedsAHeaderRow:
    'В таблице нужны строка заголовков, строка данных и строка итогов.',
  aTableNeedsAHeaderRowAnd:
    'В таблице нужны строка заголовков и хотя бы одна строка данных.',
  thereIsNoTableNamedOn: 'На этом листе нет таблицы «{{name}}».',
  theRowBelowTheTableMust:
    'Для строки итогов нужна пустая строка под таблицей. Очистите её или добавьте строки и попробуйте снова.',
  cellExceeds10000Characters: 'В ячейке {{address}} больше 10 000 символов',
  cellHasInvalidFormatting: 'У ячейки {{address}} неверное оформление',
  sheetNamesMustContainBetween1:
    'В названии листа должно быть от 1 до 31 символа.',
  sheetNamesCannotContainOrStart:
    'В названии листа не должно быть знаков [ ] : * ? / \\, и оно не может начинаться или заканчиваться апострофом.',
  expectedANumber: 'Ожидается число',
  expectedADate: 'Ожидается дата',
  expectedATime: 'Ожидается время',
  expectedACheckboxTrueOrFalse: 'Ожидается флажок: TRUE или FALSE',
  expectedOneOfTheDropdownS: 'Ожидается один из вариантов списка',
  expectedAPersonTypeToMention:
    'Ожидается человек: введите @, чтобы упомянуть его',
  chooseAColumnOfTheTable: 'Выберите столбец таблицы.',
  theTableHasNoColumnIts:
    'В таблице нет столбца «{{name}}». Её столбцы: {{names}}.',
  containsExcelNameDefinitionsKeepThe:
    'На листе «{{name}}» есть имена Excel. Не меняйте название листа, пока они используются.',
  isReferencedByAnExcelName: 'На лист «{{name}}» ссылается имя Excel.',
  isReferencedByADataValidation:
    'На лист «{{name}}» ссылается правило проверки данных, например список. Измените правило, прежде чем переименовывать или удалять лист.',
  isReferencedByAFormulaUpdate:
    'На лист «{{name}}» ссылается формула. Измените ссылки, прежде чем переименовывать или удалять лист.',
  formulasOnUseTheTableOn:
    'Формулы на листе «{{sheet}}» используют таблицу «{{table}}» с этого листа. Измените их, прежде чем удалять лист.',
  aWorkbookMustHaveAtLeast: 'В книге должен быть хотя бы один лист.',
  aWorkbookMustContainAtLeast: 'В книге должен быть хотя бы один лист.',
  invalidDataValidationRules: 'Неверные правила проверки данных.',
  aWorkbookCanContainUpTo: 'Предел листов в книге: {{count}}.',
  invalidExcelWorkbookMetadata: 'Неверные служебные данные книги Excel.',
  theWorkbookAlreadyHasATable:
    'В книге уже есть таблица или имя «{{name}}». Переименуйте её в файле перед импортом.',
  importedSheetNamesCannotBeginOr:
    'Названия импортируемых листов не должны начинаться или заканчиваться пробелом.',
  sheetsMustContainBetween1And:
    'Допустимое число строк на листе: от 1 до {{count}}.',
  sheetsMustContainBetween1AndColumns:
    'Допустимое число столбцов на листе: от 1 до {{count}}.',
  cellIsOutsideTheSupportedSheet:
    'Ячейка {{address}} за пределами допустимого размера листа.',
  cellHasAnInvalidValue: 'У ячейки {{address}} недопустимое значение.',
  aSheetContainsAnUnsupportedColumn:
    'На листе есть неподдерживаемая ширина столбца.',
  aWorkbookImageIsInvalid: 'Одно из изображений книги повреждено.',
  aWorkbookImageIsMissing: 'Одно из изображений книги не найдено.',
  keepAtLeastOneDataRow:
    'Оставьте в таблице «{{name}}» хотя бы одну строку данных. Чтобы убрать таблицу, удалите и строку заголовков.',
  thisChangeWouldMoveTheTable:
    'После этого изменения таблица «{{name}}» выйдет за пределы допустимого размера листа.',
  invalidRowOrColumnSelection: 'Неверно выделены строки или столбцы.',
  invalidSheetLayoutRange: 'Неверный диапазон в разметке листа.',
  thisChangeWouldMoveAFormatted:
    'После этого изменения оформленный диапазон выйдет за пределы допустимого размера листа.',
  cannotMoveRowsOrColumnsWhile:
    'Нельзя переместить строки или столбцы: в именованном выражении «{{name}}» неподдерживаемая ссылка. Ячейки не изменены.',
  thisChangeWouldPushCellsPast:
    'После этого изменения ячейки выйдут за последнюю строку ({{count}}). Сначала очистите ячейки в конце листа.',
  thisChangeWouldPushCellsPastColumns:
    'После этого изменения ячейки выйдут за последний столбец ({{count}}). Сначала очистите ячейки в конце листа.',
  invalidCellRange: 'Неверный диапазон ячеек.',
  roxMentionsAreExportedAsTheir:
    'Упоминания Rox выгружены текстом, нажимать на них можно только в Rox.',
  newerExcelErrorValuesAreExported:
    'Новые виды ошибок Excel выгружены текстом.',
  exportAWorkbookWith1Sheets:
    'Выгрузить можно книгу, где листов от 1 до {{count}}.',
  excelSheetNamesMustBeUnique:
    'Названия листов для Excel не должны повторяться, быть длиннее 31 символа и содержать \\ / ? * : [ ].',
  sheetsMustHaveBetween1And:
    'Допустимое число строк на листе: от 1 до {{count}}.',
  invalidWorkbookMetadata: 'Неверные служебные данные книги.',
  unsupportedCellAddress: 'Неподдерживаемый адрес ячейки: {{address}}.',
  theWorkbookContainsUnsupportedCellFormatting:
    'В книге есть неподдерживаемое оформление ячеек.',
  theWorkbookExceedsTheExcelContent: 'Содержимое книги больше предела Excel.',
  someImagesWereMissingAndAre: 'Часть изображений не найдена, в файле их нет.',
  extraBlankRowsBeyondTheUsed:
    'Лишние пустые строки под данными не сохранятся, если снова импортировать этот файл в Rox.',
  mergeWasOmittedToPreserveValues:
    'Объединение {{range}} не выгружено, чтобы не потерять значения внутри него.',
  somePivotTablesLostTheirData:
    'Часть сводных таблиц потеряла исходные данные, они выгружены значениями.',
  aDropdownColorNeedsTheChoice: 'Укажите вариант, для которого задан цвет.',
  couldNotCreateSpreadsheet: 'Не удалось создать таблицу.',
  cellExceeds10000Characters2: 'В ячейке {{address}} больше 10 000 символов.',
  thatPictureCouldNotBeInserted: 'Не удалось вставить это изображение.',
  thatPictureCouldNotBeLoaded: 'Не удалось загрузить это изображение.',
  onlyImageFilesCanBeDropped: 'Сюда можно перетаскивать только изображения.',
  thisMoveWouldSplitAMerged: 'Перемещение разделит объединённую ячейку.',
  thisMoveWouldSplitAnArray: 'Перемещение разделит формулу массива.',
  thisMoveWouldSplitAPivot: 'Перемещение разделит сводную таблицу.',
};
