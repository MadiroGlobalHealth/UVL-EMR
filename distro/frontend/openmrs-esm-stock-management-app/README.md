# @openmrs/esm-stock-management-app 3.3.1, patched for UVL

The pinned release 3.3.1 (tag `v3.3.1`, the npm `gitHead`; a build of it matches the npm package)
with fixes that are not released upstream yet. Only the built module is here; the source is
`jnsereko/openmrs-esm-stock-management-app`, branch `uvl/3.3.1`. UVL-EMR #447.

| Fix | Upstream |
|---|---|
| The expiry date of a received batch is saved on the day picked, not the day before, in browsers east of UTC: the item's `expiration` is sent as `YYYY-MM-DD` | not yet |
| The bin button on an operation line deletes the line (it opened the line's edit form) | `jnsereko/openmrs-esm-stock-management-app`, branch `fix/operation-item-delete` |
| The search inside an expanded operation is case-insensitive | not yet |
| No red « Demande de stock associée Requise » message when a Stock Issue is opened without a requisition | not yet |
| Names read « X » instead of « X (X) » when an item's common name is its drug name (home Délivrance and Réception cards, received-items step, printout) | not yet |
| The location picker the server checks permissions on (the source when it is a location, otherwise the destination) offers only the locations of the user's stock role scopes for that operation type. System Developers, and users without a scope for the operation type, see every location as before | not yet |
| « Start New », the Overview/Operations/Items side menu, the confirmation dialogs and the home modals' column headers are translatable | not yet |
| The Items page no longer overflows the window horizontally | not yet |
| The Responsible Person picker narrows the listed users as you type, searches after 300 ms instead of 1 s, and new config `responsiblePersonExcludedRoles` leaves out system accounts (role names match whatever their case) | not yet |
| uvl.2: the Items and Operations tables and toolbars fit 1366 px in French (wrapping names and headers, growing toolbars, Start New sized to its label) | not yet |
| uvl.2: the Sources, User role scopes and Settings side-menu links need `Task: stockmanagement.stockSources.mutate`, `Task: stockmanagement.userRoleScopes.mutate` and `Manage Global Properties` | not yet |
| uvl.2: the issue batch picker lists the batch that expires soonest first | not yet |
| uvl.2: the home Receiving card lists completed receipts, newest first | not yet |
| uvl.2: « Expiring stock / In 6 months » counts batches from their own expiry date | not yet |
| uvl.2: the confirm button, side menu, step names, details heading, validation messages, batch label and Operations filters are translatable | not yet |
| uvl.3: the wrapped toolbars of Items and Operations grow instead of covering the table header, whatever order Carbon's stylesheet loads in | not yet |
| uvl.3: operation statuses, pagination, the batch actions bar and « Source Required » are translatable | not yet |
| uvl.4: the toolbar section itself grows too (on Carbon 1.119 both it and its content are fixed at 3rem), Operations cells wrap | not yet |
| uvl.4: AUTHORIZED status, home card statuses, availability, Stock Issue source message, plurals, inventory alert quantities | not yet |
| uvl.5: long operation numbers wrap after each « - » (the Numéro button may shrink), expanded-row search placeholder translatable | not yet |
| uvl.6: Operations, Items and the operation items step (« Suivant ») fit 1280 px with Carbon's stylesheet loaded last (narrower header and cell padding that outranks Carbon's, no empty « details » column, headers wrap between words only, the item name button and the stepper shrink); operation numbers break only after « - » | not yet |
| uvl.6: filtering Operations with a row open no longer crashes (`reading 'operationTypeUuid'`): open rows close when a filter changes and the opened row finds its operation by uuid | not yet |
| uvl.6: « Available » is the quantity at the operation's own location (its source, or a receipt's destination), all batches, not the total of every location | not yet |
| uvl.6: Reject and Return icons the right way round; page picker, expand/collapse row and sort labels translatable | not yet |
| uvl.7: the batch picker lists the batches with stock at the operation's location (source, or a receipt's destination), with the quantity there, from that location's inventory; it matched `stockbatch` rows to the first inventory row of any location | not yet |
| uvl.7: Operations pages on the server (`startIndex` is a page number, `limit`, `totalCount`); it paged the server's first 50 in the browser | not yet |
| uvl.7: Items name cells break long words anywhere, so the table fits 1280 px; Items and Operations pagination clear the help button | not yet |
| uvl.7: an operation that is not new or returned opens as « View », without item search, edit or delete; toolbar menu, Start New menu and the operation form's ComboBox buttons translatable | not yet |
| uvl.8: the Operations search runs on the server (`q`, debounced): it matches the start of the operation number or a source/destination name, not item names (stockmanagement 2.1.2); a filter or search change asks for page 1 at once, with no request for the old page | not yet |
| uvl.8: Items Type cells no longer break inside words (only name cells do); room under the pager of Items and Operations for the help button | not yet |
| uvl.8: the batch picker's typed text narrows the batches; « View » details read-only (no ✕/▾/calendar, Remarks not editable); one expiry date format (framework `formatDate`, « 30 déc. 2027 »); action toast on one line; search clear, menu and edit labels translatable | not yet |
| uvl.9: modal close button, table toolbars and searches, date picker month arrows (Carbon 1.119 `prevMonthAriaLabel`/`nextMonthAriaLabel`), item workspace title, Yes/No, transactions headers, quantities, statuses and « Print », and the item workspace and admin tables' pagination translatable; item range plural-aware | not yet |
| uvl.9: operation item rows' edit and delete icons have accessible names; the Operations row button is « View » (eye) for an operation that can no longer be changed; real spaces around « By » in status lines | not yet |
| uvl.9: Operations cells not hyphenated, only item names break inside words; list and transaction dates in the expiry date format (« 12 nov. 2026 »); an operation item's link opens the Items page on that item (`/stock-management/items?stockItem=<uuid>`; `/stock-items/<uuid>` is no route of the app) | not yet |
| uvl.10: a Stock Issue made from a requisition keeps each line's requested quantity and unit (`quantityRequested`, « Requested ») and is dated today; the « Issue Stock » button needs stockmanagement 2.1.2-uvl4, which sets `isRequisitionAndCanIssueStock` on an approved (`AUTHORIZED`) requisition | not yet |
| uvl.10: the completed date of an approved operation is labelled « Approved » in status lines; one space between the names; date pickers use the user's language as Flatpickr locale (they were `en`); Received Items does not hyphenate; three stock item labels no longer append a colon; a line's « Available » is the chosen batch's quantity at the location | not yet |
| uvl.11: the requisition prefills a new Stock Issue only; a saved one reopens with its own lines (it was rebuilt from the requisition: no batch, and the requisition's line uuids sent on save) | not yet |
| uvl.11: cancel dialog « Back » / « Cancel operation »; related operations header and statuses translatable, one per line; the reason counter is translatable (Carbon's reads « Character limit 500 ») | not yet |
| uvl.12: the operations dialog shows an apostrophe in the translated action as it is (« Annuler l'opération »; i18next escaped it and React escaped it again, `l&#39;opération`) | not yet |
| uvl.12: « Validation error / You must add at least one item » (and the batch information message) translatable, and it closes by itself like other snackbars | not yet |
| uvl.12: a line's « Available » before a batch is chosen is the sum of the batches the batch picker offers (same request), not the location's net total | not yet |
| uvl.12: the operation type names stockmanagement seeds (« Requisition », « Stock Issue », ...) are translatable wherever the app shows them; a type the site added or renamed keeps its own name | not yet |
| uvl.13: new config `hiddenOperationTypes` (operation-type codes, default none): the listed types are left out of « Start New » and the Operations « Operation » filter only; existing operations, « Issue Stock » and the related-requisition link are unchanged | not yet |
| uvl.14: the Transactions tab of a stock item has a start and an end date next to the location filter (`dateMin` / `dateMax`, local days, end day included; back on page 1; « Clear dates »); the bin card prints the displayed transactions, so it follows the period | not yet |
| uvl.15: a completed stock report is downloaded through the app and re-encoded for Excel (UTF-16LE with byte-order mark, tab-separated, same `.csv` name) so accents and columns are right on French and English Excel; the server file is unchanged | not yet |
| uvl.16: on a stock item's Transactions tab the Location filter narrows the list (the location is sent as its stock party, the only location parameter the transactions endpoint reads) and « All locations » removes it; « items per page » refetches with the new limit from page 1; the pager label follows the page; the filters wrap at a narrow width instead of covering the table header | not yet |
| uvl.17: on a stock item's Transactions tab the bin card (« Imprimer la fiche produit ») opens a print preview of the filtered movements (period and location), whole list up to 1000 movements, and can be printed (the card header read another module's config that never loads here, which left the modal empty); the Location box shows the chosen location and « Tous les emplacements » after clearing | not yet |
| uvl.18: the printed cards ask the server for pages of at most 100 movements (it refused `limit=1000`: `webservices.rest.maxResultsAbsolute` is 100) up to 2000, and say so when the list is cut; the end date of the period always reaches the request (a day typed in a box is read when the box is left); the stock card (patient dispenses) is of the chosen item, location and period, not of every item; the two print entries read « Imprimer la fiche de stock » and « Imprimer la fiche de dispensation patient » | not yet |
| uvl.19: the « Rapports » page has an entry « Mouvement d'un article » (« Item movement ») above the downloadable reports: it opens the movements of one stock item on screen (search by drug or common name, period defaulting to the current month, location defaulting to « Tous les emplacements », pager) with the bin card and patient dispensation prints of the filtered list; nothing is generated on the server. It reuses the item's Transactions tab, which is unchanged | not yet |
| uvl.20: the bin card (« Imprimer la fiche de stock ») lists its movements oldest first, each with the stock after it (« Solde », in the dispensing unit) at the printed location or in every location, from the stock just before the period (`stockiteminventory` with `v=default` and `date`, expired batches included; without `v` its rows have no quantity); a list cut at the print cap runs back from the stock at the end of the period. It printed the item's stock now on every row | not yet |
| uvl.21: the stock before the period is asked with `v=default` and read from the numeric `total` (uvl.20 sent no `v` and started from 0); the bin and stock card headers print the item name as named (start-casing dropped « / ») | not yet |
| uvl.22: the start and end dates of a stock item's Transactions (and of the item movement report) are two single date pickers, each setting only its own end of the period, from the calendar or typed; the range picker restarted its selection on every click, so choosing one date emptied the other | not yet |

The list's refresh after Complete and other status changes is already in 3.3.1 (3.2.1 revalidated a
cache the app did not read); the branch only adds a test for it.

French for the new and mistranslated strings is in the site frontend config's `Translation
overrides` for `@openmrs/esm-stock-management-app`, like the other modules.

## Build and ship

As for `openmrs-esm-ward-app`: `distro/pom.xml` packs `package.json` and `dist/` into
`distro/target/uvl-frontend-modules/openmrs-esm-stock-management-app.tgz`, and
`spa-assemble-config.json` pins the module as `file:openmrs-esm-stock-management-app.tgz`.

To rebuild, on the fork branch, with Node 22 (the tests fail to start on Node 26):

```sh
yarn install --immutable
yarn test
rm -rf dist && yarn build
```

then copy `package.json` and `dist/` (without `*.map`) here. Bump the `-uvl.N` suffix of `version`
with each change: the assembled directory is named after it, which is what breaks browser caches.
The build shares Carbon, React and the framework exactly as the npm 3.3.1 package does
(`@carbon/react` singleton, `requiredVersion` `1.x`), so the app shell's pins are unaffected.

Once the fixes are released, pin the release in `spa-assemble-config.json` and delete this directory.
