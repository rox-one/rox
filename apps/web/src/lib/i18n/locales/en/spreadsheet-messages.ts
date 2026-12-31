export default {
  thisCsvIsEmpty: 'This CSV is empty.',
  theImportedTableMustFitWithin:
    'The imported table must fit within {{rows}} rows and {{columns}} columns.',
  aCellCanContainUpTo: 'A cell can contain up to 10,000 characters.',
  thisValueDoesntMatchTheData:
    "This value doesn't match the data validation restrictions defined for this cell.",
  thisSheetNoLongerExists: 'This sheet no longer exists.',
  chartSheetsAndMacroSheetsCannot:
    'Chart sheets and macro sheets cannot be edited directly.',
  aSheetNamedAlreadyExists: 'A sheet named “{{name}}” already exists.',
  sheetPositionIsOutOfBounds: 'Sheet position is out of bounds.',
  aWorkbookMustKeepAtLeast: 'A workbook must keep at least one sheet.',
  imagesCanOnlyBeInsertedInto: 'Images can only be inserted into worksheets.',
  undoIsUnavailableBecauseThisSheet:
    'Undo is unavailable because this sheet change could not be checked safely.',
  redoIsUnavailableBecauseThisSheet:
    'Redo is unavailable because this sheet change could not be checked safely.',
  undoIsBlockedBecauseTheWorkbook:
    'Undo is blocked because the workbook changed after moving rows or columns. Newer changes have been kept.',
  redoIsBlockedBecauseTheWorkbook:
    'Redo is blocked because the workbook changed after moving rows or columns. Newer changes have been kept.',
  undoIsBlockedBecauseANewer:
    'Undo is blocked because a newer collaborator edit would be overwritten. Their changes have been kept.',
  redoIsBlockedBecauseANewer:
    'Redo is blocked because a newer collaborator edit would be overwritten. Their changes have been kept.',
  undoWouldRenameOrRemoveWhich:
    'Undo would rename or remove “{{name}}”, which a formula references. Update those references before changing the sheet.',
  redoWouldRenameOrRemoveWhich:
    'Redo would rename or remove “{{name}}”, which a formula references. Update those references before changing the sheet.',
  thisIsNotAValidUnencrypted:
    'This is not a valid, unencrypted .xlsx workbook.',
  chooseAnExcelWorkbookUpTo: 'Choose an Excel workbook up to {{size}} MB.',
  theExpandedWorkbookExceedsTheMb:
    'The expanded workbook exceeds the {{size}} MB import limit.',
  workbooksWrittenByRoxMustNot:
    'Workbooks written by Rox must not contain macros.',
  externalWorkbookLinksAreNotSupported:
    'External workbook links are not supported; formulas that use them keep their last calculated values.',
  vbaMacrosAreNotImportedCells:
    'VBA macros are not imported. Cells, formulas and formatting are; the macros do not run in Rox.',
  excel40MacroSheetsAre: 'Excel 4.0 macro sheets are not imported.',
  formAndActivexControlsAreNot: 'Form and ActiveX controls are not imported.',
  someExcel2016ChartsSuchAs:
    'Some Excel 2016 charts, such as maps, are imported as the picture Excel saved for older versions.',
  someChartsKeepOnlyTheirData:
    'Some charts keep only their data and type; their formatting is not exported.',
  unsupportedExcelLayoutOrNameDefinitions:
    'Unsupported Excel layout or name definitions.',
  theExportedWorkbookExceedsTheMb:
    'The exported workbook exceeds the {{size}} MB file limit. Export a smaller workbook.',
  imagesInFormatsRoxCannotRead:
    'Images in formats Rox cannot read, such as TIFF, are not imported.',
  imagesLargerThan2MbOr:
    'Images larger than 2 MB, or beyond 16 MB in a workbook, are not imported.',
  inkAndSmartartWithoutASaved:
    'Ink, and SmartArt without a saved drawing, are not imported.',
  someImagesAndChartsCouldNot:
    'Some images and charts could not be placed and are not imported.',
  unsupportedXmlDocumentTypeIn: 'Unsupported XML document type in {{name}}.',
  invalidXmlIn: 'Invalid XML in {{name}}.',
  somePivotTablesOverOtherWorkbooks:
    'Some pivot tables over other workbooks or data connections are downloaded without the data Excel saved with them; Excel fills them again when they refresh.',
  pivotTablesOverPowerQueryThe:
    'Pivot tables over Power Query, the data model, OLAP cubes or consolidated ranges, and very large ones, keep only their last values.',
  pivotTablesShowTheirLastValues:
    'Pivot tables show their last values in Rox; Excel rebuilds them from their data when the downloaded file opens.',
  pivotTablesOverOtherWorkbooksOr:
    'Pivot tables over other workbooks or data connections show their last values in Rox; the download keeps them with the data Excel saved, to refresh in Excel.',
  passwordsSavedWithDataConnectionsAre:
    'Passwords saved with data connections are not kept; Excel asks for them when it refreshes a pivot table.',
  someImagesAndChartsAreNot: 'Some images and charts are not imported.',
  threadedCommentsAreImportedAsNotes:
    'Threaded comments are imported as notes; replies are kept in the note text.',
  notesAreLimitedToPerSheet:
    'Notes are limited to {{count}} per sheet and {{length}} characters each.',
  excelTablesWithoutAHeaderRow:
    'Excel tables without a header row, or beyond Rox’s sheet size or table limit, are imported as ordinary cells; formulas refer to their cell ranges.',
  referencesSpanningSeveralSheetsAreExpanded:
    'References spanning several sheets are expanded to list each sheet.',
  theSheetIsMissing: 'The sheet “{{name}}” is missing.',
  hasDataBeyondRowTheMost:
    '“{{name}}” has data beyond row {{row}}, the most Rox supports. No sheets were imported.',
  cellExceeds10000CharactersNo:
    'Cell {{address}} exceeds 10,000 characters. No sheets were imported.',
  textLongerThan10000Characters:
    'Text longer than 10,000 characters was shortened to fit Rox cells.',
  richTextIsImportedAsPlain:
    'Rich text is imported as plain text with the cell’s formatting.',
  someNewerExcelErrorsAreImported:
    'Some newer Excel errors are imported as text.',
  whatIfDataTablesAreImported:
    'What-if data tables are imported as their last calculated values.',
  someArrayFormulasWithInvalidRanges:
    'Some array formulas with invalid ranges were imported as single-cell formulas.',
  dynamicArrayFormulasAreRecalculatedBy:
    'Dynamic array formulas are recalculated by Rox; cached spill values are discarded and their cell formatting is retained.',
  formulasThatReferenceOtherWorkbooksAre:
    'Formulas that reference other workbooks are imported as their last calculated values.',
  someTableReferencesCouldNotBe:
    'Some table references could not be converted; those formulas show their last calculated values.',
  textNumberFormatsOnNumericBoolean:
    'Text number formats on numeric, boolean, date or formula cells are reset to preserve the original value types.',
  invalidColumnIn: 'Invalid column in {{path}}.',
  invalidRowIn: 'Invalid row in {{path}}.',
  cellsOutsideExcelSGridLimits:
    'Cells outside Excel’s grid limits were skipped.',
  tooManyCellsInNoSheets:
    'Too many cells in {{name}}. No sheets were imported.',
  linkedDataTypesAndPicturesIn:
    'Linked data types and pictures in cells are imported as their displayed values.',
  invalidMergedRangesWereIgnored: 'Invalid merged ranges were ignored.',
  hyperlinksAreImportedAsDisplayText:
    'Hyperlinks are imported as display text; link targets are not retained.',
  excelSheetProtectionIsNotImported:
    'Excel sheet protection is not imported; Rox sharing controls determine edit access.',
  someSharedFormulasWereMissingTheir:
    'Some shared formulas were missing their source formula.',
  formattingBelowRowIsNotImported:
    'Formatting below row {{row}} is not imported.',
  hiddenSheetsAreShownInRox:
    'Hidden sheets are shown in Rox; their visibility is retained in Excel downloads.',
  mergedRangesAreShownAsIndividual:
    'Merged ranges are shown as individual cells in Rox and restored on Excel export when their covered cells remain empty.',
  frozenPanesAreRetainedForExcel:
    'Frozen panes are retained for Excel export; Rox uses its own scrolling view.',
  excelFiltersAreRetainedForExport:
    'Excel filters are retained for export; Rox displays all rows.',
  pivotTableLookupsGetpivotdataOfPivot:
    'Pivot table lookups (GETPIVOTDATA) of pivot tables Rox could not keep are imported as their last calculated values.',
  chartSheetsAndOtherNonGrid:
    'Chart sheets and other non-grid sheets are not imported.',
  thisWorkbookHasNoWorksheetsTo: 'This workbook has no worksheets to import.',
  importUpToSheetsAtA:
    'Import up to {{count}} sheets at a time. No sheets were imported.',
  thisWorkbookHasFilledCellsRox:
    'This workbook has {{total}} filled cells; Rox imports up to {{limit}}. No sheets were imported.',
  namesThatReferToOtherWorkbooks:
    'Names that refer to other workbooks are not imported.',
  importUpTo10000Excel: 'Import up to 10,000 Excel name definitions.',
  roxCannotCalculateTheseExcelFunctions:
    'Rox cannot calculate these Excel functions yet, so their formulas show errors: {{names}}.',
  someConditionalFormattingAndDataValidation:
    'Some conditional formatting and data validation rules could not be imported.',
  onlyTheFirstConditionalFormattingAnd:
    'Only the first {{count}} conditional formatting and data validation rules of a sheet are imported.',
  aCellHasAnUnsupportedExcel: 'A cell has an unsupported Excel number format.',
  unsupportedXmlDocumentTypeInXl:
    'Unsupported XML document type in xl/styles.xml.',
  someCustomThemeColorsCouldNot:
    'Some custom theme colors could not be imported.',
  someUnsupportedExcelNumberFormatsWere:
    'Some unsupported Excel number formats were reset to General.',
  fontSizesAreRoundedAndLimited:
    'Font sizes are rounded and limited to 8–36 pt.',
  specialFontEffectsAreSimplifiedTo:
    'Special font effects are simplified to the supported text formatting.',
  gradientFillsAreShownWithTheir:
    'Gradient fills are shown with their first color.',
  patternedFillsAreShownAsA:
    'Patterned fills are shown as a blended solid color.',
  textRotationShrinkToFitAnd:
    'Text rotation, shrink-to-fit and right-to-left layout are not imported.',
  diagonalBordersAreNotImported: 'Diagonal borders are not imported.',
  excelTableFiltersOtherThanLists:
    'Excel table filters other than lists of values and conditions are imported as hidden rows.',
  calculationCancelled: 'Calculation cancelled.',
  calculationExceededSecondsSimplifyOrUndo:
    'Calculation exceeded {{seconds}} seconds. Simplify or undo the last formula, then retry.',
  theCalculationEngineStoppedEditA:
    'The calculation engine stopped. Edit a formula or retry.',
  theCalculationResultCouldNotBe: 'The calculation result could not be read.',
  theCalculationEngineTookTooLong:
    'The calculation engine took too long to load. Check your connection and retry.',
  unableToStartCalculation: 'Unable to start calculation.',
  waitForTheSheetToFinish:
    'Wait for the sheet to finish calculating, then try Goal Seek again.',
  unableToCalculate: 'Unable to calculate.',
  goalSeekFailed: 'Goal Seek failed.',
  unableToChangeSheetStructure: 'Unable to change sheet structure.',
  unableToMoveCells: 'Unable to move cells.',
  unableToCopyCells: 'Unable to copy cells.',
  selectTheCellsToChartOr:
    'Select the cells to chart, or a cell in a table of data.',
  theSelectedCellsHaveNoValues: 'The selected cells have no values to chart.',
  chooseAnImageUpTo2: 'Choose an image up to 2 MB.',
  chooseAPngJpegGifWebp: 'Choose a PNG, JPEG, GIF, WebP or BMP image.',
  unableToUploadImageForThis: 'Unable to upload image for this workbook.',
  unableToUploadImage: 'Unable to upload image.',
  unableToInsertImage: 'Unable to insert image.',
  enterTheCellsToChartLike: 'Enter the cells to chart, like A1:C7.',
  thoseCellsHaveNoValuesBeside:
    'Those cells have no values beside their names and labels.',
  aStockChartNeedsThreeOr:
    'A stock chart needs three or four series: high, low and close, or open, high, low and close.',
  aComboChartNeedsAtLeast:
    'A combo chart needs at least two series: columns, and a line on the secondary axis.',
  enterACellSuchAsB12: 'Enter a cell such as B12 or Inputs!B12.',
  thereIsNoSheetNamed: 'There is no sheet named {{name}}.',
  thereIsNoSheetNamed2: 'There is no sheet named “{{name}}”.',
  enterTheValueTheFormulaShould: 'Enter the value the formula should reach.',
  setCellAndTheChangingCell:
    'Set cell and the changing cell have to be different cells.',
  theSheetChangedWhileGoalSeek:
    'The sheet changed while Goal Seek was running. Try again.',
  copyingCells: 'Copying cells…',
  copyCancelledBecauseThisSpreadsheetIs:
    'Copy cancelled because this spreadsheet is view only.',
  theseCellsChangedWhileCopyingTry:
    'These cells changed while copying. Try again.',
  filledCell: { one: 'Filled {{count}} cell', other: 'Filled {{count}} cells' },
  addRowsOrChooseASmaller: 'Add rows or choose a smaller range before pasting.',
  pastedCell: { one: 'Pasted {{count}} cell', other: 'Pasted {{count}} cells' },
  pasteASmallerTableUpTo: 'Paste a smaller table (up to 1 MB).',
  thisSheetHasRowsAndColumns:
    'This sheet has {{rows}} rows and {{columns}} columns. Paste a smaller range or start closer to A1.',
  unableToPasteThisTable: 'Unable to paste this table.',
  replacementWouldExceedThe10000:
    'Replacement would exceed the 10,000 character cell limit.',
  replacedTextInCell: {
    one: 'Replaced text in {{count}} cell',
    other: 'Replaced text in {{count}} cells',
  },
  trimmedWhitespaceInCell: {
    one: 'Trimmed whitespace in {{count}} cell',
    other: 'Trimmed whitespace in {{count}} cells',
  },
  selectARangeWithTwoOr:
    'Select a range with two or more rows to sort. The active column is the sort key.',
  sortingSelectedRange: 'Sorting selected range…',
  theSheetOrSelectionChangedWhile:
    'The sheet or selection changed while sorting. Select the range and try again.',
  sortedSelectedRangeByColumn: 'Sorted selected range by column {{column}}',
  unableToSortTheSelection: 'Unable to sort the selection.',
  chooseARangeWithAnEmpty: 'Choose a range with an empty cell below it.',
  theCellBelowTheSelectionIs:
    'The cell below the selection is occupied. Choose an empty cell and insert the function there.',
  cutSelection: 'Cut selection',
  copiedSelection: 'Copied selection',
  clipboardAccessIsUnavailableUseCtrl:
    'Clipboard access is unavailable. Use ⌘/Ctrl+C or ⌘/Ctrl+X in the grid.',
  clipboardAccessIsUnavailableUseCtrlV:
    'Clipboard access is unavailable. Use ⌘/Ctrl+V in the grid.',
  importedCell: {
    one: 'Imported {{count}} cell',
    other: 'Imported {{count}} cells',
  },
  unableToImportCsv: 'Unable to import CSV.',
  replacingAnEntireExcelWorkbookIs:
    'Replacing an entire Excel workbook is not supported; append sheets instead.',
  theSpreadsheetClosedOrBecameView:
    'The spreadsheet closed or became view only.',
  thisSpreadsheetIsViewOnly: 'This spreadsheet is view only.',
  reconnectToInsertDeleteOrMove: 'Reconnect to insert, delete or move cells.',
  theWorkbookChangedWhileMovingCells:
    'The workbook changed while moving cells. No changes were applied; try again.',
  unableToChangeTheTable: 'Unable to change the table.',
  unableToSaveTheTable: 'Unable to save the table.',
  waitForTheSheetToFinishCalculating:
    'Wait for the sheet to finish calculating, then sort.',
  theSheetChangedWhileSortingSort:
    'The sheet changed while sorting. Sort the table again.',
  unableToUpdateThisSheet: 'Unable to update this sheet.',
  chooseAnXlsxOrXlsmExcel:
    'Choose an .xlsx or .xlsm Excel workbook. Other file formats are not supported here.',
  readingWorkbook: 'Reading workbook…',
  unableToReadThisWorkbook: 'Unable to read this workbook.',
  thisWorkbookChangedSinceThePreview:
    'This workbook changed since the preview opened. Close this preview and import again to review the latest version.',
  importedSheetFrom: {
    one: 'Imported {{count}} sheet from {{name}}',
    other: 'Imported {{count}} sheets from {{name}}',
  },
  unableToImportThisWorkbook: 'Unable to import this workbook.',
  preparingDownload: 'Preparing download…',
  excelWorkbookDownloaded: 'Excel workbook downloaded',
  unableToExportThisWorkbook: 'Unable to export this workbook.',
  invalidSheetLayout: 'Invalid sheet layout.',
  thisImageCannotBeStored: 'This image cannot be stored.',
  theChangedLayoutWouldExceedThe:
    'The changed layout would exceed the supported sheet size.',
  excelOperationCancelled: 'Excel operation cancelled.',
  excelProcessingTookTooLongTry:
    'Excel processing took too long. Try a smaller workbook.',
  excelProcessingFailedTryASmaller:
    'Excel processing failed. Try a smaller, unencrypted .xlsx workbook.',
  excelProcessingReturnedAnInvalidResponse:
    'Excel processing returned an invalid response.',
  unableToSendTheWorkbookTo:
    'Unable to send the workbook to the Excel processor.',
  unexpectedExcelImportResponse: 'Unexpected Excel import response.',
  unexpectedExcelExportResponse: 'Unexpected Excel export response.',
  thisSpreadsheetIsReadOnly: 'This spreadsheet is read-only.',
  couldNotConnectToSpreadsheet: 'Could not connect to spreadsheet.',
  spreadsheetSaveWasNotAcknowledged: 'Spreadsheet save was not acknowledged.',
  localStorageIsUnavailableReopenThis:
    'Local storage is unavailable. Reopen this spreadsheet to try again.',
  thisSpreadsheetUsesANewerFormat:
    'This spreadsheet uses a newer format. Update Rox to open it.',
  unableToMergeTheLatestSpreadsheet:
    'Unable to merge the latest spreadsheet changes.',
  thisSpreadsheetCouldNotBeOpened:
    'This spreadsheet could not be opened. Its data was preserved.',
  connectionInterruptedReconnecting: 'Connection interrupted. Reconnecting…',
  unableToConnectToThisSpreadsheet:
    'Unable to connect to this spreadsheet. Reconnecting…',
  unableToOpenThisSpreadsheet: 'Unable to open this spreadsheet.',
  unableToRestoreTheSpreadsheetConnection:
    'Unable to restore the spreadsheet connection.',
  onlyCsvFilesCanBePreviewed: 'Only CSV files can be previewed here.',
  thisFileIsEmpty: 'This file is empty.',
  importACsvUpToMb: 'Import a CSV up to {{size}} MB.',
  importCancelled: 'Import cancelled.',
  thePreviewClosed: 'The preview closed.',
  unableToOpenThisWorkbook: 'Unable to open this workbook.',
  unableToSaveTheDropdown: 'Unable to save the dropdown.',
  thatSheetIsNoLongerIn: 'That sheet is no longer in the workbook.',
  fixTheCalculationErrorBeforeUsing:
    'Fix the calculation error before using Goal Seek.',
  keepAtLeastOneRowVisible: 'Keep at least one row visible.',
  keepAtLeastOneColumnVisible: 'Keep at least one column visible.',
  unableToChangeRowsOrColumns: 'Unable to change rows or columns.',
  legacyXlsWorkbooksAreConvertedWhen:
    'Legacy .xls workbooks are converted when uploaded. Upload the file, then choose Edit in Rox.',
  chooseACsvXlsxOrXlsm: 'Choose a .csv, .xlsx or .xlsm file.',
  theSheetOrSelectionChangedChoose:
    'The sheet or selection changed. Choose the import location and try again.',
  unableToReadThisCsvFile: 'Unable to read this CSV file.',
  calculateTheSheetBeforeUsingGoal:
    'Calculate the sheet before using Goal Seek.',
  calculationFailed: 'Calculation failed.',
  unableToProcessThisExcelWorkbook: 'Unable to process this Excel workbook.',
  thisFormulaDividesByZeroOr: 'This formula divides by zero or an empty cell.',
  thisFormulaContainsACircularReference:
    'This formula contains a circular reference.',
  thisFormulaCouldNotBeParsed:
    'This formula could not be parsed. Check its syntax.',
  thisFormulaContainsAnUnknownFunction:
    'This formula contains an unknown function or name.',
  thisFormulaRefersToACell:
    'This formula refers to a cell or sheet that does not exist.',
  aValueHasTheWrongType: 'A value has the wrong type for this formula.',
  thisFormulaProducedAnInvalidNumber:
    'This formula produced an invalid number.',
  aValueNeededByThisFormula: 'A value needed by this formula is not available.',
  thisArrayFormulaNeedsEmptyCells:
    'This array formula needs empty cells for its results.',
  duplicateExcelName: 'Duplicate Excel name: {{name}}',
  theExcelNameUsesADefinition:
    'The Excel name {{name}} uses a definition this calculation engine does not support.',
  theExcelNameRefersToItself: 'The Excel name {{name}} refers to itself.',
  thisFormulaUsesExcelNamesWhose:
    'This formula uses Excel names whose definitions are too long to calculate.',
  formulaError: 'Formula error: {{error}}',
  thisExcelNumberFormatCannotBe:
    'This Excel number format cannot be displayed in Rox. Its value and original format are retained for export.',
  chooseCellsInThisWorkbook: 'Choose cells in this workbook.',
  enterACellSuchAsB122: 'Enter a cell such as B12.',
  enterANumberForTheGoal: 'Enter a number for the goal.',
  needsAFormulaGoalSeekChanges:
    '{{cell}} needs a formula. Goal Seek changes another cell until that formula reaches the goal.',
  containsAFormulaChooseACell:
    '{{cell}} contains a formula. Choose a cell that holds a number.',
  isPlainTextChooseACell:
    '{{cell}} is plain text. Choose a cell that holds a number.',
  thatCellIsOutsideTheSheet: 'That cell is outside the sheet.',
  needsToHoldANumber: '{{cell}} needs to hold a number.',
  goalSeekCouldNotChangeChoose:
    'Goal Seek could not change {{cell}}. Choose a cell that holds a number.',
  changingDoesNotChange: 'Changing {{changed}} does not change {{result}}.',
  theFormulaInDoesNotProduce:
    'The formula in {{cell}} does not produce a number Goal Seek can adjust.',
  aDropdownNeedsAtLeastOne: 'A dropdown needs at least one non-empty choice.',
  aDropdownCanListAtMost: 'A dropdown can list at most {{count}} choices.',
  typedDropdownChoicesCannotContainCommas:
    'Typed dropdown choices cannot contain commas. List them in cells and use a range instead.',
  typedDropdownChoicesAreLimitedTo:
    'Typed dropdown choices are limited to {{count}} characters in total. List them in cells and use a range instead.',
  invalidDropdownSourceUseARange:
    "Invalid dropdown source “{{range}}”. Use a range such as A2:A10 or 'Sheet 2'!A2:A10.",
  aDropdownCanColorAtMost: 'A dropdown can color at most {{count}} choices.',
  invalidColorForUseRrggbb:
    'Invalid color “{{color}}” for “{{name}}”. Use #RRGGBB.',
  isNotOneOfTheDropdowns: "“{{name}}” is not one of the dropdown's choices.",
  isGivenMoreThanOneColor: '“{{name}}” is given more than one color.',
  invalidRange: 'Invalid range “{{range}}”.',
  aSheetCanHaveAtMost:
    'A sheet can have at most {{count}} data validation rules.',
  theseCellsSplitExistingDataValidation:
    'These cells split existing data validation into too many ranges. Choose a simpler range.',
  theSpreadsheetExceedsTheSupportedEntry:
    'The spreadsheet exceeds the supported entry limit.',
  thePastedTableHasAnUnclosed: 'The pasted table has an unclosed quoted cell.',
  isNotAValidTableName:
    '“{{name}}” is not a valid table name. Start with a letter or underscore and use only letters, numbers, periods and underscores; a name cannot be TRUE or FALSE or look like a cell reference such as A1.',
  theWorkbookAlreadyUsesTheName:
    'The workbook already uses the name “{{name}}”. Choose another table name.',
  addARowBelowTheHeaders: 'Add a row below the headers, then convert them.',
  selectTheHeadersAndTheData:
    'Select the headers and the data below them to convert to a table.',
  aSheetCanHaveAtMostTables: 'A sheet can have at most {{count}} tables.',
  invalidRangeSelectCellsSuchAs:
    'Invalid range “{{range}}”. Select cells such as A1:D20.',
  tablesCannotOverlapSelectCellsOutside:
    'Tables cannot overlap. Select cells outside the existing table.',
  unmergeTheCellsBeforeConvertingThem:
    'Unmerge the cells before converting them to a table.',
  aTableNeedsAHeaderRow:
    'A table needs a header row, a data row and its total row.',
  aTableNeedsAHeaderRowAnd:
    'A table needs a header row and at least one data row.',
  thereIsNoTableNamedOn: 'There is no table named “{{name}}” on this sheet.',
  theRowBelowTheTableMust:
    'The row below the table must be empty to add a total row. Clear it or add rows, then try again.',
  cellExceeds10000Characters: 'Cell {{address}} exceeds 10,000 characters',
  cellHasInvalidFormatting: 'Cell {{address}} has invalid formatting',
  sheetNamesMustContainBetween1:
    'Sheet names must contain between 1 and 31 characters.',
  sheetNamesCannotContainOrStart:
    'Sheet names cannot contain [ ] : * ? / \\ or start or end with an apostrophe.',
  expectedANumber: 'Expected a number',
  expectedADate: 'Expected a date',
  expectedATime: 'Expected a time',
  expectedACheckboxTrueOrFalse: 'Expected a checkbox: TRUE or FALSE',
  expectedOneOfTheDropdownS: 'Expected one of the dropdown’s options',
  expectedAPersonTypeToMention: 'Expected a person: type @ to mention someone',
  chooseAColumnOfTheTable: 'Choose a column of the table.',
  theTableHasNoColumnIts:
    'The table has no column “{{name}}”. Its columns are {{names}}.',
  containsExcelNameDefinitionsKeepThe:
    '“{{name}}” contains Excel name definitions. Keep the sheet name while those definitions are in use.',
  isReferencedByAnExcelName:
    '“{{name}}” is referenced by an Excel name definition.',
  isReferencedByADataValidation:
    "“{{name}}” is referenced by a data validation rule, such as a dropdown's list. Update the rule before renaming or deleting it.",
  isReferencedByAFormulaUpdate:
    '“{{name}}” is referenced by a formula. Update its sheet references before renaming or deleting it.',
  formulasOnUseTheTableOn:
    'Formulas on “{{sheet}}” use the table “{{table}}” on this sheet. Update them before deleting it.',
  aWorkbookMustHaveAtLeast: 'A workbook must have at least one sheet.',
  aWorkbookMustContainAtLeast: 'A workbook must contain at least one sheet.',
  invalidDataValidationRules: 'Invalid data validation rules.',
  aWorkbookCanContainUpTo: 'A workbook can contain up to {{count}} sheets.',
  invalidExcelWorkbookMetadata: 'Invalid Excel workbook metadata.',
  theWorkbookAlreadyHasATable:
    'The workbook already has a table or name called “{{name}}”. Rename it in the file before importing.',
  importedSheetNamesCannotBeginOr:
    'Imported sheet names cannot begin or end with whitespace.',
  sheetsMustContainBetween1And:
    'Sheets must contain between 1 and {{count}} rows.',
  sheetsMustContainBetween1AndColumns:
    'Sheets must contain between 1 and {{count}} columns.',
  cellIsOutsideTheSupportedSheet:
    'Cell {{address}} is outside the supported sheet size.',
  cellHasAnInvalidValue: 'Cell {{address}} has an invalid value.',
  aSheetContainsAnUnsupportedColumn:
    'A sheet contains an unsupported column width.',
  aWorkbookImageIsInvalid: 'A workbook image is invalid.',
  aWorkbookImageIsMissing: 'A workbook image is missing.',
  keepAtLeastOneDataRow:
    'Keep at least one data row in the table “{{name}}”, or delete its header row too to remove it.',
  thisChangeWouldMoveTheTable:
    'This change would move the table “{{name}}” outside the supported sheet size.',
  invalidRowOrColumnSelection: 'Invalid row or column selection.',
  invalidSheetLayoutRange: 'Invalid sheet layout range.',
  thisChangeWouldMoveAFormatted:
    'This change would move a formatted range outside the supported sheet size.',
  cannotMoveRowsOrColumnsWhile:
    'Cannot move rows or columns while the named expression “{{name}}” uses an unsupported reference. No cells were changed.',
  thisChangeWouldPushCellsPast:
    'This change would push cells past {{count}} rows. Clear the trailing cells first.',
  thisChangeWouldPushCellsPastColumns:
    'This change would push cells past {{count}} columns. Clear the trailing cells first.',
  invalidCellRange: 'Invalid cell range.',
  roxMentionsAreExportedAsTheir:
    'Rox mentions are exported as their display text; interactive pills remain in Rox.',
  newerExcelErrorValuesAreExported:
    'Newer Excel error values are exported as text.',
  exportAWorkbookWith1Sheets: 'Export a workbook with 1–{{count}} sheets.',
  excelSheetNamesMustBeUnique:
    'Excel sheet names must be unique and up to 31 characters, without \\ / ? * : [ ].',
  sheetsMustHaveBetween1And: 'Sheets must have between 1 and {{count}} rows.',
  invalidWorkbookMetadata: 'Invalid workbook metadata.',
  unsupportedCellAddress: 'Unsupported cell address {{address}}.',
  theWorkbookContainsUnsupportedCellFormatting:
    'The workbook contains unsupported cell formatting.',
  theWorkbookExceedsTheExcelContent:
    'The workbook exceeds the Excel content limit.',
  someImagesWereMissingAndAre:
    'Some images were missing and are not in the download.',
  extraBlankRowsBeyondTheUsed:
    'Extra blank rows beyond the used range are not preserved when importing this Excel file back into Rox.',
  mergeWasOmittedToPreserveValues:
    'Merge {{range}} was omitted to preserve values entered in its covered cells.',
  somePivotTablesLostTheirData:
    'Some pivot tables lost their data and are downloaded as values.',
  aDropdownColorNeedsTheChoice: 'A dropdown color needs the choice it colors.',
  couldNotCreateSpreadsheet: 'Could not create spreadsheet.',
  cellExceeds10000Characters2: 'Cell {{address}} exceeds 10,000 characters.',
  thatPictureCouldNotBeInserted: 'That picture could not be inserted.',
  thatPictureCouldNotBeLoaded: 'That picture could not be loaded.',
  onlyImageFilesCanBeDropped: 'Only image files can be dropped here.',
  thisMoveWouldSplitAMerged: 'This move would split a merged cell.',
  thisMoveWouldSplitAnArray: 'This move would split an array formula.',
  thisMoveWouldSplitAPivot: 'This move would split a pivot table.',
};
